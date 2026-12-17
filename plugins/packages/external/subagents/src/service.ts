import { textList, type PlanInput } from "./collaboration.js";
import { AgentManager, type ChatPort, type Clock } from "./manager.js";
import { CHANNEL, errorText, requireText, type ModelBinding, type ModelOption, type Request, type Response } from "./model.js";
import { Repository } from "./storage.js";

let manager: AgentManager | null = null;

/** Reads one authenticated native page; indexes are validated again by the manager against team membership. */
async function nativePage(chatId: string, start: number, count: number) {
  const found = await Tools.Chat.findChat({ query: chatId, match: "exact", index: 0 });
  if (found.chat === null || found.chat.id !== chatId) throw new Error("Native conversation could not be authenticated");
  const total = found.chat.messageCount;
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(start) || start < 0 || start > total || !Number.isSafeInteger(count)) throw new Error("Invalid native dialogue page");
  const end = Math.min(total - 1, start + count - 1);
  if (start >= total) return { chatId, startIndex: start, nextIndex: start, totalMessages: total, hasMore: false, messages: [] };
  const result = await Tools.Chat.getMessagesRange(chatId, { order: "asc", start, end });
  if (result.chatId !== chatId || !Array.isArray(result.messages) || result.messages.length > count
    || (result.start !== undefined && result.start !== start) || (result.end !== undefined && result.end !== end)) throw new Error("Invalid native dialogue result");
  const nextIndex = end + 1;
  return { chatId, startIndex: start, nextIndex, totalMessages: total, hasMore: nextIndex < total, messages: result.messages };
}
/** Binds platform-independent execution exclusively through current host Chat SDK and Core commands. */
const chat: ChatPort = {
  /** Creates a persisted child without changing the visible parent chat. */
  async create(parentChatId) {
    return (await Tools.Chat.createNew({ setAsCurrentChat: false, sourceChatId: parentChatId, parentChatId })).chatId;
  },
  /** Observes the one original send through semantic message snapshots. */
  send(request) { return Tools.Chat.sendMessageStreaming(request); },
  /** Uses authenticated package ownership for native cancellation. */
  cancel(chatId) { return Tools.Chat.cancel(chatId); },
  async closeIdleTerminal(sessionId, sessionName) {
    const result = await Tools.System.terminal.closeIfIdle(sessionId, sessionName);
    if (result.sessionId !== sessionId || result.success !== true) throw new Error("Terminal close was not confirmed");
  },
  /** Reads the structured processing flag without using the visible chat selection. */
  async isProcessing(chatId) {
    const result = await Tools.Chat.agentStatus(chatId);
    if (result.chatId !== chatId || typeof result.isProcessing !== "boolean") throw new Error("Invalid native chat processing result");
    return result.isProcessing;
  },
  async readDialoguePage(chatId, start, limit) { return nativePage(chatId, start, limit); },
  async readDialogueTail(chatId, limit) {
    const found = await Tools.Chat.findChat({ query: chatId, match: "exact", index: 0 });
    if (found.chat === null || found.chat.id !== chatId || !Number.isSafeInteger(found.chat.messageCount)) throw new Error("Native conversation could not be authenticated");
    const total = found.chat.messageCount;
    return nativePage(chatId, Math.max(0, total - limit), limit);
  },
  /** Uses the host's fixed Core command contract; no model identifier is stored in agent identity. */
  async modelShow(chatId) {
    const response = JSON.parse(await Tools.SoftwareSettings.exec(["--json", "chat", "model-show", chatId]));
    if (response === null || typeof response !== "object" || response.chatId !== chatId) throw new Error("Invalid native chat model binding result");
    const binding = response.binding;
    if (binding === null) return null;
    if (typeof binding !== "object" || typeof binding.providerId !== "string" || typeof binding.modelId !== "string") throw new Error("Invalid native chat model binding");
    return { providerId: binding.providerId, modelId: binding.modelId };
  },
  async modelSet(chatId, binding) {
    const args = binding === null
      ? ["--json", "chat", "model-set", chatId, "--inherit"]
      : ["--json", "chat", "model-set", chatId, binding.providerId, binding.modelId];
    const response = JSON.parse(await Tools.SoftwareSettings.exec(args));
    if (response === null || typeof response !== "object" || response.chatId !== chatId) throw new Error("Invalid native chat model binding result");
    const value = response.binding;
    if (value === null) return null;
    if (typeof value !== "object" || typeof value.providerId !== "string" || typeof value.modelId !== "string") throw new Error("Invalid native chat model binding");
    return { providerId: value.providerId, modelId: value.modelId };
  },
  async modelOptions() {
    const models = (await Tools.Models.listSummaries()).models;
    if (!Array.isArray(models)) throw new Error("Invalid configured model directory");
    return models.map(item => {
      if (item === null || typeof item !== "object" || typeof item.providerId !== "string"
        || typeof item.providerName !== "string" || typeof item.modelId !== "string") throw new Error("Invalid configured model summary");
      return { providerId: item.providerId, providerName: item.providerName, modelId: item.modelId };
    });
  },
};

