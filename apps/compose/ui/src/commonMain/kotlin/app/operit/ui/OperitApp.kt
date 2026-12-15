package app.operit.ui

import androidx.compose.animation.*
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import app.operit.core.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.anim.folmeSpring
import top.yukonga.miuix.kmp.basic.*
import top.yukonga.miuix.kmp.blur.layerBackdrop
import top.yukonga.miuix.kmp.blur.rememberLayerBackdrop
import top.yukonga.miuix.kmp.glass.GlassIconButton
import top.yukonga.miuix.kmp.glass.GlassNavigationBar
import top.yukonga.miuix.kmp.glass.GlassNavigationItem
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.*
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.*
import top.yukonga.miuix.kmp.window.WindowDialog

interface AppHost {
    val version: String
    val requestedChats: Flow<String>
    @Composable fun Back(enabled: Boolean, onBack: () -> Unit)
    @Composable fun Logo(modifier: Modifier)
    @Composable fun Image(bytes: ByteArray, description: String, modifier: Modifier)
    @Composable fun Provider(type: String, modifier: Modifier, tint: Color)
    @Composable fun avatarPicker(onImage: (ByteArray) -> Unit, onError: (String) -> Unit): () -> Unit
    fun appPermissions()
    fun storageAccess()
}

internal val LocalHost = staticCompositionLocalOf<AppHost> { error("AppHost missing") }
internal val LocalCore = staticCompositionLocalOf<OperitCore> { error("Core unavailable") }
internal val LocalReport = staticCompositionLocalOf<(String) -> Unit> { error("Missing error handler") }

