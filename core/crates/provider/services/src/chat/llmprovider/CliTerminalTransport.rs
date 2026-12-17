use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use operit_host_api::{HostError, HostManager, HostRuntimeTaskSchedulerHost, TerminalHost, TerminalSessionRequest};
use serde_json::Value;
use tokio::sync::Mutex as AsyncMutex;
use uuid::Uuid;

use super::AIService::AiServiceError;

const MAX_LINE_BYTES: usize = 8 * 1024 * 1024;
const MAX_DIAGNOSTIC_BYTES: usize = 4096;
const READY_TIMEOUT_MILLIS: u64 = 120_000;
const POWERSHELL_CONSOLE_MODE_SOURCE: &str = r#"
using System;
using System.Runtime.InteropServices;
public static class OperitCliConsoleMode {
    [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr GetStdHandle(int nStdHandle);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetConsoleMode(IntPtr handle, out uint mode);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetConsoleMode(IntPtr handle, uint mode);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetConsoleCP(uint codePage);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetConsoleOutputCP(uint codePage);
    public static bool Prepare() {
        IntPtr input = GetStdHandle(-10);
        uint mode;
        if (input == IntPtr.Zero || input == new IntPtr(-1) || !GetConsoleMode(input, out mode)) return false;
        if (!SetConsoleMode(input, mode & ~0x0006u)) return false;
        return SetConsoleCP(65001) && SetConsoleOutputCP(65001);
    }
}
"#;

/// Owns one profile-selected PTY and transports newline-delimited JSON to and from a CLI process.
pub struct CliTerminalTransport {
    host: Arc<dyn TerminalHost>,
    scheduler: Arc<dyn HostRuntimeTaskSchedulerHost>,
    session_id: String,
    ready_marker: Vec<u8>,
    ready: bool,
    closed: AtomicBool,
    send_lock: AsyncMutex<()>,
    output_buffer: Vec<u8>,
    diagnostics: Vec<u8>,
}

/// Closes a newly opened PTY if its receipt is abandoned before ownership transfer.
struct PendingCliSession {
    host: Arc<dyn TerminalHost>,
    session_id: Option<String>,
}

impl PendingCliSession {
    fn new(host: Arc<dyn TerminalHost>, session_id: String) -> Self {
        Self {
            host,
            session_id: Some(session_id),
        }
    }

    fn take_session_id(mut self) -> String {
        self.session_id
            .take()
            .expect("pending CLI terminal session was already transferred")
    }
}

impl Drop for PendingCliSession {
    fn drop(&mut self) {
        if let Some(session_id) = self.session_id.take() {
            let _ = self.host.closePtySession(&session_id);
        }
    }
}

impl CliTerminalTransport {
    /// Starts the CLI in the selected saved terminal profile and waits for its input channel setup.
    pub async fn open(
        host: Arc<dyn TerminalHost>,
        profile: Option<String>,
        executable: String,
        args: Vec<String>,
    ) -> Result<Self, AiServiceError> {
        validate_command_part("executable", &executable)?;
        if executable.is_empty() {
            return Err(request_failed("CLI executable must not be empty"));
        }
        for (index, argument) in args.iter().enumerate() {
            validate_command_part(&format!("argument {index}"), argument)?;
        }

        let scheduler = HostManager::defaultHostRuntimeTaskSchedulerHost();
        let settings_host = host.clone();
        let settings = operit_host_api::TerminalCommand::runTerminalBlocking(
            scheduler.clone(),
            "cli-terminal-profile-settings",
            move || settings_host.terminalProfileSettings(),
        )
        .await
        .map_err(|error| request_failed(error.message))?;

        let profile_id = profile.unwrap_or(settings.defaultProfileId);
        let selected = settings
            .profiles
            .into_iter()
            .find(|candidate| candidate.id == profile_id)
            .ok_or_else(|| request_failed(format!("Terminal profile not found: {profile_id}")))?;

        let ready_marker = format!("__OPERIT_CLI_READY_{}__", Uuid::new_v4());
        let command = build_launch_command(&selected.terminalType, &ready_marker, &executable, &args)?;
        let request = TerminalSessionRequest {
            sessionName: Uuid::new_v4().to_string(),
            terminal: format!("profile:{}", selected.id),
            terminalType: selected.terminalType,
            workingDir: None,
            workspaceDirectories: Vec::new(),
            remoteDirectory: None,
            command: Some(command),
        };
        let open_host = host.clone();
        let pending_host = host.clone();
        let session = operit_host_api::TerminalCommand::runTerminalBlocking(
            scheduler.clone(),
            "cli-terminal-open",
            move || {
                let session = open_host.openTerminalSession(&request)?;
                Ok(PendingCliSession::new(pending_host, session.sessionId))
            },
        )
        .await
        .map_err(|error| request_failed(error.message))?;
        let session_id = session.take_session_id();

        let mut transport = Self {
            host,
            scheduler,
            session_id,
            ready_marker: ready_marker.into_bytes(),
            ready: false,
            closed: AtomicBool::new(false),
            send_lock: AsyncMutex::new(()),
            output_buffer: Vec::new(),
            diagnostics: Vec::new(),
        };
        if let Err(error) = transport.wait_until_ready().await {
            let _ = transport.close().await;
            return Err(error);
        }
        transport.ready = true;
        Ok(transport)
    }

