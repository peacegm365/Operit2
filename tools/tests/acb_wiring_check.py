"""Checks declared ACB source/package wiring without compiling or running plugins."""
from pathlib import Path
import ast
import json
import re

ROOT = Path(__file__).resolve().parents[2]
PACKAGES = ROOT / "plugins/packages"


def imports_exist(path):
    source = path.read_text()
    for target in re.findall(r'(?:from\s+|import\s*)[\"\'](\.[^\"\']+)[\"\']', source):
        resolved = path.parent / target
        candidates = [resolved, resolved.with_suffix(".ts") if resolved.suffix == ".js" else Path(str(resolved) + ".ts"), resolved / "index.ts", Path(str(resolved) + ".d.ts")]
        assert any(item.is_file() for item in candidates), f"Unresolved relative import: {path.relative_to(ROOT)} -> {target}"


def main():
    for name in ("coding_suite", "character_cards"):
        package = PACKAGES / "buildin" / name
        manifest = json.loads((package / "manifest.json").read_text())
        entries = {item["id"]: item["entry"] for item in manifest["subpackages"]}
        for tool, entry in (("context_management", "context-tools"), ("collaboration", "collaboration-tools")):
            assert entries[tool] == f"dist/{entry}.js"
            source = (package / f"src/{entry}.ts").read_text()
            metadata = json.loads(re.search(r"/\* METADATA\s*(.*?)\*/", source, re.S).group(1))
            shared = PACKAGES / ("shared/context/tools.ts" if tool == "context_management" else "shared/collaboration/tools.ts")
            shared_source = shared.read_text()
            declared = [item["name"] for item in metadata["tools"]]
            exports = re.findall(r"export (?:async )?function (\w+)\(", shared_source)
            assert metadata["name"] == tool and len(declared) == len(set(declared))
            assert set(declared) == set(exports), (name, tool, "metadata/export mismatch")
            assert metadata == json.loads(re.search(r"/\* METADATA\s*(.*?)\*/", shared_source, re.S).group(1))
            imports_exist(package / f"src/{entry}.ts")
        main_source = (package / "src/main.ts").read_text()
        for route in ("acb-context", "acb-collaboration", "acb-controls"):
            entry = package / f"src/ui/{route}/index.ui.ts"
            assert entry.is_file() and f'"./ui/{route}/index.ui.js"' in main_source
            imports_exist(entry)
        script = (package / "scripts/build.mjs").read_text()
        assert '"./ui/*/index.ui.js"' in script
        if name == "character_cards":
            assert len(list((package / "src/ui").rglob("*.ui.ts"))) == 12
            assert "buildAcbToolsScripts" in script
        else:
            assert '.endsWith(".ui.ts")' in script and '"context-tools", "collaboration-tools"' in script
        print("PASS:", name, "declares exact tool metadata/exports and independent Compose entry sources")
    for area in ("context", "collaboration", "memory"):
        for source in (PACKAGES / "shared" / area).glob("*.ts"):
            imports_exist(source)
    imports_exist(PACKAGES / "shared/host-state.ts")
    print("PASS: new shared ACB modules resolve their relative source imports")
    app = (ROOT / "core/crates/persistence/store/src/db/AppDatabase.rs").read_text()
    assert "DATABASE_VERSION: i32 = 35" in app and "34 => MIGRATION_34_35(self)?" in app
    assert app.count('include_str!("context_source_revisions.sql")') == 2
    sdk = (ROOT / "core/crates/plugin/sdk/src/js_sdk/results.rs").read_text()
    types = (ROOT / "plugins/types/v201/results.d.ts").read_text()
    chat_tool = (ROOT / "core/crates/tool/services/src/tools/defaultTool/standard/StandardChatManagerTool.rs").read_text()
    for field in ("sourceRevision", "workspaceId", "group", "parentChatId"):
        assert field in sdk and field in types and field in chat_tool
    print("PASS: schema migration and native chat identity fields are declared through SDK/tool sources")
    sync = (ROOT / "plugins/tools/sync_plugin_packages.py").read_text()
    ast.parse(sync)
    signature = sync[sync.index("def _script_prebuild_signature("):sync.index("def _script_output_signature(")]
    assert '{"coding_suite", "character_cards"}' in signature and '"shared"' in signature
    print("PASS: both package cache signatures include shared TypeScript source inputs")
    print("SCOPE: declarations/imports only; no TypeScript/Rust compilation, package build or runtime acceptance")


if __name__ == "__main__":
    main()
