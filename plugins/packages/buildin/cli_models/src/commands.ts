export type CliType = "CODEX_CLI" | "CLAUDE_CODE_CLI" | "PI_CLI";
export type SetupAction = "install" | "login" | "check";

export const CLIS: readonly { id: CliType; name: string; executable: string }[] = [
  { id: "CODEX_CLI", name: "Codex CLI", executable: "codex" },
  { id: "CLAUDE_CODE_CLI", name: "Claude Code", executable: "claude" },
  { id: "PI_CLI", name: "Pi", executable: "pi" },
];

/** Downloads official installers to a temporary file so fetch failures cannot be hidden by a pipeline. */
export const POSIX_SCRIPT = String.raw`set -f
cli_type=$1
action=$2
executable=$3

case "$cli_type" in
  CODEX_CLI)
    default_executable=codex
    install_url=https://chatgpt.com/codex/install.sh
    installer_shell=sh
    ;;
  CLAUDE_CODE_CLI)
    default_executable=claude
    install_url=https://claude.ai/install.sh
    installer_shell=bash
    ;;
  PI_CLI)
    default_executable=pi
    install_url=https://pi.dev/install.sh
    installer_shell=sh
    ;;
  *)
    printf '%s\n' "Unsupported CLI provider: $cli_type" >&2
    exit 2
    ;;
esac

case "$action" in
  install|login|check) ;;
  *)
    printf '%s\n' "Unsupported CLI setup action: $action" >&2
    exit 2
    ;;
esac

if [ -z "$executable" ]; then
  executable=$default_executable
fi
case "$executable" in
  *[![:space:]]*) ;;
  *)
    printf '%s\n' 'CLI executable must not be blank.' >&2
    exit 2
    ;;
esac
carriage_return=$(printf '\r')
case "$executable" in
  *"
"*|*"$carriage_return"*)
    printf '%s\n' 'CLI executable must not contain NUL or newline characters.' >&2
    exit 2
    ;;
esac

if [ -n "$HOME" ]; then
  if [ -n "$PATH" ]; then
    PATH="$HOME/.local/bin:$HOME/.pi/agent/bin:$PATH"
  else
    PATH="$HOME/.local/bin:$HOME/.pi/agent/bin"
  fi
  export PATH
fi

resolve_executable() {
  candidate=$(command -v "$executable" 2>/dev/null)
  lookup_status=$?
  if [ "$lookup_status" -ne 0 ] || [ -z "$candidate" ]; then
    printf 'CLI executable not found: %s\n' "$executable" >&2
    return 127
  fi
  case "$candidate" in
    /*) ;;
    */*) candidate="$(pwd)/$candidate" ;;
    *)
      candidate=
      saved_ifs=$IFS
      IFS=:
      for directory in $PATH; do
        if [ -z "$directory" ]; then directory=.; fi
        case "$directory" in
          /*) ;;
          *) directory="$(pwd)/$directory" ;;
        esac
        possible="$directory/$executable"
        if [ -f "$possible" ] && [ -x "$possible" ]; then
          candidate=$possible
          break
        fi
      done
      IFS=$saved_ifs
      ;;
  esac
  if [ -z "$candidate" ] || [ ! -f "$candidate" ] || [ ! -x "$candidate" ]; then
    printf 'CLI executable did not resolve to an executable file: %s\n' "$executable" >&2
    return 127
  fi
  printf '%s\n' "$candidate"
}

check_version() {
  resolved_path=$(resolve_executable)
  resolve_status=$?
  if [ "$resolve_status" -ne 0 ]; then return "$resolve_status"; fi
  "$resolved_path" --version
  version_status=$?
  if [ "$version_status" -ne 0 ]; then return "$version_status"; fi
  printf '__OPERIT_CLI_PATH__%s\n' "$resolved_path"
}

download_and_run() {
  download_url=$1
  runner=$2
  temp_root=$TMPDIR
  if [ -z "$temp_root" ]; then temp_root=/tmp; fi
  installer_file=$(mktemp "$temp_root/operit-cli-installer.XXXXXX")
  temp_status=$?
  if [ "$temp_status" -ne 0 ] || [ -z "$installer_file" ]; then
    printf '%s\n' 'Could not create a temporary file for the official CLI installer.' >&2
    if [ "$temp_status" -eq 0 ]; then return 1; else return "$temp_status"; fi
  fi
  if command -v curl >/dev/null 2>&1; then
    if curl -fsSL "$download_url" -o "$installer_file"; then
      :
    else
      download_status=$?
      rm -f "$installer_file"
      printf 'Official CLI installer download failed (exit %s).\n' "$download_status" >&2
      return "$download_status"
    fi
  elif command -v wget >/dev/null 2>&1; then
    if wget -q -O "$installer_file" "$download_url"; then
      :
    else
      download_status=$?
      rm -f "$installer_file"
      printf 'Official CLI installer download failed (exit %s).\n' "$download_status" >&2
      return "$download_status"
    fi
  else
    rm -f "$installer_file"
    printf '%s\n' 'Cannot download the official CLI installer: curl or wget is required.' >&2
    return 127
  fi
  if [ "$runner" = bash ] && ! command -v bash >/dev/null 2>&1; then
    rm -f "$installer_file"
    printf '%s\n' 'Claude Code installation requires bash in the selected terminal.' >&2
    return 127
  fi
  if [ "$runner" = bash ]; then
    bash "$installer_file"
    install_status=$?
  else
    sh "$installer_file"
    install_status=$?
  fi
  rm -f "$installer_file"
  return "$install_status"
}

case "$action" in
  install)
    download_and_run "$install_url" "$installer_shell"
    install_status=$?
    if [ "$install_status" -ne 0 ]; then exit "$install_status"; fi
    check_version
    exit "$?"
    ;;
  check)
    check_version
    exit "$?"
    ;;
  login)
    resolved_path=$(resolve_executable)
    resolve_status=$?
    if [ "$resolve_status" -ne 0 ]; then exit "$resolve_status"; fi
    case "$cli_type" in
      CODEX_CLI) "$resolved_path" login --device-auth ;;
      CLAUDE_CODE_CLI) "$resolved_path" auth login ;;
      PI_CLI) "$resolved_path" ;;
    esac
    exit "$?"
    ;;
esac`;

