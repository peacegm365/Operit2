pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "OperitCompose"
include(":core", ":ui", ":androidHost", ":app", ":keepAlive", ":embeddedShizuku", ":accessibilityCompanion", ":windowServer")
project(":app").projectDir = file("androidApp")
project(":embeddedShizuku").projectDir = file("../../tools/apps/builtin/android-shizuku")
project(":accessibilityCompanion").projectDir = file("../../tools/apps/builtin/android-accessibility")
project(":windowServer").projectDir = file("../../tools/apps/builtin/android-ui-server")
