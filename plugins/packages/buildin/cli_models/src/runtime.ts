import type { TerminalCommandResultData, TerminalProfileInfoData } from "../../../../types/v201/results";
import { CLIS, buildCommand, type CliType, type SetupAction } from "./commands";

interface SavedEntry {
    executable: string;
    providerId: string | null;
    sessionId: string | null;
    operation: SetupAction | null;
}
interface Execution {
    output: string;
    exitCode: number | null;
    error: string;
    verifiedExecutable: string | null;
}
export interface Entry extends SavedEntry, Execution { running: boolean; }
export interface Snapshot {
    profiles: TerminalProfileInfoData[];
    defaultProfileId: string;
    entries: Record<string, Entry>;
    notice: string;
}
export interface Request {
    action: "state" | "save" | "start" | "poll" | "input" | "cancel" | "register" | "sync" | "add-model";
    cli?: CliType;
    profileId?: string;
    executable?: string;
    operation?: SetupAction;
    input?: string;
    control?: string;
    modelId?: string;
}
const execution = new Map<string, Execution>();
let serial: Promise<void> = Promise.resolve();

/** Isolates installed programs and owned model profiles by exact terminal environment. */
export function entryKey(cli: CliType, profileId: string): string { return JSON.stringify([cli, profileId]); }
export function emptyEntry(): Entry {
    return { executable: "", providerId: null, sessionId: null, operation: null,
        output: "", exitCode: null, error: "", verifiedExecutable: null, running: false };
}
async function config() {
    return PluginConfig.use("settings", { entries: {} as Record<string, SavedEntry> });
}
function last(key: string): Execution {
    return execution.get(key) ?? { output: "", exitCode: null, error: "", verifiedExecutable: null };
}
function bounded(output: string): string { return output.slice(-65536); }
async function model<T>(...args: string[]): Promise<T> {
    return JSON.parse(await Tools.SoftwareSettings.exec(["--json", "model", ...args])) as T;
}

/** Serializes UI actions in the plugin's main runtime, including double-clicks from two views. */
export function settingsRequest(request: Request): Promise<Snapshot> {
    const operation = serial.then(() => handle(request));
    serial = operation.then(() => {}, () => {});
    return operation;
}

