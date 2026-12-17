import { parseCollaboration, type Collaboration } from "./collaboration.js";
import type { Storage } from "../../../../types/v200/storage";
import { concurrencyLimit, DEFAULT_SETTINGS, MAX_ACTIVE_AGENTS, parseAgent, parseSettings, requireText, summary, type Agent, type AgentSettings, type ParentSnapshot } from "./model.js";

export interface AgentRepository {
  /** Loads durable agents once into the owning manager. */
  load(): Promise<Agent[]>;
  /** Atomically publishes the detailed record and its parent status list. */
  save(agent: Agent): Promise<void>;
  loadCollaboration(parentChatId: string): Promise<Collaboration | null>;
  saveCollaboration(team: Collaboration, agents?: Agent[]): Promise<void>;
  loadLimit(): Promise<number>;
  saveLimit(limit: number): Promise<void>;
  loadSettings(): Promise<AgentSettings>;
  saveSettings(settings: AgentSettings): Promise<void>;
}

let database: Promise<Storage.ObjectDatabase> | null = null;

/** Opens the same host-backed package database in tools, the retained owner, and UI contexts. */
function openDatabase(): Promise<Storage.ObjectDatabase> {
  if (database === null) database = Tools.Storage.objects.open({ path: ToolPkg.getSpaceDataDir() + "/subagents.sqlite" }).catch(error => { database = null; throw error; });
  return database;
}

/** Owns a serialized commit stream so concurrent child updates cannot overwrite sibling summaries. */
export class Repository implements AgentRepository {
  private readonly versions = new Map<string, string>();
  private readonly teams = new Map<string, { version: string | null; value: Collaboration | null }>();
  private writes: Promise<void> = Promise.resolve();

  /** Reads a durable coordination record scoped to one exact parent. */
  async loadCollaboration(parentChatId: string): Promise<Collaboration | null> {
    const entry = await (await openDatabase()).collection<unknown>("collaborations").get(parentChatId);
    if (entry === null) { this.teams.set(parentChatId, { version: null, value: null }); return null; }
    const team = parseCollaboration(entry.value);
    if (team.parentChatId !== parentChatId) throw new Error("Collaboration scope mismatch");
    this.teams.set(parentChatId, { version: entry.version, value: JSON.parse(JSON.stringify(team)) as Collaboration });
    return team;
  }

  /** A failed write rejects its caller without poisoning unrelated later operations. */
  private serialize(operation: () => Promise<void>): Promise<void> {
    const pending = this.writes.then(operation);
    this.writes = pending.catch(() => {});
    return pending;
  }

