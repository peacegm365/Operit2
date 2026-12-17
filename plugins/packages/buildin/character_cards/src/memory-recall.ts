import { memorySource } from "../../../shared/host-state";
import { roleMemoryOwners } from "./memory-access";
import { CharacterMemoryDatabase } from "./storage/memory";
import { memoryScope, withMemoryIndex, withMemoryRecall, type MemoryIndex } from "../../../shared/memory";

/** Rebuilds a bounded read-only index from the selected role and readable shared mounts. */
export async function onMemoryIndex(event: ToolPkg.PromptFinalizeHookEvent): Promise<ToolPkg.PromptHookObjectResult | null> {
  const payload = event.eventPayload;
  if ((payload.stage !== "before_send_to_model" && payload.stage !== "before_model_request") || payload.promptFunctionType !== "CHAT") return null;
  const context = payload.metadata?.executionContext;
  if (!context?.chatId || !context.participantId || context.participantId === "model:chat") return null;
  const participantId = context.participantId;
  const owners = await roleMemoryOwners(context.chatId, participantId);
  const database = (await CharacterMemoryDatabase.open()).scoped(memoryScope(await memorySource(context.chatId)));
  try {
    const indexes: MemoryIndex[] = [];
    for (const ownerKey of owners) indexes.push(await database.index(ownerKey, "", "", 100));
    const intent = (payload.preparedHistory ?? []).filter(turn => turn.kind === "USER").slice(-1).map(turn => turn.content).join("\n");
    const recalled = [];
    for (const ownerKey of owners) recalled.push(...await database.recall(ownerKey, intent));
    return { preparedHistory: withMemoryRecall(withMemoryIndex(payload.preparedHistory ?? [], indexes,
      "Use character_memory.search_memory_index to search titles or follow next with after and target_owner_key; use get_memory_by_title / query_memory to read relevant details. Only the index is included; read relevant bodies on demand. An independent MEMORY model maintains durable facts. Shared mounts retain their read permissions. Follow each index page cursor when needed."), recalled.slice(0, 4)) };
  } finally { await database.close(); }
}

/** Shares the same side-effect-free index refresh with independent token estimates. */
export function registerMemoryRecallHook(): void {
  ToolPkg.registerPromptFinalizeHook({ id: "character-memory-index", includeToolRounds: true, function: onMemoryIndex });
  ToolPkg.registerPromptEstimateFinalizeHook({ id: "character-memory-index-estimate", function: onMemoryIndex });
}
