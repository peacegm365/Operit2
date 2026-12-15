package app.operit

import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

class RuntimeCoreLinkChannel(private val runtimeHost: AndroidRuntimeHost) {
    /** Connects Dart FFI to the runtime already owned by the Android host. */
    fun handle(call: MethodCall, result: MethodChannel.Result): Boolean {
        if (call.method != "connectCoreFfi") return false
        runtimeHost.runRuntime(result) {
            OperitRuntimeNative.connectCoreFfi(runtimeHost.ensureRuntimeHandle())
        }
        return true
    }
}

/** Keeps Flutter channel types out of the process host. */
internal fun <T> AndroidRuntimeHost.runRuntime(result: MethodChannel.Result, block: () -> T) {
    val main = android.os.Handler(android.os.Looper.getMainLooper())
    runBackground {
        try {
            val response = block()
            main.post { result.success(response) }
        } catch (error: Throwable) {
            main.post { result.error("RUNTIME_BRIDGE_ERROR", error.message, null) }
        }
    }
}
