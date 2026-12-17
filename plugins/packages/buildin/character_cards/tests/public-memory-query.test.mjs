import assert from "node:assert/strict";
import test from "node:test";
import { createDiskHarness } from "./disk-files.mjs";
import { createNativeChatFixture, scopeNativeMemoryOwner } from "./native-chat-fixture.mjs";
import { loadModule, plain } from "./runtime.mjs";

/** Connects published APIs to actual provider handlers, native chat identity, and real SQLite storage. */
async function environment(t) {
  const disk = await createDiskHarness(t, { legacyIdentity: "default" });
  const native = createNativeChatFixture({
    chats: [
      { id: "query-chat", sourceRevision: "source-1" },
      { id: "query-chat-copy", sourceRevision: "source-copy-1" },
    ],
    chatId: "query-chat",
    participantId: "default",
  });
  const globals = native.globals(disk), registrations = new Map();
  const provider = loadModule("src/public-api.ts", { ...globals, ToolPkg: { ...globals.ToolPkg,
    /** Captures only the public registry; production callbacks implement all business behavior. */
    registerApi(definition) { registrations.set(definition.name, definition.function); },
  } });
  provider.registerDomainApis();
  const client = loadModule("src/api.ts", {
    ToolPkg: {
      /** Forwards the dependency caller identity and exact payload to the provider callback. */
      async callDependency(packageId, method, payload) {
        assert.equal(packageId, "com.operit.character_cards");
        assert.ok(registrations.has(method), "Method must be explicitly published: " + method);
        return registrations.get(method)({ payload: plain(payload), callerPackage: "com.operit.test_consumer" });
      },
    },
  }).characterCards;
  return {
    disk, native, client, provider, registrations,
    /** Invokes only actual host-published callbacks with the SDK's public API event shape. */
    hostApi(method, payload) {
      assert.ok(registrations.has(method), "Method must be explicitly published: " + method);
      return registrations.get(method)({ payload: plain(payload), callerPackage: "host" });
    },
  };
}

/** Persists the exact role selection used by native execution and public memory APIs. */
async function bind(client, chatId, selection) {
  await client.chat.configuration.binding.write({ chatId, selection });
}

/** Exercises real owner resolution, provider-retained snapshots, limits, and participant separation. */
test("published memory queries retain scoped owner snapshots for each native chat source", async t => {
  const env = await environment(t), card = await env.client.characters.create({ values: { name: "Second participant" } });
  const group = await env.client.groups.create({ values: { name: "Query group", members: [
    { characterCardId: "default", orderIndex: 0 }, { characterCardId: card.id, orderIndex: 1 },
  ] } });
  await bind(env.client, "query-chat", "group:" + group.id);
  await bind(env.client, "query-chat-copy", "card:default");
  for (const title of ["First", "Second"]) await env.client.memory.create({ ownerKey: "character:default", values: { title, content: title + " complete content" } });
  await env.client.memory.create({ ownerKey: "character:" + card.id, values: { title: "Private", content: "Other participant content" } });
  await scopeNativeMemoryOwner(env.disk, env.native, "query-chat", "character:default");
  await scopeNativeMemoryOwner(env.disk, env.native, "query-chat", "character:" + card.id);

  env.native.setContext(null, null);
  await assert.rejects(env.client.memory.query({ participantId: "default", query: "*", limit: 1, snapshotId: null }), /MEMORY_SCOPE_REQUIRED/);
  await assert.rejects(env.provider.memoryRecallQuery("default", "*", 1, null), /MEMORY_SCOPE_REQUIRED/);
  env.native.setContext("query-chat", "default");
  const request = { participantId: "default", query: "*", limit: 1, snapshotId: "same-chat" };
  const first = await env.client.memory.query(request), second = await env.client.memory.query(request), third = await env.client.memory.query(request);
  assert.equal(first.memories.length, 1); assert.equal(second.memories.length, 1);
  assert.notEqual(first.memories[0].title, second.memories[0].title); assert.equal(third.memories.length, 0);
  assert.equal(first.snapshotCreated, true); assert.equal(second.snapshotCreated, false);
  assert.equal((await env.provider.memoryRecallQuery("default", "*", 1, "same-chat")).memories.length, 0);

  env.native.setContext("query-chat-copy", "default");
  const otherChat = await env.client.memory.query(request);
  assert.equal(otherChat.snapshotCreated, true);
  assert.equal(otherChat.memories[0].title, first.memories[0].title);
  env.native.setContext("query-chat", card.id);
  const otherParticipant = await env.client.memory.query({ ...request, participantId: card.id });
  assert.deepEqual(plain(otherParticipant.memories).map(item => item.title), ["Private"]);
  env.native.setContext("query-chat", "default");
  env.native.setChat({ id: "query-chat", sourceRevision: "source-2" });
  const changedSource = await env.client.memory.query(request);
  assert.equal(changedSource.snapshotCreated, true);
  assert.equal(changedSource.memories[0].title, first.memories[0].title);

  await assert.rejects(env.client.memory.query({ ...request, participantId: "" }), /must not be blank/);
  await assert.rejects(env.client.memory.query({ ...request, limit: 1.5 }), /Expected a nonnegative integer/);
  await assert.rejects(env.client.memory.query({ ...request, participantId: "missing-participant" }));
  const beforeFailure = env.disk.stateBytes();
  const failure = new Error("query-storage-original"); env.disk.failNext("storage.preferences.data", failure);
  await assert.rejects(env.client.memory.query({ ...request, snapshotId: null }), error => error === failure);
  assert.deepEqual(env.disk.stateBytes(), beforeFailure);
});

