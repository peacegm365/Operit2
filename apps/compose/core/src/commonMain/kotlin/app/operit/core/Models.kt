package app.operit.core

import kotlinx.serialization.json.*

private const val FUNCTIONS = "core/preferences.functionalConfigManager"
private const val APP = "core/application"

data class Provider(val type: String, val name: String, val endpoint: String, val plugin: String?)

suspend fun OperitCore.providers() = link.call(APP, "getProviderCatalogEntries").jsonArray.map {
    val provider = it.jsonObject
    Provider(provider.text("providerTypeId"), provider.text("displayName"), provider.text("defaultEndpoint"),
        provider.optional("pluginPackageName"))
}

suspend fun OperitCore.defaultBinding(): Binding {
    val data = link.call(FUNCTIONS, "getModelBindingForFunction", buildJsonObject { put("functionType", "CHAT") }).jsonObject
    return Binding(data.text("providerId"), data.text("modelId"))
}

suspend fun OperitCore.useDefaultModel(provider: String, model: String) {
    link.call(FUNCTIONS, "setModelForFunction", buildJsonObject {
        put("functionType", "CHAT")
        put("providerId", provider)
        put("modelId", model)
    })
}

suspend fun OperitCore.addProvider(provider: Provider, name: String, endpoint: String, apiKey: String): String {
    require(provider.plugin == null && name.isNotBlank() && endpoint.isNotBlank())
    val created = link.call(APP, "createProviderProfile", buildJsonObject {
        putJsonObject("provider") {
            put("id", "")
            put("name", name.trim())
            put("providerTypeId", provider.type)
            put("providerType", provider.type)
            put("authMethodId", JsonNull)
            put("endpoint", endpoint.trim())
            put("apiKey", apiKey.trim())
            put("useMultipleApiKeys", false)
            putJsonArray("apiKeyPool") {}
            put("currentKeyIndex", 0)
            put("keyRotationMode", "STICKY_FAILOVER")
            put("customHeaders", "{}")
            put("requestLimitPerMinute", 0)
            put("maxConcurrentRequests", 0)
            putJsonArray("models") {}
        }
    })
    return created.jsonObject.text("id")
}

suspend fun OperitCore.addModel(providerId: String, model: String): String =
    link.call("core/preferences.modelConfigManager", "createProviderModel", buildJsonObject {
        put("providerId", providerId)
        put("modelId", model.trim())
    }).jsonPrimitive.content
