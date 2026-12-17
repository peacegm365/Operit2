#!/usr/bin/env python3
"""Narrow source contracts for per-chat context modes; does not run Rust or Flutter."""
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parents[2]


def read(path):
    return (ROOT / path).read_text()


def section(source, start, end):
    return source.split(start, 1)[1].split(end, 1)[0]


mode = read("core/crates/foundation/model/src/ContextCompactionMode.rs")
assert re.search(r'#\[default\]\s*#\[serde\(rename = "compact"\)\]\s*COMPACT', mode)
assert 'CONTEXT_COMPACTION_EXTENSION: &str = "host.chat.context"' in mode
assert 'Some("dynamic") => Self::DYNAMIC' in mode and '_ => Self::COMPACT' in mode
store = read("core/crates/persistence/store/src/repository/ChatHistoryExtensions.rs")
save = section(store, "pub fn saveContextCompactionMode(", "/// Reserves one execution")
assert "self.writePluginExtension(CONTEXT_COMPACTION_EXTENSION" in save
assert 'PluginExtensionTarget::Chat { chatId: chatId.to_string() }' in save
assert 'serde_json::json!({ "mode": mode })' in save
regression = read("core/crates/persistence/store/src/repository/ChatHistoryExtensionTests.rs")
assert "fn context_compaction_mode_defaults_to_compact_and_preserves_other_records()" in regression
print("PASS mode defaults and transactional per-chat persistence (source only)")

provider = read("core/crates/provider/services/src/chat/EnhancedAIService.rs")
metadata = section(provider, "pub fn buildPromptFinalizeMetadata(", "/// Applies the committed prefix")
assert 'ContextCompactionMode::fromExtensions(&chat.pluginExtensions)' in metadata
assert '("acbContextEstimate".to_string(), json!(false))' in metadata
assert '("acbContextMaintenance".to_string(), json!(false))' in metadata
assert provider.count('let compactMode = ') == 3
assert provider.count('compact_repeated_reads(&') == 3
for match in re.finditer(r'compact_repeated_reads\(&', provider):
    assert "if compactMode &&" in provider[match.start() - 220:match.start()]
assert 'if compactMode && usageRatio >= tokenUsageThreshold' in provider
estimate = section(provider, "pub async fn estimateRequestWindowFromMemoryWithBreakdown(", "pub fn registerExecutionContext")
assert 'metadata.insert("acbContextEstimate".into(), json!(true))' in estimate
assert "finalize_estimate_prompt(context, &prompt_hooks)" in estimate
print("PASS canonical request mode, repeat-read routing and estimate metadata (source only)")

coordination = read("core/crates/runtime/application/src/services/core/MessageCoordinationDelegate.rs")
before = section(coordination, "fn prepareSummaryForSend(", "pub(crate) async fn checkSummaryAfterReply(")
after = section(coordination, "async fn summarizeAfterReply(", "fn reportSummaryFailure(")
assert before.index("ContextCompactionMode::DYNAMIC") < before.index("SummarySendPolicy::new(")
assert "return Ok((maxTokens, f64::MAX));" in before
assert after.index("ContextCompactionMode::DYNAMIC") < after.index("resolveChatConfigurationForOptions(")
worker = section(coordination, "async fn generateAndStoreSummary(", "pub fn manuallySummarizeConversationForChat(")
dynamic = section(worker, "== ContextCompactionMode::DYNAMIC {", "if matches!(configuration.extensionOwner")
assert "maintainDynamicContextForConfiguration(" in dynamic and "return Ok(());" in dynamic
assert "summarizeMemory" not in dynamic and "addSummaryMessage" not in dynamic
manual = section(provider, "async fn prepareSummaryConversation(", "/// Captures model-facing history")
assert 'chat_id: Some(chatId.to_string())' in manual
assert 'metadata.insert("acbContextMaintenance".into(), json!(dynamicMaintenance))' in manual
assert 'get("acbContextMaintenanceApplied").and_then(Value::as_bool) != Some(true)' in manual
assert 'DYNAMIC_CONTEXT_UNAVAILABLE' in manual
print("PASS dynamic maintenance bypasses whole-history summaries and requires acknowledgement (source only)")

registry = read("core/crates/provider/services/src/chat/hooks/PromptHookRegistry.rs")
mutation = section(registry, "fn apply_mutation(", "#[cfg(test)]")
assert '"acbContextMode" | "acbContextEstimate" | "acbContextMaintenance"' in mutation
assert "continue;" in mutation and "current.metadata.insert(key, value);" in mutation
assert "fn context_policy_metadata_is_owned_by_the_host()" in registry
core = read("core/crates/runtime/application/src/services/ChatServiceCore.rs")
setter = section(core, "pub async fn saveChatContextCompactionMode(", "/// Registers manual compaction")
assert "summaryTaskForChat(&chatId).is_some()" in setter
assert "saveContextCompactionMode(&chatId, mode)" in setter and "clearContextBreakdown(Some(chatId))" in setter
assert "Some(completion) => completion.await.map(|()| true)" in core
assert "contextCompactionMode," in section(core, "Ok(ChatInputMenuSummary {", "/// Responds to a tool permission")
print("PASS host-owned policy and Core UI contract (source only)")

