package app.operit.core

import kotlin.io.encoding.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.*

private const val CHAT = "core/chatRuntimeHolderMain"
private const val APP = "core/application"
private const val PACKAGES = "$APP.packageManager"
private const val PREFS = "core/preferences.preferenceStorageManager"
private const val STORAGE = "core/repository.runtimeStorageRepository"
private const val AVATARS = "conversation_avatars.preferences.json"

internal fun JsonObject.text(key: String) = getValue(key).jsonPrimitive.content
internal fun JsonObject.optional(key: String) = get(key)?.jsonPrimitive?.contentOrNull
internal fun JsonObject.flag(key: String) = getValue(key).jsonPrimitive.boolean
internal fun chatArgs(id: String) = buildJsonObject { put("chatId", id) }

private fun JsonElement.chat(): Chat {
    val row = jsonObject
    return Chat(row.text("id"), row.text("title"), row.optional("workspaceId"), row.optional("workspaceName"),
        row.optional("group"), row.optional("parentChatId"), row.text("updatedAt"), row.text("messageCount").toLong(),
        row.flag("pinned"), row.flag("locked"), row.text("displayOrder").toLong())
}

data class Chat(
    val id: String, val title: String, val workspaceId: String?, val workspace: String?, val group: String?,
    val parentId: String?, val updatedAt: String, val count: Long, val pinned: Boolean, val locked: Boolean,
    val order: Long,
)
data class Workspace(val id: String, val name: String)
data class Model(val providerId: String, val providerName: String, val type: String, val id: String, val name: String)
data class Binding(val providerId: String, val modelId: String)
data class ChatContext(val window: Long, val limit: Long, val input: Long, val output: Long)
data class Extension(
    val id: String, val name: String, val kind: String, val description: String, val version: String,
    val active: Boolean, val state: String, val logoKey: String?, val hasUi: Boolean,
)

/** Stable proxy schemas live here. Screens never construct Link envelopes or use a platform handle. */
class OperitCore(internal val link: CoreLink) {
    suspend fun initialize() { link.call(CHAT, "initializeChatConfiguration") }

    val chats = link.watch(CHAT, "chatHistoryListItemsFlow").map { value ->
        value.jsonArray.map { it.chat() }.sortedWith(compareByDescending<Chat> { it.pinned }.thenBy { it.order })
    }.flowOn(Dispatchers.Default)

    val avatars = link.watch(PREFS, "preferencesFlow", buildJsonObject { put("fileName", AVATARS) })
        .map { prefs -> prefs.jsonObject.mapValues { it.value.jsonPrimitive.content } }

    suspend fun workspaces() = link.call("$APP.workspaceService", "listWorkspaces").jsonArray.map {
        Workspace(it.jsonObject.text("id"), it.jsonObject.text("name"))
    }

    suspend fun create(workspaceId: String?): String = link.call(CHAT, "createNewChat", buildJsonObject {
        put("setAsCurrentChat", false)
        put("workspaceId", workspaceId)
        put("sourceChatId", JsonNull)
        put("parentChatId", JsonNull)
        put("input", JsonNull)
    }).jsonPrimitive.content

    suspend fun configure(id: String, title: String, group: String?, avatar: ByteArray?) {
        if (title.isNotBlank()) rename(id, title.trim())
        if (!group.isNullOrBlank()) link.call(CHAT, "updateChatGroups", buildJsonObject {
            putJsonArray("chatIds") { add(id) }
            put("groupName", group.trim())
        })
        if (avatar != null) {
            require(id.matches(Regex("[a-zA-Z0-9_-]+")))
            val root = link.call(STORAGE, "themeAssetsDirPath").jsonPrimitive.content
            val path = "$root/chat-$id.jpg"
            link.call(STORAGE, "writeBase64", buildJsonObject {
                put("path", path)
                put("base64Content", Base64.encode(avatar))
            })
            link.call(PREFS, "setPreference", buildJsonObject {
                put("fileName", AVATARS)
                put("key", id)
                put("value", path)
            })
        }
    }

    suspend fun avatar(path: String): ByteArray? {
        val root = link.call(STORAGE, "themeAssetsDirPath").jsonPrimitive.content
        if (!path.startsWith("$root/") || !path.removePrefix("$root/").matches(Regex("[a-zA-Z0-9_-]+\\.[a-zA-Z]+"))) return null
        val data = link.call(STORAGE, "readBase64", buildJsonObject { put("path", path) })
        return data.jsonPrimitive.contentOrNull?.let { Base64.decode(it) }
    }

