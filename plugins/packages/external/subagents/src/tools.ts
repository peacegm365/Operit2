/* METADATA
{
  "api_version": "2.0.0",
  "name": "subagents",
  "enabled_by_default": true,
  "display_name": {
    "zh": "子代理",
    "en": "Subagents"
  },
  "description": {
    "zh": "按已考虑的分工创建只读分析子代理并立即返回 ID。省略 name 时按真实团队自动编号（1号、2号…）；保留旧 name 参数。先明确该代理负责的问题与分析成果；分析完成后由主代理 plan_execution 才开始修改资源。context 显式选择当前目标、用户约束、关键背景与证据引用；不自动复制私人消息。同一团队的主代理和子代理可用 agent_message 互通，read_dialogue 按需读取公开原生聊天。",
    "en": "Create a read-only analysis subagent and return its ID immediately. Omit name for automatic team numbering (1号, 2号); legacy name is accepted. Assign a distinct question before delegating; only plan_execution starts writes. context carries explicitly selected constraints and evidence. A real team can exchange agent_message and page public native chat through read_dialogue."
  },
  "tools": [
    {
      "name": "spawn_agent",
      "description": "按已考虑的分工创建只读分析子代理并立即返回 ID。先明确该代理负责的问题与分析成果；分析完成后由主代理 plan_execution 才开始修改资源。context 显式选择当前目标、用户约束、关键背景与证据引用；不自动复制私人消息。",
      "parameters": [
        {
          "name": "name",
          "type": "string",
          "required": false,
          "description": "兼容参数；子代理按团队次序自动命名1号、2号……"
        },
        {
          "name": "task",
          "type": "string",
          "required": true,
          "description": "自包含的任务指令和必要背景"
        },
        {
          "name": "context",
          "type": "string",
          "required": false,
          "description": "主代理选定的关键背景、用户约束和证据引用（最多12000字符）；不包含隐藏推理或全部历史"
        }
      ]
    },
    {
      "name": "read_dialogue",
      "description": "读取同一真实团队中主代理或任一子代理的公开原生聊天，按 start_index 分页；来源区分为主代理、子代理、用户和数据。只读取已投影的公开正文，工具、推理与媒体不作为代理发言；跨团队或任意聊天被拒绝。",
      "parameters": [
        {
          "name": "target_agent_id",
          "type": "string",
          "required": true,
          "description": "主代理传 main_agent，子代理传其 agent ID"
        },
        {
          "name": "start_index",
          "type": "integer",
          "required": false,
          "description": "原生消息起始索引，默认0"
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "1..50，默认20"
        }
      ]
    },
    {
      "name": "get_capacity",
      "description": "查询整个空间共享的子代理并发上限、正在运行或启动的数量及可用名额。可用名额只是查询时的快照，其他会话可能同时启动任务。",
      "parameters": []
    },
    {
      "name": "wait_agent",
      "description": "等待指定子代理的当前轮次，任一结束即返回。未指定超时时使用用户设置的默认等待时间；超时只结束本次等待，任务继续执行。",
      "parameters": [
        {
          "name": "agent_ids",
          "type": "array",
          "required": true,
          "description": "1..16 个不重复的本聊天子代理 ID"
        },
        {
          "name": "timeout_ms",
          "type": "integer",
          "required": false,
          "description": "等待毫秒数，1..30000；省略时使用设置页的默认值"
        }
      ]
    },
    {
      "name": "send_input",
      "description": "给子代理发送新指令。interrupt=true 会请求取消当前轮次，等待真实结束后发送；false 在仍运行时明确报错。已关闭的子代理不能再次发送。",
      "parameters": [
        {
          "name": "agent_id",
          "type": "string",
          "required": true,
          "description": "本聊天创建的子代理 ID"
        },
        {
          "name": "message",
          "type": "string",
          "required": true,
          "description": "新指令"
        },
        {
          "name": "interrupt",
          "type": "boolean",
          "required": false,
          "description": "是否打断当前轮次，默认 false"
        }
      ]
    },
    {
      "name": "close_agent",
      "description": "取消并关闭子代理及其后代，等待实际执行停止。保留会话与执行记录；结束的子代理也应显式关闭。",
      "parameters": [
        {
          "name": "agent_id",
          "type": "string",
          "required": true,
          "description": "本聊天创建的子代理 ID"
        }
      ]
    },
    {
      "name": "list_agents",
      "description": "列出当前聊天的子代理、轮次、运行状态及最终结果。",
      "parameters": []
    },
    {
      "name": "collaboration_status",
      "description": "读取当前协作的阶段、版本、参与者、执行依赖与带可信来源标签的事件。主代理提交计划前读取 revision；同一团队的任何成员都可发现参与者。消息不会中断正在生成的请求。",
      "parameters": []
    },
    {
      "name": "context_events",
      "description": "按 throughSeq 分页读取本团队公开消息与交接，所有团队成员可见，至 hasMore=false。完整公开原生聊天用 read_agent_chat。",
      "parameters": [
        {
          "name": "after_seq",
          "type": "integer",
          "required": false,
          "description": "上次 throughSeq，默认0"
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "1..50，默认20"
        }
      ]
    },
    {
      "name": "agent_message",
      "description": "向同协作的代理或父代理发送消息，省略 to 为团队广播。发送者由宿主确定；收件者在下一次模型请求或 context_events 时读取，不打断当前请求、不自动追加推理。",
      "parameters": [
        {
          "name": "to",
          "type": "string",
          "required": false,
          "description": "同组代理 ID 或 parentChatId；省略为广播"
        },
        {
          "name": "message",
          "type": "string",
          "required": true,
          "description": "可发布结论、依据、问题或交接说明，最多12000字符"
        },
        {
          "name": "refs",
          "type": "array",
          "required": false,
          "description": "文件/工件/验证记录引用"
        }
      ]
    },
    {
      "name": "plan_execution",
      "description": "仅主代理：收齐所有未关闭参与者的成功分析后，提交接受的决策和执行任务。宿主验证无环依赖，只启动依赖成功且写范围不冲突的任务；失败暂停，不当作成功。",
      "parameters": [
        {
          "name": "decision",
          "type": "string",
          "required": true,
          "description": "基于分析接受的方案、依据、共同约束"
        },
        {
          "name": "expected_revision",
          "type": "integer",
          "required": true,
          "description": "collaboration_status 当前 revision"
        },
        {
          "name": "assignments",
          "type": "array",
          "required": true,
          "description": "每项 {agent_id,task,depends_on:[],write_set:[],tools:[],acceptance}；同代理一项。只读填[]。宿主尚无文件租约，修改需显式填 write_set=[\"*\"] 和父代理已可用的具体 tools 名单，写任务串行。"
        }
      ]
    },
    {
      "name": "report_handoff",
      "description": "发布结构化交接，不伪造完成状态。记录修改、验证与未解决事项，原生执行结束后宿主再发终态回执；接收方需检查证据。",
      "parameters": [
        {
          "name": "summary",
          "type": "string",
          "required": true,
          "description": "完成了什么及接收方下一步"
        },
        {
          "name": "changed_files",
          "type": "array",
          "required": true,
          "description": "修改文件或工件引用，没有则[]"
        },
        {
          "name": "verification",
          "type": "string",
          "required": true,
          "description": "实际检查命令与结果；未运行须明确"
        },
        {
          "name": "unresolved",
          "type": "string",
          "required": true,
          "description": "剩余问题与阻塞，没有则明确写无"
        }
      ]
    },
    {
      "name": "finish_collaboration",
      "description": "仅主代理：所有执行任务成功后记录整合验收结论。之后仍应 close_agent 回收各子代理。主代理应先读取最终交接并验证，不能只根据代理自称完成。",
      "parameters": [
        {
          "name": "verification",
          "type": "string",
          "required": true,
          "description": "主代理实际整合与验收的结果"
        },
        {
          "name": "expected_revision",
          "type": "integer",
          "required": true,
          "description": "当前 collaboration_status revision"
        }
      ]
    },
    {
      "name": "read_agent_chat",
      "description": "分页查看同团队主代理或任意子代理的原生公开聊天，标注用户/主代理/子代理/数据。target为main_agent或子代理ID；不返回隐藏推理。",
      "parameters": [
        {
          "name": "target",
          "type": "string",
          "required": true,
          "description": "main_agent 或 collaboration_status 中的子代理ID"
        },
        {
          "name": "after_index",
          "type": "integer",
          "required": false,
          "description": "从返回nextIndex继续，默认0"
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "每页1..50，默认20"
        }
      ]
    },
    {
      "name": "agent_models",
      "description": "主代理读取指定子代理的当前模型和已配置模型目录，供set_agent_model选择。",
      "parameters": [
        {
          "name": "agent_id",
          "type": "string",
          "required": true,
          "description": "本聊天的子代理ID"
        }
      ]
    },
    {
      "name": "set_agent_model",
      "description": "主代理切换指定子代理的会话模型；从下一次模型请求生效。只使用已配置模型，不改变角色和工具权限。inherit=true清除独立选择。",
      "parameters": [
        {
          "name": "agent_id",
          "type": "string",
          "required": true,
          "description": "本聊天的子代理ID"
        },
        {
          "name": "provider_id",
          "type": "string",
          "required": false,
          "description": "agent_models中的providerId，与model_id同时提供"
        },
        {
          "name": "model_id",
          "type": "string",
          "required": false,
          "description": "agent_models中的modelId"
        },
        {
          "name": "inherit",
          "type": "boolean",
          "required": false,
          "description": "true恢复继承，不能同时提供provider_id/model_id"
        }
      ]
    }
  ]
}
*/
import { textList, type CollaborationView, type PlanInput } from "./collaboration.js";
import type { DialoguePage } from "./dialogue.js";
import { Agents } from "./client.js";
import { requireText, type AgentSummary, type Capacity, type ParentSnapshot, type WaitResult } from "./model.js";