/** Concurrent callers must consume disjoint full pages from the same owner snapshot. */
test("concurrent public memory queries fill each page without repeating records", async t => {
  const env = await environment(t), titles = ["First", "Second", "Third", "Fourth"];
  await bind(env.client, "query-chat", "card:default");
  for (const title of titles) await env.client.memory.create({ ownerKey: "character:default", values: { title, content: title + " complete content" } });
  await scopeNativeMemoryOwner(env.disk, env.native, "query-chat", "character:default");
  const request = { participantId: "default", query: "*", limit: 1, snapshotId: "concurrent-chat" };
  const results = await Promise.all(Array.from({ length: 5 }, () => env.client.memory.query(request)));
  const delivered = results.flatMap(result => result.memories.map(memory => memory.title));
  assert.deepEqual(delivered.sort(), [...titles].sort());
  assert.deepEqual(results.map(result => result.memories.length).sort(), [0, 1, 1, 1, 1]);
  assert.deepEqual(results.map(result => result.excludedBySnapshotCount).sort(), [0, 1, 2, 3, 4]);
  assert.equal(results.filter(result => result.snapshotCreated).length, 1);
  assert.ok(results.every(result => result.snapshotId === request.snapshotId));
  assert.equal((await env.client.memory.query(request)).memories.length, 0);
});

/** Preserves real document chunk selection through the public client without copying query business logic. */
test("public memory query returns persisted document snippets and lossless chunk identities", async t => {
  const env = await environment(t);
  await bind(env.client, "query-chat", "card:default");
  await env.client.memory.create({ ownerKey: "character:default", values: { title: "Document", content: "lexical document" } });
  const backup = JSON.parse((await env.client.memory.export({ ownerKey: "character:default" })).content);
  const memory = backup.space.memories[0];
  Object.assign(memory, { isDocumentNode: true, documentPath: "plugin:/document.txt", chunkIndexFilePath: "plugin:/chunks.json" });
  backup.space.chunks = [{ id: "9007199254740993", memoryUuid: memory.uuid, chunkIndex: 0, content: "lexical document match" }];
  await env.client.memory.import({ ownerKey: "character:default", content: JSON.stringify(backup), strategy: "UPDATE" });
  await scopeNativeMemoryOwner(env.disk, env.native, "query-chat", "character:default");
  const result = await env.client.memory.query({ participantId: "default", query: "lexical", limit: 1, snapshotId: null });
  assert.equal(result.memories.length, 1);
  assert.match(result.memories[0].content, /lexical document match/);
  assert.deepEqual(plain(result.memories[0].chunkIndices), [0]);
  assert.equal(env.disk.readState().owners[0].chunks[0].id, "9007199254740993");
});

/** Host-only search endpoints must never fall back to the unscoped domain dispatcher. */
test("host memory search and chunk reads fail closed and enforce the bound participant grants", async t => {
  const env = await environment(t), card = await env.client.characters.create({ values: { name: "Unbound role" } });
  await bind(env.client, "query-chat", "card:default");
  const created = await env.client.memory.create({ ownerKey: "character:default", values: { title: "Scoped", content: "scoped complete content" } });
  const backup = JSON.parse((await env.client.memory.export({ ownerKey: "character:default" })).content), memory = backup.space.memories[0];
  Object.assign(memory, { isDocumentNode: true, documentPath: "plugin:/scoped.txt", chunkIndexFilePath: "plugin:/scoped-chunks.json" });
  backup.space.chunks = [{ id: "9100000000000001", memoryUuid: memory.uuid, chunkIndex: 0, content: "scoped document chunk" }];
  await env.client.memory.import({ ownerKey: "character:default", content: JSON.stringify(backup), strategy: "UPDATE" });
  await scopeNativeMemoryOwner(env.disk, env.native, "query-chat", "character:default");
  const search = { ownerKey: "character:default", query: "scoped", limit: 1, folderPath: null,
    relevanceThreshold: 0, createdAtStartMs: null, createdAtEndMs: null };
  const chunks = { ownerKey: "character:default", memoryId: created.item.id, query: "scoped", count: 1, start: 0 };
  for (const [method, input] of [["memory.searchWithOptions", search], ["memory.chunks", chunks]]) {
    await assert.rejects(env.hostApi(method, input), /MEMORY_SCOPE_REQUIRED/);
  }
  env.native.setContext("query-chat", null);
  for (const [method, input] of [["memory.searchWithOptions", search], ["memory.chunks", chunks]]) {
    await assert.rejects(env.hostApi(method, input), /MEMORY_SCOPE_REQUIRED/);
  }
  env.native.setContext("query-chat", "default");
  assert.equal((await env.hostApi("memory.searchWithOptions", search)).items[0].title, "Scoped");
  const chunkPage = await env.hostApi("memory.chunks", chunks);
  assert.equal(chunkPage.total, 1); assert.match(chunkPage.chunks[0].content, /scoped document chunk/);
  for (const method of ["memory.searchWithOptions", "memory.chunks"]) {
    const input = { ...(method === "memory.chunks" ? chunks : search), ownerKey: "character:" + card.id };
    await assert.rejects(env.hostApi(method, input), /outside this participant's grants/);
  }
});
