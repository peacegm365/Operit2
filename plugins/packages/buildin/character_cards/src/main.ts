import { registerWorkflowRecall } from "../../../shared/memory/workflow";
export { onWorkflowRecall } from "../../../shared/memory/workflow";
import { registerMemoryAdmin } from "../../../shared/memory/admin";
import { CharacterMemoryDatabase as AcbMemoryDatabase } from "./storage/memory";
import { memoryToolRequest, roleMemoryOwners } from "./memory-access";
import CollaborationPanel from "./ui/acb-collaboration/index.ui.js";
import ContextEntry from "./ui/acb-controls/index.ui.js";
import { registerPublicContextService, registerPublicContextHook } from "../../../shared/collaboration/runtime";
export { onPublicContext, onPublicTool, onPublicClock } from "../../../shared/collaboration/runtime";
registerPublicContextService();
import ContextPanel from "./ui/acb-context/index.ui.js";
import { registerContextService, registerContextHook, onPrivateContext } from "../../../shared/context/runtime";
export { onPrivateContext, onPrivateContextEstimate, onContextCleanup } from "../../../shared/context/runtime";
import { checkpointTurns } from "../../../shared/memory/updates";
registerContextService({ async checkpoint(chatId, participantId, history) {
  if (!participantId || participantId === "model:chat" || !(await (await getService()).readGlobalMemoryPreferences()).autoUpdateEnabled) return;
  const owner = await dispatchDomain("memory.resolveOwner", { characterId: participantId });
  await roleMemoryUpdater.checkpointNow({ ownerKey: (owner.kind === "CHARACTER" ? "character:" : "shared:") + owner.id, chatId, participantId, turns: checkpointTurns(history) });
} });
import { memoryHistory, restoreMemory } from "./memory-history";
import { enqueueRoleCheckpoint, appendRoleReply, runLiveMemoryTick, onRoleMemoryCheckpoint, onLiveMemoryInterval, roleMemoryUpdater } from "./live-memory";
import memoryMenuScreen from "./ui/chat-input-memory/index.ui.js";
import memoryStatusScreen from "./ui/memory-status/index.ui.js";
import memoryScreen from "./ui/memory/index.ui.js";
import screen from "./ui/main/index.ui.js";
import attachmentScreen from "./ui/memory-attachment/index.ui.js";
import sidebarScreen from "./ui/chat-sidebar/index.ui.js";
import selectionScreen from "./ui/selection/index.ui.js";
import inputMenuScreen from "./ui/chat-input-menu/index.ui.js";
import groupExecutionScreen from "./ui/group-execution/index.ui.js";
import { registerUiRequestChannel, registerServiceLifecycle, register } from "./host";
import { registerDomainCommands } from "./commands";
import { registerDomainApis } from "./public-api";
import { connectDirectorySources, dispatchDomain, getService } from "./service-runtime";
import { registerUiContributionApis } from "./ui-contributions";
import { registerMemoryJobHooks } from "./memory-jobs/hooks";
import { registerMemoryRecallHook } from "./memory-recall";
import { registerToolPolicies } from "./runtime-tools/policy";
import { registerChatInitialization } from "./chat-lifecycle";
import { registerGroupExecutionHooks } from "./group-execution/hooks";
import { registerSidebarChannel, chatSidebarPrepareApi } from "./ui-sidebar";
import { registerChatViewTheme } from "./chat-view-theme";
import { registerSelectionSettingsAccess } from "./selection-settings";
export * from "./commands";
export * from "./public-api";
export { onServiceInitialize } from "./host";
export { onMemoryMessagePersisted, onMemoryInterval } from "./memory-jobs/hooks";
export { onMemoryIndex } from "./memory-recall";
export { onRoleMemoryCheckpoint, onLiveMemoryInterval } from "./live-memory";
export { toolCallPolicy, toolPromptPolicy } from "./runtime-tools/policy";
export { beforeChatCreate } from "./chat-lifecycle";
export { onChatViewTheme } from "./chat-view-theme";
export { onGroupInputSubmit } from "./group-execution/hooks";
export { chatContextActionsApi, chatListSectionsApi, chatModelSelectionApi } from "./ui-contributions";
export { chatSidebarPrepareApi } from "./ui-sidebar";
import { definition } from "./definition";
/** Connects lazy directory readers for every evaluated runtime, not just the registration-only module. */
connectDirectorySources({
  /** Reads the actual configured model directory only when the shared service requests it. */
  listModels: async () => (await Tools.Models.listSummaries()).models,
  /** Reads the actual TTS directory without opening storage during registration. */
  listTtsConfigs: async () => (await Tools.Tts.listConfigs()).configs,
  /** Reads complete real builtin, package, skill and MCP sources through the canonical tool-source catalog. */
  readToolCatalog: () => Tools.Catalog.readToolSources(),
});
/** Connects independent configuration capabilities in every evaluated execution runtime. */
registerSelectionSettingsAccess();
/** Declares IPC handlers when the main runtime is evaluated; no business service is opened. */
registerUiRequestChannel();
/** Registers the actual embedded-sidebar catalog IPC without reading host metadata or opening the business store. */
registerSidebarChannel();
ToolPkg.ipc.on("character.acb.memory.read", memoryToolRequest);
ToolPkg.ipc.on("character.acb.memory.invalidate", (request: { chatId: string }) => roleMemoryUpdater.invalidate(request.chatId));
ToolPkg.ipc.on("character.acb.checkpoint", enqueueRoleCheckpoint);
ToolPkg.ipc.on("character.acb.reply", appendRoleReply);
ToolPkg.ipc.on("character.acb.tick", runLiveMemoryTick);
ToolPkg.ipc.on("character.acb.memory.status", roleMemoryStatus);
ToolPkg.ipc.on("character.acb.memory.retry", retryRoleMemory);
ToolPkg.ipc.on("character.acb.memory.history", readRoleMemoryHistory);
ToolPkg.ipc.on("character.acb.memory.restore", restoreRoleMemory);