  /** Appends immutable events, the projection and affected agents in one guarded transaction. */
  saveCollaboration(team: Collaboration, agents: Agent[] = []): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(parseCollaboration(team))) as Collaboration;
    const records = agents.map(agent => JSON.parse(JSON.stringify(parseAgent(agent))) as Agent);
    return this.serialize(async () => {
      const previous = this.teams.get(snapshot.parentChatId);
      if (previous === undefined) throw new Error("Read collaboration before writing it");
      const oldEvents = previous.value?.events ?? [];
      if (snapshot.revision < (previous.value?.revision ?? 0) || snapshot.events.length < oldEvents.length
        || oldEvents.some((event, index) => JSON.stringify(event) !== JSON.stringify(snapshot.events[index]))) {
        throw new Error("Collaboration events are append-only");
      }
      const mutations: Storage.ObjectMutation[] = snapshot.events.slice(oldEvents.length).map(event => ({
        op: "put", collection: "collaboration_events", key: JSON.stringify([snapshot.parentChatId, event.seq]),
        value: { parentChatId: snapshot.parentChatId, ...event } as unknown as Storage.Value, expectedVersion: null,
      }));
      mutations.push({ op: "put", collection: "collaborations", key: snapshot.parentChatId,
        value: snapshot as unknown as Storage.Value, expectedVersion: previous.version });
      const db = await openDatabase();
      mutations.push(...await this.agentMutations(db, records));
      if (mutations.length > 1000) throw new Error("Collaboration transaction exceeds the host mutation limit");
      const receipt = await db.commit(mutations);
      this.teams.set(snapshot.parentChatId, { version: receipt.version, value: snapshot });
      for (const agent of records) this.versions.set(agent.id, receipt.version);
    });
  }

  /** Reads each parent's latest projection; CAS refuses concurrent ownership or stale detail updates. */
  private async agentMutations(db: Storage.ObjectDatabase, agents: Agent[]): Promise<Storage.ObjectMutation[]> {
    const mutations: Storage.ObjectMutation[] = [], parents = new Set(agents.map(agent => agent.parentChatId));
    for (const agent of agents) mutations.push({ op: "put", collection: "agents", key: agent.id,
      value: agent as unknown as Storage.Value, expectedVersion: this.versions.get(agent.id) ?? null });
    for (const parentChatId of parents) {
      const entry = await db.collection<ParentSnapshot>("parents").get(parentChatId);
      if (entry !== null && (entry.value.schemaVersion !== 1 || !Array.isArray(entry.value.agents)
        || entry.value.agents.some(agent => agent.parentChatId !== parentChatId))) throw new Error("Invalid parent projection");
      const next = new Map((entry?.value.agents ?? []).map(agent => [agent.id, agent]));
      for (const agent of agents) if (agent.parentChatId === parentChatId) next.set(agent.id, summary(agent));
      mutations.push({ op: "put", collection: "parents", key: parentChatId,
        value: { schemaVersion: 1, agents: [...next.values()] } as unknown as Storage.Value, expectedVersion: entry?.version ?? null });
    }
    return mutations;
  }

  /** Reads the persisted space-wide limit, retaining the original limit for existing installations. */
  async loadLimit(): Promise<number> {
    const entry = await (await openDatabase()).collection<unknown>("settings").get("concurrency");
    return entry === null ? MAX_ACTIVE_AGENTS : concurrencyLimit(entry.value);
  }

  /** Stores an explicitly validated concurrency setting. */
  async saveLimit(limit: number): Promise<void> {
    const db = await openDatabase(), previous = await db.collection("settings").get("concurrency");
    await db.commit([{ op: "put", collection: "settings", key: "concurrency", value: concurrencyLimit(limit), expectedVersion: previous?.version ?? null }]);
  }

  /** Loads optional settings introduced after the original concurrency preference. */
  async loadSettings(): Promise<AgentSettings> {
    const entry = await (await openDatabase()).collection<unknown>("settings").get("behavior");
    return entry === null ? { ...DEFAULT_SETTINGS } : parseSettings(entry.value);
  }

  /** Persists validated behavior preferences as one atomic value. */
  async saveSettings(settings: AgentSettings): Promise<void> {
    const value = parseSettings(settings);
    const db = await openDatabase(), previous = await db.collection("settings").get("behavior");
    await db.commit([{ op: "put", collection: "settings", key: "behavior", value: { ...value }, expectedVersion: previous?.version ?? null }]);
  }

  /** Reads every bounded storage page and rejects corrupt or duplicated identities. */
  async load(): Promise<Agent[]> {
    const collection = (await openDatabase()).collection<unknown>("agents");
    const agents: Agent[] = [];
    let after: string | null = null;
    while (true) {
      const page = await collection.list(after, 200);
      if (page.length === 0) return agents;
      for (const entry of page) {
        const agent = parseAgent(entry.value);
        if (agent.id !== entry.key || this.versions.has(agent.id)) throw new Error("Subagent storage identity mismatch");
        this.versions.set(agent.id, entry.version);
        agents.push(agent);
      }
      after = page[page.length - 1].key;
    }
  }

  /** Commits one immutable snapshot and its parent's list in the same guarded host transaction. */
  save(agent: Agent): Promise<void> {
    const snapshot = JSON.parse(JSON.stringify(parseAgent(agent))) as Agent;
    return this.serialize(async () => {
      const db = await openDatabase();
      const receipt = await db.commit(await this.agentMutations(db, [snapshot]));
      this.versions.set(snapshot.id, receipt.version);
    });
  }
}

/** Observes exact parent snapshots across engines without timer-based UI polling. */
export async function* watchParent(parentChatId: string, signal: AbortSignal): AsyncGenerator<ParentSnapshot> {
  requireText(parentChatId, "parentChatId");
  for await (const entry of (await openDatabase()).collection<unknown>("parents").watch(parentChatId, { signal })) {
    if (entry === null) {
      yield { schemaVersion: 1, agents: [] };
      continue;
    }
    const value = entry.value as ParentSnapshot;
    if (value === null || typeof value !== "object" || value.schemaVersion !== 1 || !Array.isArray(value.agents)) throw new Error("Invalid parent agent list");
    for (const item of value.agents) {
      parseAgent({ ...item, messages: [] });
      if (item.parentChatId !== parentChatId) throw new Error("Subagent parent identity mismatch");
    }
    yield value;
  }
}

/** Streams the selected agent's current semantic snapshots and final native receipt. */
export async function* watchAgent(parentChatId: string, agentId: string, signal: AbortSignal): AsyncGenerator<Agent> {
  for await (const entry of (await openDatabase()).collection<unknown>("agents").watch(agentId, { signal })) {
    if (entry === null) throw new Error("Subagent does not exist: " + agentId);
    const agent = parseAgent(entry.value);
    if (agent.id !== agentId || agent.parentChatId !== parentChatId) throw new Error("Subagent detail identity mismatch");
    yield agent;
  }
}
