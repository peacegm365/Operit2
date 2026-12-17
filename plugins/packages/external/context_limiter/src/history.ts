/** The optional floor policy operates on whole semantic turns, in their original order. */
export function limitHistory(history: ToolPkg.PromptTurn[], floorLimit: number): ToolPkg.PromptTurn[] {
  const pairs = toolPairs(history);
  if (pairs === null) return history;
  let countedUsers = 0;
  let start = 0;
  for (let index = history.length - 1; index >= 0; index--) {
    if (history[index].kind === "USER" && ++countedUsers === floorLimit) {
      start = index;
      break;
    }
  }
  if (start === 0) return history;
  const keep = history.map((turn, index) => index >= start || turn.kind === "SYSTEM"
    || turn.kind === "SUMMARY" || turn.metadata?.contextPinned === true);
  // A pinned turn may contain one side of an older call/result group. Retain its
  // complete dependency closure instead of manufacturing an orphaned tool result.
  let changed = true;
  while (changed) {
    changed = false;
    for (const [call, result] of pairs) {
      if (keep[call] === keep[result]) continue;
      keep[call] = keep[result] = true;
      changed = true;
    }
  }
  const candidate = history.filter((_, index) => keep[index]);
  return toolPairs(candidate) === null ? history : candidate;
}

/** Validates semantic identity and protects provider state before accepting a cut. */
function toolPairs(history: ToolPkg.PromptTurn[]): Array<[number, number]> | null {
  const seen = new Set<string>();
  const pending = new Map<string, number>();
  const pairs: Array<[number, number]> = [];
  for (let index = 0; index < history.length; index++) {
    const turn = history[index];
    if ((turn.kind === "USER" || turn.kind === "SYSTEM" || turn.kind === "SUMMARY") && pending.size > 0) return null;
    const parts: unknown = turn.parts;
    if (parts !== undefined && !Array.isArray(parts)) return null;
    if ((turn.kind === "TOOL_CALL" || turn.kind === "TOOL_RESULT") && (!Array.isArray(parts) || parts.length === 0)) return null;
    for (const value of Array.isArray(parts) ? parts : []) {
      if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
      const part = value as Record<string, unknown>;
      if (part.incomplete === true) return null;
      const data = part.providerData;
      if (data !== undefined && data !== null) {
        if (typeof data !== "object" || Array.isArray(data)) return null;
        if (Object.entries(data).some(([key, value]) => key !== "providerCallId" && value !== null
          && value !== undefined && !(Array.isArray(value) && value.length === 0))) return null;
      }
      if (part.kind !== "tool_call" && part.kind !== "tool_result") continue;
      if (typeof part.toolCallId !== "string" || part.toolCallId === "") return null;
      if (part.kind === "tool_call") {
        if (seen.has(part.toolCallId) || typeof part.toolName !== "string" || part.toolName === "" || part.arguments == null) return null;
        seen.add(part.toolCallId);
        pending.set(part.toolCallId, index);
      } else {
        const call = pending.get(part.toolCallId);
        if (call === undefined) return null;
        pending.delete(part.toolCallId);
        pairs.push([call, index]);
      }
    }
  }
  return pending.size === 0 ? pairs : null;
}