ui = read("apps/flutter/app/lib/ui/features/chat/components/workspace/ChatContextStatsTopBarButton.dart")
panel = read("apps/flutter/app/lib/ui/features/chat/components/workspace/context_stats/ContextUsagePanel.dart")
assert "chatCore.saveChatContextCompactionMode(" in ui
assert "_compactionMode = summary.contextCompactionMode;" in ui
assert "await _loadSummary(allowCompacting: true)" in ui
assert "DropdownButton<core_proxy.ContextCompactionMode>" in panel
assert "core_proxy.ContextCompactionMode.compact" in panel and "core_proxy.ContextCompactionMode.dynamic" in panel
for locale in ("en", "zh", "fr", "ru"):
    catalog = json.loads(read(f"apps/flutter/app/lib/l10n/app_{locale}.arb"))
    for key in ("contextCompactionModeLabel", "contextCompactionModeCompact", "contextCompactionModeDynamic", "contextCompactionModeCompactHint", "contextCompactionModeDynamicHint", "contextCompactionDynamicAction", "contextCompactionModeSaveFailed"):
        assert catalog[key]
    assert "{error}" in catalog["contextCompactionModeSaveFailed"]
print("PASS Flutter mode selector, estimate refresh and localized copy (source only)")

context = read("plugins/packages/shared/context/runtime.ts")
prepare = section(context, "async function prepare(", "/** Builds only the request projection")
assert prepare.index('acbContextMode !== "dynamic"') < prepare.index("const actor = binding(request)")
assert 'if (request.metadata?.acbContextEstimate === true) return estimateView(request);' in prepare
assert 'view.mode = "dynamic";' in prepare
assert 'current.value.auto || request.metadata?.acbContextMaintenance === true' in prepare
hook = section(context, "export async function onPrivateContext(", "/** The independent estimate hook")
assert 'payload.metadata.acbContextMode !== "dynamic"' in hook
assert 'acbContextMaintenanceApplied: true' in hook and 'if (maintenance) throw error;' in hook
assert 'return null;' in hook
projection = section(context, "async function estimateView(", "function structuredView(")
assert 'if (bound === null) return request.history;' in projection
assert "restoreOriginals(db, actor, request.history)" in projection
assert "staleReplacements(db, view, originals)" in projection
for mutation in (".commit(", "await save(", "await compact(", "adapter?.", "Tools.Chat.call(", "purgeChat("):
    assert mutation not in projection, mutation
estimate_hook = section(context, "export async function onPrivateContextEstimate(", 'let cleanupCursor = "";')
assert 'CHANNEL + ".estimate"' in estimate_hook and 'CHANNEL + ".prepare"' not in estimate_hook
assert 'registerPromptEstimateFinalizeHook' in context and 'function: onPrivateContextEstimate' in context
for package in ("coding_suite", "character_cards"):
    main = read(f"plugins/packages/buildin/{package}/src/main.ts")
    assert re.search(r"export\s*\{[^}]*onPrivateContextEstimate[^}]*\}", main, re.S), package
print("PASS dynamic-only adapter, maintenance acknowledgement and read-only estimate exports (source only)")

guard = section(context, 'CHANNEL + ".summary_guard"', 'ToolPkg.ipc.on(CHANNEL + ".prepare"')
assert guard.index("await nativeChat(") < guard.index('if (bound === null) return { protected: false, mode: "compact" }')
assert 'privateScope(chat, request.participantId) !== bound.value.scope' in guard
assert "await assertSource(entry.value)" in guard
assert "entry.value.tasks.some(active)" in guard and "segment.pinned" in guard
model = read("plugins/packages/shared/context/model.ts")
protection = section(model, "export function protectedSegments(", "/** Resolves complete semantic tool groups")
assert "segment.pinned || segment.hardProtected" in protection
assert "task === undefined || active(task)" in protection
assert "for (const dependency of segment.dependencies)" in protection
compaction = section(context, "async function compact(", "/** All model-facing actions")
assert compaction.index("await adapter?.checkpoint(") < compaction.index("await save(")
assert "await assertResources(resources(artifact.value.turn))" in compaction
assert 'if (group.some(id => keep.has(id))) throw new Error("PROTECTED_SEGMENT:' in compaction
print("PASS compact fallback guard, active task/dependency protection and verified source preservation (source only)")
