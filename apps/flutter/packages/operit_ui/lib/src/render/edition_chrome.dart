part of '../../edition_controls.dart';

class EditionScaffold extends StatelessWidget {
  const EditionScaffold({super.key, this.appBar, this.body, this.backgroundColor, this.resizeToAvoidBottomInset});
  final PreferredSizeWidget? appBar;
  final Widget? body;
  final Color? backgroundColor;
  final bool? resizeToAvoidBottomInset;

  @override
  Widget build(BuildContext context) {
    // The platform messenger and keyboard insets are owned by ScaffoldState.
    // Miuix handles the page surface, toolbar layout and popup host.
    return Scaffold(
      backgroundColor: _miuix ? Colors.transparent : backgroundColor,
      resizeToAvoidBottomInset: resizeToAvoidBottomInset,
      appBar: _miuix ? null : appBar,
      body: !_miuix ? body : MiuixScaffold(
        containerColor: backgroundColor ?? MiuixTheme.of(context).colors.background,
        topBar: appBar, contentWindowInsets: EdgeInsets.zero,
        content: (insets) => Padding(padding: insets, child: body),
      ),
    );
  }
}

class EditionAppBar extends AppBar {
  EditionAppBar({super.key, super.leading, super.automaticallyImplyLeading, super.title,
    super.actions, super.backgroundColor, super.leadingWidth, super.titleSpacing});

  @override
  State<AppBar> createState() => _miuix ? _TopBarState() : super.createState();
}

class _TopBarState extends State<AppBar> {
  @override
  Widget build(BuildContext context) {
    final showBack = widget.automaticallyImplyLeading && Navigator.canPop(context);
    final title = widget.title;
    final leading = widget.leading ?? (!showBack ? null : EditionIconButton(
      onPressed: () => Navigator.maybePop(context),
      tooltip: MaterialLocalizations.of(context).backButtonTooltip,
      icon: MiuixIcon(vector: MiuixIcons.os4.back),
    ));
    if (title is Text && title.data != null) {
      return MiuixSmallTopAppBar(title: title.data!, color: widget.backgroundColor,
        navigationIcon: leading, actions: widget.actions);
    }
    final theme = MiuixTheme.of(context);
    return MiuixSurface(color: widget.backgroundColor ?? theme.colors.background,
      child: SafeArea(bottom: false, child: SizedBox(height: kToolbarHeight, child: Row(children: [
        if (leading != null) SizedBox(width: widget.leadingWidth ?? 48, child: leading),
        SizedBox(width: widget.titleSpacing ?? 12),
        Expanded(child: DefaultTextStyle.merge(style: theme.textStyles.title3, child: title ?? const SizedBox.shrink())),
        ...?widget.actions,
      ]))),
    );
  }
}

Future<DateTime?> showEditionDatePicker<T>({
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
  var selected = initialDate;
  final localizations = MaterialLocalizations.of(context);
  final navigator = Navigator.of(context);
  return showGeneralDialog<DateTime>(
    context: context,
    barrierLabel: localizations.dialogLabel,
    barrierColor: Colors.black54,
    transitionDuration: Duration.zero,
    pageBuilder: (context, _, __) => MiuixPopupScope(
      establishRoot: true,
      child: MiuixPopupHost(
        child: MiuixOverlayDialog(
          show: true,
          renderInRootScaffold: false,
          onDismissRequest: () => navigator.pop(),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              MiuixDatePicker(
                initialDate: initialDate,
                currentDate: initialDate,
                firstDate: firstDate,
                lastDate: lastDate,
                onDateChanged: (value) => selected = value,
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  MiuixTextButton(localizations.cancelButtonLabel,
                      onPressed: () => navigator.pop()),
                  const SizedBox(width: 8),
                  MiuixTextButton(localizations.okButtonLabel,
                      onPressed: () => navigator.pop(selected)),
                ],
              ),
            ],
          ),
        ),
      ),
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
    pageBuilder: (context, _, _) => MiuixPopupScope(establishRoot: true,
      child: MiuixPopupHost(child: MiuixOverlayBottomSheet(
        show: true, renderInRootScaffold: false, insideMargin: Size.zero,
        backgroundColor: backgroundColor,
        sheetMaxWidth: constraints?.maxWidth ?? MiuixBottomSheetDefaults.maxWidth,
        onDismissRequest: () => Navigator.of(context).pop(),
        content: SafeArea(top: useSafeArea, left: useSafeArea, right: useSafeArea,
          child: ConstrainedBox(constraints: BoxConstraints(
            maxHeight: MediaQuery.sizeOf(context).height * (isScrollControlled ? 1 : 9 / 16)),
            child: Material(type: MaterialType.transparency, child: Builder(builder: builder)),
          ),
        ),
      )),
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

class EditionScrollbar extends Scrollbar {
  const EditionScrollbar({super.key, super.controller, super.thumbVisibility, super.trackVisibility,
    super.thickness, super.radius, super.interactive, super.scrollbarOrientation, required super.child});

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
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

class EditionBadge extends Badge {
  const EditionBadge({super.key, super.label, super.child, super.isLabelVisible, super.textColor, super.backgroundColor});
  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
    if (!isLabelVisible) return child ?? const SizedBox.shrink();
    final badge = MiuixBadge(containerColor: backgroundColor, contentColor: textColor, child: label);
    return child == null ? badge : MiuixBadgedBox(badge: badge, child: child!);
  }
}

class EditionSnackBar extends SnackBar {
  const EditionSnackBar({super.key, required super.content, super.duration, super.backgroundColor,
    super.behavior, super.padding, super.animation});

  @override
  SnackBar withAnimation(Animation<double> newAnimation, {Key? fallbackKey}) => !_miuix
      ? super.withAnimation(newAnimation, fallbackKey: fallbackKey)
      : EditionSnackBar(key: key ?? fallbackKey, content: content, duration: duration,
          backgroundColor: backgroundColor, behavior: behavior, padding: padding, animation: newAnimation);

  @override
  State<SnackBar> createState() => _miuix ? _NoticeState() : super.createState();
}

class _NoticeState extends State<SnackBar> implements MiuixSnackbarData {
  @override
  MiuixSnackbarVisuals get visuals => MiuixSnackbarVisuals(message: (widget.content as Text).data!);
  @override
  Future<void> dismiss() async => ScaffoldMessenger.of(context).hideCurrentSnackBar();
  @override
  Future<void> performAction() => dismiss();

  @override
  Widget build(BuildContext context) {
    final content = widget.content;
    final defaults = MiuixSnackbarDefaults.snackbarColors(context);
    final background = widget.backgroundColor ?? defaults.containerColor;
    final colors = MiuixSnackbarColors(containerColor: background, contentColor: defaults.contentColor,
      actionContainerColor: defaults.actionContainerColor, actionContentColor: defaults.actionContentColor,
      dismissActionContentColor: defaults.dismissActionContentColor);
    final margin = widget.padding ?? MiuixSnackbarDefaults.insideMargin;
    final notice = content is Text && content.data != null
        ? MiuixSnackbar(data: this, colors: colors, insideMargin: margin)
        : MiuixCard(colors: MiuixCardColors(color: background, contentColor: colors.contentColor),
            insideMargin: margin, child: DefaultTextStyle.merge(style: TextStyle(color: colors.contentColor), child: content));
    return SafeArea(top: false, child: FadeTransition(opacity: widget.animation ?? kAlwaysCompleteAnimation,
      child: Padding(padding: const EdgeInsets.all(12), child: notice)));
  }
}
