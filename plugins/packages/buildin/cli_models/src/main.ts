import Settings from "./settings.ui.js";
import { settingsRequest } from "./runtime";

ToolPkg.ipc.on("cli.settings", settingsRequest);
export { settingsRequest } from "./runtime";

/** Exposes CLI installation from the package detail page and the existing toolbox. */
export function registerToolPkg(): boolean {
    ToolPkg.registerToolboxUiModule({
        id: "setup", runtime: "compose_dsl", screen: Settings,
        title: { zh: "CLI 安装与模型配置", en: "CLI installation and models" }, keepAlive: true,
    });
    return true;
}
