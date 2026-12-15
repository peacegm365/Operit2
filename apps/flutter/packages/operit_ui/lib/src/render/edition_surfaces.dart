part of '../../edition_controls.dart';

enum _CardVariant { normal, filled, outlined }

class EditionCard extends StatelessWidget {
  const EditionCard({
    super.key,
    this.child,
    this.color,
    this.shape,
    this.margin,
    this.elevation,
  }) : _variant = _CardVariant.normal, clipBehavior = null;
  const EditionCard.filled({
    super.key,
    this.child,
    this.color,
    this.shape,
    this.margin,
  }) : _variant = _CardVariant.filled, clipBehavior = null, elevation = null;
  const EditionCard.outlined({
    super.key,
    this.child,
    this.color,
    this.margin,
    this.clipBehavior,
  }) : _variant = _CardVariant.outlined, elevation = null, shape = null;

  final Widget? child;
  final Color? color;
  final ShapeBorder? shape;
  final EdgeInsetsGeometry? margin;
  final double? elevation;
  final Clip? clipBehavior;
  final _CardVariant _variant;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return switch (_variant) {
        _CardVariant.normal => Card(
          child: child,
          color: color,
          shape: shape,
          margin: margin,
          elevation: elevation,
        ),
        _CardVariant.filled => Card.filled(
          child: child,
          color: color,
          shape: shape,
          margin: margin,
        ),
        _CardVariant.outlined => Card.outlined(
          child: child,
          color: color,
          margin: margin,
          clipBehavior: clipBehavior,
        ),
      };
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

class EditionListTile extends StatelessWidget {
  const EditionListTile({
    super.key,
    this.title,
    this.subtitle,
    this.leading,
    this.trailing,
    this.dense,
    this.onTap,
    this.enabled = true,
    this.contentPadding,
    this.horizontalTitleGap,
    this.iconColor,
    this.minLeadingWidth,
    this.minTileHeight,
    this.minVerticalPadding,
    this.selected = false,
    this.selectedTileColor,
    this.shape,
    this.textColor,
    this.visualDensity,
  });

  final Widget? title;
  final Widget? subtitle;
  final Widget? leading;
  final Widget? trailing;
  final bool? dense;
  final VoidCallback? onTap;
  final bool enabled;
  final EdgeInsetsGeometry? contentPadding;
  final double? horizontalTitleGap;
  final Color? iconColor;
  final double? minLeadingWidth;
  final double? minTileHeight;
  final double? minVerticalPadding;
  final bool selected;
  final Color? selectedTileColor;
  final ShapeBorder? shape;
  final Color? textColor;
  final VisualDensity? visualDensity;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return ListTile(
        title: title,
        subtitle: subtitle,
        leading: leading,
        trailing: trailing,
        dense: dense,
        onTap: onTap,
        enabled: enabled,
        contentPadding: contentPadding,
        horizontalTitleGap: horizontalTitleGap,
        iconColor: iconColor,
        minLeadingWidth: minLeadingWidth,
        minTileHeight: minTileHeight,
        minVerticalPadding: minVerticalPadding,
        selected: selected,
        selectedTileColor: selectedTileColor,
        shape: shape,
        textColor: textColor,
        visualDensity: visualDensity,
      );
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

class EditionDivider extends StatelessWidget {
  const EditionDivider({
    super.key,
    this.height,
    this.thickness,
    this.indent,
    this.endIndent,
    this.color,
  });

  final double? height;
  final double? thickness;
  final double? indent;
  final double? endIndent;
  final Color? color;

  @override
  Widget build(BuildContext context) => !_miuix ? Divider(
        height: height,
        thickness: thickness,
        indent: indent,
        endIndent: endIndent,
        color: color,
      ) : SizedBox(
    height: height ?? 16,
    child: Center(child: Padding(
      padding: EdgeInsetsDirectional.only(start: indent ?? 0, end: endIndent ?? 0),
      child: MiuixHorizontalDivider(color: color, thickness: thickness ?? MiuixDividerDefaults.thickness),
    )),
  );
}

class EditionVerticalDivider extends StatelessWidget {
  const EditionVerticalDivider({
    super.key,
    this.width,
    this.thickness,
    this.color,
  });