    /// Sends one JSON value followed by the protocol's LF delimiter.
    pub async fn send(&self, value: &Value) -> Result<(), AiServiceError> {
        if !self.ready {
            return Err(request_failed("CLI terminal input channel is not ready"));
        }
        if self.closed.load(Ordering::Acquire) {
            return Err(request_failed("CLI terminal session is closed"));
        }
        let _guard = self.send_lock.lock().await;
        if self.closed.load(Ordering::Acquire) {
            return Err(request_failed("CLI terminal session is closed"));
        }

        let mut bytes = serde_json::to_vec(value)
            .map_err(|error| request_failed(format!("Could not encode CLI request: {error}")))?;
        if bytes.len() > MAX_LINE_BYTES {
            return Err(request_failed(format!(
                "CLI request exceeded the {MAX_LINE_BYTES}-byte limit"
            )));
        }
        bytes.push(b'\n');
        let host = self.host.clone();
        let session_id = self.session_id.clone();
        operit_host_api::TerminalCommand::runTerminalBlocking(
            self.scheduler.clone(),
            "cli-terminal-write",
            move || {
                let mut offset = 0;
                while offset < bytes.len() {
                    let written = host.writePtySession(&session_id, &bytes[offset..])?;
                    if written == 0 || written > bytes.len() - offset {
                        return Err(HostError::new("CLI terminal accepted an invalid write length"));
                    }
                    offset += written;
                }
                Ok(())
            },
        )
        .await
        .map_err(|error| request_failed(error.message))
    }

    /// Returns the next complete JSON line without interpreting protocol-level error objects.
    pub async fn next(&mut self) -> Result<Value, AiServiceError> {
        if self.closed.load(Ordering::Acquire) {
            return Err(request_failed("CLI terminal session is closed"));
        }
        loop {
            match self.take_line() {
                Ok(Some(line)) => match serde_json::from_slice::<Value>(&line) {
                    Ok(value) => return Ok(value),
                    Err(_) => {
                        self.push_diagnostic(&line);
                        self.push_diagnostic(b"\n");
                        continue;
                    }
                },
                Ok(None) => {}
                Err(error) => return Err(self.fail_and_close(error).await),
            }

            match self.host.nextPtySessionOutput(&self.session_id).await {
                Ok(Some(bytes)) => self.output_buffer.extend_from_slice(&bytes),
                Ok(None) => {
                    self.push_pending_diagnostic();
                    let status = self.process_exit_status().await;
                    let message = match status {
                        Ok(Some(code)) => format!(
                            "CLI process exited with status {code} before a JSON response{}",
                            self.diagnostic_suffix()
                        ),
                        Ok(None) => format!(
                            "CLI terminal output ended before a JSON response{}",
                            self.diagnostic_suffix()
                        ),
                        Err(error) => format!(
                            "CLI terminal output ended before a JSON response; exit status unavailable: {error}{}",
                            self.diagnostic_suffix()
                        ),
                    };
                    return Err(self.fail_and_close(message).await);
                }
                Err(error) => {
                    let message = format!(
                        "Could not read CLI terminal output: {}{}",
                        error.message,
                        self.diagnostic_suffix()
                    );
                    return Err(self.fail_and_close(message).await);
                }
            }
        }
    }

