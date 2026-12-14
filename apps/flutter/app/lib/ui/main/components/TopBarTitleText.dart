// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:flutter_miuix/miuix.dart';

import 'package:operit2/core/application/OperitBuildIdentity.dart';
import 'package:operit_ui/operit_ui.dart';

class TopBarTitleText extends StatelessWidget {
  const TopBarTitleText({
    super.key,
    required this.primaryText,
    required this.contentColor,
    this.secondaryText = '',
  });

  final String primaryText;
  final String secondaryText;
  final Color contentColor;

  @override
  Widget build(BuildContext context) {
    if (operitMiuix) {
      final theme = MiuixTheme.of(context);
      return Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            primaryText,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textStyles.body1.copyWith(
              color: contentColor,
              fontWeight: FontWeight.w600,
            ),
          ),
          if (secondaryText.isNotEmpty)
            Text(
              secondaryText,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textStyles.footnote2.copyWith(
                color: theme.colors.onSurfaceVariantSummary,
              ),
            ),
        ],
      );
    }
    return ThemeTopBarTitle(
      primaryText: primaryText,
      secondaryText: secondaryText,
      contentColor: contentColor,
    );
  }
}