  final double? width;
  final double? thickness;
  final Color? color;

  @override
  Widget build(BuildContext context) => !_miuix ? VerticalDivider(
        width: width,
        thickness: thickness,
        color: color,
      ) : SizedBox(
    width: width ?? 16,
    child: Center(child: MiuixVerticalDivider(color: color, thickness: thickness ?? MiuixDividerDefaults.thickness)),
  );
}

class EditionCircularProgressIndicator extends StatelessWidget {
  const EditionCircularProgressIndicator({
    super.key,
    this.color,
    this.backgroundColor,
    this.strokeWidth,
    this.value,
  });

  final Color? color;
  final Color? backgroundColor;
  final double? strokeWidth;
  final double? value;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return CircularProgressIndicator(
        color: color,
        backgroundColor: backgroundColor,
        strokeWidth: strokeWidth,
        value: value,
      );
    }
    final colors = _progressColors(context, color, backgroundColor);
    return Semantics(
      value: value == null ? null : '${(value! * 100).round()}%',
      child: MiuixCircularProgressIndicator(progress: value, colors: colors, strokeWidth: strokeWidth ?? 3),
    );
  }
}

class EditionLinearProgressIndicator extends StatelessWidget {
  const EditionLinearProgressIndicator({
    super.key,
    this.color,
    this.backgroundColor,
    this.minHeight,
    this.value,
    this.borderRadius,
    this.semanticsLabel,
  });

  final Color? color;
  final Color? backgroundColor;
  final double? minHeight;
  final double? value;
  final BorderRadiusGeometry? borderRadius;
  final String? semanticsLabel;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return LinearProgressIndicator(
        color: color,
        backgroundColor: backgroundColor,
        minHeight: minHeight,
        value: value,
        borderRadius: borderRadius,
        semanticsLabel: semanticsLabel,
      );
    }
    final colors = _progressColors(context, color, backgroundColor);
    return Semantics(
      label: semanticsLabel,
      value: value == null ? null : '${(value! * 100).round()}%',
      child: MiuixLinearProgressIndicator(progress: value, colors: colors, height: minHeight ?? 6),
    );
  }
}

MiuixProgressIndicatorColors _progressColors(BuildContext context, Color? color, Color? background) {
  final defaults = MiuixProgressIndicatorDefaults.defaultColors(context);
  return MiuixProgressIndicatorColors(
    foregroundColor: color ?? defaults.foregroundColor,
    disabledForegroundColor: defaults.disabledForegroundColor,
    backgroundColor: background ?? defaults.backgroundColor,
  );
}

class EditionDialog extends StatelessWidget {
  const EditionDialog({
    super.key, this.child, this.backgroundColor, this.insetPadding, this.shape,
    this.elevation, this.clipBehavior, this.constraints,
  }) : _full = false;

  const EditionDialog.fullscreen({super.key, this.child, this.backgroundColor})
      : _full = true, insetPadding = null, shape = null, elevation = null,
        clipBehavior = null, constraints = null;

  final bool _full;
  final Widget? child;
  final Color? backgroundColor;
  final EdgeInsets? insetPadding;
  final ShapeBorder? shape;
  final double? elevation;
  final Clip? clipBehavior;
  final BoxConstraints? constraints;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      if (_full) return Dialog.fullscreen(backgroundColor: backgroundColor, child: child);
      return Dialog(
        backgroundColor: backgroundColor, insetPadding: insetPadding, shape: shape,
        elevation: elevation, clipBehavior: clipBehavior, constraints: constraints,
        child: child,
      );
    }
    final colors = MiuixTheme.of(context).colors;
    final keyboard = MediaQuery.viewInsetsOf(context);
    final margin = _full ? EdgeInsets.zero : insetPadding ?? const EdgeInsets.all(12);
    final content = child ?? const SizedBox.shrink();
    return Semantics(
      role: SemanticsRole.dialog,
      child: AnimatedPadding(
        padding: keyboard + margin,
        duration: const Duration(milliseconds: 150),
        curve: Curves.easeOut,
        child: MediaQuery.removeViewInsets(
          context: context, removeBottom: true,
          child: _full
              ? MiuixSurface(color: backgroundColor ?? colors.background, child: content)
              : Align(
                  alignment: isMiuixLargeScreen(context) ? Alignment.center : Alignment.bottomCenter,
                  child: ConstrainedBox(
                    constraints: constraints ?? const BoxConstraints(
                      minWidth: 280, maxWidth: MiuixDialogDefaults.maxWidth,
                    ),
                    child: MiuixCard(
                      cornerRadius: MiuixDialogDefaults.cornerRadius,
                      colors: MiuixCardColors(
                        color: backgroundColor ?? colors.surface, contentColor: colors.onSurface,
                      ),
                      child: content,
                    ),
                  ),
                ),
        ),
      ),
    );
  }
}

