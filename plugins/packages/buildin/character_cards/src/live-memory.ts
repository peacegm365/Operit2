import { nativeChat } from "../../../shared/host-state";
import { memoryScope } from "../../../shared/memory";
import { chatSelection } from "./chat-storage";
import { parseChatSelection } from "./chat-bindings";
import type { Storage } from "../../../../types/v201/storage";
import { MemoryUpdater, checkpointTurns, type Checkpoint } from "../../../shared/memory/updates";
import { CharacterMemoryDatabase } from "./storage/memory";
import { dispatchDomain, getService } from "./service-runtime";
import { embedTexts } from "./memory-jobs/embeddings";
import { readMessageAuthor } from "./chat-storage";
import type { Memory } from "./model";

let database: Promise<CharacterMemoryDatabase> | undefined;
function openMemory() { return database ??= CharacterMemoryDatabase.open().catch(error => { database = undefined; throw error; }); }

export const roleMemoryUpdater = new MemoryUpdater({
  database: openMemory,
  async authorized(checkpoint) {
    if (!checkpoint.participantId || checkpoint.participantId === "model:chat") return false;
    if (!(await (await getService()).readGlobalMemoryPreferences()).autoUpdateEnabled) return false;
    try {
      await nativeChat(checkpoint.chatId);
      const selected = parseChatSelection(await chatSelection(checkpoint.chatId));
      if (selected.kind === "model" || selected.kind === "card" && selected.id !== checkpoint.participantId) return false;
      if (selected.kind === "group" && !(await dispatchDomain("group.get", { id: selected.id })).members.some(member => member.characterCardId === checkpoint.participantId)) return false;
    } catch { return false; }
    const owner = await dispatchDomain("memory.resolveOwner", { characterId: checkpoint.participantId });
    const key = (owner.kind === "CHARACTER" ? "character:" : "shared:") + owner.id;
    return key === checkpoint.ownerKey && (await (await openMemory()).get("owners", key)) !== null;
  },
  async source(checkpoint, id, title, content, previous) {
    const existing = previous?.record as unknown as Memory | undefined;
    if (existing?.isDocumentNode) throw new Error("The memory model cannot replace an imported document");
    const occupied = await (checkpoint.source ? (await openMemory()).scoped(memoryScope(checkpoint.source)) : await openMemory()).select("memories", checkpoint.ownerKey, "json_extract(value,'$.record.title')=? AND json_extract(value,'$.record.id')<>?", [title, id], 1);
    if (occupied.length) throw new Error("Memory title already exists; the MEMORY model must read it before updating");
    const now = Date.now();
    const record: Memory = { uuid: id, contentType: "text/plain", source: "memory_model", credibility: 0.5, importance: 0.5,
      documentPath: null, isDocumentNode: false, chunkIndexFilePath: null, folderPath: null, createdAt: now,
      lastAccessedAt: now, tags: [], properties: [], ...existing, id, title, content, updatedAt: now };
    const settings = await dispatchDomain("memory.settings.read", { ownerKey: checkpoint.ownerKey });
    const embedding = settings.cloudEmbeddingEnabled ? (await embedTexts([content], settings))[0] : null;
    return { record: record as unknown as Storage.Value, embedding: embedding as unknown as Storage.Value };
  },
  async rules(checkpoint) {
    return (await dispatchDomain("memory.settings.read", { ownerKey: checkpoint.ownerKey })).memoryExtractionCustomRules;
  },
});

/** The main-runtime channel receives only host-prepared context, never model-authored owner parameters. */
export async function enqueueRoleCheckpoint(checkpoint: Checkpoint): Promise<void> { await roleMemoryUpdater.enqueue(checkpoint); }

export async function onRoleMemoryCheckpoint(event: ToolPkg.PromptFinalizeHookEvent): Promise<null> {
  const payload = event.eventPayload, context = payload.metadata?.executionContext;
  if ((payload.stage !== "before_send_to_model" && payload.stage !== "before_model_request") || payload.promptFunctionType !== "CHAT" || !context?.chatId || !context.participantId || context.participantId === "model:chat") return null;
  if (!(await (await getService()).readGlobalMemoryPreferences()).autoUpdateEnabled) return null;
  const owner = await dispatchDomain("memory.resolveOwner", { characterId: context.participantId });
  await ToolPkg.ipc.call("character.acb.checkpoint", { ownerKey: (owner.kind === "CHARACTER" ? "character:" : "shared:") + owner.id,
    chatId: context.chatId, participantId: context.participantId, turns: checkpointTurns(payload.preparedHistory ?? []) }, { targetRuntime: "main" });
  return null;
}

/** Extends the exact author's captured context after final persistence, including conversations without tools. */
export async function appendRoleReply(payload: ToolPkg.ChatMessageEventPayload): Promise<void> {
  if ((payload.sender !== "ai" && payload.sender !== "assistant") || !payload.chatId || !payload.content?.trim()) return;
  if (typeof payload.timestamp !== "number" || !Number.isSafeInteger(payload.timestamp) || payload.timestamp < 0) throw new Error("Invalid persisted message timestamp");
  if (typeof payload.selectedVariantIndex !== "number" || !Number.isSafeInteger(payload.selectedVariantIndex) || payload.selectedVariantIndex < 0 || payload.selectedVariantIndex > 2147483647) throw new Error("Invalid persisted message selected variant index");
  const participantId = await readMessageAuthor(payload.chatId, payload.timestamp, payload.selectedVariantIndex);
  if (!participantId || participantId === "model:chat") return;
  const owner = await dispatchDomain("memory.resolveOwner", { characterId: participantId });
  await roleMemoryUpdater.append((owner.kind === "CHARACTER" ? "character:" : "shared:") + owner.id, payload.chatId, participantId, payload.content);
}

export async function runLiveMemoryTick(): Promise<void> {
  if ((await (await getService()).readGlobalMemoryPreferences()).autoUpdateEnabled) await roleMemoryUpdater.tick();
}

/** Keeps job processing and checkpoint writes in the same main-runtime queue. */
export async function onLiveMemoryInterval(): Promise<void> {
  await ToolPkg.ipc.call("character.acb.tick", {}, { targetRuntime: "main" });
}
