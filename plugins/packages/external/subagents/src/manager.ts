import { parentGrantAllows, analysisToolAllowed, executionToolAllowed, executionPlan, excerpt, newCollaboration, writeSetsConflict, type Collaboration, type CollaborationView } from "./collaboration.js";
import { projectDialogue, type DialogueMessage, type DialoguePage, type DialogueSource, type NativeDialoguePage } from "./dialogue.js";
import type { Chat } from "../../../../types/v200/chat.js";
import type { AgentRepository } from "./storage.js";
import { ownedForegroundTerminals } from "./terminal-cleanup.js";
import {
  DEFAULT_SETTINGS, MAX_ACTIVE_AGENTS, concurrencyLimit, errorText, isActive, parseSettings, requireText, summary,
  type Agent, type AgentContext, type AgentSettings, type AgentSummary, type Capacity, type ModelBinding, type ModelCatalog, type ModelOption, type ParentSnapshot, type Request, type Response, type WaitResult, type TerminalCleanupResult,
} from "./model.js";

/** Supplies only current public Chat capabilities; tests control the actual admission and terminal boundaries. */
export interface ChatPort {
  /** Creates an independent conversation using the explicit source's configuration hooks. */
  create(parentChatId: string): Promise<string>;
  /** Starts the sole native send lazily on the first observation pull. */
  send(request: Chat.SendRequest): AsyncIterable<Chat.SendEvent>;
  /** Requests cancellation of this package's active send in the named chat. */
  cancel(chatId: string): Promise<{ chatId: string; cancelRequested: boolean }>;
  /** Reads the host's structured processing state without inferring completion from message text. */
  isProcessing(chatId: string): Promise<boolean>;
  /** Reads one bounded chronological page from a native chat after manager authorization. */
  readDialoguePage(chatId: string, afterIndex: number, limit: number): Promise<NativeDialoguePage>;
  /** Reads only the last bounded native rows for the prompt's small recent team excerpt. */
  readDialogueTail(chatId: string, limit: number): Promise<NativeDialoguePage>;
  /** Reads the host's real per-chat model binding through the fixed Core command. */
  modelShow(chatId: string): Promise<ModelBinding | null>;
  /** Applies or clears the host's real per-chat model binding; null means inherit. */
  modelSet(chatId: string, binding: ModelBinding | null): Promise<ModelBinding | null>;
  /** Reads the real configured model directory without credentials. */
  modelOptions(): Promise<ModelOption[]>;
  /** Host atomically checks ownership and idleness before closing. */
  closeIdleTerminal(sessionId: string, sessionName: string): Promise<void>;
}

/** Defines removable timers so each wait releases its resources after either completion or timeout. */
export interface Clock {
  /** Reads the host-backed wall clock used in persisted status records. */
  now(): number;
  /** Schedules one callback and returns its exact cancellation function. */
  schedule(callback: () => void, milliseconds: number): () => void;
  /** Yields while native admission or acknowledged cancellation is still in progress. */
  delay(milliseconds: number): Promise<void>;
}

/** Correlates cancellation and completion with one immutable turn number. */
interface Execution {
  agentId: string;
  runNumber: number;
  settled: boolean;
  failure: unknown | null;
  exclusiveWrite: boolean;
  done: Promise<Agent>;
}

/** Retains only live wait subscriptions, each tied to the turns observed when the wait began. */
interface Waiter {
  targets: Map<string, number>;
  observed: Map<string, AgentSummary>;
  resolve: (result: WaitResult) => void;
  reject: (error: unknown) => void;
  cancelTimer: () => void;
}

/** Runs one space's child conversations independently of tool invocation and UI lifetimes. */
export class AgentManager {
  private initialization: Promise<void> | null = null;
  private readonly agents = new Map<string, Agent>();
  private readonly executions = new Map<string, Execution>();
  private readonly commands = new Set<string>();
  private readonly waiters = new Set<Waiter>();
  private pendingStarts = 0;
  private exclusiveStart = false;
  private readonly grants = new Map<string, string[]>();
  private readonly lastGrants = new Map<string, { participantId: string | null; tools: string[] }>();
  private readonly agentWrites = new Map<string, Promise<unknown>>();
  private scheduling: Promise<void> = Promise.resolve();
  private readonly teamCommands = new Map<string, Promise<unknown>>();
  private readonly unobserved = new Set<string>();
  private readonly lostExecutionAgents = new Set<string>();
  private limit = MAX_ACTIVE_AGENTS;
  private settings: AgentSettings = { ...DEFAULT_SETTINGS };
  private settingsWrites: Promise<void> = Promise.resolve();
  private readonly creatingChildren = new Map<string, number>();

  /** Binds durable storage, native Chat operations, clocks and explicit background diagnostics. */
  constructor(
    private readonly repository: AgentRepository,
    private readonly chat: ChatPort,
    private readonly clock: Clock,
    private readonly reportError: (error: unknown) => void,
  ) {}

  /** Loads records once and truthfully marks observations lost through a runtime restart. */
  private ready(): Promise<void> {
    if (this.initialization === null) this.initialization = this.initialize();
    return this.initialization;
  }

  /** Preserves history while exposing lost ownership instead of claiming that a native turn finished. */
  private async initialize(): Promise<void> {
    this.limit = concurrencyLimit(await this.repository.loadLimit());
    this.settings = parseSettings(await this.repository.loadSettings());
    for (const saved of await this.repository.load()) {
      if (this.agents.has(saved.id)) throw new Error("Duplicate subagent identity");
      const agent: Agent = isActive(saved.status)
        ? { ...saved, status: "interrupted", updatedAt: this.clock.now(), error: "Plugin runtime restarted; the previous turn's observation was lost. Native execution may still be active." }
        : saved;
      this.agents.set(agent.id, agent);
      if (isActive(saved.status)) this.lostExecutionAgents.add(saved.id);
      if (isActive(saved.status) || saved.status === "interrupted") this.unobserved.add(saved.chatId);
      if (agent !== saved) await this.repository.save(agent);
    }
  }

  /** Reports space-wide occupancy, including starts reserved before native creation. */
  async capacity(): Promise<Capacity> {
    await this.ready();
    await this.refreshUnobserved();
    const active = this.activeCount();
    return { limit: this.limit, active, available: Math.max(0, this.limit - active) };
  }

  /** Counts live observations, in-flight admissions, and still-running turns from a previous runtime. */
  private activeCount(): number {
    return [...this.executions.values()].filter(execution => !execution.settled).length + this.pendingStarts + this.unobserved.size;
  }

  /** Releases a recovered reservation only after the host reports its conversation idle. */
  private async refreshUnobserved(): Promise<void> {
    for (const chatId of [...this.unobserved]) if (!await this.chat.isProcessing(chatId)) this.unobserved.delete(chatId);
  }

  /** Serializes settings changes and applies each only after its durable write succeeds. */
  async setLimit(value: unknown): Promise<Capacity> {
    const limit = concurrencyLimit(value);
    await this.ready();
    const write = this.settingsWrites.then(async () => { await this.repository.saveLimit(limit); this.limit = limit; });
    this.settingsWrites = write.catch(() => {});
    await write;
    return this.capacity();
  }

