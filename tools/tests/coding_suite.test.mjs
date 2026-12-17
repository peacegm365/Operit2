import assert from 'node:assert/strict';
import test from 'node:test';
import { createDiskHarness } from '../../plugins/packages/buildin/character_cards/tests/disk-files.mjs';
import { loadModule, plain } from '../../plugins/packages/buildin/character_cards/tests/runtime.mjs';

/** Runs the production hooks and common engine against real SQLite; only Host inputs are controlled. */
async function fixture(t) {
  const disk = await createDiskHarness(t), files = new Map(), calls = [], hooks = [], channels = new Map();
  const state = { settings: null, body: 'Changed cancel.py; six checks passed. Follow up on cancellation.', failure: false, onCall: null, toasts: [] };
  const globals = {
    ...disk.globals, getChatId: () => 'chat-a',
    PluginConfig: {
      async use(_name, defaults) { state.settings ??= structuredClone(defaults); return state.settings; },
      async flush() {},
    },
    Tools: {
      Storage: disk.storage,
      Files: {
        async exists(path) { return { exists: files.has(path), isDirectory: false }; },
        async read(path) { return { content: files.get(path) }; },
        async readBinary(path) { const bytes = Buffer.from(files.get(path), 'utf8'); return { contentBase64: bytes.toString('base64'), size: bytes.length }; },
      },
      Chat: { async call(options) {
        calls.push(plain(options));
        if (state.failure) throw new Error('MEMORY model unavailable');
        if (state.onCall) { const callback = state.onCall; state.onCall = null; await callback(); }
        const input = JSON.parse(options.turns.at(-1).content);
        return { text: JSON.stringify(input.existing === undefined
          ? { read: input.directory.items.slice(0, 8).map(item => item.id) }
          : { upserts: [{ id: input.existing[0]?.id ?? null, title: 'Cancellation fix', content: state.body }] }) };
      } },
      System: { async toast(message) { state.toasts.push(message); } },
    },
    ToolPkg: {
      ...disk.globals.ToolPkg,
      ipc: {
        on(channel, handler) { channels.set(channel, handler); },
        async call(channel, request, options) { assert.equal(options.targetRuntime, 'main'); assert.ok(channels.has(channel), channel); return channels.get(channel)(request); },
      },
      ...Object.fromEntries([['SystemPromptCompose', 'compose'], ['PromptFinalize', 'send'], ['PromptEstimateFinalize', 'estimate'], ['ChatMessage', 'message'], ['HostEvent', 'clock'], ['ToolLifecycle', 'tool'], ['MessageTransform', 'transform'], ['ChatLifecycle', 'history']]
        .map(([name, kind]) => [`register${name}Hook`, hook => hooks.push({ kind, ...hook })])),
      registerUiRoute() {}, registerNavigationEntry() {}, registerChatComposerSlot() {},
    },
  };
  const main = loadModule('../coding_suite/src/main.ts', globals);
  main.registerToolPkg();
  const store = loadModule('../coding_suite/src/store.ts', globals), tools = loadModule('../coding_suite/src/tools.ts', globals);
  async function send(input = event()) {
    const composed = await main.onCodingPrompt(input);
    let history = input.eventPayload.preparedHistory;
    for (const hook of hooks.filter(hook => hook.kind === 'send')) {
      const result = await hook.function({ eventPayload: { ...input.eventPayload, stage: 'before_send_to_model', preparedHistory: history } });
      history = result?.preparedHistory ?? history;
    }
    return { composed, history };
  }
  return { disk, files, calls, hooks, state, main, store, tools, send };
}

function event(workspace = '/operitapp/workspaces/project') {
  return { eventPayload: { stage: 'compose_system_prompt_sections', promptFunctionType: 'CHAT', chatId: 'chat-a',
    metadata: { workspacePath: workspace, outputPath: '/operitapp/outputs/family' }, systemPrompt: 'Host prompt',
    preparedHistory: [{ kind: 'SYSTEM', content: 'Host prompt' }, { kind: 'USER', content: 'Fix cancellation' }] } };
}
function directory(history) { return JSON.parse(history.find(turn => turn.metadata?.acbMemoryIndex).content.split('\n').at(-1))[0]; }

