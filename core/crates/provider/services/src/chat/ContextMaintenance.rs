use std::collections::HashMap;

use operit_model::MessagePart::MessagePartKind;
use operit_model::PromptTurn::{PromptTurn, PromptTurnKind};
use sha2::{Digest, Sha256};

use super::llmprovider::ProviderResponse::validate_history;

/// Rebuilds only the request view. The caller retains the persisted source messages.
/// A later byte-identical successful read batch replaces an earlier whole batch.
/// Unknown dependencies, prose, task boundaries, mutations and opaque provider state
/// stop the read-only run; age and a model's claim of completion are not evidence.
pub(super) fn compact_repeated_reads(history: &[PromptTurn]) -> Option<Vec<PromptTurn>> {
    if validate_history(history).is_err()
        || history.iter().flat_map(|turn| &turn.parts).any(|part| {
            let mut continuation = part.providerData.clone();
            continuation.providerCallId = None;
            part.incomplete || !continuation.is_empty()
        })
    {
        return None;
    }

    let mut latest = HashMap::new();
    let mut removed = vec![false; history.len()];
    let mut index = 0;
    while index + 1 < history.len() {
        match read_batch_key(&history[index], &history[index + 1]) {
            Some(key) => {
                if let Some(previous) = latest.insert(key, index) {
                    removed[previous] = true;
                    removed[previous + 1] = true;
                }
                index += 2;
            }
            None => {
                latest.clear();
                index += 1;
            }
        }
    }
    if !removed.iter().any(|removed| *removed) {
        return None;
    }
    let candidate: Vec<_> = history.iter().enumerate()
        .filter(|(index, _)| !removed[*index])
        .map(|(_, turn)| turn.clone()).collect();
    // Commit all selected groups together, or keep the original view on failure.
    validate_history(&candidate).ok()?;
    Some(candidate)
}

/// Only direct host file queries are eligible. Package proxies, terminals, memory,
/// agents and tools with a similar suffix are deliberately outside this contract.
fn is_read_query(name: &str) -> bool {
    matches!(name, "read_file" | "read_file_part" | "read_file_full" | "list_files"
        | "file_info" | "find_files" | "grep_code")
}

/// Requires a complete, unmixed call/result group with no authored or pinned text.
fn read_batch_key(call: &PromptTurn, result: &PromptTurn) -> Option<[u8; 32]> {
    if !matches!(call.kind, PromptTurnKind::ASSISTANT | PromptTurnKind::TOOL_CALL)
        || result.kind != PromptTurnKind::TOOL_RESULT
        || !call.content.is_empty() || !result.content.is_empty()
        || call.metadata.keys().any(|key| key != "acbSourceEvent") || result.metadata.keys().any(|key| key != "acbSourceEvent")
        || call.tool_name.is_some() || result.tool_name.is_some()
        || call.parts.is_empty() || call.parts.len() != result.parts.len()
    {
        return None;
    }
    let mut normalized = Vec::with_capacity(call.parts.len());
    for part in &call.parts {
        if !part.isValidatedToolCall() || !is_read_query(part.toolName.as_deref()?) {
            return None;
        }
        let returned = result.parts.iter().find(|returned| {
            returned.kind == MessagePartKind::ToolResult && returned.toolCallId == part.toolCallId
        })?;
        if returned.incomplete || returned.toolName != part.toolName
            || returned.attributes.get("status").map(String::as_str) != Some("success")
        {
            return None;
        }
        // Compare the full result, including model_content and display metadata.
        // Identities/sequence numbers differ between real executions; payloads may not.
        normalized.push((&part.toolName, &part.arguments, &part.content, &part.attributes,
            &returned.toolName, &returned.content, &returned.attributes));
    }
    let encoded = serde_json::to_vec(&normalized).ok()?;
    Some(Sha256::digest(encoded).into())
}

/// The actual prepared request must leave room for output and the next tool result.
/// Estimates include tools/system text; unknown provider billing remains separate.
/// Delegated budgets require an actual provider output cap, rather than an unbounded estimate.
pub(super) fn ensure_output_cap(parameters: &mut Vec<operit_model::ModelParameter::ModelParameter<serde_json::Value>>) {
    if parameters.iter().any(|parameter| parameter.isEnabled
        && matches!(parameter.apiName.as_str(), "max_tokens" | "max_output_tokens" | "max_completion_tokens" | "maxOutputTokens")
        && parameter.currentValue.as_i64().is_some_and(|value| value > 0)) { return; }
    parameters.push(operit_model::ModelParameter::ModelParameter::new(
        "acb-output-cap".into(), "Delegated output budget".into(), "max_tokens".into(), serde_json::json!(4096), serde_json::json!(4096), true,
        operit_model::ModelParameter::ParameterValueType::INT,
    ));
}

pub(super) fn request_output_reserve(parameters: &[operit_model::ModelParameter::ModelParameter<serde_json::Value>]) -> i64 {
    let output = parameters.iter().filter(|parameter| parameter.isEnabled
        && matches!(parameter.apiName.as_str(), "max_tokens" | "max_output_tokens" | "max_completion_tokens" | "maxOutputTokens"))
        .filter_map(|parameter| parameter.currentValue.as_i64()).filter(|value| *value > 0).max().unwrap_or(4096);
    output
}
pub(super) fn request_input_limit(window: i32, parameters: &[operit_model::ModelParameter::ModelParameter<serde_json::Value>]) -> i64 {
    i64::from(window).saturating_sub(request_output_reserve(parameters)).saturating_sub(2048).saturating_sub(512).max(0)
}

