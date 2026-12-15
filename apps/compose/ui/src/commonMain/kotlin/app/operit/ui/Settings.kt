package app.operit.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import app.operit.core.*
import kotlinx.coroutines.launch
import top.yukonga.miuix.kmp.basic.*
import top.yukonga.miuix.kmp.icon.MiuixIcons
import top.yukonga.miuix.kmp.icon.symbol.SystemUpdate
import top.yukonga.miuix.kmp.preference.ArrowPreference
import top.yukonga.miuix.kmp.preference.WindowDropdownPreference
import top.yukonga.miuix.kmp.squircle.squircleClip
import top.yukonga.miuix.kmp.symbol.toImageVector
import top.yukonga.miuix.kmp.theme.MiuixTheme
import top.yukonga.miuix.kmp.window.WindowDialog

@Composable
internal fun Settings(about: () -> Unit) {
    val host = LocalHost.current
    var models by remember { mutableStateOf(false) }
    var create by remember { mutableStateOf(false) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = bottomSpace) {
        item {
            SmallTitle("AI 模型")
            Card {
                ArrowPreference(title = "默认聊天模型", onClick = { models = true })
                ArrowPreference(title = "添加供应商与模型", onClick = { create = true })
            }
        }
        item {
            SmallTitle("系统")
            Card {
                ArrowPreference(title = "应用权限", onClick = host::appPermissions)
                ArrowPreference(title = "存储访问权限", onClick = host::storageAccess)
            }
        }
        item {
            SmallTitle("应用")
            Card {
                ArrowPreference(title = "关于 Operit2", summary = host.version, onClick = about,
                    startAction = { host.Logo(Modifier.size(42.dp)) })
            }
        }
    }
    if (models) ModelDialog(null) { models = false }
    if (create) ProviderDialog { create = false }
}

@Composable
internal fun About(back: () -> Unit) {
    val host = LocalHost.current
    var update by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().navigationBarsPadding()) {
        SmallTopAppBar(title = "关于", navigationIcon = { BackButton(back) })
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            Spacer(Modifier.height(36.dp))
            host.Logo(Modifier.size(112.dp))
            Text("Operit2", Modifier.padding(top = 16.dp), style = MiuixTheme.textStyles.title1)
            Text("Miuix  ·  ${host.version}", Modifier.padding(top = 6.dp, bottom = 28.dp),
                color = MiuixTheme.colorScheme.onSurfaceVariantSummary)
            Card {
                ArrowPreference(title = "检查更新", summary = "暂未接入更新服务", onClick = { update = true },
                    startAction = { Icon(MiuixIcons.Symbol.SystemUpdate.toImageVector(), null) })
            }
            SmallTitle("开源许可", modifier = Modifier.fillMaxWidth())
            Card {
                BasicComponent(title = "Operit2", summary = "GNU AGPL v3")
                BasicComponent(title = "Miuix · Compose Multiplatform", summary = "Apache License 2.0")
            }
        }
    }
    WindowDialog(show = update, title = "检查更新", summary = "当前版本 ${host.version}，更新服务暂未接入。",
        onDismissRequest = { update = false }) {
        TextButton("知道了", { update = false }, Modifier.fillMaxWidth())
    }
}

