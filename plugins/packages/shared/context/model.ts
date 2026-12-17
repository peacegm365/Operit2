import type { Storage } from "../../../types/v201/storage";

export type Mode = "dynamic" | "normal" | "extreme";
export type TaskStatus = "pending" | "running" | "blocked" | "verifying" | "completed" | "cancelled" | "failed";
export interface Task {
  id: string; goal: string; constraints: string[]; acceptance: string[]; status: TaskStatus;
  done: string[]; pending: string[]; nextAction: string; workingSet: string[]; decisions: string[];
  failedAttempts: string[]; toolPending: string[]; forkPending: string[]; memoryRefs: string[];
  baseRevision: number; handedOff: boolean; result: string | null;
}
export interface Resource { sha256?: string | null; unverified?: boolean; path: string; size: number; lastModified: string; permissions: string; owner: string; group: string; fileType: string; range?: unknown; }
export interface Segment {
  id: string; kind: ToolPkg.PromptTurnKind; tokens: number; taskIds: string[]; dependencies: string[];
  resources?: Resource[]; referenceCount?: number; pinned: boolean; pinReason?: string; hardProtected: boolean; artifactRef: string; createdAt: number; sourceVersion: string;
}
export interface Replacement { sourceIds: string[]; turns: ToolPkg.PromptTurn[]; mode: Mode; createdAt: number; sourceRevision: number; }
export interface View {
  schemaVersion: 1; scope: string; chatId: string; participantId: string | null; sourceRevision?: string; revision: number; mode: Mode; auto: boolean;
  segments: Segment[]; tasks: Task[]; replacements: Replacement[]; lastGoal: string | null;
  inputLimit: number | null; estimatedTokens: number; updatedAt: number;
}
export interface Plan { id: string; scope: string; chatId: string; participantId: string | null; revision: number; mode: Mode; groups: string[][]; protectedIds: string[]; estimatedBefore: number; createdAt: number; }
export interface ContextAdapter {
  /** Runs before accepting a smaller view. Failure leaves the old view and original artifacts intact. */
  checkpoint(chatId: string, participantId: string | null, history: ToolPkg.PromptTurn[]): Promise<void>;
  recall?(chatId: string, participantId: string | null, intent: string): Promise<void>;
}

export function contextMode(value: unknown): Mode {
  if (value !== "dynamic" && value !== "normal" && value !== "extreme") throw new Error("INVALID_ARGUMENT: mode must be dynamic, normal or extreme");
  return value;
}
export function text(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error("INVALID_ARGUMENT: " + name + " requires nonblank text");
  return value;
}
export function texts(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.length > 100 || value.some(item => typeof item !== "string" || !item.trim())) throw new Error("INVALID_ARGUMENT: " + name + " requires a bounded text array");
  return [...new Set(value)] as string[];
}
export function hash(value: unknown): string { return CryptoJS.SHA256(JSON.stringify(value)).toString(); }
/** Native event IDs distinguish repeated text and remain stable across sliding windows. */
export function sourceIds(history: ToolPkg.PromptTurn[]): string[] {
  const counts = new Map<string, number>();
  return history.map(turn => {
    const digest = hash(turn), event = turn.metadata?.acbSourceEvent;
    if (event !== undefined) return digest + ":event-" + hash(event);
    const occurrence = counts.get(digest) ?? 0;
    counts.set(digest, occurrence + 1);
    return occurrence === 0 ? digest : digest + ":" + occurrence;
  });
}
export function sourceHash(id: string): string { return id.split(":")[0]; }
export function visibleEstimate(view: View): number {
  return view.segments.reduce((sum, segment) => sum + segment.tokens, 0)
    + view.replacements.reduce((sum, item) => sum + item.turns.reduce((tokens, turn) => tokens + estimate(turn), 0)
      - view.segments.filter(segment => item.sourceIds.includes(segment.id)).reduce((tokens, segment) => tokens + segment.tokens, 0), 0);
}
export function estimate(turn: ToolPkg.PromptTurn): number {
  // A conservative local estimate, not provider usage or a billing measurement.
  return Math.ceil(JSON.stringify(turn).length / 2) + 8;
}
export function active(task: Task): boolean { return !task.handedOff || !["completed", "cancelled", "failed"].includes(task.status); }
export function protectedSegments(view: View): Set<string> {
  const keep = new Set(view.segments.filter(segment => segment.pinned || segment.hardProtected || segment.taskIds.length === 0
    || view.tasks.some(task => active(task) && task.workingSet.includes(segment.id))
    || segment.taskIds.some(id => { const task = view.tasks.find(task => task.id === id); return task === undefined || active(task); })).map(segment => segment.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const segment of view.segments) if (keep.has(segment.id)) for (const dependency of segment.dependencies) {
      if (!keep.has(dependency)) { keep.add(dependency); changed = true; }
    }
  }
  return keep;
}

