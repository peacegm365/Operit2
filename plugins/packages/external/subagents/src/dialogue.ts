import type { ChatMessageInfo } from "../../../../types/v200/results.js";

export type DialogueSource = "main_agent" | "subagent" | "user" | "data";

/** A public, attributed message projected from one authenticated native team chat. */
export interface DialogueMessage {
  source: DialogueSource;
  actorId: string | null;
  actorName: string;
  chatId: string;
  sender: string;
  timestamp: number;
  variantIndex: number;
  content: string;
}

/** One bounded native source-index page; indexes include host-filtered summary rows. */
export interface NativeDialoguePage {
  chatId: string;
  startIndex: number;
  nextIndex: number;
  totalMessages: number;
  hasMore: boolean;
  messages: ChatMessageInfo[];
}

/** One caller-authorized page from the selected member's native public transcript. */
export interface DialoguePage {
  targetAgentId: string;
  targetChatId: string;
  targetName: string;
  startIndex: number;
  nextIndex: number;
  totalMessages: number;
  hasMore: boolean;
  messages: DialogueMessage[];
}

/** Keeps only text already public in native chat display and strips internal markup defensively. */
export function publicText(value: string): string {
  const privateNames = new Set([
    "attachment", "workspace_attachment", "memory", "memory_context", "meta", "think", "thinking",
    "image_link", "audio_link", "video_link", "media_link", "tool", "tool_result",
  ]);
  const tags = /<(\/?)((?:attachment|workspace_attachment|memory|memory_context|meta|think|thinking|image_link|audio_link|video_link|media_link|tool|tool_result)(?:_[A-Za-z0-9]+)?)(?=[\s/>]|$)[^>]*(?:>|$)/giu;
  const stack: string[] = [];
  let result = "", cursor = 0;
  for (const match of value.matchAll(tags)) {
    const name = match[2].toLowerCase();
    const closing = match[1] === "/";
    const end = (match.index ?? 0) + match[0].length;
    if (stack.length === 0) result += value.slice(cursor, match.index);
    if (closing) {
      if (stack[stack.length - 1] === name) stack.pop();
    } else if (!match[0].endsWith("/>")) {
      if (privateNames.has(name) || privateNames.has(name.replace(/_[A-Za-z0-9]+$/u, ""))) stack.push(name);
    }
    cursor = end;
  }
  if (stack.length === 0) result += value.slice(cursor);
  return result.trim();
}

/** Converts native roles without attributing tool/system data to an agent. */
export function projectDialogue(
  page: NativeDialoguePage,
  target: { id: string; name: string; source: "main_agent" | "subagent" },
  provenance: Array<{ messageTimestamp?: number; source?: DialogueSource; actorId?: string | null; actorName?: string; chatId?: string }>,
): DialoguePage {
  const byTimestamp = new Map<number, (typeof provenance)[number]>();
  for (const item of provenance) if (Number.isSafeInteger(item.messageTimestamp)) byTimestamp.set(item.messageTimestamp as number, item);
  const messages: DialogueMessage[] = [];
  for (const message of page.messages) {
    if (typeof message.sender !== "string" || typeof message.content !== "string"
      || !Number.isSafeInteger(message.timestamp) || !Number.isSafeInteger(message.variantIndex)
      || message.timestamp < 0 || message.variantIndex < 0) throw new Error("Native chat returned an invalid dialogue message");
    const content = publicText(message.content);
    if (content === "") continue;
    if (message.sender === "user") {
      const origin = byTimestamp.get(message.timestamp);
      const source = origin?.source === "main_agent" || origin?.source === "subagent" || origin?.source === "user"
        ? origin.source : "user";
      messages.push({ source, actorId: source === "user" ? null : origin?.actorId ?? null,
        actorName: source === "user" ? (origin?.actorName ?? "User") : (origin?.actorName ?? (source === "main_agent" ? "Main agent" : "Subagent")),
        chatId: origin?.chatId ?? page.chatId, sender: message.sender, timestamp: message.timestamp,
        variantIndex: message.variantIndex, content });
    } else if (message.sender === "ai" || message.sender === "assistant") {
      messages.push({ source: target.source, actorId: target.id, actorName: target.name, chatId: page.chatId,
        sender: message.sender, timestamp: message.timestamp, variantIndex: message.variantIndex, content });
    } else {
      messages.push({ source: "data", actorId: null, actorName: message.sender, chatId: page.chatId,
        sender: message.sender, timestamp: message.timestamp, variantIndex: message.variantIndex, content });
    }
  }
  return { targetAgentId: target.id, targetChatId: page.chatId, targetName: target.name,
    startIndex: page.startIndex, nextIndex: page.nextIndex, totalMessages: page.totalMessages,
    hasMore: page.hasMore, messages };
}
