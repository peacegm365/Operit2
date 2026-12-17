import { runMemoryJobs } from "../service-runtime";

/** Final persistence feeds the same live updater used during model/tool execution. */
export async function onMemoryMessagePersisted(event: ToolPkg.ChatMessageHookEvent): Promise<void> {
  if (event.eventName === "message_persisted") await ToolPkg.ipc.call("character.acb.reply", event.eventPayload, { targetRuntime: "main" });
}

/** Advances the actual durable plans and pending queue on the existing generic host interval. */
export async function onMemoryInterval(_event: ToolPkg.HostEventIntervalHookEvent<ToolPkg.JsonObject>): Promise<void> {
  await runMemoryJobs();
}

/** Registers real message and interval callbacks without opening storage during package registration. */
export function registerMemoryJobHooks(): void {
  ToolPkg.registerChatMessageHook({ id: "memory-candidate-enqueue", function: onMemoryMessagePersisted });
  ToolPkg.registerHostEventHook<ToolPkg.JsonObject>({ id: "memory-jobs-interval", source: "interval", trigger: { kind: "interval", intervalMs: 60000 }, function: onMemoryInterval });
}
