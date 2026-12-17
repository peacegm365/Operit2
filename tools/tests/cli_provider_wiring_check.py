"""Targeted CLI provider source wiring checks; does not build or launch a CLI."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]


def source(path):
    return (ROOT / path).read_text()


def section(text, start, end):
    return text[text.index(start):text.index(end, text.index(start) + len(start))]


def main():
    model = source("core/crates/foundation/model/src/ModelConfigData.rs")
    catalog = source("core/crates/foundation/model/src/ModelCatalog.rs")
    for provider in ("CODEX_CLI", "CLAUDE_CODE_CLI", "PI_CLI"):
        assert f'"{provider}" => Some(Self::{provider})' in model, provider
        row = re.search(rf"^{provider}\|.*$", catalog, re.M).group(0).split("|")
        assert len(row) == 12 and row[2] == "local" and row[9:] == ["", "", ""], row
    assert model.count("#[serde(default)]\n    pub cli: Option<CliProviderConfig>") == 2
    for path in (
        "core/crates/provider/services/src/chat/EnhancedAIService.rs",
        "core/crates/provider/services/tests/opencode_request_headers.rs",
        "core/crates/provider/services/tests/toolpkg_provider_cancel.rs",
        "core/crates/provider/tests/ClaudeProviderCacheTests.rs",
    ):
        assert re.search(r"apiEndpoint:[^\n]+\n\s+cli: None,", source(path)), path
    print("PASS: separate CLI identities, optional saved config, catalog rows and affected Rust fixtures")

    manager = source("core/crates/runtime/application/src/data/preferences/ModelConfigManager.rs")
    assert "cli: provider.cli.clone()" in manager
    listing = section(manager, "pub(crate) async fn getAvailableProviderModelsWithRuntime", "pub(crate) async fn availableProviderModelsLocal")
    syncing = section(manager, "pub(crate) async fn syncProviderModelsWithRuntime", "async fn fetchRemoteProviderModels")
    for boundary in (listing, syncing):
        assert "isCliProviderTypeId" in boundary and "if !toolPkgProvider && !cliProvider" in boundary
    assert ".createServiceForConfig(config)" in listing and ".get_models_list()" in listing
    assert ".getAvailableProviderModelsWithRuntime(providerId, providerRuntimeContext)" in syncing
    application = source("core/crates/runtime/application/src/core/application/OperitApplication.rs")
    for method in ("getAvailableProviderModelsWithRuntime", "syncProviderModelsWithRuntime"):
        assert f"models.{method}(&providerId, runtime)" in application, method
    resolver = source("core/crates/runtime/application/src/data/preferences/ModelSpecResolver.rs")
    assert "recognizesModels && !dynamicProvider && !cliProvider" in resolver
    assert "if self.cliProvider { false } else { toolCall }" in resolver
    print("PASS: config resolution, runtime discovery/sync and CLI text-tool defaults")

    ui = source("apps/flutter/app/lib/ui/features/settings/model/ModelSettingsPanel.dart")
    for start, end, config in (
        ("Future<void> _createProvider()", "Future<void> _openProviderDetail", "result.cliConfig"),
        ("final saveResult = result as _ProviderEditSaveResult;", "Future<void> _persistProviderProbeConfig", "saveResult.cliConfig"),
        ("core_proxy.ProviderProfile _buildDraftProfile(", "/// Probes a draft credential", "_cliConfigJson"),
        ("Future<void> _addDuplicateProvider(", "/// Shows a short message", "result.cliConfig"),
    ):
        boundary = section(ui, start, end)
        assert "_profileWithCliConfig(" in boundary and config in boundary, start
    assert "profile?.toJson()['cli']" in ui and "..['cli'] = cliConfig" in ui
    assert "_cliTerminalProfileId" in ui and "_cliExecutableController" in ui
    assert "if (_isCliProvider) _buildCliConfigFields(context)" in ui
    print("PASS: create/edit/draft/add-another-provider preserve terminal profile and executable")

    provider = source("core/crates/provider/services/src/chat/llmprovider/CliProvider.rs")
    assert '"model":self.config.modelId' in provider
    assert '"--model", &self.config.modelId' in provider
    assert "self.config.modelId.split_once('/')" in provider and '"set_model"' in provider
    assert "fn uses_text_tool_protocol(&self) -> bool { true }" in provider
    for flag in ('"isolatedDynamicTools":true', '"--tools", ""', '"--strict-mcp-config"', '"--no-tools"'):
        assert flag in provider, flag
    service = source("core/crates/provider/services/src/chat/llmprovider/AIService.rs")
    assert "normalize_text_protocol(stream, tools)" in service
    factory = source("core/crates/provider/services/src/chat/llmprovider/AIServiceFactory.rs")
    assert factory.index("ProviderServiceKind::CliProvider") < factory.index("let custom_headers =")
    print("PASS: selected model IDs reach each CLI and responses enter the existing tool decoder")

    transport = source("core/crates/provider/services/src/chat/llmprovider/CliTerminalTransport.rs")
    for term in ("impl Drop for PendingCliSession", "session.take_session_id()", "wait_until_ready().await", "READY_TIMEOUT_MILLIS", "bytes.len() > MAX_LINE_BYTES", "stty -echo -icanon", "impl Drop for CliTerminalTransport"):
        assert term in transport, term
    assert provider.index("let closed = transport.close().await;") < provider.index("result.and(closed)?;")
    assert "runUntilCancelled(deadline.run(operation))" in provider
    support = source("core/crates/runtime/application/src/services/ProviderRuntimeSupportService.rs")
    terminal_host = section(support, "fn cliTerminalHost(", "/// Records request usage")
    assert ".getContext()" in terminal_host and ".terminalHost" in terminal_host
    print("PASS: owned terminal host, bounded JSONL/startup and cancellation/close wiring")

    enhanced = source("core/crates/provider/services/src/chat/EnhancedAIService.rs")
    guards = list(re.finditer(r"ApiProviderType::isCliProviderTypeId\(&runtime.modelConfig.apiProviderTypeId\)", enhanced))
    assert len(guards) == 2
    for guard in guards:
        prefix = enhanced[max(0, guard.start() - 250):guard.start()]
        suffix = enhanced[guard.end():guard.end() + 600]
        assert "hasBudget(" in prefix
        assert suffix.index("BUDGET_UNAVAILABLE") < suffix.index("ensure_output_cap")
    print("PASS: both budgeted request paths reject CLI before admitting model output")

    build = source("core/crates/proxy/local/build.rs")
    scan = source("core/crates/proxy/scan/src/lib.rs")
    assert "../../foundation/model/src" in build and "write_dart_proxy_artifacts(" in build
    assert "model_root," in scan and "collect_serializable_type_definitions(&source_roots)" in scan
    print("PASS: Rust model source remains an input to the existing Dart proxy generator")
    print("LIMIT: source wiring only; no Rust/Dart build, code generation, Host or real CLI execution")


if __name__ == "__main__":
    main()
