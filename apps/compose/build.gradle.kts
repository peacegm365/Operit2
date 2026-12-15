plugins {
    id("org.jetbrains.kotlin.android") version "2.4.21" apply false
    id("org.jetbrains.kotlin.multiplatform") version "2.4.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("org.jetbrains.compose") version "1.13.0-rc01" apply false
    id("com.android.kotlin.multiplatform.library") version "9.5.3" apply false
    id("com.android.application") version "9.5.3" apply false
    id("com.android.library") version "9.5.3" apply false
    id("dev.rikka.tools.refine") version "4.4.0" apply false
    id("dev.rikka.tools.materialthemebuilder") version "1.5.1" apply false
}

// The accessibility project copies signing configurations from the Android launcher.
project(":accessibilityCompanion").evaluationDependsOn(":app")
