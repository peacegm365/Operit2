import assert from "node:assert/strict";
import test from "node:test";
import { copy, flush, harness, modules } from "./runtime.mjs";

const row = (sender, content, timestamp) => ({sender, content, timestamp, variantIndex:0});

test("team numbering includes retained children and restarts at a separate root", async () => {
  const h = harness();
  const [one, two] = await Promise.all([h.spawn({name:"legacy"}), h.spawn({name:"ignored"})]);
  assert.deepEqual([one.name, two.name], ["1号", "2号"]);
  h.chat.complete(one.id); await flush(); await h.request("close", {agentId:one.id});
  assert.equal((await h.spawn()).name, "3号");
  assert.equal((await h.spawn({}, "another-root")).name, "1号");
});

test("team members page sibling and main public dialogue and reject foreign chats before reading", async () => {
  const h = harness(), one = await h.spawn(), two = await h.spawn(), foreign = await h.spawn({}, "foreign-root");
  h.chat.nativeMessages.set(two.id, [row("user", "human message", 1), row("ai", "public reply<thinking>private</thinking>", 2)]);
  const first = await h.request("dialogue", {targetAgentId:two.id, afterIndex:0, limit:1}, one.id);
  assert.equal(first.messages[0].source, "user"); assert.equal(first.hasMore, true);
  const next = await h.request("dialogue", {targetAgentId:two.id, afterIndex:first.nextIndex, limit:1}, one.id);
  assert.equal(next.messages[0].source, "subagent"); assert.equal(next.messages[0].actorName, two.name);
  assert.equal(next.messages[0].content, "public reply"); assert.equal(next.hasMore, false);
  h.chat.nativeMessages.set("parent", [row("ai", "root reply", 3)]);
  const root = await h.request("dialogue", {targetAgentId:"main_agent", afterIndex:0, limit:20}, one.id);
  assert.equal(root.messages[0].source, "main_agent");
  const before = h.chat.dialogueReads.length;
  await assert.rejects(h.request("dialogue", {targetAgentId:foreign.id, afterIndex:0, limit:20}, one.id), /FORBIDDEN/);
  await assert.rejects(h.request("dialogue", {targetAgentId:"arbitrary", afterIndex:0, limit:20}, one.id), /FORBIDDEN/);
  assert.equal(h.chat.dialogueReads.length, before);
  assert.equal((await h.manager.toolPolicy(one.id, "subagents:read_agent_chat", {}, "participant-a")).action, "allow");
});

test("native public projection strips private payloads and uses trusted input attribution", async () => {
  const h = harness(), agent = await h.spawn();
  h.chat.complete(agent.id); await flush();
  h.chat.nativeMessages.set(agent.id, [row("user", "assigned by parent", 10), row("ai", "public", 20)]);
  let page = await h.request("dialogue", {targetAgentId:agent.id, afterIndex:0, limit:20});
  assert.equal(page.messages[0].source, "main_agent"); assert.equal(page.messages[0].actorId, "parent");
  await h.request("send_user", {agentId:agent.id, message:"human followup", interrupt:false});
  h.chat.complete(agent.id); await flush();
  page = await h.request("dialogue", {targetAgentId:agent.id, afterIndex:0, limit:20});
  assert.equal(page.messages[0].source, "user"); assert.equal(page.messages[0].actorId, null);
  const { publicText } = h.load("./dialogue");
  assert.equal(publicText("before<workspace_attachment>file secret</workspace_attachment><image_link>image</image_link><tool_result>raw</tool_result><thinking>reason</thinking>after"), "beforeafter");
  assert.equal(publicText("visible<thinking>unfinished private tail"), "visible");
});

test("configured child model switching preserves participant and clearing restores inheritance", async () => {
  const h = harness(), agent = await h.spawn();
  assert.equal((await h.request("model_catalog", {agentId:agent.id})).binding, null);
  const binding = {providerId:"configured", modelId:"model-b"};
  assert.deepEqual(copy(await h.request("model_set", {agentId:agent.id, binding})), binding);
  assert.deepEqual(copy((await h.request("model_catalog", {agentId:agent.id})).binding), binding);
  await assert.rejects(h.request("model_set", {agentId:agent.id, binding:{providerId:"invented",modelId:"missing"}}), /not configured/);
  await assert.rejects(h.request("model_set", {agentId:agent.id, binding}, "foreign-root"), /does not belong/);
  h.chat.complete(agent.id); await flush();
  await h.request("send", {agentId:agent.id, message:"continue", interrupt:false});
  assert.equal(h.chat.latest(agent.id).request.turn.participantId, agent.participantId);
  assert.equal(await h.request("model_set", {agentId:agent.id, binding:null}), null);
  assert.equal((await h.request("model_catalog", {agentId:agent.id})).binding, null);
});

test("dependency calls cannot forge a parent or claim a different execution participant", async () => {
  const runtime = modules({getChatId:() => "native-caller", getCallerParticipantId:() => "native-participant",
    ToolPkg:{ipc:{on(){}}}});
  const { agentRequest } = runtime.load("./main");
  await assert.rejects(agentRequest({callerPackage:"consumer",payload:{action:"message",parentChatId:"foreign",to:null,content:"pretend",refs:[]}}), /FORBIDDEN/);
  await assert.rejects(agentRequest({callerPackage:"consumer",payload:{action:"spawn",parentChatId:"native-caller",task:"read",participantId:"forged"}}), /FORBIDDEN/);
});