/** Runs a successfully downloaded official PowerShell installer in a child process and captures its exit code. */
export const POWERSHELL_SCRIPT = String.raw`$ErrorActionPreference = 'Stop'
if ($args.Count -lt 3) {
  [Console]::Error.WriteLine('Expected provider type, action, and executable arguments.')
  exit 2
}
$cliType = [string]$args[0]
$action = [string]$args[1]
$executable = [string]$args[2]

switch ($cliType) {
  'CODEX_CLI' { $defaultExecutable = 'codex'; $installUrl = 'https://chatgpt.com/codex/install.ps1' }
  'CLAUDE_CODE_CLI' { $defaultExecutable = 'claude'; $installUrl = 'https://claude.ai/install.ps1' }
  'PI_CLI' { $defaultExecutable = 'pi'; $installUrl = 'https://pi.dev/install.ps1' }
  default {
    [Console]::Error.WriteLine('Unsupported CLI provider: ' + $cliType)
    exit 2
  }
}
if ($action -notin @('install', 'login', 'check')) {
  [Console]::Error.WriteLine('Unsupported CLI setup action: ' + $action)
  exit 2
}
if ([string]::IsNullOrWhiteSpace($executable)) { $executable = $defaultExecutable }
if ($executable.Contains([string][char]0) -or $executable.Contains([string][char]10) -or $executable.Contains([string][char]13)) {
  [Console]::Error.WriteLine('CLI executable must not contain NUL or newline characters.')
  exit 2
}

$extraPath = @((Join-Path $HOME '.local\bin'), (Join-Path $HOME '.pi\agent\bin'))
if (-not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
  $extraPath += Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
}
if (-not [string]::IsNullOrWhiteSpace($env:PATH)) {
  $env:PATH = ($extraPath -join [IO.Path]::PathSeparator) + [IO.Path]::PathSeparator + $env:PATH
} else {
  $env:PATH = $extraPath -join [IO.Path]::PathSeparator
}

function Resolve-CliExecutable([string]$Name) {
  if ([IO.Path]::IsPathRooted($Name) -or $Name.Contains('/') -or $Name.Contains('\')) {
    $candidate = [IO.Path]::GetFullPath($Name)
    if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
    [Console]::Error.WriteLine('CLI executable not found: ' + $Name)
    return $null
  }
  $command = Get-Command -Name $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($null -eq $command -or [string]::IsNullOrWhiteSpace([string]$command.Source)) {
    [Console]::Error.WriteLine('CLI executable not found: ' + $Name)
    return $null
  }
  return [IO.Path]::GetFullPath([string]$command.Source)
}

if ($action -eq 'install') {
  $installerPath = Join-Path ([IO.Path]::GetTempPath()) ('operit-cli-' + [guid]::NewGuid().ToString('N') + '.ps1')
  $installStatus = 0
  try {
    Invoke-WebRequest -Uri $installUrl -OutFile $installerPath -ErrorAction Stop
    if (-not (Test-Path -LiteralPath $installerPath -PathType Leaf) -or (Get-Item -LiteralPath $installerPath).Length -le 0) {
      throw 'The official CLI installer download was empty.'
    }
    $powerShellExecutable = $null
    foreach ($name in @('pwsh.exe', 'powershell.exe')) {
      $candidate = Join-Path $PSHOME $name
      if (Test-Path -LiteralPath $candidate -PathType Leaf) {
        $powerShellExecutable = $candidate
        break
      }
    }
    if ([string]::IsNullOrWhiteSpace($powerShellExecutable)) {
      $powerShellExecutable = (Get-Process -Id $PID -ErrorAction Stop).Path
    }
    if ([string]::IsNullOrWhiteSpace($powerShellExecutable) -or -not (Test-Path -LiteralPath $powerShellExecutable -PathType Leaf)) {
      throw 'Could not locate the current PowerShell executable.'
    }
    $global:LASTEXITCODE = 0
    & $powerShellExecutable -NoProfile -ExecutionPolicy Bypass -File $installerPath
    $installStatus = [int]$LASTEXITCODE
  } catch {
    [Console]::Error.WriteLine('Official CLI installer failed: ' + $_.Exception.Message)
    $installStatus = 1
  } finally {
    Remove-Item -LiteralPath $installerPath -Force -ErrorAction SilentlyContinue
  }
  if ($installStatus -ne 0) { exit $installStatus }
}

$resolvedExecutable = Resolve-CliExecutable $executable
if ($null -eq $resolvedExecutable) { exit 127 }
if ($action -eq 'login') {
  $global:LASTEXITCODE = 0
  try {
    switch ($cliType) {
      'CODEX_CLI' { & $resolvedExecutable login --device-auth }
      'CLAUDE_CODE_CLI' { & $resolvedExecutable auth login }
      'PI_CLI' { & $resolvedExecutable }
    }
    $loginStatus = [int]$LASTEXITCODE
  } catch {
    [Console]::Error.WriteLine('CLI login command failed: ' + $_.Exception.Message)
    exit 1
  }
  exit $loginStatus
}

$global:LASTEXITCODE = 0
try {
  & $resolvedExecutable --version
  $versionStatus = [int]$LASTEXITCODE
} catch {
  [Console]::Error.WriteLine('CLI version check failed: ' + $_.Exception.Message)
  exit 1
}
if ($versionStatus -ne 0) { exit $versionStatus }
[Console]::Out.WriteLine('__OPERIT_CLI_PATH__' + $resolvedExecutable)
exit 0`;

