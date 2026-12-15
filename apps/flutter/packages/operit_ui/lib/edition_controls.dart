// The app and theme previews share the same edition-aware interactive widgets.
import 'dart:ui' show SemanticsRole;

import 'package:flutter/cupertino.dart' show DefaultCupertinoLocalizations;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_miuix/miuix.dart';

part 'src/render/edition_app.dart';
part 'src/render/edition_icons.dart';
part 'src/render/edition_buttons.dart';
part 'src/render/edition_fields.dart';
part 'src/render/edition_surfaces.dart';
part 'src/render/edition_selectors.dart';
part 'src/render/edition_menus.dart';
part 'src/render/edition_chrome.dart';

const usesMiuixControls = appFlavor == 'miuix';
const _miuix = usesMiuixControls;
