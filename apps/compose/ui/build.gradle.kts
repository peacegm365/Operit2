plugins {
    id("org.jetbrains.kotlin.multiplatform")
    id("com.android.kotlin.multiplatform.library")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.compose")
}

kotlin {
    jvmToolchain(21)
    android {
        namespace = "app.operit.ui"
        compileSdk { version = release(37) { minorApiLevel = 2 } }
        minSdk = 24
    }
    jvm()
    sourceSets.commonMain.dependencies {
        api(project(":core"))
        api("org.jetbrains.compose.foundation:foundation:1.13.0-rc01")
        val miuix = "0.9.5-rc03"
        for (module in listOf("ui", "preference", "icons-symbol", "glass", "blur", "squircle")) {
            implementation("top.yukonga.miuix.kmp:miuix-$module:$miuix")
        }
    }
}
