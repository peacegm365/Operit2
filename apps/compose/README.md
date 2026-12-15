# Operit Compose

`core` exposes the Kotlin Multiplatform client for Operit CoreLink. `ui` consumes that client from Compose `commonMain` and uses the upstream Miuix artifacts. Both have Android and JVM targets. `androidApp` is the Android launcher. `androidHost` connects the existing process host, JNI dispatcher and Android permissions. `keepAlive` packages the existing service implementation.

The Android client uses the existing `app.operit.miuix` release identity. An in-place installation requires the same signing certificate and an acceptable version code. The launcher reads the current identity before starting Core. The first-run screen offers private storage. It leaves confirmed configurations with missing directories untouched.

## Native inputs

The Gradle project starts in `apps/compose` and targets JDK 21 and Android SDK 37.2. The Android application module is `:app`. Release signing reads the same `RELEASE_*` properties as the existing Android launcher from `apps/compose/local.properties`. Prepare the existing Android runtime, bundled plugin assets and native Rust libraries separately following the repository’s [build guide](../../BUILDING.md). No Flutter engine or Dart application is launched. The source location and library filename of the shared JNI bridge still follow the original Android packaging layout.

* `../flutter/app/android/app/src/main/jniLibs/<abi>` and `assets/android-runtime/<abi>` provide the shell tools and root filesystem.
* `../flutter/native/operit-flutter-bridge/target/<rust-target>/<debug-or-release>` provides `liboperit_flutter_bridge.so` and `liboperit_local_llm.so`. The bridge must include `AndroidCoreLink.rs` from this revision.
* `../flutter/app/assets/operit/plugins` contains prepared plugin resources. The launcher reuses the application icon, model logos and their licenses from the existing tree.

## Coverage

This frontend uses calls, subscribed values and embedded message streams. The chat display is Core’s paginated text projection. Rich tool views, attachment input, general reverse streams, live video, embedded Compose DSL pages, full MCP management and other platform launchers remain outside this implementation. Android owner interactions and notification delivery are tied to the launcher Activity. Background work runs in the existing process service. The update entry is informational.

The [project skill](.claude/skills/create-component/SKILL.md) comes from the [Miuix repository](https://github.com/compose-miuix-ui/miuix/tree/main/.claude/skills/create-component) maintained by compose-miuix-ui contributors. Its upstream [Apache-2.0 license](.claude/skills/create-component/LICENSE) is included.
