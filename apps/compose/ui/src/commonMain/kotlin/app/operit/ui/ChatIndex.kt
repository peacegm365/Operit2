package app.operit.ui

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.operit.core.Chat
import app.operit.core.Workspace
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.anim.folmeSpring
import top.yukonga.miuix.kmp.basic.*
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.ArrowDown
import top.yukonga.miuix.kmp.icon.symbol.Folder
import top.yukonga.miuix.kmp.icon.symbol.Lock
import top.yukonga.miuix.kmp.icon.symbol.Pin
import top.yukonga.miuix.kmp.preference.WindowDropdownPreference
import top.yukonga.miuix.kmp.squircle.squircleClip
import top.yukonga.miuix.kmp.squircle.squircleSurface
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.window.WindowDialog

private sealed interface IndexRow { val key: String }
private data class FolderRow(override val key: String, val title: String, val size: Int, val depth: Int) : IndexRow
private data class ChatRow(val chat: Chat, val depth: Int) : IndexRow { override val key = "chat/${chat.id}" }

private fun indexRows(chats: List<Chat>, collapsed: Map<String, Boolean>): List<IndexRow> = buildList {
    for ((workspace, project) in chats.groupBy { it.workspaceId }) {
        val prefix = "project/${workspace.orEmpty()}"
        if (workspace != null) {
            add(FolderRow(prefix, project.firstNotNullOfOrNull { it.workspace } ?: workspace, project.size, 0))
            if (collapsed[prefix] == true) continue
        }
        for ((name, group) in project.groupBy { it.group?.takeIf(String::isNotBlank) }) {
            val folder = "$prefix/group/$name"
            if (name != null) {
                add(FolderRow(folder, name, group.size, if (workspace == null) 0 else 1))
                if (collapsed[folder] == true) continue
            }
            val children = group.groupBy { it.parentId }
            val ids = group.mapTo(mutableSetOf()) { it.id }
            val seen = mutableSetOf<String>()
            fun appendChat(chat: Chat, depth: Int) {
                if (!seen.add(chat.id)) return
                add(ChatRow(chat, depth))
                children[chat.id]?.forEach { appendChat(it, depth + 1) }
            }
            group.filter { it.parentId !in ids }.forEach { appendChat(it, 0) }
            group.forEach { appendChat(it, 0) }
        }
    }
}