pub(super) fn check_request_budget(tokens: i64, window: i32, parameters: &[operit_model::ModelParameter::ModelParameter<serde_json::Value>]) -> Result<(), String> {
    let limit = request_input_limit(window, parameters);
    if window > 0 && tokens > limit {
        return Err(format!("CONTEXT_BUDGET_EXCEEDED: request needs {tokens} input tokens; budget {limit} after output/tool reserves. Active sources were preserved. Pause, split the task, or explicitly change context policy/window."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use operit_model::MessagePart::MessagePart;
    use operit_model::MessagePartData::ToolCallArguments;
    use serde_json::json;

    fn read(id: &str, name: &str, path: &str, content: &str) -> [PromptTurn; 2] {
        [PromptTurn::from_parts(PromptTurnKind::ASSISTANT, vec![MessagePart::nativeToolCall(
            format!("call-{id}"), id.into(), name.into(),
            ToolCallArguments::from_provider(json!({"path": path})).unwrap(),
        )]), PromptTurn::from_parts(PromptTurnKind::TOOL_RESULT, vec![MessagePart::toolResult(
            format!("result-{id}"), 0, Some(id.into()), name.into(), "success".into(), content.into(),
        )])]
    }

    #[test]
    fn budgets_reserve_output_and_future_tool_results() {
        assert_eq!(request_input_limit(16000, &[]), 9344);
        assert!(check_request_budget(9344, 16000, &[]).is_ok());
        assert!(check_request_budget(9345, 16000, &[]).unwrap_err().starts_with("CONTEXT_BUDGET_EXCEEDED"));
        assert_eq!(request_input_limit(4000, &[]), 0);
    }

    #[test]
    fn removes_older_exact_read_groups_and_retains_the_source_and_latest_payload() {
        let mut history = vec![PromptTurn::new(PromptTurnKind::SYSTEM, "memory root and policy"),
            PromptTurn::new(PromptTurnKind::USER, "Keep the current task and all constraints")];
        history.extend(read("one", "read_file", "a.rs", "exact source"));
        history.extend(read("other", "read_file", "b.rs", "other source"));
        history.extend(read("latest", "read_file", "a.rs", "exact source"));
        let original = history.clone();
        let compacted = compact_repeated_reads(&history).unwrap();
        assert_eq!(history, original);
        assert_eq!(compacted, [&original[..2], &original[4..]].concat());
        assert!(validate_history(&compacted).is_ok());
        assert!(compact_repeated_reads(&compacted).is_none());
    }

    #[test]
    fn changed_arguments_results_errors_or_model_projection_are_not_duplicates() {
        for (path, content, status, model_content) in [
            ("b.rs", "source", "success", None),
            ("a.rs", "changed source", "success", None),
            ("a.rs", "source", "error", None),
            ("a.rs", "source", "success", Some("different projection")),
        ] {
            let mut history = Vec::from(read("one", "read_file", "a.rs", "source"));
            let mut latest = read("latest", "read_file", path, content);
            latest[1].parts[0].attributes.insert("status".into(), status.into());
            if let Some(content) = model_content {
                latest[1].parts[0].attributes.insert("model_content".into(), content.into());
            }
            history.extend(latest);
            assert!(compact_repeated_reads(&history).is_none());
        }
    }

    #[test]
    fn never_crosses_task_prose_or_mutation_boundaries() {
        for boundary in [
            vec![PromptTurn::new(PromptTurnKind::USER, "new task")],
            vec![PromptTurn::new(PromptTurnKind::SUMMARY, "accepted checkpoint")],
            vec![PromptTurn::new(PromptTurnKind::SYSTEM, "new memory root")],
            vec![PromptTurn::new(PromptTurnKind::ASSISTANT, "decision referencing the previous read")],
            Vec::from(read("write", "write_file", "a.rs", "source")),
            Vec::from(read("proxy", "package_proxy", "a.rs", "source")),
        ] {
            let mut history = Vec::from(read("one", "read_file", "a.rs", "source"));
            history.extend(boundary);
            history.extend(read("latest", "read_file", "a.rs", "source"));
            assert!(compact_repeated_reads(&history).is_none());
        }
    }

    #[test]
    fn preserves_incomplete_calls_pins_and_provider_continuations() {
        let base = [read("one", "read_file", "a.rs", "source"),
            read("latest", "read_file", "a.rs", "source")].concat();
        let mut pending = base.clone();
        pending.pop();
        assert!(compact_repeated_reads(&pending).is_none());
        let mut incomplete = base.clone();
        incomplete[0].parts[0].incomplete = true;
        assert!(compact_repeated_reads(&incomplete).is_none());
        let mut pinned = base.clone();
        pinned[0].metadata.insert("contextPinned".into(), json!(true));
        assert!(compact_repeated_reads(&pinned).is_none());
        let mut signed = base.clone();
        signed[2].parts[0].providerData.geminiThoughtSignature = Some("signature".into());
        assert!(compact_repeated_reads(&signed).is_none());
        let mut native = base;
        native[0].parts[0].providerData.providerCallId = Some("vendor-one".into());
        native[2].parts[0].providerData.providerCallId = Some("vendor-latest".into());
        assert_eq!(compact_repeated_reads(&native).unwrap().len(), 2);
    }

    #[test]
    fn removes_parallel_batches_only_as_complete_groups() {
        let first = read("a", "read_file", "a.rs", "source a");
        let other = read("b", "read_file", "b.rs", "source b");
        let latest = read("c", "read_file", "a.rs", "source a");
        let last = read("d", "read_file", "b.rs", "source b");
        let batch = |a: [PromptTurn; 2], b: [PromptTurn; 2]| {
            let [mut call, mut result] = a;
            call.parts.extend(b[0].parts.clone());
            result.parts.extend(b[1].parts.clone());
            [call, result]
        };
        let history = [batch(first, other), batch(latest, last)].concat();
        assert_eq!(compact_repeated_reads(&history).unwrap(), history[2..]);
    }
}
