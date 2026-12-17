import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { copy, modules, part } from "./runtime.mjs";

const CryptoJS = { SHA256: text => ({ toString: () => createHash("sha256").update(text).digest("hex") }) };

/** Uses the existing source loader and only substitutes native persistence/identity. */
function contextHarness() {
  const records = new Map(), handlers = new Map(); let sequence = 0, revision = "source-1";
  const key = (collection, id) => JSON.stringify([collection, id]);
  const db = {
    collection(collection) { return { async get(id) { return copy(records.get(key(collection, id)) ?? null); } }; },
    async commit(mutations) {
      for (const item of mutations) if (item.expectedVersion !== undefined && item.expectedVersion !== (records.get(key(item.collection, item.key))?.version ?? null)) throw new Error("Storage version conflict:");
      const version = String(++sequence);
      for (const item of mutations) {
        if (item.op === "delete") records.delete(key(item.collection, item.key));
        else records.set(key(item.collection, item.key), { value: copy(item.value), version });
      }
      return { version };
    },
    async query(sql, params) {
      assert.match(sql, /SELECT key,version FROM plugin_objects/);
      return [...records].filter(([identity, item]) => JSON.parse(identity)[0] === params[0] && item.value.chatId === params[1]).slice(0, 100).map(([identity, item]) => ({key: JSON.parse(identity)[1], version: item.version}));
    },
  };
  const runtime = modules({ CryptoJS,
    ToolPkg: { getLocalDataDir: () => "/local", getSpaceDataDir: () => "/space", ipc: { on: (name, handler) => handlers.set(name, handler) } },
    Tools: { Storage: { objects: { async open() { return db; } } }, Chat: {
      async listChats() { return { chats: [{id:"chat", sourceRevision:revision, workspaceId:"project", group:"group", parentChatId:null}] }; },
      async listAll() { return { chats: [] }; }, async agentStatus() { return {isProcessing:false}; },
    } },
  });
  runtime.load("../../../shared/context/runtime").registerContextService();
  const invoke = (action, params = {}) => handlers.get("acb.private.context")({ chatId:"chat", participantId:null, action, ...params });
  return { ...runtime, records, database: db, invoke, setRevision: value => { revision = value; },
    prepare: history => handlers.get("acb.private.context.prepare")({ chatId:"chat", participantId:null, history, metadata:{ acbContextMode:"dynamic", acbScope:{ownerId:"space", projectId:"project", groupId:"group", sessionId:"chat"}, acbSourceRevision:revision } }),
  };
}

test("context keeps equal source occurrences distinct and preserves their replay order", () => {
  const runtime = modules({CryptoJS}), model = runtime.load("../../../shared/context/model");
  const history = [{kind:"ASSISTANT",content:"same"}, {kind:"ASSISTANT",content:"same"}, {kind:"ASSISTANT",content:"last"}];
  const ids = model.sourceIds(history); assert.notEqual(ids[0], ids[1]);
  const view = {replacements:[{sourceIds:[ids[0]], turns:[{kind:"ASSISTANT",content:"first summary"}]}]};
  assert.deepEqual(copy(model.assemble(view, history)).map(turn => turn.content), ["first summary", "same", "last"]);
});

test("interleaved tool groups include the original interval and active dependencies remain protected", () => {
  const runtime = modules({CryptoJS}), model = runtime.load("../../../shared/context/model");
  const call = {...part("call", "tool_call", ""), toolCallId:"id", toolName:"read_file"};
  const result = {...part("result", "tool_result", "source"), toolCallId:"id", toolName:"read_file"};
  const history = [{kind:"ASSISTANT",content:"",parts:[call]}, {kind:"ASSISTANT",content:"between"}, {kind:"TOOL_RESULT",content:"",parts:[result]}];
  const ids = model.sourceIds(history), graph = model.dependencies(history, ids);
  const view = {scope:"scope", chatId:"chat", participantId:null, revision:1, estimatedTokens:100, tasks:[{id:"task", status:"completed", handedOff:true}],
    segments:ids.map((id, index) => ({id, dependencies:[...graph.get(id)], taskIds:["task"], pinned:false, hardProtected:false, tokens:40})), replacements:[]};
  assert.deepEqual(copy(model.preview(view, "dynamic").groups), [copy(ids)]);
  view.tasks[0].status = "running";
  assert.equal(model.preview(view, "dynamic").groups.length, 0);
  assert.throws(() => model.preview(view, "dynamic", [ids[0]]), /PROTECTED_SEGMENT/);
});

