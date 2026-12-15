// ignore_for_file: file_names

import 'package:operit_ui/edition_controls.dart';
import 'package:flutter/material.dart';

import 'package:operit2/l10n/AppLocalization.dart';

/// Keeps application targets readable and confirmation reachable on narrow screens.
Future<bool> showWorkspaceBrowserExternalNavigationDialog(
  BuildContext context,
  String url,
) async {
  final confirmed = await showEditionDialog<bool>(
    context: context,
    builder: (context) {
      final l10n = context.l10n;
      return EditionAlertDialog(
        title: Text(l10n.openExternalApplication),
        content: SingleChildScrollView(child: EditionSelectableText(url)),
        actions: <Widget>[
          EditionTextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text(l10n.cancel),
          ),
          EditionFilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text(l10n.open),
          ),
        ],
      );
    },
  );
  return confirmed == true;
}
