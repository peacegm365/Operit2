// ignore_for_file: file_names

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show appFlavor;

/// Matches the development identity selected by the native Debug build.
const operitDebugVariant = kDebugMode;

/// Flutter sets this from the Android Gradle product flavor.
const operitMiuix = appFlavor == 'miuix';

/// Identifies this application in Flutter surfaces and browser window titles.
const operitAppDisplayName = operitMiuix
    ? (operitDebugVariant ? 'Operit2 Miuix Debug' : 'Operit2 Miuix')
    : (operitDebugVariant ? 'Operit2 Debug' : 'Operit2');
