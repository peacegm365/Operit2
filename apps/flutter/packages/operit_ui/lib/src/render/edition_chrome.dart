part of '../../edition_controls.dart';

class EditionScaffold extends StatelessWidget {
  const EditionScaffold({super.key, this.appBar, this.body, this.backgroundColor, this.resizeToAvoidBottomInset});
  final PreferredSizeWidget? appBar;
  final Widget? body;
  final Color? backgroundColor;
  final bool? resizeToAvoidBottomInset;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Scaffold(
        backgroundColor: backgroundColor,
        resizeToAvoidBottomInset: resizeToAvoidBottomInset,
        appBar: appBar,
        body: body,
      );
    }
    final resize = resizeToAvoidBottomInset ?? true;
    final keyboard = resize ? MediaQuery.viewInsetsOf(context).bottom : 0.0;
    return MiuixScaffold(
      containerColor: backgroundColor ?? MiuixTheme.of(context).colors.background,
      topBar: appBar,
      contentWindowInsets: EdgeInsets.zero,
      content: (insets) => Padding(
        padding: insets.copyWith(bottom: insets.bottom + keyboard),
        child: MediaQuery.removePadding(
          context: context,
          removeTop: appBar != null,
          child: Builder(builder: (context) => MediaQuery.removeViewInsets(
            context: context,
            removeBottom: resize,
            child: body ?? const SizedBox.shrink(),
          )),
        ),
      ),
    );
  }
}

class EditionAppBar extends StatelessWidget implements PreferredSizeWidget {
  const EditionAppBar({
    super.key,
    this.leading,
    this.automaticallyImplyLeading = true,
    this.title,
    this.actions,
    this.backgroundColor,
    this.leadingWidth,
    this.titleSpacing,
  });

  final Widget? leading;
  final bool automaticallyImplyLeading;
  final Widget? title;
  final List<Widget>? actions;
  final Color? backgroundColor;
  final double? leadingWidth;
  final double? titleSpacing;

  @override
  Size get preferredSize => const Size.fromHeight(kToolbarHeight);

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return AppBar(
        leading: this.leading,
        automaticallyImplyLeading: automaticallyImplyLeading,
        title: this.title,
        actions: actions,
        backgroundColor: backgroundColor,
        leadingWidth: leadingWidth,
        titleSpacing: titleSpacing,
      );
    }
    final showBack = automaticallyImplyLeading && Navigator.canPop(context);
    final title = this.title;
    final leading = this.leading ?? (!showBack ? null : EditionIconButton(
      onPressed: () => Navigator.maybePop(context),
      tooltip: MaterialLocalizations.of(context).backButtonTooltip,
      icon: MiuixIcon(vector: MiuixIcons.os4.back),
    ));
    if (title is Text && title.data != null) {
      return MiuixSmallTopAppBar(title: title.data!, color: backgroundColor,
        navigationIcon: leading, actions: actions);
    }
    final theme = MiuixTheme.of(context);
    return MiuixSurface(color: backgroundColor ?? theme.colors.background,
      child: SafeArea(bottom: false, child: SizedBox(height: kToolbarHeight, child: Row(children: [
        if (leading != null) SizedBox(width: leadingWidth ?? 48, child: leading),
        SizedBox(width: titleSpacing ?? 12),
        Expanded(child: DefaultTextStyle.merge(style: theme.textStyles.title3, child: title ?? const SizedBox.shrink())),
        ...?actions,
      ]))),
    );
  }
}

Future<T?> showEditionDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
  Color? barrierColor,
  bool useSafeArea = true,
  bool useRootNavigator = true,
}) {
  if (!_miuix) {
    return showDialog<T>(
      context: context,
      builder: builder,
      barrierDismissible: barrierDismissible,
      barrierColor: barrierColor,
      useSafeArea: useSafeArea,
      useRootNavigator: useRootNavigator,
    );
  }
  final navigator = Navigator.of(context, rootNavigator: useRootNavigator);
  final themes = InheritedTheme.capture(from: context, to: navigator.context);
  return navigator.push(editionDialogRoute<T>(
    context: context,
    builder: builder,
    barrierColor: barrierColor,
    barrierDismissible: barrierDismissible,
    useSafeArea: useSafeArea,
    themes: themes,
  ));
}

