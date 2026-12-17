import type { CollaborationView, PlanInput } from "./collaboration.js";
import type { DialoguePage } from "./dialogue.js";
import { CHANNEL, type Agent, type AgentSettings, type AgentSummary, type Capacity, type ModelBinding, type ModelCatalog, type ParentSnapshot, type Request, type Response, type WaitResult } from "./model.js";
import { watchAgent, watchParent } from "./storage.js";

/** Calls the retained owner instead of storing task control inside a tool or mounted screen. */
function call(request: Request): Promise<Response> {
  return ToolPkg.ipc.call<Request, Response>(CHANNEL, request, { targetRuntime: "main" });
}

/** Provides typed operations for tools and UI over one explicit IPC protocol. */
export const Agents = {
  /** Reads shared execution slots from the owner. */
  async capacity(): Promise<Capacity> { return ToolPkg.ipc.call("subagents.capacity", { action: "get" }, { targetRuntime: "main" }); },
  /** Persists the shared execution limit through the owner. */
  async setLimit(limit: number): Promise<Capacity> { return ToolPkg.ipc.call("subagents.capacity", { action: "set", limit }, { targetRuntime: "main" }); },
  /** Reads behavior preferences shared by the current space. */
  async settings(): Promise<AgentSettings> { return ToolPkg.ipc.call("subagents.capacity", { action: "get_settings" }, { targetRuntime: "main" }); },
  /** Applies a complete, validated preference snapshot. */
  async setSettings(settings: AgentSettings): Promise<AgentSettings> { return ToolPkg.ipc.call("subagents.capacity", { action: "set_settings", settings }, { targetRuntime: "main" }); },
  /** Creates a child using the real source chat and execution participant; labels are assigned by the owner. */
  async spawn(parentChatId: string, task: string, participantId: string | null, name?: string, context?: string): Promise<AgentSummary> {
    return await call({ action: "spawn", parentChatId, task, participantId, ...(name === undefined ? {} : { name }), ...(context === undefined ? {} : { context }) }) as AgentSummary;
  },
  /** Reads one authenticated public transcript page from any member of this real team. */
  async dialogue(parentChatId: string, targetAgentId: string, afterIndex = 0, limit = 20): Promise<DialoguePage> {
    return await call({ action: "dialogue", parentChatId, targetAgentId, afterIndex, limit }) as DialoguePage;
  },
  async collaboration(parentChatId: string, afterSeq = 0, limit = 20): Promise<CollaborationView> {
    return await call({ action: "collaboration", parentChatId, afterSeq, limit }) as CollaborationView;
  },
  async message(parentChatId: string, to: string | null, content: string, refs: string[]): Promise<{ seq: number }> {
    return await call({ action: "message", parentChatId, to, content, refs }) as { seq: number };
  },
  async handoff(parentChatId: string, content: string, refs: string[]): Promise<{ seq: number }> {
    return await call({ action: "handoff", parentChatId, content, refs }) as { seq: number };
  },
  async plan(parentChatId: string, decision: string, assignments: PlanInput[], expectedRevision: number): Promise<CollaborationView> {
    return await call({ action: "plan", parentChatId, decision, assignments, expectedRevision }) as CollaborationView;
  },
  async verify(parentChatId: string, verification: string, expectedRevision: number): Promise<CollaborationView> {
    return await call({ action: "verify", parentChatId, verification, expectedRevision }) as CollaborationView;
  },
  /** Sends one follow-up; the UI route marks its actual source as the user. */
  async sendUser(parentChatId: string, agentId: string, message: string, interrupt: boolean): Promise<AgentSummary> {
    return await call({ action: "send_user", parentChatId, agentId, message, interrupt }) as AgentSummary;
  },
  /** Reads the target child's real model binding and configured options. */
  async modelCatalog(parentChatId: string, agentId: string): Promise<ModelCatalog> {
    return await call({ action: "model_catalog", parentChatId, agentId }) as ModelCatalog;
  },
  /** Sets or clears the child chat's independent model binding for its next request. */
  async modelSet(parentChatId: string, agentId: string, binding: ModelBinding | null): Promise<ModelBinding | null> {
    return await call({ action: "model_set", parentChatId, agentId, binding }) as ModelBinding | null;
  },
  /** Returns the currently retained children of exactly one parent chat. */
  async list(parentChatId: string): Promise<ParentSnapshot> {
    return await call({ action: "list", parentChatId }) as ParentSnapshot;
  },
  /** Waits for any selected turn to finish without cancelling work on timeout. */
  async wait(parentChatId: string, agentIds: string[], timeoutMs: number): Promise<WaitResult> {
    return await call({ action: "wait", parentChatId, agentIds, timeoutMs }) as WaitResult;
  },
  /** Sends another turn and explicitly controls interruption of an active one. */
  async send(parentChatId: string, agentId: string, message: string, interrupt: boolean): Promise<AgentSummary> {
    return await call({ action: "send", parentChatId, agentId, message, interrupt }) as AgentSummary;
  },
  /** Closes a task and its descendants after cancelling their actual executions. */
  async close(parentChatId: string, agentId: string): Promise<AgentSummary> {
    return await call({ action: "close", parentChatId, agentId }) as AgentSummary;
  },
  /** Initializes the owner once and subscribes to synchronized composer summaries. */
  async *watch(parentChatId: string, signal: AbortSignal): AsyncGenerator<ParentSnapshot> {
    const initial = await Agents.list(parentChatId);
    if (signal.aborted) return;
    yield initial;
    yield* watchParent(parentChatId, signal);
  },
  /** Subscribes only to the selected agent's latest semantic execution snapshots. */
  async *watchDetail(parentChatId: string, agentId: string, signal: AbortSignal): AsyncGenerator<Agent> {
    await Agents.list(parentChatId);
    yield* watchAgent(parentChatId, agentId, signal);
  },
};
