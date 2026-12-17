import type { Storage } from "../../../../types/v201/storage";
import type { Memory, DocumentChunk, MemoryLink } from "./model";
import { CharacterMemoryDatabase } from "./storage/memory";
import { memoryKey } from "../../../shared/memory";

interface Envelope<T> { ownerKey: string; record: T; archivedVersion?: string; archivedAt?: number; }

/** The caller resolves and checks owner access before reaching these common-engine operations. */
export async function memoryHistory(ownerKey: string, id: string | undefined, after: string) {
  const database = await CharacterMemoryDatabase.open();
  try {
    const collection = id === undefined ? "acb_deleted_memories" : "acb_history_memories";
    const prefix = id === undefined ? "" : memoryKey(ownerKey, id) + "/";
    const rows = await database.select<Envelope<Memory>>(collection, ownerKey, "(?='' OR substr(key,1,?)=?)", [prefix, prefix.length, prefix], 21, after);
    return { items: rows.slice(0, 20), next: rows.length > 20 ? rows[19].key : null };
  } finally { await database.close(); }
}

/** Restores a role source and its deleted chunks/valid relationships as one atomic operation. */
export async function restoreMemory(ownerKey: string, id: string, expectedVersion: string): Promise<{ restored: true; id: string }> {
  const key = memoryKey(ownerKey, id), database = await CharacterMemoryDatabase.open();
  try {
    const owner = await database.get("owners", ownerKey);
    if (owner === null) throw new Error("Memory owner does not exist");
    const source = await database.get<Envelope<Memory>>("acb_deleted_memories", key);
    if (source === null || source.version !== expectedVersion) throw new Error("Deleted memory version conflict; list the recycle bin again");
    const memory = source.value.record;
    const occupied = await database.select("memories", ownerKey, "json_extract(value,'$.record.title')=? OR json_extract(value,'$.record.uuid')=?", [memory.title, memory.uuid], 1);
    if (occupied.length) throw new Error("A live memory already uses this title or UUID");
    const records = [{ collection: "memories", key, expectedVersion }];
    const chunks = await database.all<Envelope<DocumentChunk>>("acb_deleted_chunks", ownerKey, "json_extract(value,'$.record.memoryUuid')=?", [memory.uuid]);
    for (const row of chunks) records.push({ collection: "chunks", key: row.key, expectedVersion: row.version });
    const links = await database.all<Envelope<MemoryLink>>("acb_deleted_links", ownerKey, "json_extract(value,'$.record.sourceMemoryId')=? OR json_extract(value,'$.record.targetMemoryId')=?", [id, id]);
    const guards: import("../../../../types/v201/storage.generated").StorageRecordGuard[] = [{ collection: "owners", key: ownerKey, expectedVersion: owner.version }];
    for (const row of links) {
      const link = row.value.record, otherId = link.sourceMemoryId === id ? link.targetMemoryId : link.sourceMemoryId;
      const otherKey = memoryKey(ownerKey, otherId), other = await database.get("memories", otherKey);
      if (other === null) continue;
      records.push({ collection: "links", key: row.key, expectedVersion: row.version });
      if (!guards.some(guard => guard.key === otherKey)) guards.push({ collection: "memories", key: otherKey, expectedVersion: other.version });
    }
    await database.restore(records, guards);
    return { restored: true, id };
  } finally { await database.close(); }
}
