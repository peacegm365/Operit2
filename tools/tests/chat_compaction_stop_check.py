#!/usr/bin/env python3
"""Source contracts for compaction cancellation; does not compile or run Rust."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CORE = ROOT / "core/crates/runtime/application/src/services"
coordination = (CORE / "core/MessageCoordinationDelegate.rs").read_text()
processing = (CORE / "core/MessageProcessingDelegate.rs").read_text()
service = (CORE / "ChatServiceCore.rs").read_text()


def section(source, start, end):
    return source.split(start, 1)[1].split(end, 1)[0]


manual = section(coordination, "pub fn manuallySummarizeConversationForChat(", "/// Compacts a persisted tool round") if "pub fn manuallySummarizeConversationForChat(" in coordination else ""
assert manual and "executionLease: ChatExecutionLease" in manual, "manual compaction must register synchronously with its exact execution lease"
assert "resolveChatConfigurationForOptions" not in manual, "configuration must resolve inside the registered cancellable worker"
assert "Some(executionLease)" in manual, "the summary worker must own the manual lease"
compact = section(service, "pub fn compactChat(", "/// Updates whether a chat is locked")
assert compact.index("manuallySummarizeConversationForChat(") < compact.index("async move"), "stop must see compaction before its returned future is polled"
launch = section(coordination, "fn launchSummary(", "/// Summarizes the captured history")
assert "requestGuard()" in launch and "drop(executionGuard)" in launch, "the worker must explicitly release its generation even when observers keep lease clones"
assert launch.index("drop(executionGuard)") < launch.index(".finishSummaryTask("), "release execution before publishing summary completion"
assert "EnhancedAIService::new(" in launch, "summary cancellation must not wait on another task's shared provider"
cancellation = section(processing, "fn cancelMessageInternalForTurn(", "/// Settles the cancelled turn's partial output")
assert "summary.completion.await" in cancellation, "stop must wait for actual summary cleanup even without a chat runtime"
reservation = section(processing, "pub(crate) fn reserveCancellation(", "/// Stores the authoritative lifecycle")
assert "!isProcessing && self.executionLease.is_none()" in reservation, "an idle projection must not strand a retained execution lease"
print("PASS compaction stop: synchronous admission, worker-owned lease, awaited cleanup and stale-runtime cancellation (source only)")
