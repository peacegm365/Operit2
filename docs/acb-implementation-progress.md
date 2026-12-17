# ACB 接入工作记录

依据：`Agent-Capability-Blueprint` v0.2.0-draft 与 ACB-CTX v0.2。更新日期：2026-12-17。用户要求完整接入，同时明确不编译、不安装工具链。整份 Blueprint 仍未完成，本文区分源码进度、已执行检查和未验收部分。

## 宿主与存储边界

- Rust `EnhancedAIService` 在初次请求和工具续轮组装请求，传入原生聊天作用域、原文版本、参与者、工具目录与输入预算；原始聊天仍由 `ChatHistoryManager` 保存。
- 编程与角色记忆复用 `shared/memory`，正文、历史和删除记录存在各插件数据库，独立 MEMORY 模型维护。主模型每轮取得索引和任务相关的目录候选，通过已有记忆工具读取正文。
- `shared/context` 单独保存私有原文工件、任务检查点、预览和视图；`shared/collaboration` 保存显式启用的持久会话协作事件、快照与轮次；`external/subagents` 保持父子团队记录和独立聊天。
- `ownerId="space"` 依赖宿主数据目录的空间隔离。私有身份同时包含 project/group/chat/participant；持久会话默认要求相同 project/group。无工作区的会话使用独立 session project，不自动互通。
- 编程与角色模式各有插件数据命名空间；切换模式不等于迁移公共上下文。不能声明两种模式或多节点已经共享同一协调库。

## 当前源码与验证状态

| 范围 | 已有源码 | 实际验证与缺口 |
| --- | --- | --- |
| 原文失效 | DB v35 原文 epoch；编辑、删除、variant/可见性和作用域变化更新版本；原文与提取提交 guard 在 native 事务中核对 | 生产 SQLite schema/trigger 的 20 项检查已通过；Rust 调用、同步宿主和跨库生命周期未运行 |
| 私有上下文 | 原文工件、native event 身份、任务检查点、工具依赖闭包、三种压缩模式、预览/CAS、pin/恢复、显式验收后维护；删除清理翻页 | Node 用例源码已调整，未运行；资源 stat/权限/SHA-256 在压缩、复用和恢复前复核，无法验证时自动压缩保留原文。完整请求预算与宿主恢复待实测 |
| 运行中精简 | Core 对完整成功、精确相同的只读工具组去重；不修改原始聊天 | Rust 用例未运行；未知资源不当作有效缓存，尚未证明减少实际文件 IO 或模型费用 |
| 持久会话协作 | UI 显式启用；事件/幂等/CAS、分析屏障、决策、DAG、原生回执、暂停与重启保守对账；轮次 Token 上限 | 本机 SQLite 累计预留检查已通过；真实宿主调度、并发冲突、故障恢复待验收，usage/cost 未知 |
| 子代理 | 选定上下文、只读分析、handoff/计划、父工具边界、调用数/截止时间、真实取消及后代关闭；Fork Token 预留 | 资源占用由后台受管 worker 持有至完成；只覆盖同 Core 空间，跨进程/跨节点租约与接续未实现，不宣称 fencing 或分布式隔离 |
| 项目维护适配 | worker 先分析/handoff 再提交执行计划，清理后关闭子代理 | 未跑 Node 回归；重启丢失分析观察时报错，不重放未知副作用 |
| 包与管理界面 | 两包 context/collaboration 元数据、独立 Compose 入口、shared 打包输入；用户记忆管理/恢复/导出/忘记 | 声明与导入接线检查已通过；未打包、未运行 Compose/native UI |
| 记忆联动 | 默认 owner/project/group 作用域，角色与可读 shared grants，每轮目录和候选、关键工具前召回；提取 epoch/source guard 与锁保护 | SQLite scope 查询已通过；公开查询修复分页状态，按 native scope/chat/participant/source revision 隔离并重验授权；Node 行为待运行 |
| 删除与恢复 | 当前库派生记录、成功提取 checkpoint 清除；native 擦除事务重建初始化快照；restore 校验关系端点并传 source guard；导出含分块/关系/历史/回收站 | 源接线已检查；快照重建未经 Rust 运行；blob、离线备份及其他节点旧副本不等于已全局抹除 |
| 对话切换/加载动画 | 复用窗口、拒绝过时聊天流、切换树与延后遮罩、MD3 单轮廓慢速插值/减少动画 | 仅源码；Flutter 与实机性能、闪烁、动画速度由用户统一编译后验收 |