  /** Returns the durable behavior preferences used by tools and UI. */
  async getSettings(): Promise<AgentSettings> { await this.ready(); return { ...this.settings }; }

  /** Serializes preference writes with the concurrency setting. */
  async setSettings(value: unknown): Promise<AgentSettings> {
    const settings = parseSettings(value);
    await this.ready();
    const write = this.settingsWrites.then(async () => { await this.repository.saveSettings(settings); this.settings = settings; });
    this.settingsWrites = write.catch(() => {});
    await write;
    return { ...settings };
  }

  /** Rebuilds pending delegation references from the owner, independently of chat summaries. */
  async context(chatId: string): Promise<AgentContext> {
    requireText(chatId, "chatId");
    await this.ready();
    const saved = this.agents.get(chatId);
    const self = saved?.status === "closed" ? undefined : saved;
    const current = self === undefined || self.status === "closed" ? null : {
      id: self.id, parentChatId: self.parentChatId, task: self.task, status: self.status, runNumber: self.runNumber,
    };
    const children = [...this.agents.values()]
      .filter(agent => agent.parentChatId === chatId && agent.status !== "closed")
      .map(agent => ({ id: agent.id, chatId: agent.chatId, name: agent.name, status: agent.status, runNumber: agent.runNumber }));
    if (self === undefined && children.length === 0) return { current: null, children: [], nestingAllowed: true };
    const parentChatId = this.teamRoot(chatId);
    const team = await this.team(parentChatId, async value => value);
    const collaboration = this.teamView(team, chatId, Math.max(0, team.events.length - 12), 12);
    const recentDialogue = await this.recentDialogue(chatId, parentChatId, team);
    return { current, children, nestingAllowed: self === undefined || this.settings.allowNested,
      ...(self?.inheritedContext === undefined ? {} : { inheritedContext: self.inheritedContext }),
      ...(self?.stage === undefined ? {} : { stage: self.stage }),
      ...(collaboration.participants.length === 0 ? {} : { collaboration }),
      ...(recentDialogue.length === 0 ? {} : { recentDialogue }) };

  }

  /** Dispatches the same explicit operations for model tools and composer controls. */
  async request(request: Request): Promise<Response> {
    await this.ready();
    requireText(request.parentChatId, "parentChatId");
    switch (request.action) {
      case "grants": {
        const grant = this.lastGrants.get(request.parentChatId);
        if (grant === undefined) throw new Error("Parent has no captured execution grant; prepare a model request in this chat before delegating maintenance");
        return { participantId: grant.participantId, tools: grant.tools.slice() };
      }
      case "spawn": return this.spawn(request);
      case "plan": return this.plan(request);
      case "collaboration": return this.collaboration(request.parentChatId, request.afterSeq, request.limit);
      case "dialogue": return this.dialogue(request.parentChatId, request.targetAgentId, request.afterIndex, request.limit);
      case "message": return this.message(request.parentChatId, request.to, request.content, request.refs, "message");
      case "handoff": return this.message(request.parentChatId, null, request.content, request.refs, "handoff");
      case "verify": return this.verify(request.parentChatId, request.verification, request.expectedRevision);
      case "list": return this.list(request.parentChatId);
      case "wait": return this.wait(request.parentChatId, request.agentIds, request.timeoutMs);
      case "send": return this.command(request.parentChatId, request.agentId, () => this.sendInput(request, this.actorSource(request.parentChatId)));
      case "send_user": return this.command(request.parentChatId, request.agentId, () => this.sendInput(request, "user"));
      case "model_catalog": return this.modelCatalog(request.parentChatId, request.agentId);
      case "model_set": return this.command(request.parentChatId, request.agentId, () => this.modelSet(request));
      case "close": return this.command(request.parentChatId, request.agentId, () => this.close(request.parentChatId, request.agentId));
      case "close_if_completed": return this.command(request.parentChatId, request.agentId, () => this.closeIfCompleted(request.parentChatId, request.agentId));
      case "release_idle_terminals": return this.command(request.parentChatId, request.agentId, () => this.releaseIdleTerminals(request.parentChatId, request.agentId));
      default: throw new Error("Unknown subagent operation");
    }
  }

  /** Serializes one parent's coordination state without holding a database transaction across native calls. */
  private team<T>(parentChatId: string, operation: (team: Collaboration) => Promise<T>): Promise<T> {
    const previous = this.teamCommands.get(parentChatId) ?? Promise.resolve();
    const pending = previous.then(async () => {
      const team = await this.repository.loadCollaboration(parentChatId) ?? newCollaboration(parentChatId);
      // Runtime restart loses observation ownership. Never replay a possibly executed assignment.
      if (team.phase === "executing" && team.assignments.some(task => (task.status === "running" || task.status === "pending") && this.lostExecutionAgents.has(task.agentId))) {
        team.phase = "paused";
        this.event(team, parentChatId, null, "failure", "Execution observation was lost. Reconcile child chats and native activity before submitting a new plan.", []);
        await this.repository.saveCollaboration(team);
      }
      return operation(team);
    });
    const settled = pending.then(() => {}, () => {});
    this.teamCommands.set(parentChatId, settled);
    void settled.then(() => { if (this.teamCommands.get(parentChatId) === settled) this.teamCommands.delete(parentChatId); });
    return pending;
  }

  /** Resolves every managed descendant to its original native root through persisted parent links. */
  private teamRoot(chatId: string): string {
    let current = chatId;
    const seen = new Set<string>();
    while (true) {
      const agent = this.agents.get(current);
      if (agent === undefined) return current;
      if (seen.has(current)) throw new Error("Invalid subagent parent cycle");
      seen.add(current);
      current = agent.parentChatId;
    }
  }

  private teamAgents(rootChatId: string): Agent[] {
    return [...this.agents.values()].filter(agent => this.teamRoot(agent.id) === rootChatId);
  }

  /** Model controls address an owned child chat only; a plain parent chat cannot masquerade as one. */
  private modelAgent(caller: string, agentId: string): Agent {
    const agent = this.owned(caller, agentId);
    if (this.teamRoot(agent.id) !== this.teamRoot(caller)) throw new Error("FORBIDDEN: model binding must target this team");
    if (agent.status === "closing" || agent.status === "closed") throw new Error("Subagent is closed or closing");
    return agent;
  }

  private validateModelBinding(binding: ModelBinding | null): void {
    if (binding === null) return;
    if (typeof binding !== "object") throw new Error("Invalid model binding");
    requireText(binding.providerId, "providerId");
    requireText(binding.modelId, "modelId");
  }

