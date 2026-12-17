import { loadModule } from "./runtime.mjs";

/** Supplies only the native chat identity capability used by production scope resolution. */
export function createNativeChatFixture({ chats, chatId = null, participantId = null }) {
  const records = new Map(chats.map(chat => [chat.id, {
    id: chat.id,
    sourceRevision: "source-1",
    workspaceId: "memory-test-project",
    group: "memory-test-group",
    ...chat,
  }]));
  const caller = { chatId, participantId };
  const chatHost = {
    /** Returns exact requested native conversation records without inventing plugin bindings. */
    async listChats({ chat_ids, limit }) {
      if (!Array.isArray(chat_ids)) throw new Error("Native chat fixture requires chat_ids");
      const selected = chat_ids.slice(0, limit ?? chat_ids.length).flatMap(id => {
        const chat = records.get(id);
        return chat === undefined ? [] : [structuredClone(chat)];
      });
      return { chats: selected };
    },
  };
  return {
    context: caller,
    /** Replaces the host-selected caller context without altering persisted role bindings. */
    setContext(nextChatId, nextParticipantId) {
      caller.chatId = nextChatId;
      caller.participantId = nextParticipantId;
    },
    /** Updates only the native source identity returned by the host Chat capability. */
    setChat(chat) {
      const current = records.get(chat.id);
      records.set(chat.id, { ...current, ...chat });
    },
    getChat(id) {
      const chat = records.get(id);
      if (chat === undefined) throw new Error("Unknown native test chat: " + id);
      return structuredClone(chat);
    },
    /** Injects native chat getters and storage alongside the existing real disk harness. */
    globals(disk) {
      return {
        ...disk.globals,
        getChatId: () => caller.chatId ?? undefined,
        getCallerParticipantId: () => caller.participantId ?? undefined,
        Tools: { Files: disk.files, Storage: disk.storage, Chat: chatHost },
      };
    },
  };
}

/** Marks production-created owner rows with the native project's real ACB scope for fixture reads. */
export async function scopeNativeMemoryOwner(disk, native, chatId, ownerKey) {
  const chat = native.getChat(chatId);
  const projectId = chat.workspaceId ?? "session:" + chat.id;
  const scope = JSON.stringify(["space", projectId, chat.group]);
  const { CharacterMemoryDatabase } = loadModule("src/storage/memory.ts", disk.globals);
  const database = await CharacterMemoryDatabase.open();
  try {
    const mutations = [];
    for (const collection of ["memories", "chunks", "links"]) {
      for (const row of await database.read(collection)) {
        if (!row.key.startsWith(ownerKey + "/") || row.value.scope === scope) continue;
        mutations.push({ op: "put", collection, key: row.key, value: { ...row.value, scope }, expectedVersion: row.version });
      }
    }
    if (mutations.length !== 0) await database.commit(mutations);
  } finally {
    await database.close();
  }
}
