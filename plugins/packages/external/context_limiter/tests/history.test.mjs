import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(new URL("../../../buildin/workflow/package.json", import.meta.url));
const ts = require("typescript");
const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL("../src/history.ts", import.meta.url), "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText, { exports });
const { limitHistory } = exports;
const turn = (kind, content, fields = {}) => ({kind, content, ...fields});
const call = id => ({kind:"tool_call", toolCallId:id, toolName:"read_file", arguments:{values:{}}, providerData:{}});
const result = id => ({kind:"tool_result", toolCallId:id, providerData:{}});

test("floor policy preserves order, memory, delegation, summaries, pins and original source", () => {
  const history = [
    turn("USER", "old task"), turn("ASSISTANT", "old answer"),
    turn("SUMMARY", "checkpoint"),
    turn("SYSTEM", "memory root", {metadata:{acbMemoryIndex:true}}),
    turn("SYSTEM", "pending children", {metadata:{acbSubagents:true}}),
    turn("USER", "pinned constraint", {metadata:{contextPinned:true}}),
    turn("ASSISTANT", "older answer"),
    turn("USER", "current task"), turn("ASSISTANT", "current answer"),
  ];
  const original = structuredClone(history);
  assert.deepEqual(limitHistory(history, 1), [history[2], history[3], history[4], history[5], history[7], history[8]]);
  assert.deepEqual(history, original);
  assert.equal(limitHistory(history, 10), history);
});

test("pinning one side of a tool pair retains the complete group", () => {
  const history = [turn("USER", "old"),
    turn("ASSISTANT", "", {parts:[call("one"), call("two")]}),
    turn("TOOL_RESULT", "", {parts:[result("one")], metadata:{contextPinned:true}}),
    turn("TOOL_RESULT", "", {parts:[result("two")]}),
    turn("USER", "current")];
  assert.deepEqual(limitHistory(history, 1), history.slice(1));
});

test("pending, orphaned and opaque provider state keep the original view", () => {
  for (const middle of [
    [turn("ASSISTANT", "", {parts:[call("one")]})],
    [turn("TOOL_RESULT", "", {parts:[result("one")]})],
    [turn("TOOL_RESULT", "legacy unstructured result")],
    [turn("ASSISTANT", "", {parts:[{...call("one"), incomplete:true}]}), turn("TOOL_RESULT", "", {parts:[result("one")]})],
    [turn("ASSISTANT", "", {parts:[{...call("one"), providerData:{geminiThoughtSignature:"signed"}}]}), turn("TOOL_RESULT", "", {parts:[result("one")]})],
  ]) {
    const history = [turn("USER", "old"), ...middle, turn("USER", "current")];
    assert.equal(limitHistory(history, 1), history);
  }
});
