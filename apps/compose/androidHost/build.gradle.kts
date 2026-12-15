import java.util.Properties

plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

val host = rootProject.file("../flutter/app/android/app/src/main")
val tools = rootProject.file("../../tools/apps/builtin")
val accessibility = Properties().apply {
    tools.resolve("android-accessibility/version.properties").inputStream().use { load(it) }
}
android {
    namespace = "app.operit"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    buildFeatures { buildConfig = true; aidl = true }
    defaultConfig {
        minSdk = 24
        buildConfigField("boolean", "OPERIT_EXTERNAL_RUNTIME", "false")
        buildConfigField("int", "OPERIT_ACCESSIBILITY_VERSION_CODE", accessibility.getProperty("versionCode"))
    }
    buildTypes.configureEach {
        val suffix = if (name == "debug") ".debug" else ""
        val companion = "app.operit.accessibility$suffix"
        buildConfigField("String", "OPERIT_ACCESSIBILITY_PACKAGE", "\"$companion\"")
    }
    sourceSets.named("main") {
        res.srcDir(host.resolve("res"))
        aidl.srcDirs(tools.resolve("android-accessibility/contract/src/main/aidl"),
            tools.resolve("android-ui-server/contract/src/main/aidl"))
        java.srcDir(rootProject.file("../flutter/thirdparty/webview_flutter_android/android/src/main/java"))
        assets.srcDir(rootProject.file("../flutter/thirdparty/webview_flutter_android/android/src/main/assets"))
        java.include("**/HostWebVisitManager.java")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}
kotlin {
    jvmToolchain(21)
    sourceSets.named("main") {
        kotlin.srcDir(host.resolve("kotlin"))
        kotlin.exclude("**/AndroidPlatformChannel.kt", "**/RuntimeMethodChannelRouter.kt", "**/MainActivity.kt",
            "**/DocumentInputChannel.kt", "**/ExternalRuntimeChannel.kt", "**/IncomingFileChannel.kt",
            "**/NativeCrashChannel.kt", "**/RuntimeCoreLinkChannel.kt",
            "**/DataRescueActivity.kt", "**/AndroidStorageAccess.kt",
            "**/PluginSdkActivationActivity.kt")
    }
}
configurations.configureEach { exclude(group = "androidx.appcompat", module = "appcompat") }
dependencies {
    api(project(":core"))
    implementation(project(":keepAlive"))
    implementation("androidx.core:core-ktx:1.16.0")
    implementation(project(":embeddedShizuku"))
    implementation("com.github.topjohnwu.libsu:core:6.0.0")
    for (language in listOf("", "-chinese", "-japanese", "-korean")) {
        implementation("com.google.mlkit:text-recognition$language:16.0.1")
    }
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
}
