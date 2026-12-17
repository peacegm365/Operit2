import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import type { Memory } from "./model";
import type { MemoryTarget } from "./ui-memory-workspace";
import { nativeUi, uiState } from "./ui-controls";
import { text } from "./lang";

interface HistoryPage {
  items: { key: string; version: string; value: { record: Memory; archivedAt?: number } }[];
  next: string | null;
}
interface HistoryState { page: HistoryPage | null; after: string; previous: string[]; confirm: string | null; busy: boolean; error: string; }

/** Reads revisions or explicitly restores a deleted source through the owner editor's main runtime. */
export function renderMemoryHistory(ctx: ComposeDslContext, target: MemoryTarget, close: () => void, key: string, id?: string): ComposeNode {
  const { state, live, update } = uiState<HistoryState>(ctx, key, { page: null, after: "", previous: [], confirm: null, busy: false, error: "" });
  const ui = nativeUi(ctx, !state.busy);
  const alive = ctx.useRef(key + ":alive", true);
  ctx.useEffect(key + ":lifetime", () => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function read(after = "", previous: string[] = []): Promise<void> {
    const page = await ToolPkg.ipc.call<{ ownerKey: string; id?: string; after: string }, HistoryPage>("character.acb.memory.history", { ownerKey: target.ownerKey, ...(id === undefined ? {} : { id }), after }, { targetRuntime: "main" });
    if (alive.current) update({ page, after, previous, confirm: null });
  }
  async function act(operation: () => Promise<void>): Promise<void> {
    if (!alive.current || live.current.busy) return;
    update({ busy: true, error: "" });
    try { await operation(); }
    catch (error) { if (alive.current) update({ error: String(error) }); }
    finally { if (alive.current) update({ busy: false }); }
  }
  const children: ComposeNode[] = [];
  if (state.error) children.push(ui.text(state.error));
  if (state.page === null) children.push(ui.button("memory-history-retry", text("retry"), () => act(() => read())));
  else {
    if (!state.page.items.length) children.push(ui.text(text("noArchivedMemories")));
    for (const row of state.page.items) {
      const memory = row.value.record;
      children.push(ui.card("memory-history:" + row.key, memory.title, memory.content, id !== undefined ? [] : [
        ui.button("memory-restore:" + memory.id, state.confirm === memory.id ? text("confirmRestoreMemory") : text("restoreMemory"), () => {
          if (live.current.confirm !== memory.id) { update({ confirm: memory.id }); return; }
          return act(async () => {
            await ToolPkg.ipc.call("character.acb.memory.restore", { ownerKey: target.ownerKey, id: memory.id, expectedVersion: row.version }, { targetRuntime: "main" });
            await read();
          });
        }),
      ]));
    }
    children.push(ui.actions([
      ui.button("memory-history-previous", text("previous"), () => act(() => read(state.previous[state.previous.length - 1], state.previous.slice(0, -1))), state.previous.length > 0),
      ui.button("memory-history-next", text("next"), () => act(() => read(state.page!.next!, [...state.previous, state.after])), state.page.next !== null),
    ]));
  }
  return ui.dialog("memory-history-dialog", text(id === undefined ? "memoryRecycleBin" : "memoryRevisionHistory"), ui.list("memory-history-list", children), [ui.button("memory-history-close", text("close"), close)], close, "large", () => act(() => read()));
}
