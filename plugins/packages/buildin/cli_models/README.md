# CLI 模型插件

ToolPkg ID：`com.operit.cli_models`，API `2.0.1`，默认不启用。

用户从包管理安装并启用本插件，再打开插件详情中的“CLI 安装与模型配置”。插件提供 Codex CLI、Claude Code CLI、Pi CLI 的终端安装、登录、安装检查和模型配置入口。模型调用继续使用 Core 的原生 CLI 适配器。

## 使用

1. 在包管理中安装、启用“CLI 模型”，打开“CLI 安装与模型配置”。
2. 选择 CLI 和实际执行它的终端环境，例如某个 Chroot、PRoot、Termux 或桌面终端配置。
3. 点击“安装”。插件在所选环境运行对应官方安装器；输出与交互输入显示在同一页面。只有命令真实退出且 `--version` 检查成功，才记录安装检查通过。
4. 点击“登录”。Codex 使用设备码登录；Claude 打开 CLI 的登录流程；Pi 启动后可点击“Pi /login”，在终端中选择供应商并登录。可复制终端输出中的链接到浏览器完成授权。
5. 点击“检查安装”，再点击“添加到模型设置”。插件保存实际检测到的可执行路径和终端 ID。
6. 点击“同步模型”，或手动添加模型 ID。Pi 手动 ID 使用 `provider/modelId`。随后使用聊天输入区现有的模型选择器切换供应商与模型。

可执行文件路径留空时使用 `codex`、`claude` 或 `pi`；已经手动安装的用户也可直接填写路径并检查。安装器使用官方默认位置，自定义路径用于检查和调用。

终端日志只保留在当前运行时内存，不写入插件配置。配置保留终端与程序路径、插件创建的供应商 ID 和未结束的终端任务 ID。关闭配置页面后，已经启动的任务可继续运行；重新打开可查看，或点击“停止任务”关闭对应会话。登录命令退出不等于插件已验证供应商账号状态，模型列表与连接测试仍由 CLI 返回真实结果。

停用或卸载插件沿用包管理流程，不自动删除终端内的 CLI、账号登录状态或已有模型配置。

## 构建

本目录沿用仓库的 script-managed ToolPkg 流程。`package.json` 的 `pack:toolpkg` 先执行 TypeScript 检查，再将主入口、Compose UI、可编辑源码、锁文件和资源打包到 `dist/cli_models.toolpkg`。`plugins/tools/sync_plugin_packages.py` 自动发现该包并将产物同步至内置包资源，用户无需另配一条构建链。

按用户要求，助手不运行依赖安装、TypeScript/Rust/Flutter 构建或真实 CLI。当前交付的是源码与构建接线；ToolPkg 产物、安装启用和界面交互需在用户统一构建后验证。

## 官方安装来源

- Codex：[仓库安装说明](https://github.com/openai/codex)，安装器 `https://chatgpt.com/codex/install.sh` / `install.ps1`。
- Claude Code：[安装说明](https://code.claude.com/docs/en/setup)，安装器 `https://claude.ai/install.sh` / `install.ps1`。
- Pi：[仓库安装说明](https://github.com/earendil-works/pi)，安装器 `https://pi.dev/install.sh` / `install.ps1`；安装器可按其交互流程补齐 Node.js。

支持当前原生 CLI 通道已有的 POSIX shell 与 PowerShell。PowerShell/ConPTY 与实际下载、账号授权未经本轮实机验证。受 Token 预算限制的委派仍沿用 Core 的 `BUDGET_UNAVAILABLE` 行为。
