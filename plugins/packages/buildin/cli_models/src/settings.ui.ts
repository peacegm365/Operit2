import type { ComposeDslContext, ComposeNode } from "../../../../types/v201/compose-dsl";
import { CLIS, type CliType, type SetupAction } from "./commands";
import { entryKey, emptyEntry, type Request, type Snapshot } from "./runtime";

interface View {
    snapshot: Snapshot | null;
    cli: CliType;
    profileId: string;
    executable: string;
    input: string;
    modelId: string;
    busy: boolean;
    error: string;
    notice: string;
}

/** Package-owned setup; terminal execution stays in the main runtime when this view closes. */
export default function Settings(ctx: ComposeDslContext): ComposeNode {
    const { UI, Modifier: M } = ctx;
    const colors = ctx.MaterialTheme.colorScheme;
    const [state, setState] = ctx.useState<View>("cli-models", {
        snapshot: null, cli: "CODEX_CLI", profileId: "", executable: "", input: "", modelId: "", busy: false, error: "", notice: "",
    });
    const live = ctx.useRef("cli-models-live", state);
    live.current = state;
    const alive = ctx.useRef("cli-models-alive", true);
    const revision = ctx.useRef("cli-models-request", 0);
    const polling = ctx.useRef("cli-models-polling", false);
    function patch(value: Partial<View>): void {
        if (!alive.current) return;
        live.current = { ...live.current, ...value };
        setState(live.current);
    }
    function choose(cli: CliType, profileId: string): void {
        const entry = live.current.snapshot?.entries[entryKey(cli, profileId)] ?? emptyEntry();
        patch({ cli, profileId, executable: entry.executable, modelId: "", input: "", error: "", notice: "" });
    }
    function accept(snapshot: Snapshot, updatePath: boolean): void {
        const view = live.current;
        const profileId = snapshot.profiles.some(profile => profile.id === view.profileId) ? view.profileId : snapshot.defaultProfileId;
        const entry = snapshot.entries[entryKey(view.cli, profileId)] ?? emptyEntry();
        patch({ snapshot, profileId, ...(updatePath || profileId !== view.profileId ? { executable: entry.executable } : {}) });
    }
    async function act(action: Request["action"], extra: Partial<Request> = {}): Promise<void> {
        if (live.current.busy) return;
        revision.current++;
        const view = live.current;
        patch({ busy: true, error: "", notice: "" });
        try {
            const snapshot = await ToolPkg.ipc.call<Request, Snapshot>("cli.settings", {
                action, cli: view.cli, profileId: view.profileId, executable: view.executable, ...extra,
            }, { targetRuntime: "main" });
            accept(snapshot, action === "state" || action === "start" || action === "poll");
            patch({ notice: snapshot.notice, ...(action === "input" ? { input: "" } : {}) });
        } catch (error) {
            patch({ error: error instanceof Error ? error.message : String(error) });
        } finally { patch({ busy: false }); }
    }
    async function poll(): Promise<void> {
        const view = live.current;
        if (polling.current || view.busy || !view.snapshot?.entries[entryKey(view.cli, view.profileId)]?.running) return;
        polling.current = true;
        const version = revision.current;
        try {
            const snapshot = await ToolPkg.ipc.call<Request, Snapshot>("cli.settings", {
                action: "poll", cli: view.cli, profileId: view.profileId,
            }, { targetRuntime: "main" });
            if (version === revision.current && live.current.cli === view.cli && live.current.profileId === view.profileId) accept(snapshot, true);
        } catch (error) {
            if (version === revision.current) patch({ error: String(error) });
        } finally { polling.current = false; }
    }
    ctx.useEffect("cli-models-load", () => {
        alive.current = true;
        void act("state");
        let stopped = false;
        let timer: ReturnType<typeof setTimeout>;
        async function tick(): Promise<void> {
            try { if (!stopped) await poll(); }
            finally { if (!stopped) timer = setTimeout(tick, 1200); }
        }
        timer = setTimeout(tick, 1200);
        return () => { stopped = true; alive.current = false; clearTimeout(timer); };
    }, []);

    const profiles = state.snapshot?.profiles ?? [];
    const selected = profiles.find(profile => profile.id === state.profileId);
    const entry = state.snapshot?.entries[entryKey(state.cli, state.profileId)] ?? emptyEntry();
    const available = selected?.available === true && !state.busy;
    const editable = available && !entry.running;
    const verified = entry.verifiedExecutable !== null && entry.verifiedExecutable === state.executable.trim();
    const definition = CLIS.find(cli => cli.id === state.cli)!;
    function button(label: string, enabled: boolean, onClick: () => Promise<void>): ComposeNode {
        return UI.OutlinedButton({ enabled, onClick }, UI.Text({ text: label, inheritStyle: true }));
    }
    function start(operation: SetupAction): Promise<void> { return act("start", { operation }); }
    function send(input: string, enter = false): Promise<void> {
        return act("input", { input, ...(enter ? { control: "enter" } : {}) });
    }
    const content: ComposeNode[] = [
        UI.Text({ text: "安装并登录后，将 CLI 添加到模型设置，即可在聊天中切换模型。操作在下面选中的终端环境中执行。", style: "bodyMedium", color: colors.onSurfaceVariant }),
        UI.DropdownMenu({ key: "cli-type", label: "CLI", text: definition.name, enabled: !state.busy, fillMaxWidth: true,
            onClick: index => { if (CLIS[index]) choose(CLIS[index].id, state.profileId); } },
            CLIS.map(cli => UI.Text({ text: cli.name, paddingVertical: 8 }))),
        UI.DropdownMenu({ key: "cli-profile", label: "终端环境", text: selected?.name ?? "请选择可用终端", enabled: !state.busy && profiles.length > 0, fillMaxWidth: true,
            onClick: index => { if (profiles[index]) choose(state.cli, profiles[index].id); } },
            profiles.map(profile => UI.Text({ text: profile.name + (profile.available ? "" : "（不可用）"), paddingVertical: 8 }))),
        UI.Text({ text: "可执行文件路径（留空使用 " + definition.executable + "）", style: "labelLarge" }),
        UI.TextField({ key: "cli-executable", value: state.executable, enabled: editable, fillMaxWidth: true,
            onValueChange: value => patch({ executable: value, notice: "" }), singleLine: true }),
        UI.Text({ text: "安装使用官方安装器和默认安装位置；检查成功后会保存实际程序路径。", style: "bodySmall", color: colors.onSurfaceVariant }),
        UI.FlowRow({ fillMaxWidth: true, spacing: 10, runSpacing: 8 }, [
            button("安装 " + definition.name, editable, () => start("install")),
            button(state.cli === "PI_CLI" ? "打开 Pi 登录" : "登录", editable, () => start("login")),
            button("检查安装", editable, () => start("check")),
        ]),
    ];
    if (state.snapshot !== null && profiles.length === 0) content.push(UI.Text({ text: "当前设备没有可用终端，请先在设置中的终端环境管理中配置。", color: colors.error }));
    if (state.busy) content.push(UI.Text({ text: "正在处理…", style: "bodySmall", color: colors.onSurfaceVariant }));
    if (entry.running || entry.output || entry.error) {
        content.push(UI.Card({ fillMaxWidth: true, containerColor: colors.surfaceContainerLow },
            UI.Column({ fillMaxWidth: true, modifier: M.padding(12), spacing: 10 }, [
                UI.Text({ text: entry.running ? "终端任务运行中" : entry.exitCode === null ? "终端任务" : "终端退出码：" + entry.exitCode, style: "titleSmall" }),
                UI.SelectionContainer({}, UI.Text({ text: entry.output || "等待终端输出…", fontFamily: "monospace", fillMaxWidth: true, fontSize: 12 })),
                ...(entry.error ? [UI.Text({ text: entry.error, color: colors.error })] : []),
                ...(entry.running ? [
                    UI.TextField({ key: "cli-input", value: state.input, onValueChange: input => patch({ input }), enabled: !state.busy, fillMaxWidth: true, singleLine: true }),
                    UI.FlowRow({ spacing: 8, runSpacing: 6 }, [
                        button("发送并回车", !state.busy, () => send(live.current.input, true)),
                        button("↑", !state.busy, () => send("\u001b[A")),
                        button("↓", !state.busy, () => send("\u001b[B")),
                        button("Esc", !state.busy, () => send("\u001b")),
                        button("Ctrl+C", !state.busy, () => send("\u0003")),
                        ...(state.cli === "PI_CLI" && entry.operation === "login" ? [button("Pi /login", !state.busy, () => send("/login", true))] : []),
                        button("停止任务", !state.busy, () => act("cancel")),
                    ]),
                ] : []),
            ])));
    }
    if (verified && !entry.running) content.push(UI.Text({ text: "安装检查通过：" + entry.verifiedExecutable, style: "bodySmall", color: colors.primary }));
    content.push(
        UI.Divider({ color: colors.outlineVariant }),
        UI.Text({ text: "模型设置", style: "titleMedium" }),
        UI.FlowRow({ fillMaxWidth: true, spacing: 10, runSpacing: 8 }, [
            button(entry.providerId ? "更新到模型设置" : "添加到模型设置", editable && verified, () => act("register")),
            button("同步模型", editable && entry.providerId !== null, () => act("sync")),
        ]),
        UI.Text({ text: state.cli === "PI_CLI" ? "Pi 手动模型 ID 使用 provider/modelId。添加后在聊天输入区的模型选择器中切换。" : "可同步模型列表，也可手动填写模型 ID。添加后在聊天输入区的模型选择器中切换。", style: "bodySmall", color: colors.onSurfaceVariant }),
        UI.TextField({ key: "cli-model-id", value: state.modelId, onValueChange: modelId => patch({ modelId }), enabled: editable, fillMaxWidth: true, singleLine: true }),
        button("手动添加模型", editable && entry.providerId !== null && state.modelId.trim().length > 0, () => act("add-model", { modelId: live.current.modelId })),
    );
    if (state.notice) content.push(UI.Text({ text: state.notice, color: colors.primary }));
    if (state.error) content.push(UI.Text({ text: state.error, color: colors.error }));
    content.push(button("刷新环境与状态", !state.busy, () => act("state")));
    return UI.ScrollArea({ key: "cli-models-page", modifier: M.fillMaxSize(), thumbVisibility: true },
        UI.Box({ contentAlignment: "topCenter", modifier: M.fillMaxWidth().padding(16) },
            UI.Column({ modifier: M.widthIn(0, 800).fillMaxWidth(), spacing: 14 }, content)));
}
