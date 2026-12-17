# 运行中上下文维护与协作

本文件描述当前源码结构，不代表功能已经运行验收。完整进度、实际检查和未完成要求见 [ACB 接入记录](acb-implementation-progress.md)。本轮遵守不编译要求，未生成插件或应用产物。

## 请求边界与原文

Core 在首次发送和工具结果后的模型调用之间重建请求视图，不能修改已经发送的推理输入。`ContextMaintenance.rs` 仅对相邻、完整、成功且工具名、参数、结果和属性精确相同的只读批次去重；未知依赖、错误和提供商续接状态保留，变换前后校验工具关系。它不阻止文件工具再次访问文件系统。

`shared/context` 为每个 chat/participant 保存独立原文工件、任务检查点和版本化视图。原生聊天默认使用精简（`compact`），可在聊天菜单切换到动态（`dynamic`）；`host.chat.context` 持久化每个会话的选择。只有动态模式才装配私有视图；内部另提供 normal/extreme 工具模式。动态维护仅把已显式验收并交接的任务作为回收候选，活跃任务、用户/系统约束、固定片段及工具依赖闭包保持保护。手动动态维护沿用预览及 CAS 提交，宿主要求 `acbContextMaintenanceApplied` 回执；动态估算只读取已有视图，不调用摘要模型或创建视图。精简模式在确实没有动态绑定/视图时继续使用原有摘要流程。维护失败保留原文。

宿主 DB v35 的 sourceRevision 在源编辑、删除和原生作用域变化后失效。插件恢复和压缩前后检查当前原生 epoch 与 scope，拒绝使用旧工件。普通追加保留已保存的 part 前缀，避免先删后插使旧来源误失效。访问校验与插件写入分属不同数据库，尚不具备原子删除和彻底清除保障。

请求预算在 Core 最终 provider 输入估算后校验，预留输出、后续工具及安全余量；未知窗口和实际费用不伪造数值。插件局部估算不包含全部系统和工具 schema，不能独立证明恢复后的完整请求可容纳。原有楼层限制器和自动摘要与新保护规则的组合尚未验收。

## 记忆与私有任务

编程/角色记忆沿用共用 `shared/memory`，正文存在数据库，主模型每轮重新获得授权根目录和任务相关的目录候选，正文通过现有记忆工具按需读；独立 MEMORY 模型更新持久记录。自动维护关闭时跳过压缩提取，不要求可选记忆能力才能管理基本上下文。

原文、任务 checkpoint、公共事件和长期记忆分别存储。模型可写进度与待办，不能通过 checkpoint_save 清空宿主维护的工具、子代理和工作集依赖；任务验收是独立 UI 操作。角色记忆的默认 project/group 隔离、可信 workflow preflight、后台提取撤销和完整忘记流程仍未完成。

## 子代理团队

复用 `com.operit.subagents` 的持久子聊天。主代理先确定各自的分析职责，`spawn_agent` 启动只读分析；可通过 `context` 显式选取关键目标、用户约束和证据引用作为固定数据。不复制整份父聊天正文或隐藏推理；子会话在自己的请求中读取授权记忆目录。经用户授权，同一个真实团队中的主代理和全部子代理可按需读取彼此公开聊天；请求边界仅同步短尾摘录，工具/系统记录保留数据来源。

`collaboration_status` / `context_events` 提供参与者及团队公开分页事件；`agent_message` 可以发给父、同级或团队。`read_agent_chat` 按原生索引分页读取主代理或任意同团队子代理的公开正文，标注主代理/子代理/用户/数据，拒绝跨团队目标。消息在下一次请求可见，不中断当前推理。新任务按团队次序命名 1号、2号……。主代理使用 `agent_models` / `set_agent_model`，用户使用子代理标签页的模型菜单，均通过 `chat model-show/model-set` 操作 `host.chat.model.selection`。继承返回空选择；只有真实子会话显式选择才覆盖角色固定模型，后续请求重新解析模型而保留参与者和权限。每个当前轮次必须显式 `report_handoff`；主代理收齐成功分析后提交带 decision、DAG、写集合、工具名单和 acceptance 的 `plan_execution`，最后整合验证并 `finish_collaboration`，再关闭子代理。

