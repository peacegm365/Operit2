/* METADATA
{
  "api_version": "2.0.0",
  "name": "character_memory",
  "display_name": {
    "zh": "角色记忆",
    "en": "Character Memory"
  },
  "description": {
    "zh": "按角色权限读取 ACB 持久记忆、文档和关系。记忆由独立 MEMORY 模型在对话过程中更新。",
    "en": "Read ACB memory, documents and relationships within role permissions. The independent MEMORY model maintains memory during the conversation."
  },
  "tools": [
    {
      "name": "get_memory_owner_key",
      "description": "Resolve the actual memory owner bound to the execution participant.",
      "parameters": [
        {
          "name": "caller_card_id",
          "type": "string",
          "required": false,
          "description": "Explicit calling participant identity; must match an authenticated execution participant when one exists."
        }
      ]
    },
    {
      "name": "search_memory_index",
      "description": "List or search memory titles and versions without returning bodies. Use next as after to continue the directory.",
      "parameters": [
        {
          "name": "query",
          "type": "string",
          "required": false,
          "description": "Literal title or content keyword; omit to list titles."
        },
        {
          "name": "after",
          "type": "string",
          "required": false,
          "description": "The next cursor from this owner's previous index page."
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "Page size, default and maximum 100."
        },
        {
          "name": "target_owner_key",
          "type": "string",
          "required": false,
          "description": "Primary owner or a readable shared mount; omission uses the execution participant."
        },
        {
          "name": "caller_card_id",
          "type": "string",
          "required": false,
          "description": "Optional identity; must match the authenticated participant."
        }
      ]
    },
    {
      "name": "query_memory",
      "description": "Search complete memories and document chunks with reusable owner-scoped pagination.",
      "parameters": [
        {
          "name": "query",
          "type": "string",
          "required": true,
          "description": "Search expression or * to list all."
        },
        {
          "name": "target_owner_key",
          "type": "string",
          "required": false,
          "description": "Existing memory owner key: character:<id> or shared:<id>; omission uses the actual execution participant binding."
        },
        {
          "name": "caller_card_id",
          "type": "string",
          "required": false,
          "description": "Explicit calling participant identity; must match an authenticated execution participant when one exists."
        },
        {
          "name": "folder_path",
          "type": "string",
          "required": false,
          "description": "Folder search scope."
        },
        {
          "name": "start_time",
          "type": "string",
          "required": false,
          "description": "Local YYYY-MM-DD or YYYY-MM-DD HH:mm inclusive boundary."
        },
        {
          "name": "end_time",
          "type": "string",
          "required": false,
          "description": "Local YYYY-MM-DD or YYYY-MM-DD HH:mm inclusive boundary."
        },
        {
          "name": "snapshot_id",
          "type": "string",
          "required": false,
          "description": "Owner-scoped pagination ID returned by a previous query."
        },
        {
          "name": "threshold",
          "type": "number",
          "required": false,
          "description": "Nonnegative relevance threshold, default 0."
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "Maximum records; default 20 for search and all for *."
        }
      ]
    },
    {
      "name": "get_memory_by_title",
      "description": "Read an exact memory title or real document chunks by query or one-based index/range.",
      "parameters": [
        {
          "name": "target_owner_key",
          "type": "string",
          "required": false,
          "description": "Existing memory owner key: character:<id> or shared:<id>; omission uses the actual execution participant binding."
        },
        {
          "name": "caller_card_id",
          "type": "string",
          "required": false,
          "description": "Explicit calling participant identity; must match an authenticated execution participant when one exists."
        },
        {
          "name": "title",
          "type": "string",
          "required": true,
          "description": "Exact memory title."
        },
        {
          "name": "query",
          "type": "string",
          "required": false,
          "description": "Document search expression."
        },
        {
          "name": "chunk_index",
          "type": "integer",
          "required": false,
          "description": "One-based document chunk index."
        },
        {
          "name": "chunk_range",
          "type": "string",
          "required": false,
          "description": "One-based inclusive start-end chunk range."
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "Document search result limit, default 20."
        }
      ]
    },
    {
      "name": "query_memory_links",
      "description": "Query complete directed relationships, including lossless IDs and descriptions.",
      "parameters": [
        {
          "name": "target_owner_key",
          "type": "string",
          "required": false,
          "description": "Existing memory owner key: character:<id> or shared:<id>; omission uses the actual execution participant binding."
        },
        {
          "name": "caller_card_id",
          "type": "string",
          "required": false,
          "description": "Explicit calling participant identity; must match an authenticated execution participant when one exists."
        },
        {
          "name": "link_id",
          "type": "string",
          "required": false,
          "description": "Opaque stable relationship identity."
        },
        {
          "name": "source_title",
          "type": "string",
          "required": false,
          "description": "Exact source title."
        },
        {
          "name": "target_title",
          "type": "string",
          "required": false,
          "description": "Exact target title."
        },
        {
          "name": "link_type",
          "type": "string",
          "required": false,
          "description": "Exact directed relationship type."
        },
        {
          "name": "limit",
          "type": "integer",
          "required": false,
          "description": "Maximum results, default 20, capped at 200."
        }
      ]
    },
    {
      "name": "list_character_cards",
      "description": "List actual character cards from this plugin configuration files.",
      "parameters": []
    }
  ]
}
*/
import { callDomain, callerContext, parameters } from "./contract";
import type { MemoryToolName, MemoryToolResult, MemoryToolResults } from "./contract";
import { MemoryTools } from "./memory";

