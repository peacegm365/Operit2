package app.operit

import android.content.Context
import app.operit.core.CoreLink
import app.operit.core.OperitCore
import java.io.File
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** Only first-run confirmation can create identity directories. Never replace a broken bootstrap. */
class AndroidSession(context: Context) {
    private val owner = (context as? android.app.Activity)?.let { AndroidOwner(it) }
    private val context = context.applicationContext
    private val host = AndroidCoreRuntime.get(this.context)

    suspend fun open(confirmNew: Boolean = false): OperitCore? = withContext(Dispatchers.IO) {
        val config = synchronized(host) {
            val stored = readConfig()
            if (stored == null || stored.get("confirmed") == false) {
                if (!confirmNew) return@withContext null
                initialize(stored)
            } else stored
        }
        val (runtime, workspace) = roots(config)
        for (dir in listOf(runtime, workspace)) {
            check(dir.isDirectory && dir.canRead() && dir.canWrite()) { "身份目录无法访问，请检查存储权限和路径\n$dir" }
        }
        host.setStorageRoots(runtime.absolutePath, workspace.absolutePath)
        val link: CoreLink = AndroidCoreLink(host.ensureRuntimeHandle())
        withContext(Dispatchers.Main.immediate) { owner?.connect(link) }
        val core = OperitCore(link)
        core.initialize()
        OperitCoreService.start(context)
        core
    }

    fun setForeground(visible: Boolean) { owner?.foreground = visible }
    fun onActivityResult(request: Int, result: Int) = owner?.onActivityResult(request, result) == true
    fun onPermissionsResult(request: Int) = owner?.onPermissionsResult(request) == true
    fun close() { owner?.close() }

    private fun readConfig(): JSONObject? {
        val result = JSONObject(OperitRuntimeNative.runtimeBootstrapRead(host.defaultRuntimeRootPath()))
        check(result.getBoolean("ok")) { result.getString("error") }
        check(result.has("value")) { "无法读取身份配置" }
        return if (result.isNull("value")) null else JSONObject(result.getString("value"))
    }

    private fun roots(config: JSONObject): Pair<File, File> {
        require(config.get("confirmed") == true)
        val current = config.getString("activeIdentityId")
        val entries = config.getJSONArray("identities")
        val ids = mutableSetOf<String>()
        repeat(entries.length()) {
            val entry = entries.getJSONObject(it)
            val id = entry.getString("id")
            require(id.matches(Regex("identity-[a-z0-9-]+")) && ids.add(id)) { "身份标识无效" }
            require(entry.getLong("createdAt") > 0 && entry.getString("name").trim().length <= 80)
        }
        require(current in ids) { "找不到当前身份" }
        fun path(key: String): File {
            val root = File(config.getString(key))
            require(root.isAbsolute) { "无效的数据根目录" }
            val folder = File(root, "identities/$current")
            require(folder.canonicalFile == File(root.canonicalFile, "identities/$current")) { "身份目录异常" }
            return folder
        }
        return path("runtimeRoot") to path("workspaceRoot")
    }

    private fun initialize(pending: JSONObject?): JSONObject {
        val now = System.currentTimeMillis()
        val defaults = host.defaultStoragePathsMap()
        val config = pending ?: run {
            val id = "identity-$now-${UUID.randomUUID()}"
            val owner = JSONObject().put("id", id).put("name", "").put("createdAt", now)
            JSONObject().put("activeIdentityId", id).put("identities", JSONArray().put(owner))
        }
        for ((key, path) in defaults) {
            require(config.optString(key).isBlank() || config.getString(key) == path) { "待确认数据使用了自定义目录，请先在原客户端确认" }
            val folder = File(path, "identities")
            check(!folder.exists() || folder.list()?.isEmpty() == true) { "检测到已有身份目录，已中止初始化以保护原数据" }
            config.put(key, path)
        }
        config.put("updatedAt", now).put("confirmed", true)
        val (runtime, workspace) = roots(config)
        val created = mutableListOf<File>()
        try {
            for (dir in listOf(runtime, workspace)) {
                check(dir.mkdirs()) { "无法创建身份目录" }
                created += dir
            }
            val saved = JSONObject(OperitRuntimeNative.runtimeBootstrapWrite(host.defaultRuntimeRootPath(), config.toString()))
            check(saved.getBoolean("ok")) { saved.getString("error") }
        } catch (error: Exception) {
            if (runCatching { readConfig()?.optBoolean("confirmed") != true }.getOrDefault(false)) {
                created.forEach { it.delete() } // Empty directories only.
            }
            throw error
        }
        return config
    }
}
