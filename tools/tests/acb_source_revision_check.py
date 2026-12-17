"""Runs only the native context-source SQL migration/invalidation checks; no build."""
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[2]
DATABASE = ROOT / "core/crates/persistence/store/src/db"
SOURCE = (DATABASE / "context_source_revisions.sql").read_text()
SCHEMA = re.search(r'pub fn createAllTables\(store:.*?r#"(.*?)"#',
                   (DATABASE / "AppDatabase.rs").read_text(), re.S).group(1)


def fresh():
    db = sqlite3.connect(":memory:", isolation_level=None)
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript(SCHEMA)
    db.execute("PRAGMA user_version=34")
    db.execute("INSERT INTO chats(id,title,createdAt,updatedAt) VALUES('chat','source',1,1)")
    return db


def revision(db):
    return db.execute("SELECT revision FROM context_source_revisions WHERE chatId='chat'").fetchone()[0]


def check_mutation(db, label, sql, changed=True):
    before = revision(db)
    db.execute(sql)
    assert (revision(db) != before) == changed, label
    print("PASS:", label)


def main():
    db = fresh()
    db.executescript("BEGIN IMMEDIATE;" + SOURCE + "PRAGMA user_version=35;COMMIT;")
    assert db.execute("PRAGMA user_version").fetchone()[0] == 35
    assert len(revision(db)) == 32
    before = revision(db)
    db.executescript(SOURCE)
    assert revision(db) == before, "idempotent installation must retain the source epoch"
    print("PASS: v34 migration backfills an epoch and preserves it on reinstallation")
    check_mutation(db, "ordinary message append preserves archived sources",
                   "INSERT INTO messages(chatId,sender,timestamp,orderIndex) VALUES('chat','ai',2,0)", False)
    check_mutation(db, "ordinary first part append preserves archived sources",
                   "INSERT INTO message_parts(chatId,messageTimestamp,variantIndex,partId,sequence,kind,content,attributesJson) VALUES('chat',2,0,'one',0,'markdown','source','{}')", False)
    check_mutation(db, "tool continuation appends without invalidation",
                   "INSERT INTO message_parts(chatId,messageTimestamp,variantIndex,partId,sequence,kind,content,attributesJson) VALUES('chat',2,0,'two',1,'markdown','tool continuation','{}')", False)
    check_mutation(db, "unchanged part save preserves epoch",
                   "UPDATE message_parts SET content=content,attributesJson=attributesJson", False)
    check_mutation(db, "token accounting preserves epoch",
                   "UPDATE messages SET inputTokens=42,outputTokens=5,completedAt=100", False)
    for label, sql in [
        ("source content edit revokes archived sources", "UPDATE message_parts SET content='edited' WHERE partId='one'"),
        ("tool protocol edit revokes archived sources", "UPDATE message_parts SET toolCallId='changed' WHERE partId='two'"),
        ("variant selection revokes archived sources", "UPDATE messages SET selectedVariantIndex=1"),
        ("message visibility edit revokes archived sources", "UPDATE messages SET displayMode='HIDDEN_PLACEHOLDER'"),
        ("workspace change revokes archived sources", "UPDATE chats SET workspaceId='project'"),
        ("environment change revokes archived sources", "UPDATE chats SET workspaceEnv='other'"),
        ("group change revokes archived sources", "UPDATE chats SET \"group\"='other'"),
        ("parent change revokes archived sources", "UPDATE chats SET parentChatId='parent'"),
        ("part deletion revokes archived sources", "DELETE FROM message_parts WHERE partId='two'"),
    ]:
        check_mutation(db, label, sql)
    before = revision(db)
    db.execute("BEGIN IMMEDIATE")
    db.execute("DELETE FROM messages")
    assert revision(db) != before
    db.execute("ROLLBACK")
    assert revision(db) == before, "failed transaction must preserve source epoch and data"
    assert db.execute("SELECT count(*) FROM messages").fetchone()[0] == 1
    print("PASS: failed source transaction rolls back epoch and data together")
    check_mutation(db, "message deletion revokes archived sources", "DELETE FROM messages")
    check_mutation(db, "chat deletion revokes archived sources", "DELETE FROM chats")
    check_mutation(db, "recreated chat cannot reuse the deleted epoch", "INSERT INTO chats(id,title,createdAt,updatedAt) VALUES('chat','new',3,3)")
    db.close()
    db = fresh()
    try:
        db.executescript("BEGIN IMMEDIATE;" + SOURCE + "SELECT missing_migration_column;PRAGMA user_version=35;COMMIT;")
    except sqlite3.OperationalError:
        db.execute("ROLLBACK")
    else:
        raise AssertionError("the injected migration failure did not occur")
    assert db.execute("PRAGMA user_version").fetchone()[0] == 34
    assert db.execute("SELECT count(*) FROM sqlite_master WHERE name LIKE 'context_%'").fetchone()[0] == 0
    assert db.execute("SELECT count(*) FROM chats").fetchone()[0] == 1
    print("PASS: failed migration retains v34 data and removes partial schema")
    print("SCOPE: production SQLite schema/triggers only; Rust host, plugins and UI not executed")


if __name__ == "__main__":
    main()
