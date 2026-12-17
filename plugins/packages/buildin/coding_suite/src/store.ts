import { nativeChat, nativeScope, memorySource } from "../../../shared/host-state";
import { MemoryDatabase, memoryKey, memoryScope, type MemoryIndex } from "../../../shared/memory";
import type { Storage } from "../../../../types/v201/storage";
import { config, memoryPath, type Binding } from "./config";

export interface ProjectMemory { id: string; title: string; content: string; createdAt: number; updatedAt: number; source: string; }
export interface Envelope { ownerKey: string; record: ProjectMemory; }
let database: Promise<MemoryDatabase> | undefined;

/** Uses the same engine as character memory, in the coding package's authenticated namespace. */
export function openMemory(): Promise<MemoryDatabase> {
    return database ??= Tools.Storage.objects.open({ path: ToolPkg.getSpaceDataDir() + "/memory.sqlite" }).then(handle => new MemoryDatabase(handle)).catch(error => { database = undefined; throw error; });
}

export async function toolMemory(): Promise<MemoryDatabase> {
    const chatId = getChatId();
    if (!chatId) throw new Error("MEMORY_SCOPE_REQUIRED");
    return (await openMemory()).scoped(memoryScope(await memorySource(chatId)));
}
export function projectOwner(binding: Binding): string { return "project:" + encodeURIComponent(binding.projectId ?? binding.base.replace(/\/$/, "")) + (binding.group ? ":group:" + encodeURIComponent(binding.group) : ""); }
export function jobBinding(path: string): Binding {
    const suffix = "/.operit/coding-memory.md";
    if (!path.endsWith(suffix)) throw new Error("Invalid persisted coding memory destination");
    return { base: path.slice(0, -suffix.length), workspace: null };
}

/** Reads the same Host-supplied binding captured by the actual send hook. */
export async function boundProjectOwner(request: { chatId: string }): Promise<string> {
    if (typeof request.chatId !== "string" || !request.chatId.trim()) throw new Error("Project memory requires an authenticated conversation");
    const binding = (await config()).bindings[request.chatId];
    if (!binding) throw new Error("The conversation has no captured project memory binding");
    const chat = await nativeChat(request.chatId);
    if (chat.group !== (binding.group ?? null) || nativeScope(chat).projectId !== (binding.projectId ?? nativeScope(chat).projectId)) throw new Error("FORBIDDEN: captured project scope changed");
    return projectOwner(binding);
}

/** Model parameters cannot choose another conversation's memory scope. */
export async function toolOwner(): Promise<string> {
    const chatId = getChatId();
    if (!chatId) throw new Error("Project memory requires an authenticated conversation");
    return ToolPkg.ipc.call("coding.memory.owner", { chatId }, { targetRuntime: "main" });
}

/** Decodes a complete raw UTF-8 source; display-oriented line reads may truncate it. */
function timelineText(contentBase64: string, size: number): string {
    if (!Number.isSafeInteger(size) || size < 0 || contentBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(contentBase64)) throw new Error("Incomplete project timeline bytes");
    const padding = contentBase64.endsWith("==") ? 2 : contentBase64.endsWith("=") ? 1 : 0;
    if (contentBase64.length / 4 * 3 - padding !== size) throw new Error("Incomplete project timeline bytes");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", bytes = new Uint8Array(size);
    let buffer = 0, bits = 0, written = 0;
    for (const character of contentBase64.replace(/=+$/, "")) {
        buffer = (buffer << 6) | alphabet.indexOf(character); bits += 6;
        if (bits >= 8) { bits -= 8; bytes[written++] = (buffer >>> bits) & 255; }
    }
    if ((buffer & ((1 << bits) - 1)) !== 0) throw new Error("Invalid project timeline Base64 padding");
    const parts: string[] = [];
    for (let start = 0; start < bytes.length;) {
        let end = Math.min(start + 4096, bytes.length);
        while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end++;
        parts.push(decodeURIComponent(Array.from(bytes.subarray(start, end), byte => "%" + byte.toString(16).padStart(2, "0")).join("")));
        start = end;
    }
    return parts.join("");
}