test('fresh project instructions and a mandatory body-free directory use the captured Host binding', async t => {
  const f = await fixture(t);
  f.files.set('/operitapp/workspaces/project/AGENTS.md', 'Use Host APIs.');
  f.files.set('/operitapp/workspaces/project/.operit/coding-memory.md', 'PRIVATE old timeline');
  const sent = await f.send();
  assert.match(sent.composed.systemPrompt, /Use Host APIs/);
  assert.doesNotMatch(sent.composed.systemPrompt, /PRIVATE/);
  assert.doesNotMatch(sent.history.find(turn => turn.metadata?.acbMemoryIndex).content, /PRIVATE/);
  const index = await f.tools.search_memory({});
  assert.equal(index.ownerKey, directory(sent.history).ownerKey);
  assert.match((await f.tools.read_memory({ id: index.items[0].id })).content, /PRIVATE/);
  assert.equal(f.calls.length, 0, 'foreground hooks do not call MEMORY');
  await f.main.settingsRequest({ action: 'save', prompt: '', memoryEnabled: false });
  const disabled = await f.send();
  assert.match(disabled.composed.systemPrompt, /Git 提交规则[\s\S]*Project instructions[\s\S]*Use Host APIs\.[\s\S]*Host prompt$/);
  assert.equal(directory(disabled.history).items.length, 1);
});

test('raw timeline import preserves long lines, Unicode and literal line-number prefixes exactly once', async t => {
  const f = await fixture(t), path = '/operitapp/workspaces/project/.operit/coding-memory.md';
  const content = '1| authored prefix\r\n' + '长行🙂'.repeat(9000) + '\n... (file content truncated) ...\n';
  f.files.set(path, content);
  await Promise.all([f.send(), f.send()]);
  const db = await f.store.openMemory(), owner = f.store.projectOwner({ base: '/operitapp/workspaces/project', workspace: null });
  const rows = await db.all('memories', owner);
  assert.equal(rows.map(row => row.value.record.content).join(''), content);
  assert.equal(f.files.get(path), content);
  await f.send();
  assert.equal((await db.all('memories', owner)).length, rows.length);
});

test('independent estimates refresh one directory without migration or update jobs', async t => {
  const f = await fixture(t), estimate = f.hooks.find(hook => hook.kind === 'estimate');
  f.files.set('/operitapp/workspaces/project/.operit/coding-memory.md', 'not imported during estimates');
  const first = await estimate.function({ eventPayload: { ...event().eventPayload, stage: 'before_send_to_model' } });
  const second = await estimate.function({ eventPayload: { ...event().eventPayload, stage: 'before_send_to_model', preparedHistory: first.preparedHistory } });
  assert.equal(second.preparedHistory.filter(turn => turn.metadata?.acbMemoryIndex).length, 1);
  assert.equal(directory(second.preparedHistory).items.length, 0);
  const status = await f.main.settingsRequest({ action: 'read' });
  assert.equal(status.pending, 0); assert.equal(f.calls.length, 0);
  assert.equal(f.state.settings.bindings['chat-a'], undefined);
});

test('tool checkpoints and final replies run only on MEMORY, update existing records and archive revisions', async t => {
  const f = await fixture(t), sent = await f.send();
  await f.main.onCodingMessage({ eventName: 'message_persisted', eventPayload: { chatId: 'chat-a', sender: 'ai', content: 'Six checks passed.' } });
  assert.equal(f.calls.length, 0);
  await f.main.onCodingClock();
  assert.equal(f.calls.length, 2);
  assert.ok(f.calls.every(call => call.functionType === 'MEMORY' && call.recordTokenUsage === true));
  const first = (await f.tools.search_memory({})).items[0], before = await f.tools.read_memory({ id: first.id });
  f.state.body = 'Cancellation fixed. Seven checks passed; follow-up complete.';
  const toolEvent = { eventPayload: { ...event().eventPayload, stage: 'before_model_request', preparedHistory: [...sent.history, { kind: 'TOOL_RESULT', content: 'Seven checks passed' }] } };
  await f.main.onCodingMemoryCheckpoint(toolEvent);
  await f.main.onCodingClock();
  const after = await f.tools.read_memory({ id: first.id });
  assert.equal(after.id, before.id); assert.notEqual(after.version, before.version);
  assert.equal(after.content, f.state.body);
  const history = await f.tools.memory_history({ id: first.id });
  assert.equal(history.items[0].value.record.content, before.content);
  const refreshed = await f.main.onCodingMemoryIndex(toolEvent);
  assert.equal(refreshed.preparedHistory.filter(turn => turn.metadata?.acbMemoryIndex).length, 1);
  assert.equal(directory(refreshed.preparedHistory).items[0].version, after.version);
});

