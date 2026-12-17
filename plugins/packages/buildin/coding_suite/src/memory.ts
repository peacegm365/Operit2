import type { Storage } from "../../../../types/v201/storage";
import { MemoryUpdater, checkpointTurns } from "../../../shared/memory/updates";
import { config, type Binding } from "./config";
import { openMemory, projectOwner, saveSummary, jobBinding, boundProjectOwner } from "./store";

export const memoryUpdater = new MemoryUpdater({
    database: openMemory,
    async authorized(checkpoint) {
        if (!(await config()).memoryEnabled) return false;
        try { return await boundProjectOwner(checkpoint) === checkpoint.ownerKey; } catch { return false; }
    },
    async source(_checkpoint, id, title, content, previous) {
        const now = Date.now(), record = (previous?.record ?? {}) as Storage.ValueObject;
        return { record: { ...record, id, title, content, source: "memory_model", createdAt: record.createdAt ?? now, updatedAt: now } };
    },
});

/** Captures the actual model working context before initial requests and after tool results. */
export async function enqueueCheckpoint(request: { chatId: string; binding: Binding; history: ToolPkg.PromptTurn[] }): Promise<void> {
    await memoryUpdater.enqueue({ ownerKey: projectOwner(request.binding), chatId: request.chatId, participantId: null, turns: checkpointTurns(request.history) });
}

/** Final replies extend their already-captured context; no history from another role is reconstructed. */
export async function enqueueMemory(payload: ToolPkg.ChatMessageEventPayload): Promise<void> {
    if ((payload.sender !== "ai" && payload.sender !== "assistant") || !payload.chatId || !payload.content?.trim()) return;
    const binding = (await config()).bindings[payload.chatId];
    if (binding) await memoryUpdater.append(projectOwner(binding), payload.chatId, null, payload.content);
}

let running = false;
/** Runs live MEMORY updates; saved jobs from the former timeline writer migrate without being discarded. */
export async function runMemoryJob(): Promise<void> {
    if (running) return;
    running = true;
    try {
        const settings = await config();
        if (!settings.memoryEnabled) return;
        const legacy = settings.jobs.find(job => job.error === null);
        if (legacy) {
            try {
                if (legacy.summary !== null) await saveSummary(legacy.path, legacy.id, legacy.timestamp, legacy.chatId, legacy.summary);
                else await memoryUpdater.enqueue({ ownerKey: projectOwner(jobBinding(legacy.path)), chatId: legacy.chatId, participantId: null,
                    turns: legacy.turns.map(turn => ({ kind: turn.kind, content: turn.content })) });
                settings.jobs = settings.jobs.filter(job => job.id !== legacy.id);
                await PluginConfig.flush(settings);
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                settings.jobs = settings.jobs.map(job => job.id === legacy.id ? { ...job, error: message } : job);
                await PluginConfig.flush(settings);
                await Tools.System.toast("旧编程记忆迁移失败：" + message);
            }
        }
        await memoryUpdater.tick();
    } finally { running = false; }
}

export async function retryMemoryJobs(): Promise<void> {
    const settings = await config();
    settings.jobs = settings.jobs.map(job => ({ ...job, error: null }));
    await PluginConfig.flush(settings);
    await memoryUpdater.retry();
}
