import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

val signing = Properties().apply {
    val local = rootProject.file("local.properties")
    if (local.isFile) local.inputStream().use { load(it) }
}
val androidRuntime = rootProject.file("../flutter/app/android/app/src/main")
val nativeTarget = rootProject.file("../flutter/native/operit-flutter-bridge/target")
val assetsRoot = rootProject.file("../flutter/app/assets")
val abis = mapOf("arm64-v8a" to "aarch64-linux-android", "armeabi-v7a" to "armv7-linux-androideabi", "x86_64" to "x86_64-linux-android")

val ready = abis.filter { (abi, _) -> androidRuntime.resolve("jniLibs/$abi").isDirectory }

android {
    namespace = "app.operit.compose"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "app.operit.miuix"
        ndk.abiFilters.addAll(ready.keys)
        minSdk = 24
        targetSdk = 37
        versionCode = 71
        versionName = "2.0.0"
    }
    buildFeatures { compose = true; buildConfig = true }
    signingConfigs.create("release") {
        storeFile = signing.getProperty("RELEASE_STORE_FILE")?.let { file(it) }
        storePassword = signing.getProperty("RELEASE_STORE_PASSWORD")
        keyAlias = signing.getProperty("RELEASE_KEY_ALIAS")
        keyPassword = signing.getProperty("RELEASE_KEY_PASSWORD")
    }
    buildTypes {
        configureEach {
            val suffix = if (name == "debug") ".debug" else ""
            manifestPlaceholders["operitAccessibilityPackage"] = "app.operit.accessibility$suffix"
        }
        debug { applicationIdSuffix = ".debug" }
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
    packaging {
        resources.excludes += "META-INF/versions/**/OSGI-INF/MANIFEST.MF"
        jniLibs.useLegacyPackaging = true
    }
}

kotlin { jvmToolchain(21) }
configurations.configureEach { exclude(group = "androidx.appcompat", module = "appcompat") }
dependencies {
    implementation(project(":androidHost"))
    implementation(project(":ui"))
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("io.coil-kt.coil3:coil-compose:3.3.0")
    implementation("io.coil-kt.coil3:coil-svg:3.3.0")
}

// Consume only prepared native artifacts. A missing ABI payload must fail packaging,
// before an installed client can open an identity with an incomplete Host.
abstract class StageHost : Sync() {
    @get:OutputDirectory abstract val outputDirectory: DirectoryProperty
}
androidComponents.onVariants { variant ->
    val profile = requireNotNull(variant.buildType)
    val suffix = profile.replaceFirstChar { it.uppercase() }
    val companions = listOf("accessibilityCompanion" to "operit-accessibility.apk", "windowServer" to "operit-ui-server.jar")
        .map { (module, filename) ->
            val files = configurations.create("${profile}${module}Payload") { isCanBeConsumed = false }
            dependencies.add(files.name, dependencies.project(mapOf("path" to ":$module", "configuration" to "${profile}Apk")))
            files to filename
        }
    val native = tasks.register<StageHost>("stage${suffix}CoreLibraries") {
        into(outputDirectory)
        ready.forEach { (abi, target) ->
            into(abi) {
                from(androidRuntime.resolve("jniLibs/$abi")) { exclude("liboperit_flutter_bridge.so", "liboperit_local_llm.so") }
                from(nativeTarget.resolve("$target/$profile")) { include("liboperit_flutter_bridge.so", "liboperit_local_llm.so") }
            }
        }
    }
    val assets = tasks.register<StageHost>("stage${suffix}HostAssets") {
        into(outputDirectory)
        from(assetsRoot) {
            include("operit/plugins/**", "model_logos/**")
            into("flutter_assets/assets")
        }
        ready.keys.forEach { abi ->
            from(androidRuntime.resolve("assets/android-runtime/$abi")) { into("android-runtime/$abi") }
        }
        companions.forEach { (payload, filename) ->
            dependsOn(payload)
            from(payload) { include("*.apk"); into("companions"); rename { filename } }
        }
    }
    variant.sources.jniLibs!!.addGeneratedSourceDirectory(native) { it.outputDirectory }
    variant.sources.assets!!.addGeneratedSourceDirectory(assets) { it.outputDirectory }
    tasks.matching { it.name == "pre${suffix}Build" }.configureEach {
        doFirst {
            check(ready.isNotEmpty()) { "Prepare the Operit Android runtime first" }
            check(assetsRoot.resolve("operit/plugins/buildin").listFiles()?.any { !it.name.startsWith('.') } == true) { "Missing bundled plugin assets" }
            ready.forEach { (abi, target) ->
                val inputs = listOf("libbash.so", "liboperit_busybox.so", "liboperit_loader.so", "liboperit_proot.so")
                    .map { androidRuntime.resolve("jniLibs/$abi/$it") } +
                    listOf("rootfs.tar.gz.bin", "rootfs.tar.gz.bin.sha256").map { androidRuntime.resolve("assets/android-runtime/$abi/$it") } +
                    listOf("liboperit_flutter_bridge.so", "liboperit_local_llm.so").map { nativeTarget.resolve("$target/$profile/$it") }
                inputs.forEach { check(it.isFile) { "Missing Android Host artifact $it" } }
            }
        }
    }
}
