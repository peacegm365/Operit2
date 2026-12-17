#!/usr/bin/env python3
"""Team dialogue/model/error source contracts only; no TypeScript or native runtime is executed."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = "plugins/packages/external/subagents/"
CORE = "core/crates/runtime/application/src/services/"


def read(path):
    return (ROOT / path).read_text()


def section(source, start, end):
    return source.split(start, 1)[1].split(end, 1)[0]


tools = read(PACKAGE + "src/tools.ts")
metadata = json.loads(re.search(r"/\* METADATA\s+([\s\S]*?)\*/", tools).group(1))
names = [tool["name"] for tool in metadata["tools"]]
assert len(names) == len(set(names)), "tool metadata must have unique names"
assert all(re.search(r"export async function " + re.escape(name) + r"\(", tools) for name in names)
assert {"agent_message", "read_agent_chat", "agent_models", "set_agent_model"} <= set(names)
spawn = next(item for item in metadata["tools"] if item["name"] == "spawn_agent")
assert next(item for item in spawn["parameters"] if item["name"] == "name")["required"] is False
assert 'requireText(getChatId(), "authenticated chatId")' in tools
assert "getCallerParticipantId()" in tools
manager = read(PACKAGE + "src/manager.ts")
dialogue = section(manager, "private async dialogue(", "/** Reads only a short public tail")
assert 'targetAgentId === "main_agent"' in dialogue
assert 'this.teamRoot(agent.id) !== root' in dialogue
assert dialogue.index('throw new Error("FORBIDDEN: target') < dialogue.index("this.chat.readDialoguePage(")
assert "page.startIndex !== afterIndex" in dialogue and "page.nextIndex > page.totalMessages" in dialogue
assert "event.messageTimestamp !== undefined" in dialogue
assert "this.teamAgents(rootChatId)" in section(manager, "private nextAgentName(", "/** Role labels")
assert 'this.nextAgentName(this.teamRoot(request.parentChatId))' in manager
policy = read(PACKAGE + "src/collaboration.ts")
assert '"subagents:read_agent_chat"' in policy
assert '"com.operit.subagents/subagents:read_agent_chat"' in policy
assert "|read_agent_chat|report_handoff" in policy
assert "getChatId" not in section(manager, "private actorSource(", "/** Resolves membership")
service = read(PACKAGE + "src/service.ts")
assert 'request.action === "send_user"' in service and 'startsWith("toolpkg_compose_dsl:")' in service
main = read(PACKAGE + "src/main.ts")
assert 'requireText(getChatId(), "authenticated chatId")' in main
assert 'request.parentChatId !== chatId' in main
assert 'request.participantId !== (getCallerParticipantId() ?? null)' in main
bridge = read("core/crates/plugin/javascript-bridge/src/javascript/JsEngine.rs")
assert 'callerContextKey != context.context_key' in bridge
assert '"source"' not in section(service, 'case "message":', 'case "handoff":')
projection = read(PACKAGE + "src/dialogue.ts")
assert 'privateNames.has(name) || privateNames.has(name.replace(' in projection
assert all('"' + tag + '"' in projection for tag in ["thinking", "workspace_attachment", "image_link", "tool_result"])
assert 'source: "data", actorId: null' in projection
print("PASS team-only transcript paging, trusted source selection, private markup filtering and ordered names (source only)")

ui = read(PACKAGE + "src/ui/conversation.ui.ts")
state_keys = re.findall(r'ctx\.useState(?:<[^\n]*?>)?\("([^"]+)"', ui)
assert len(state_keys) == len(set(state_keys)), "UI state identities must not collide"
assert 'type ModelCatalog' in ui and 'DialogueMessage[]' not in ui and 'ModelOption[]' not in ui
assert "Agents.sendUser(" in ui and "Agents.modelSet(" in ui
assert 'sourceLabel(item.source)' in ui and 'readPage(page.nextIndex)' in ui
client = read(PACKAGE + "src/client.ts")
assert client.count('import type { DialoguePage }') == 1
assert read(PACKAGE + "src/api.ts").count('action: "dialogue"') == 1
assert "| ModelBinding | null;" in read(PACKAGE + "src/model.ts")
lang = read(PACKAGE + "src/lang.ts")
assert lang.count('  queued:') == 3
assert 'Tools.Models.listSummaries()' in service
assert '["--json", "chat", "model-show", chatId]' in service
assert '["--json", "chat", "model-set", chatId, "--inherit"]' in service
command = read("core/crates/command/core/src/commands/chat.rs")
show = section(command, "fn show_chat_model(", "/// Sets or clears")
assert '"binding": binding' in show and 'getModelBindingForFunction' not in show
assert '"host.chat.model.selection"' in command
set_model = section(command, "fn set_chat_model(", "/// Parses an explicit")
assert "core.setChatModelBinding(chatId.clone(), selection)" in set_model
assert "show_chat_model(application, &[chatId], output)" in set_model
assert '"model-set" => set_chat_model' in command and '"model-show" => show_chat_model' in command
support = read(CORE + "ProviderRuntimeSupportService.rs")
override = section(support, "fn withNativeChildRequestModelBinding(", "/// Reads the exact configured model")
assert override.index("request.requestModelBinding = None") < override.index("loadChatHistory(")
assert override.index("chat.parentChatId.is_none()") < override.index("ChatModelBindingService::readRaw(")
assert "requestModelBinding: optional(nullable(" in read("plugins/packages/buildin/character_cards/src/domain.ts")
assert "request.requestModelBinding ?? characterModelBinding(card, request.defaultModelBinding)" in read("plugins/packages/buildin/character_cards/src/domain.ts")
binding_service = read(CORE + "ChatModelBindingService.rs")
assert ".getModelProfile(&binding.providerId, &binding.modelId)" in binding_service
assert ".deletePluginExtension(OWNER, &target)" in binding_service
for path in ["core/crates/provider/services/src/chat/EnhancedAIService.rs", CORE + "ChatServiceCore.rs"]:
    source = read(path)
    assert source.count("ChatConfigurationRequest {") == source.count("requestModelBinding: None"), path
print("PASS public UI/model tool wiring, nullable inheritance and native-child role override (source only)")

processing = read(CORE + "core/MessageProcessingDelegate.rs")
formatter = section(processing, "pub fn formatChatError(", "/// Owns resources")
assert "ChatErrorContext::capture(&histories, chatId)" in formatter
assert "currentChatId" not in formatter
callbacks = section(processing, "impl SendMessageCallbacks for MessageProcessingCallbacks", "impl MessageProcessingDelegate")
assert "&self.chatId" in callbacks and "formatChatErrorWithContext(" in callbacks
assert 'self.showToast(formatChatErrorWithContext(&chatId, &notificationContext, message))' in processing
assert 'retryErrors.set_value(Some(formatChatErrorWithContext(' in processing
assert 'titleErrors.set_value(Some(formatChatErrorWithContext(' in processing
assert 'fn model_errors_include_captured_chat_identity_and_original_text()' in processing
assert 'fn chat_error_formatter_handles_missing_title_and_parent_identity()' in processing
coordination = read(CORE + "core/MessageCoordinationDelegate.rs")
assert 'formatChatError(history, chatId,' in coordination
assert '&history, &errorChatId,' in coordination
runtime = read(CORE + "ToolRuntimeSupportService.rs")
functional = section(runtime, "fn callChatModel<'a>(", "/// Finalizes only the originating")
assert 'context.callerChatId' in functional
assert 'formatChatError(&core.chatHistoryDelegate, id, "")' in functional
assert 'Some(format!("{providerErrorPrefix}{error}"))' in functional
assert functional.count('Some(format!("{errorPrefix}{message}"))') == 2
assert 'currentChatIdFlow' not in functional
assert (ROOT / (PACKAGE + "tests/team-dialogue.test.mjs")).is_file()
print("PASS captured-chat error attribution for inference, retries, title, summary and functional model calls (source only)")
print("LIMIT: Node/Rust/Flutter/TypeScript and live model/CLI behavior were not run")
