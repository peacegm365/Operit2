import { gitRequest, onCodingGitTool, onCodingGitFinish } from "./git";
export { onCodingGitTool, onCodingGitFinish } from "./git";
import { registerWorkflowRecall } from "../../../shared/memory/workflow";
export { onWorkflowRecall } from "../../../shared/memory/workflow";
import { registerMemoryAdmin } from "../../../shared/memory/admin";
import { memoryScope } from "../../../shared/memory";
import CollaborationPanel from "./ui/acb-collaboration/index.ui.js";
import ContextEntry from "./ui/acb-controls/index.ui.js";
import { registerPublicContextService, registerPublicContextHook } from "../../../shared/collaboration/runtime";
export { onPublicContext, onPublicTool, onPublicClock } from "../../../shared/collaboration/runtime";
registerPublicContextService();
import ContextPanel from "./ui/acb-context/index.ui.js";
import { registerContextService, registerContextHook, onPrivateContext } from "../../../shared/context/runtime";
export { onPrivateContext, onPrivateContextEstimate, onContextCleanup } from "../../../shared/context/runtime";
import { checkpointTurns } from "../../../shared/memory/updates";
import { projectOwner } from "./store";
registerContextService({ async checkpoint(chatId, _participantId, history) {
  const settings = await config();
  if (!settings.memoryEnabled) return;
  const binding = settings.bindings[chatId];
  if (!binding) throw new Error("MEMORY_UNAVAILABLE: project binding is unavailable");
  await memoryUpdater.checkpointNow({ ownerKey: projectOwner(binding), chatId, participantId: null, turns: checkpointTurns(history) });
} });
import { boundProjectOwner, openMemory } from "./store";
import screen from "./settings.ui.js";
import { config } from "./config";
import { composeContext, recordBinding, onCodingPrompt, onCodingBinding, onCodingMemoryIndex, onCodingMemoryMigration, readProjectIndex, importProjectTimeline, onCodingMemoryCheckpoint } from "./prompt";
import { enqueueMemory, runMemoryJob, retryMemoryJobs, enqueueCheckpoint, memoryUpdater } from "./memory";

export { onCodingPrompt, onCodingBinding, onCodingMemoryIndex, onCodingMemoryMigration, onCodingMemoryCheckpoint } from "./prompt";

registerMemoryAdmin({ open: openMemory, invalidate: ownerKey => memoryUpdater.invalidateOwner(ownerKey), async owners(chatId) { return [await boundProjectOwner({ chatId })]; } });
ToolPkg.ipc.on("coding.git", gitRequest);
ToolPkg.ipc.on("coding.context", composeContext);
ToolPkg.ipc.on("coding.memory.index", readProjectIndex);
ToolPkg.ipc.on("coding.memory.recall", async (request: { binding: import("./config").Binding; intent: string }) => (request.binding.projectId ? (await openMemory()).scoped(memoryScope({ projectId: request.binding.projectId, groupId: request.binding.group ?? null })) : await openMemory()).recall(projectOwner(request.binding), request.intent));
ToolPkg.ipc.on("coding.memory.owner", boundProjectOwner);
ToolPkg.ipc.on("coding.memory.migrate", importProjectTimeline);
ToolPkg.ipc.on("coding.binding", recordBinding);
ToolPkg.ipc.on("coding.memory.enqueue", enqueueMemory);
ToolPkg.ipc.on("coding.memory.checkpoint", enqueueCheckpoint);
ToolPkg.ipc.on("coding.memory.tick", runMemoryJob);
ToolPkg.ipc.on("coding.settings", settingsRequest);

/** Reads and edits the plain prompt independently from character-card configuration. */
export async function settingsRequest(request: { action: "read" | "save" | "retry"; prompt?: string; memoryEnabled?: boolean }) {
    const settings = await config();
    if (request.action === "save") {
        if (typeof request.prompt !== "string" || typeof request.memoryEnabled !== "boolean") throw new Error("Invalid coding settings");
        settings.prompt = request.prompt;
        settings.memoryEnabled = request.memoryEnabled;
        await PluginConfig.flush(settings);
    } else if (request.action === "retry") await retryMemoryJobs();
    else if (request.action !== "read") throw new Error("Unknown coding settings action");
    const live = await memoryUpdater.status();
    return { prompt: settings.prompt, memoryEnabled: settings.memoryEnabled,
        pending: settings.jobs.length + live.pending + live.processing + live.failed, errors: [...settings.jobs.filter(job => job.error !== null).map(job => job.error), ...live.errors] };
}

