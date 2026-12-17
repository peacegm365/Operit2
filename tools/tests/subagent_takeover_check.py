#!/usr/bin/env python3
"""Source contracts for child takeover after a manual model change; no native runtime is run."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def read(path):
    return (ROOT / path).read_text()

def section(source, start, end):
    return source.split(start, 1)[1].split(end, 1)[0]

transport = read("core/crates/runtime/application/src/services/core/ChatTurnTransport.rs")
admit = section(transport, "pub fn admit(", "/// Retains delegation")
assert admit.index("rememberDelegatedChat(") < admit.index("beginExecution(")
remember = section(transport, "fn rememberDelegatedChat(", "/// A manual model change")
assert '"host.chat.delegation"' in remember
assert "chat.parentChatId.as_deref()" in remember and '"owner": owner' in remember
assert 'value.get("owner").and_then(serde_json::Value::as_str) != Some(owner)' in remember
owner = section(transport, "pub fn ownsDelegatedChat(", "/// Captures only the authenticated")
assert "loadChatHistory(chatId)" in owner and "delegationMatches(&value, owner, chat.parentChatId.as_deref())" in owner
matching = section(transport, "fn delegationMatches(", "/// Shares only native execution")
assert 'value.get("owner")' in matching and 'value.get("parentChatId")' in matching and "parentChatId.is_some_and" in matching
assert "fn delegated_control_survives_model_changes_but_requires_native_parent_and_owner()" in transport
print("PASS durable host-owned child delegation, current native parent and package validation (source only)")

runtime = read("core/crates/runtime/application/src/services/ToolRuntimeSupportService.rs")
cancel = section(runtime, "fn requestPluginChatCancellation(", "/// Invokes authoritative submit hooks")
assert "ownedActiveExecution(owner, chatId)" in cancel
fallback = section(cancel, "let Some((executionId, capturedChatId, slot)) = captured else {", "let holder = self.chatRuntimeHolder.clone();")
assert fallback.index("ownsDelegatedChat(") < fallback.index(".cancelMessage(")
assert fallback.index(".cancelMessage(") < fallback.index("drop(runtime)")
assert "handler.cancelConversationWork(chatId)?;" in fallback
assert "pending.await" in fallback and "cancelRequested = pending.is_some() || hadWork" in fallback
print("PASS native takeover captures the current turn under Holder and stops retained work (source only)")

manager = read("plugins/packages/external/subagents/src/manager.ts")
send = section(manager, "private async sendInput(", "/// Release only observed foreground")
assert send.index("this.owned(") < send.index("this.stopNativeChat(current.chatId)")
assert send.index("this.stopNativeChat(current.chatId)") < send.index("await this.reserveStart()") < send.index("this.launch(next)")
assert 'if (!request.interrupt) throw new Error("The native conversation still has an active execution;' in send
stop = section(manager, "private async stopNativeChat(", "/// Interrupts only the owned turn")
assert "await this.chat.cancel(chatId)" in stop and "while (await this.chat.isProcessing(chatId))" in stop
assert "30_000" in stop and "CANCELLATION_PENDING" in stop
assert "this.unobserved.delete(chatId)" in stop and "this.lostExecutionAgents.delete(chatId)" in stop
receipt = section(manager, "private async cancelExecution(", "/** Reconciles manual resumes")
assert "30_000" in receipt and "CANCELLATION_PENDING" in receipt
assert "Promise.race([execution.done" in receipt and "finally { cancelDeadline(); }" in receipt
close = section(manager, "private async close(", "/// Subscribes to the exact current turns")
assert "await this.stopNativeChat(agent.chatId)" in close
assert 'if (agent.status === "closed") return' not in close
assert 'filter(child => child.parentChatId === agent.chatId);' in close
assert "closing a retained closed record stops a manually resumed native turn" in read("plugins/packages/external/subagents/tests/manager.test.mjs")
assert "current.runNumber !== execution.runNumber" in manager
regressions = read("plugins/packages/external/subagents/tests/manager.test.mjs")
assert "interrupt takes over a manual resume after the original receipt settled" in regressions
assert "a restarted manager takes over an unobserved native child only after cancellation" in regressions
print("PASS explicit interrupt, real idle barrier, bounded cleanup and preserved child identity (source only)")