    /// Closes the owned PTY process through the Host blocking-task boundary.
    pub async fn close(&mut self) -> Result<(), AiServiceError> {
        if self.closed.load(Ordering::Acquire) {
            return Ok(());
        }
        let host = self.host.clone();
        let session_id = self.session_id.clone();
        operit_host_api::TerminalCommand::runTerminalBlocking(
            self.scheduler.clone(),
            "cli-terminal-close",
            move || host.closePtySession(&session_id),
        )
        .await
        .map_err(|error| request_failed(error.message))?;
        self.closed.store(true, Ordering::Release);
        Ok(())
    }

    async fn wait_until_ready(&mut self) -> Result<(), AiServiceError> {
        let output_host = self.host.clone();
        let output_session_id = self.session_id.clone();
        let mut timeout = self
            .scheduler
            .waitForHostRuntimeDelay(READY_TIMEOUT_MILLIS);
        loop {
            match self.take_line() {
                Ok(Some(line)) if line == self.ready_marker => return Ok(()),
                Ok(Some(line)) => {
                    self.push_diagnostic(&line);
                    self.push_diagnostic(b"\n");
                }
                Ok(None) => {}
                Err(error) => return Err(request_failed(error)),
            }

            let output = tokio::select! {
                result = output_host.nextPtySessionOutput(&output_session_id) => result,
                elapsed = &mut timeout => {
                    self.push_pending_diagnostic();
                    let message = match elapsed {
                        Ok(()) => format!(
                            "CLI terminal did not become ready within {} ms{}",
                            READY_TIMEOUT_MILLIS,
                            self.diagnostic_suffix()
                        ),
                        Err(error) => format!(
                            "CLI startup timeout failed: {}{}",
                            error.message,
                            self.diagnostic_suffix()
                        ),
                    };
                    return Err(request_failed(message));
                }
            };
            match output {
                Ok(Some(bytes)) => self.output_buffer.extend_from_slice(&bytes),
                Ok(None) => {
                    self.push_pending_diagnostic();
                    let status = self.process_exit_status().await;
                    let message = match status {
                        Ok(Some(code)) => format!(
                            "CLI process exited with status {code} before its input channel was ready{}",
                            self.diagnostic_suffix()
                        ),
                        Ok(None) => format!(
                            "CLI terminal output ended before its input channel was ready{}",
                            self.diagnostic_suffix()
                        ),
                        Err(error) => format!(
                            "CLI terminal output ended before its input channel was ready; exit status unavailable: {error}{}",
                            self.diagnostic_suffix()
                        ),
                    };
                    return Err(request_failed(message));
                }
                Err(error) => {
                    return Err(request_failed(format!(
                        "Could not read CLI startup output: {}{}",
                        error.message,
                        self.diagnostic_suffix()
                    )))
                }
            }
        }
    }

    fn take_line(&mut self) -> Result<Option<Vec<u8>>, String> {
        if let Some(newline) = self.output_buffer.iter().position(|byte| *byte == b'\n') {
            if newline > MAX_LINE_BYTES {
                let start = newline.saturating_sub(MAX_DIAGNOSTIC_BYTES);
                let tail = self.output_buffer[start..newline].to_vec();
                self.push_diagnostic(&tail);
                return Err(format!(
                    "CLI terminal line exceeded the {MAX_LINE_BYTES}-byte limit{}",
                    self.diagnostic_suffix()
                ));
            }
            let mut line: Vec<u8> = self.output_buffer.drain(..=newline).collect();
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            return Ok(Some(line));
        }
        if self.output_buffer.len() > MAX_LINE_BYTES {
            let start = self.output_buffer.len().saturating_sub(MAX_DIAGNOSTIC_BYTES);
            let tail = self.output_buffer[start..].to_vec();
            self.push_diagnostic(&tail);
            return Err(format!(
                "CLI terminal line exceeded the {MAX_LINE_BYTES}-byte limit{}",
                self.diagnostic_suffix()
            ));
        }
        Ok(None)
    }

    fn push_pending_diagnostic(&mut self) {
        let start = self.output_buffer.len().saturating_sub(MAX_DIAGNOSTIC_BYTES);
        let tail = self.output_buffer[start..].to_vec();
        self.push_diagnostic(&tail);
    }

