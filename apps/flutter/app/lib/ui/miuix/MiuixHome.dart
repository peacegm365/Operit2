// ignore_for_file: file_names

import 'package:flutter/material.dart';
import 'package:flutter_miuix/miuix.dart';
import 'package:operit2/l10n/AppLocalization.dart';

/// Supplies the main screen's live conversation projection to the cached page.
class MiuixHomeIndex extends InheritedWidget {
  const MiuixHomeIndex({
    super.key,
    required this.index,
    required this.onSelect,
    required super.child,
  });

  final Widget index;
  final ValueChanged<int> onSelect;

  static MiuixHomeIndex of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<MiuixHomeIndex>()!;

  @override
  bool updateShouldNotify(MiuixHomeIndex oldWidget) =>
      index != oldWidget.index || onSelect != oldWidget.onSelect;
}

/// Root pages capture a backdrop for the navigation bar. Chat details never do.
class MiuixHome extends StatefulWidget {
  const MiuixHome({super.key, required this.tab, required this.child});

  static const bottomClearance = 88.0;
  final int tab;
  final Widget child;

  @override
  State<MiuixHome> createState() => _MiuixHomeState();
}

class _MiuixHomeState extends State<MiuixHome> {
  final _backdrop = MiuixLayerBackdrop();

  @override
  void dispose() {
    _backdrop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final home = MiuixHomeIndex.of(context);
    return MiuixScaffold(
      // AppContent applies the system insets and the page owns its header.
      contentWindowInsets: EdgeInsets.zero,
      containerColor: MiuixTheme.of(context).colors.background,
      content: (padding) => Padding(
        padding: padding,
        child: Stack(
          fit: StackFit.expand,
          children: [
            MiuixLayerBackdropCapture(
              backdrop: _backdrop,
              child: widget.child,
            ),
            Positioned(
              left: 20,
              right: 20,
              bottom: 12,
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 360),
                  child: MiuixGlassNavigationBar(
                    backdrop: _backdrop,
                    selectedIndex: widget.tab,
                    height: 62,
                    onSelect: (index) {
                      if (index == widget.tab) return;
                      FocusManager.instance.primaryFocus?.unfocus();
                      home.onSelect(index);
                    },
                    items: [
                      MiuixGlassNavigationItem(
                        icon: MiuixIcon(vector: MiuixIcons.os4.messages),
                        label: l10n.conversationListTitle,
                        contentDescription: l10n.conversationListTitle,
                      ),
                      MiuixGlassNavigationItem(
                        icon: MiuixIcon(vector: MiuixIcons.os4.gridView),
                        label: l10n.packageManager,
                        contentDescription: l10n.packageManager,
                      ),
                      MiuixGlassNavigationItem(
                        icon: MiuixIcon(vector: MiuixIcons.os4.settings),
                        label: l10n.settings,
                        contentDescription: l10n.settings,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Keeps the route-owned title and actions, including workspace controls.
class MiuixPageHeader extends StatelessWidget {
  const MiuixPageHeader({
    super.key,
    required this.title,
    required this.actions,
    required this.onLeading,
    required this.showBack,
    this.conversation = false,
  });

  final Widget title;
  final List<Widget> actions;
  final VoidCallback onLeading;
  final bool showBack;
  final bool conversation;

  @override
  Widget build(BuildContext context) {
    final theme = MiuixTheme.of(context);
    final local = MaterialLocalizations.of(context);
    return SafeArea(
      bottom: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
        child: Row(
          children: [
            MiuixGlassIconButton(
              onPressed: onLeading,
              tooltip: showBack ? local.backButtonTooltip : local.openAppDrawerTooltip,
              child: MiuixIcon(
                vector: showBack ? MiuixIcons.os4.back : MiuixIcons.os4.menu,
                size: 22,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: conversation
                  ? MiuixGlassPanel(
                      fill: theme.colors.surface,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                        child: title,
                      ),
                    )
                  : title,
            ),
            if (actions.isNotEmpty) ...[
              const SizedBox(width: 8),
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .38),
                child: MiuixGlassPanel(
                  fill: theme.colors.surface,
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(mainAxisSize: MainAxisSize.min, children: actions),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
