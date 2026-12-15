package app.operit.core

import kotlinx.coroutines.flow.*
import kotlinx.serialization.json.*

private const val TARGET = "core/chatRuntimeHolderMain"
private const val WINDOW = "chatMessagesWindowFlow"

data class Permission(val id: String, val tool: String, val description: String, val parameters: List<Pair<String, String>>)
data class ChatState(val busy: Boolean, val permissions: List<Permission>)
data class HistoryCursor(val timestamp: Long, val offset: Int)
data class MessageWindow(val messages: List<Message>, val older: HistoryCursor?)
data class Message(val timestamp: Long, val sender: String, val text: String, val stream: MessageStream?)
class MessageStream internal constructor(val id: String, val text: Flow<String>)

fun OperitCore.state(id: String) = link.watch(TARGET, "chatStateFlow", chatArgs(id)).map { event ->
    val state = event.jsonObject
    ChatState(state.flag("isLoading"), state.getValue("toolPermissionRequests").jsonArray.map {
        val request = it.jsonObject
        check(request.text("chatId") == id)
        val tool = request.getValue("tool").jsonObject
        Permission(request.text("requestId"), tool.text("name"), request.text("description"),
            tool.getValue("parameters").jsonArray.map { arg -> arg.jsonObject.text("name") to arg.jsonObject.text("value") })
    })
}

suspend fun OperitCore.answer(chat: String, permission: Permission, allow: Boolean) {
    link.call(TARGET, "respondChatToolPermission", buildJsonObject {
        put("chatId", chat)
        put("requestId", permission.id)
        put("result", if (allow) "allow" else "deny")
    })
}

/** Keep tool payloads on the execution Core. History uses the same cursor and text budget as the live window. */
fun OperitCore.messages(id: String, before: HistoryCursor? = null): Flow<MessageWindow> {
    val args = buildJsonObject {
        put("chatId", id)
        put("beforeTimestamp", before?.timestamp)
        put("beforeTextOffset", before?.offset)
        put("textBytes", 12 * 1024)
        put("textLines", 64)
    }
    return link.watch(TARGET, WINDOW, args).map { event ->
        val window = event.jsonObject
        window.optional("error")?.let { error(it) }
        val older = (window["older"] as? JsonObject)?.let { HistoryCursor(it.text("timestamp").toLong(), it.text("offset").toInt()) }
        val rows = window.getValue("messages").jsonArray.map {
            val row = it.jsonObject
            val stream = (row["contentStream"] as? JsonObject)?.get("\$coreStream") as? JsonObject
            Message(row.text("timestamp").toLong(), row.text("sender"), row.text("text"),
                stream?.let { descriptor -> openStream(descriptor, args) })
        }
        MessageWindow(rows, older)
    }
}

private fun OperitCore.openStream(descriptor: JsonObject, source: JsonObject): MessageStream {
    val id = descriptor.text("streamId")
    val args = buildJsonObject {
        (descriptor["args"] as? JsonObject)?.forEach { (key, value) -> put(key, value) }
        put("streamId", id)
        put("\$coreRouteStreamSourceMethod", WINDOW)
        put("\$coreRouteStreamSourceMode", "watch")
        put("\$coreRouteStreamSourceArgs", source)
    }
    val edits = link.watch(descriptor.text("target"), descriptor.text("propertyName"), args)
    return MessageStream(id, edits.runningFold("") { current, edit ->
        val event = edit.jsonObject
        when (event.text("type")) {
            "chunk" -> current + event.text("value")
            "replace" -> event.text("value")
            "error" -> error(event.text("message"))
            else -> error("无法识别的消息事件")
        }
    }.drop(1).conflate())
}