/** Captures the real tool origin before any IPC await; caller-authored parent IDs are never accepted. */
function parentChat(): string {
  return requireText(getChatId(), "authenticated chatId");
}

/** Starts a self-contained task with the actual host-selected participant identity. */
export async function spawn_agent(params: { name?: string; task: string; context?: string }): Promise<AgentSummary> {
  const parentChatId = parentChat();
  const participant = getCallerParticipantId();
  return Agents.spawn(parentChatId, params.task, participant === undefined ? null : requireText(participant, "authenticated participantId"), params.name, params.context);
}

/** Exposes the same shared admission counters used by the manager. */
export async function get_capacity(): Promise<Capacity> { return Agents.capacity(); }

/** Observes a bounded wait without replacing, resubmitting or cancelling the selected tasks. */
export async function wait_agent(params: { agent_ids: string[]; timeout_ms?: number }): Promise<WaitResult> {
  const parentChatId = parentChat();
  const timeout_ms = params.timeout_ms === undefined ? (await Agents.settings()).defaultWaitMs : params.timeout_ms;
  return Agents.wait(parentChatId, params.agent_ids, timeout_ms);
}

/** Sends one follow-up with an explicit interruption policy. */
export async function send_input(params: { agent_id: string; message: string; interrupt?: boolean }): Promise<AgentSummary> {
  const { interrupt = false } = params;
  return Agents.send(parentChat(), params.agent_id, params.message, interrupt);
}

