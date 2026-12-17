# 终端 CLI 模型提供商

这次接入把安装在所选终端中的 Codex、Claude Code、Pi 作为 Operit2 的模型后端。供应商和模型仍由原有模型设置、功能绑定和聊天模型选择保存；没有增加第二套聊天或模型配置库。

Pi 本身是终端程序。它内置的 Codex 支持主要使用订阅 OAuth 和 Responses API，并非启动 Codex CLI。Operit2 已有 `OPENAI_CODEX` OAuth 提供商；新增 `CODEX_CLI`、`CLAUDE_CODE_CLI`、`PI_CLI` 使用独立身份，分别调用实际终端程序。

## 使用入口

安装入口由包管理中的 **CLI 模型** ToolPkg 插件（`com.operit.cli_models`）提供，默认不启用。安装并启用插件后，在插件详情打开“CLI 安装与模型配置”：选择 Codex、Claude 或 Pi 和终端环境，依次进行安装、登录、检查，再添加到模型设置并同步或手动添加模型。安装器、终端输出和交互输入均由插件调用现有 Host API，不在模型设置页新增一套安装服务。详见 [插件使用说明](../plugins/packages/buildin/cli_models/README.md)。

模型设置仍可直接添加 Codex CLI、Claude Code CLI 或 Pi CLI，选择终端环境，并填写已安装程序的路径。空路径使用 `codex`、`claude` 或 `pi`，空终端选项使用当前 CoreNode 的默认终端。插件检查成功后会保存检测到的实际程序路径，避免依赖安装器修改当前进程的 PATH。程序与登录状态属于所选终端，例如 Android 的 Chroot、PRoot 或 Termux；切换终端不会复制登录状态。

Codex 和 Pi 通过 CLI 的模型列表获取可用模型；Claude Code 提供 `sonnet`、`opus`、`haiku` 别名，也允许手动填写完整模型 ID。Pi 模型保存为 `provider/modelId`，调用时拆分后交给 `set_model`。添加后的模型复用原有全局、各功能和聊天选择入口。

## 实现边界

- Codex 使用 `codex app-server`：初始化实验协议，创建 ephemeral、isolatedDynamicTools 线程，并核对服务端确实启用了隔离。旧版未确认该能力时明确报错；不降低为可本地执行工具的线程。
- Claude Code 使用官方 Agent SDK 同源的 `stream-json` 输入与输出协议，关闭原生工具、MCP、斜杠命令和会话持久化，模型通过 `--model` 选择。
- Pi 使用 `--mode rpc --no-session`，关闭工具、扩展、MCP、技能和项目上下文发现，通过 RPC 选模型、发送转录并等待 `agent_settled`。这需要支持所用选项与完成事件的 Pi 版本。
- 所有 CLI 每次请求使用独立进程，输入是当前 Operit 请求的转录，不复用其他聊天的 CLI session。工具需求通过 Operit 已有文字工具协议返回，仍由 Core 工具网关执行；CLI 自带的文件和终端工具不进入这条执行链。
- 输入通过进程数据通道发送，不拼入 shell 命令。启动参数只含已选择程序、固定选项和模型 ID；终端通道关闭回显与行缓冲，逐行组装 UTF-8 JSON，保留分片中文。单条协议行最多 8 MiB，诊断保留末尾 4096 字节。
- 初次输出、启动就绪和模型发现有超时；取消会关闭实际 PTY 会话，流完成在关闭结果之后发布。启动回执未被领取时也有 session 所有权清理。
- 目前终端实现覆盖 `shell`、`sh`、`bash` 与 `powershell`，其他 interpreter 返回不支持。PowerShell/ConPTY 路径尚未实机验证。PTY 输出合并 stdout/stderr，命令行版本若向 stdout 输出非协议内容，会在无有效结果或提前退出时报告错误。
- 上下文 Token 是本地估算，实际 usage 仅取 CLI 的报告；缺失字段保持未知。没有核验订阅价格、供应商费用或 CLI 的统一硬输出 Token 上限。CLI 内部可能进行模型请求与重试，不能把一次 Operit 请求或累计预留当作已证明的供应商费用上限。因此当前受 Token 预算限制的 Fork/协作轮对 CLI 后端返回 `BUDGET_UNAVAILABLE`，要求选择可施加输出上限的 API 提供商；普通聊天、功能模型和模型选择不受此限制。

## 参考源码

没有安装上游程序、下载整仓、运行登录流程或实际模型请求。适配依据如下：

- [Pi RPC](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc.md)、[RPC commands](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/rpc-commands.md)、[CLI options](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/cli.md)
- [Pi Codex provider](https://github.com/earendil-works/pi/blob/main/packages/ai/src/providers/openai-codex.ts)
- [Codex app-server](https://github.com/openai/codex/blob/main/codex-rs/app-server/README.md)、[thread protocol](https://github.com/openai/codex/blob/main/codex-rs/app-server-protocol/src/protocol/v2/thread.rs)
- [Claude Agent SDK subprocess transport](https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/_internal/transport/subprocess_cli.py)、[control protocol](https://github.com/anthropics/claude-agent-sdk-python/blob/main/src/claude_agent_sdk/_internal/query.py)
- [Claude Code CLI reference](https://code.claude.com/docs/en/cli-reference)

## 构建与生成代码

CLI 配置保存在 Rust 的 `ProviderProfile.cli` 与 `ResolvedModelConfig.cli`，字段包含 `terminalProfileId` 和 `executable`，并使用 serde 默认值读取旧配置。设置页的新增、编辑、草稿及详情页“再添加一个供应商”入口都传递该配置。

当前工作区没有生成的 Dart proxy DTO。现有 `core/crates/proxy/local/build.rs` 监听并扫描 `foundation/model/src`，在 Core 构建时生成 Dart proxy 模型和客户端，新增 CLI enum 与配置 DTO 沿用该流程。本轮未运行代码生成，也未手写生成产物；用户统一构建时需让该生成步骤完成后再构建 Flutter。

## 检查状态

按用户要求，助手未编译、安装工具链或运行真实 CLI/模型。子代理执行的 Python/POSIX PTY 小检查确认关闭输入回显与 canonical 模式、分片中文 JSON 传输；它只验证该终端机制，不等同于 Rust Host 实现或 Codex/Claude/Pi 接口运行。

2026-12-17 在项目目录执行 `python3 tools/tests/cli_provider_wiring_check.py`，7 组源码接线检查全部通过：CLI 身份与默认配置、模型发现/同步、设置页全部配置构造入口、模型 ID 与文字工具解码、终端所有权/关闭/取消、两处预算拒绝、Dart 生成器输入。检查同时覆盖本轮补齐的四处 Rust 测试配置 `cli: None`；它不证明 Rust 或 Dart 类型检查通过。

同轮 `acb_state_check.py` 的 7 组 SQLite/源码检查与 `acb_wiring_check.py` 的 5 组声明/导入检查通过。实际 CLI 登录、列表、模型切换、取消和 Flutter 交互由用户统一构建后验收。


CLI 插件收尾检查：`python3 tools/tests/cli_package_check.py` 通过。该检查用生产 `POSIX_SCRIPT` 执行 `sh -n`，并以 shell 函数 curl/wget 和伪可执行文件验证含空格/单引号路径回执、版本失败码、下载失败码 23、安装器失败码 37、成功安装后版本检查；同时检查 ToolPkg manifest/UI/归档接线、终端 profile 与完成回执处理、CLI `provider-set` 配置以及 lock/workspace 文件与 coding_suite 一致。未运行 TypeScript、Rust、Flutter、PowerShell、构建、真实安装器、网络下载或真实 CLI。
