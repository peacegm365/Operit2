package app.operit

import android.app.Activity
import android.util.Log
import app.operit.core.CoreLink
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import org.json.JSONObject

/** One owner for system requests from this identity. All authorization remains in Android's Host. */
internal class AndroidOwner(private val activity: Activity) {
    private val host = AndroidCoreRuntime.get(activity)
    private val capabilities = OwnerSystemCapabilityChannel(activity, host)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var subscription: Job? = null
    private var ttsSequence = 0L
    private val service = "core/services.runtimeHostInteractionService"
    var foreground = false
    private val methods = mapOf(
        "app_notification" to "appNotification",
        "system_capture_screenshot" to "systemCaptureScreenshot", "system_language_code" to "systemLanguageCode",
        "system_recognize_text" to "systemRecognizeText", "system_operation" to "systemOperation",
        "file_open" to "fileOpen", "file_share" to "fileShare", "audio_play" to "audioPlay",
        "music_playback" to "musicPlayback", "bluetooth" to "bluetooth", "tts_synthesis" to "ttsSynthesis",
        "tts_playback" to "ttsPlayback", "local_inference" to "localInference", "web_visit" to "webVisit",
    )

    fun connect(link: CoreLink) {
        if (subscription?.isActive == true) return
        val kinds = buildJsonObject { putJsonArray("kinds") { methods.keys.forEach { add(it) } } }
        subscription = scope.launch {
            try {
                link.watch(service, "ownerHostInteractionEvents", kinds).collect { value ->
                    val request = value.jsonObject
                    val id = request.getValue("requestId").jsonPrimitive.content
                    scope.launch handle@{
                        if (request.getValue("kind").jsonPrimitive.content == "app_notification") {
                            notify(link, id, request)
                            return@handle
                        }
                        val response = try {
                            val key = methods.getValue(request.getValue("kind").jsonPrimitive.content)
                            val data = execute(key, request.getValue(key).jsonObject)
                            buildJsonObject { put(key, data) }
                        } catch (error: Exception) {
                            if (error is CancellationException) throw error
                            buildJsonObject { put("error", error.message ?: "Android host operation failed") }
                        }
                        try {
                            link.call(service, "respondOwnerHostInteraction", buildJsonObject {
                                put("requestId", id)
                                put("response", response)
                            })
                        } catch (error: Exception) {
                            if (error is CancellationException) throw error
                            Log.w("AndroidOwner", "Core rejected host response", error)
                        }
                    }
                }
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                Log.e("AndroidOwner", "Host event stream stopped", error)
            }
        }
    }

    private suspend fun notify(link: CoreLink, id: String, request: JsonObject) {
        try {
            if (!foreground) {
                val data = request.getValue("appNotification").jsonObject
                val chat = data["chatId"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                val params = buildJsonObject {
                    put("title", data.getValue("title"))
                    put("message", data.getValue("message"))
                    putJsonObject("activation") {
                        put("type", if (chat == null) "open_application" else "open_chat")
                        if (chat != null) put("chatId", chat)
                    }
                }
                execute("systemOperation", buildJsonObject {
                    put("operation", "send_notification")
                    put("paramsJson", params.toString())
                })
            }
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            Log.w("AndroidOwner", "Could not present notification", error)
        }
        try {
            link.call(service, "acknowledgeOwnerHostInteraction", buildJsonObject { put("requestId", id) })
        } catch (error: Exception) {
            if (error is CancellationException) throw error
            Log.w("AndroidOwner", "Could not acknowledge notification", error)
        }
    }

    private suspend fun execute(key: String, data: JsonObject): JsonElement {
        if (key == "webVisit") return withContext(Dispatchers.IO) {
            val response = Json.parseToJsonElement(host.webVisitOperation(data.toString())).jsonObject
            JsonObject(response + ("requestId" to data.getValue("requestId")))
        }
        val arguments = JSONObject(data.toString())
        val payload = arguments.keys().asSequence().associateWith { name ->
            arguments.opt(name).takeUnless { it == JSONObject.NULL }
        }.toMutableMap()
        if (key == "ttsPlayback") payload["ownerSequence"] = ++ttsSequence
        val method = if (key == "ttsSynthesis") "ownerTtsSynthesize" else "owner" + key.replaceFirstChar { it.uppercase() }
        return suspendCancellableCoroutine { result ->
            val handled = capabilities.handle(OwnerCall(method, payload), object : OwnerResult {
                override fun success(value: Any?) {
                    if (!result.isActive) return
                    try {
                        result.resume(Json.parseToJsonElement(JSONObject(value as Map<*, *>).toString()))
                    } catch (error: Exception) { result.resumeWithException(error) }
                }
                override fun error(code: String, message: String?, details: Any?) {
                    if (result.isActive) result.resumeWithException(IllegalStateException(message ?: code))
                }
            })
            if (!handled) result.resumeWithException(IllegalArgumentException(method))
        }
    }

    fun onActivityResult(request: Int, result: Int) = capabilities.onActivityResult(request, result)
    fun onPermissionsResult(request: Int) = capabilities.onRequestPermissionsResult(request)
    fun close() {
        scope.cancel()
        capabilities.release()
    }
}
