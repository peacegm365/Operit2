import Screen from "./ui/panel.ui.js";
import Conversation from "./ui/conversation.ui.js";
import Settings from "./ui/settings.ui.js";
import { CONVERSATION_ROUTE } from "./ui/shared.js";
import { decodeRequest, receive, registerService } from "./service.js";
import { requireText } from "./model.js";
import { onAgentContext, onAgentTool } from "./context.js";
export { onAgentContext, onAgentTool } from "./context.js";

registerService();

/** Dependency calls retain their native chat identity instead of accepting a claimed parent. */
export async function agentRequest(event: ToolPkg.PublicApiEvent<unknown>) {
  requireText(event.callerPackage, "authenticated calling package");
  const chatId = requireText(getChatId(), "authenticated chatId");
  const request = decodeRequest(event.payload);
  if (request.parentChatId !== chatId) throw new Error("FORBIDDEN: dependency request must use the authenticated chat");
  if (request.action === "spawn" && request.participantId !== (getCallerParticipantId() ?? null)) throw new Error("FORBIDDEN: dependency participant must match the native caller");
  return receive(request);
}

/** Registers the same platform-independent composer contribution for every supported chat input style. */
export function registerToolPkg(): boolean {
  ToolPkg.registerToolLifecycleHook({ id: "subagents-analysis-policy", function: onAgentTool });
  ToolPkg.registerPromptFinalizeHook({ id: "subagents-context", includeToolRounds: true, function: onAgentContext });
  ToolPkg.registerPromptEstimateFinalizeHook({ id: "subagents-context-estimate", function: onAgentContext });
  ToolPkg.registerApi({ name: "agents.request", function: agentRequest });
  ToolPkg.registerUiRoute({ id: "conversation", route: CONVERSATION_ROUTE, runtime: "compose_dsl", screen: Conversation,
    keepAlive: true, title: { zh: "子代理会话", en: "Subagent conversation" } });
  ToolPkg.registerNavigationEntry({ id: "conversation", route: CONVERSATION_ROUTE, surface: "workspace",
    title: { zh: "子代理会话", en: "Subagent conversation" }, icon: "account_tree" });
  ToolPkg.registerChatComposerSlot({ id: "subagents", slot: "above_input", screen: Screen, order: 20, keepAlive: true });
  ToolPkg.registerToolboxUiModule({ id: "subagents_settings", runtime: "compose_dsl", screen: Settings, params: {}, title: { zh: "子代理设置", en: "Subagent Settings" } });
  return true;
}

/** Proves that the package main module can execute without creating conversations or tasks. */
export function test_connection(): { passed: boolean } {
  return { passed: true };
}

/** Checks the actual Chat SDK through a read-only host operation without starting model generation. */
export async function test_tool_call(): Promise<{ passed: boolean; message: string }> {
  await Tools.Chat.listChats({ limit: 1 });
  return { passed: true, message: "Chat SDK read succeeded. Model execution requires an explicit spawn_agent task." };
}