@Composable
internal fun ChatIndex(chats: List<Chat>?, avatars: Map<String, String>, collapsed: MutableMap<String, Boolean>,
    listState: LazyListState, onOpen: (Chat) -> Unit) {
    if (chats == null || chats.isEmpty()) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text(if (chats == null) "正在读取会话…" else "点右下角的 + 新建会话", color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
        }
        return
    }
    val rows by remember(chats) { derivedStateOf { indexRows(chats, collapsed) } }
    LazyColumn(Modifier.fillMaxSize(), state = listState, contentPadding = bottomSpace) {
        items(rows, key = { it.key }) { row ->
            val position = Modifier.animateItem(placementSpec = folmeSpring(0.9f, 0.35f))
            when (row) {
                is FolderRow -> {
                    val folded = collapsed[row.key] == true
                    val angle by animateFloatAsState(if (folded) -90f else 0f, folmeSpring(0.85f, 0.28f))
                    BasicComponent(modifier = position.padding(start = 14.dp * row.depth), title = row.title,
                        startAction = { Icon(MiuixIcons.Symbol.Folder.toImageVector(), null, tint = MiuixTheme.colorScheme.primary) },
                        endActions = {
                            Text(row.size.toString(), color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
                            Icon(MiuixIcons.Symbol.ArrowDown.toImageVector(), if (folded) "展开" else "收起", Modifier.rotate(angle))
                        }, onClick = { collapsed[row.key] = !folded })
                }
                is ChatRow -> {
                    val chat = row.chat
                    Card(modifier = position.padding(start = 12.dp * row.depth.coerceAtMost(3), bottom = 3.dp)) {
                        BasicComponent(onClick = { onOpen(chat) }, startAction = { Avatar(chat, avatars[chat.id]) },
                            endActions = {
                                if (chat.pinned) Icon(MiuixIcons.Symbol.Pin.toImageVector(), "置顶", Modifier.size(16.dp))
                                if (chat.locked) Icon(MiuixIcons.Symbol.Lock.toImageVector(), "已锁定", Modifier.size(16.dp))
                                Text(chat.updatedAt.take(10), style = MiuixTheme.textStyles.body2, color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
                            }) {
                            Text(chat.title.ifBlank { "新会话" }, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${chat.count} 条消息", style = MiuixTheme.textStyles.body2, color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Avatar(chat: Chat, path: String?) {
    val core = LocalCore.current
    val bytes by produceState<ByteArray?>(null, path) {
        value = null
        if (path != null) attempt({ value = null }) { value = core.avatar(path) }
    }
    val shape = Modifier.size(46.dp).squircleClip(14.dp)
    val image = bytes
    if (image != null) LocalHost.current.Image(image, chat.title, shape)
    else Box(shape.squircleSurface(color = MiuixTheme.colorScheme.primaryContainer, cornerRadius = 14.dp), contentAlignment = Alignment.Center) {
        val title = chat.title.trim().ifEmpty { "聊" }
        Text(title.take(if (title.first().isHighSurrogate()) 2 else 1), color = MiuixTheme.colorScheme.onPrimaryContainer,
            style = MiuixTheme.textStyles.title3)
    }
}

@Composable
internal fun NewChat(chats: List<Chat>, dismiss: () -> Unit, onCreated: (String) -> Unit) {
    val core = LocalCore.current
    val host = LocalHost.current
    val scope = rememberCoroutineScope()
    var projects by remember { mutableStateOf<List<Workspace>?>(null) }
    var title by remember { mutableStateOf("") }
    var project by remember { mutableIntStateOf(0) }
    var group by remember { mutableIntStateOf(0) }
    var custom by remember { mutableStateOf("") }
    var avatar by remember { mutableStateOf<ByteArray?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var createdId by remember { mutableStateOf<String?>(null) }
    val editable = !busy && createdId == null
    val pick = host.avatarPicker({ avatar = it }, { error = it })
    val workspace = projects?.getOrNull(project - 1)?.id
    val groups = remember(workspace, chats) {
        chats.filter { it.workspaceId == workspace }.mapNotNull { it.group?.takeIf(String::isNotBlank) }.distinct()
    }
    val newGroup = group == groups.size + 1
    val groupName = if (newGroup) custom.trim() else groups.getOrNull(group - 1)
    LaunchedEffect(core) { attempt({ error = it }) { projects = core.workspaces() } }
    WindowDialog(show = true, title = "新建会话", onDismissRequest = { if (!busy) dismiss() }) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).animateContentSize(folmeSpring(0.9f, 0.33f))) {
            TextField(title, { title = it }, label = "会话名（可选）", singleLine = true, enabled = editable)
            BasicComponent(title = "会话头像", summary = if (avatar == null) "从图片选择" else "重新选择",
                enabled = editable, onClick = pick, endActions = {
                    avatar?.let { host.Image(it, "会话头像", Modifier.size(44.dp).squircleClip(14.dp)) }
                })
            WindowDropdownPreference(items = listOf("无项目") + projects.orEmpty().map { it.name }, selectedIndex = project,
                title = "项目", enabled = editable && projects != null, onSelectedIndexChange = { project = it; group = 0 })
            WindowDropdownPreference(items = listOf("未分组") + groups + "新建分组", selectedIndex = group,
                title = "分组", enabled = editable, onSelectedIndexChange = { group = it })
            if (newGroup) TextField(custom, { custom = it }, label = "分组名", singleLine = true, enabled = editable)
            error?.let { Text(it, color = MiuixTheme.colorScheme.error) }
            Row(Modifier.fillMaxWidth().padding(top = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                TextButton(if (createdId == null) "取消" else "保留并关闭", dismiss, Modifier.weight(1f), enabled = !busy)
                TextButton(if (createdId == null) "创建" else "重试", {
                    busy = true
                    error = null
                    scope.launch {
                        attempt({ error = it }) {
                            val id = createdId ?: core.create(workspace).also { createdId = it }
                            core.configure(id, title, groupName, avatar)
                            core.open(id)
                            onCreated(id)
                        }
                        busy = false
                    }
                }, Modifier.weight(1f), enabled = !busy && projects != null && (!newGroup || custom.isNotBlank()))
            }
        }
    }
}
