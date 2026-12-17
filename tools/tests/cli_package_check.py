"""Targeted CLI package checks with local installer mocks; never downloads or launches a real CLI."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = ROOT / "plugins/packages/buildin/cli_models"


def assert_contains(source: str, fragment: str, label: str) -> None:
    if fragment not in source:
        raise AssertionError(f"{label}: missing {fragment!r}")


def check_package_wiring() -> None:
    manifest = json.loads((PLUGIN / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("toolpkg_id") != "com.operit.cli_models" or manifest.get("api_version") != "2.0.1":
        raise AssertionError("ToolPkg identity or API version mismatch")
    if manifest.get("enabled_by_default") is not False or manifest.get("main") != "dist/main.js":
        raise AssertionError("ToolPkg must be disabled by default and point to dist/main.js")
    if manifest.get("subpackages") != []:
        raise AssertionError("CLI models ToolPkg must not declare subpackages")
    for source_file in ("src/main.ts", "src/settings.ui.ts", "src/runtime.ts"):
        if not (PLUGIN / source_file).is_file():
            raise AssertionError(f"missing plugin source: {source_file}")

    build = (PLUGIN / "scripts/build.mjs").read_text(encoding="utf-8")
    for fragment in (
        '["src/main.ts", "dist/main.js", ["./settings.ui.js"]]',
        '["src/settings.ui.ts", "dist/settings.ui.js", []]',
    ):
        assert_contains(build, fragment, "separate main/UI bundle")
    main = (PLUGIN / "src/main.ts").read_text(encoding="utf-8")
    assert_contains(main, "ToolPkg.registerToolboxUiModule(", "toolbox setup UI registration")
    for filename in ("README.md", "pnpm-lock.yaml", "pnpm-workspace.yaml"):
        assert_contains(build, '"' + filename + '"', "ToolPkg archive inputs")
    print("PASS: manifest, main/settings UI bundles, toolbox UI registration, README and lockfile archive wiring")

    runtime = (PLUGIN / "src/runtime.ts").read_text(encoding="utf-8")
    for fragment in (
        "profileId: profile.id",
        "waitMs: 0",
        "if (!receipt.timedOut) await completed(key, entry, receipt)",
        "if (receipt.exitCode !== 0)",
        'model("provider-set", entry.providerId!, "cli", JSON.stringify({ terminalProfileId: profile.id, executable: entry.executable }))',
        '"provider-model-sync"',
    ):
        assert_contains(runtime, fragment, "exact-profile execution, receipt handling, or CLI model connection")
    commands = (PLUGIN / "src/commands.ts").read_text(encoding="utf-8")
    assert_contains(commands, "-NoProfile -ExecutionPolicy Bypass -File $installerPath", "PowerShell installer child process")
    assert_contains(commands, "Join-Path $PSHOME $name", "current PowerShell executable lookup")
    assert_contains(commands, "Get-Process -Id $PID", "current PowerShell process fallback")
    if "Invoke-Expression" in commands:
        raise AssertionError("PowerShell installer must run in a child process, not Invoke-Expression")
    print("PASS: exact terminal profile, timedOut/exitCode gates, CLI provider-set/sync and PowerShell child installer wiring")

    package = json.loads((PLUGIN / "package.json").read_text(encoding="utf-8"))
    reference_package = json.loads((ROOT / "plugins/packages/buildin/coding_suite/package.json").read_text(encoding="utf-8"))
    if package.get("devDependencies") != reference_package.get("devDependencies"):
        raise AssertionError("CLI package dev dependencies differ from coding_suite")
    if (PLUGIN / "pnpm-lock.yaml").read_bytes() != (ROOT / "plugins/packages/buildin/coding_suite/pnpm-lock.yaml").read_bytes():
        raise AssertionError("CLI pnpm lockfile differs from the pinned coding_suite dependency lock")
    if (PLUGIN / "pnpm-workspace.yaml").read_bytes() != (ROOT / "plugins/packages/buildin/coding_suite/pnpm-workspace.yaml").read_bytes():
        raise AssertionError("CLI pnpm workspace configuration differs from coding_suite")
    print("PASS: package dependency versions, pnpm lockfile and workspace config match coding_suite")


def check_posix_script_and_mocks(script: str) -> None:
    syntax = subprocess.run(["sh", "-n"], input=script, text=True, capture_output=True, timeout=5)
    if syntax.returncode != 0:
        raise AssertionError(f"sh -n failed:\n{syntax.stderr}")
    print("PASS: production POSIX_SCRIPT passes sh -n")

    # These shell functions are local no-network doubles, prepended only in the mock subprocess.
    fake_functions = r'''curl() {
  [ "$1" = "-fsSL" ] && [ "$3" = "-o" ] || return 88
  case "$MOCK_CURL_MODE" in
    fail) return 23 ;;
    installer37) printf '%s\n' 'exit 37' > "$4" ;;
    success) printf '%s\n' 'exit 0' > "$4" ;;
    *) return 88 ;;
  esac
}
wget() {
  printf '%s\n' called >> "$MOCK_WGET_LOG"
  return 99
}
'''
    with tempfile.TemporaryDirectory(prefix="cli-package-check-") as temporary:
        base = Path(temporary)
        home = base / "home"
        local_bin = home / ".local/bin"
        temp_dir = base / "tmp"
        local_bin.mkdir(parents=True)
        temp_dir.mkdir()
        executable = local_bin / "cli model's executable"
        executable.write_text(
            "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$MOCK_CLI_LOG\"\n"
            "[ \"$1\" = --version ] || exit 44\n"
            "printf '%s\\n' 'mock cli version'\n"
            "exit \"$MOCK_VERSION_EXIT\"\n",
            encoding="utf-8",
        )
        executable.chmod(0o755)

        def run(action: str, curl_mode: str, version_exit: int = 0):
            cli_log = base / "cli-invocations.log"
            wget_log = base / "wget-invocations.log"
            cli_log.unlink(missing_ok=True)
            wget_log.unlink(missing_ok=True)
            environment = os.environ.copy()
            environment.update({
                "HOME": str(home),
                "TMPDIR": str(temp_dir),
                "PATH": "/usr/bin:/bin",
                "MOCK_CLI_LOG": str(cli_log),
                "MOCK_WGET_LOG": str(wget_log),
                "MOCK_CURL_MODE": curl_mode,
                "MOCK_VERSION_EXIT": str(version_exit),
            })
            result = subprocess.run(
                ["sh", "-c", fake_functions + script, "--", "CODEX_CLI", action, str(executable)],
                cwd=base,
                env=environment,
                text=True,
                capture_output=True,
                timeout=10,
            )
            return result, cli_log, wget_log

        marker = "__OPERIT_CLI_PATH__" + str(executable)
        result, _, _ = run("check", "unused")
        if result.returncode != 0 or marker not in result.stdout.splitlines():
            raise AssertionError(f"quoted-path check failed: status={result.returncode}, stdout={result.stdout!r}, stderr={result.stderr!r}")
        print("PASS: executable path with spaces/apostrophe resolves to its absolute marker")

        result, _, _ = run("check", "unused", version_exit=41)
        if result.returncode != 41 or any(line.startswith("__OPERIT_CLI_PATH__") for line in result.stdout.splitlines()):
            raise AssertionError(f"version failure was not preserved: status={result.returncode}, stdout={result.stdout!r}")
        print("PASS: --version failure preserves its exit code and emits no success marker")

        result, _, wget_log = run("install", "fail")
        if result.returncode != 23 or "__OPERIT_CLI_PATH__" in result.stdout:
            raise AssertionError(f"download failure was not preserved: status={result.returncode}, stdout={result.stdout!r}, stderr={result.stderr!r}")
        if wget_log.exists():
            raise AssertionError("wget fallback ran after the stub curl failed")
        print("PASS: curl function failure 23 is preserved; wget stub is not called")

        result, cli_log, _ = run("install", "installer37")
        if result.returncode != 37 or "__OPERIT_CLI_PATH__" in result.stdout or cli_log.exists():
            raise AssertionError(f"installer failure was not preserved: status={result.returncode}, stdout={result.stdout!r}")
        print("PASS: installer exit 37 is preserved without version check or marker")

        result, cli_log, _ = run("install", "success")
        if result.returncode != 0 or marker not in result.stdout.splitlines():
            raise AssertionError(f"successful mock install did not verify: status={result.returncode}, stdout={result.stdout!r}, stderr={result.stderr!r}")
        if not cli_log.exists() or cli_log.read_text(encoding="utf-8").splitlines() != ["--version"]:
            raise AssertionError("successful installation did not run exactly the expected version check")
        print("PASS: installer and --version success emit the path marker")


def main() -> None:
    source = (PLUGIN / "src/commands.ts").read_text(encoding="utf-8")
    match = re.search(r"export const POSIX_SCRIPT = String\.raw`([\s\S]*?)`;", source)
    if match is None:
        raise AssertionError("could not extract the production POSIX_SCRIPT raw string")
    check_package_wiring()
    check_posix_script_and_mocks(match.group(1))
    print("LIMIT: source and mocked POSIX behavior only; no TypeScript, Rust, Flutter, PowerShell, build, install, network, or real CLI execution")


if __name__ == "__main__":
    main()