function quotePosix(value: string): string {
  return "'" + value.replace(/'/g, "'\\''") + "'";
}

function quotePowerShell(value: string): string {
  return "'" + value.replace(/'/g, "''") + "'";
}

/** Creates a quoted setup command for one supported CLI and selected terminal interpreter. */
export function buildCommand(
  id: CliType,
  terminalType: string,
  executable: string,
  action: SetupAction,
): string {
  const cli = CLIS.find((entry) => entry.id === id);
  if (!cli) throw new Error("Unsupported CLI provider: " + String(id));
  if (action !== "install" && action !== "login" && action !== "check") {
    throw new Error("Unsupported CLI setup action: " + String(action));
  }
  if (typeof executable !== "string" || executable.includes("\0") || /[\r\n]/.test(executable)) {
    throw new Error("CLI executable must not contain NUL or newline characters.");
  }
  if (executable.length === 0) executable = cli.executable;
  if (executable.trim().length === 0) throw new Error("CLI executable must not be blank.");

  if (terminalType === "shell" || terminalType === "sh" || terminalType === "bash") {
    return "sh -c " + quotePosix(POSIX_SCRIPT) + " -- " +
      [id, action, executable].map(quotePosix).join(" ");
  }
  if (terminalType === "powershell") {
    return "& { " + POWERSHELL_SCRIPT + " } " +
      [id, action, executable].map(quotePowerShell).join(" ");
  }
  throw new Error("Unsupported CLI setup terminal interpreter: " + terminalType);
}
