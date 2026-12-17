import { requireText, type AgentSummary } from "./model.js";
import type { DialogueSource } from "./dialogue.js";

export type CollaborationPhase = "analyzing" | "executing" | "verifying" | "completed" | "paused";
export interface Assignment {
  agentId: string; task: string; dependsOn: string[]; writeSet: string[]; acceptance: string;
  status: "pending" | "running" | "completed" | "failed";
  runNumber: number | null;
  tools?: string[];
}
export interface CollaborationEvent {
  seq: number; actor: string; to: string | null; kind: "message" | "analysis" | "decision" | "handoff" | "verification" | "failure" | "receipt";
  content: string; refs: string[]; createdAt: number; runNumber?: number | null;
  source?: DialogueSource; actorId?: string | null; actorName?: string; chatId?: string; messageTimestamp?: number;
}
export interface Collaboration {
  schemaVersion: 1; parentChatId: string; revision: number; phase: CollaborationPhase;
  decision: string | null; assignments: Assignment[]; events: CollaborationEvent[];
}
export interface CollaborationView {
  parentChatId: string; revision: number; phase: CollaborationPhase; decision: string | null;
  participants: Array<{ id: string; name: string; task: string; status: string; stage: string }>;
  assignments: Assignment[]; events: CollaborationEvent[]; throughSeq: number; hasMore: boolean;
}
export interface PlanInput { agent_id: string; task: string; depends_on: string[]; write_set: string[]; acceptance: string; tools?: string[] }

export function newCollaboration(parentChatId: string): Collaboration {
  return { schemaVersion: 1, parentChatId, revision: 0, phase: "analyzing", decision: null, assignments: [], events: [] };
}

/** Validates durable coordination state without resetting a damaged record. */
export function parseCollaboration(value: unknown): Collaboration {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid collaboration record");
  const team = value as Collaboration;
  if (team.schemaVersion !== 1 || !Number.isSafeInteger(team.revision) || team.revision < 0) throw new Error("Invalid collaboration version");
  requireText(team.parentChatId, "parentChatId");
  if (!["analyzing", "executing", "verifying", "completed", "paused"].includes(team.phase) || !Array.isArray(team.events) || !Array.isArray(team.assignments)) throw new Error("Invalid collaboration state");
  if (team.decision !== null) requireText(team.decision, "decision");
  for (let index = 0; index < team.events.length; index++) {
    const event = team.events[index];
    if (event.seq !== index + 1 || !Number.isFinite(event.createdAt) || !["message", "analysis", "decision", "handoff", "verification", "failure", "receipt"].includes(event.kind)) throw new Error("Invalid collaboration event");
    requireText(event.actor, "actor"); requireText(event.content, "content");
    if (event.to !== null) requireText(event.to, "recipient");
    if (event.source !== undefined && !["main_agent", "subagent", "user", "data"].includes(event.source)) throw new Error("Invalid collaboration event source");
    if (event.actorId !== undefined && event.actorId !== null) requireText(event.actorId, "actorId");
    if (event.actorName !== undefined) requireText(event.actorName, "actorName");
    if (event.chatId !== undefined) requireText(event.chatId, "chatId");
    if (event.messageTimestamp !== undefined && (!Number.isSafeInteger(event.messageTimestamp) || event.messageTimestamp < 0)) throw new Error("Invalid collaboration message timestamp");
    textList(event.refs, "refs", 32);
  }
  for (const task of team.assignments) {
    requireText(task.agentId, "agentId"); requireText(task.task, "task"); requireText(task.acceptance, "acceptance");
    textList(task.dependsOn, "dependsOn", 16); textList(task.writeSet, "writeSet", 32); textList(task.tools ?? [], "tools", 64);
    if (!["pending", "running", "completed", "failed"].includes(task.status) || (task.runNumber !== null && (!Number.isSafeInteger(task.runNumber) || task.runNumber < 1))) throw new Error("Invalid assignment state");
  }
  return team;
}

export function textList(value: unknown, label: string, maximum: number): string[] {
  if (!Array.isArray(value) || value.length > maximum || value.some(item => typeof item !== "string" || !item.trim()) || new Set(value).size !== value.length) throw new Error(label + " must be a unique text array (maximum " + maximum + ")");
  return value.slice() as string[];
}

/** Accepts a concrete, acyclic execution plan after the parent collects analyses. */
export function executionPlan(input: unknown, agents: AgentSummary[]): Assignment[] {
  if (!Array.isArray(input) || input.length === 0 || input.length > 16) throw new Error("assignments must contain 1..16 tasks");
  const tasks: Assignment[] = input.map((value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid assignment");
    const item = value as Record<string, unknown>;
    const agentId = requireText(item.agent_id, "agent_id");
    const agent = agents.find(candidate => candidate.id === agentId);
    if (agent === undefined || agent.status !== "completed" || agent.result === null || !["committed", "not_persisted"].includes(agent.result.outcome.type)) throw new Error("Collect a successful analysis before assigning " + agentId);
    const writeSet = textList(item.write_set, "write_set", 32).map(path => path.replace(/\\/g, "/").replace(/\/$/, ""));
    if (writeSet.some(path => path !== "*" && (path === "" || path.startsWith("/") || /^[A-Za-z]:/.test(path) || path.split("/").some(segment => segment === "." || segment === ".." || segment === "")))) throw new Error("write_set uses workspace-relative paths, or * for unbounded resources");
    return { agentId, task: requireText(item.task, "task"), dependsOn: textList(item.depends_on, "depends_on", 16), writeSet,
      acceptance: requireText(item.acceptance, "acceptance"), tools: textList(item.tools ?? [], "tools", 64), status: "pending", runNumber: null };
  });
  const byId = new Map(tasks.map(task => [task.agentId, task]));
  if (byId.size !== tasks.length) throw new Error("An agent may have only one assignment in a plan");
  const visited = new Set<string>(), visiting = new Set<string>();
  function visit(id: string): void {
    if (visiting.has(id)) throw new Error("Execution dependencies contain a cycle");
    if (visited.has(id)) return;
    const task = byId.get(id);
    if (task === undefined) throw new Error("Dependency is not in this execution plan: " + id);
    visiting.add(id);
    for (const dependency of task.dependsOn) visit(dependency);
    visiting.delete(id); visited.add(id);
  }
  for (const task of tasks) visit(task.agentId);
  return tasks;
}