## 2026-12-16 本轮检查

当前 Android Chroot 的 PATH 中无 Node、TypeScript、Cargo、Dart、Flutter。未安装工具链，未编译、打包或运行真实模型。

- `python3 tools/tests/acb_source_revision_check.py`：通过。20 项针对性 SQLite 检查，直接读取生产 Rust 中的建表 SQL 和生产 trigger 文件，验证 v34→35 回填/幂等安装、普通追加与无变化保存保留 epoch、编辑/选择/可见性/作用域/删除使 epoch 失效、源数据事务和失败迁移回滚。
- `python3 tools/tests/acb_wiring_check.py`：5 组接线检查通过，覆盖两个包的工具元数据/导出、独立 Compose 入口、shared 相对导入、迁移/SDK 字段声明及打包缓存输入。只检查源码声明与接线，不证明编译或插件运行成功。
- `subagents/tests/acb-context.test.mjs`、`manager.test.mjs`、`boundaries.test.mjs` 以及角色包相关注册/打包测试源码已按新接口补充或调整，未运行。

SQL 检查不能证明 Rust 迁移入口实际执行、同步实现、插件权限、任务恢复或 UI。早先 Blueprint 参考实现测试及旧版宿主测试不是此次改动的验收结果。

## 尚未验收的边界

1. 用户在已有工具链环境统一编译，运行受影响的 Rust、插件 Node 与 Flutter 检查；助手未编译、未安装工具链。
2. 同 Core 的取消/资源占用与 SQLite 预算已有源码；独立进程、外部程序和其他节点不共享这些进程内占用，不宣称跨节点租约完成。
3. native 原文 epoch 与插件派生集合的删除/恢复已有 guard 与清理入口；离线副本、附件/blob、备份保留和多节点对账仍需宿主政策与运行验证。
4. 20 轮压缩后的约束/工作流召回、任务验收后释放、供应商实际 usage/费用、模型切换与重启恢复仍缺端到端证据。
5. 聊天切换与 MD3 动画已有源码改动，卡顿、闪烁和耗时没有实测结果。

这些条目区分未实现边界与待用户运行的验收；局部静态检查通过不表示整份 Blueprint 已完成。

## 迁移与回退

迁移不批量覆盖或删除已有聊天/记忆正文；用户显式删除、忘记和提取撤销按新生命周期执行。宿主数据库从 v34 升到 v35；失败迁移必须回滚数据、schema 和 user_version。插件新增集合与版本记录保留，CAS 冲突显式返回。普通消息追加保留原 part 前缀，真正替换才删除重插；流式及同步路径仍需运行验证。

降级到 v34 的 Core 会拒绝打开 v35 数据库，不得仅修改 user_version 绕过。回退应先停止协作和后台提取，使用宿主已有备份导出空间数据，再恢复与旧版匹配的备份。插件新集合保留；旧版本不能理解的任务应暂停对账，不重放未知外部副作用。旧编程时间线保留原始字节与原文件；不修改历史 `.operit/coding-memory.md`。

## 增量工作记录：取消与宿主资源占用

- 新增 `core/crates/tool/services/src/ConversationWork.rs`，由空间宿主对象与原生 chat 标识持有取消状态；`ToolInvocationSnapshot` 捕获并穿过后台包调度及嵌套 SDK 调用。AI 来源的嵌套调用仍执行同一权限与 hook 检查。
- `AIToolHandler::executePackageInBackground` 的后台 future 监听聊天取消；`AIMessageManager::{cancelOperation,cancelOperationForId}` 传播取消。受管终端用完成回调持有资源占用和取消注册，取消关闭准确 session ID，观察超时不释放资源。
- 不具备可信命令沙箱，因此原生资源入口保守串行，冲突返回 `RESOURCE_BUSY`。此范围是同 Core 空间的受管入口，外部进程、独立 Core 或节点不受本进程占用控制。
- 隐藏终端在 native blocking worker 完成前保留占用；不可立即取消的宿主调用需等待原生结束，不能按模型流关闭宣称停止。下一步将该状态接入 `agentStatus`，并补 native 请求预算、原文资源校验及记忆用户管理生命周期。
- 此批源码尚未执行新检查；没有编译。