/** Enqueues persisted assistant replies through the single main-runtime storage owner. */
export async function onCodingMessage(event: ToolPkg.ChatMessageHookEvent): Promise<void> {
    if (event.eventName !== "message_persisted") return;
    await ToolPkg.ipc.call("coding.memory.enqueue", event.eventPayload, { targetRuntime: "main" });
}

/** Runs the background worker through the same single owner used by prompt and UI requests. */
export async function onCodingClock(): Promise<void> {
    await ToolPkg.ipc.call("coding.memory.tick", {}, { targetRuntime: "main" });
}

/** Registers a coding environment whose activation suspends the character dependency graph. */
export function registerToolPkg(): boolean {
    ToolPkg.registerToolLifecycleHook({ id: "coding-git-required", function: onCodingGitTool });
    ToolPkg.registerMessageTransformHook({ id: "coding-git-delivery", function: onCodingGitFinish });
    registerWorkflowRecall({ open: openMemory, async owners(chatId) { return (await config()).memoryEnabled ? [await boundProjectOwner({ chatId })] : []; } });
    registerPublicContextHook();
    ToolPkg.registerUiRoute({ id: "acb-collaboration", route: "toolpkg:com.operit.coding_suite:ui:acb-collaboration", runtime: "compose_dsl", screen: CollaborationPanel, title: "会话协作" });
    registerContextHook();
    ToolPkg.registerChatLifecycleHook({ id: "acb-context-history", function: onContextHistory });
    ToolPkg.registerUiRoute({ id: "acb-context", route: "toolpkg:com.operit.coding_suite:ui:acb-context", runtime: "compose_dsl", screen: ContextPanel, title: "上下文管理" });
    ToolPkg.registerChatComposerSlot({ id: "acb-context-controls", slot: "above_input", screen: ContextEntry, order: 30 });
    ToolPkg.registerSystemPromptComposeHook({ id: "coding-prompt", function: onCodingPrompt });
    ToolPkg.registerPromptFinalizeHook({ id: "coding-binding", function: onCodingBinding });
    ToolPkg.registerPromptFinalizeHook({ id: "coding-memory-migration", function: onCodingMemoryMigration });
    ToolPkg.registerPromptFinalizeHook({ id: "coding-memory-checkpoint", includeToolRounds: true, function: onCodingMemoryCheckpoint });
    ToolPkg.registerPromptFinalizeHook({ id: "coding-memory-index", includeToolRounds: true, function: onCodingMemoryIndex });
    ToolPkg.registerPromptEstimateFinalizeHook({ id: "coding-memory-index-estimate", function: onCodingMemoryIndex });
    ToolPkg.registerChatMessageHook({ id: "coding-memory-enqueue", function: onCodingMessage });
    ToolPkg.registerHostEventHook({ id: "coding-memory-worker", source: "interval", trigger: { kind: "interval", intervalMs: 1000 }, function: onCodingClock });
    const route = "toolpkg:com.operit.coding_suite:ui:settings";
    const title = { zh: "编程套装", en: "Coding Suite", ru: "Инструменты разработки" };
    ToolPkg.registerUiRoute({ id: "settings", route, title, runtime: "compose_dsl", screen });
    ToolPkg.registerNavigationEntry({ id: "coding-settings", route, title, surface: "toolbox", icon: "Code", order: 160 });
    ToolPkg.registerNavigationEntry({ id: "coding-settings-sidebar", route, title, surface: "main_sidebar_plugins", icon: "Code", order: 160 });
    return true;
}


export async function onContextHistory(event: ToolPkg.ChatLifecycleHookEvent): Promise<ToolPkg.ChatLifecycleHookResult> {
  if (event.eventName === "before_history_truncate" && "chatId" in event.eventPayload) {
    await memoryUpdater.invalidate(event.eventPayload.chatId);
    await ToolPkg.ipc.call("acb.private.context.invalidate", { chatId: event.eventPayload.chatId }, { targetRuntime: "main" });
  }
  return { extension: null };
}
