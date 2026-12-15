plugins {
    id("org.jetbrains.kotlin.multiplatform")
    id("com.android.kotlin.multiplatform.library")
}

kotlin {
    jvmToolchain(21)
    android {
        namespace = "app.operit.core"
        compileSdk { version = release(37) { minorApiLevel = 2 } }
        minSdk = 24
    }
    jvm()
    sourceSets.commonMain.dependencies {
        api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.2")
        api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")
    }
}