/// Expose the route for dialogs which may be removed by a host event.
RawDialogRoute<T> editionDialogRoute<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool barrierDismissible = true,
  Color? barrierColor,
  bool useSafeArea = true,
  CapturedThemes? themes,
}) {
  if (!_miuix) return DialogRoute<T>(context: context, builder: builder);
  final transition = isMiuixLargeScreen(context)
      ? MiuixPopupDefaults.largeDialogEnter
      : MiuixPopupDefaults.smallDialogEnter;
  return RawDialogRoute<T>(
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierDismissible: barrierDismissible,
    barrierColor: barrierColor ?? MiuixTheme.of(context).colors.windowDimming,
    traversalEdgeBehavior: TraversalEdgeBehavior.closedLoop,
    transitionDuration: transition.duration,
    transitionBuilder: (context, animation, secondary, child) => transition.build(
      context, animation.drive(CurveTween(curve: Curves.easeOutCubic)), child,
    ),
    pageBuilder: (context, animation, secondary) {
      Widget content = Builder(builder: builder);
      if (useSafeArea) content = SafeArea(child: content);
      final root = _popupRoot(content);
      return themes?.wrap(root) ?? root;
    },
  );
}

Future<DateTime?> showEditionDatePicker({
  required BuildContext context,
  required DateTime initialDate,
  required DateTime firstDate,
  required DateTime lastDate,
}) {
  if (!_miuix) {
    return showDatePicker(
      context: context,
      initialDate: initialDate,
      firstDate: firstDate,
      lastDate: lastDate,
    );
  }
  var selected = DateUtils.dateOnly(initialDate);
  final labels = MaterialLocalizations.of(context);
  return showEditionDialog<DateTime>(
    context: context,
    builder: (context) => EditionAlertDialog(
      scrollable: true,
      content: MiuixDatePicker(
        initialDate: initialDate,
        weekStart: labels.firstDayOfWeekIndex == 0 ? MiuixWeekStart.sunday : MiuixWeekStart.monday,
        firstDate: firstDate,
        lastDate: lastDate,
        onDateChanged: (value) => selected = value,
      ),
      actions: [
        MiuixTextButton(labels.cancelButtonLabel,
            onPressed: () => Navigator.pop(context)),
        MiuixTextButton(labels.okButtonLabel,
            onPressed: () => Navigator.pop(context, selected)),
      ],
    ),
  );
}

Future<T?> showEditionModalBottomSheet<T>({
  required BuildContext context, required WidgetBuilder builder,
  bool useRootNavigator = false, bool isScrollControlled = false, bool useSafeArea = false,
  bool? showDragHandle, BoxConstraints? constraints, Color? backgroundColor,
}) {
  if (!_miuix) {
    return showModalBottomSheet<T>(context: context, builder: builder, useRootNavigator: useRootNavigator,
      isScrollControlled: isScrollControlled, useSafeArea: useSafeArea, showDragHandle: showDragHandle,
      constraints: constraints, backgroundColor: backgroundColor);
  }
  return showGeneralDialog<T>(
    context: context, useRootNavigator: useRootNavigator,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    barrierColor: Colors.transparent, transitionDuration: Duration.zero,
    pageBuilder: (context, _, _) => _popupRoot(
      MiuixOverlayBottomSheet(
        show: true, renderInRootScaffold: false, insideMargin: Size.zero,
        backgroundColor: backgroundColor,
        dragHandleColor: showDragHandle == false ? Colors.transparent : null,
        sheetMaxWidth: constraints?.maxWidth ?? MiuixBottomSheetDefaults.maxWidth,
        onDismissRequest: () => Navigator.of(context).pop(),
        content: SafeArea(top: useSafeArea, left: useSafeArea, right: useSafeArea,
          child: ConstrainedBox(constraints: BoxConstraints(
            maxHeight: MediaQuery.sizeOf(context).height * (isScrollControlled ? 1 : 9 / 16)),
            child: MediaQuery.removeViewInsets(
              context: context, removeBottom: true, child: Builder(builder: builder),
            ),
          ),
        ),
      ),
    ),
  );
}