test('a new working checkpoint arriving during generation stays pending; failures wait for retry', async t => {
  const f = await fixture(t); await f.send();
  f.state.onCall = () => f.main.onCodingMemoryCheckpoint({ eventPayload: { ...event().eventPayload, stage: 'before_model_request', preparedHistory: [{ kind: 'USER', content: 'New work while MEMORY runs' }] } });
  await f.main.onCodingClock();
  assert.equal((await f.main.settingsRequest({ action: 'read' })).pending, 1);
  f.state.failure = true;
  await f.main.onCodingClock();
  const failed = await f.main.settingsRequest({ action: 'read' });
  assert.match(failed.errors[0], /MEMORY model unavailable/);
  const calls = f.calls.length; await f.main.onCodingClock(); assert.equal(f.calls.length, calls);
  f.state.failure = false; await f.main.settingsRequest({ action: 'retry' }); await f.main.onCodingClock();
  assert.equal((await f.main.settingsRequest({ action: 'read' })).pending, 0);
});

test('disabling automatic updates during generation retains the pending checkpoint until resumed', async t => {
  const f = await fixture(t); await f.send();
  f.state.onCall = () => f.main.settingsRequest({ action: 'save', prompt: '', memoryEnabled: false });
  await f.main.onCodingClock();
  assert.equal((await f.tools.search_memory({})).items.length, 0);
  assert.equal((await f.main.settingsRequest({ action: 'read' })).pending, 1);
  const calls = f.calls.length;
  await f.main.onCodingClock(); assert.equal(f.calls.length, calls);
  await f.main.settingsRequest({ action: 'save', prompt: '', memoryEnabled: true });
  await f.main.onCodingClock();
  assert.equal((await f.main.settingsRequest({ action: 'read' })).pending, 0);
  assert.equal((await f.tools.search_memory({})).items.length, 1);
});

test('canonical checkpoint projection retains tool evidence and excludes thinking and recalled records', () => {
  const { checkpointTurns } = loadModule('../../shared/memory/updates.ts');
  const part = (kind, content, extra = {}) => ({ partId: kind, sequence: 0, kind, content, toolCallId: null, toolName: null, attributes: {}, providerData: {}, incomplete: false, ...extra });
  const source = [{ kind: 'SYSTEM', content: 'private system' }, { kind: 'ASSISTANT', content: '', parts: [
    part('thinking', 'private reasoning'), part('markdown', 'Applied change'),
    part('tool_call', '', { toolCallId: 'check', toolName: 'terminal', arguments: { values: {} } }),
    part('tool_result', 'six checks passed', { toolCallId: 'check', toolName: 'terminal' }),
    part('tool_call', '', { toolCallId: 'read', toolName: 'package_proxy', arguments: { values: { tool_name: { kind: 'string', text: 'coding_memory:read_memory' } } } }),
    part('tool_result', 'recalled fact', { toolCallId: 'read', toolName: 'package_proxy' }),
  ] }];
  const turns = plain(checkpointTurns(source)), text = JSON.stringify(turns);
  assert.match(text, /Applied change/); assert.match(text, /six checks passed/);
  assert.ok(turns.some(turn => turn.kind === 'TOOL_RESULT'));
  assert.doesNotMatch(text, /private system|private reasoning|recalled fact|coding_memory/);
  assert.equal(source[1].parts.length, 6);
});
