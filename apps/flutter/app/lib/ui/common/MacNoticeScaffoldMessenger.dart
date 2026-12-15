// ignore_for_file: file_names

import 'package:operit_ui/edition_controls.dart';
import 'package:flutter/material.dart';

import '../../core/host/AppToastController.dart';

/// The application never consumes a ScaffoldFeatureController. Capture the
/// standard messenger before async work, or write to the Miuix notice host.
class AppNoticeMessenger {
  AppNoticeMessenger._(this._standard, this._source);
  final BuildContext _source;
  bool get mounted => _source.mounted && (_standard?.mounted ?? true);
  final ScaffoldMessengerState? _standard;

  static AppNoticeMessenger of(BuildContext context) => usesMiuixControls
      ? AppNoticeMessenger._(null, context)
      : AppNoticeMessenger._(ScaffoldMessenger.of(context), context);

  static AppNoticeMessenger? maybeOf(BuildContext context) {
    if (usesMiuixControls) return AppNoticeMessenger._(null, context);
    final messenger = ScaffoldMessenger.maybeOf(context);
    return messenger == null ? null : AppNoticeMessenger._(messenger, context);
  }

  void hideCurrentSnackBar() {
    if (usesMiuixControls) {
      AppToastController.instance.dismissLatestSnackBar();
    } else {
      _standard!.hideCurrentSnackBar();
    }
  }

  void showSnackBar(AppSnackNotice notice) {
    if (usesMiuixControls) {
      _publishNotice(notice.content, notice.duration);
    } else {
      _standard!.showSnackBar(SnackBar(
        content: notice.content,
        duration: notice.duration,
        behavior: notice.behavior,
        backgroundColor: notice.backgroundColor,
      ));
    }
  }
}

class AppSnackNotice {
  const AppSnackNotice({
    required this.content,
    this.duration = const Duration(seconds: 4),
    this.behavior,
    this.backgroundColor,
  });

  final Widget content;
  final Duration duration;
  final SnackBarBehavior? behavior;
  final Color? backgroundColor;
}

void _publishNotice(Widget content, Duration duration, {SnackBarAction? action}) {
  final text = _noticeText(content);
  AppToastController.instance.show(
    text,
    duration: noticeDurationForSnackBar(text, duration),
    source: AppNoticeSource.snackBar,
    selectable: content is EditionSelectableText || content is SelectableText,
    actionLabel: action?.label,
    onAction: action?.onPressed,
  );
}

/// Routes every snack bar into the top-right notice stack.
class MacNoticeScaffoldMessenger extends ScaffoldMessenger {
  /// Creates a messenger that presents snack bars as corner notices.
  const MacNoticeScaffoldMessenger({super.key, required super.child});

  /// Creates the state that owns the redirected snack-bar calls.
  @override
  MacNoticeScaffoldMessengerState createState() =>
      MacNoticeScaffoldMessengerState();
}

/// Presents snack bars through [AppToastController] and clears the bottom slot.
class MacNoticeScaffoldMessengerState extends ScaffoldMessengerState {
  /// Publishes the snack bar text as a corner notice and removes the bottom bar.
  @override
  ScaffoldFeatureController<SnackBar, SnackBarClosedReason> showSnackBar(
    SnackBar snackBar, {
    AnimationStyle? snackBarAnimationStyle,
  }) {
    final controller = super.showSnackBar(
      const SnackBar(
        content: SizedBox.shrink(),
        duration: Duration.zero,
        padding: EdgeInsets.zero,
        behavior: SnackBarBehavior.floating,
      ),
      snackBarAnimationStyle: AnimationStyle.noAnimation,
    );
    super.removeCurrentSnackBar();
    _publishNotice(snackBar.content, snackBar.duration, action: snackBar.action);
    return controller;
  }

  /// Dismisses the newest snack-bar notice.
  @override
  void hideCurrentSnackBar({
    SnackBarClosedReason reason = SnackBarClosedReason.hide,
  }) {
    AppToastController.instance.dismissLatestSnackBar();
  }

  /// Dismisses the newest snack-bar notice without a bottom-bar animation.
  @override
  void removeCurrentSnackBar({
    SnackBarClosedReason reason = SnackBarClosedReason.remove,
  }) {
    AppToastController.instance.dismissLatestSnackBar();
  }

  /// Dismisses every snack-bar notice.
  @override
  void clearSnackBars() {
    AppToastController.instance.clearSnackBars();
  }
}

/// Reads the notice text from a snack bar whose content is a text widget.
String readSnackBarNoticeText(SnackBar snackBar) => _noticeText(snackBar.content);

String _noticeText(Widget content) {
  final text = _readNoticeText(content).trim();
  if (text.isEmpty) {
    throw ArgumentError.value(
      content.runtimeType,
      'content',
      'SnackBar content has no notice text',
    );
  }
  return text;
}

/// Uses a caller duration when it is not Flutter's four-second snack bar time.
Duration noticeDurationForSnackBar(String text, Duration snackBarDuration) {
  if (snackBarDuration == const Duration(seconds: 4)) {
    return appNoticeReadingDuration(text);
  }
  return snackBarDuration;
}

/// Reads plain text from the snack bar content widget.
String _readNoticeText(Widget widget) {
  return switch (widget) {
    Text(:final data, :final textSpan) => data ?? textSpan!.toPlainText(),
    EditionSelectableText(:final data) => data,
    SelectableText(:final data, :final textSpan) =>
      data ?? textSpan!.toPlainText(),
    RichText(:final text) => text.toPlainText(),
    _ => throw ArgumentError.value(
      widget.runtimeType,
      'content',
      'SnackBar content must be a text widget',
    ),
  };
}
