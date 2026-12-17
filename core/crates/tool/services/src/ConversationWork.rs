//! Native ownership for AI work that can outlive a foreground tool wait.
#![allow(non_snake_case)]
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Default)]
pub struct ConversationWork {
    cancelled: AtomicBool,
    changed: tokio::sync::Notify,
    stops: Mutex<BTreeMap<String, Arc<dyn Fn() -> Result<(), String> + Send + Sync>>>,
}
impl ConversationWork {
    pub fn isCancelled(&self) -> bool { self.cancelled.load(Ordering::Acquire) }
    pub fn isBusy(&self) -> bool { self.stops.lock().map(|stops| !stops.is_empty()).unwrap_or(true) }
    pub async fn cancelled(&self) {
        let changed = self.changed.notified();
        tokio::pin!(changed);
        changed.as_mut().enable();
        if !self.isCancelled() { changed.await; }
    }
    pub fn register(self: &Arc<Self>, stop: Arc<dyn Fn() -> Result<(), String> + Send + Sync>) -> Result<WorkRegistration, String> {
        let id = uuid::Uuid::new_v4().to_string();
        let mut stops = self.stops.lock().map_err(|_| "Conversation work registry is poisoned")?;
        if self.isCancelled() { drop(stops); stop()?; return Err("CONVERSATION_CANCELLED".into()); }
        stops.insert(id.clone(), stop);
        Ok(WorkRegistration { work: self.clone(), id })
    }
    pub fn cancel(&self) -> Result<(), String> {
        self.cancelled.store(true, Ordering::Release);
        self.changed.notify_waiters();
        let stops = self.stops.lock().map_err(|_| "Conversation work registry is poisoned")?.values().cloned().collect::<Vec<_>>();
        let errors = stops.into_iter().filter_map(|stop| stop().err()).collect::<Vec<_>>();
        if errors.is_empty() { Ok(()) } else { Err(errors.join("; ")) }
    }
}
pub struct WorkRegistration { work: Arc<ConversationWork>, id: String }
impl Drop for WorkRegistration {
    fn drop(&mut self) { if let Ok(mut stops) = self.work.stops.lock() { stops.remove(&self.id); } }
}

type WorkKey = (usize, String);
fn registry() -> &'static Mutex<BTreeMap<WorkKey, Arc<ConversationWork>>> {
    static REGISTRY: OnceLock<Mutex<BTreeMap<WorkKey, Arc<ConversationWork>>>> = OnceLock::new();
    REGISTRY.get_or_init(Default::default)
}
pub fn current(space: usize, chat: &str) -> Arc<ConversationWork> {
    registry().lock().expect("Conversation registry poisoned").entry((space, chat.into())).or_default().clone()
}
pub fn begin(space: usize, chat: &str) -> Result<(), String> {
    let mut registry = registry().lock().map_err(|_| "Conversation registry poisoned")?;
    let key = (space, chat.into());
    if registry.get(&key).is_some_and(|work| work.isCancelled() && work.isBusy()) { return Err("CANCELLATION_PENDING: previous native work has not stopped".into()); }
    if registry.get(&key).map_or(true, |work| work.isCancelled()) { registry.insert(key, Arc::new(ConversationWork::default())); }
    Ok(())
}
pub fn cancel(space: usize, chat: &str) -> Result<(), String> { current(space, chat).cancel() }

// Opaque commands cannot be sandboxed to a declared write_set. Serialize native
// writes for the whole space, including detached terminal workers, until completion.
#[derive(Default)]
struct ResourceState { writer: Option<(String, usize)>, readers: BTreeMap<String, usize> }
fn resources() -> &'static Mutex<BTreeMap<usize, ResourceState>> {
    static RESOURCES: OnceLock<Mutex<BTreeMap<usize, ResourceState>>> = OnceLock::new();
    RESOURCES.get_or_init(Default::default)
}
pub struct ResourceLease { space: usize, owner: String, write: bool }
pub fn acquire(space: usize, owner: &str, write: bool) -> Result<ResourceLease, String> {
    let mut resources = resources().lock().map_err(|_| "Resource ownership is poisoned")?;
    let state = resources.entry(space).or_default();
    if state.writer.as_ref().is_some_and(|(active, _)| active != owner)
        || write && state.readers.keys().any(|active| active != owner) {
        return Err("RESOURCE_BUSY: native work owns this space; wait for its completion before retrying".into());
    }
    if write { match &mut state.writer { Some((_, count)) => *count += 1, None => state.writer = Some((owner.into(), 1)) } }
    else { *state.readers.entry(owner.into()).or_default() += 1; }
    Ok(ResourceLease { space, owner: owner.into(), write })
}
impl Drop for ResourceLease {
    fn drop(&mut self) {
        if let Ok(mut resources) = resources().lock() {
            if let Some(state) = resources.get_mut(&self.space) {
                if self.write {
                    if let Some((owner, count)) = &mut state.writer { if owner == &self.owner { *count -= 1; if *count == 0 { state.writer = None; } } }
                } else if let Some(count) = state.readers.get_mut(&self.owner) { *count -= 1; if *count == 0 { state.readers.remove(&self.owner); } }
                if state.writer.is_none() && state.readers.is_empty() { resources.remove(&self.space); }
            }
        }
    }
}