internal suspend fun attempt(onError: (String) -> Unit, action: suspend () -> Unit) {
    try {
        action()
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (error: Exception) {
        onError(error.message ?: error.toString())
    }
}

@Composable
fun OperitApp(host: AppHost, connect: suspend (confirm: Boolean) -> OperitCore?) {
    var core by remember { mutableStateOf<OperitCore?>(null) }
    var loading by remember { mutableStateOf(true) }
    var failure by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun open(confirm: Boolean) {
        loading = true
        failure = null
        scope.launch {
            try {
                core = connect(confirm)
            } catch (error: LinkageError) {
                failure = error.message ?: "无法加载本地 Core"
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                failure = error.message ?: error.toString()
            } finally {
                loading = false
            }
        }
    }
    LaunchedEffect(Unit) { open(false) }
    MiuixTheme(colors = if (isSystemInDarkTheme()) darkColorScheme() else lightColorScheme()) {
        CompositionLocalProvider(LocalHost provides host) {
            Scaffold(contentWindowInsets = WindowInsets(0, 0, 0, 0)) { padding ->
                val connected = core
                if (connected == null) {
                    Column(Modifier.fillMaxSize().padding(padding).safeDrawingPadding().padding(28.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                        host.Logo(Modifier.size(100.dp))
                        Text("Operit2", Modifier.padding(vertical = 18.dp), style = MiuixTheme.textStyles.title1)
                        Text(failure ?: if (loading) "正在打开本地数据…" else "将使用应用私有空间保存身份、对话和项目。",
                            color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
                        if (!loading) {
                            Spacer(Modifier.height(24.dp))
                            TextButton(if (failure == null) "确认并开始" else "重试", { open(failure == null) })
                            if (failure != null) TextButton("存储访问权限", host::storageAccess)
                        }
                    }
                } else CompositionLocalProvider(LocalCore provides connected) { Home() }
            }
        }
    }
}

@Composable
private fun Home() {
    val core = LocalCore.current
    val host = LocalHost.current
    var page by rememberSaveable { mutableIntStateOf(0) }
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    var creating by remember { mutableStateOf(false) }
    var about by rememberSaveable { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var chats by remember { mutableStateOf<List<Chat>?>(null) }
    var avatars by remember { mutableStateOf(emptyMap<String, String>()) }
    var revision by remember { mutableIntStateOf(0) }
    var opening by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val listState = androidx.compose.foundation.lazy.rememberLazyListState()
    val collapsed = remember { mutableStateMapOf<String, Boolean>() }
    val packages = remember { mutableStateOf<List<Extension>?>(null) }
    val report: (String) -> Unit = { error = it }
    LaunchedEffect(core, revision) {
        attempt(report) {
            core.chats.collect { rows ->
                chats = rows
                if (selected != null && rows.none { it.id == selected }) selected = null
            }
        }
    }
    LaunchedEffect(core, revision) { attempt(report) { core.avatars.collect { avatars = it } } }
    LaunchedEffect(core, chats != null) {
        if (chats == null) return@LaunchedEffect
        host.requestedChats.collect { id ->
            if (chats?.any { it.id == id } == true && !opening && !creating) {
                opening = true
                attempt(report) {
                    core.open(id)
                    about = false
                    page = 0
                    selected = id
                }
                opening = false
            }
        }
    }
    val current = chats?.find { it.id == selected }
    host.Back((selected != null || about || page != 0) && !creating && error == null) {
        when {
            selected != null -> selected = null
            about -> about = false
            else -> page = 0
        }
    }
    CompositionLocalProvider(LocalReport provides report) {
        when {
            current != null -> key(current.id) { Conversation(current) { selected = null } }
            about -> About { about = false }
            else -> {
                val backdrop = rememberLayerBackdrop()
                val tabs = listOf(
                    GlassNavigationItem(MiuixIcons.Symbol.Messages.toImageVector(), "聊天"),
                    GlassNavigationItem(MiuixIcons.Symbol.GridView.toImageVector(), "包管理"),
                    GlassNavigationItem(MiuixIcons.Symbol.Settings.toImageVector(), "设置"),
                )
                Box(Modifier.fillMaxSize()) {
                    Column(Modifier.fillMaxSize().layerBackdrop(backdrop)) {
                        SmallTopAppBar(title = listOf("聊天", "包管理", "设置")[page])
                        AnimatedContent(page, Modifier.weight(1f), transitionSpec = {
                            val sign = if (targetState > initialState) 1 else -1
                            (slideInHorizontally(folmeSpring(0.88f, 0.36f)) { sign * it / 8 } + fadeIn()) togetherWith
                                (slideOutHorizontally(folmeSpring(0.9f, 0.32f)) { -sign * it / 8 } + fadeOut())
                        }) { index ->
                            when (index) {
                                0 -> ChatIndex(chats, avatars, collapsed, listState) { chat ->
                                    if (!opening) {
                                        opening = true
                                        scope.launch {
                                            attempt(report) { core.open(chat.id); selected = chat.id }
                                            opening = false
                                        }
                                    }
                                }
                                1 -> Packages(packages, revision)
                                else -> Settings { about = true }
                            }
                        }
                    }
                    GlassNavigationBar(items = tabs, selectedIndex = page, onSelect = { page = it },
                        backdrop = backdrop, modifier = Modifier.align(Alignment.BottomCenter),
                        trailingAction = if (page == 0) ({
                            GlassIconButton(onClick = { if (chats != null && !opening) creating = true }, backdrop = backdrop) {
                                Icon(MiuixIcons.Symbol.Add.toImageVector(), "新建会话")
                            }
                        }) else null,
                    )
                }
            }
        }
        if (creating) NewChat(chats.orEmpty(), { creating = false }) { id ->
            creating = false
            selected = id
        }
        WindowDialog(show = error != null, title = "操作失败", summary = error,
            onDismissRequest = { error = null }) {
            TextButton("知道了", { error = null; revision++ }, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
internal fun ActionIcon(icon: ImageVector, label: String, click: () -> Unit) {
    IconButton(onClick = click) { Icon(icon, label, modifier = Modifier.size(24.dp)) }
}

@Composable
internal fun BackButton(onBack: () -> Unit) = ActionIcon(MiuixIcons.Symbol.Back.toImageVector(), "返回", onBack)

internal val bottomSpace = PaddingValues(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 108.dp)
