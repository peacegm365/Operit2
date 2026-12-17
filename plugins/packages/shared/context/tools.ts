/* METADATA
{
  "api_version": "2.0.1",
  "name": "context_management",
  "enabled_by_default": true,
  "description": "ACB 私有上下文管理",
  "tools": [
    {
      "name": "context_inspect",
      "description": "读取当前参与者的私有视图、任务、保护范围和估算预算",
      "parameters": []
    },
    {
      "name": "context_preview_compaction",
      "description": "只预览可回收的已验收任务片段，返回 plan_id 和版本",
      "parameters": [
        {
          "name": "mode",
          "type": "string",
          "description": "dynamic、normal 或 extreme；不会自动升级模式",
          "required": true
        },
        {
          "name": "segment_ids",
          "type": "array",
          "description": "可选片段 ID；工具依赖整组选择",
          "required": false
        }
      ]
    },
    {
      "name": "context_compact",
      "description": "提交已预览且版本未变的压缩计划，失败保留旧视图",
      "parameters": [
        {
          "name": "plan_id",
          "type": "string",
          "description": "预览返回的计划 ID",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        }
      ]
    },
    {
      "name": "context_pin",
      "description": "固定片段并记录原因",
      "parameters": [
        {
          "name": "segment_id",
          "type": "string",
          "description": "片段 ID",
          "required": true
        },
        {
          "name": "reason",
          "type": "string",
          "description": "固定原因",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        }
      ]
    },
    {
      "name": "context_unpin",
      "description": "解除人工固定；不能解除宿主硬保护",
      "parameters": [
        {
          "name": "segment_id",
          "type": "string",
          "description": "片段 ID",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        }
      ]
    },
    {
      "name": "context_restore",
      "description": "恢复仍有效且在预算内的原文；不恢复已删除资料",
      "parameters": [
        {
          "name": "artifact_ref",
          "type": "string",
          "description": "当前视图中的原文引用",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        }
      ]
    },
    {
      "name": "context_set_policy",
      "description": "设置压缩模式和自动维护开关",
      "parameters": [
        {
          "name": "mode",
          "type": "string",
          "description": "dynamic、normal 或 extreme；不会自动升级模式",
          "required": true
        },
        {
          "name": "auto",
          "type": "boolean",
          "description": "是否自动维护已验收任务工作集",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        }
      ]
    },
    {
      "name": "task_checkpoint_read",
      "description": "读取持久任务检查点",
      "parameters": [
        {
          "name": "task_id",
          "type": "string",
          "description": "任务 ID",
          "required": true
        }
      ]
    },
    {
      "name": "task_checkpoint_save",
      "description": "记录任务进展；工具、Fork 和工作集依赖由宿主维护",
      "parameters": [
        {
          "name": "task_id",
          "type": "string",
          "description": "任务 ID",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "constraints",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "acceptance",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "done",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "pending",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "decisions",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "failedAttempts",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "memoryRefs",
          "type": "array",
          "description": "文本数组",
          "required": false
        },
        {
          "name": "nextAction",
          "type": "string",
          "description": "下一步操作",
          "required": false
        }
      ]
    }
  ]
}
*/
/** Binds every context command to the native tool origin before crossing IPC. */
function call(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const chatId = getChatId();
  if (!chatId) throw new Error("FORBIDDEN: authenticated chatId is required");
  return ToolPkg.ipc.call("acb.private.context", { ...params, action, chatId, participantId: getCallerParticipantId() ?? null }, { targetRuntime: "main" });
}
export function context_inspect(): Promise<unknown> { return call("inspect"); }
export function context_preview_compaction(params: { mode: string; segment_ids?: string[] }): Promise<unknown> { return call("preview", params); }
export function context_compact(params: { plan_id: string; expected_revision: number }): Promise<unknown> { return call("compact", params); }
export function context_pin(params: { segment_id: string; reason: string; expected_revision: number }): Promise<unknown> { return call("pin", params); }
export function context_unpin(params: { segment_id: string; expected_revision: number }): Promise<unknown> { return call("unpin", params); }
export function context_restore(params: { artifact_ref: string; expected_revision: number }): Promise<unknown> { return call("restore", params); }
export function context_set_policy(params: { mode: string; auto: boolean; expected_revision: number }): Promise<unknown> { return call("policy", params); }
export function task_checkpoint_read(params: { task_id: string }): Promise<unknown> { return call("checkpoint_read", params); }
export function task_checkpoint_save(params: Record<string, unknown>): Promise<unknown> { return call("checkpoint_save", params); }
