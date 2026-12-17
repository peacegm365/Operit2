import type { ChatInfo } from "../../types/v201/results";

/** Reads current host identity at a trust boundary, independent of cached prompt bindings. */
export async function nativeChat(chatId: string): Promise<ChatInfo> {
  const response = await Tools.Chat.listChats({ chat_ids: [chatId], limit: 1 });
  const chat = response.chats.find(item => item.id === chatId);
  if (!chat || typeof chat.sourceRevision !== "string" || !chat.sourceRevision) throw new Error("STALE_ARTIFACT: chat was deleted or host source revision is unavailable");
  return chat;
}
export function nativeScope(chat: ChatInfo): { ownerId: string; projectId: string; groupId: string | null } {
  return { ownerId: "space", projectId: chat.workspaceId ?? "session:" + chat.id, groupId: chat.group };
}
export function privateScope(chat: ChatInfo, participantId: string | null): string {
  const scope = nativeScope(chat);
  return JSON.stringify([scope.ownerId, scope.projectId, scope.groupId, chat.id, participantId]);
}

export async function memorySource(chatId: string): Promise<import("../../types/v201/storage.generated").StorageSourceGuard> {
  const chat = await nativeChat(chatId), scope = nativeScope(chat);
  return { chatId, revision: chat.sourceRevision!, projectId: scope.projectId, groupId: scope.groupId };
}
export async function currentMemorySource(source: import("../../types/v201/storage.generated").StorageSourceGuard): Promise<boolean> {
  try { return JSON.stringify(await memorySource(source.chatId)) === JSON.stringify(source); }
  catch { return false; }
}
