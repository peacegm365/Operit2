package app.operit

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image as ComposeImage
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.runtime.remember
import androidx.core.graphics.drawable.toBitmap
import app.operit.compose.BuildConfig
import app.operit.ui.AppHost
import app.operit.ui.OperitApp
import coil3.compose.AsyncImage
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : ComponentActivity(), AppHost {
    private lateinit var session: AndroidSession
    private val chatRequests = Channel<String>(Channel.CONFLATED)
    override val requestedChats = chatRequests.receiveAsFlow()
    override val version get() = BuildConfig.VERSION_NAME

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        session = AndroidSession(this)
        if (savedInstanceState == null) acceptNotification(intent)
        setContent { OperitApp(this, session::open) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        acceptNotification(intent)
    }

    private fun acceptNotification(intent: Intent) {
        val extra = intent.getStringExtra("app.operit.notificationActivation") ?: return
        val decoded = NotificationActivationCodec.decode(extra) { _, _ -> }
        if (decoded is NotificationActivationDecode.Accepted) {
            decoded.activation["chatId"]?.takeIf { it.isNotBlank() }?.let { chatRequests.trySend(it) }
        }
    }

    override fun onStart() {
        super.onStart()
        session.setForeground(true)
    }

    override fun onStop() {
        session.setForeground(false)
        super.onStop()
    }

    override fun onDestroy() {
        session.close()
        super.onDestroy()
    }

    @Deprecated("Forward legacy Android Host permission requests")
    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        if (!session.onPermissionsResult(requestCode)) super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    }

    @Deprecated("Forward legacy Android Host activity results")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (!session.onActivityResult(requestCode, resultCode)) super.onActivityResult(requestCode, resultCode, data)
    }

    @Composable override fun Back(enabled: Boolean, onBack: () -> Unit) = BackHandler(enabled, onBack)

    @Composable override fun Logo(modifier: Modifier) {
        val icon = remember { applicationInfo.loadIcon(packageManager).toBitmap(320, 320).asImageBitmap() }
        ComposeImage(icon, "Operit2", modifier)
    }

    @Composable override fun Image(bytes: ByteArray, description: String, modifier: Modifier) {
        AsyncImage(model = bytes, contentDescription = description, modifier = modifier, contentScale = ContentScale.Fit)
    }

    @Composable override fun Provider(type: String, modifier: Modifier, tint: Color) {
        val id = when (type) {
            "ALIBABA_TOKEN_PLAN", "BAILIAN_TOKEN_PLAN", "QWEN_CLOUD", "QWEN_TOKEN_PLAN" -> "ALIYUN"
            else -> type
        }
        if (!id.matches(Regex("[A-Z0-9_]+"))) return
        val file = if (id == "INFINIAI") "$id.png" else "$id.svg"
        val colorFilter = if (id == "FOUR_ROUTER" || id == "INFINIAI") null else ColorFilter.tint(tint)
        AsyncImage(model = "file:///android_asset/flutter_assets/assets/model_logos/$file",
            contentDescription = type, modifier = modifier, colorFilter = colorFilter)
    }

    @Composable override fun avatarPicker(onImage: (ByteArray) -> Unit, onError: (String) -> Unit): () -> Unit {
        val scope = rememberCoroutineScope()
        val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
            if (uri != null) scope.launch {
                try {
                    onImage(withContext(Dispatchers.IO) { thumbnail(uri) })
                } catch (error: Exception) {
                    if (error is CancellationException) throw error
                    onError(error.message ?: "无法读取图片")
                }
            }
        }
        return { picker.launch("image/*") }
    }

    private fun thumbnail(uri: Uri): ByteArray {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true; inSampleSize = 1 }
        fun decode() = requireNotNull(contentResolver.openInputStream(uri)).use { BitmapFactory.decodeStream(it, null, options) }
        decode()
        require(options.outWidth > 0 && options.outHeight > 0) { "不是有效的图片" }
        options.inJustDecodeBounds = false
        while (maxOf(options.outWidth, options.outHeight) / options.inSampleSize > 768) options.inSampleSize *= 2
        val image = requireNotNull(decode()) { "无法解码头像" }
        val size = minOf(image.width, image.height)
        val square = Bitmap.createBitmap(image, (image.width - size) / 2, (image.height - size) / 2, size, size)
        val output = ByteArrayOutputStream()
        check(Bitmap.createScaledBitmap(square, 256, 256, true).compress(Bitmap.CompressFormat.JPEG, 90, output))
        return output.toByteArray()
    }

    override fun appPermissions() {
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
    }

    override fun storageAccess() {
        if (Build.VERSION.SDK_INT >= 30) {
            val settings = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName"))
            if (settings.resolveActivity(packageManager) != null) {
                startActivity(settings)
                return
            }
        }
        appPermissions()
    }
}
