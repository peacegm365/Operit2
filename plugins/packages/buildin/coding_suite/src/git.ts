import { nativeChat } from "../../../shared/host-state";
import type { Storage } from "../../../../types/v201/storage";

export const GIT_POLICY = `Git 提交规则（编程套件固定规则，适用于主代理和所有子代理）：
修改代码前先用 coding_git.git_status 选择实际仓库并检查已有改动；没有仓库时用 git_init。先保留用户未提交的文件，不把它们混进自己的提交。
代码修改与必要检查完成后，必须由实际修改的代理调用 coding_git.git_commit，显式列出自己的文件并说明修改目的。子代理提交自己的修改，再 report_handoff；主代理只提交自己整合产生的修改。禁止用另一个代理的身份代交，禁止用终端 git commit 绕过内置的身份记录。
提交作者与提交者由原生会话确定，提交正文记录主代理/子代理、完整 chatId、parentChatId、participantId。不要改全局 Git 配置，不要 git add . 或 git add -A 混入用户文件，不要自动 push。
没有代码变化就不创建空提交。Git 失败、用户已有未提交改动或仓库被其他代理占用时，保留文件并明确说明；有本代理未提交代码时不得声称交付完成。`;

/** Shared literal argv are also used by the small real-Git contract check. */
export const GIT_COMMANDS = {
    "status": ["status", "--porcelain=v1", "--untracked-files=all", "-z"],
    "head": ["rev-parse", "--verify", "--quiet", "HEAD"],
    "root": ["rev-parse", "--absolute-git-dir"],
    "stage": ["add", "--"],
    "commit": ["commit", "--only"],
    "identity": ["log", "-1", "--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B"]
};

