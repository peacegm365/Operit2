part of '../../edition_controls.dart';

class EditionCard extends Card {
  const EditionCard({super.key, super.child, super.color, super.shape, super.margin, super.elevation});
  const EditionCard.filled({super.key, super.child, super.color, super.shape, super.margin}) : super.filled();
  const EditionCard.outlined({super.key, super.child, super.color, super.margin, super.clipBehavior}) : super.outlined();

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
    final colors = MiuixTheme.of(context).colors;
    return Padding(
      padding: margin ?? const EdgeInsets.all(4),
      child: MiuixCard(
        colors: MiuixCardColors(color: color ?? colors.surfaceContainer, contentColor: colors.onSurfaceContainer),
        child: child,
      ),
    );
  }
}

class EditionListTile extends ListTile {
  const EditionListTile({
    super.key, super.title, super.subtitle, super.leading, super.trailing, super.dense,
    super.onTap, super.enabled, super.contentPadding, super.horizontalTitleGap,
    super.iconColor, super.minLeadingWidth, super.minTileHeight, super.minVerticalPadding,
    super.selected, super.selectedTileColor, super.shape, super.textColor, super.visualDensity,
  });

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
    final theme = MiuixTheme.of(context);
    final colors = theme.colors;
    final foreground = !enabled ? colors.disabledOnSurface : selected ? colors.primary : textColor ?? colors.onSurface;
    final compact = dense == true || visualDensity == VisualDensity.compact;
    return Semantics(
      selected: selected,
      child: ColoredBox(
        color: selected ? selectedTileColor ?? colors.primaryContainer : Colors.transparent,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: minTileHeight ?? (compact ? 38 : 48)),
          child: IconTheme.merge(
            data: IconThemeData(color: iconColor ?? foreground),
            child: MiuixBasicComponent(
              enabled: enabled,
              onClick: enabled ? onTap : null,
              startAction: leading == null ? null : ConstrainedBox(
                constraints: BoxConstraints(minWidth: minLeadingWidth ?? 0), child: leading),
              endActions: trailing == null ? null : [trailing!],
              insideMargin: contentPadding ?? EdgeInsets.symmetric(
                horizontal: 16, vertical: minVerticalPadding ?? (compact ? 6 : 12)),
              content: [
                if (title != null) DefaultTextStyle.merge(
                  style: (compact ? theme.textStyles.body1 : theme.textStyles.main).copyWith(color: foreground),
                  child: title!,
                ),
                if (subtitle != null) DefaultTextStyle.merge(
                  style: theme.textStyles.body2.copyWith(color: colors.onSurfaceVariantSummary),
                  child: subtitle!,
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class EditionDivider extends Divider {
  const EditionDivider({super.key, super.height, super.thickness, super.indent, super.endIndent, super.color});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : SizedBox(
    height: height ?? 16,
    child: Center(child: Padding(
      padding: EdgeInsetsDirectional.only(start: indent ?? 0, end: endIndent ?? 0),
      child: MiuixHorizontalDivider(color: color, thickness: thickness ?? MiuixDividerDefaults.thickness),
    )),
  );
}

class EditionVerticalDivider extends VerticalDivider {
  const EditionVerticalDivider({super.key, super.width, super.thickness, super.color});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : SizedBox(
    width: width ?? 16,
    child: Center(child: MiuixVerticalDivider(color: color, thickness: thickness ?? MiuixDividerDefaults.thickness)),
  );
}

class EditionCircularProgressIndicator extends CircularProgressIndicator {
  const EditionCircularProgressIndicator({super.key, super.color, super.backgroundColor, super.strokeWidth, super.value});

  @override
  State<CircularProgressIndicator> createState() => _miuix ? _ProgressState<CircularProgressIndicator>() : super.createState();
}

class EditionLinearProgressIndicator extends LinearProgressIndicator {
  const EditionLinearProgressIndicator({super.key, super.color, super.backgroundColor,
    super.minHeight, super.value, super.borderRadius, super.semanticsLabel});

  @override
  State<LinearProgressIndicator> createState() => _miuix ? _ProgressState<LinearProgressIndicator>() : super.createState();
}

class _ProgressState<T extends ProgressIndicator> extends State<T> {
  @override
  Widget build(BuildContext context) {
    final input = widget;
    final defaults = MiuixProgressIndicatorDefaults.defaultColors(context);
    final colors = MiuixProgressIndicatorColors(
      foregroundColor: input.color ?? defaults.foregroundColor,
      disabledForegroundColor: defaults.disabledForegroundColor,
      backgroundColor: input.backgroundColor ?? defaults.backgroundColor,
    );
    final value = input.value;
    return Semantics(
      label: input.semanticsLabel,
      value: value == null ? null : '${(value * 100).round()}%',
      child: input is LinearProgressIndicator
          ? MiuixLinearProgressIndicator(progress: value, colors: colors, height: input.minHeight ?? 6)
          : MiuixCircularProgressIndicator(progress: value, colors: colors,
              strokeWidth: (input as CircularProgressIndicator).strokeWidth ?? 3),
    );
  }
}

class EditionDialog extends Dialog {
  const EditionDialog({super.key, super.child, super.backgroundColor, super.insetPadding,
    super.shape, super.elevation, super.clipBehavior, super.constraints}) : _full = false;
  const EditionDialog.fullscreen({super.key, super.child, super.backgroundColor}) : _full = true, super.fullscreen();
  final bool _full;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
    final colors = MiuixTheme.of(context).colors;
    final content = Material(type: MaterialType.transparency, child: child);
    if (_full) {
      return Dialog.fullscreen(backgroundColor: Colors.transparent,
        child: ColoredBox(color: backgroundColor ?? colors.background, child: content));
    }
    // Dialog retains the route semantics, keyboard insets and focus traversal.
    return Dialog(
      alignment: Alignment.center,
      insetPadding: insetPadding ?? const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      constraints: constraints ?? const BoxConstraints(minWidth: 280, maxWidth: 520),
      backgroundColor: Colors.transparent,
      elevation: 0,
      shape: const MiuixSquircleBorder(cornerRadius: 28),
      clipBehavior: clipBehavior ?? Clip.antiAlias,
      child: MiuixCard(
        cornerRadius: 28,
        colors: MiuixCardColors(color: backgroundColor ?? colors.surface, contentColor: colors.onSurface),
        child: content,
      ),
    );
  }
}

class EditionAlertDialog extends AlertDialog {
  const EditionAlertDialog({
    super.key, super.title, super.titleTextStyle, super.titlePadding, super.content,
    super.contentPadding, super.contentTextStyle, super.icon, super.iconColor,
    super.actions, super.actionsPadding, super.backgroundColor, super.elevation,
    super.shape, super.insetPadding, super.constraints, super.scrollable,
  });

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
    final theme = MiuixTheme.of(context);
    final header = <Widget>[
      if (icon != null) Padding(
        padding: const EdgeInsets.only(top: 20),
        child: IconTheme.merge(data: IconThemeData(color: iconColor ?? theme.colors.primary), child: icon!),
      ),
      if (title != null) Padding(
        padding: titlePadding ?? const EdgeInsets.fromLTRB(22, 18, 22, 6),
        child: Semantics(namesRoute: true, header: true, child: DefaultTextStyle.merge(
          textAlign: TextAlign.center,
          style: titleTextStyle ?? theme.textStyles.title3.copyWith(color: theme.colors.onSurface),
          child: title!,
        )),
      ),
    ];
    final body = content == null ? null : Padding(
      padding: contentPadding ?? const EdgeInsets.fromLTRB(22, 12, 22, 20),
      child: DefaultTextStyle.merge(
        style: contentTextStyle ?? theme.textStyles.body1.copyWith(color: theme.colors.onSurface),
        child: content!,
      ),
    );
    return EditionDialog(
      backgroundColor: backgroundColor, insetPadding: insetPadding, constraints: constraints,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (scrollable == true)
            Flexible(child: SingleChildScrollView(child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [...header, ?body],
            )))
          else ...[
            ...header,
            if (body != null) Flexible(child: body),
          ],
          if (actions?.isNotEmpty == true) Padding(
            padding: actionsPadding ?? const EdgeInsets.fromLTRB(16, 6, 16, 16),
            child: OverflowBar(alignment: MainAxisAlignment.end, spacing: 10,
              overflowSpacing: 8, overflowAlignment: OverflowBarAlignment.end, children: actions!),
          ),
        ],
      ),
    );
  }
}

class EditionSimpleDialog extends SimpleDialog {
  const EditionSimpleDialog({super.key, super.title, super.children});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : EditionAlertDialog(
    title: title,
    contentPadding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
    content: SingleChildScrollView(child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch, children: children ?? const [])),
  );
}

