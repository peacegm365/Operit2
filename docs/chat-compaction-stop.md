# 手动压缩后停止仍占用会话

2026-12-17，针对会话 `753df608-60a4-4402-8da3-7c462c8d0381` 报告的 `COMMAND_ERROR: Conversation is executing` 修补取消生命周期。运行中的安装版通过 `agent_status` 返回 `isProcessing=true`、`currentRound=24`、`taskTitle=Miuix · 继续任务`；这只能确认仍有处理状态，无法证明子代理是原因。

## 源码发现与修补

错误来自 `SqliteStore::beginChatExecution` 的进程内执行占用表。旧 `compactChat` 在返回的异步请求内持有执行 lease，先异步解析配置，再登记摘要任务。停止可能在登记前到达；登记后也仅发出 abort 信号，没有等摘要任务退出。没有 streaming ChatRuntime 时，停止会直接返回；另一个窗口是摘要已投影 idle，但旧运行时仍持有 lease 时取消被忽略。

- `ChatServiceCore::compactChat` 在释放 Holder 前同步登记手动摘要，配置解析移入已登记的可取消 worker。
- 手动摘要把准确的执行 lease 交给 worker 的 request guard，在发送完成回执和清理摘要 UI 前显式释放；保留旧 clone 的回调也不会继续占锁。
- 摘要使用自己的 `EnhancedAIService`，取消时只清理该任务的 provider。
- `cancelMessageInternalForTurn` 等待已捕获摘要的实际完成回执，包括没有 streaming runtime 的路径；generation 不匹配的定向取消不会终止别的摘要。
- `ChatRuntime::reserveCancellation` 即使 UI 已 idle，只要自身仍持有执行 lease，就仍允许停止并清理该代执行。

## 检查与限制

`python3 tools/tests/chat_compaction_stop_check.py` 修改前在“手动摘要必须同步登记并持有 lease”的断言失败，修改后通过。它仅检查源码契约，不运行 Rust。

在现有 `SummaryLifecycleTests.rs` 夹具补充真实 host-owned worker/暂停 HTTP provider 的取消用例，保留压缩 observer 和旧 lease clone，断言停止完成后同会话能再次取得执行锁，旧回调不能解锁新一代。另在 `ChatServiceCore.rs` 原生命周期测试补充 UI idle 仍持 lease 时停止的回归断言。遵守用户统一编译的约定，未编译或运行这些 Rust 测试，未调用真实模型。

对运行中安装版尝试现有 `chat_cancel`，接口要求真实 ToolPkg execution owner，拒绝取消普通主会话；未直接解锁或重启当前应用。源码修补尚未部署，不能据此宣称原会话已经恢复。若需临时清除旧进程的占用，完整重启持有该会话执行的 Operit/Core 进程会重建这份内存表。没有修改聊天记录或插件数据。