class EditionAlertDialog extends StatelessWidget {
  const EditionAlertDialog({
    super.key,
    this.title,
    this.titleTextStyle,
    this.titlePadding,
    this.content,
    this.contentPadding,
    this.contentTextStyle,
    this.icon,
    this.iconColor,
    this.actions,
    this.actionsPadding,
    this.backgroundColor,
    this.elevation,
    this.shape,
    this.insetPadding,
    this.constraints,
    this.scrollable,
  });

  final Widget? title;
  final TextStyle? titleTextStyle;
  final EdgeInsetsGeometry? titlePadding;
  final Widget? content;
  final EdgeInsetsGeometry? contentPadding;
  final TextStyle? contentTextStyle;
  final Widget? icon;
  final Color? iconColor;
  final List<Widget>? actions;
  final EdgeInsetsGeometry? actionsPadding;
  final Color? backgroundColor;
  final double? elevation;
  final ShapeBorder? shape;
  final EdgeInsets? insetPadding;
  final BoxConstraints? constraints;
  final bool? scrollable;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return AlertDialog(
        title: title,
        titleTextStyle: titleTextStyle,
        titlePadding: titlePadding,
        content: content,
        contentPadding: contentPadding,
        contentTextStyle: contentTextStyle,
        icon: icon,
        iconColor: iconColor,
        actions: actions,
        actionsPadding: actionsPadding,
        backgroundColor: backgroundColor,
        elevation: elevation,
        shape: shape,
        insetPadding: insetPadding,
        constraints: constraints,
        scrollable: scrollable ?? false,
      );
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

class EditionSimpleDialog extends StatelessWidget {
  const EditionSimpleDialog({
    super.key,
    this.title,
    this.children,
  });

  final Widget? title;
  final List<Widget>? children;

  @override
  Widget build(BuildContext context) => !_miuix ? SimpleDialog(
        title: title,
        children: children,
      ) : EditionAlertDialog(
    title: title,
    contentPadding: const EdgeInsets.fromLTRB(12, 8, 12, 16),
    content: SingleChildScrollView(child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch, children: children ?? const [])),
  );
}

class EditionSimpleDialogOption extends StatelessWidget {
  const EditionSimpleDialogOption({
    super.key,
    this.child,
    this.onPressed,
  });

  final Widget? child;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => !_miuix ? SimpleDialogOption(
        child: child,
        onPressed: onPressed,
      ) : MiuixBasicComponent(
    onClick: onPressed, enabled: onPressed != null, content: [?child],
  );
}

class EditionExpansionTile extends StatefulWidget {
  const EditionExpansionTile({
    super.key,
    required this.title,
    this.subtitle,
    this.leading,
    this.trailing,
    this.children = const <Widget>[],
    this.childrenPadding,
    this.tilePadding,
    this.controller,
    this.controlAffinity,
    this.dense,
    this.initiallyExpanded = false,
    this.maintainState = false,
    this.collapsedIconColor,
    this.iconColor,
    this.shape,
    this.collapsedShape,
    this.minTileHeight,
    this.visualDensity,
  });

