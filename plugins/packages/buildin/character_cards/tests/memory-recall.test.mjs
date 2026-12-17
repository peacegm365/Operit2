import assert from 'node:assert/strict';
import test from 'node:test';
import { createDiskHarness } from './disk-files.mjs';
import { createNativeChatFixture, scopeNativeMemoryOwner } from './native-chat-fixture.mjs';
import { loadModule, plain } from './runtime.mjs';

/** Uses the public provider, native Chat capability, persisted role binding, and real SQLite. */
async function environment(t) {
  const disk = await createDiskHarness(t, { legacyIdentity: 'default' });
  const native = createNativeChatFixture({ chats: [{ id: 'chat-recall', sourceRevision: 'recall-source-1' }],
    chatId: 'chat-recall', participantId: 'default' });
  const globals = native.globals(disk), registrations = new Map();
  const provider = loadModule('src/public-api.ts', { ...globals, ToolPkg: { ...globals.ToolPkg,
    registerApi(definition) { registrations.set(definition.name, definition.function); },
  } });
  provider.registerDomainApis();
  const client = loadModule('src/api.ts', { ToolPkg: { async callDependency(packageId, method, payload) {
    assert.equal(packageId, 'com.operit.character_cards');
    return registrations.get(method)({ payload: plain(payload), callerPackage: 'com.operit.test_consumer' });
  } } }).characterCards;
  const hooks = [];
  const recall = loadModule('src/memory-recall.ts', { ...globals, ToolPkg: { ...globals.ToolPkg,
    registerPromptFinalizeHook(hook) { hooks.push({ family: 'send', ...hook }); },
    registerPromptEstimateFinalizeHook(hook) { hooks.push({ family: 'estimate', ...hook }); },
  } });
  const access = loadModule('src/memory-access.ts', globals);
  recall.registerMemoryRecallHook();
  await client.chat.configuration.binding.write({ chatId: 'chat-recall', selection: 'card:default' });
  return { disk, native, client, hooks, recall, access };
}
function event(stage = 'before_send_to_model', history = [{ kind: 'SYSTEM', content: 'Host prompt' }, { kind: 'USER', content: 'Hello' }]) {
  return { eventPayload: { stage, promptFunctionType: 'CHAT', preparedHistory: history,
    metadata: { executionContext: { chatId: 'chat-recall', participantId: 'default' } } } };
}
function directories(result) { return JSON.parse(result.preparedHistory.find(turn => turn.metadata?.acbMemoryIndex).content.split('\n').at(-1)); }
const caller = { chatId: 'chat-recall', participantId: 'default' };

/** Runs a real authenticated model memory request, including live owner grants and native scoping. */
function memoryRequest(env, operation, input, context = caller) {
  return env.access.memoryToolRequest({ ...context, operation, input });
}

test('directory hooks explicitly subscribe to tools and estimates; non-character stages do no IO', async t => {
  const env = await environment(t), hook = env.hooks.find(hook => hook.family === 'send');
  assert.equal(hook.includeToolRounds, true);
  assert.ok(env.hooks.some(hook => hook.family === 'estimate'));
  const calls = env.disk.calls.length;
  for (const patch of [{ stage: 'before_process' }, { promptFunctionType: 'MEMORY' }, { metadata: { executionContext: { chatId: 'chat', participantId: 'model:chat' } } }]) {
    assert.equal(await hook.function({ eventPayload: { ...event().eventPayload, ...patch } }), null);
  }
  assert.equal(env.disk.calls.length, calls);
});

test('every request receives one fresh title directory without bodies or legacy recall gating', async t => {
  const env = await environment(t), ownerKey = 'character:default';
  env.disk.replaceState({ ...plain(env.disk.readState()), memoryRecall: { enabled: false, limit: 1, allowRepeated: false } });
  await env.client.memory.create({ ownerKey, values: { title: 'Stable fact', content: 'PRIVATE durable body' } });
  await scopeNativeMemoryOwner(env.disk, env.native, 'chat-recall', ownerKey);
  const first = await env.recall.onMemoryIndex(event());
  assert.equal(directories(first)[0].items[0].title, 'Stable fact');
  assert.doesNotMatch(first.preparedHistory.find(turn => turn.metadata?.acbMemoryIndex).content, /PRIVATE/);
  const [stored] = (await env.client.memory.list({ ownerKey })).items;
  await env.client.memory.update({ ownerKey, originalTitle: stored.title, expectedId: stored.id, changes: { title: 'Updated fact' } });
  const refreshed = await env.recall.onMemoryIndex(event('before_model_request', first.preparedHistory));
  assert.equal(refreshed.preparedHistory.filter(turn => turn.metadata?.acbMemoryIndex).length, 1);
  assert.equal(directories(refreshed)[0].items[0].title, 'Updated fact');
  const estimate = await env.hooks.find(hook => hook.family === 'estimate').function(event());
  assert.deepEqual(directories(estimate), directories(refreshed));
  assert.equal(event().eventPayload.preparedHistory.length, 2);
});

