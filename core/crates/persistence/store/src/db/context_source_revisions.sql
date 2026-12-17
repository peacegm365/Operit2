-- Derived context artifacts must become unusable after source edits or deletion,
-- including mutations received through SQL sync while a plugin is disabled.
CREATE TABLE IF NOT EXISTS context_source_revisions (
    chatId TEXT PRIMARY KEY NOT NULL,
    revision TEXT NOT NULL
);
INSERT OR IGNORE INTO context_source_revisions(chatId,revision)
    SELECT id,lower(hex(randomblob(16))) FROM chats;
CREATE TRIGGER IF NOT EXISTS context_chat_insert AFTER INSERT ON chats BEGIN
    INSERT INTO context_source_revisions(chatId,revision) VALUES(NEW.id,lower(hex(randomblob(16))))
        ON CONFLICT(chatId) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS context_chat_delete AFTER DELETE ON chats BEGIN
    INSERT INTO context_source_revisions(chatId,revision) VALUES(OLD.id,lower(hex(randomblob(16))))
        ON CONFLICT(chatId) DO UPDATE SET revision=excluded.revision;
END;
CREATE TRIGGER IF NOT EXISTS context_chat_scope AFTER UPDATE OF workspaceId,workspaceEnv,"group",parentChatId ON chats
WHEN OLD.workspaceId IS NOT NEW.workspaceId OR OLD.workspaceEnv IS NOT NEW.workspaceEnv OR OLD."group" IS NOT NEW."group" OR OLD.parentChatId IS NOT NEW.parentChatId BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId=NEW.id;
END;
CREATE TRIGGER IF NOT EXISTS context_message_delete AFTER DELETE ON messages BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId=OLD.chatId;
END;
CREATE TRIGGER IF NOT EXISTS context_message_edit AFTER UPDATE OF chatId,sender,roleName,selectedVariantIndex,timestamp,orderIndex,displayMode ON messages
WHEN OLD.chatId IS NOT NEW.chatId OR OLD.sender IS NOT NEW.sender OR OLD.roleName IS NOT NEW.roleName
    OR OLD.selectedVariantIndex IS NOT NEW.selectedVariantIndex OR OLD.timestamp IS NOT NEW.timestamp
    OR OLD.orderIndex IS NOT NEW.orderIndex OR OLD.displayMode IS NOT NEW.displayMode BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId IN (OLD.chatId,NEW.chatId);
END;
CREATE TRIGGER IF NOT EXISTS context_variant_delete AFTER DELETE ON message_variants BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId=OLD.chatId;
END;
CREATE TRIGGER IF NOT EXISTS context_variant_edit AFTER UPDATE OF chatId,messageTimestamp,variantIndex,roleName ON message_variants
WHEN OLD.chatId IS NOT NEW.chatId OR OLD.messageTimestamp IS NOT NEW.messageTimestamp
    OR OLD.variantIndex IS NOT NEW.variantIndex OR OLD.roleName IS NOT NEW.roleName BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId IN (OLD.chatId,NEW.chatId);
END;
CREATE TRIGGER IF NOT EXISTS context_part_delete AFTER DELETE ON message_parts BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId=OLD.chatId;
END;
CREATE TRIGGER IF NOT EXISTS context_part_edit AFTER UPDATE ON message_parts
WHEN OLD.partId IS NOT NEW.partId OR OLD.content IS NOT NEW.content OR OLD.kind IS NOT NEW.kind OR OLD.sequence IS NOT NEW.sequence
    OR OLD.chatId IS NOT NEW.chatId OR OLD.messageTimestamp IS NOT NEW.messageTimestamp OR OLD.variantIndex IS NOT NEW.variantIndex
    OR OLD.argumentsJson IS NOT NEW.argumentsJson
    OR OLD.providerDataJson IS NOT NEW.providerDataJson OR OLD.attributesJson IS NOT NEW.attributesJson
    OR OLD.toolCallId IS NOT NEW.toolCallId OR OLD.toolName IS NOT NEW.toolName OR OLD.incomplete IS NOT NEW.incomplete BEGIN
    UPDATE context_source_revisions SET revision=lower(hex(randomblob(16))) WHERE chatId IN (OLD.chatId,NEW.chatId);
END;