async function handle(request: Request): Promise<Snapshot> {
    const settings = await config();
    const info = await Tools.System.terminal.info();
    let notice = "";
    if (request.action !== "state") {
        const cli = CLIS.find(item => item.id === request.cli);
        const profile = info.profiles.find(item => item.id === request.profileId);
        if (!cli || !profile || !profile.available) throw new Error("请选择可用的 CLI 和终端环境。");
        const key = entryKey(cli.id, profile.id);
        const entry: SavedEntry = settings.entries[key] ?? { executable: "", providerId: null, sessionId: null, operation: null };
        settings.entries = { ...settings.entries, [key]: entry };
        if (request.action === "save" || request.action === "start") {
            if (entry.sessionId !== null) throw new Error("当前终端任务尚未结束，请先完成或停止任务。");
            const executable = request.executable?.trim() ?? entry.executable;
            if (/[\0\r\n]/.test(executable)) throw new Error("可执行文件路径不能包含换行或 NUL。");
            if (executable !== entry.executable) execution.delete(key);
            entry.executable = executable;
        }
        switch (request.action) {
            case "save":
                notice = "CLI 路径已保存；检查安装后可添加到模型设置。";
                break;
            case "start": {
                const action = request.operation;
                if (action !== "install" && action !== "login" && action !== "check") throw new Error("未知 CLI 操作。");
                const command = buildCommand(cli.id, profile.terminalType, entry.executable, action);
                const receipt = await Tools.System.terminal.run({
                    sessionName: "cli-models-" + Date.now(), profileId: profile.id, command, waitMs: 0,
                });
                entry.operation = action;
                execution.set(key, { output: bounded(receipt.output), exitCode: null, error: "",
                    verifiedExecutable: action === "login" ? last(key).verifiedExecutable : null });
                entry.sessionId = receipt.sessionId;
                try {
                    settings.entries = { ...settings.entries, [key]: entry };
                    await PluginConfig.flush(settings);
                    if (!receipt.timedOut) await completed(key, entry, receipt);
                } catch (error) {
                    await Tools.System.terminal.close(receipt.sessionId);
                    entry.sessionId = null;
                    throw error;
                }
                break;
            }
            case "poll":
                if (entry.sessionId !== null) {
                    const receipt = await Tools.System.terminal.wait(entry.sessionId, 0);
                    if (receipt.timedOut) {
                        const screen = await Tools.System.terminal.screen(entry.sessionId);
                        execution.set(key, { ...last(key), output: bounded(screen.content) });
                    } else await completed(key, entry, receipt);
                }
                break;
            case "input":
                if (entry.sessionId === null) throw new Error("没有运行中的终端任务。");
                if (typeof request.input === "string") await Tools.System.terminal.input(entry.sessionId, { input: request.input });
                if (request.control !== undefined) {
                    if (request.control !== "enter") throw new Error("不支持的终端按键。");
                    await Tools.System.terminal.input(entry.sessionId, { control: "enter" });
                }
                break;
            case "cancel":
                if (entry.sessionId !== null) await Tools.System.terminal.close(entry.sessionId);
                entry.sessionId = null;
                execution.set(key, { ...last(key), exitCode: null, error: "终端任务已停止。" });
                break;
            case "register": {
                if (entry.sessionId !== null || last(key).verifiedExecutable !== entry.executable) {
                    throw new Error("请先检查当前可执行文件的安装结果。");
                }
                const inventory = await model<{ providers: { id: string; name: string; providerTypeId: string }[] }>("provider-list");
                const existing = inventory.providers.find(item => item.id === entry.providerId);
                if (existing && existing.providerTypeId !== cli.id) throw new Error("已保存的供应商类型发生变化，请在模型设置中处理。");
                if (!existing) {
                    const base = cli.name + " · " + profile.name;
                    let name = base, suffix = 2;
                    while (inventory.providers.some(item => item.name === name)) name = base + " " + suffix++;
                    const created = await model<{ providerId: string }>("provider-create", name, cli.id, "");
                    entry.providerId = created.providerId;
                    // Keep the created identity if a subsequent configuration write needs retrying.
                    settings.entries = { ...settings.entries, [key]: entry };
                    await PluginConfig.flush(settings);
                }
                await model("provider-set", entry.providerId!, "cli", JSON.stringify({ terminalProfileId: profile.id, executable: entry.executable }));
                notice = "已添加到模型设置。同步模型或手动添加模型后，可在聊天中选择。";
                break;
            }
            case "sync":
                if (entry.sessionId !== null) throw new Error("请先完成当前终端任务。");
                if (!entry.providerId) throw new Error("请先添加到模型设置。");
                await model("provider-model-sync", entry.providerId);
                notice = "模型已同步，可在聊天模型选择器中选择。";
                break;
            case "add-model":
                if (entry.sessionId !== null) throw new Error("请先完成当前终端任务。");
                if (!entry.providerId || !request.modelId?.trim()) throw new Error("请选择已添加的供应商并填写模型 ID。");
                await model("provider-model-create", entry.providerId, request.modelId.trim());
                notice = "模型已添加，可在聊天模型选择器中选择。";
                break;
            default:
                throw new Error("未知 CLI 插件请求。");
        }
        // Reassign nested state so PluginConfig observes every edit before acknowledging it.
        settings.entries = { ...settings.entries, [key]: entry };
        await PluginConfig.flush(settings);
    }
    const entries: Record<string, Entry> = {};
    for (const [key, saved] of Object.entries(settings.entries)) {
        entries[key] = { ...saved, ...last(key), running: saved.sessionId !== null };
    }
    return { profiles: info.profiles, defaultProfileId: info.defaultProfileId, entries, notice };
}

/** Accepts real completion receipts; log text or an observation timeout never means success. */
async function completed(key: string, entry: SavedEntry, receipt: TerminalCommandResultData): Promise<void> {
    const previous = last(key);
    const result: Execution = { ...previous, output: bounded(receipt.output), exitCode: receipt.exitCode, error: "" };
    if (receipt.exitCode !== 0) result.error = "终端命令失败，退出码 " + receipt.exitCode + "。";
    if (receipt.exitCode === 0 && (entry.operation === "check" || entry.operation === "install")) {
        const path = /^__OPERIT_CLI_PATH__(.+)\r?$/m.exec(receipt.output)?.[1].trim();
        if (path) {
            entry.executable = path;
            result.verifiedExecutable = path;
        } else {
            result.verifiedExecutable = null;
            result.error = "命令已退出，但没有可执行文件检查回执；请重新检查安装。";
        }
    }
    execution.set(key, result);
    await Tools.System.terminal.close(receipt.sessionId);
    entry.sessionId = null;
}
