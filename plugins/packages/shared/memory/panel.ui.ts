import type { ComposeDslContext, ComposeNode } from "../../../types/v201/compose-dsl";
interface Row { id: string; title: string; version: string }
interface Page { ownerKey: string; owners: string[]; scope: string; items: Row[]; deleted: Row[]; legacy: Row[]; next: string | null }
export function memoryPanel(ctx: ComposeDslContext, chatId: string, participantId: string | null): ComposeNode {
  const [page, setPage] = ctx.useState<Page | null>("acb.memory.page", null), [owner, setOwner] = ctx.useState("acb.memory.owner", "");
  const [selected, setSelected] = ctx.useState<Row | null>("acb.memory.selected", null), [title, setTitle] = ctx.useState("acb.memory.title", ""), [content, setContent] = ctx.useState("acb.memory.content", "");
  const [locked, setLocked] = ctx.useState("acb.memory.locked", false), [busy, setBusy] = ctx.useState("acb.memory.busy", false), [error, setError] = ctx.useState("acb.memory.error", ""), [detail, setDetail] = ctx.useState("acb.memory.detail", "");
  const [confirmation, setConfirmation] = ctx.useState("acb.memory.confirmation", "");
  const [cursor, setCursor] = ctx.useState("acb.memory.cursor", "");
  async function request(action: string, row?: Row, after = cursor): Promise<void> {
    setBusy(true); setError("");
    try {
      const response = await ToolPkg.ipc.call<any, any>("acb.memory.admin", { action, chatId, participantId, ownerKey: owner || undefined, id: row?.id, version: row?.version, title, content, locked, after }, { targetRuntime: "main" });
      if (action === "list") setPage(response);
      else if (action === "get") { setSelected(row!); setTitle(response.value.record.title); setContent(response.value.record.content); setLocked(response.value.record.userLocked === true); setDetail(JSON.stringify({ version: response.version, provenance: response.value.provenance, sources: response.value.record.sources, history: response.history }, null, 2)); }
      else if (action === "export") { await ctx.saveFile({ suggestedName: "acb-memory.json", content: JSON.stringify(response, null, 2), mimeType: "application/json", extensions: ["json"] }); }
      else { setSelected(null); setConfirmation(""); setPage(await ToolPkg.ipc.call("acb.memory.admin", { action: "list", chatId, participantId, ownerKey: owner || undefined }, { targetRuntime: "main" })); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  const children: ComposeNode[] = [ctx.UI.Text({ text: "持久记忆", style: "titleMedium" }), ctx.UI.TextButton({ text: "读取当前项目/分组记忆", enabled: !busy && !!chatId, onClick: () => request("list") })];
  if (page) {
    children.push(ctx.UI.Text({ text: page.scope }), ctx.UI.TextField({ value: owner, label: "记忆库（留空为默认）", onValueChange: setOwner }), ctx.UI.Text({ text: "可选记忆库：" + page.owners.join(", ") }), ctx.UI.TextButton({ text: "导出当前记忆库", enabled: !busy, onClick: () => request("export") }));
    for (const row of page.items) children.push(ctx.UI.Row({ spacing: 8 }, [ctx.UI.Text({ text: row.title, weight: 1 }), ctx.UI.TextButton({ text: "查看/编辑", enabled: !busy, onClick: () => request("get", row) }), ctx.UI.TextButton({ text: "移入回收站", enabled: !busy, onClick: () => request("delete", row) })]));
    for (const row of page.deleted) children.push(ctx.UI.Row({ spacing: 8 }, [ctx.UI.Text({ text: "已删除：" + row.title, weight: 1 }), ctx.UI.TextButton({ text: "恢复", enabled: !busy, onClick: () => request("restore", row) }), ctx.UI.TextButton({ text: "选择彻底清除", enabled: !busy, onClick: () => setSelected(row) })]));
    for (const row of page.legacy) children.push(ctx.UI.Row({ spacing: 8 }, [ctx.UI.Text({ text: "未分配旧记忆：" + row.title, weight: 1 }), ctx.UI.TextButton({ text: "授权归属当前项目/分组", enabled: !busy, onClick: () => request("assign_legacy", row) })]));
    if (page.next) children.push(ctx.UI.TextButton({ text: "下一页", enabled: !busy, onClick: () => { setCursor(page.next!); return request("list", undefined, page.next!); } }));
    if (cursor) children.push(ctx.UI.TextButton({ text: "回到首页", enabled: !busy, onClick: () => { setCursor(""); return request("list", undefined, ""); } }));
  }
  if (selected) children.push(ctx.UI.TextField({ value: title, label: "标题", onValueChange: setTitle }), ctx.UI.TextField({ value: content, label: "正文", minLines: 3, maxLines: 8, onValueChange: setContent }), ctx.UI.Text({ text: "用户锁定（阻止自动修改）" }), ctx.UI.Switch({ checked: locked, onCheckedChange: setLocked }), ctx.UI.Button({ text: "保存编辑", enabled: !busy, onClick: () => request("save", selected) }), ctx.UI.Text({ text: detail, selectable: true }), ctx.UI.TextField({ value: confirmation, label: "彻底清除需输入该记录 ID：" + selected.id, onValueChange: setConfirmation }), ctx.UI.Button({ text: "彻底清除正文、历史及关联", enabled: !busy && confirmation === selected.id, onClick: () => request("forget", selected) }), ctx.UI.Text({ text: "清除会阻止先前聊天再次自动提取该库记忆。已导出的离线备份由用户另行处理。" }));
  if (error) children.push(ctx.UI.Text({ text: error, color: ctx.MaterialTheme.colorScheme.error }));
  return ctx.UI.Column({ spacing: 8, fillMaxWidth: true }, children);
}
