import type { ComposeDslContext, ComposeNode } from "../../../types/v201/compose-dsl";

/** Users select existing sessions and an explicit budget; enabling never clones their private histories. */
export default function CollaborationPanel(ctx: ComposeDslContext): ComposeNode {
  const [input] = ctx.useState<{ chatId?: string }>("input", {});
  const [hostChatId] = ctx.useState("chatId", "");
  const chatId = input.chatId ?? hostChatId;
  const [state, setState] = ctx.useState<Record<string, unknown> | null>("shared.state", null);
  const [goal, setGoal] = ctx.useState("shared.goal", ""), [members, setMembers] = ctx.useState("shared.members", "");
  const [timeout, setTimeoutValue] = ctx.useState("shared.timeout", "300"), [calls, setCalls] = ctx.useState("shared.calls", "100");
  const [tokens, setTokens] = ctx.useState("shared.tokens", "262144");
  const [verification, setVerification] = ctx.useState("shared.verification", ""), [error, setError] = ctx.useState("shared.error", ""), [busy, setBusy] = ctx.useState("shared.busy", false);
  async function request(action: string, params: Record<string, unknown> = {}): Promise<void> {
    if (busy) return; setBusy(true); setError("");
    try {
      const user = ["start", "pause", "finish"].includes(action);
      await ToolPkg.ipc.call(user ? "acb.public.user" : "acb.public", { ...params, chatId, action, expected_revision: state?.revision, idempotency_key: String(Date.now()) + ":" + action }, { targetRuntime: "main" });
      setState(await ToolPkg.ipc.call("acb.public", { chatId, action: "round_status" }, { targetRuntime: "main" }));
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  ctx.useEffect("shared.load", () => { if (chatId) void request("round_status"); return () => {}; }, [chatId]);
  return ctx.UI.ScrollArea({ fillMaxSize: true }, ctx.UI.Column({ fillMaxWidth: true, padding: 16, spacing: 12 }, [
    ctx.UI.Text({ text: "会话协作", style: "titleMedium" }),
    ctx.UI.Text({ text: "选择已在同项目、同分组发过请求的持久会话。各会话私有历史保持独立，只共享显式发布的结论和交接。" }),
    ctx.UI.TextField({ value: goal, onValueChange: setGoal, minLines: 2 }),
    ctx.UI.Text({ text: "参与会话 ID（逗号分隔，包含当前会话）" }),
    ctx.UI.TextField({ value: members, onValueChange: setMembers }),
    ctx.UI.Text({ text: "最长秒数 / 工具调用预算" }),
    ctx.UI.Row({ spacing: 8 }, [ctx.UI.TextField({ value: timeout, onValueChange: setTimeoutValue, weight: 1 }), ctx.UI.TextField({ value: calls, onValueChange: setCalls, weight: 1 })]),
    ctx.UI.Text({ text: "整轮累计 Token 预算（包含每次重发的输入和输出预留）" }),
    ctx.UI.TextField({ value: tokens, onValueChange: setTokens }),
    ctx.UI.Text({ text: "实际 Token 和费用在供应商未返回用量时显示未知。预算不足会停止委派。" }),
    ctx.UI.Button({ text: "开启所选会话协作", enabled: !busy && !!chatId && !!goal.trim(), onClick: () => request("start", { goal, participants: [...new Set([chatId, ...members.split(",").map(item => item.trim()).filter(Boolean)])], timeout_seconds: Number(timeout), max_tool_calls: Number(calls), max_tokens: Number(tokens) }) }),
    ctx.UI.TextButton({ text: "刷新阶段与任务", enabled: !busy, onClick: () => request("round_status") }),
    ...(state === null ? [] : [ctx.UI.Text({ text: JSON.stringify(state, null, 2), selectable: true })]),
    ctx.UI.TextField({ value: verification, onValueChange: setVerification, minLines: 2, maxLines: 5 }),
    ctx.UI.Row({ spacing: 8 }, [
      ctx.UI.OutlinedButton({ text: "暂停", enabled: !busy && state !== null, onClick: () => request("pause", { reason: verification || "User paused collaboration" }) }),
      ctx.UI.Button({ text: "验收整合结果", enabled: !busy && state?.phase === "verifying" && verification.trim() !== "", onClick: () => request("finish", { verification }) }),
    ]),
    ...(error ? [ctx.UI.Text({ text: error, color: ctx.MaterialTheme.colorScheme.error })] : []),
  ]));
}