#[derive(Clone)]
struct BudgetBinding { owner: String, key: String, maximum: i64, deadline: i64, store: operit_store::SqliteStore::SqliteStore }
fn budgets() -> &'static Mutex<BTreeMap<WorkKey, BudgetBinding>> {
    static BUDGETS: OnceLock<Mutex<BTreeMap<WorkKey, BudgetBinding>>> = OnceLock::new();
    BUDGETS.get_or_init(Default::default)
}
pub fn configureBudget(space: usize, chat: &str, owner: &str, key: &str, maximum: i64, deadline: i64, host: Option<Arc<dyn operit_host_api::RuntimeSqliteHost>>) -> Result<(), String> {
    use operit_store::SqliteStore::{SqliteStore, SqliteValue};
    if key.trim().is_empty() || maximum <= 0 || deadline <= operit_host_api::TimeUtils::currentTimeMillis() { return Err("INVALID_BUDGET".into()); }
    let store = SqliteStore::openWithHost(host.ok_or("BUDGET_UNAVAILABLE: native SQLite host required")?, operit_host_api::RuntimeStorageLayout::ACB_EXECUTION_BUDGETS_PATH).map_err(|error| error.to_string())?;
    store.executeBatch("CREATE TABLE IF NOT EXISTS budgets(owner TEXT NOT NULL,key TEXT NOT NULL,maximum INTEGER NOT NULL,reserved INTEGER NOT NULL,PRIMARY KEY(owner,key))").map_err(|error| error.to_string())?;
    store.transaction(|tx| {
        tx.execute("INSERT OR IGNORE INTO budgets VALUES(?1,?2,?3,0)", vec![SqliteValue::Text(owner.into()), SqliteValue::Text(key.into()), SqliteValue::Integer(maximum)])?;
        let changed = tx.execute("UPDATE budgets SET maximum=maximum WHERE owner=?1 AND key=?2 AND maximum=?3", vec![SqliteValue::Text(owner.into()), SqliteValue::Text(key.into()), SqliteValue::Integer(maximum)])?;
        if changed != 1 { return Err(operit_store::SqliteStore::SqliteStoreError::Message("BUDGET_CONFLICT: an existing budget cannot be raised or replaced".into())); }
        Ok(())
    }).map_err(|error| error.to_string())?;
    budgets().lock().map_err(|_| "Budget registry poisoned")?.insert((space, chat.into()), BudgetBinding { owner: owner.into(), key: key.into(), maximum, deadline, store });
    Ok(())
}
pub fn reserveTokens(space: usize, chat: &str, tokens: i64) -> Result<(), String> {
    use operit_store::SqliteStore::{SqliteStoreError, SqliteValue};
    let binding = budgets().lock().map_err(|_| "Budget registry poisoned")?.get(&(space, chat.into())).cloned();
    let Some(binding) = binding else { return Ok(()); };
    if tokens <= 0 || operit_host_api::TimeUtils::currentTimeMillis() >= binding.deadline { return Err("BUDGET_EXCEEDED: delegated deadline reached; pause and report".into()); }
    binding.store.transaction(|tx| {
        // Subtraction avoids overflow and the guarded update is shared by every Core opening this ledger.
        let changed = tx.execute("UPDATE budgets SET reserved=reserved+?1 WHERE owner=?2 AND key=?3 AND maximum=?4 AND reserved<=maximum-?1",
            vec![SqliteValue::Integer(tokens), SqliteValue::Text(binding.owner), SqliteValue::Text(binding.key), SqliteValue::Integer(binding.maximum)])?;
        if changed != 1 { return Err(SqliteStoreError::Message("BUDGET_EXCEEDED: cumulative reserved input/output tokens reached; pause and report".into())); }
        Ok(())
    }).map_err(|error| error.to_string())
}
pub fn clearBudget(space: usize, chat: &str) {
    if let Ok(mut budgets) = budgets().lock() { budgets.remove(&(space, chat.into())); }
}
pub fn hasBudget(space: usize, chat: &str) -> bool {
    budgets().lock().map(|data| data.contains_key(&(space, chat.into()))).unwrap_or(true)
}