    suspend fun open(id: String) { link.call(CHAT, "switchChat", chatArgs(id)) }
    suspend fun rename(id: String, name: String) {
        require(name.isNotBlank())
        link.call(CHAT, "updateChatTitle", buildJsonObject { put("chatId", id); put("title", name.trim()) })
    }
    suspend fun pin(id: String, pinned: Boolean) {
        link.call(CHAT, "updateChatPinned", buildJsonObject { put("chatId", id); put("pinned", pinned) })
    }

    suspend fun send(id: String, message: String) {
        require(message.isNotBlank())
        link.call(CHAT, "sendUserMessage", buildJsonObject {
            put("promptFunctionType", "CHAT")
            put("chatIdOverride", id)
            put("participantId", JsonNull)
            put("messageText", message)
            put("proxySenderNameOverride", JsonNull)
            put("chatProviderIdOverride", JsonNull)
            put("chatModelIdOverride", JsonNull)
            putJsonArray("attachments") {}
            put("replyToMessage", JsonNull)
            putJsonObject("turnOptions") {
                put("persistTurn", true)
                put("notifyReply", JsonNull)
                put("hideUserMessage", false)
                put("disableWarning", false)
                put("continuation", JsonNull)
                put("chatInputSubmitRequestedHandled", false)
            }
        })
    }
    suspend fun stop(id: String) { link.call(CHAT, "cancelMessage", chatArgs(id)) }
    suspend fun context(id: String): ChatContext {
        val data = link.call(CHAT, "chatInputMenuSummary", chatArgs(id)).jsonObject
        return ChatContext(data.text("currentWindowSize").toLong(), data.text("maxContextTokens").toLong(),
            data.text("inputTokenCount").toLong(), data.text("outputTokenCount").toLong())
    }

    suspend fun models() = link.call("core/preferences.modelConfigManager", "getAllModelSummaries").jsonArray.map {
        val model = it.jsonObject
        Model(model.text("providerId"), model.text("providerName"), model.text("providerTypeId"),
            model.text("modelId"), model.optional("listedName") ?: model.text("modelId"))
    }
    suspend fun binding(id: String): Binding {
        val current = link.call(CHAT, "chatModelBinding", chatArgs(id)).jsonObject
        return Binding(current.text("providerId"), current.text("modelId"))
    }
    suspend fun bind(id: String, model: Model?) {
        link.call(CHAT, "setChatModelBinding", buildJsonObject {
            put("chatId", id)
            if (model == null) put("binding", JsonNull) else putJsonObject("binding") {
                put("providerId", model.providerId)
                put("modelId", model.id)
                put("followsChat", false)
            }
        })
    }

    val extensions = link.watch(APP, "extensionCatalogRevisionFlow").conflate().map {
        installedExtensions()
    }.flowOn(Dispatchers.Default)

    private suspend fun installedExtensions(): List<Extension> {
        val snapshot = link.call(APP, "getExtensionCatalogSnapshot").jsonObject
        return snapshot.getValue("installed").jsonArray.map { row ->
            val data = row.jsonObject
            Extension(data.text("id"), data.text("displayName"), data.text("kind"), data.text("description"),
                data.text("version"), data.text("activationState") in setOf("enabled", "aiVisible"),
                data.text("runtimeState"), data.optional("logoResourceKey"), data.flag("hasUi"))
        }
    }

    suspend fun toggle(item: Extension, enabled: Boolean) {
        val response = when (item.kind) {
            "toolpkg" -> link.call(PACKAGES, if (enabled) "enableToolPkgContainer" else "disableToolPkgContainer",
                buildJsonObject { put("containerPackageName", item.id) })
            "script" -> link.call(PACKAGES, if (enabled) "enablePackage" else "disablePackage",
                buildJsonObject { put("packageName", item.id) })
            "skill" -> link.call("$APP.skillRepository", "setSkillVisibleToAi",
                buildJsonObject { put("skillName", item.id); put("visible", enabled) })
            "a2a" -> link.call(APP, "setA2AEnabled", buildJsonObject { put("id", item.id); put("enabled", enabled) })
            else -> error("暂不支持此类扩展的启用操作")
        }
        // Script and ToolPkg operations return human-readable text on both success and failure.
        if (item.kind == "toolpkg" || item.kind == "script") {
            val entry = installedExtensions().find { it.kind == item.kind && it.id == item.id }
            check(entry?.active == enabled) { response.jsonPrimitive.contentOrNull ?: "未能更新扩展状态" }
        }
    }

    suspend fun logo(packageName: String): ByteArray? = withContext(Dispatchers.Default) {
        val logo = link.call(PACKAGES, "readToolPkgLogoBytes", buildJsonObject { put("packageName", packageName) })
        if (logo == JsonNull) return@withContext null
        val bytes = logo.jsonObject.getValue("bytes").jsonArray
        ByteArray(bytes.size) { bytes[it].jsonPrimitive.int.toByte() }
    }
}
