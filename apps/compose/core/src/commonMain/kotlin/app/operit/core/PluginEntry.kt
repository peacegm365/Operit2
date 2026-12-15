package app.operit.core

import kotlinx.serialization.json.*

private const val PACKAGES = "core/application.packageManager"

class PluginEntry internal constructor(internal val data: JsonObject) {
    val title = data.text("title")
    val description = data.text("description")
    val owner = data.text("containerPackageName")
    val id = data.text("entryId")
    val actionable = data["action"] is JsonObject
}

suspend fun OperitCore.pluginEntries(): List<PluginEntry> = link.call(PACKAGES, "getToolPkgNavigationEntries",
    buildJsonObject { put("useEnglish", false) }).jsonArray.map { PluginEntry(it.jsonObject) }

suspend fun OperitCore.activate(entry: PluginEntry) {
    val hook = entry.data.getValue("action").jsonObject
    link.call(PACKAGES, "runToolPkgNavigationEntryAction", buildJsonObject {
        put("containerPackageName", entry.owner)
        put("entryId", entry.id)
        put("functionName", hook.text("functionName"))
        put("inlineFunctionSource", hook.optional("functionSource"))
        putJsonObject("eventPayload") {
            for (field in listOf("entryId", "routeId", "surface", "title", "description")) put(field, entry.data.getValue(field))
        }
    })
}