/** Resolves complete semantic tool groups; unknown provider continuation data protects the whole view. */
export function dependencies(history: ToolPkg.PromptTurn[], ids: string[]): Map<string, Set<string>> | null {
  const graph = new Map(ids.map(id => [id, new Set<string>()]));
  const seen = new Set<string>(), calls = new Map<string, string>();
  for (let index = 0; index < history.length; index++) {
    const turn = history[index];
    for (const part of turn.parts ?? []) {
      if (part.incomplete || Object.entries(part.providerData ?? {}).some(([key, value]) => key !== "providerCallId" && value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0))) return null;
      if (part.kind === "tool_call") {
        if (!part.toolCallId || seen.has(part.toolCallId)) return null;
        seen.add(part.toolCallId); calls.set(part.toolCallId, ids[index]);
      } else if (part.kind === "tool_result") {
        const source = calls.get(part.toolCallId ?? "");
        if (source === undefined) return null;
        calls.delete(part.toolCallId!);
        graph.get(ids[index])!.add(source); graph.get(source)!.add(ids[index]);
      }
    }
    if ((turn.kind === "TOOL_CALL" || turn.kind === "TOOL_RESULT") && !(turn.parts?.length)) return null;
  }
  return calls.size === 0 ? graph : null;
}

/** Plans only released source groups. Neither age nor a model's claim can release an active task. */
export function preview(view: View, mode: Mode, selected?: string[]): Plan {
  const keep = protectedSegments(view), byId = new Map(view.segments.map(segment => [segment.id, segment]));
  const eligible = new Set(view.segments.filter(segment => !keep.has(segment.id)).map(segment => segment.id));
  if (selected !== undefined) for (const id of selected) {
    if (!byId.has(id)) throw new Error("NOT_FOUND: context segment");
    if (keep.has(id)) throw new Error("PROTECTED_SEGMENT: " + id);
  }
  const requested = new Set(selected ?? eligible), groups: string[][] = [];
  // Include the entire source interval of a tool/dependency group. A protected
  // interleaved turn makes that interval ineligible without blocking other groups.
  for (let start = 0; start < view.segments.length; start++) {
    if (!requested.has(view.segments[start].id)) continue;
    let end = start, valid = true;
    for (let index = start; index <= end; index++) {
      const segment = view.segments[index];
      if (!eligible.has(segment.id)) { valid = false; break; }
      for (const dependency of segment.dependencies) {
        const position = view.segments.findIndex(item => item.id === dependency);
        if (position < start) { valid = false; break; }
        end = Math.max(end, position);
      }
      if (!valid) break;
    }
    if (!valid) {
      if (selected !== undefined) throw new Error("PROTECTED_SEGMENT: noncontiguous protected dependency");
      continue;
    }
    const group = view.segments.slice(start, end + 1).map(segment => segment.id);
    groups.push(group);
    for (const id of group) requested.delete(id);
    start = end;
  }
  return { id: hash([view.scope, view.revision, mode, groups, Date.now()]), scope: view.scope, chatId: view.chatId, participantId: view.participantId,
    revision: view.revision, mode, groups, protectedIds: [...keep], estimatedBefore: view.estimatedTokens, createdAt: Date.now() };
}

/** Keeps source order and role boundaries; replacement text is data in its original security role. */
export function assemble(view: View, history: ToolPkg.PromptTurn[]): ToolPkg.PromptTurn[] {
  const ids = sourceIds(history), replacements = new Map<number, Replacement>(), occupied = new Set<number>();
  for (const replacement of view.replacements) {
    if (!replacement.sourceIds.length) continue;
    const start = ids.indexOf(replacement.sourceIds[0]);
    if (start < 0 || !replacement.sourceIds.every((id, offset) => ids[start + offset] === id)) continue;
    if (replacement.sourceIds.some((_id, offset) => occupied.has(start + offset))) throw new Error("STORAGE_ERROR: overlapping context replacements");
    replacement.sourceIds.forEach((_id, offset) => occupied.add(start + offset));
    replacements.set(start, replacement);
  }
  const result: ToolPkg.PromptTurn[] = [];
  for (let index = 0; index < history.length; index++) {
    const replacement = replacements.get(index);
    if (replacement === undefined) result.push(history[index]);
    else { result.push(...replacement.turns); index += replacement.sourceIds.length - 1; }
  }
  return result;
}

export function parseView(value: unknown): View {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("STORAGE_ERROR: invalid context view");
  const view = value as View;
  if (view.schemaVersion !== 1 || !Number.isSafeInteger(view.revision) || !Array.isArray(view.segments) || !Array.isArray(view.tasks) || !Array.isArray(view.replacements)) throw new Error("STORAGE_ERROR: unsupported context view");
  text(view.scope, "scope"); text(view.chatId, "chatId"); contextMode(view.mode);
  return view;
}
export function stored(value: unknown): Storage.Value { return JSON.parse(JSON.stringify(value)) as Storage.Value; }