/** Closes only an agent owned by the actual calling conversation. */
export async function close_agent(params: { agent_id: string }): Promise<AgentSummary> {
  return Agents.close(parentChat(), params.agent_id);
}

/** Discovers children and terminal receipts without waiting for an active task. */
export async function list_agents(): Promise<ParentSnapshot> {
  return Agents.list(parentChat());
}

/** Reads the same durable collaboration for the actual caller, including sibling identities. */
export async function collaboration_status(): Promise<CollaborationView> {
  return Agents.collaboration(parentChat());
}
export async function context_events(params: { after_seq?: number; limit?: number }): Promise<CollaborationView> {
  return Agents.collaboration(parentChat(), params.after_seq ?? 0, params.limit ?? 20);
}
export async function read_dialogue(params: { target_agent_id: string; start_index?: number; limit?: number }): Promise<DialoguePage> {
  return Agents.dialogue(parentChat(), params.target_agent_id, params.start_index ?? 0, params.limit ?? 20);
}
export async function agent_message(params: { to?: string; message: string; refs?: string[] }): Promise<{ seq: number }> {
  return Agents.message(parentChat(), params.to ?? null, params.message, textList(params.refs ?? [], "refs", 32));
}
export async function plan_execution(params: { decision: string; assignments: PlanInput[]; expected_revision: number }): Promise<CollaborationView> {
  return Agents.plan(parentChat(), params.decision, params.assignments, params.expected_revision);
}
export async function report_handoff(params: { summary: string; changed_files: string[]; verification: string; unresolved: string }): Promise<{ seq: number }> {
  const refs = textList(params.changed_files, "changed_files", 32);
  const content = JSON.stringify({ summary: requireText(params.summary, "summary"), changed_files: refs,
    verification: requireText(params.verification, "verification"), unresolved: requireText(params.unresolved, "unresolved") });
  return Agents.handoff(parentChat(), content, refs);
}
export async function finish_collaboration(params: { verification: string; expected_revision: number }): Promise<CollaborationView> {
  return Agents.verify(parentChat(), params.verification, params.expected_revision);
}


/** Reads only a target resolved from the actual caller's persisted team. */
export async function read_agent_chat(params: { target: string; after_index?: number; limit?: number }) {
  return Agents.dialogue(parentChat(), requireText(params.target, "target"), params.after_index ?? 0, params.limit ?? 20);
}
export async function agent_models(params: { agent_id: string }) {
  return Agents.modelCatalog(parentChat(), requireText(params.agent_id, "agent_id"));
}
export async function set_agent_model(params: { agent_id: string; provider_id?: string; model_id?: string; inherit?: boolean }) {
  const caller = parentChat();
  if (params.inherit !== undefined && typeof params.inherit !== "boolean") throw new Error("inherit must be boolean");
  if (params.inherit === true && (params.provider_id !== undefined || params.model_id !== undefined)) throw new Error("Choose inherit or a provider/model pair");
  const binding = params.inherit === true ? null : {
    providerId: requireText(params.provider_id, "provider_id"), modelId: requireText(params.model_id, "model_id"),
  };
  return Agents.modelSet(caller, requireText(params.agent_id, "agent_id"), binding);
}