const migrations = new Map<string, Promise<void>>();
/** Imports the complete legacy source and its receipt atomically, leaving the original file intact. */
export function migrateTimeline(binding: Binding): Promise<void> {
    const ownerKey = projectOwner(binding), pending = migrations.get(ownerKey);
    if (pending) return pending;
    const work = importTimeline(binding).finally(() => { migrations.delete(ownerKey); });
    migrations.set(ownerKey, work);
    return work;
}

async function importTimeline(binding: Binding): Promise<void> {
    const db = binding.projectId ? (await openMemory()).scoped(memoryScope({ projectId: binding.projectId, groupId: binding.group ?? null })) : await openMemory(), ownerKey = projectOwner(binding), migration = memoryKey(ownerKey, "timeline-v1");
    if (await db.get("acb_migrations", migration)) return;
    const path = memoryPath(binding), mutations: Storage.ObjectMutation[] = [];
    // Old project-wide timelines have no group provenance. Import only into the legacy default group.
    if (!binding.group && (await Tools.Files.exists(path)).exists) {
        const bytes = await Tools.Files.readBinary(path), content = timelineText(bytes.contentBase64, bytes.size);
        for (let start = 0, part = 1; start < content.length; part++) {
            let end = Math.min(start + 16000, content.length);
            if (end < content.length && /[\uD800-\uDBFF]/.test(content[end - 1])) end--;
            const id = "legacy-part-" + String(part).padStart(6, "0");
            const value: Envelope = { ownerKey, record: { id, title: "Imported project timeline · part " + part,
                content: content.slice(start, end), source: path, createdAt: 0, updatedAt: 0 } };
            mutations.push({ op: "put", collection: "memories", key: memoryKey(ownerKey, id), value: value as unknown as Storage.Value, expectedVersion: null });
            if (mutations.length >= 1000) throw new Error("Project timeline exceeds the atomic migration limit; the original file is unchanged");
            start = end;
        }
    }
    mutations.push({ op: "put", collection: "acb_migrations", key: migration, value: { path }, expectedVersion: null });
    await db.commit(mutations);
}

export async function projectIndex(binding: Binding): Promise<MemoryIndex> { return (binding.projectId ? (await openMemory()).scoped(memoryScope({ projectId: binding.projectId, groupId: binding.group ?? null })) : await openMemory()).index(projectOwner(binding), "", "", 100); }

/** Saves a completed extractor event and its receipt atomically, including retry after a lost checkpoint. */
export async function saveSummary(path: string, eventId: string, timestamp: number, chatId: string, content: string): Promise<void> {
    const binding = (await config()).bindings[chatId];
    if (!binding || memoryPath(binding) !== path) throw new Error("STALE_ARTIFACT: legacy extraction binding changed");
    await boundProjectOwner({ chatId });
    const source = await memorySource(chatId);
    await migrateTimeline(binding);
    const db = (await openMemory()).scoped(memoryScope(source)), ownerKey = projectOwner(binding), key = memoryKey(ownerKey, encodeURIComponent(eventId));
    if (await db.get("acb_events", key)) return;
    const epoch = await db.get<{ revokedAt?: number }>("acb_epochs", ownerKey);
    if (timestamp <= (epoch?.value.revokedAt ?? 0)) throw new Error("REVOKED_SOURCE: extraction predates a user deletion");
    const value: Envelope = { ownerKey, record: { id: encodeURIComponent(eventId), title: new Date(timestamp).toISOString() + " · " + chatId,
        content, source: "chat:" + eventId, createdAt: timestamp, updatedAt: timestamp } };
    await db.commit([{ op: "put", collection: "memories", key, value: value as unknown as Storage.Value, expectedVersion: null },
        { op: "put", collection: "acb_events", key, value: { source: value.record.source }, expectedVersion: null }], [{ collection: "acb_epochs", key: ownerKey, expectedVersion: epoch?.version ?? null }], source);
}
