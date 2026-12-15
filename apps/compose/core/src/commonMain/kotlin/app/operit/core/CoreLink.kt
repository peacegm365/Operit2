package app.operit.core

import kotlinx.coroutines.flow.Flow
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** CoreLink's structured calls and subscriptions. Each collector owns its subscription. */
interface CoreLink {
    suspend fun call(target: String, method: String, args: JsonObject = JsonObject(emptyMap())): JsonElement
    fun watch(target: String, property: String, args: JsonObject = JsonObject(emptyMap())): Flow<JsonElement>
}