  /** Reads actual host binding/directory and never invents an unconfigured model. */
  private async modelCatalog(caller: string, agentId: string): Promise<ModelCatalog> {
    await this.ready();
    const agent = this.modelAgent(caller, agentId);
    const [binding, models] = await Promise.all([this.chat.modelShow(agent.chatId), this.chat.modelOptions()]);
    if (binding !== null) this.validateModelBinding(binding);
    if (!Array.isArray(models)) throw new Error("Invalid model directory");
    const options: ModelOption[] = models.map(item => {
      if (typeof item !== "object") throw new Error("Invalid model option");
      requireText(item.providerId, "providerId"); requireText(item.modelId, "modelId");
      requireText(item.providerName, "providerName");
      return { providerId: item.providerId, providerName: item.providerName, modelId: item.modelId };
    });
    return { chatId: agent.chatId, binding, models: options };
  }

  /** Applies a real binding to the child's native chat; a running turn keeps its already-bound model. */
  private async modelSet(request: Extract<Request, { action: "model_set" }>): Promise<ModelBinding | null> {
    await this.ready();
    this.validateModelBinding(request.binding);
    const agent = this.modelAgent(request.parentChatId, request.agentId);
    const result = await this.chat.modelSet(agent.chatId, request.binding);
    if (result !== null) this.validateModelBinding(result);
    return result;
  }

  /** Generates compact, never-reused labels from every persisted team member, including closed tasks. */
  private nextAgentName(rootChatId: string): string {
    const members = this.teamAgents(rootChatId);
    const used = new Set(members.map(agent => agent.name));
    let number = members.length + 1;
    while (used.has(number + "号")) number++;
    return number + "号";
  }

  /** Role labels are derived from durable membership, never from tool parameters. */
  private actorSource(chatId: string): Exclude<DialogueSource, "data"> {
    return this.agents.has(chatId) ? "subagent" : "main_agent";
  }

  private actorName(chatId: string): string {
    return this.agents.get(chatId)?.name ?? "Main agent";
  }

  /** Resolves membership from durable parent links, never a model-supplied team identity. */
  private collaborationParent(chatId: string): string {
    const agent = this.agents.get(chatId);
    if (agent === undefined) return chatId;
    if (agent.status === "closed") return chatId;
    if (agent.status === "closing") throw new Error("Closing subagents cannot publish or control collaboration");
    return this.teamRoot(chatId);
  }

  private event(team: Collaboration, actor: string, to: string | null, kind: Collaboration["events"][number]["kind"], content: string, refs: string[], attribution?: {
    source: DialogueSource; actorId: string | null; actorName: string; chatId: string; messageTimestamp?: number;
  }): number {
    const seq = team.events.length + 1;
    const source = attribution?.source ?? (kind === "failure" || kind === "receipt" ? "data" : this.actorSource(actor));
    const identity = attribution ?? { source, actorId: source === "user" || source === "data" ? null : actor,
      actorName: source === "user" ? "User" : source === "data" ? "Data" : this.actorName(actor), chatId: actor };
    team.events.push({ seq, actor, to, kind, content, refs: refs.slice(), createdAt: this.clock.now(), runNumber: this.agents.get(actor)?.runNumber ?? null,
      source: identity.source, actorId: identity.actorId, actorName: identity.actorName, chatId: identity.chatId,
      ...(identity.messageTimestamp === undefined ? {} : { messageTimestamp: identity.messageTimestamp }) });
    team.revision++;
    return seq;
  }

  /** Team messages are public to every member; recipients remain routing metadata, not a privacy boundary. */
  private teamView(team: Collaboration, caller: string, afterSeq: number, limit: number): CollaborationView {
    const root = team.parentChatId;
    if (caller !== root && this.teamRoot(caller) !== root) throw new Error("FORBIDDEN: caller is not a member of this subagent team");
    const visible = team.events.filter(event => event.seq > afterSeq);
    const events = visible.slice(0, limit);
    return {
      parentChatId: team.parentChatId, phase: team.phase, revision: team.revision, decision: team.decision,
      participants: this.teamAgents(root).filter(agent => agent.status !== "closed")
        .map(agent => ({ id: agent.id, name: agent.name, task: agent.task, status: agent.status, stage: agent.stage ?? "execution" })),
      assignments: team.assignments.map(task => ({ ...task, dependsOn: task.dependsOn.slice(), writeSet: task.writeSet.slice() })),
      events: events.map(event => ({ ...event, refs: event.refs.slice() })),
      throughSeq: visible.length > limit ? events[events.length - 1].seq : team.events.length,
      hasMore: visible.length > limit,
    };
  }