@Composable
internal fun ModelDialog(chatId: String?, dismiss: () -> Unit) {
    val core = LocalCore.current
    val scope = rememberCoroutineScope()
    var models by remember { mutableStateOf<List<Model>?>(null) }
    var providers by remember { mutableStateOf(emptyMap<String, Provider>()) }
    var binding by remember { mutableStateOf<Binding?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    LaunchedEffect(chatId) {
        attempt({ error = it }) {
            models = core.models()
            binding = if (chatId != null) core.binding(chatId) else core.defaultBinding()
        }
    }
    LaunchedEffect(core) { attempt({ error = it }) { providers = core.providers().associateBy { it.type } } }
    fun select(model: Model?) {
        saving = true
        scope.launch {
            attempt({ error = it }) {
                if (chatId != null) core.bind(chatId, model)
                else if (model != null) core.useDefaultModel(model.providerId, model.id)
                dismiss()
            }
            saving = false
        }
    }
    WindowDialog(show = true, title = if (chatId == null) "默认聊天模型" else "会话模型", onDismissRequest = dismiss) {
        LazyColumn(Modifier.fillMaxWidth().heightIn(max = 480.dp)) {
            error?.let { problem -> item { Text(problem, color = MiuixTheme.colorScheme.error) } }
            if (chatId != null) item { BasicComponent(title = "跟随默认模型", enabled = !saving, onClick = { select(null) }) }
            if (models == null && error == null) item { SmallTitle("读取模型中…") }
            if (models?.isEmpty() == true) item { SmallTitle("尚无模型，请从设置添加供应商与模型。") }
            items(models.orEmpty()) { model ->
                val selected = binding == Binding(model.providerId, model.id)
                BasicComponent(title = model.name, summary = model.providerName, enabled = !saving, onClick = { select(model) },
                    startAction = { ProviderImage(model.type, providers[model.type]?.plugin) },
                    endActions = { if (selected) Text("当前", color = MiuixTheme.colorScheme.primary) })
            }
        }
    }
}

@Composable
private fun ProviderImage(type: String, plugin: String?) {
    val owner = plugin ?: type.takeIf { it.startsWith("toolpkg:") }?.split(':')?.getOrNull(1)
    if (!owner.isNullOrBlank()) PackageLogo(owner, type, type)
    else LocalHost.current.Provider(type, Modifier.size(36.dp).squircleClip(10.dp), MiuixTheme.colorScheme.onSurface)
}

@Composable
private fun ProviderDialog(dismiss: () -> Unit) {
    val core = LocalCore.current
    val scope = rememberCoroutineScope()
    var catalog by remember { mutableStateOf(emptyList<Provider>()) }
    var selection by remember { mutableIntStateOf(0) }
    var name by remember { mutableStateOf("") }
    var endpoint by remember { mutableStateOf("") }
    var apiKey by remember { mutableStateOf("") }
    var model by remember { mutableStateOf("") }
    var providerId by remember { mutableStateOf<String?>(null) }
    var modelId by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var saving by remember { mutableStateOf(false) }
    val editable = providerId == null && !saving
    fun pick(index: Int) {
        selection = index
        name = catalog[index].name
        endpoint = catalog[index].endpoint
        apiKey = ""
        model = ""
    }
    LaunchedEffect(core) {
        attempt({ error = it }) {
            catalog = core.providers().filter { it.plugin == null && it.type !in setOf("LOCAL_GATEWAY", "OPENAI_CODEX") }
            check(catalog.isNotEmpty()) { "没有可用的内置供应商" }
            pick(0)
        }
    }
    WindowDialog(show = true, title = "添加默认聊天模型", onDismissRequest = { if (!saving) dismiss() }) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (catalog.isNotEmpty()) {
                WindowDropdownPreference(items = catalog.map { it.name }, selectedIndex = selection, title = "供应商",
                    enabled = editable, onSelectedIndexChange = ::pick, startAction = { ProviderImage(catalog[selection].type, null) })
                TextField(name, { name = it }, label = "配置名称", enabled = editable, singleLine = true)
                TextField(endpoint, { endpoint = it }, label = "服务地址", enabled = editable, singleLine = true)
                TextField(apiKey, { apiKey = it }, label = "API Key", enabled = editable, singleLine = true,
                    visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
                TextField(model, { model = it }, label = "模型 ID", enabled = !saving && modelId == null, singleLine = true)
                TextButton("保存并设为默认", {
                    saving = true
                    scope.launch {
                        attempt({ error = it }) {
                            val id = providerId ?: core.addProvider(catalog[selection], name, endpoint, apiKey).also {
                                providerId = it
                                apiKey = ""
                            }
                            val added = modelId ?: core.addModel(id, model).also { modelId = it }
                            core.useDefaultModel(id, added)
                            dismiss()
                        }
                        saving = false
                    }
                }, Modifier.fillMaxWidth(), enabled = !saving && name.isNotBlank() && model.isNotBlank() && endpoint.isNotBlank())
            } else if (error == null) Text("读取供应商中…")
            error?.let { Text(it, color = MiuixTheme.colorScheme.error) }
        }
    }
}
