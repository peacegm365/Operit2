import type { ComposeDslContext, ComposeNode } from "../../../../../types/v200/compose-dsl.js";
import type { CollaborationView } from "../collaboration.js";
import type { DialoguePage, DialogueSource } from "../dialogue.js";
import { Agents } from "../client.js";
import { DEFAULT_WAIT_MS, errorText, isActive, requireText, type Agent, type ModelCatalog } from "../model.js";
import { format, text } from "../lang.js";

/** Owns the selected child's presentation; closing this tab only releases its observers. */
export default function Conversation(ctx: ComposeDslContext): ComposeNode {
  const [input] = ctx.useState<{ parentChatId: string; agentId: string }>("input", { parentChatId: "", agentId: "" });
  const chatId = requireText(input.parentChatId, "parentChatId");
  const selectedId = requireText(input.agentId, "agentId");
  const [agent, setAgent] = ctx.useState<Agent | null>("subagents.detail", null);
  const [message, setMessage] = ctx.useState("subagents.message", "");
  const [expanded, setExpanded] = ctx.useState("subagents.input-expanded", false);
  const [busy, setBusy] = ctx.useState("subagents.busy", false);
  const [waiting, setWaiting] = ctx.useState("subagents.waiting", false);
  const [error, setError] = ctx.useState<string | null>("subagents.error", null);
  const [notice, setNotice] = ctx.useState<string | null>("subagents.notice", null);
  const [catalog, setCatalog] = ctx.useState<ModelCatalog | null>("subagents.models", null);
  const [page, setPage] = ctx.useState<DialoguePage | null>("subagents.dialogue", null);
  const [team, setTeam] = ctx.useState<CollaborationView | null>("subagents.team", null);
  const [view, setView] = ctx.useState<"dialogue" | "native" | "team">("subagents.view", "native");
  function sourceLabel(source?: DialogueSource): string {
    return text(source === "user" ? "userSource" : source === "main_agent" ? "mainSource" : source === "subagent" ? "subagentSource" : "dataSource");
  }
  async function readPage(afterIndex = 0): Promise<void> {
    const next = await Agents.dialogue(chatId, selectedId, afterIndex, 20);
    if (selectedRef.current === selectedId) setPage(next);
  }
  async function refreshPublic(): Promise<void> {
    const [models, dialogue, collaboration] = await Promise.all([
      Agents.modelCatalog(chatId, selectedId), Agents.dialogue(chatId, selectedId, page?.startIndex ?? 0, 20),
      Agents.collaboration(chatId, 0, 50),
    ]);
    if (selectedRef.current !== selectedId) return;
    setCatalog(models); setPage(dialogue); setTeam(collaboration);
  }
  const selectedRef = ctx.useRef<string | null>("subagents.selected", selectedId);
  selectedRef.current = selectedId;

  /** Streams only the chosen task's current execution and cancels the old collector on selection changes. */
  ctx.useEffect("subagents.detail-watch", () => {
    setAgent(null);
    setError(null);
    setMessage("");
    setNotice(null); setCatalog(null); setPage(null); setTeam(null);
    void refreshPublic().catch(failure => { if (selectedRef.current === selectedId) setError(errorText(failure)); });
    const controller = new AbortController();
    /** Applies full native message replacements through the package's synchronized detail record. */
    void (async () => {
      try {
        for await (const value of Agents.watchDetail(chatId, selectedId, controller.signal)) {
          if (controller.signal.aborted) return;
          setAgent(value);
          if (!isActive(value.status)) void readPage(page?.startIndex ?? 0).catch(failure => setError(errorText(failure)));
        }
      } catch (failure) {
        if (!controller.signal.aborted) { setError(errorText(failure)); ctx.reportError(failure); }
      }
    })();
    /** Releases the detail observer while preserving its task and native execution. */
    return () => { controller.abort(); };
  }, [chatId, selectedId]);

  /** Runs a concrete control action and keeps its actual error visible in the workspace conversation. */
  async function act(operation: () => Promise<void>): Promise<void> {
    setBusy(true);
    setError(null);
    try { await operation(); }
    catch (failure) { setError(errorText(failure)); ctx.reportError(failure); }
    finally { setBusy(false); }
  }

  /** Preserves the selected task's identity while closing its native execution and descendants. */
  async function close(agentId: string): Promise<void> {
    await act(async () => { await Agents.close(chatId, agentId); });
  }

  /** Sends a new instruction only through the owner's explicit interrupt policy. */
  async function send(interrupt: boolean): Promise<void> {
    const target = selectedId;
    await act(async () => {
      const native = await Tools.Chat.agentStatus(target);
      if (native.chatId !== target) throw new Error("Native conversation identity changed");
      await Agents.sendUser(chatId, target, message, interrupt || native.isProcessing);
      await refreshPublic();
      if (selectedRef.current === target) setMessage("");
    });
  }

  /** Lets the user keep waiting in bounded intervals while other execution controls remain available. */
  async function wait(): Promise<void> {
    const target = selectedId;
    setWaiting(true);
    setNotice(null);
    setError(null);
    try {
      const result = await Agents.wait(chatId, [target], DEFAULT_WAIT_MS);
      if (selectedRef.current === target) setNotice(result.timed_out ? text("waitNotice") : text("waitEnded"));
    } catch (failure) {
      if (selectedRef.current === target) { setError(errorText(failure)); ctx.reportError(failure); }
    } finally { setWaiting(false); }
  }

  const editable = agent !== null && agent.status !== "closed" && agent.status !== "closing";
  const active = agent !== null && isActive(agent.status);
  const canSend = editable && !busy && message.trim() !== "";
  const sendLabel = busy ? text("processing") : !editable ? (agent === null ? text("reading") : text(agent.status)) : active ? text("interruptSend") : text("sendNew");
  return ctx.UI.Column({ key: "subagents.conversation", fillMaxWidth: true, fillMaxHeight: true, padding: 12, spacing: 8 }, [
    ctx.UI.Text({ text: agent === null ? text("conversationTitle") : agent.name, style: "titleMedium", maxLines: 1, overflow: "ellipsis" }),
    ...(agent === null ? [ctx.UI.Text({ text: text("readingDetail") })] : [
      ctx.UI.Text({ text: text(agent.status) + " · " + format("turn", agent.runNumber), style: "labelMedium" }),
      ...(catalog === null ? [] : [
      ctx.UI.DropdownMenu({ key: "subagents.model-select", label: text("chatModel"), text: catalog.binding === null ? text("inheritModel") : catalog.binding.providerId + " / " + catalog.binding.modelId,
          enabled: !busy && editable, onClick: index => { void act(async () => {
            const option = index === 0 ? null : catalog.models[index - 1];
            if (option === undefined) throw new Error("Invalid configured model selection");
            await Agents.modelSet(chatId, selectedId, option === null ? null : { providerId: option.providerId, modelId: option.modelId });
            await refreshPublic();
          }); } }, [ctx.UI.Text({ text: text("inheritModel") }), ...catalog.models.map(option => ctx.UI.Text({ text: option.providerName + " / " + option.modelId }))]),
        ctx.UI.Text({ text: text("nextRequest"), style: "bodySmall" }),
      ]),
      ctx.UI.Row({ key: "subagents.views", spacing: 4 }, [
        ctx.UI.TextButton({ key: "subagents.view-dialogue", text: text("publicDialogue"), onClick: () => setView("dialogue") }),
        ctx.UI.TextButton({ key: "subagents.view-native", text: text("nativeChat"), onClick: () => setView("native") }),
        ctx.UI.TextButton({ key: "subagents.view-team", text: text("teamMessages"), onClick: () => setView("team") }),
        ctx.UI.TextButton({ key: "subagents.view-refresh", text: text("refresh"), enabled: !busy, onClick: () => act(refreshPublic) }),
      ]),
      ...(view === "native" ? [ctx.UI.AiChat({ key: "subagents.execution", chatId: agent.chatId, showInput: false, weight: 1, fillMaxWidth: true })]
        : [ctx.UI.ScrollArea({ weight: 1, fillMaxWidth: true }, ctx.UI.Column({ spacing: 8 }, view === "dialogue"
          ? (page?.messages ?? []).map(item => ctx.UI.Column({ spacing: 2 }, [
            ctx.UI.Text({ text: sourceLabel(item.source) + " · " + item.actorName, style: "labelMedium" }),
            ctx.UI.Text({ text: item.content, selectable: true }),
          ]))
          : (team?.events ?? []).filter(item => !item.refs.some(ref => ref.startsWith("chat:"))).map(item => ctx.UI.Column({ spacing: 2 }, [
            ctx.UI.Text({ text: sourceLabel(item.source) + " · " + (item.actorName ?? item.actor), style: "labelMedium" }),
            ctx.UI.Text({ text: item.content, selectable: true }),
          ]))))]),
      ...(view === "dialogue" && page?.hasMore ? [ctx.UI.TextButton({ key: "subagents.dialogue-next", text: text("nextPage"), enabled: !busy, onClick: () => act(() => readPage(page.nextIndex)) })] : []),
      ...(view === "team" && team?.hasMore ? [ctx.UI.TextButton({ key: "subagents.team-next", text: text("nextPage"), enabled: !busy, onClick: () => act(async () => { setTeam(await Agents.collaboration(chatId, team.throughSeq, 50)); }) })] : []),
      ...(agent.error === null ? [] : [ctx.UI.Text({ text: agent.error, color: ctx.MaterialTheme.colorScheme.error })]),
    ]),
    ...(notice === null ? [] : [ctx.UI.Text({ key: "subagents.notice", text: notice, style: "bodySmall" })]),
    ...(error === null ? [] : [ctx.UI.Text({ text: error, style: "bodySmall", color: ctx.MaterialTheme.colorScheme.error })]),
    ctx.UI.Card({ key: "subagents.input-surface", fillMaxWidth: true, containerColor: "surfaceContainer", themeSurface: "card", shape: { cornerRadius: 22 }, elevation: 0 },
      ctx.UI.Column({ fillMaxWidth: true, padding: { start: 12, top: 14, end: 12, bottom: 8 }, spacing: 8 }, [
        ctx.UI.Row({ fillMaxWidth: true, verticalAlignment: "topStart" }, [
          ctx.UI.TextField({ key: "subagents.followup", weight: 1, placeholder: editable ? text("followup") : sendLabel,
            value: message, onValueChange: setMessage, minLines: expanded ? 5 : 1, maxLines: expanded ? 12 : 6,
            readOnly: busy || !editable, style: { fontSize: 14 },
            decoration: { borderless: true, filled: false, contentPadding: { start: 16, top: 10, end: 8, bottom: 8 }, hintStyle: { color: "onSurfaceVariant" } } }),
          ctx.UI.IconButton({ key: "subagents.input-expand", width: 32, height: 32,
            content: ctx.UI.Icon({ name: expanded ? "fullscreenExit" : "fullscreen", size: 18, tint: "onSurfaceVariant" }),
            tooltip: expanded ? text("collapseInput") : text("expandInput"),
            onClick: () => { setExpanded(!expanded); } }),
        ]),
        ctx.UI.Row({ key: "subagents.input-actions", fillMaxWidth: true, spacing: 4, verticalAlignment: "center" }, [
          ctx.UI.IconButton({ key: "subagents.wait", width: 32, height: 32,
            content: ctx.UI.Icon({ name: "hourglassEmpty", size: 18 }),
            tooltip: waiting ? text("waiting") : text("waitSeconds"), enabled: !waiting && active, onClick: wait }),
          ctx.UI.IconButton({ key: "subagents.close", width: 32, height: 32,
            content: ctx.UI.Icon({ name: "close", size: 18 }),
            tooltip: text("close"), enabled: editable && !busy,
            onClick: () => close(selectedId) }),
          ctx.UI.Text({ key: "subagents.send-label", text: sendLabel, style: "labelMedium", color: "onSurfaceVariant", weight: 1, maxLines: 1, overflow: "ellipsis" }),
          ctx.UI.Tooltip({ message: active ? text("interruptHint") : text("sendHint") },
            ctx.UI.FilledIconButton({ key: active ? "subagents.interrupt" : "subagents.send", width: 40, height: 40,
              content: ctx.UI.Icon({ name: "arrowUpward", size: 20 }), shape: { cornerRadius: 20 }, enabled: canSend,
              onClick: () => send(active) })),
        ]),
      ])),
  ]);
}
