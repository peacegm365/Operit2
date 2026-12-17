import type { ComposeDslContext, ComposeNode } from "../../../../../../types/v201/compose-dsl";

/** Opens controls for the host-selected chat and participant. */
export default function ContextEntry(ctx: ComposeDslContext): ComposeNode {
  const [chatId] = ctx.useState("chatId", ""), [participantId] = ctx.useState<string | null>("participantId", null);
  return ctx.UI.Row({ spacing: 8 }, [
    ctx.UI.TextButton({ text: "上下文管理", enabled: chatId !== "", onClick: () => ctx.navigate("toolpkg:com.operit.character_cards:ui:acb-context", { chatId, participantId, workspaceTabId: "context:" + chatId + ":" + (participantId ?? "model:chat"), workspaceTabTitle: "上下文管理" }) }),
    ctx.UI.TextButton({ text: "会话协作", enabled: chatId !== "", onClick: () => ctx.navigate("toolpkg:com.operit.character_cards:ui:acb-collaboration", { chatId, workspaceTabId: "collaboration:" + chatId, workspaceTabTitle: "会话协作" }) }),
  ]);
}