    fn push_diagnostic(&mut self, bytes: &[u8]) {
        if bytes.len() >= MAX_DIAGNOSTIC_BYTES {
            self.diagnostics.clear();
            self.diagnostics
                .extend_from_slice(&bytes[bytes.len() - MAX_DIAGNOSTIC_BYTES..]);
            return;
        }
        let excess = self
            .diagnostics
            .len()
            .saturating_add(bytes.len())
            .saturating_sub(MAX_DIAGNOSTIC_BYTES);
        if excess > 0 {
            self.diagnostics.drain(..excess);
        }
        self.diagnostics.extend_from_slice(bytes);
    }

    fn diagnostic_suffix(&self) -> String {
        if self.diagnostics.is_empty() {
            String::new()
        } else {
            format!("; diagnostics: {}", String::from_utf8_lossy(&self.diagnostics).trim())
        }
    }

    async fn process_exit_status(&self) -> Result<Option<i32>, AiServiceError> {
        let host = self.host.clone();
        let session_id = self.session_id.clone();
        operit_host_api::TerminalCommand::runTerminalBlocking(
            self.scheduler.clone(),
            "cli-terminal-exit-status",
            move || host.pollPtyExitCode(&session_id),
        )
        .await
        .map_err(|error| request_failed(error.message))
    }

    async fn fail_and_close(&mut self, message: String) -> AiServiceError {
        let _ = self.close().await;
        request_failed(message)
    }
}

impl Drop for CliTerminalTransport {
    fn drop(&mut self) {
        if self.closed.swap(true, Ordering::AcqRel) {
            return;
        }
        let scheduler = self.scheduler.clone();
        let blocking_scheduler = scheduler.clone();
        let host = self.host.clone();
        let session_id = self.session_id.clone();
        let _ = scheduler.scheduleHostRuntimeAsyncTask(
            "cli-terminal-drop-close",
            Box::new(move || {
                Box::pin(async move {
                    let _ = operit_host_api::TerminalCommand::runTerminalBlocking(
                        blocking_scheduler,
                        "cli-terminal-drop-close-blocking",
                        move || host.closePtySession(&session_id),
                    )
                    .await;
                })
            }),
        );
    }
}

fn validate_command_part(name: &str, value: &str) -> Result<(), AiServiceError> {
    if value.contains('\0') || value.contains('\n') || value.contains('\r') {
        return Err(request_failed(format!(
            "CLI {name} must not contain NUL or newline characters"
        )));
    }
    Ok(())
}

fn build_launch_command(
    terminal_type: &str,
    ready_marker: &str,
    executable: &str,
    args: &[String],
) -> Result<String, AiServiceError> {
    match terminal_type {
        "shell" | "sh" | "bash" => {
            let mut command = format!(
                "stty -echo -icanon min 1 time 0 || exit $?; printf '%s\\n' '{}'; exec {}",
                ready_marker,
                shell_quote(executable)
            );
            for argument in args {
                command.push(' ');
                command.push_str(&shell_quote(argument));
            }
            Ok(command)
        }
        "powershell" => {
            let mut invocation = format!("& {}", powershell_quote(executable));
            for argument in args {
                invocation.push(' ');
                invocation.push_str(&powershell_quote(argument));
            }
            let mut command = String::from("\u{feff}$source = @'\n");
            command.push_str(POWERSHELL_CONSOLE_MODE_SOURCE);
            command.push_str(
                "\n'@\n$ErrorActionPreference = 'Stop'\ntry { Add-Type -TypeDefinition $source -ErrorAction Stop } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 125 }\nif (-not [OperitCliConsoleMode]::Prepare()) { [Console]::Error.WriteLine('Could not disable terminal input echo or set UTF-8 console mode'); exit 125 }\n[Console]::Out.WriteLine(",
            );
            command.push_str(&powershell_quote(ready_marker));
            command.push_str(")\n");
            command.push_str(&invocation);
            command.push_str("\n$cliExitCode = $LASTEXITCODE\nif ($null -eq $cliExitCode) { exit 1 }\nexit $cliExitCode\n");
            Ok(command)
        }
        other => Err(request_failed(format!(
            "Unsupported CLI terminal interpreter: {other}"
        ))),
    }
}

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn powershell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn request_failed(message: impl Into<String>) -> AiServiceError {
    AiServiceError::RequestFailed(message.into())
}