/** Exposes only operational state after validating the selected memory owner. */
export async function roleMemoryStatus(request: { ownerKey: string }) {
  await dispatchRoleMemorySettings(request.ownerKey);
  return roleMemoryUpdater.status(request.ownerKey);
}

/** Retries failed background updates for the exact owner selected by the memory UI. */
export async function retryRoleMemory(request: { ownerKey: string }) {
  await dispatchRoleMemorySettings(request.ownerKey);
  return roleMemoryUpdater.retry(request.ownerKey);
}

async function dispatchRoleMemorySettings(ownerKey: string): Promise<void> {
  if (typeof ownerKey !== "string" || !ownerKey.trim()) throw new Error("Invalid memory owner");
  await dispatchDomain("memory.index", { ownerKey, limit: 1 });
}

/** The editor can inspect archives; the primary model has no mutation tool. */
export async function readRoleMemoryHistory(request: { ownerKey: string; id?: string; after?: string }) {
  await dispatchRoleMemorySettings(request.ownerKey);
  if (request.id !== undefined && (typeof request.id !== "string" || !request.id.trim())) throw new Error("Invalid memory id");
  if (request.after !== undefined && typeof request.after !== "string") throw new Error("Invalid history cursor");
  return memoryHistory(request.ownerKey, request.id, request.after ?? "");
}

/** Restores only an explicitly selected tombstone under its exact version. */
export async function restoreRoleMemory(request: { ownerKey: string; id: string; expectedVersion: string }) {
  await dispatchRoleMemorySettings(request.ownerKey);
  if (typeof request.expectedVersion !== "string" || !request.expectedVersion) throw new Error("Invalid deleted-memory version");
  return restoreMemory(request.ownerKey, request.id, request.expectedVersion);
}

/** Registers plugin-owned domain commands, typed public APIs, and independent character/memory/sidebar surfaces. */
export function registerToolPkg(): boolean {
    registerWorkflowRecall(acbMemoryAccess);
    registerPublicContextHook();
    ToolPkg.registerUiRoute({ id: "acb-collaboration", route: "toolpkg:com.operit.character_cards:ui:acb-collaboration", runtime: "compose_dsl", screen: CollaborationPanel, title: "会话协作" });
    registerContextHook();
    ToolPkg.registerUiRoute({ id: "acb-context", route: "toolpkg:com.operit.character_cards:ui:acb-context", runtime: "compose_dsl", screen: ContextPanel, title: "上下文管理" });
    ToolPkg.registerChatComposerSlot({ id: "acb-context-controls", slot: "above_input", screen: ContextEntry, order: 30 });
  registerDomainCommands();
  registerDomainApis();
  registerServiceLifecycle();
  registerMemoryJobHooks();
  registerMemoryRecallHook();
  ToolPkg.registerPromptFinalizeHook({ id: "character-memory-checkpoint", includeToolRounds: true, function: onRoleMemoryCheckpoint });
  ToolPkg.registerHostEventHook({ id: "character-memory-live", source: "interval", trigger: { kind: "interval", intervalMs: 1000 }, function: onLiveMemoryInterval });
  registerToolPolicies();
  registerChatInitialization();
  registerChatViewTheme();
  registerGroupExecutionHooks();
  registerUiContributionApis();
  ToolPkg.registerApi({ name: "chat.sidebar.prepare", function: chatSidebarPrepareApi });
  return register(definition, screen, attachmentScreen, sidebarScreen, selectionScreen, groupExecutionScreen, memoryScreen, inputMenuScreen, memoryMenuScreen, memoryStatusScreen);
}


const acbMemoryAccess = { invalidate: (ownerKey: string) => roleMemoryUpdater.invalidateOwner(ownerKey), closeAfter: true, open: () => AcbMemoryDatabase.open(), owners: roleMemoryOwners };
registerMemoryAdmin(acbMemoryAccess);
