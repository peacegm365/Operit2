import type { Storage } from "../../../types/v201/storage";

export interface Scope { ownerId: string; projectId: string; groupId: string | null; }
export interface Session { chatId: string; scope: Scope; participantId: string | null; tools?: string[]; lastSeenSeq: number; updatedAt: number; }
export type EventType = "goal.updated" | "analysis.published" | "decision.accepted" | "task.assigned" | "task.progress" | "task.completed" | "task.failed" | "round.closed";
export interface PublicEvent { schemaVersion: 1; eventId: string; scope: Scope; seq: number; actor: string; type: EventType; payload: Record<string, unknown>; roundId: string | null; createdAt: number; }
export interface Projection { schemaVersion: 1; scope: Scope; throughSeq: number; goal: unknown; decision: unknown; tasks: Record<string, unknown>; phase: string; roundId: string | null; }
export const EVENT_TYPES: EventType[] = ["goal.updated", "analysis.published", "decision.accepted", "task.assigned", "task.progress", "task.completed", "task.failed", "round.closed"];
export function scopeKey(scope: Scope): string { return JSON.stringify([scope.ownerId, scope.projectId, scope.groupId]); }
export function required(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("INVALID_ARGUMENT: " + label);
  return value;
}
export function scope(value: unknown): Scope {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("FORBIDDEN: trusted scope is unavailable");
  const input = value as Record<string, unknown>;
  if (input.groupId !== null && typeof input.groupId !== "string") throw new Error("FORBIDDEN: invalid group");
  return { ownerId: required(input.ownerId, "owner"), projectId: required(input.projectId, "project"), groupId: input.groupId as string | null };
}
export function value(input: unknown): Storage.Value { return JSON.parse(JSON.stringify(input)) as Storage.Value; }
export function digest(input: unknown): string { return CryptoJS.SHA256(JSON.stringify(input)).toString(); }
export function data(input: unknown): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new Error("INVALID_ARGUMENT: payload must be an object");
  const object = input as Record<string, unknown>, encoded = JSON.stringify(object);
  if (encoded.length > 12000) throw new Error("INVALID_ARGUMENT: publish bounded conclusions and artifact references");
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,})|\b(?:api[_-]?key|password|authorization)\s*[=:]\s*\S+/i.test(encoded)) throw new Error("FORBIDDEN: possible credentials in shared data");
  return JSON.parse(encoded) as Record<string, unknown>;
}
export function empty(scope: Scope): Projection { return { schemaVersion: 1, scope, throughSeq: 0, goal: null, decision: null, tasks: {}, phase: "idle", roundId: null }; }
export function apply(previous: Projection, event: PublicEvent): Projection {
  if (event.seq !== previous.throughSeq + 1 || scopeKey(previous.scope) !== scopeKey(event.scope)) throw new Error("STORAGE_ERROR: public event gap or scope mismatch");
  const next: Projection = { ...previous, tasks: { ...previous.tasks }, throughSeq: event.seq };
  if (event.type === "goal.updated") {
    next.roundId = event.roundId; next.goal = event.payload; next.decision = null; next.tasks = {}; next.phase = "planning_analysis";
  } else {
    if (event.roundId !== next.roundId) throw new Error("STORAGE_ERROR: event belongs to a different collaboration round");
    if (event.type === "decision.accepted") { next.decision = event.payload; next.phase = "planning_execution"; }
    if (event.type === "task.assigned") {
      next.phase = required(event.payload.phase, "phase"); next.tasks = {};
      if (!Array.isArray(event.payload.tasks)) throw new Error("STORAGE_ERROR: invalid task projection");
      for (const raw of event.payload.tasks) { const task = data(raw); next.tasks[required(task.taskId, "taskId")] = task; }
    } else if (event.type.startsWith("task.")) {
      const id = required(event.payload.taskId, "taskId");
      const previousTask = next.tasks[id];
      next.tasks[id] = { ...(previousTask !== null && typeof previousTask === "object" && !Array.isArray(previousTask) ? previousTask : {}), ...event.payload };
    }
    if (typeof event.payload.phase === "string") next.phase = event.payload.phase;
    if (event.type === "round.closed") next.phase = required(event.payload.phase, "phase");
  }
  return next;
}
