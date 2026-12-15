package app.operit.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.operit.core.*
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.anim.folmeSpring
import top.yukonga.miuix.kmp.basic.*
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.*
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.squircle.squircleSurface
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.window.WindowDialog

@Composable
internal fun Conversation(chat: Chat, back: () -> Unit) {
    val core = LocalCore.current
    val report = LocalReport.current
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<ChatState?>(null) }
    var settings by remember { mutableStateOf(false) }
    var context by remember { mutableStateOf(false) }
    var expanded by rememberSaveable { mutableStateOf(false) }
    var draft by rememberSaveable(chat.id) { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    val busy = sending || state?.busy == true
    LaunchedEffect(chat.id) { attempt(report) { core.state(chat.id).collect { state = it } } }
    LocalHost.current.Back(expanded && !settings && !context) { expanded = false }
    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            BackButton(back)
            Column(Modifier.weight(1f).padding(horizontal = 6.dp)) {
                Text(chat.title.ifBlank { "新会话" }, style = MiuixTheme.textStyles.title3,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("${chat.workspace ?: "无项目"}/${chat.group ?: "未分组"}", style = MiuixTheme.textStyles.body2,
                    color = MiuixTheme.colorScheme.onSurfaceVariantSummary, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            ActionIcon(MiuixIcons.Symbol.Document.toImageVector(), "上下文") { context = true }
            ActionIcon(MiuixIcons.Symbol.Settings.toImageVector(), "会话设置") { settings = true }
        }
        Box(Modifier.weight(1f)) { History(chat.id) }
        Row(Modifier.fillMaxWidth().padding(10.dp).animateContentSize(folmeSpring(0.9f, 0.34f)),
            verticalAlignment = Alignment.Bottom) {
            TextField(draft, { draft = it }, modifier = Modifier.weight(1f), label = "输入消息", useLabelAsPlaceholder = true,
                minLines = if (expanded) 6 else 1, maxLines = if (expanded) 12 else 4,
                trailingIcon = {
                    if (expanded) ActionIcon(MiuixIcons.Symbol.CollapseList.toImageVector(), "收起输入框") { expanded = false }
                    else ActionIcon(MiuixIcons.Symbol.FullScreen.toImageVector(), "展开输入框") { expanded = true }
                })
            if (busy) ActionIcon(MiuixIcons.Symbol.Pause.toImageVector(), "停止生成") {
                scope.launch { attempt(report) { core.stop(chat.id) } }
            } else IconButton(enabled = state != null && draft.isNotBlank(), onClick = {
                val text = draft
                draft = ""
                expanded = false
                sending = true
                scope.launch {
                    try {
                        attempt({ problem ->
                            draft = if (draft.isBlank()) text else "$text\n$draft"
                            report(problem)
                        }) { core.send(chat.id, text) }
                    } finally { sending = false }
                }
            }) { Icon(MiuixIcons.Symbol.Send.toImageVector(), "发送", tint = MiuixTheme.colorScheme.primary) }
        }
    }
    if (settings) ChatSettings(chat) { settings = false }
    if (context) ContextDialog(chat.id) { context = false }
    state?.permissions?.firstOrNull()?.let { request ->
        key(request.id) { ToolPermission(chat.id, request) }
    }
}

@Composable
private fun History(id: String) {
    val core = LocalCore.current
    val report = LocalReport.current
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var live by remember { mutableStateOf<MessageWindow?>(null) }
    var pages by remember { mutableStateOf<List<MessageWindow>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    LaunchedEffect(id) {
        attempt(report) {
            core.messages(id).collect { window ->
                if (live?.older != window.older) pages = emptyList()
                live = window
            }
        }
    }
    val page = live ?: return
    val rows = remember(pages, page) {
        val merged = mutableListOf<Message>()
        for (window in pages + page) for (row in window.messages) {
            if (merged.lastOrNull()?.timestamp == row.timestamp) {
                merged[merged.lastIndex] = row.copy(text = merged.last().text + row.text)
            } else merged.add(row)
        }
        merged.asReversed()
    }
    val cursor = (pages.firstOrNull() ?: page).older
    LazyColumn(Modifier.fillMaxSize(), state = list, reverseLayout = true, contentPadding = PaddingValues(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom)) {
        items(rows, key = { it.timestamp }) { row ->
            val user = row.sender.equals("user", true)
            val colors = MiuixTheme.colorScheme
            var tail by remember(row.stream?.id) { mutableStateOf<String?>(null) }
            LaunchedEffect(row.stream?.id) {
                val stream = row.stream ?: return@LaunchedEffect
                attempt(report) { stream.text.collect { tail = it } }
            }
            Box(Modifier.fillMaxWidth().animateItem(), contentAlignment = if (user) Alignment.CenterEnd else Alignment.CenterStart) {
                SelectionContainer {
                    Text(tail ?: row.text, Modifier.widthIn(max = 620.dp)
                        .squircleSurface(color = if (user) colors.primaryContainer else colors.surfaceContainer, cornerRadius = 19.dp)
                        .padding(horizontal = 16.dp, vertical = 12.dp), color = if (user) colors.onPrimaryContainer else colors.onSurface)
                }
            }
        }
        if (cursor != null) item(key = "history") {
            TextButton(if (loading) "读取中…" else "加载更早的消息", {
                loading = true
                scope.launch {
                    attempt(report) {
                        val older = core.messages(id, cursor).first()
                        if ((pages.firstOrNull() ?: live)?.older == cursor) pages = listOf(older) + pages
                    }
                    loading = false
                }
            }, modifier = Modifier.fillMaxWidth(), enabled = !loading)
        }
    }
}

@Composable
private fun ToolPermission(id: String, request: Permission) {
    val core = LocalCore.current
    val scope = rememberCoroutineScope()
    val report = LocalReport.current
    var submitting by remember { mutableStateOf(false) }
    fun answer(allow: Boolean) {
        if (submitting) return
        submitting = true
        scope.launch { attempt({ submitting = false; report(it) }) { core.answer(id, request, allow) } }
    }
    WindowDialog(show = true, title = request.tool, onDismissRequest = { answer(false) }) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
            Text(request.description)
            for ((name, value) in request.parameters) BasicComponent(title = name, summary = value)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                TextButton("拒绝", { answer(false) }, Modifier.weight(1f), enabled = !submitting)
                TextButton("仅允许一次", { answer(true) }, Modifier.weight(1f), enabled = !submitting)
            }
        }
    }
}

