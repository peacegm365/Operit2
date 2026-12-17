# Coding Suite

New installations start with `com.operit.coding_suite` enabled and character cards
disabled. Existing installations retain their package settings. A successful full
Operit1 snapshot import enables character cards and disables Coding Suite; importing
only model configuration does not change the environment. Activation applies to the
current plugin installation scope, not just one conversation.

While enabled, its manifest `suspends` declaration excludes
`com.operit.character_cards` from the executable plugin graph. Required dependents,
such as Waifu Mode and Voice Call, are excluded transitively. Their hooks, public
APIs, background clocks, UI contributions and subpackage tools are unavailable.
Stored role data and requested enable settings are preserved. Disabling Coding
Suite removes this exclusion; it does not enable previously disabled plugins.

Open **Coding Suite** in the toolbox or plugin sidebar to edit its plain prompt,
enable/disable background memory, inspect failures, or retry failed memory updates.
The prompt is independent of character-card fields.

The editable default prompt introduces the Operit agent and guides it to inspect
existing code, solve the task's root cause, and preserve user edits. Implementation
and verification share the user's requested scope: choose the smallest check that
directly establishes the required behavior, use existing relevant tests, and stop
when those checks pass. A failed scratch test is diagnosed before changing product
behavior. Hypothetical scenarios do not justify new compatibility promises, larger
test suites, repeated demonstrations, or additional execution environments.
It can be cleared. Package usage is described by the host system prompt;
platform and path guidance belongs to the terminal package's advice.
Workspace instructions are a separate dynamic section. Coding context is prepended
to the existing system prompt during composition. Saved custom text is preserved;
clearing it keeps the fixed Git rules and any workspace instructions. Persistent
memory uses its own request-local directory turn described below.

## Built-in Git

The default-enabled `coding_git` subpackage provides `git_status`, `git_diff`,
`git_log`, `git_init` and `git_commit`. Git must already be available in the bound
workspace's managed runtime. Commands use argument vectors through the native
workspace executor. The tools neither install Git nor push to a remote.

Before editing, the agent selects a workspace-relative repository with `git_status`.
A repository without history can be initialized with `git_init`; explicitly list
the baseline files when creating its first commit. Existing uncommitted work is
shown and blocks a new editing batch until it has been preserved and committed.
The plugin never silently commits user changes or clears the worktree.

Main agents and subagents must commit their own changes with `git_commit` before
finishing or publishing `report_handoff`. Each commit requires explicit filenames;
whole-directory staging is rejected and unrelated staged files stay out of the
commit. Author and committer come from the actual native chat and participant,
including main/subagent role, chat title and full chat ID. Commit trailers retain
`Operit-Agent`, `Operit-Chat-Id`, `Operit-Parent-Chat-Id` and
`Operit-Participant-Id`. Tools do not accept a caller-supplied author and do not
change global Git configuration.

A fixed prompt section applies even when the editable prompt is empty. Tool hooks
check file mutations and opaque terminal/Core command execution before admitting
an editing batch. Opaque commands conservatively require a clean Git baseline,
even if the command happens to be read-only. The same package database records the
owning chat/participant and baseline HEAD; another agent waits for that batch to
finish. Final reply persistence and subagent handoff reject pending changes or an
unverified terminal commit. A successful built-in commit rechecks its native
identity and releases ownership when the worktree is clean.

This policy covers the enabled package's managed tool paths and selected repository.
External editors, arbitrary side effects outside that repository, other Core
processes and nodes do not share its ownership records; this is not a filesystem
sandbox or a distributed lock. Git errors are returned without discarding files.

For each chat request and independent token estimate, the plugin reads the current
workspace root `AGENTS.md` through VFS and includes its current content. A missing
file contributes no project instructions. Read failures are reported through the
prompt hook error mechanism; an inaccessible file is not treated as missing.
Nested directory instructions remain the coding agent's responsibility when it
works in those directories. The plugin reads the exact `AGENTS.md` filename.
Send and estimate requests share this composition hook. The plugin does not add
time information to user input. A send hook records the Host-supplied project or
conversation-output binding; memory tools use that same binding.

## Persistent memory

Coding and character memory use the same ACB database engine in
`plugins/packages/shared/memory`. Coding records live in the package's Space data
`memory.sqlite`, isolated by the bound workspace VFS path. Unbound chats use the
Host's persistent conversation output directory, including inherited output
bindings. Chats in the same project share memory. A workspace switch captures a
new owner for subsequent checkpoints; already queued work keeps its original owner.

Before each model request, including requests after tool results, a read-only
SYSTEM turn contains up to 100 directory entries: owner, ID, title, update time,
version, and the next page cursor. A refresh replaces the preceding directory turn.
It includes no memory bodies. Independent token estimates use the same read-only
directory hook and never enqueue updates or import the old timeline. The directory
is included even when background updating is disabled.

The main model uses `coding_memory.search_memory` to search or page directory
entries, `read_memory` to read selected bodies, and `memory_history` for revisions.
Its declared memory tools are read-only. The independent configured `MEMORY`
functional model maintains memory while the main conversation continues.

Send and tool-round hooks quickly persist a bounded working checkpoint, including
canonical tool calls/results and recent authored text. Final reply persistence
extends that checkpoint. System prompts, summaries, thinking, attachments and
memory-read results are excluded. A one-second Host clock serially processes one
pending owner/chat checkpoint, first selecting up to eight existing records from
the title directory, then proposing up to five creates or full replacements.
Both calls use `functionType: "MEMORY"` with token accounting enabled. Writes
retain existing metadata and use exact versions; revision history and the completion
receipt are committed in the same database transaction. Context arriving during an
update remains pending for the next pass. Failed jobs remain visible and wait for
explicit retry; settings and the local operational queue survive a restart.

On the first real send, an existing `.operit/coding-memory.md` is read as complete
UTF-8 bytes, split into ordered database records, and committed atomically with a
migration receipt. This avoids numbered or truncated display-oriented file reads.
The original file is preserved and receives no further appends. Saved summaries
and pending jobs from the former writer are drained into database memory. The
old timeline remains available to the user as an archive.

The common engine archives replaced versions and deleted records under their owner.
Version conflicts fail the entire update rather than overwriting a newer record.
The background setting controls automatic writes; it does not hide existing memory
or disable directory injection.