父工具集合在派发时固定；实际工具边界同时校验原生参与者、分析/执行阶段及预算。当前不具备可信路径租约，opaque 写工具需要父授权的具体工具名单和 write_set=["*"]，在本管理器内串行，并阻止其他创建预约穿入。该队列不提供跨进程、跨插件或跨节点资源隔离。单任务当前默认 30 次工具调用和 180 秒截止，不是完整 Token/费用预算。`package_wait` 由 Core 按 turn 所有权隔离，不经过插件工具拦截。

取消与关闭必须等真实原生执行停止；等待超时只结束本次等待，不改变原生执行状态。宿主把子会话控制归属写入 `host.chat.delegation` 并核对真实 `parentChatId`，手动中断、换模型或观察句柄失效后，原包可取消仍属自己的原生子会话及注册后台工作。插件接管在真实 `isProcessing=false` 后才发送下一轮；取消或回执等待超过 30 秒返回 `CANCELLATION_PENDING` 并保留原轮次。重启不自动重放任务。新设置默认禁止嵌套；跨节点联动仍需宿主验证。

## 持久会话协作

`shared/collaboration` 由用户在界面显式选定已有会话并设置时间/调用预算。成员必须在相同 owner/project/group；启用不复制各自私有历史。宿主按分析计划、屏障、共享决策和执行 DAG 调度，并将显式任务报告与原生完成回执一起判定结果。

公开事件序号、幂等回执和投影以 CAS 一起提交。新轮清除上一轮的决策与任务投影；重新规划使用独立调度标识。暂停先进入 pausing，确认原生任务与观察者停止才发布 paused。实际参与者改变时工具策略拒绝执行；旧轮作用域失效后需刷新并重新加入。

编程与角色插件的数据目录独立，不能假定公共状态跨模式互通；跨运行时调度竞争、崩溃恢复、费用控制及完整权限链尚未端到端验收。

## 不编译检查入口

在项目根目录执行：

```sh
python3 tools/tests/acb_source_revision_check.py
python3 tools/tests/acb_wiring_check.py
```

前者执行生产建表/trigger SQL 的局部断言；后者只检查源导入、工具元数据和打包接线。受影响的 Node/Rust/Flutter 检查应使用已有工具链按接入记录执行，本轮未运行。

## 2026-12-17 本轮源码检查

实际运行 `python3 tools/tests/subagent_takeover_check.py`，3 组源码契约断言通过：宿主持久化归属、原生取消与后台工作、接管空闲屏障及有界回执等待。

实际运行 `python3 tools/tests/subagent_dialogue_check.py`，3 组源码契约断言通过：团队范围与来源/分页/编号、工具及 UI 和可空模型继承/原生子会话 override、按请求 chatId 标注模型/重试/标题/摘要及功能模型错误。

补充了 `team-dialogue.test.mjs` 和接管/超时回归用例，更新已有原生边界夹具，但未运行 Node 测试。Rust、Flutter、TypeScript、插件打包及真实 CLI/模型均未执行；上述 PASS 只表示源码契约成立，接管及团队功能尚未运行验收。此前 `chat_context_mode_check.py` 和 `chat_compaction_stop_check.py` 已通过，本轮未重跑。

## 本轮续接检查与 Git 交接

本轮重跑 `subagent_takeover_check.py`、`subagent_dialogue_check.py` 和 `chat_context_mode_check.py`，分别 3、3、7 组源码断言通过。重复关闭保留任务现在仍等待真实原生停止并处理全部保留后代；动态上下文用例夹具补全显式 dynamic 模式。Node 回归源码未执行。

编程套件现内置 `coding_git`，要求每个主/子代理用实际原生身份提交自己的代码再交接；工具、固定提示词、写前归属和最终回复/`report_handoff` 检查见[编程套件说明](../plugins/packages/buildin/coding_suite/README.md#built-in-git)。`coding_git_check.py` 的生产 argv 真实 Git 检查与源码接线断言已通过；不等同于 TypeScript、宿主 Hook 或 UI 运行验收。