  async collaboration(caller: string, afterSeq: number, limit: number): Promise<CollaborationView> {
    await this.ready();
    if (!Number.isSafeInteger(afterSeq) || afterSeq < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("Invalid event cursor or limit (1..50)");
    const parent = this.collaborationParent(caller);
    if (parent !== caller && this.teamRoot(caller) !== parent) throw new Error("FORBIDDEN: caller is not a member of this subagent team");
    return this.team(parent, async team => this.teamView(team, caller, afterSeq, limit));
  }

  /** Reads only a native chat identity resolved from the caller's actual team membership. */
  private async dialogue(caller: string, targetAgentId: string, afterIndex: number, limit: number): Promise<DialoguePage> {
    requireText(targetAgentId, "targetAgentId");
    if (!Number.isSafeInteger(afterIndex) || afterIndex < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error("Invalid dialogue cursor or limit (1..50)");
    await this.ready();
    const callerAgent = this.agents.get(caller);
    if (callerAgent !== undefined && (callerAgent.status === "closed" || callerAgent.status === "closing")) throw new Error("FORBIDDEN: inactive subagents cannot read team dialogue");
    const root = this.teamRoot(caller);
    const members = this.teamAgents(root);
    if (members.length === 0) throw new Error("FORBIDDEN: conversation has no subagent team");
    let target: { id: string; chatId: string; name: string; source: "main_agent" | "subagent" };
    if (targetAgentId === "main_agent") target = { id: root, chatId: root, name: "Main agent", source: "main_agent" };
    else {
      const agent = this.agents.get(targetAgentId);
      if (agent === undefined || this.teamRoot(agent.id) !== root) throw new Error("FORBIDDEN: target is not a member of this subagent team");
      target = { id: agent.id, chatId: agent.chatId, name: agent.name, source: "subagent" };
    }
    const page = await this.chat.readDialoguePage(target.chatId, afterIndex, limit);
    if (page.chatId !== target.chatId || page.startIndex !== afterIndex || afterIndex > page.totalMessages
      || page.nextIndex < afterIndex || page.totalMessages < 0 || page.nextIndex > page.totalMessages) throw new Error("Native dialogue page does not match the authorized request");
    const team = await this.team(root, async value => value);
    return projectDialogue(page, target, team.events.filter(event => event.chatId === target.chatId && event.messageTimestamp !== undefined));
  }

  /** Reads only a short public tail from the other members for the current request boundary. */
  private async recentDialogue(caller: string, root: string, team: Collaboration): Promise<DialogueMessage[]> {
    const targets = [
      { id: root, chatId: root, name: "Main agent", source: "main_agent" as const },
      ...this.teamAgents(root).filter(agent => agent.status !== "closed")
        .map(agent => ({ id: agent.id, chatId: agent.chatId, name: agent.name, source: "subagent" as const })),
    ].filter(target => target.id !== caller).slice(0, 8);
    const pages = await Promise.all(targets.map(async target => {
      try {
        const page = await this.chat.readDialogueTail(target.chatId, 4);
        return projectDialogue(page, target, team.events.filter(event => event.chatId === target.chatId && event.messageTimestamp !== undefined)).messages.slice(-1);
      } catch (error) {
        this.reportError(error);
        return [];
      }
    }));
    return pages.flat().map(message => ({ ...message, content: excerpt(message.content, 600) }));
  }

  /** Delivers durable team or directed messages without interrupting a live model request. */
  private async message(caller: string, to: string | null, content: string, refs: string[], kind: "message" | "handoff"): Promise<{ seq: number }> {
    requireText(content, "message");
    if (content.length > 12000) throw new Error("message must be at most 12000 characters; use evidence references for larger output");
    const parent = this.collaborationParent(caller);
    if (to !== null && to !== parent) {
      const target = this.agents.get(to);
      if (target === undefined || this.teamRoot(target.id) !== parent) throw new Error("Message recipient is not a member of this subagent team");
      if (target.status === "closed" || target.status === "closing") throw new Error("Message recipient is closed");
    }
    return this.team(parent, async team => {
      const seq = this.event(team, caller, to, kind, content, refs);
      await this.repository.saveCollaboration(team);
      return { seq };
    });
  }

  /** Only the parent can accept a decision after every retained participant has finished analysis. */
  private async plan(request: Extract<Request, { action: "plan" }>): Promise<CollaborationView> {
    requireText(request.decision, "decision");
    return this.team(this.teamRoot(request.parentChatId), async team => {
      if (request.expectedRevision !== team.revision) throw new Error("VERSION_CONFLICT: reread collaboration_status before planning");
      if (team.phase === "executing") throw new Error("An execution plan is already active");
      const children = [...this.agents.values()].filter(agent => agent.parentChatId === request.parentChatId && agent.status !== "closed");
      if (children.some(agent => agent.status !== "completed")) throw new Error("Collect all analyses; failed, cancelled or interrupted participants must be reconciled or closed");
      if (children.some(agent => !team.events.some(event => event.actor === agent.id && event.kind === "handoff" && event.runNumber === agent.runNumber))) throw new Error("Every participant must explicitly publish report_handoff for its current analysis");
      for (const child of children) {
        const execution = this.executions.get(child.id);
        if (execution !== undefined && !execution.settled) await execution.done;
        if (await this.chat.isProcessing(child.chatId)) throw new Error("A native participant is still executing");
      }
      team.assignments = executionPlan(request.assignments, children.map(summary));
      if (team.assignments.some(task => (task.tools ?? []).some(tool => !(this.current(task.agentId).toolGrants ?? []).includes(tool)))) throw new Error("FORBIDDEN: assignment tools exceed the fixed parent grant");
      team.phase = "executing";
      team.decision = request.decision;
      this.event(team, request.parentChatId, null, "decision", request.decision, []);
      const queued: Agent[] = [];
      for (const task of team.assignments) {
        const agent = this.current(task.agentId);
        task.runNumber = agent.runNumber + 1;
        queued.push({ ...agent, stage: "execution", status: "queued", runNumber: task.runNumber,
          lastInput: task.task, inputSource: this.actorSource(request.parentChatId), toolCalls: 0, deadlineAt: this.clock.now() + 180000, messages: [], result: null, error: null, updatedAt: this.clock.now() });
      }
      await this.repository.saveCollaboration(team, queued);
      for (const agent of queued) { this.agents.set(agent.id, agent); this.publish(agent); }
      await this.schedulePlan(team);
      return this.teamView(team, request.parentChatId, Math.max(0, team.events.length - 12), 12);
    });
  }

  /** Starts only dependency-ready work; existing package admission and overlapping write sets are shared. */
  private schedulePlan(team: Collaboration): Promise<void> {
    const pending = this.scheduling.then(() => this.dispatchPlan(team));
    this.scheduling = pending.catch(() => {});
    return pending;
  }

  private async dispatchPlan(team: Collaboration): Promise<void> {
    if (team.phase !== "executing") return;
    for (const task of team.assignments) {
      if (task.status !== "pending" || task.dependsOn.some(id => team.assignments.find(item => item.agentId === id)?.status !== "completed")) continue;
      const running = team.assignments.filter(item => item.status === "running");
      // The host has no file leases/fencing for arbitrary plugin tools. Serialize all
      // writers across this space; declared paths alone cannot prove resource isolation.
      if (running.some(other => writeSetsConflict(task.writeSet, other.writeSet))) continue;
      if ([...this.executions.values()].some(execution => !execution.settled && (task.writeSet.length > 0 || execution.exclusiveWrite))) continue;
      await this.refreshUnobserved();
      if (this.unobserved.size > 0 || task.writeSet.length > 0 && this.pendingStarts > 0) continue;
      if (this.activeCount() >= this.limit) break;
      const agent = this.owned(team.parentChatId, task.agentId);
      if (agent.status === "closed" || agent.status === "closing" || await this.chat.isProcessing(agent.chatId)) {
        team.phase = "paused";
        this.event(team, team.parentChatId, null, "failure", "Assignment cannot start because its native conversation is unavailable or active: " + task.agentId, []);
        await this.repository.saveCollaboration(team);
        return;
      }
      const exclusiveWrite = task.writeSet.length > 0;
      await this.reserveStart(exclusiveWrite);
      try {
        const dependencies = task.dependsOn.map(id => {
          const source = this.current(id);
          const published = team.events.filter(event => event.actor === id && event.kind === "handoff" && event.runNumber === source.runNumber);
          return { agentId: id, chatId: source.chatId, runNumber: source.runNumber,
            handoffs: published.map(event => ({ seq: event.seq, content: excerpt(event.content, 6000), refs: event.refs })) };
        });
        const next: Agent = { ...agent, stage: "execution", status: "starting", runNumber: agent.runNumber,
          lastInput: "Accepted execution assignment.\n" + JSON.stringify({ decision: team.decision, task: task.task, writeSet: task.writeSet, acceptance: task.acceptance, dependencies }),
          updatedAt: this.clock.now(), result: null, error: null, messages: [] };
        task.status = "running"; task.runNumber = next.runNumber;
        this.event(team, team.parentChatId, null, "message", "Execution assigned to " + task.agentId + ": " + task.task, []);
        await this.repository.saveCollaboration(team, [next]);
        this.agents.set(next.id, next); this.publish(next);
        this.launch(next, task.writeSet.length > 0);
      } catch (error) {
        team.phase = "paused";
        this.event(team, team.parentChatId, null, "failure", errorText(error), []);
        await this.repository.saveCollaboration(team);
        throw error;
      } finally { this.pendingStarts--; if (exclusiveWrite) this.exclusiveStart = false; }
    }
    if (team.assignments.length > 0 && team.assignments.every(task => task.status === "completed")) {
      team.phase = "verifying";
      this.event(team, team.parentChatId, null, "message", "All execution receipts are available. The parent must integrate and verify the handoffs before finish_collaboration.", []);
      await this.repository.saveCollaboration(team);
    }
  }

  /** Publishes only completion metadata; private replies never become sibling handoffs implicitly. */
  private async settled(agent: Agent): Promise<void> {
    if (agent.stage === undefined) return;
    await this.team(this.teamRoot(agent.id), async team => {
      const task = team.assignments.find(item => item.agentId === agent.id && item.runNumber === agent.runNumber);
      const published = team.events.some(event => event.actor === agent.id && event.kind === "handoff" && event.runNumber === agent.runNumber);
      const success = agent.status === "completed" && agent.result !== null && published;
      if (task !== undefined) task.status = success ? "completed" : "failed";
      const outcome = agent.result?.outcome;
      if (outcome?.type === "committed" && typeof outcome.userMessageTimestamp === "number"
        && Number.isSafeInteger(outcome.userMessageTimestamp) && outcome.userMessageTimestamp >= 0) {
        const source = agent.inputSource ?? "user";
        const actorChatId = source === "user" ? null : agent.parentChatId;
        const actorName = source === "user" ? "User" : this.actorName(agent.parentChatId);
        const sourceActor = actorChatId ?? agent.chatId;
        this.event(team, sourceActor, agent.id, "message", JSON.stringify({ type: "native_input_attribution", runNumber: agent.runNumber }),
          ["chat:" + agent.chatId + "/message:" + outcome.userMessageTimestamp],
          { source, actorId: actorChatId, actorName, chatId: agent.chatId, messageTimestamp: outcome.userMessageTimestamp });
      }
      const content = JSON.stringify({ agentId: agent.id, chatId: agent.chatId, runNumber: agent.runNumber, stage: agent.stage,
        status: agent.status, handoffPublished: published,
        verification: "Agent-reported output; the receiving agent must check evidence and acceptance." });
      this.event(team, agent.id, agent.parentChatId, success ? "receipt" : "failure", content, ["chat:" + agent.chatId + "/run:" + agent.runNumber]);
      const failedRecords: Agent[] = [];
      if (task !== undefined && !success) {
        team.phase = "paused";
        for (const pending of team.assignments.filter(item => item.status === "pending")) {
          pending.status = "failed";
          const queued = this.current(pending.agentId);
          const failed: Agent = { ...queued, status: "failed", result: null, error: "Execution plan paused after " + agent.id + " failed or was closed", updatedAt: this.clock.now() };
          failedRecords.push(failed);
        }
      }
      await this.repository.saveCollaboration(team, failedRecords);
      for (const failed of failedRecords) { this.agents.set(failed.id, failed); this.publish(failed); }
      await this.schedulePlan(team);
    });
    // A different parent's completion can free this space's shared execution slots.
    const parents = new Set([...this.agents.values()].map(item => this.teamRoot(item.id)));
    for (const parent of parents) {
      if (parent !== this.teamRoot(agent.id)) await this.team(parent, team => this.schedulePlan(team));
    }
  }

  /** Records the parent's integration check after all native tasks have succeeded. */
  private async verify(caller: string, verification: string, expectedRevision: number): Promise<CollaborationView> {
    requireText(verification, "verification");
    return this.team(this.teamRoot(caller), async team => {
      if (team.revision !== expectedRevision) throw new Error("VERSION_CONFLICT: reread collaboration_status before verification");
      if (team.phase !== "verifying" || team.assignments.some(task => task.status !== "completed")) throw new Error("All execution tasks must succeed before verification");
      team.phase = "completed";
      this.event(team, caller, null, "verification", verification, []);
      await this.repository.saveCollaboration(team);
      return this.teamView(team, caller, Math.max(0, team.events.length - 12), 12);
    });
  }

  /** Captures tool availability at the parent's actual request boundary. */
  async captureGrants(chatId: string, tools: string[], participantId: string | null = null): Promise<void> {
    await this.ready();
    this.grants.set(JSON.stringify([chatId, participantId ?? "model:chat"]), [...new Set(tools)]);
    this.lastGrants.set(chatId, { participantId, tools: [...new Set(tools)] });
  }

  /** Intersects fixed parent grants with the accepted assignment and a durable call budget. */
  async toolPolicy(chatId: string, toolName: string, parameters?: unknown, participantId: string | null = null): Promise<{ action: "allow" | "block"; reason?: string }> {
    await this.ready();
    const agent = this.agents.get(chatId);
    if (agent === undefined || agent.stage === undefined) return { action: "allow" };
    const execution = this.executions.get(agent.id);
    // Closing a managed task preserves its native chat for future user-owned turns.
    // A still-settling/closing managed send remains fenced until its real receipt.
    if (agent.status === "closed" && (execution === undefined || execution.settled) && !this.commands.has(agent.id)) return { action: "allow" };
    return this.team(this.teamRoot(agent.id), async team => {
      const current = this.current(agent.id);
      if ((current.participantId ?? "model:chat") !== (participantId ?? "model:chat")) return { action: "block", reason: "FORBIDDEN: actual execution participant differs from the assigned fork participant" };
      if (current.status !== "starting" && current.status !== "running") return { action: "block", reason: "This subagent has no running assignment" };
      if (current.deadlineAt !== undefined && this.clock.now() >= current.deadlineAt) return { action: "block", reason: "BUDGET_EXCEEDED: subagent deadline reached" };
      if ((current.toolCalls ?? 0) >= 30) return { action: "block", reason: "BUDGET_EXCEEDED: subagent tool-call budget reached" };
      const assignment = team.assignments.find(task => task.agentId === current.id && task.runNumber === current.runNumber);
      const allowed = parentGrantAllows(toolName, parameters, current.toolGrants ?? []) && (current.stage === "analysis" ? analysisToolAllowed(toolName, parameters)
        : team.phase === "executing" && assignment?.status === "running"
          && executionToolAllowed(toolName, parameters, assignment.writeSet,
            (assignment.tools ?? []).filter(tool => (current.toolGrants ?? []).includes(tool))));
      if (!allowed) return { action: "block", reason: "FORBIDDEN: tool is outside the fixed parent grants or current read-only/execution assignment. Opaque writes require an explicit tools list and write_set [*]; scoped filesystem leases are unavailable." };
      await this.save(current.id, latest => ({ ...latest, toolCalls: (latest.toolCalls ?? 0) + 1, updatedAt: this.clock.now() }));
      return { action: "allow" };
    });
  }

  /** Rejects foreign IDs before any wait, cancellation or conversation mutation. */
  private owned(parentChatId: string, agentId: string): Agent {
    requireText(agentId, "agentId");
    const agent = this.agents.get(agentId);
    if (agent === undefined || agent.parentChatId !== parentChatId) throw new Error("Subagent does not belong to this conversation: " + agentId);
    return agent;
  }

  /** Returns one exact current agent; a disappeared record is an internal state error. */
  private current(agentId: string): Agent {
    const agent = this.agents.get(agentId);
    if (agent === undefined) throw new Error("Missing managed subagent: " + agentId);
    return agent;
  }

  /** Publishes immutable snapshots; persistence failures remain failures of the originating operation. */
  private save(agentId: string, update: (current: Agent) => Agent): Promise<Agent> {
    const pending = (this.agentWrites.get(agentId) ?? Promise.resolve()).then(async () => {
      const agent = update(this.current(agentId));
      await this.repository.save(agent);
      this.agents.set(agent.id, agent);
      if (isActive(agent.status)) this.publish(agent);
      return agent;
    });
    const finished = pending.then(() => {}, () => {});
    this.agentWrites.set(agentId, finished);
    void finished.then(() => { if (this.agentWrites.get(agentId) === finished) this.agentWrites.delete(agentId); });
    return pending;
  }

  /** Lists both active and retained finished children of the selected parent. */
  private list(parentChatId: string): ParentSnapshot {
    return { schemaVersion: 1, agents: [...this.agents.values()].filter(agent => agent.parentChatId === parentChatId).map(summary) };
  }

  /** Reserves creation capacity and protects active parent controls without locking retained closed conversations. */
  private async spawn(request: Extract<Request, { action: "spawn" }>): Promise<AgentSummary> {
    requireText(request.task, "task");
    if (request.name !== undefined) requireText(request.name, "name");
    if (request.participantId !== null) requireText(request.participantId, "participantId");
    await this.reserveStart();
    const savedParent = this.agents.get(request.parentChatId);
    const managedParent = savedParent?.status === "closed" ? undefined : savedParent;
    const grandparent = managedParent === undefined ? undefined : this.agents.get(managedParent.parentChatId);
    if (grandparent !== undefined || managedParent !== undefined && !this.settings.allowNested) {
      this.pendingStarts--;
      throw new Error("Nested subagents are disabled in subagent settings");
    }
    if (managedParent !== undefined && (managedParent.status === "closing" || managedParent.recoveryFence === true || this.commands.has(managedParent.id))) {
      this.pendingStarts--;
      throw new Error("The parent subagent is closing or has a control operation in progress");
    }
    const creating = this.creatingChildren.get(request.parentChatId);
    this.creatingChildren.set(request.parentChatId, creating === undefined ? 1 : creating + 1);
    try {
      return await this.team(this.teamRoot(request.parentChatId), async team => {
      if (team.phase === "executing") throw new Error("Finish or pause the execution plan before adding analysis agents");
      // The parent explicitly selects a bounded snapshot; private messages are never copied implicitly.
      const extra = request.context === undefined ? "" : requireText(request.context, "context");
      if (extra.length > 12000) throw new Error("context must be at most 12000 characters");
      const chatId = requireText(await this.chat.create(request.parentChatId), "created chatId");
      if (this.agents.has(chatId) || chatId === request.parentChatId) throw new Error("Native creation returned a reused conversation identity");
      const now = this.clock.now();
      const inputSource = this.actorSource(request.parentChatId);
      const agent: Agent = {
        schemaVersion: 1, id: chatId, chatId, parentChatId: request.parentChatId,
        name: this.nextAgentName(this.teamRoot(request.parentChatId)), task: request.task, participantId: request.participantId,
        status: "starting", stage: "analysis", inputSource, toolGrants: this.grants.get(JSON.stringify([request.parentChatId, request.participantId ?? "model:chat"]))?.slice() ?? [], toolCalls: 0, deadlineAt: now + 180000, inheritedContext: extra, runNumber: 1, lastInput: request.task,
        createdAt: now, updatedAt: now, error: null, result: null, messages: [],
      };
      team.phase = "analyzing";
      team.assignments = [];
      team.decision = null;
      this.event(team, request.parentChatId, null, "message", "Analysis responsibility assigned to " + chatId + ": " + request.task, []);
      await this.repository.saveCollaboration(team, [agent]);
      this.agents.set(agent.id, agent); this.publish(agent);
      this.launch(agent);
      return summary(agent);
      });
    } finally {
      this.pendingStarts--;
      const count = this.creatingChildren.get(request.parentChatId);
      if (count === undefined) throw new Error("Missing child creation reservation");
      if (count === 1) this.creatingChildren.delete(request.parentChatId);
      else this.creatingChildren.set(request.parentChatId, count - 1);
    }
  }

  /** Reserves global capacity for both creation and follow-up sends before their first await. */
  private async reserveStart(exclusiveWrite = false): Promise<void> {
    if (this.exclusiveStart) throw new Error("An exclusive writer is being admitted; wait for its native receipt");
    if (exclusiveWrite) {
      if (this.activeCount() > 0) throw new Error("Other subagent admissions or executions are still active");
      this.exclusiveStart = true;
    }
    // Reserve before awaiting native state; independent parents share the same counter.
    this.pendingStarts++;
    try {
      await this.refreshUnobserved();
      if ([...this.executions.values()].some(execution => !execution.settled && execution.exclusiveWrite)) throw new Error("An exclusive writer is active; wait for its native receipt before starting other work");
      if (this.activeCount() > this.limit) throw new Error("Subagent concurrency limit reached (" + this.limit + "); wait for a running agent to finish before starting another");
    } catch (error) { this.pendingStarts--; if (exclusiveWrite) this.exclusiveStart = false; throw error; }
  }

  /** Prevents competing interrupt and close requests from scheduling overlapping turns. */
  private async command<T>(parentChatId: string, agentId: string, operation: () => Promise<T>): Promise<T> {
    this.owned(parentChatId, agentId);
    if (this.commands.has(agentId)) throw new Error("Another control operation is still in progress for this subagent");
    this.commands.add(agentId);
    try { return await operation(); }
    finally { this.commands.delete(agentId); }
  }

  /** Starts generation without holding the caller's tool or composer action open. */
  private launch(agent: Agent, exclusiveWrite = false): void {
    this.lostExecutionAgents.delete(agent.id);
    let resolveDone!: (agent: Agent) => void;
    let rejectDone!: (error: unknown) => void;
    const done = new Promise<Agent>((resolve, reject) => { resolveDone = resolve; rejectDone = reject; });
    const execution: Execution = { agentId: agent.id, runNumber: agent.runNumber, settled: false, failure: null, exclusiveWrite, done };
    this.executions.set(agent.id, execution);
    const cancelTimer = agent.deadlineAt === undefined ? () => {} : this.clock.schedule(() => {
      void this.cancelExecution(execution).catch(this.reportError);
    }, Math.max(0, agent.deadlineAt - this.clock.now()));
    void this.execute(execution).then(
      finished => { cancelTimer(); resolveDone(finished); },
      error => { cancelTimer(); rejectDone(error); },
    );
    void done.then(finished => this.settled(finished), () => {}).catch(this.reportError);
    void done.catch(error => {
      this.failWaiters(execution, error);
      this.reportError(error);
    });
  }

  /** Consumes native semantic replacements and records only the actual originating terminal receipt. */
  private async execute(execution: Execution): Promise<Agent> {
    const agent = this.current(execution.agentId);
    const request: Chat.SendRequest = {
      kind: "submit", chatId: agent.chatId, runtime: "main", notifyReply: false,
      budget: { key: "fork:" + agent.parentChatId + ":" + agent.id + ":" + agent.runNumber, maxTokens: 65536, deadlineAt: agent.deadlineAt ?? this.clock.now() + 180_000 },
      input: { text: agent.lastInput, attachments: [], replyToMessageTimestamp: null },
      turn: agent.participantId === null ? { kind: "execute" } : { kind: "execute", participantId: agent.participantId },
    };
    let iterator: AsyncIterator<Chat.SendEvent>;
    try { iterator = this.chat.send(request)[Symbol.asyncIterator](); }
    catch (error) {
      try { return await this.finishFailure(execution, errorText(error)); }
      finally { execution.settled = true; }
    }
    try {
      while (true) {
        // Catch only native observation errors; failed storage writes must not be retried as task updates.
        const pulled = await iterator.next().then(
          value => ({ type: "value" as const, value }),
          error => ({ type: "error" as const, error }),
        );
        if (pulled.type === "error") return await this.finishFailure(execution, errorText(pulled.error));
        if (pulled.value.done) return await this.finishFailure(execution, "Native observation ended without its terminal receipt");
        const event = pulled.value.value;
        const current = this.current(execution.agentId);
        if (current.runNumber !== execution.runNumber) throw new Error("Subagent turn identity changed during observation");
        const invalid = this.eventError(current, event);
        if (invalid !== null) return await this.finishFailure(execution, invalid);
        if (event.type === "part") {
          await this.save(current.id, latest => {
            const invalid = this.eventError(latest, event);
            if (invalid !== null) throw new Error(invalid);
            const index = latest.messages.findIndex(message => message.messageTimestamp === event.messageTimestamp);
            const messages = latest.messages.slice();
            const snapshot = { messageTimestamp: event.messageTimestamp, revision: event.revision, parts: event.parts };
            if (index === -1) messages.push(snapshot); else messages[index] = snapshot;
            return { ...latest, status: latest.status === "closing" ? "closing" : "running", messages, updatedAt: this.clock.now() };
          });
          continue;
        }
        if (event.type !== "completed") throw new Error("Invalid native subagent completion");
        const outcome = { ...event.result.outcome };
        let status: Agent["status"];
        let error: string | null = null;
        switch (outcome.type) {
          case "committed": case "not_persisted": status = outcome.status; break;
          case "blocked": status = "failed"; error = outcome.message === undefined ? "The chat input hook blocked this task" : outcome.message; break;
          case "consumed": status = "failed"; error = "A chat input hook consumed this turn; its later execution is not owned by this subagent"; break;
          default: throw new Error("Unknown native subagent outcome");
        }
        const finished = await this.save(current.id, latest => ({
          ...latest, status: latest.status === "closing" ? "closed" : status,
          updatedAt: this.clock.now(), error,
          result: { response: event.result.aiResponse === undefined ? null : event.result.aiResponse, outcome },
        }));
        this.publish(finished);
        return finished;
      }
    } finally {
      try {
        if (iterator.return !== undefined) await iterator.return();
      } finally {
        execution.settled = true;
      }
    }
  }

  /** Validates native identities and revision order before any event can mutate the durable task. */
  private eventError(agent: Agent, event: Chat.SendEvent): string | null {
    if (event.type === "part") {
      if (event.chatId !== agent.chatId) return "Native snapshot names a different conversation";
      if (!Number.isSafeInteger(event.messageTimestamp) || !Number.isSafeInteger(event.revision) || event.revision < 1 || !Array.isArray(event.parts)) return "Native snapshot has invalid fields";
      const previous = agent.messages.find(message => message.messageTimestamp === event.messageTimestamp);
      if (previous !== undefined && event.revision <= previous.revision) return "Native snapshot revision did not advance";
      return null;
    }
    if (event.type !== "completed" || event.result.chatId !== agent.chatId) return "Native completion names a different conversation";
    const outcome = event.result.outcome;
    if (outcome.type === "committed" || outcome.type === "not_persisted") {
      if (outcome.status !== "completed" && outcome.status !== "cancelled") return "Native completion has an invalid status";
    } else if (outcome.type !== "blocked" && outcome.type !== "consumed") return "Native completion has an invalid outcome";
    return null;
  }

  /** Persists an actual observation failure without inventing a successful native receipt. */
  private async finishFailure(execution: Execution, error: string): Promise<Agent> {
    const agent = this.current(execution.agentId);
    await this.chat.cancel(agent.chatId);
    const deadline = this.clock.now() + 30_000;
    while (await this.chat.isProcessing(agent.chatId)) {
      if (this.clock.now() >= deadline) throw new Error("CANCELLATION_PENDING: native work is still stopping after observation failure: " + error);
      await this.clock.delay(50);
    }
    const failed = await this.save(execution.agentId, current => ({
      ...current, status: current.status === "closing" ? "closed" : "failed", updatedAt: this.clock.now(), error, result: null,
    }));
    this.publish(failed);
    return failed;
  }

  /** Waits for cancellation admission or settlement of this same turn while the command lock excludes newer turns. */
  private async cancelExecution(execution: Execution): Promise<void> {
    const deadline = this.clock.now() + 30_000;
    while (!execution.settled) {
      if (this.clock.now() >= deadline) throw new Error("CANCELLATION_PENDING: wait for the native turn's terminal receipt before retrying");
      const acknowledgement = await this.chat.cancel(execution.agentId);
      if (acknowledgement.chatId !== execution.agentId || typeof acknowledgement.cancelRequested !== "boolean") throw new Error("Invalid native cancellation acknowledgement");
      if (acknowledgement.cancelRequested) break;
      await this.clock.delay(50);
    }
    let cancelDeadline = () => {};
    try {
      await Promise.race([execution.done, new Promise<never>((_resolve, reject) => {
        cancelDeadline = this.clock.schedule(() => reject(new Error("CANCELLATION_PENDING: wait for the native turn's terminal receipt before retrying")), Math.max(0, deadline - this.clock.now()));
      })]);
    } finally { cancelDeadline(); }
  }

  /** Reconciles manual resumes and lost observers through native ownership, then waits for actual idleness. */
  private async stopNativeChat(chatId: string): Promise<void> {
    if (!await this.chat.isProcessing(chatId)) return;
    const acknowledgement = await this.chat.cancel(chatId);
    if (acknowledgement.chatId !== chatId || typeof acknowledgement.cancelRequested !== "boolean") throw new Error("Invalid native cancellation acknowledgement");
    if (!acknowledgement.cancelRequested && await this.chat.isProcessing(chatId)) throw new Error("The active native conversation could not be cancelled by this package");
    const deadline = this.clock.now() + 30_000;
    while (await this.chat.isProcessing(chatId)) {
      if (this.clock.now() >= deadline) throw new Error("CANCELLATION_PENDING: wait for the delegated conversation and its background work to stop before retrying");
      await this.clock.delay(100);
    }
    this.unobserved.delete(chatId);
    this.lostExecutionAgents.delete(chatId);
  }

  /** Interrupts only the owned turn, then creates one new turn after its genuine finalization. */
  private async sendInput(request: Extract<Request, { action: "send" }> | Extract<Request, { action: "send_user" }>, source: Exclude<DialogueSource, "data">): Promise<AgentSummary> {
    requireText(request.message, "message");
    await this.team(this.teamRoot(request.parentChatId), async team => {
      if (team.phase === "executing") throw new Error("Execution is scheduled by plan_execution; do not bypass dependencies with send_input");
    });
    if (typeof request.interrupt !== "boolean") throw new Error("interrupt must be boolean");
    const current = this.owned(request.parentChatId, request.agentId);
    if (current.status === "closed" || current.status === "closing") throw new Error("Subagent is closed or closing");
    const execution = this.executions.get(current.id);
    if (execution !== undefined && !execution.settled) {
      if (!request.interrupt) throw new Error("Subagent is running; set interrupt=true to replace its current turn");
      await this.cancelExecution(execution);
    }
    if (await this.chat.isProcessing(current.chatId)) {
      if (!request.interrupt) throw new Error("The native conversation still has an active execution; set interrupt=true to take over");
      await this.stopNativeChat(current.chatId);
    }
    await this.reserveStart();
    try {
      if (await this.chat.isProcessing(current.chatId)) throw new Error("The native conversation still has an active execution; a new turn cannot start");
      const next = await this.save(current.id, latest => ({ ...latest, stage: "analysis", status: "starting", runNumber: latest.runNumber + 1, lastInput: request.message,
        inputSource: source, updatedAt: this.clock.now(), toolCalls: 0, deadlineAt: this.clock.now() + 180000, result: null, error: null, messages: [] }));
      this.launch(next);
      return summary(next);
    } finally { this.pendingStarts--; }
  }

  /** Release only observed foreground sessions from a finished, idle child. */
  private async releaseIdleTerminals(parentChatId: string, agentId: string): Promise<TerminalCleanupResult> {
    const agent = this.owned(parentChatId, agentId);
    if (agent.status !== "completed" && agent.status !== "closed") throw new Error("Subagent is not completed");
    const execution = this.executions.get(agentId);
    if (execution !== undefined && !execution.settled) throw new Error("Subagent execution is still settling");
    if (await this.chat.isProcessing(agent.chatId)) throw new Error("Native conversation is still processing");
    const closed: string[] = [], retained: string[] = [];
    for (const session of ownedForegroundTerminals(agent)) {
      try { await this.chat.closeIdleTerminal(session.sessionId, session.sessionName); closed.push(session.sessionId); }
      catch { retained.push(session.sessionId); }
    }
    return {closed, retained};
  }

  /** Fences a finished agent without cancelling an active turn or descendant. */
  private async closeIfCompleted(parentChatId: string, agentId: string): Promise<AgentSummary> {
    const agent = this.owned(parentChatId, agentId);
    if (agent.status !== "completed" && agent.status !== "closed") throw new Error("Subagent is not completed");
    if (this.creatingChildren.has(agent.chatId) || [...this.agents.values()].some(child => child.parentChatId === agent.chatId)) throw new Error("Subagent has retained children");
    const execution = this.executions.get(agentId);
    if (execution !== undefined && !execution.settled) throw new Error("Subagent execution is still settling");
    if (await this.chat.isProcessing(agent.chatId)) throw new Error("Native conversation is still processing");
    if (agent.status === "closed" && agent.recoveryFence === true) return summary(agent);
    const closed = await this.save(agentId, latest => ({ ...latest, status: "closed", recoveryFence: true, updatedAt: this.clock.now() }));
    this.publish(closed); return summary(closed);
  }

  /** Cancels the owned execution before closing the task while retaining its conversation and history. */
  private async close(parentChatId: string, agentId: string): Promise<AgentSummary> {
    const agent = this.owned(parentChatId, agentId);
    if (this.creatingChildren.has(agent.chatId)) throw new Error("A child creation is still in progress; wait for its creation acknowledgement before closing the parent");
    const children = [...this.agents.values()].filter(child => child.parentChatId === agent.chatId);
    for (const child of children) await this.command(child.parentChatId, child.id, () => this.close(child.parentChatId, child.id));
    const execution = this.executions.get(agentId);
    if (execution !== undefined && !execution.settled) {
      await this.save(agentId, latest => ({ ...latest, status: "closing", updatedAt: this.clock.now() }));
      await this.cancelExecution(execution);
    }
    // A runtime restart loses the observation; close still requires the actual host conversation to become idle.
    await this.stopNativeChat(agent.chatId);
    const closed = await this.save(agentId, latest => ({ ...latest, status: "closed", updatedAt: this.clock.now() }));
    this.publish(closed);
    if (agent.status === "queued") await this.settled(closed);
    return summary(closed);
  }

  /** Subscribes to the exact current turns and removes every listener and timer when this wait ends. */
  private wait(parentChatId: string, agentIds: string[], timeoutMs: number): Promise<WaitResult> {
    if (!Array.isArray(agentIds) || agentIds.length < 1 || agentIds.length > 16 || new Set(agentIds).size !== agentIds.length) throw new Error("agent_ids must contain 1..16 unique identities");
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30_000) throw new Error("timeout_ms must be an integer from 1 to 30000");
    const agents = agentIds.map(id => this.owned(parentChatId, id));
    for (const agent of agents) {
      const execution = this.executions.get(agent.id);
      if (execution !== undefined && execution.runNumber === agent.runNumber && execution.failure !== null) return Promise.reject(execution.failure);
    }
    if (agents.some(agent => !isActive(agent.status))) return Promise.resolve({ timed_out: false, agents: agents.map(summary) });
    return new Promise<WaitResult>((resolve, reject) => {
      const waiter: Waiter = {
        targets: new Map(agents.map(agent => [agent.id, agent.runNumber])),
        observed: new Map(agents.map(agent => [agent.id, summary(agent)])),
        resolve, reject, cancelTimer: () => {},
      };
      waiter.cancelTimer = this.clock.schedule(() => this.finishWait(waiter, true), timeoutMs);
      this.waiters.add(waiter);
    });
  }

  /** Completes a wait with only its captured turns, even if another command already started a later turn. */
  private finishWait(waiter: Waiter, timedOut: boolean): void {
    waiter.cancelTimer();
    this.waiters.delete(waiter);
    waiter.resolve({ timed_out: timedOut, agents: [...waiter.observed.values()] });
  }

  /** Sends settled snapshots to matching turns without waking waits for unrelated or newer work. */
  private publish(agent: Agent): void {
    for (const waiter of [...this.waiters]) {
      if (waiter.targets.get(agent.id) !== agent.runNumber) continue;
      waiter.observed.set(agent.id, summary(agent));
      if (!isActive(agent.status)) this.finishWait(waiter, false);
    }
  }

  /** Propagates infrastructure failures to live callers rather than allowing a false timeout or completion. */
  private failWaiters(execution: Execution, error: unknown): void {
    execution.failure = error;
    for (const waiter of [...this.waiters]) {
      if (waiter.targets.get(execution.agentId) !== execution.runNumber) continue;
      waiter.cancelTimer();
      this.waiters.delete(waiter);
      waiter.reject(error);
    }
  }
}