const clock: Clock = {
  /** Reads the host-backed JavaScript date clock. */
  now() { return Date.now(); },
  /** Returns the exact timer cleanup used by the manager's wait subscription. */
  schedule(callback, milliseconds) {
    const timer = setTimeout(callback, milliseconds);
    return () => { clearTimeout(timer); };
  },
  /** Allows native admission and cancellation callbacks to advance independently. */
  delay(milliseconds) { return new Promise<void>(resolve => { setTimeout(resolve, milliseconds); }); },
};

/** Constructs the retained owner lazily; registration does not open storage or start agents. */
function owner(): AgentManager {
  if (manager === null) manager = new AgentManager(new Repository(), chat, clock, error => { console.error("[subagents]", error); });
  return manager;
}

/** Validates the exact discriminated IPC request before entering the shared manager. */
export function decodeRequest(value: unknown): Request {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Subagent request must be an object");
  const input = value as Record<string, unknown>;
  const parentChatId = requireText(input.parentChatId, "parentChatId");
  switch (input.action) {
    case "grants": return { action: "grants", parentChatId };
    case "list": return { action: "list", parentChatId };
    case "spawn": {
      const participantId = input.participantId === null ? null : requireText(input.participantId, "participantId");
      return { action: "spawn", parentChatId, task: requireText(input.task, "task"), ...(input.name === undefined ? {} : { name: requireText(input.name, "name") }), participantId, ...(input.context === undefined ? {} : { context: requireText(input.context, "context") }) };
    }
    case "plan": {
      if (!Array.isArray(input.assignments) || !Number.isSafeInteger(input.expectedRevision)) throw new Error("Invalid execution plan");
      return { action: "plan", parentChatId, decision: requireText(input.decision, "decision"), assignments: input.assignments as PlanInput[], expectedRevision: input.expectedRevision as number };
    }
    case "collaboration": {
      if (!Number.isSafeInteger(input.afterSeq) || !Number.isSafeInteger(input.limit)) throw new Error("Invalid collaboration cursor");
      return { action: "collaboration", parentChatId, afterSeq: input.afterSeq as number, limit: input.limit as number };
    }
    case "message": return { action: "message", parentChatId, to: input.to === null ? null : requireText(input.to, "recipient"), content: requireText(input.content, "message"), refs: textList(input.refs, "refs", 32) };
    case "handoff": return { action: "handoff", parentChatId, content: requireText(input.content, "handoff"), refs: textList(input.refs, "refs", 32) };
    case "verify": {
      if (!Number.isSafeInteger(input.expectedRevision)) throw new Error("Invalid collaboration revision");
      return { action: "verify", parentChatId, verification: requireText(input.verification, "verification"), expectedRevision: input.expectedRevision as number };
    }
    case "wait": {
      if (!Array.isArray(input.agentIds) || !input.agentIds.every(id => typeof id === "string")) throw new Error("agentIds must be a string array");
      if (typeof input.timeoutMs !== "number") throw new Error("timeoutMs must be a number");
      return { action: "wait", parentChatId, agentIds: input.agentIds, timeoutMs: input.timeoutMs };
    }
    case "send": {
      if (typeof input.interrupt !== "boolean") throw new Error("interrupt must be boolean");
      return { action: "send", parentChatId, agentId: requireText(input.agentId, "agentId"), message: requireText(input.message, "message"), interrupt: input.interrupt };
    }
    case "send_user": {
      if (typeof input.interrupt !== "boolean") throw new Error("interrupt must be boolean");
      return { action: "send_user", parentChatId, agentId: requireText(input.agentId, "agentId"), message: requireText(input.message, "message"), interrupt: input.interrupt };
    }
    case "dialogue": {
      if (!Number.isSafeInteger(input.afterIndex) || !Number.isSafeInteger(input.limit)) throw new Error("Invalid dialogue cursor");
      return { action: "dialogue", parentChatId, targetAgentId: requireText(input.targetAgentId, "targetAgentId"), afterIndex: input.afterIndex as number, limit: input.limit as number };
    }
    case "model_catalog": return { action: "model_catalog", parentChatId, agentId: requireText(input.agentId, "agentId") };
    case "model_set": {
      const value = input.binding;
      if (value !== null && typeof value !== "object") throw new Error("Invalid model binding");
      const binding = value === null ? null : {
        providerId: requireText((value as Record<string, unknown>).providerId, "providerId"),
        modelId: requireText((value as Record<string, unknown>).modelId, "modelId"),
      };
      return { action: "model_set", parentChatId, agentId: requireText(input.agentId, "agentId"), binding };
    }
    case "close":
    case "close_if_completed":
    case "release_idle_terminals": return { action: input.action, parentChatId, agentId: requireText(input.agentId, "agentId") };
    default: throw new Error("Unknown subagent operation");
  }
}