  final Widget title;
  final Widget? subtitle;
  final Widget? leading;
  final Widget? trailing;
  final List<Widget> children;
  final EdgeInsetsGeometry? childrenPadding;
  final EdgeInsetsGeometry? tilePadding;
  final ExpansibleController? controller;
  final ListTileControlAffinity? controlAffinity;
  final bool? dense;
  final bool initiallyExpanded;
  final bool maintainState;
  final Color? collapsedIconColor;
  final Color? iconColor;
  final ShapeBorder? shape;
  final ShapeBorder? collapsedShape;
  final double? minTileHeight;
  final VisualDensity? visualDensity;

  @override
  State<EditionExpansionTile> createState() => _ExpansionState();
}

class _ExpansionState extends State<EditionExpansionTile> {
  final _local = ExpansibleController();
  ExpansibleController get _controller => widget.controller ?? _local;

  @override
  void initState() {
    super.initState();
    if (_miuix && widget.initiallyExpanded) _controller.expand();
  }

  @override
  void dispose() {
    _local.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return ExpansionTile(
        title: widget.title,
        subtitle: widget.subtitle,
        leading: widget.leading,
        trailing: widget.trailing,
        children: widget.children,
        childrenPadding: widget.childrenPadding,
        tilePadding: widget.tilePadding,
        controller: widget.controller,
        controlAffinity: widget.controlAffinity,
        dense: widget.dense,
        initiallyExpanded: widget.initiallyExpanded,
        maintainState: widget.maintainState,
        collapsedIconColor: widget.collapsedIconColor,
        iconColor: widget.iconColor,
        shape: widget.shape,
        collapsedShape: widget.collapsedShape,
        minTileHeight: widget.minTileHeight,
        visualDensity: widget.visualDensity,
      );
    }
    return Expansible(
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
}

/// A surface can be transparent, shaped or raised, independently of its content.
class EditionSurface extends StatelessWidget {
  const EditionSurface({
    super.key,
    required this.child,
    this.type = MaterialType.canvas,
    this.color,
    this.elevation = 0,
    this.shadowColor,
    this.surfaceTintColor,
    this.shape,
    this.borderRadius,
    this.clipBehavior = Clip.none,
  });

  final Widget child;
  final MaterialType type;
  final Color? color;
  final double elevation;
  final Color? shadowColor;
  final Color? surfaceTintColor;
  final ShapeBorder? shape;
  final BorderRadiusGeometry? borderRadius;
  final Clip clipBehavior;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Material(
        type: type, color: color, elevation: elevation, shadowColor: shadowColor,
        surfaceTintColor: surfaceTintColor, shape: shape, borderRadius: borderRadius,
        clipBehavior: clipBehavior, child: child,
      );
    }
    final background = type == MaterialType.transparency ? Colors.transparent : color;
    final radius = borderRadius?.resolve(Directionality.of(context));
    final outline = shape ?? (type == MaterialType.circle ? const CircleBorder() : null);
    if (outline == null && radius == null && background == Colors.transparent) return child;
    final border = outline ?? RoundedRectangleBorder(borderRadius: radius ?? BorderRadius.zero);
    final content = clipBehavior == Clip.none ? child : ClipPath(
      clipBehavior: clipBehavior, clipper: ShapeBorderClipper(shape: border), child: child,
    );
    if (outline != null || (radius != null && radius != BorderRadius.all(radius.topLeft))) {
      return MiuixSurface(
        color: Colors.transparent,
        child: DecoratedBox(
          decoration: ShapeDecoration(
            shape: border,
            color: background ?? MiuixTheme.of(context).colors.surface,
            shadows: elevation == 0 ? null : [BoxShadow(
              color: shadowColor ?? const Color(0x26000000), blurRadius: elevation,
              offset: Offset(0, elevation * .5),
            )],
          ),
          child: content,
        ),
      );
    }
    return MiuixSurface(
      color: background,
      cornerRadius: radius?.topLeft.x ?? 0,
      shadowElevation: elevation,
      child: content,
    );
  }
}

class EditionInk extends StatelessWidget {
  const EditionInk({super.key, required this.decoration, this.padding, required this.child});
  final Decoration decoration;
  final EdgeInsetsGeometry? padding;
  final Widget child;

  @override
  Widget build(BuildContext context) => _miuix
      ? Container(decoration: decoration, padding: padding, child: child)
      : Ink(decoration: decoration, padding: padding, child: child);
}
