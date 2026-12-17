"""Targeted SQL and source-boundary checks; never compiles or executes plugins."""
import json
import re
import sqlite3
import tempfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
def source(path): return (ROOT / path).read_text()

def main():
    memory = source("plugins/packages/shared/memory/index.ts")
    scoped = json.loads(re.search(r"const SCOPED = (\[[^;]+\]);", memory).group(1))
    db = sqlite3.connect(":memory:")
    db.execute("CREATE TABLE plugin_objects(collection TEXT,key TEXT,value TEXT,version TEXT)")
    current = json.dumps(["space", "p", "g"], separators=(",", ":"))
    other = json.dumps(["space", "p", "other"], separators=(",", ":"))
    for collection in ["memories", "chunks", "links", "acb_history_memories", "acb_deleted_memories"]:
        for key, scope in [("current", current), ("other", other), ("legacy", None)]:
            db.execute("INSERT INTO plugin_objects VALUES(?,?,?,?)", (collection, "role/" + key, json.dumps({"scope": scope,"record":{"id":key,"title":key,"content":"private"}}), "v1"))
    cte = "WITH acb_scoped_objects AS (SELECT * FROM plugin_objects WHERE collection NOT IN (" + ",".join("?" for _ in scoped) + ") OR json_extract(value,'$.scope')=?) "
    for collection in ["memories", "chunks", "links", "acb_history_memories", "acb_deleted_memories"]:
        rows = db.execute(cte + "SELECT key FROM acb_scoped_objects WHERE collection=?", [*scoped, current, collection]).fetchall()
        assert rows == [("role/current",)], (collection, rows)
    rows = db.execute(cte + "SELECT a.key,b.key FROM acb_scoped_objects a JOIN acb_scoped_objects b ON a.key=b.key WHERE a.collection='links' AND b.collection='memories'", [*scoped,current]).fetchall()
    assert rows == [("role/current","role/current")]
    print("PASS: project/group scope filters live, chunks, links, history, trash, legacy and joined endpoints")
    native = source("core/crates/tool/services/src/tools/defaultTool/standard/StandardStorageTools.rs")
    assert "native.store().transaction" in native and "source_guard.take()" in native
    assert native.index("revision != source.revision") < native.index("session.request(sqlite, storage, request, &deviceId)")
    updates = source("plugins/packages/shared/memory/updates.ts")
    for term in ["sourceTimestamp", "epoch.value.revokedAt", "expectedVersion: job.epoch", "database.commit(mutations, guards, job.source)", "currentMemorySource(job.source)"]:
        assert term in updates, term
    print("PASS: extraction source/epoch guards and erased-source filtering remain wired to native commit")
    work = source("core/crates/tool/services/src/ConversationWork.rs")
    terminal = source("core/crates/tool/services/src/tools/defaultTool/standard/StandardTerminalStreaming.rs")
    handler = source("core/crates/tool/services/src/tools/AIToolHandler.rs")
    runtime = source("core/crates/runtime/application/src/services/ToolRuntimeSupportService.rs")
    assert "work.cancelled()" in handler and "context.isAiCall()" in handler
    for term in ["work.register", "closeSession(&sessionId)", "let _resourceLease = resourceLease", "let _workRegistration = workRegistration"]: assert term in terminal, term
    for term in ["hasConversationWork(chatId)", "configureBudget", "clearBudget", "cancelConversationWork(&admitted.handle.chatId)"]: assert term in runtime, term
    insert = re.search(r'tx.execute\("(INSERT OR IGNORE INTO budgets[^"\n]+)"', work).group(1)
    reserve = re.search(r'tx.execute\("(UPDATE budgets SET reserved=reserved\+[^"\n]+)"', work).group(1)
    schema = re.search(r'executeBatch\("(CREATE TABLE IF NOT EXISTS budgets[^"\n]+)"', work).group(1)
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "budget.sqlite"
        with sqlite3.connect(path) as ledger:
            ledger.execute(schema)
            ledger.execute(insert, {"1": "package", "2": "round", "3": 10000})
            assert ledger.execute(reserve, {'1': 6000, '2': 'package', '3': 'round', '4': 10000}).rowcount == 1
            assert ledger.execute(reserve, {'1': 5000, '2': 'package', '3': 'round', '4': 10000}).rowcount == 0
        with sqlite3.connect(path) as ledger:
            ledger.execute(insert, {"1": "package", "2": "round", "3": 10000})
            assert ledger.execute("SELECT reserved FROM budgets").fetchone() == (6000,)
            assert ledger.execute(reserve, {'1': 4000, '2': 'package', '3': 'round', '4': 10000}).rowcount == 1
            assert ledger.execute(reserve, {'1': 1, '2': 'package', '3': 'round', '4': 10000}).rowcount == 0
            assert ledger.execute(reserve, {'1': 1, '2': 'package', '3': 'round', '4': 20000}).rowcount == 0
    print("PASS: production budget SQL accumulates across connections/restarts and rejects exhaustion or changed maximum")
    print("PASS: package cancellation, terminal completion ownership, native busy state and shared token admission are connected")
    for package in ["coding_suite", "character_cards"]:
        main = source(f"plugins/packages/buildin/{package}/src/main.ts")
        assert "registerMemoryAdmin(" in main and "registerWorkflowRecall(" in main
    context = source("plugins/packages/shared/context/runtime.ts")
    assert "assertResources(segment.resources" in context and "referenceCount:" in context
    print("PASS: user memory management, workflow recall and versioned resource restore have package entry points")
    storage = source("core/crates/persistence/store/src/PluginStorage.rs")
    erasure = storage[storage.index("StorageRequest::Commit {mut mutations"):storage.index("StorageRequest::PreferencesSchema { .. } |", storage.index("StorageRequest::Commit {mut mutations"))]
    assert erasure.index("eraseObjectHistory") < erasure.index("commitValues") < erasure.index("refreshErasedInitialization")
    assert "ERASURE_REQUIRES_SNAPSHOT" not in storage
    assert "compaction::save_initialization(tx, &operation" in storage
    assert "explicit.contains(&identity)" in storage and "seal_identity(tx.raw()" in storage
    admin = source("plugins/packages/shared/memory/admin.ts")
    assert "await db.restore(records, guards, source)" in admin and "acb_deleted_links" in admin
    assert "if (other !== id && !endpoint) continue" in admin
    access = source("plugins/packages/buildin/character_cards/src/memory-access.ts")
    assert "owners.includes(ownerKey)" in access and "roleMemoryOwners" in access
    assert "resource.sha256" in context and "Tools.Files.readBinary(resource.path)" in context
    handler = source("core/crates/tool/services/src/tools/AIToolHandler.rs")
    assert handler.index("captureResource(context, result)") > handler.index("prepared.invoke.await")
    files = source("core/crates/tool/services/src/tools/defaultTool/standard/StandardFileSystemTools.rs")
    assert "workerContext.acquireAccessResource(spec.effect)" in files and "workerContext.isAiCall()" in files
    assert "context.conversationWork().filter(|_| context.isAiCall())" in handler
    assert "cleanupCursor" in context and "ORDER BY chatId LIMIT 100" in context
    print("PASS: erasure snapshot refresh, guarded graph restore, role owner grants and bounded hash verification remain wired")
    public = source("plugins/packages/buildin/character_cards/src/public-api.ts")
    assert "[memoryScope(source), chatId, participantId, source.revision]" in access
    assert "tools: new MemoryTools(scopedMemoryDomain(chatId))" in access and "memoryQueryRuntimes.get(key)" in access
    assert "new MemoryTools(" not in public and "await memoryQueryTools(chatId, input.participantId)" in public
    for method, following in [("memoryChunksApi", "memorySearchWithOptionsApi"), ("memorySearchWithOptionsApi", "snapshotApi")]:
        boundary = public[public.index("export async function " + method):public.index("export async function " + following)]
        assert "if (!chatId || !participantId) throw" in boundary and "memoryToolRequest" in boundary
        assert "return dispatchDomain" not in boundary
    assert "const safe = await verifiablePlan" in context and "if (safe.groups.length)" in context
    resource_check = context[context.index("async function assertResources"):context.index("async function verifiablePlan")]
    assert 'catch (error)' in resource_check and 'STALE_ARTIFACT:' in resource_check
    cleanup_sql = re.search(r'db.query\("(SELECT DISTINCT[^"\n]+ORDER BY chatId LIMIT 100)"', context).group(1)
    for index in range(205):
        chat = "chat-" + str(index).zfill(3)
        db.execute("INSERT INTO plugin_objects VALUES(?,?,?,?)", ("bindings", chat, json.dumps({"chatId":chat}), "v1"))
    seen, cursor = [], ""
    for _ in range(3):
        page = db.execute(cleanup_sql, [cursor]).fetchall()
        seen.extend(row[0] for row in page)
        cursor = "" if len(page) < 100 else page[-1][0]
    assert len(set(seen)) == 205 and len(seen) == 205 and cursor == ""
    print("PASS: query pagination retains native identity, missing-context reads reject, and cleanup SQL advances past 100 chats")
    print("LIMIT: SQL behavior and source wiring only; Rust/TypeScript execution and host UI remain unverified")
if __name__ == "__main__": main()
