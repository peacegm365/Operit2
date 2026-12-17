import { memoryPanel } from "../memory/panel.ui";
import type { ComposeDslContext, ComposeNode } from "../../../types/v201/compose-dsl";
import type { Plan, View } from "./model";

/** The host injects chatId/participantId; explicit user acceptance is separate from model reports. */
export default function ContextPanel(ctx: ComposeDslContext): ComposeNode {
  const [input] = ctx.useState<{ chatId?: string; participantId?: string | null }>("input", {});
  const [hostChatId] = ctx.useState("chatId", ""), [hostParticipantId] = ctx.useState<string | null>("participantId", null);
  const chatId = input.chatId ?? hostChatId, participantId = input.participantId === undefined ? hostParticipantId : input.participantId;
  const [view, setView] = ctx.useState<View | null>("acb.view", null), [plan, setPlan] = ctx.useState<Plan | null>("acb.plan", null);
  const [busy, setBusy] = ctx.useState("acb.busy", false), [error, setError] = ctx.useState("acb.error", ""), [result, setResult] = ctx.useState("acb.result", "");
  const [source, setSource] = ctx.useState("acb.source", "");
  async function request(action: string, params: Record<string, unknown> = {}): Promise<void> {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await ToolPkg.ipc.call<unknown, unknown>(action === "accept_task" ? "acb.private.context.accept" : "acb.private.context", { ...params, action, chatId, participantId, expected_revision: view?.revision }, { targetRuntime: "main" });
      if (action === "preview") setPlan(response as Plan);
      else if (action === "restore") {
        setSource(JSON.stringify(response, null, 2));
        setView(await ToolPkg.ipc.call("acb.private.context", { action: "inspect", chatId, participantId }, { targetRuntime: "main" }));
        setPlan(null);
      }
      else { setView(response as View); setPlan(null); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  ctx.useEffect("acb.load", () => { if (chatId) void request("inspect"); return () => {}; }, [chatId, participantId]);
  const children: ComposeNode[] = [
    ctx.UI.Text({ text: "上下文管理", style: "titleMedium" }),
    ctx.UI.Text({ text: "在聊天顶部的上下文菜单切换精简/动态。默认精简；动态保留活跃任务原文和依赖，仅整理已验收释放的内容。下方设置仅控制当前私有视图。" }),
  ];
  if (view !== null) {
    children.push(ctx.UI.Text({ text: "版本 " + view.revision + " · " + view.mode + " · 估计 " + view.estimatedTokens + " tokens · 输入预算 " + (view.inputLimit ?? "未知") }));
    children.push(ctx.UI.Row({ spacing: 8 }, (["dynamic", "normal", "extreme"] as const).map(mode => ctx.UI.TextButton({ text: mode, enabled: !busy, onClick: () => request("policy", { mode, auto: view.auto }) }))));
    children.push(ctx.UI.Switch({ checked: view.auto, enabled: !busy, onCheckedChange: auto => request("policy", { mode: view.mode, auto }) }));
    children.push(ctx.UI.TextButton({ text: "预览压缩", enabled: !busy, onClick: () => request("preview", { mode: view.mode }) }));
    if (plan !== null) {
      children.push(ctx.UI.Text({ text: "可处理 " + plan.groups.flat().length + " 片段；保护 " + plan.protectedIds.length + " 片段。比例仅为目标，实际模型费用尚未测量。" }));
      children.push(ctx.UI.Button({ text: "提交此预览", enabled: !busy && plan.groups.length > 0, onClick: () => request("compact", { plan_id: plan.id }) }));
    }
    children.push(ctx.UI.Text({ text: "实际验收结果及证据" }));
    children.push(ctx.UI.TextField({ value: result, onValueChange: setResult, minLines: 2, maxLines: 5 }));
    for (const task of view.tasks.filter(task => !task.handedOff)) children.push(ctx.UI.Column({ spacing: 4 }, [
      ctx.UI.Text({ text: task.goal, maxLines: 3 }),
      ctx.UI.Text({ text: task.status + " · 待办 " + task.pending.length + " · 工具 " + task.toolPending.length + " · 子代理 " + task.forkPending.length }),
      ctx.UI.Button({ text: "验收此任务并释放无依赖工作集", enabled: !busy && result.trim() !== "", onClick: () => request("accept_task", { task_id: task.id, result }) }),
    ]));
    for (const segment of view.segments.filter(segment => segment.kind !== "SYSTEM" && segment.kind !== "USER").slice(-30)) children.push(ctx.UI.Row({ spacing: 8 }, [
      ctx.UI.Text({ text: segment.kind + " · " + segment.tokens + " tokens", weight: 1 }),
      ctx.UI.TextButton({ text: "原文", enabled: !busy, onClick: () => request("restore", { artifact_ref: segment.artifactRef }) }),
      ctx.UI.TextButton({ text: segment.pinned ? "解除固定" : "固定", enabled: !busy && !segment.hardProtected, onClick: () => request(segment.pinned ? "unpin" : "pin", { segment_id: segment.id, reason: "User pinned this source" }) }),
    ]));
  }
  children.push(ctx.UI.TextButton({ text: "刷新", enabled: !busy && chatId !== "", onClick: () => request("inspect") }));
  children.push(memoryPanel(ctx, chatId, participantId));
  if (source) children.push(ctx.UI.Text({ text: source, selectable: true }));
  if (error) children.push(ctx.UI.Text({ text: error, color: ctx.MaterialTheme.colorScheme.error }));
  return ctx.UI.ScrollArea({ fillMaxSize: true }, ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, children));
}
