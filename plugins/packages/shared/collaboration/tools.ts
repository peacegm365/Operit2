/* METADATA
{
  "api_version": "2.0.1",
  "name": "collaboration",
  "enabled_by_default": true,
  "description": "用户显式启用的持久会话协作",
  "tools": [
    {
      "name": "context_snapshot",
      "description": "读取用户已开启协作的作用域快照",
      "parameters": []
    },
    {
      "name": "context_events",
      "description": "按严格序号读取共享事件",
      "parameters": [
        {
          "name": "after_seq",
          "type": "number",
          "description": "上次游标，默认 0",
          "required": false
        },
        {
          "name": "limit",
          "type": "number",
          "description": "每页 1–100，默认 20",
          "required": false
        }
      ]
    },
    {
      "name": "context_publish",
      "description": "仅显式发布可共享结论和证据引用，不能自动广播私人资料",
      "parameters": [
        {
          "name": "type",
          "type": "string",
          "description": "analysis.published 或 task.progress",
          "required": true
        },
        {
          "name": "payload",
          "type": "object",
          "description": "有界公开数据；进度包含 taskId",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    },
    {
      "name": "task_list",
      "description": "读取当前轮次的任务",
      "parameters": []
    },
    {
      "name": "round_status",
      "description": "读取当前轮次、版本及剩余预算",
      "parameters": []
    },
    {
      "name": "plan_analysis",
      "description": "协调会话分配不同的只读分析职责",
      "parameters": [
        {
          "name": "tasks",
          "type": "array",
          "description": "任务对象：task_id、assignee、goal、depends_on、write_set（空）、tools、acceptance",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    },
    {
      "name": "accept_decision",
      "description": "收齐真实分析回执后提交接受决策及验收条件",
      "parameters": [
        {
          "name": "decision",
          "type": "string",
          "description": "接受的决策",
          "required": true
        },
        {
          "name": "acceptance",
          "type": "string",
          "description": "统一验收条件",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    },
    {
      "name": "plan_execution",
      "description": "协调会话提交基于已接受决策的执行 DAG",
      "parameters": [
        {
          "name": "tasks",
          "type": "array",
          "description": "任务对象：task_id、assignee、goal、depends_on、write_set、tools、acceptance。无资源隔离时写入须显式 [\"*\"] 并串行",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    },
    {
      "name": "task_claim",
      "description": "读取自己的分配；实际启动由宿主在会话空闲后进行",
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
      "name": "task_report",
      "description": "显式发布有界结果；仅在原生完成回执后释放屏障",
      "parameters": [
        {
          "name": "task_id",
          "type": "string",
          "description": "当前执行任务 ID",
          "required": true
        },
        {
          "name": "success",
          "type": "boolean",
          "description": "是否成功",
          "required": true
        },
        {
          "name": "result",
          "type": "object",
          "description": "公开交接：结论、修改、实际验证、未完成项和证据引用",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    },
    {
      "name": "pause_round",
      "description": "协调会话请求停止派发并取消原生执行",
      "parameters": [
        {
          "name": "reason",
          "type": "string",
          "description": "暂停原因",
          "required": true
        },
        {
          "name": "expected_revision",
          "type": "number",
          "description": "最近一次 inspect/status 返回的逻辑版本",
          "required": true
        },
        {
          "name": "idempotency_key",
          "type": "string",
          "description": "同一操作重试必须使用同一键和参数",
          "required": true
        }
      ]
    }
  ]
}
*/
/** Public tools cannot select actor, project, group or a user-only collaboration action. */
function request(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const chatId = getChatId();
  if (!chatId) throw new Error("FORBIDDEN: authenticated session required");
  return ToolPkg.ipc.call("acb.public", { ...params, action, chatId }, { targetRuntime: "main" });
}
export function context_snapshot(): Promise<unknown> { return request("snapshot"); }
export function context_events(params: { after_seq?: number; limit?: number }): Promise<unknown> { return request("events", params); }
export function context_publish(params: { type: string; payload: Record<string, unknown>; idempotency_key: string }): Promise<unknown> { return request("publish", params); }
export function task_list(): Promise<unknown> { return request("task_list"); }
export function round_status(): Promise<unknown> { return request("round_status"); }
export function plan_analysis(params: Record<string, unknown>): Promise<unknown> { return request("analysis_plan", params); }
export function accept_decision(params: Record<string, unknown>): Promise<unknown> { return request("decision", params); }
export function plan_execution(params: Record<string, unknown>): Promise<unknown> { return request("execution_plan", params); }
export function task_claim(params: Record<string, unknown>): Promise<unknown> { return request("claim", params); }
export function task_report(params: Record<string, unknown>): Promise<unknown> { return request("report", params); }
export function pause_round(params: Record<string, unknown>): Promise<unknown> { return request("pause", params); }