const executor = new MemoryTools((operation, input) => {
  const context = callerContext();
  return ToolPkg.ipc.call("character.acb.memory.read", { operation, input, chatId: context.chatId, participantId: context.participantId }, { targetRuntime: "main" });
});
/** Executes a declared tool through typed IPC, preserving the host-injected execution identity. */
function execute<N extends MemoryToolName>(name: N, value: unknown): Promise<MemoryToolResult<N>> {
  const input = parameters(value);
  return executor.execute(name, input, callerContext());
}

/** Resolve the actual memory owner bound to the execution participant. */
export async function get_memory_owner_key(input: unknown): Promise<MemoryToolResults["get_memory_owner_key"]> { return execute("get_memory_owner_key", input); }

/** Lists directory entries through the same authenticated owner permissions as body reads. */
export async function search_memory_index(input: unknown): Promise<MemoryToolResults["search_memory_index"]> { return execute("search_memory_index", input); }

/** Search complete memories and document chunks with reusable owner-scoped pagination. */
export async function query_memory(input: unknown): Promise<MemoryToolResults["query_memory"]> { return execute("query_memory", input); }

/** Read an exact memory title or real document chunks by query or one-based index/range. */
export async function get_memory_by_title(input: unknown): Promise<MemoryToolResults["get_memory_by_title"]> { return execute("get_memory_by_title", input); }

/** Query complete directed relationships, including lossless IDs and descriptions. */
export async function query_memory_links(input: unknown): Promise<MemoryToolResults["query_memory_links"]> { return execute("query_memory_links", input); }

/** Lists the actual plugin records through the single authenticated main-runtime domain dispatcher. */
export async function list_character_cards(input: unknown): Promise<{ totalCount: number; cards: { id: string; name: string; description: string; createdAt: number; updatedAt: number }[] }> {
  const key = Object.keys(parameters(input))[0];
  if (key !== undefined) throw new Error("Unknown list_character_cards parameter: " + key);
  callerContext();
  const records = await callDomain("character.list", {});
  return { totalCount: records.length, cards: records.map(
    /** Preserves the historical tool projection from actual complete stored card records. */
    card => ({ id: card.id, name: card.name, description: card.description, createdAt: card.createdAt, updatedAt: card.updatedAt }),
  ) };
}
