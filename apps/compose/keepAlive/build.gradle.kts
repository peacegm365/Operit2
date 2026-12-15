plugins { id("com.android.library") }

val service = rootProject.file("../flutter/thirdparty/operit_keep_alive/android/src/main")
android {
    namespace = "app.operit.keep_alive"
    compileSdk = 37
    defaultConfig { minSdk = 24 }
    sourceSets.named("main") {
        manifest.srcFile(service.resolve("AndroidManifest.xml"))
        java.srcDir(service.resolve("java"))
        java.exclude("**/OperitKeepAlivePlugin.java")
        res.srcDir(service.resolve("res"))
    }
}