test("history turns attach to their own user tasks and model checkpoint writes cannot clear host pending forks", async () => {
  const h = contextHarness();
  await h.prepare([{kind:"USER",content:"first"}, {kind:"ASSISTANT",content:"first evidence"}, {kind:"USER",content:"second"}, {kind:"ASSISTANT",content:"second evidence"},
    {kind:"SYSTEM",content:"fork state",metadata:{acbSubagents:true,acbForkPending:["child"]}}]);
  const view = await h.invoke("inspect");
  assert.notEqual(view.segments[1].taskIds[0], view.segments[3].taskIds[0]);
  assert.equal(view.tasks[1].forkPending[0], "child");
  await assert.rejects(h.invoke("checkpoint_save", {task_id:view.tasks[1].id, expected_revision:view.revision, forkPending:[]}), /maintained by the host/);
  assert.equal((await h.invoke("inspect")).tasks[1].forkPending[0], "child");
});

test("native edit/delete epochs revoke archived content before a restore can return it", async () => {
  const h = contextHarness(); await h.prepare([{kind:"USER",content:"goal"}, {kind:"ASSISTANT",content:"private source"}]);
  const view = await h.invoke("inspect"); assert.ok(h.records.size > 0);
  h.setRevision("source-after-deletion");
  await assert.rejects(h.invoke("restore", {artifact_ref:view.segments[1].artifactRef, expected_revision:view.revision}), /STALE_ARTIFACT/);
  assert.equal(h.records.size, 0);
});

/** A new user-enabled round cannot inherit the previous round's accepted decision/tasks. */
test("public projection resets round state and rejects delayed events from another round", () => {
  const runtime = modules({CryptoJS}), model = runtime.load("../../../shared/collaboration/model");
  const scope = {ownerId:"space",projectId:"project",groupId:"group"};
  const previous = {...model.empty(scope), throughSeq:7, roundId:"old", decision:{text:"old decision"}, tasks:{old:{status:"completed"}}, phase:"completed"};
  const event = {schemaVersion:1, scope, seq:8, roundId:"new", actor:"chat", type:"goal.updated", payload:{goal:"new task"}, eventId:"event", createdAt:1};
  const next = model.apply(previous, event);
  assert.equal(next.roundId, "new"); assert.equal(next.phase, "planning_analysis");
  assert.equal(next.decision, null); assert.deepEqual(copy(next.tasks), {});
  assert.throws(() => model.apply(next, {...event, seq:9, roundId:"old", type:"task.progress", payload:{taskId:"old"}}), /different collaboration round/);
});

/** Tool policy must compare native caller identity even for the handoff/control exceptions. */
test("persistent-session policy rejects a changed actual participant before control or read access", async () => {
  const h = contextHarness(), scope = {ownerId:"space",projectId:"project",groupId:"group"};
  await h.database.commit([
    {op:"put",collection:"sessions",key:"chat",value:{chatId:"chat",participantId:"role-a",scope,tools:["read_file"],lastSeenSeq:0,updatedAt:1},expectedVersion:null},
    {op:"put",collection:"memberships",key:"chat",value:"round",expectedVersion:null},
    {op:"put",collection:"rounds",key:"round",value:{schemaVersion:1,id:"round",scope,coordinator:"chat",participants:["chat"],grants:{chat:{participantId:"role-a",tools:["read_file"]}},phase:"analyzing",revision:1,deadlineAt:Date.now()+60000,maxToolCalls:10,toolCalls:0,decision:null,decisionVersion:0,tasks:[]},expectedVersion:null},
  ]);
  const policy = h.load("../../../shared/collaboration/runtime").publicToolPolicy;
  assert.equal((await policy({chatId:"chat",participantId:"role-b",toolName:"collaboration:task_report"})).action, "block");
  assert.equal((await policy({chatId:"chat",participantId:"role-b",toolName:"read_file"})).action, "block");
  assert.equal((await policy({chatId:"chat",participantId:"role-a",toolName:"read_file"})).action, "allow");
  assert.equal((await h.database.collection("rounds").get("round")).value.toolCalls, 1);
});
