package app.operit

import app.operit.core.CoreLink
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.SendChannel
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.buffer
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.single
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

internal class AndroidCoreLink(private val handle: Long) : CoreLink {
    override suspend fun call(target: String, method: String, args: JsonObject): JsonElement =
        request(false, target, method, args).single()

    override fun watch(target: String, property: String, args: JsonObject): Flow<JsonElement> =
        request(true, target, property, args)

    private fun request(watch: Boolean, target: String, method: String, args: JsonObject) = callbackFlow<String> {
        val token = start(handle, watch, target, method, args.toString(), Sink(channel))
        check(token != 0L) { "CoreLink 未能提交请求" }
        awaitClose { release(token) }
    }.buffer(64).map { Json.parseToJsonElement(it) }.flowOn(Dispatchers.Default)

    private class Sink(private val channel: SendChannel<String>) {
        // A missing chunk corrupts the rest of the message. End the subscription visibly.
        fun receive(value: String): Boolean {
            val result = channel.trySend(value)
            if (result.isFailure && !result.isClosed) channel.close(IllegalStateException("CoreLink 接收队列已满"))
            return result.isSuccess
        }

        fun finish(error: String?): Boolean = channel.close(error?.let { IllegalStateException(it) })
    }

    private external fun start(
        handle: Long, watch: Boolean, target: String, method: String, args: String, sink: Sink,
    ): Long
    private external fun release(token: Long)
}
