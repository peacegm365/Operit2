#!/usr/bin/env python3
"""Real Git argv contracts plus source wiring; does not execute TypeScript or native hooks."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
PACKAGE = ROOT / "plugins/packages/buildin/coding_suite"
source = (PACKAGE / "src/git.ts").read_text()
commands = json.loads(re.search(r"export const GIT_COMMANDS = (\{[\s\S]*?\n\});", source).group(1))
tools = (PACKAGE / "src/git-tools.ts").read_text()
metadata = json.loads(re.search(r"/\* METADATA\s+([\s\S]*?)\*/", tools).group(1))
expected = {"git_status", "git_diff", "git_log", "git_init", "git_commit"}
assert {tool["name"] for tool in metadata["tools"]} == expected
assert all("export async function " + name + "(" in tools for name in expected)
assert all(parameter["name"] not in {"author", "chatId", "participantId"} for tool in metadata["tools"] for parameter in tool["parameters"])
manifest = json.loads((PACKAGE / "manifest.json").read_text())
assert {"id": "coding_git", "entry": "dist/git-tools.js", "enabled_by_default": True} in manifest["subpackages"]
assert '"git-tools"' in (PACKAGE / "scripts/build.mjs").read_text()
main = (PACKAGE / "src/main.ts").read_text()
assert 'ToolPkg.ipc.on("coding.git", gitRequest)' in main
assert 'function: onCodingGitTool' in main and 'function: onCodingGitFinish' in main
assert '[GIT_POLICY]' in (PACKAGE / "src/prompt.ts").read_text()
assert 'getChatId()' in source and 'getCallerParticipantId()' in source
assert 'await nativeChat(' in source and 'chat.parentChatId ? "Operit 子代理" : "Operit 主代理"' in source
assert 'expectedVersion: null' in source and 'expectedVersion: saved.version' in source
assert all(code in source for code in ['GIT_DIRTY_BASELINE', 'GIT_AGENT_BUSY', 'GIT_COMMIT_REQUIRED', 'GIT_ATTRIBUTION_REQUIRED'])
assert 'subagents:report_handoff$' in source and 'value.sender !== "ai"' in source and 'event.eventName !== "before_persist"' in source
assert 'inputPaths.map(path => relative(path, "file path"))' in source
assert 'List individual files rather than directories' in source
writes = re.search(r'const WRITE_TOOLS = /(.+?)/;', source).group(1)
for name in ['write_file', 'edit_file', 'execute_in_terminal_session', 'execute_in_terminal_session_streaming', 'execute_hidden_terminal_command', 'input_in_terminal_session']:
    assert re.fullmatch(writes.removeprefix('^').removesuffix('$'), name), name
context = (ROOT / "plugins/packages/external/subagents/src/context.ts").read_text()
assert 'if (isCodingGitInternal(event)) return;' in context
assert context.split('function isCodingGitInternal(', 1)[1] == source.split('function isCodingGitInternal(', 1)[1]
assert '../../../shared/git-invocation' not in context
policy = (ROOT / "plugins/packages/external/subagents/src/collaboration.ts").read_text()
assert '"coding_git:git_status"' in policy and '"coding_git:git_diff"' in policy and '"coding_git:git_log"' in policy
bridge = (ROOT / "core/crates/runtime/application/src/plugins/toolpkg/ToolPkgToolLifecycleBridge.rs").read_text()
assert 'invocation.requirePluginOwner().ok()' in bridge and 'value["invokingPackage"] = Value::String(owner)' in bridge
for version in ['v200', 'v201']:
    assert 'invokingPackage?: string' in (ROOT / f"plugins/types/{version}/toolpkg.d.ts").read_text()
print("PASS built-in tools, fixed policy, native identity, write/finish/handoff hooks and nested-call wiring (source only)")

with tempfile.TemporaryDirectory(prefix="operit-coding-git-") as temporary:
    repository = Path(temporary)
    env = {key: value for key, value in os.environ.items() if not key.startswith('GIT_')}
    env.update(GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull, GIT_TERMINAL_PROMPT='0')

    def git(arguments):
        result = subprocess.run(['git', '--no-optional-locks', '--literal-pathspecs', '-C', str(repository), *arguments],
                                capture_output=True, env=env, timeout=15)
        assert result.returncode == 0, (arguments, result.stderr.decode(errors='replace'))
        return result.stdout.decode()

    git(['init', '-q'])
    assert subprocess.run(['git', '-C', str(repository), *commands['head']], capture_output=True, env=env, timeout=15).returncode == 1
    for name in ['main.py', 'child.py', 'removed.py', 'user.py']:
        (repository / name).write_text('original\n')
    git([*commands['stage'], 'main.py', 'child.py', 'removed.py', 'user.py'])
    git(['-c', 'user.name=Fixture', '-c', 'user.email=fixture@operit.invalid', 'commit', '-qm', 'baseline'])
    config = (repository / '.git/config').read_bytes()
    (repository / 'user.py').write_text('user pending\n')
    git([*commands['stage'], 'user.py'])
    previous = git(commands['head']).strip()
    identities = []
    for chat, parent, participant, paths in [('main-chat', None, None, ['main.py']),
                                            ('child-chat', 'main-chat', 'model:child', ['child.py', 'new.py', 'removed.py'])]:
        for name in paths:
            if name == 'removed.py':
                (repository / name).unlink()
            else:
                (repository / name).write_text(chat + '\n')
        key = json.dumps([chat, participant or 'model:chat'], separators=(',', ':'))
        name = ('Operit 子代理' if parent else 'Operit 主代理') + ' Test [' + chat + ']' + (' / ' + participant if participant else '')
        email = 'agent-' + hashlib.sha256(key.encode()).hexdigest() + '@operit.invalid'
        body = ('Change selected files\n\nOperit-Agent: ' + name + '\nOperit-Chat-Id: ' + chat
                + '\nOperit-Parent-Chat-Id: ' + (parent or 'none') + '\nOperit-Participant-Id: ' + (participant or 'model:chat'))
        git([*commands['stage'], *paths])
        options = [item for field in ['user', 'author', 'committer'] for item in ['-c', field + '.name=' + name, '-c', field + '.email=' + email]]
        git([*options, *commands['commit'], '--author=' + name + ' <' + email + '>', '-m', body, '--', *paths])
        record = git(commands['identity']).split('\0')
        assert re.fullmatch('[a-f0-9]{40,64}', record[0]) and record[0] != previous
        assert record[1:5] == [name, email, name, email]
        assert record[5].rstrip() == body
        changed = set(git(['diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD']).splitlines())
        assert changed == set(paths), changed
        assert git(['diff', '--cached', '--name-only']).splitlines() == ['user.py']
        assert (repository / 'user.py').read_text() == 'user pending\n'
        identities.append((name, email))
        previous = record[0]
    assert identities[0] != identities[1]
    assert (repository / '.git/config').read_bytes() == config
    assert 'user.py\0' in git(commands['status'])
print("PASS real Git: distinct main/child author and committer, trailers, explicit new/modified/deleted files, unrelated staged user file and config preserved")
print("LIMIT TypeScript, native hook enforcement and plugin execution were not run")