test('index pagination and body reads enforce primary and readable shared-mount permissions', async t => {
  const env = await environment(t), ownerKey = 'character:default';
  for (const title of ['First fact', 'Second fact']) await env.client.memory.create({ ownerKey, values: { title, content: 'PRIVATE ' + title } });
  const readable = await env.client.memory.shared.create({ name: 'Readable shared' });
  const hidden = await env.client.memory.shared.create({ name: 'Write-only shared' });
  await env.client.memory.mount({ characterId: 'default', sharedId: readable.id, readable: true, writable: false });
  await env.client.memory.mount({ characterId: 'default', sharedId: hidden.id, readable: false, writable: true });
  await env.client.memory.create({ ownerKey: 'shared:' + readable.id, values: { title: 'Shared fact', content: 'PRIVATE shared body' } });
  await env.client.memory.create({ ownerKey: 'shared:' + hidden.id, values: { title: 'Hidden fact', content: 'PRIVATE hidden body' } });
  for (const key of [ownerKey, 'shared:' + readable.id, 'shared:' + hidden.id]) await scopeNativeMemoryOwner(env.disk, env.native, 'chat-recall', key);
  const owners = plain(await env.access.roleMemoryOwners('chat-recall', 'default'));
  assert.deepEqual(owners.sort(), [ownerKey, 'shared:' + readable.id].sort());
  const first = await memoryRequest(env, 'memory.index', { ownerKey, limit: 1 });
  const next = await memoryRequest(env, 'memory.index', { ownerKey, limit: 1, after: first.next });
  assert.equal(first.items.length, 1); assert.equal(next.items.length, 1);
  assert.notEqual(first.items[0].id, next.items[0].id); assert.equal(next.next, null);
  assert.doesNotMatch(JSON.stringify(first), /PRIVATE|content/);
  const body = await memoryRequest(env, 'memory.get', { ownerKey, title: first.items[0].title });
  assert.match(body.item.content, /PRIVATE/);
  await assert.rejects(memoryRequest(env, 'memory.index', { ownerKey: 'shared:' + hidden.id }), /outside this participant's grants/);
  await assert.rejects(memoryRequest(env, 'memory.get', { ownerKey: 'shared:' + hidden.id, title: 'Hidden fact' }), /outside this participant's grants/);
});

test('automatic revisions use the common archive and stale writes cannot overwrite source records', async t => {
  const env = await environment(t), ownerKey = 'character:default';
  const created = await env.client.memory.create({ ownerKey, values: { title: 'Versioned fact', content: 'Original text' } });
  await scopeNativeMemoryOwner(env.disk, env.native, 'chat-recall', ownerKey);
  const { CharacterMemoryDatabase } = loadModule('src/storage/memory.ts', env.disk.globals), db = await CharacterMemoryDatabase.open();
  const key = ownerKey + '/' + created.item.id, original = await db.get('memories', key);
  await env.client.memory.update({ ownerKey, originalTitle: 'Versioned fact', expectedId: created.item.id, changes: { content: 'Current text' } });
  await assert.rejects(db.commit([{ op: 'put', collection: 'memories', key, value: original.value, expectedVersion: original.version }]), /version conflict/);
  assert.equal((await db.get('memories', key)).value.record.content, 'Current text');
  assert.equal((await db.all('acb_history_memories', ownerKey))[0].value.record.content, 'Original text');
  await env.client.memory.delete({ ownerKey, id: created.item.id });
  const deleted = await db.get('acb_deleted_memories', key);
  const { restoreMemory } = loadModule('src/memory-history.ts', env.disk.globals);
  await restoreMemory(ownerKey, created.item.id, deleted.version);
  assert.equal((await db.get('memories', key)).value.record.content, 'Current text');
  await db.close();
});