/** Unknown resource sets serialize against all writers; directories overlap their descendants. */
export function writeSetsConflict(left: string[], right: string[]): boolean {
  return left.some(a => right.some(b => a === "*" || b === "*" || a === b || a.startsWith(b + "/") || b.startsWith(a + "/")));
}

/** Bounds prompt copies while leaving the original event readable through pagination. */
export function excerpt(value: string, limit: number): string {
  return value.length <= limit ? value : value.slice(0, limit) + "\n[Excerpt; read the source for the remainder.]";
}

/** A closed set prevents arbitrary shell/package writes during the analysis phase. */
export function analysisToolAllowed(name: string, parameters?: unknown): boolean {
  const values = parameters !== null && typeof parameters === "object" && !Array.isArray(parameters)
    ? parameters as Record<string, unknown> : {};
  if (name === "package_proxy") {
    const target = values.tool_name;
    let nested = values.params;
    if (typeof nested === "string") { try { nested = JSON.parse(nested); } catch { return false; } }
    return typeof target === "string" && target !== "package_proxy" && analysisToolAllowed(target, nested);
  }
  if (name === "use_package") return ["subagents", "coding_git", "coding_memory", "character_memory", "character_cards"].includes(String(values.package_name));
  if (name === "package_wait") return true;
  return new Set([
    "read_file", "read_file_part", "read_file_full", "list_files", "file_info", "find_files", "grep_code", "list_core_nodes",
    "coding_git:git_status", "coding_git:git_diff", "coding_git:git_log",
    "com.operit.coding_suite/coding_git:git_status", "com.operit.coding_suite/coding_git:git_diff", "com.operit.coding_suite/coding_git:git_log",
    "subagents:get_capacity", "subagents:collaboration_status", "subagents:agent_message",
    "subagents:context_events", "subagents:read_dialogue", "subagents:read_agent_chat", "subagents:report_handoff",
    "com.operit.subagents/subagents:get_capacity", "com.operit.subagents/subagents:collaboration_status",
    "com.operit.subagents/subagents:agent_message", "com.operit.subagents/subagents:context_events", "com.operit.subagents/subagents:read_dialogue", "com.operit.subagents/subagents:read_agent_chat", "com.operit.subagents/subagents:report_handoff",
  ]).has(name) || /^(?:com\.operit\.[^/]+\/)?(?:coding_memory|programming_memory|character_memory|character_cards):(?:memory_index|memory_search|memory_read|memory_history|memory_recall_query|read_memory|search_memory|search_memory_index|get_memory_owner_key|query_memory|get_memory_by_title|query_memory_links|list_memory|list_memories)$/.test(name)
    || /^(?:com\.operit\.[^/]+\/)?context_management:(?:context_inspect|context_preview_compaction|task_checkpoint_read)$/.test(name);
}

/** Resolves wrappers without treating their string-encoded parameters as trusted identities. */
export function targetTool(name: string, parameters?: unknown): { name: string; parameters: Record<string, unknown> } | null {
  const values = parameters !== null && typeof parameters === "object" && !Array.isArray(parameters) ? parameters as Record<string, unknown> : {};
  if (name !== "package_proxy") return { name, parameters: values };
  let nested = values.params;
  if (typeof nested === "string") { try { nested = JSON.parse(nested); } catch { return null; } }
  if (typeof values.tool_name !== "string" || values.tool_name === "package_proxy") return null;
  return targetTool(values.tool_name, nested);
}

/** Opaque tools require an explicit whole-resource grant; ordinary analysis remains read-only. */
export function executionToolAllowed(name: string, parameters: unknown, writeSet: string[], tools: string[]): boolean {
  if (analysisToolAllowed(name, parameters)) return true;
  const target = targetTool(name, parameters);
  if (target === null || !tools.includes(target.name)) return false;
  // There is no host capability for canonical file leases yet. Never equate a
  // model-authored path prefix with a filesystem sandbox. Whole-resource work is serialized.
  return writeSet.includes("*");
}

/** Delegation control is always available within the fork's own durable membership. */
export function agentControlTool(name: string): boolean {
  return /^(?:com\.operit\.subagents\/)?subagents:(?:get_capacity|collaboration_status|agent_message|context_events|read_dialogue|read_agent_chat|report_handoff)$/.test(name);
}
export function parentGrantAllows(name: string, parameters: unknown, grants: string[]): boolean {
  const target = targetTool(name, parameters);
  return target !== null && (agentControlTool(target.name) || grants.includes(target.name));
}