@Composable
private fun ContextDialog(id: String, dismiss: () -> Unit) {
    val core = LocalCore.current
    var data by remember { mutableStateOf<ChatContext?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(id) { attempt({ error = it }) { data = core.context(id) } }
    WindowDialog(show = true, title = "上下文", onDismissRequest = dismiss) {
        Column {
            data?.let {
                BasicComponent(title = "已使用 / 上限", summary = "${it.window} / ${it.limit} tokens")
                BasicComponent(title = "累计输入 / 输出", summary = "${it.input} / ${it.output} tokens")
            } ?: Text(error ?: "正在统计…")
            TextButton("完成", dismiss, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun ChatSettings(chat: Chat, dismiss: () -> Unit) {
    val core = LocalCore.current
    val report = LocalReport.current
    val scope = rememberCoroutineScope()
    var name by remember { mutableStateOf(chat.title) }
    var models by remember { mutableStateOf(false) }
    if (models) {
        ModelDialog(chat.id) { models = false }
        return
    }
    WindowDialog(show = true, title = "会话设置", onDismissRequest = dismiss) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            TextField(name, { name = it }, label = "会话名", singleLine = true)
            SwitchPreference(checked = chat.pinned, title = "置顶", onCheckedChange = {
                scope.launch { attempt(report) { core.pin(chat.id, it) } }
            })
            BasicComponent(title = "选择模型", onClick = { models = true })
            TextButton("完成", {
                scope.launch { attempt(report) {
                    if (chat.title != name) core.rename(chat.id, name)
                    dismiss()
                } }
            }, Modifier.fillMaxWidth(), enabled = name.isNotBlank() || name == chat.title)
        }
    }
}