interface Actor {
    key: string; chatId: string; participantId: string | null; parentChatId: string | null;
    workspaceId: string; name: string; email: string;
}
interface Session { workspaceId: string; directory: string; root: string; }
interface Lease extends Session { actorKey: string; chatId: string; participantId: string | null; head: string | null; }
interface Request { action: "status" | "diff" | "log" | "init" | "commit" | "before_write" | "finish"; chatId: string; participantId: string | null; directory?: string; paths?: string[]; message?: string; }
interface Output { exitCode: number | null; stdout: string; stderr: string; }
let database: Promise<Storage.ObjectDatabase> | undefined;
function open(): Promise<Storage.ObjectDatabase> {
    return database ??= Tools.Storage.objects.open({ path: ToolPkg.getSpaceDataDir() + "/coding-git.sqlite" }).catch(error => { database = undefined; throw error; });
}
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.then(() => {}, () => {});
    return result;
}
function text(value: unknown, name: string): string {
    if (typeof value !== "string" || !value.trim() || /[\0\r\n]/.test(value)) throw new Error("Invalid " + name);
    return value;
}
function relative(value: string, name: string): string {
    text(value, name);
    if (/^(?:[\\/]|[A-Za-z]:)/.test(value) || value.split(/[\\/]/).some(part => part === ".." || part.toLowerCase() === ".git")) throw new Error(name + " must stay inside the selected workspace repository");
    return value.replace(/\\/g, "/").split("/").filter(part => part !== "" && part !== ".").join("/") || ".";
}
function objectId(value: string): string {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)) throw new Error("Git returned an invalid object ID");
    return value;
}
async function actor(request: Pick<Request, "chatId" | "participantId">): Promise<Actor> {
    const chat = await nativeChat(text(request.chatId, "native chatId"));
    if (!chat.workspaceId) throw new Error("GIT_WORKSPACE_REQUIRED: bind a real project workspace before modifying code");
    const participantId = request.participantId === null ? null : text(request.participantId, "native participantId");
    const key = JSON.stringify([chat.id, participantId ?? "model:chat"]);
    const id = CryptoJS.SHA256(key).toString();
    const label = chat.parentChatId ? "Operit 子代理" : "Operit 主代理";
    const title = chat.title.replace(/[<>\r\n\0]/g, " ").trim().slice(0, 80);
    return { key, chatId: chat.id, participantId, parentChatId: chat.parentChatId ?? null, workspaceId: chat.workspaceId,
        name: label + (title ? " " + title : "") + " [" + chat.id + "]" + (participantId ? " / " + participantId.replace(/[<>\r\n\0]/g, " ") : ""),
        email: "agent-" + id + "@operit.invalid" };
}
async function run(who: Actor, directory: string, args: string[], allowUnborn = false): Promise<string> {
    const raw = await Tools.SoftwareSettings.exec(["--json", "workspace", "exec", who.workspaceId, "git", "--no-optional-locks", "--literal-pathspecs", "-C", directory, ...args]);
    const value = JSON.parse(raw) as Output;
    if (value === null || typeof value !== "object" || typeof value.stdout !== "string" || typeof value.stderr !== "string") throw new Error("Invalid native Git command receipt");
    if (value.exitCode !== 0 && !(allowUnborn && value.exitCode === 1)) throw new Error("Git failed (" + value.exitCode + "): " + value.stderr.trim());
    return value.stdout;
}
async function head(who: Actor, directory: string): Promise<string | null> {
    const value = (await run(who, directory, GIT_COMMANDS.head, true)).trim();
    return value === "" ? null : objectId(value);
}
async function session(who: Actor, directory?: string): Promise<Session> {
    if (directory !== undefined) {
        const selected = relative(directory, "directory");
        const root = (await run(who, selected, GIT_COMMANDS.root)).trim();
        return { workspaceId: who.workspaceId, directory: selected, root: text(root, "Git directory") };
    }
    const saved = await (await open()).collection<Session>("sessions").get(who.key);
    if (saved === null) return session(who, ".");
    if (saved.value.workspaceId !== who.workspaceId) throw new Error("GIT_WORKSPACE_CHANGED: call git_status for the new project");
    const root = (await run(who, saved.value.directory, GIT_COMMANDS.root)).trim();
    if (root !== saved.value.root) throw new Error("GIT_REPOSITORY_CHANGED: call git_status again");
    return saved.value;
}
function leaseKey(selected: Session): string { return selected.root; }
async function acquire(who: Actor, selected: Session): Promise<void> {
    const db = await open(), key = leaseKey(selected), saved = await db.collection<Lease>("leases").get(key);
    if (saved !== null) {
        if (saved.value.actorKey !== who.key) throw new Error("GIT_AGENT_BUSY: repository has uncommitted work owned by " + saved.value.chatId);
        if (await head(who, selected.directory) !== saved.value.head) throw new Error("GIT_HEAD_CHANGED: reconcile the repository before retrying; no files were discarded");
        return;
    }
    if (await run(who, selected.directory, GIT_COMMANDS.status) !== "") throw new Error("GIT_DIRTY_BASELINE: preserve and commit existing changes before allowing an agent to edit this repository");
    const value: Lease = { ...selected, actorKey: who.key, chatId: who.chatId, participantId: who.participantId, head: await head(who, selected.directory) };
    await db.commit([{ op: "put", collection: "leases", key, value: value as unknown as Storage.Value, expectedVersion: null }]);
}
async function release(who: Actor, selected: Session): Promise<void> {
    const db = await open(), key = leaseKey(selected), saved = await db.collection<Lease>("leases").get(key);
    if (saved === null) return;
    if (saved.value.actorKey !== who.key) throw new Error("GIT_AGENT_BUSY: another agent owns this change");
    await db.commit([{ op: "delete", collection: "leases", key, expectedVersion: saved.version }]);
}
/** Serializes repository ownership and commits in the retained package runtime; CAS persists ownership across restarts. */
export function gitRequest(request: Request): Promise<unknown> {
    return serial(async () => {
        const db = await open();
        if (request.action === "finish" && await db.collection<Session>("sessions").get(JSON.stringify([text(request.chatId, "native chatId"), request.participantId ?? "model:chat"])) === null) return null;
        const who = await actor(request);
        if (request.action === "init") {
            const directory = relative(request.directory ?? ".", "directory");
            await run(who, directory, ["init"]);
        }
        if (request.action === "finish") {
            const saved = await db.collection<Session>("sessions").get(who.key);
            if (saved === null || saved.value.workspaceId !== who.workspaceId) return null;
            const selected = await session(who), lease = await db.collection<Lease>("leases").get(leaseKey(selected));
            if (lease?.value.actorKey !== who.key) return null;
            if (await run(who, selected.directory, GIT_COMMANDS.status) !== "") throw new Error("GIT_COMMIT_REQUIRED: call coding_git.git_commit for this agent's code changes before finishing");
            if (await head(who, selected.directory) !== lease.value.head) throw new Error("GIT_ATTRIBUTION_REQUIRED: use coding_git.git_commit rather than an unverified terminal commit");
            await release(who, selected); return null;
        }
        const selected = await session(who, request.directory);
        const key = leaseKey(selected), lease = await db.collection<Lease>("leases").get(key);
        if (request.action === "before_write") {
            await acquire(who, selected);
            const old = await db.collection<Session>("sessions").get(who.key);
            await db.commit([{ op: "put", collection: "sessions", key: who.key, value: selected as unknown as Storage.Value, expectedVersion: old?.version ?? null }]);
            return null;
        }
        if (request.action === "status" || request.action === "init") {
            const old = await db.collection<Session>("sessions").get(who.key);
            if (old !== null && leaseKey(old.value) !== key) {
                const pending = await db.collection<Lease>("leases").get(leaseKey(old.value));
                if (pending?.value.actorKey === who.key) throw new Error("GIT_COMMIT_REQUIRED: finish the previous repository before switching");
            }
            await db.commit([{ op: "put", collection: "sessions", key: who.key, value: selected as unknown as Storage.Value, expectedVersion: old?.version ?? null }]);
            return { directory: selected.directory, head: await head(who, selected.directory), porcelain: await run(who, selected.directory, GIT_COMMANDS.status),
                actor: { name: who.name, email: who.email, chatId: who.chatId, parentChatId: who.parentChatId, participantId: who.participantId }, pendingAgent: lease?.value.chatId ?? null };
        }
        if (request.action === "log") return { log: await run(who, selected.directory, ["log", "-10", "--format=%h %an <%ae>%n%B"]) };
        const inputPaths = request.paths ?? [];
        if (!Array.isArray(inputPaths) || inputPaths.some(path => typeof path !== "string")) throw new Error("paths must be a filename array");
        const paths = inputPaths.map(path => relative(path, "file path"));
        if (paths.some(path => path === ".")) throw new Error("List individual files; whole-directory staging is not allowed");
        if (request.action === "diff") {
            const revision = await head(who, selected.directory);
            return { diff: await run(who, selected.directory, ["diff", "--no-ext-diff", "--no-textconv", ...(revision === null ? ["--cached"] : ["HEAD"]), "--", ...paths]) };
        }
        if (request.action !== "commit") throw new Error("Unknown Git action");
        if (!paths.length || new Set(paths).size !== paths.length) throw new Error("git_commit requires an explicit list of unique filenames");
        const message = text(request.message, "commit message");
        if (lease !== null && lease.value.actorKey !== who.key) throw new Error("GIT_AGENT_BUSY: only the agent that changed the code can commit it");
        if (lease !== null && await head(who, selected.directory) !== lease.value.head) throw new Error("GIT_HEAD_CHANGED: keep current files and reconcile before committing");
        const listed = (await run(who, selected.directory, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", ...paths])).split("\0").filter(Boolean);
        if (paths.some(path => listed.some(file => file.startsWith(path.replace(/\\/g, "/") + "/")))) throw new Error("List individual files rather than directories");
        const before = await head(who, selected.directory);
        await run(who, selected.directory, [...GIT_COMMANDS.stage, ...paths]);
        const body = message + "\n\nOperit-Agent: " + who.name + "\nOperit-Chat-Id: " + who.chatId + "\nOperit-Parent-Chat-Id: " + (who.parentChatId ?? "none") + "\nOperit-Participant-Id: " + (who.participantId ?? "model:chat");
        await run(who, selected.directory, ["-c", "user.name=" + who.name, "-c", "user.email=" + who.email,
            "-c", "author.name=" + who.name, "-c", "author.email=" + who.email, "-c", "committer.name=" + who.name, "-c", "committer.email=" + who.email,
            ...GIT_COMMANDS.commit, "--author=" + who.name + " <" + who.email + ">", "-m", body, "--", ...paths]);
        const record = (await run(who, selected.directory, GIT_COMMANDS.identity)).split("\0");
        const commit = objectId(record[0]);
        if (commit === before || record[1] !== who.name || record[2] !== who.email || record[3] !== who.name || record[4] !== who.email || !record[5]?.includes("Operit-Chat-Id: " + who.chatId)) throw new Error("Git commit identity was not confirmed");
        const clean = await run(who, selected.directory, GIT_COMMANDS.status) === "";
        if (lease !== null) {
            if (clean) await release(who, selected);
            else await db.commit([{ op: "put", collection: "leases", key, value: { ...lease.value, head: commit } as unknown as Storage.Value, expectedVersion: lease.version }]);
        }
        return { commit, author: who.name, email: who.email, chatId: who.chatId, parentChatId: who.parentChatId, participantId: who.participantId, clean };
    });
}

/** Built-in tools capture native identity; callers cannot supply author names or a different chat. */
export function nativeGitRequest(action: Request["action"], input: Pick<Request, "directory" | "paths" | "message"> = {}): Promise<unknown> {
    return ToolPkg.ipc.call("coding.git", { ...input, action, chatId: text(getChatId(), "authenticated chatId"), participantId: getCallerParticipantId() ?? null }, { targetRuntime: "main" });
}
const WRITE_TOOLS = /^(?:write_file(?:_binary)?|create_file|apply_file|edit_file|delete_file|move_file|copy_file|make_directory|download_file|execute_cli_command|execute_shell|create_terminal_session|execute_in_terminal_session(?:_streaming)?|execute_hidden_terminal_command|input_in_terminal_session)$/;
/** Shell/package executors are opaque; they must enter an attributed Git batch as well. */
export async function onCodingGitTool(event: ToolPkg.ToolLifecycleHookEvent): Promise<ToolPkg.ToolLifecycleHookObjectResult | void> {
    if (event.eventName !== "tool_call_intercept") return;
    const context = event.eventPayload.runtimeContext;
    if (!context?.chatId) return;
    let name = event.eventPayload.toolName;
    if (name === "package_proxy") name = event.eventPayload.parameters?.tool_name ?? name;
    // The nested transport uses the same native actor as the already-authorized public tool.
    if (isCodingGitInternal(event)) return;
    if (/^(?:com\.operit\.subagents\/)?subagents:report_handoff$/.test(name)) {
        await ToolPkg.ipc.call("coding.git", { action: "finish", chatId: context.chatId, participantId: context.participantId ?? null }, { targetRuntime: "main" });
        return;
    }
    if (!WRITE_TOOLS.test(name) && !/(?:^|\/)super_admin:(?:terminal|terminal_open|input|bash|zsh|shell|powershell)$/.test(name)
        && !/(?:^|\/)MT_MCP:.*(?:write|patch|replace|delete|move|copy|extract|build)/i.test(name)) return;
    if (event.containerPackageName !== "com.operit.coding_suite" || context.extensionOwner !== event.containerPackageName) throw new Error("Invalid coding Git policy owner");
    await ToolPkg.ipc.call("coding.git", { action: "before_write", chatId: context.chatId, participantId: context.participantId }, { targetRuntime: "main" });
}
/** The awaited persistence boundary refuses delivery while the same native actor still owns uncommitted edits. */
export async function onCodingGitFinish(event: ToolPkg.MessageTransformHookEvent): Promise<null> {
    const value = event.eventPayload;
    if (event.eventName !== "before_persist" || value.sender !== "ai" || value.kind !== "markdown" || value.isEdit || value.depth !== 0) return null;
    // No workspace is valid for ordinary conversations; only an existing editing session requires Git verification.
    const saved = await (await open()).collection<Session>("sessions").get(JSON.stringify([value.chatId, value.participantId ?? "model:chat"]));
    if (saved !== null) await ToolPkg.ipc.call("coding.git", { action: "finish", chatId: value.chatId, participantId: value.participantId ?? null }, { targetRuntime: "main" });
    return null;
}

/** Recognizes only the built-in Git implementation's native-authenticated nested transports.
 * The public Git tool has already passed policy; hook-owned status reads have no side effects.
 */
function isCodingGitInternal(event: ToolPkg.ToolLifecycleHookEvent): boolean {
  const payload = event.eventPayload, context = payload.runtimeContext;
  if (context?.invokingPackage !== "com.operit.coding_suite") return false;
  const parameters = payload.parameters ?? {};
  try {
    if (payload.toolName === "execute_cli_command") {
      const args = JSON.parse(parameters.args ?? "null");
      return Array.isArray(args) && args.every(value => typeof value === "string")
        && args[0] === "--json" && args[1] === "workspace" && args[2] === "exec" && !!args[3]
        && args[4] === "git" && args[5] === "--no-optional-locks" && args[6] === "--literal-pathspecs"
        && args[7] === "-C" && !!args[8]
        && ["status", "rev-parse", "diff", "log", "ls-files", "add", "init", "-c"].includes(args[9]);
    }
    if (payload.toolName === "list_chats") {
      const chats = JSON.parse(parameters.chat_ids ?? "null");
      return Array.isArray(chats) && chats.length === 1 && chats[0] === context.chatId && parameters.limit === "1";
    }
  } catch { return false; }
  return false;
}
