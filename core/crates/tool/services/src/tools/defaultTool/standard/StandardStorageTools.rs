#![allow(non_snake_case)]

use super::ToolArguments::{decodeArguments, RequestArguments};
use operit_vfs::VfsPath;
use crate::tools::ToolInvocation::prepareInvocation;
use crate::tools::ToolResultDataClasses::{StorageRequestResultData, ToolResultData};
use crate::ToolExecutionManager::{
    PreparedToolInvocation, SharedToolExecutor, ToolCall, ToolEffect, ToolInvocationContext,
};
use operit_plugin_sdk::js_sdk::storage::StorageRequest;

use operit_store::SyncOperationStore::SyncOperationStore;
use operit_util::RuntimeStorageLayout::RUNTIME_SYNC_DIR_PATH;

/// Executes owner-authenticated storage operations through the registered tool pipeline.
pub(crate) struct StorageToolExecutor;

impl SharedToolExecutor for StorageToolExecutor {
    fn prepare<'a>(
        &'a self,
        request: &'a ToolCall,
        context: &'a ToolInvocationContext,
        checkAccess: bool,
    ) -> Result<PreparedToolInvocation<'a>, String> {
        let args: RequestArguments<StorageRequest> = decodeArguments(request)?;
        let effect = match &args.request {
            StorageRequest::PreferencesData { .. }
            | StorageRequest::PreferencesBeginEdit { .. }
            | StorageRequest::PreferencesCancelEdit { .. }
            | StorageRequest::GetMany { .. }
            | StorageRequest::Query { .. }
            | StorageRequest::Get { .. }
            | StorageRequest::List { .. }
            | StorageRequest::Close { .. } => ToolEffect::READ,
            _ => ToolEffect::WRITE,
        };
        Ok(prepareInvocation(
            request,
            checkAccess,
            effect,
            async move {
                let result = executePluginStorage(args.request, context).await?;
                Ok(ToolResultData::StorageRequestResultData(result))
            },
        ))
    }
}

/// Executes plugin storage through the current engine's owned session and runtime Hosts.
pub(crate) async fn executePluginStorage(
    mut request: StorageRequest,
    context: &ToolInvocationContext,
) -> Result<StorageRequestResultData, String> {
    context.requirePluginOwner()?;
    let hosts = context.host().getContext();
    let storage = hosts
        .runtimeStorageHost
        .ok_or("RuntimeStorageHost is not registered")?;
    if let StorageRequest::Open { path, .. } | StorageRequest::OpenPreferences { path, .. } = &mut request {
        *path = resolve_plugin_storage_path(path)?;
    }
    let session = &context.host().storageSession;
    let response = if session.isPreferencesRequest(&request).map_err(|error| error.to_string())? {
        session.requestPreferences(storage, request)
    } else {
        let sqlite = hosts.runtimeSqliteHost.ok_or("RuntimeSqliteHost is not registered")?;
        let deviceId = SyncOperationStore::new(storage.clone(), RUNTIME_SYNC_DIR_PATH)
            .localDeviceId().map_err(|error| error.to_string())?;
        let source = match &mut request {
            StorageRequest::Commit { source_guard, .. } => source_guard.take(),
            _ => None,
        };
        if let Some(source) = source {
            let native = operit_store::db::AppDatabase::AppDatabase::getDatabaseWithStorage(
                sqlite.clone(), operit_store::RuntimeStorePaths::RuntimeStorePaths::default(),
            ).map_err(|error| error.to_string())?;
            native.store().transaction(|tx| {
                use operit_store::SqliteStore::SqliteRowGet;
                let row = tx.queryOne("SELECT r.revision,c.workspaceId,c.\"group\" AS groupId FROM context_source_revisions r JOIN chats c ON c.id=r.chatId WHERE c.id=?1", operit_store::sqliteParams![source.chat_id.clone()])?
                    .ok_or_else(|| operit_store::SqliteStore::SqliteStoreError::Message("STALE_ARTIFACT: source chat was deleted".into()))?;
                let revision: String = row.get("revision")?;
                let workspace: Option<String> = row.get("workspaceId")?;
                let group: Option<String> = row.get("groupId")?;
                if revision != source.revision || workspace.unwrap_or_else(|| format!("session:{}", source.chat_id)) != source.project_id || group != source.group_id {
                    return Err(operit_store::SqliteStore::SqliteStoreError::Message("STALE_ARTIFACT: source revision or scope changed".into()));
                }
                session.request(sqlite, storage, request, &deviceId)
            })
        } else {
            session.request(sqlite, storage, request, &deviceId)
        }
    }.map_err(|error| error.to_string())?;
    Ok(StorageRequestResultData::from(response))
}

/// Converts virtual addresses and logical storage keys to one validated runtime storage identity.
pub(crate) fn resolve_plugin_storage_path(
    path: &str,
) -> Result<String, String> {
    let normalized = path.replace('\\', "/");
    if normalized.starts_with("runtime/") {
        let path = VfsPath::runtimeDataPath(&normalized)?;
        let relative = VfsPath::relativePath("/operitapp/data", &path)?.ok_or("Storage path is outside runtime data")?;
        return Ok(format!("runtime/{relative}"));
    }
    for root in ["/app/data", "/operitapp/data"] {
        if normalized != root && !normalized.starts_with(&format!("{root}/")) { continue; }
        let relative = VfsPath::relativePath(root, &normalized)
            .map_err(|error| error.to_string())?;
        if let Some(relative) = relative {
            return Ok(format!("runtime/{relative}"));
        }
    }
    Err("Storage path must use a runtime VFS address or a registered runtime/ storage key".into())
}
