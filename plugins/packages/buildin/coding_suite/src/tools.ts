/* METADATA
{
  "api_version": "2.0.1",
  "name": "coding_memory",
  "enabled_by_default": true,
  "description": "当前项目的 ACB 持久记忆目录。主模型按需搜索和读取正文；独立 MEMORY 模型在对话过程中维护记忆。",
  "tools": [
    {
      "name": "search_memory",
      "description": "搜索项目记忆索引，不返回全文。query 为空时分页列出；deleted=true 列出回收站。",
      "parameters": [
        {
          "name": "query",
          "type": "string",
          "required": false,
          "description": "标题或正文中的字面关键词"
        },
        {
          "name": "after",
          "type": "string",
          "required": false,
          "description": "上页返回的 next 游标"
        },
        {
          "name": "deleted",
          "type": "boolean",
          "required": false,
          "description": "是否查询已删除记录，默认 false"
        }
      ]
    },
    {
      "name": "read_memory",
      "description": "按索引 ID 读取完整记忆及当前版本；deleted=true 读取回收站记录。",
      "parameters": [
        {
          "name": "id",
          "type": "string",
          "required": true,
          "description": "当前项目内的记忆 ID"
        },
        {
          "name": "deleted",
          "type": "boolean",
          "required": false,
          "description": "读取已删除记录，默认 false"
        }
      ]
    },
    {
      "name": "memory_history",
      "description": "分页读取记忆的历史版本。",
      "parameters": [
        {
          "name": "id",
          "type": "string",
          "required": true,
          "description": "记忆 ID"
        },
        {
          "name": "after",
          "type": "string",
          "required": false,
          "description": "上页返回的 next 游标"
        }
      ]
    }
  ]
}
*/
import { memoryKey } from "../../../shared/memory";
import { toolMemory, toolOwner, type Envelope } from "./store";

type Input = { id: string; deleted?: boolean };
function text(value: unknown, name: string): string {
    if (typeof value !== "string" || !value.trim()) throw new Error(name + " must be a nonblank string");
    return value;
}
function deleted(value: unknown): boolean {
    if (value !== undefined && typeof value !== "boolean") throw new Error("deleted must be a boolean");
    if (value === true) throw new Error("FORBIDDEN: deleted records are available only in user memory management");
    return false;
}

export async function search_memory(params: { query?: string; after?: string; deleted?: boolean }) {
    const owner = await toolOwner(), db = await toolMemory();
    const query = params.query ?? "", after = params.after ?? "";
    if (typeof query !== "string" || typeof after !== "string") throw new Error("query and after must be strings");
    if (!deleted(params.deleted)) return db.index(owner, query, after);
    const rows = await db.select<Envelope>("acb_deleted_memories", owner, "(?='' OR instr(lower(json_extract(value,'$.record.title')||char(10)||json_extract(value,'$.record.content')),lower(?))>0)", [query, query], 21, after);
    return { ownerKey: owner, items: rows.slice(0, 20).map(row => ({ id: row.value.record.id, title: row.value.record.title, version: row.version })), next: rows.length > 20 ? rows[19].key : null };
}

export async function read_memory(params: Input) {
    const owner = await toolOwner(), db = await toolMemory();
    const entry = await db.get<Envelope>(deleted(params.deleted) ? "acb_deleted_memories" : "memories", memoryKey(owner, text(params.id, "id")));
    if (!entry) throw new Error("Memory does not exist in the current project");
    return { ...entry.value.record, version: entry.version };
}

export async function memory_history(params: { id: string; after?: string }) {
    const owner = await toolOwner(), db = await toolMemory(), prefix = memoryKey(owner, text(params.id, "id")) + "/";
    const after = params.after ?? "";
    if (typeof after !== "string") throw new Error("after must be a string");
    const rows = await db.select<Envelope>("acb_history_memories", owner, "substr(key,1,?)=?", [prefix.length, prefix], 21, after);
    return { items: rows.slice(0, 20), next: rows.length > 20 ? rows[19].key : null };
}
