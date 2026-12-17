use std::collections::BTreeMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Host-owned, synced conversation preference; absent preferences keep legacy compaction.
pub const CONTEXT_COMPACTION_EXTENSION: &str = "host.chat.context";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum ContextCompactionMode {
    #[default]
    #[serde(rename = "compact")]
    COMPACT,
    #[serde(rename = "dynamic")]
    DYNAMIC,
}

impl ContextCompactionMode {
    /// Reads only the host-owned preference from canonical chat metadata.
    pub fn fromExtensions(extensions: &BTreeMap<String, Value>) -> Self {
        match extensions.get(CONTEXT_COMPACTION_EXTENSION)
            .and_then(|value| value.get("mode")).and_then(Value::as_str) {
            Some("dynamic") => Self::DYNAMIC,
            _ => Self::COMPACT,
        }
    }
}
