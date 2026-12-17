import type { DomainInput, DomainOperation, DomainOutput } from "./api";
import type { DomainCall } from "./runtime-tools/contract";
import { memorySource, nativeChat } from "../../../shared/host-state";
import { memoryScope } from "../../../shared/memory";
import { CharacterMemoryDatabase } from "./storage/memory";
import { DatabaseMemoryRepository } from "./storage/memory-repository";
import { MemoryTools } from "./runtime-tools/memory";
import { dispatchDomain } from "./service-runtime";
import { chatSelection } from "./chat-storage";
import { parseChatSelection } from "./chat-bindings";

interface MemoryQueryRuntime {
  chatId: string;
  participantId: string;
  tools: MemoryTools;
}
const memoryQueryRuntimes = new Map<string, MemoryQueryRuntime>();

export async function readScopedMemory<K extends DomainOperation>(chatId: string, operation: K, input: DomainInput<K>): Promise<DomainOutput<K>> {
  await nativeChat(chatId);
  const database = (await CharacterMemoryDatabase.open()).scoped(memoryScope(await memorySource(chatId)));
  const repository = new DatabaseMemoryRepository(database);
  const request = input as unknown as { ownerKey: string; query?: string; after?: string; limit?: number; title: string; memoryId: string; count: number; start?: number; sourceTitle?: string; targetTitle?: string; linkId?: string; linkType?: string };
  try {
    let result: unknown;
    switch (operation) {
      case "memory.index": result = await repository.readMemoryIndex(request.ownerKey, request.query, request.after, request.limit); break;
      case "memory.get": result = { ownerKey: request.ownerKey, item: await repository.readMemoryByTitle(request.ownerKey, request.title) }; break;
      case "memory.searchWithOptions": result = await repository.searchMemoryPage(input as DomainInput<"memory.searchWithOptions">); break;
      case "memory.chunks": result = await repository.searchMemoryChunks(request.ownerKey, request.memoryId, request.query ?? "*", request.count, request.start); break;
      case "memory.links": {
        const sourceMemoryId = request.sourceTitle === undefined ? undefined : (await repository.readMemoryByTitle(request.ownerKey, request.sourceTitle)).id;
        const targetMemoryId = request.targetTitle === undefined ? undefined : (await repository.readMemoryByTitle(request.ownerKey, request.targetTitle)).id;
        result = { links: await repository.readMemoryLinks(request.ownerKey, { linkId: request.linkId, linkType: request.linkType, sourceMemoryId, targetMemoryId, limit: request.limit ?? 20 }) }; break;
      }
      default: throw new Error("FORBIDDEN: model memory access is read-only");
    }
    return result as DomainOutput<K>;
  } finally { await database.close(); }
}

export function scopedMemoryDomain(chatId: string | null): DomainCall {
  return <K extends DomainOperation>(operation: K, input: DomainInput<K>): Promise<DomainOutput<K>> => {
    if (!operation.startsWith("memory.") || operation === "memory.resolveOwner") return dispatchDomain(operation, input);
    if (!chatId) throw new Error("MEMORY_SCOPE_REQUIRED: memory recall requires a native conversation");
    return readScopedMemory(chatId, operation, input);
  };
}

/** Reuses snapshot pagination only for one currently authorized native chat source and participant. */
export async function memoryQueryTools(chatId: string, participantId: string): Promise<MemoryTools> {
  await roleMemoryOwners(chatId, participantId);
  const source = await memorySource(chatId);
  const key = JSON.stringify([memoryScope(source), chatId, participantId, source.revision]);
  for (const [cachedKey, cached] of memoryQueryRuntimes) {
    if (cachedKey !== key && cached.chatId === chatId && cached.participantId === participantId) memoryQueryRuntimes.delete(cachedKey);
  }
  let runtime = memoryQueryRuntimes.get(key);
  if (runtime === undefined) {
    runtime = { chatId, participantId, tools: new MemoryTools(scopedMemoryDomain(chatId)) };
    memoryQueryRuntimes.set(key, runtime);
  }
  return runtime.tools;
}

/** Resolves grants from the persisted selection rather than trusting a requested owner. */
export async function roleMemoryOwners(chatId: string, participantId: string | null): Promise<string[]> {
  if (!chatId || !participantId || participantId === "model:chat") throw new Error("FORBIDDEN: role memory requires an authenticated participant");
  await nativeChat(chatId);
  const selected = parseChatSelection(await chatSelection(chatId));
  if (selected.kind === "model" || selected.kind === "card" && selected.id !== participantId
    || selected.kind === "group" && !(await dispatchDomain("group.get", { id: selected.id })).members.some(member => member.characterCardId === participantId)) throw new Error("FORBIDDEN: execution participant no longer belongs to the chat");
  const [owner, card] = await Promise.all([dispatchDomain("memory.resolveOwner", { characterId: participantId }), dispatchDomain("character.get", { id: participantId })]);
  return [...new Set([(owner.kind === "CHARACTER" ? "character:" : "shared:") + owner.id, ...card.sharedMemoryMounts.filter(mount => mount.readable).map(mount => "shared:" + mount.sharedMemoryId)])];
}

/** Actual participants and owner grants are checked before any model memory read. */
export async function memoryToolRequest(request: { chatId: string; participantId: string | null; operation: DomainOperation; input: DomainInput<DomainOperation> }): Promise<DomainOutput<DomainOperation>> {
  const owners = await roleMemoryOwners(request.chatId, request.participantId);
  const ownerKey = (request.input as { ownerKey?: string }).ownerKey;
  if (!ownerKey || !owners.includes(ownerKey)) throw new Error("FORBIDDEN: memory owner is outside this participant's grants");
  return scopedMemoryDomain(request.chatId)(request.operation, request.input);
}
