import { GIT_POLICY } from "./git";
import { config, join, type Binding } from "./config";
import { migrateTimeline, projectIndex } from "./store";
import { withMemoryIndex, withMemoryRecall } from "../../../shared/memory";

/** Refreshes project context in the main runtime, including edits made since the last request. */
export async function composeContext(request: { binding: Binding }): Promise<string> {
    const settings = await config();
    const sections: string[] = [GIT_POLICY];
    if (settings.prompt.trim() !== "") sections.push(settings.prompt);
    if (request.binding.workspace !== null) {
        const path = join(request.binding.workspace, "AGENTS.md");
        const file = await Tools.Files.exists(path);
        if (file.exists) {
            if (file.isDirectory) throw new Error("Workspace AGENTS.md must be a file");
            sections.push("Project instructions (" + path + "):\n" + (await Tools.Files.read(path)).content);
        }
    }

    return sections.join("\n\n");
}

/** Prepends fresh coding instructions to the same system prompt used by character cards. */
export async function onCodingPrompt(event: ToolPkg.SystemPromptComposeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if (payload.stage !== "compose_system_prompt_sections" || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    if (typeof payload.systemPrompt !== "string") throw new Error("Coding Suite requires the composed system prompt");
    const binding = promptBinding(payload.metadata);
    const content = await ToolPkg.ipc.call<{ binding: Binding }, string>("coding.context", { binding }, { targetRuntime: "main" });
    return content === "" ? null : { systemPrompt: content + "\n\n" + payload.systemPrompt };
}

/** Records the memory destination without changing the persisted model input. */
export async function onCodingBinding(event: ToolPkg.PromptFinalizeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if (payload.stage !== "before_send_to_model" || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    await ToolPkg.ipc.call("coding.binding", { chatId: payload.chatId, binding: promptBinding(payload.metadata) }, { targetRuntime: "main" });
    return null;
}

/** Persists the executing conversation's authoritative destination in the main runtime. */
export async function recordBinding(request: { chatId: string; binding: Binding }): Promise<void> {
    const settings = await config();
    const previous = settings.bindings[request.chatId];
    if (previous?.base !== request.binding.base || previous?.workspace !== request.binding.workspace || previous?.group !== request.binding.group || previous?.projectId !== request.binding.projectId) {
        settings.bindings = { ...settings.bindings, [request.chatId]: request.binding };
        await PluginConfig.flush(settings);
    }
}

/** Resolves coding context from the same Host-owned roots used by file tools. */
export function promptBinding(metadata: ToolPkg.HookMetadata | undefined): Binding {
    const workspace = metadata?.workspacePath;
    const output = metadata?.outputPath;
    if (workspace !== null && workspace !== undefined && (typeof workspace !== "string" || workspace === "")) throw new Error("Invalid workspace VFS path");
    const scope = metadata?.acbScope;
    const group = scope !== null && typeof scope === "object" && !Array.isArray(scope) ? scope.groupId : undefined;
    if (group !== undefined && group !== null && (typeof group !== "string" || !group.trim())) throw new Error("Invalid host memory group");
    const projectId = scope !== null && typeof scope === "object" && !Array.isArray(scope) && typeof scope.projectId === "string" ? scope.projectId : undefined;
    return typeof workspace === "string" ? { base: workspace, workspace, group: group as string | null | undefined, projectId }
        : { base: requireOutputPath(output), workspace: null, group: group as string | null | undefined, projectId };
}

/** Requires the host's actual conversation output binding when no workspace is selected. */
function requireOutputPath(value: unknown): string {
    if (typeof value !== "string" || value === "") throw new Error("Coding Suite requires the host conversation output path");
    return value;
}

/** Replaces the ephemeral index after compaction and before each model request. */
export async function onCodingMemoryIndex(event: ToolPkg.PromptFinalizeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
    const payload = event.eventPayload;
    if ((payload.stage !== "before_send_to_model" && payload.stage !== "before_model_request") || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    const index = await ToolPkg.ipc.call<{ binding: Binding }, import("../../../shared/memory").MemoryIndex>("coding.memory.index", { binding: promptBinding(payload.metadata) }, { targetRuntime: "main" });
    const intent = (payload.preparedHistory ?? []).filter(turn => turn.kind === "USER").slice(-1).map(turn => turn.content).join("\n");
    const recall = await ToolPkg.ipc.call("coding.memory.recall", { binding: promptBinding(payload.metadata), intent }, { targetRuntime: "main" });
    return { preparedHistory: withMemoryRecall(withMemoryIndex(payload.preparedHistory ?? [], [index], "Use coding_memory.search_memory / read_memory for details. The independent MEMORY model owns updates. Index pages are bounded; search for older records."), recall as unknown[]) };
}

/** Migration runs only on real sends; independent estimates stay read-only. */
export async function onCodingMemoryMigration(event: ToolPkg.PromptFinalizeHookEvent): Promise<null> {
    const payload = event.eventPayload;
    if (payload.stage === "before_send_to_model" && payload.promptFunctionType === "CHAT" && payload.chatId) {
        await ToolPkg.ipc.call("coding.memory.migrate", { binding: promptBinding(payload.metadata) }, { targetRuntime: "main" });
    }
    return null;
}

export async function readProjectIndex(request: { binding: Binding }) { return projectIndex(request.binding); }
export async function importProjectTimeline(request: { binding: Binding }) {
    await migrateTimeline(request.binding);
}

/** Stores a working checkpoint quickly; the Host clock runs MEMORY concurrently. */
export async function onCodingMemoryCheckpoint(event: ToolPkg.PromptFinalizeHookEvent): Promise<null> {
    const payload = event.eventPayload;
    if ((payload.stage !== "before_send_to_model" && payload.stage !== "before_model_request") || payload.promptFunctionType !== "CHAT" || !payload.chatId) return null;
    await ToolPkg.ipc.call("coding.memory.checkpoint", { chatId: payload.chatId, binding: promptBinding(payload.metadata), history: payload.preparedHistory ?? [] }, { targetRuntime: "main" });
    return null;
}