/** Receives all tools and UI actions in the same package main runtime. */
export async function receive(value: unknown, meta?: ToolPkg.IpcMeta): Promise<Response> {
  const request = decodeRequest(value);
  if (request.action === "send_user" && !meta?.callerContextKey?.startsWith("toolpkg_compose_dsl:")) {
    throw new Error("FORBIDDEN: user messages require the native Compose UI runtime");
  }
  return owner().request(request);
}

/** Handles settings and occupancy in the same retained owner as execution admission. */
export async function capacityRequest(value: unknown) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid capacity request");
  const input = value as Record<string, unknown>;
  if (input.action === "get") return owner().capacity();
  if (input.action === "set") return owner().setLimit(input.limit);
  if (input.action === "get_settings") return owner().getSettings();
  if (input.action === "set_settings") return owner().setSettings(input.settings);
  throw new Error("Unknown capacity operation");
}

/** Reads delegation state through the same owner used by tools, even after history compaction. */
export async function contextRequest(value: unknown) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid subagent context request");
  const input = value as Record<string, unknown>;
  const chatId = requireText(input.chatId, "chatId");
  if (input.grants !== undefined) {
    if (!Array.isArray(input.grants) || input.grants.some(tool => typeof tool !== "string")) throw new Error("Invalid parent tool grants");
    await owner().captureGrants(chatId, input.grants as string[], input.participantId === undefined || input.participantId === null ? null : requireText(input.participantId, "participantId"));
  }
  if (input.toolName !== undefined) return owner().toolPolicy(chatId, requireText(input.toolName, "toolName"), input.parameters, input.participantId === undefined || input.participantId === null ? null : requireText(input.participantId, "participantId"));
  return owner().context(chatId);
}

/** Declares handlers during module evaluation so targeted main-runtime IPC can initialize the service. */
export function registerService(): void {
  ToolPkg.ipc.on<unknown, Response>(CHANNEL, receive);
  ToolPkg.ipc.on("subagents.capacity", capacityRequest);
  ToolPkg.ipc.on("subagents.context", contextRequest);
}