class EditionSimpleDialogOption extends SimpleDialogOption {
  const EditionSimpleDialogOption({super.key, super.child, super.onPressed});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : MiuixBasicComponent(
    onClick: onPressed, enabled: onPressed != null, content: [?child],
  );
}

class EditionExpansionTile extends ExpansionTile {
  const EditionExpansionTile({super.key, required super.title, super.subtitle, super.leading,
    super.trailing, super.children, super.childrenPadding, super.tilePadding, super.controller,
    super.controlAffinity, super.dense, super.initiallyExpanded, super.maintainState,
    super.collapsedIconColor, super.iconColor, super.shape, super.collapsedShape,
    super.minTileHeight, super.visualDensity});

  @override
  State<ExpansionTile> createState() => _miuix ? _ExpansionState() : super.createState();
}

class _ExpansionState extends State<ExpansionTile> {
  final _local = ExpansibleController();
  ExpansibleController get _controller => widget.controller ?? _local;

  @override
  void initState() {
    super.initState();
    if (widget.initiallyExpanded) _controller.expand();
  }

  @override
  void dispose() {
    _local.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Expansible(
    controller: _controller,
    maintainState: widget.maintainState,
    headerBuilder: (context, animation) {
      final leading = widget.controlAffinity == ListTileControlAffinity.leading;
      final arrow = RotationTransition(
        turns: Tween<double>(begin: 0, end: .5).animate(animation),
        child: MiuixIcon(vector: MiuixIcons.os4.expandMore,
          tint: _controller.isExpanded ? widget.iconColor : widget.collapsedIconColor),
      );
      return EditionListTile(
        leading: widget.leading ?? (leading ? arrow : null),
        trailing: widget.trailing ?? (leading ? null : arrow),
        dense: widget.dense, visualDensity: widget.visualDensity, minTileHeight: widget.minTileHeight,
        title: widget.title, subtitle: widget.subtitle, contentPadding: widget.tilePadding,
        onTap: () => _controller.isExpanded ? _controller.collapse() : _controller.expand(),
      );
    },
    bodyBuilder: (context, animation) => Padding(
      padding: widget.childrenPadding ?? EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: widget.children),
    ),
  );
}
