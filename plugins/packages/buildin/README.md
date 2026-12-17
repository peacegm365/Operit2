# Built-In Plugins

ToolPkg sources in this folder are packaged into Operit2 built-in plugin assets.

`super_admin/` owns terminal commands and closes its idle sessions after ten
minutes using a plugin-owned Host clock and atomic conditional close.
It also supplies current device/platform and terminal profile context to chat prompts.

`coding_suite/` provides editable coding instructions, workspace `AGENTS.md`, and
background append-only project timelines. It is disabled by default; while enabled,
it suspends character cards and their required dependents through the generic
manifest `suspends` declaration. See [its README](coding_suite/README.md).

`cli_models/` provides the optional CLI Models ToolPkg (`com.operit.cli_models`).
Its package-detail UI installs Codex, Claude Code or Pi in a selected terminal
profile, supports interactive login and installation checks, then adds the
verified executable to the existing model settings. It is disabled by default.
See [its README](cli_models/README.md).

`automatic_ui_base/` is the UI Automation ToolPkg (`com.operit.ui_automation`).
It is disabled by default and exposes the `Automatic_ui_base` subpackage.
It owns the automation indicator and its lifecycle. UI actions use the system
Host provider. Screenshots use the system capture tool and VFS media registration.
