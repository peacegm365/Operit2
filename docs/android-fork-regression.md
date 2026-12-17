# Android fork test identity and open regression investigation

## Independent installation

The normal Android application uses `app.operit.fork` and displays `Operit2 Fork`.
Debug retains the existing `.debug` suffix, producing `app.operit.fork.debug`
with the label `Operit2 Fork Debug`. Both data-rescue shortcuts target their
respective application IDs. Provider authorities and task affinities already
use `${applicationId}`.

The Kotlin namespace remains `app.operit`, including JNI class names and the
`app.operit.DataRescueActivity` class. The external-runtime module remains
`app.operit.module`; the accessibility companion retains its own package ID.
The fork is a separate Android application and starts with separate app data.
Installation and runtime behavior have not been verified.

## Evidence from the failed build

The reported failures after merge `231b03cd8aa330ac923d3f08e162ef7059ffd330`
were animation tearing, failure to enable Coding Suite, and repeated native
crashes. The installed application was subsequently rolled back. Its current
behavior and plugin version cannot reproduce the failed build.

A retained ARM64 build 70 archive identifies `231b03c` as its baseline. Its
build note also records local compilation fixes; the repository retains a
separate `codex/main-build-fixes` commit at
`a1d144ad2a1e48786dc3508553fccf1c3d7a4d20`. These are additional build inputs,
not proof that either the baseline or those fixes caused the runtime failure.

The archive's `libflutter.so` BuildId is
`ce400a0e62f9075ba1aa7c81c509dd274a5ba42d`, matching the retained crash records.
Its bundled Coding Suite is version `0.2.0`.

Several native crashes explicitly report
`Scudo ERROR: internal map failure (error desc=Out of memory)`. Retained process
maps contain approximately 65,000 mappings, near this device's
`vm.max_map_count=65530`, including approximately 30,000 Scudo secondary
mappings. This supports mapping exhaustion, but does not identify their
allocation source. Virtual address reservations are not physical RSS.

Failures occur on different threads. One raster stack fails while the Adreno
Vulkan driver allocates memory; another fails during a native bridge allocation.
This does not establish which subsystem exhausted the mappings. The retained
bridge library is stripped and does not provide usable source-line symbols.

The merge changes the Flutter SDK/Android engine pin from `operit.18` to
`operit.19`. `EnablePartialRepaint=true` already existed before the merge;
its causal relationship to tearing or the crashes remains unverified. No
rendering setting or device mapping limit was changed during this investigation.

## Coding Suite registration check

The actual `dist/main.js` from the retained APK was executed with the repository's
registration bridge and API runtime in Node. Top-level package initialization
and `registerToolPkg()` completed, returning `true`. Captured registrations
serialized successfully, referenced functions were exported, and all four UI
screen files existed in the archive.

This check uses placeholders for host IPC and UI screen references. It does not
execute the UI, storage operations, Rust registration parser, dependency
activation, or subsequent hooks. It therefore does not establish that enabling
the plugin in the failed application succeeds.

## Validation and remaining evidence

Source/XML assertions passed for the fork application ID, debug suffix, labels,
rescue shortcuts, provider authorities and task affinities. No build, APK
packaging, toolchain installation, app installation, or live model/CLI request
was performed.

Animation tearing, Coding Suite activation and native crash recovery remain
unverified. The next useful evidence is the fork's exact plugin activation error
with its loading phase, and a fresh crash record together with its matching
unstripped native symbols. The application must be tested as the separate fork;
the currently usable rolled-back installation should be preserved.
