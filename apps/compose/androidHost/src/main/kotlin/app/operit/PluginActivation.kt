package app.operit

import android.app.Activity
import android.os.Bundle
import android.os.ResultReceiver
import kotlinx.coroutines.*

/** Use the same identity validation for Plugin SDK cold starts and the launcher. */
class PluginSdkActivationActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    @Suppress("DEPRECATION")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val receiver = intent.getParcelableExtra<ResultReceiver>("result") ?: return finish()
        scope.launch {
            try {
                checkNotNull(AndroidSession(applicationContext).open()) { "请先打开 Operit 并确认本地存储" }
                receiver.send(0, Bundle())
            } catch (error: Exception) {
                if (error is CancellationException) throw error
                receiver.send(1, Bundle().apply { putString("error", error.message) })
            } finally { finish() }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
