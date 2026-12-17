import { memorySource } from "../host-state";
import { memoryKey, memoryScope, type MemoryDatabase } from "./index";
import type { Storage } from "../../../types/v201/storage";

interface Adapter { invalidate?(ownerKey: string): Promise<void>; closeAfter?: boolean; open(): Promise<MemoryDatabase>; owners(chatId: string, participantId: string | null): Promise<string[]>; }
export function registerMemoryAdmin(adapter: Adapter): void {
  ToolPkg.ipc.on("acb.memory.admin", async (input: { action: string; chatId: string; participantId: string | null; ownerKey?: string; id?: string; version?: string; title?: string; content?: string; locked?: boolean; after?: string }, meta) => {
    if (!meta.callerContextKey?.startsWith("toolpkg_compose_dsl:")) throw new Error("FORBIDDEN: user memory management UI required");
    const source = await memorySource(input.chatId), owners = await adapter.owners(input.chatId, input.participantId);
    const ownerKey = input.ownerKey ?? owners[0];
    if (!ownerKey || !owners.includes(ownerKey)) throw new Error("FORBIDDEN: memory owner is outside this conversation's grants");
    const raw = await adapter.open(), db = raw.scoped(memoryScope(source));
    const live = async () => {
      if (!input.id) throw new Error("INVALID_ARGUMENT: memory ID required");
      const key = memoryKey(ownerKey, input.id), entry = await db.get<Storage.ValueObject>("memories", key);
      if (!entry || entry.version !== input.version) throw new Error("VERSION_CONFLICT: refresh this memory");
      return { key, entry };
    };
    try { switch (input.action) {
      case "list": {
        const page = await db.index(ownerKey, "", input.after ?? "", 100);
        const deleted = await db.select<Storage.ValueObject>("acb_deleted_memories", ownerKey);
        const legacy = await raw.select<Storage.ValueObject>("memories", ownerKey, "json_extract(value,'$.scope') IS NULL");
        return { owners, scope: db.scope, ...page, deleted: deleted.map(item => ({ id: item.key.slice(ownerKey.length + 1), version: item.version, title: (item.value.record as Storage.ValueObject)?.title })), legacy: legacy.map(item => ({ id: item.key.slice(ownerKey.length + 1), version: item.version, title: (item.value.record as Storage.ValueObject)?.title })) };
      }
      case "get": { const { key, entry } = await live(); const history = await db.select("acb_history_memories", ownerKey, "substr(key,1,?)=?", [key.length + 1, key + "/"], 20); return { id: input.id, version: entry.version, value: entry.value, history }; }
      case "save": {
        const { key, entry } = await live(), record = entry.value.record as Storage.ValueObject;
        if (typeof input.title !== "string" || !input.title.trim() || typeof input.content !== "string" || typeof input.locked !== "boolean") throw new Error("INVALID_ARGUMENT: title, content and lock required");
        await db.commit([{ op: "put", collection: "memories", key, value: { ...entry.value, record: { ...record, title: input.title, content: input.content, userLocked: input.locked, updatedAt: Date.now() } }, expectedVersion: entry.version }], [], source); return { saved: true };
      }
      case "delete": { const { key, entry } = await live(); await db.deleteMemory(ownerKey, input.id!, entry.version, source); return { deleted: true }; }
      case "restore": {
        const id = input.id ?? "", key = memoryKey(ownerKey, id), sourceEntry = await db.get<Storage.ValueObject>("acb_deleted_memories", key);
        if (!sourceEntry || sourceEntry.version !== input.version) throw new Error("VERSION_CONFLICT: refresh the recycle bin");
        const record = sourceEntry.value.record as Storage.ValueObject, records = [{ collection: "memories", key, expectedVersion: input.version }];
        const chunks = await db.select("acb_deleted_chunks", ownerKey, "json_extract(value,'$.record.memoryUuid')=?", [String(record.uuid ?? id)], 333);
        if (chunks.length >= 333) throw new Error("Memory restore exceeds the atomic operation limit");
        for (const row of chunks) records.push({ collection: "chunks", key: row.key, expectedVersion: row.version });
        const links = await db.select<Storage.ValueObject>("acb_deleted_links", ownerKey, "json_extract(value,'$.record.sourceMemoryId')=? OR json_extract(value,'$.record.targetMemoryId')=?", [id, id], 333);
        const guards: import("../../../types/v201/storage.generated").StorageRecordGuard[] = [];
        for (const row of links) {
          const link = row.value.record as Storage.ValueObject;
          const other = String(link.sourceMemoryId === id ? link.targetMemoryId : link.sourceMemoryId);
          const endpoint = other === id ? null : await db.get("memories", memoryKey(ownerKey, other));
          if (other !== id && !endpoint) continue;
          records.push({ collection: "links", key: row.key, expectedVersion: row.version });
          if (endpoint) guards.push({ collection: "memories", key: memoryKey(ownerKey, other), expectedVersion: endpoint.version });
        }
        if (links.length >= 333 || records.length > 499) throw new Error("Memory restore exceeds the atomic operation limit");
        await db.restore(records, guards, source); return { restored: true };
      }
      case "forget": {
        const key = memoryKey(ownerKey, input.id ?? ""), entry = await db.get("memories", key) ?? await db.get("acb_deleted_memories", key);
        if (!entry || entry.version !== input.version) throw new Error("VERSION_CONFLICT: refresh before erasing");
        await db.forget(ownerKey, input.id!); await adapter.invalidate?.(ownerKey); return { erased: true };
      }
      case "assign_legacy": {
        const key = memoryKey(ownerKey, input.id ?? ""), entry = await raw.get<Storage.ValueObject>("memories", key);
        if (!entry || entry.value.scope !== undefined || entry.version !== input.version) throw new Error("VERSION_CONFLICT: refresh unassigned memory");
        await raw.commit([{ op: "put", collection: "memories", key, value: { ...entry.value, scope: db.scope }, expectedVersion: entry.version }], [], source); return { assigned: true };
      }
      case "export": {
        const collections: Record<string, unknown> = {};
        for (const collection of ["memories", "chunks", "links", "acb_history_memories", "acb_deleted_memories", "acb_history_chunks", "acb_deleted_chunks", "acb_history_links", "acb_deleted_links"]) collections[collection] = await db.all(collection, ownerKey);
        return { schemaVersion: 1, scope: db.scope, ownerKey, collections };
      }
      default: throw new Error("INVALID_ARGUMENT: unknown memory management action");
    } } finally { if (adapter.closeAfter) await raw.close(); }
  });
}
