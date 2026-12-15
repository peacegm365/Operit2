package app.operit.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.operit.core.*
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.*
import top.yukonga.miuix.kmp.preference.SwitchPreference
import top.yukonga.miuix.kmp.squircle.squircleClip
import top.yukonga.miuix.kmp.theme.MiuixTheme

@Composable
internal fun Packages(cache: MutableState<List<Extension>?>, revision: Int) {
    val core = LocalCore.current
    val report = LocalReport.current
    val scope = rememberCoroutineScope()
    var reload by remember { mutableIntStateOf(0) }
    var entries by remember { mutableStateOf<List<PluginEntry>>(emptyList()) }
    val pending = remember { mutableStateMapOf<String, Boolean>() }
    LaunchedEffect(core, revision, reload) {
        withFrameNanos { }
        attempt(report) {
            core.extensions.collect { installed ->
                cache.value = installed
                attempt(report) {
                    val enabled = installed.filter { it.kind == "toolpkg" && it.active }.mapTo(hashSetOf()) { it.id }
                    entries = core.pluginEntries().filter { it.owner in enabled }
                }
            }
        }
    }
    val list = cache.value
    LazyColumn(Modifier.fillMaxSize(), contentPadding = bottomSpace, verticalArrangement = Arrangement.spacedBy(5.dp)) {
        if (list == null) item { SmallTitle("正在读取本地扩展…") }
        if (list?.isEmpty() == true) item { SmallTitle("暂无已安装的扩展") }
        if (entries.isNotEmpty()) item { SmallTitle("插件入口") }
        items(entries) { entry ->
            val key = "action/${entry.owner}/${entry.id}"
            Card(Modifier.animateItem()) {
                BasicComponent(title = entry.title, summary = if (entry.actionable) entry.description else "此页面需要 Compose DSL 渲染器，暂未接入",
                    enabled = entry.actionable && pending[key] != true,
                    startAction = { PackageLogo(entry.owner, entry.title, entry.id) }, onClick = {
                        pending[key] = true
                        scope.launch {
                            try { attempt(report) { core.activate(entry) } } finally { pending.remove(key) }
                        }
                    })
            }
        }
        for ((kind, group) in list.orEmpty().groupBy { it.kind }) {
            item { SmallTitle("${kind.uppercase()}  ·  ${group.size}") }
            items(group, key = { "$kind/${it.id}" }) { item ->
                val key = "$kind/${item.id}"
                val summary = listOf(item.version, item.state, item.description).filter { it.isNotBlank() }.joinToString("  ·  ")
                val icon: @Composable () -> Unit = {
                    item.logoKey?.let { PackageLogo(item.id, item.name, it + item.version) }
                }
                Card(Modifier.animateItem()) {
                    if (kind in setOf("skill", "script", "toolpkg", "a2a")) {
                        SwitchPreference(checked = item.active, title = item.name, summary = summary, startAction = icon,
                            enabled = pending[key] != true, onCheckedChange = { checked ->
                                pending[key] = true
                                scope.launch {
                                    try { attempt(report) { core.toggle(item, checked) } }
                                    finally { pending.remove(key); reload++ }
                                }
                            })
                    } else BasicComponent(title = item.name, summary = summary, startAction = icon)
                }
            }
        }
    }
}

@Composable
internal fun PackageLogo(owner: String, title: String, key: String) {
    val core = LocalCore.current
    val bytes by produceState<ByteArray?>(null, owner, key) {
        value = null
        attempt({ value = null }) { value = core.logo(owner) }
    }
    val image = bytes
    if (image == null) Text(title.take(1), color = MiuixTheme.colorScheme.primary)
    else LocalHost.current.Image(image, title, Modifier.size(40.dp).squircleClip(12.dp))
}