## 增量工作记录：隔离、预算、用户入口与资源版本

- 记忆默认按原生 project/group envelope scope 过滤，包括 SQL join、正文、历史及回收站。编程旧提取队列改用当前 native binding，带删除 epoch 与原文提交 guard；旧时间线导入保留文件原字节。
- `shared/memory/{admin,panel.ui,workflow}.ts` 接到两包：用户可管理当前授权记忆、锁定、查看来源历史、软删/恢复/导出/彻底清除；旧角色记忆由 UI 显式归属。关键操作前用工具生命周期返回相关正文及版本，核对后重试。
- `ConversationWork` 增 package owner+budget key 的累计 Token 预留；Fork 每轮默认 65536，公共协作轮共用 262144。保留 180 秒/30 calls 和用户协作时限/call 限制；费用未获供应商定价与 usage，显示未知。重启时未完成轮一律先暂停。
- 原生文件结果 part 保存资源路径、读取范围、stat 版本/权限，私有 view 保存资源引用计数，恢复与压缩及复用边界重新校验。未提供可信远程 hash 的证据不宣称内容缓存有效。
- `JsEngine` 的 IPC callerContextKey 改为核对原生绑定的 engine context，阻止伪造 Compose 前缀取得 UI 专用操作。
- 本轮执行 `python3 tools/tests/acb_state_check.py` 4 组通过，直接运行 SQLite scope 查询并检查主要调用链声明；`acb_wiring_check.py` 原 5 组通过。均非 Rust/TypeScript 执行或编译。以上之后的变动需仅重查受影响部分。
- 下一步：完成旧角色提取器 scoped guard、原摘要保护的真实宿主 IPC 路径；收敛新增 Rust/SDK 字段的全部构造点，补完整删除/原文清理，再统一交付。不编译、不安装工具链。


## 续接记录：2026-12-16 23:22

- 已修旧角色提取器的四参数调用与 native source fixture；注册测试按 hook ID 定位，不再依赖新增 hook 之前的固定位置。Node 用例未运行。
- `memory-access.ts::roleMemoryOwners` 同时核对当前聊天选择、实际参与者和记忆库授权，模型读取、workflow recall、管理入口复用；公共 `restore` 传 source guard，恢复有效 links/chunks，导出含源/分块/关系及各自历史、回收站。
- `ConversationWork.rs` 的预算由内存累计迁为 native SQLite guarded UPDATE；`RuntimeStorageLayout::ACB_EXECUTION_BUDGETS_PATH` 登记为 CoreNode 状态，重启保留。协作 UI/round 新增整轮 max_tokens，actual usage/cost 仍为 null。跨节点预算仍不共享。
- 原生文件读取在持有 lease 时保存 stat/权限与最多 1 MiB 文件 SHA-256；不具备可验证 hash 的资源明确拒绝摘要/恢复。后台文件 worker 自持 lease/注册，前台取消不会使占用先释放。Direct 管理/状态请求不被旧 AI cancelled 状态阻断。
- `PluginStorage::refreshErasedInitialization` 在清除同一事务中用当前业务行重建导入快照，不再以 `ERASURE_REQUIRES_SNAPSHOT` 留给用户重建；封存被删历史身份并保留无关事务 effects。离线备份、跨节点旧副本和 blob 生命周期仍需区分，未证明全局抹除。
- `MemoryUpdater` 成功任务的 checkpoint 及旧日志显式擦除；失败任务仍可诊断/重试。旧摘要 guard、live source event、IPC UI 原生身份检查和任务 checkpoint 字段已接线。
- 最近最小检查：`acb_state_check.py` 6 组通过（SQL scope、生产 SQL Token 持久累计/限额，其余源接线）；`acb_wiring_check.py` 5 组通过（已包含 shared/memory 导入）。Python 新 SQL 用例出现 numbered placeholder 的弃用提示，应只修测试绑定参数，不需改变生产 SQL。没有 Rust/TypeScript/Flutter 编译或运行。
- 当前下一步只处理已知收尾：核对文件 worker 与 budget 签名、源快照重建和控制入口；修 checkpoint 实际请求预算与测试夹具；更新上方过时状态表；相关行为检查通过即停止，不重复验证。整份 Blueprint 未经宿主编译与端到端验收，不得称已验收完成。

## 续接记录：2026-12-17