class EditionRefreshIndicator extends StatefulWidget {
  const EditionRefreshIndicator({super.key, required this.onRefresh, required this.child});
  final RefreshCallback onRefresh;
  final Widget child;

  @override
  State<EditionRefreshIndicator> createState() => _RefreshState();
}

class _RefreshState extends State<EditionRefreshIndicator> {
  bool _busy = false;

  Future<void> _refresh() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      await widget.onRefresh();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => !_miuix
      ? RefreshIndicator(onRefresh: widget.onRefresh, child: widget.child)
      : MiuixPullToRefresh(isRefreshing: _busy, onRefresh: _refresh, child: widget.child);
}

class EditionScrollbar extends StatelessWidget {
  const EditionScrollbar({
    super.key,
    this.controller,
    this.thumbVisibility,
    this.trackVisibility,
    this.thickness,
    this.radius,
    this.interactive,
    this.scrollbarOrientation,
    required this.child,
  });

  final ScrollController? controller;
  final bool? thumbVisibility;
  final bool? trackVisibility;
  final double? thickness;
  final Radius? radius;
  final bool? interactive;
  final ScrollbarOrientation? scrollbarOrientation;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return Scrollbar(
        controller: controller,
        thumbVisibility: thumbVisibility,
        trackVisibility: trackVisibility,
        thickness: thickness,
        radius: radius,
        interactive: interactive,
        scrollbarOrientation: scrollbarOrientation,
        child: child,
      );
    final ctrl = controller ?? PrimaryScrollController.maybeOf(context);
    if (ctrl == null) return child;
    final adapter = MiuixScrollBarAdapter(ctrl);
    final horizontal = scrollbarOrientation == ScrollbarOrientation.bottom || scrollbarOrientation == ScrollbarOrientation.top ||
        (child is ScrollView && (child as ScrollView).scrollDirection == Axis.horizontal) ||
        (child is SingleChildScrollView && (child as SingleChildScrollView).scrollDirection == Axis.horizontal);
    final width = thickness ?? MiuixScrollBarDefaults.thumbWidth;
    final bar = horizontal
        ? MiuixHorizontalScrollBar(adapter: adapter, thumbWidth: width, cornerRadius: radius?.x)
        : MiuixVerticalScrollBar(adapter: adapter, thumbWidth: width, cornerRadius: radius?.x);
    return Stack(fit: StackFit.passthrough, children: [child,
      Positioned.fill(child: Align(
        alignment: horizontal ? Alignment.bottomCenter : AlignmentDirectional.centerEnd,
        child: IgnorePointer(ignoring: interactive == false, child: bar),
      )),
    ]);
  }
}

class EditionBadge extends StatelessWidget {
  const EditionBadge({
    super.key,
    this.label,
    this.child,
    this.isLabelVisible = true,
    this.textColor,
    this.backgroundColor,
  });

  final Widget? label;
  final Widget? child;
  final bool isLabelVisible;
  final Color? textColor;
  final Color? backgroundColor;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return Badge(
        label: label,
        child: child,
        isLabelVisible: isLabelVisible,
        textColor: textColor,
        backgroundColor: backgroundColor,
      );
    if (!isLabelVisible) return child ?? const SizedBox.shrink();
    final badge = MiuixBadge(containerColor: backgroundColor, contentColor: textColor, child: label);
    return child == null ? badge : MiuixBadgedBox(badge: badge, child: child!);
  }
}