- 公开角色记忆查询复用 `MemoryTools` 分页实例，按原生作用域、聊天、参与者和原文版本隔离；每次重验角色选择。缺失原生聊天/参与者的 chunks/search 请求拒绝，不回落到无作用域读取。
- `public-memory-query.test.mjs`、`memory-recall.test.mjs` 及 native fixture 改用显式 native chat、持久角色绑定和当前 scope 记录；Node 未运行。子代理执行的 10 项 Python 断言只证明该批源码接线。
- 自动压缩筛选 `verifiablePlan` 跳过失效或无法核验的文件组，继续使用历史原文并标明需重新读取；文件权限/IO失败也归入失效工件，手动恢复仍拒绝旧证据。
- 用户新增 CLI 模型选择要求；其实现与参考来源记于 `cli-model-providers.md`。此前 ACB 源码保留，不把 CLI 接入等同于 Blueprint 全项验收。
- CLI 模型配置、目录与 Flutter 入口已合并：新增 Codex CLI / Claude Code CLI / Pi CLI；发现与同步走原生 service，配置传至 resolved model。详情页“再添加一个供应商”与草稿构造补传终端及程序路径，四处 Rust 测试配置构造补齐 `cli: None`。
- `EnhancedAIService` 的初次请求与工具续轮在存在委派预算时，对 CLI 后端返回 `BUDGET_UNAVAILABLE`，避免把尚无硬输出 Token 上限保证的执行算作已受预算约束。普通聊天模型选择可使用 CLI。
- 本轮最终检查：`python3 tools/tests/cli_provider_wiring_check.py` 7 组源码接线通过；`python3 tools/tests/acb_state_check.py` 7 组 SQLite/源码检查通过；`python3 tools/tests/acb_wiring_check.py` 5 组声明/导入检查通过。只证明所列 SQL 行为与源码接线。
- 当前工作区缺少生成 Dart DTO；现有 Core build script 扫描 Rust model 源码并生成 proxy，沿用用户统一构建流程。本轮未运行代码生成、Rust/TypeScript/Flutter 编译、插件或真实 CLI/模型，整份 Blueprint 的宿主运行与端到端验收仍未完成。

## 2026-12-17 编程套件 Git 与子代理收尾

- 编程套件新增默认启用的 `coding_git` 子包，直接提供 status/diff/log/init/commit；按工作区 ID 使用原生 argv executor，不安装 Git、不自动推送。显式列出文件，`commit --only` 保留无关暂存文件，不改全局配置。
- 作者与提交者取真实 native chat/participant，包含主/子代理、聊天名称与完整 chatId；正文保存 chat/parent/participant trailers。模型参数不能指定作者。固定规则独立于可编辑提示词；清空自定义提示词仍要求各代理提交自己的代码后再完成或 handoff。
- 文件修改及 opaque 终端/Core 调用在写前取得同库代理归属与基线 HEAD；脏基线和其他代理占用明确拒绝。最终回复保存与 `report_handoff` 检查尚未提交的修改及非内置工具产生的 HEAD 变化。原生工具上下文新增可选 `invokingPackage`，只由 immutable ToolPkg owner 生成；子代理对已经检查过的内置 Git 嵌套传输不重复计工具调用数。
- 子代理 `close` 不再以保存的 closed 状态跳过真实停止检查，递归关闭全部保留后代；补充手动恢复后的重复关闭回归用例。动态上下文夹具显式选择 dynamic。
- 实际运行 `python3 tools/tests/coding_git_check.py`：源码接线断言及真实临时 Git 仓库检查通过；验证主/子作者与提交者、身份 trailers、指定新增/修改/删除文件、无关用户暂存文件及仓库配置保留。脚本复用生产 literal argv，未执行 TypeScript 业务逻辑。
- 本轮 `subagent_takeover_check.py`（3 组）、`subagent_dialogue_check.py`（3 组）、`chat_context_mode_check.py`（7 组）源码检查通过。必要检查通过后停止验证。
- 未编译、未安装工具链、未打包、未运行 Node/Rust/Flutter、真实模型或模型 CLI。原生嵌套权限、回复阻断及 UI 仍需用户构建后验证。Git 归属库只覆盖同 Core 的受管入口及选定仓库，不是跨进程/跨节点锁，也不提供任意 shell 副作用的文件系统沙箱。
