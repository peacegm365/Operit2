part of '../../edition_controls.dart';

// Keep the original constructors for standard builds, including icon alignment.
// The Miuix branch renders the same action and label with Miuix interaction.
class EditionTextButton extends StatelessWidget {
  const EditionTextButton({
    super.key,
    required this.onPressed,
    this.style,
    required this.child,
  }) : icon = null, iconAlignment = null;
  const EditionTextButton.icon({
    super.key,
    required this.onPressed,
    this.style,
    this.icon,
    this.iconAlignment,
    required Widget label,
  }) : child = label;

  final VoidCallback? onPressed;
  final ButtonStyle? style;
  final Widget child;
  final Widget? icon;
  final IconAlignment? iconAlignment;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      if (icon != null) return TextButton.icon(
        onPressed: onPressed,
        style: style,
        icon: icon,
        iconAlignment: iconAlignment,
        label: child,
      );
      return TextButton(
        onPressed: onPressed,
        style: style,
        child: child,
      );
    }
    return _action(context, onPressed: onPressed, style: style, icon: icon, child: child,
      plain: true, iconAlignment: iconAlignment,
    );
  }
}

class EditionOutlinedButton extends StatelessWidget {
  const EditionOutlinedButton({
    super.key,
    required this.onPressed,
    this.style,
    required this.child,
  }) : icon = null;
  const EditionOutlinedButton.icon({
    super.key,
    required this.onPressed,
    this.style,
    this.icon,
    required Widget label,
  }) : child = label;

  final VoidCallback? onPressed;
  final ButtonStyle? style;
  final Widget child;
  final Widget? icon;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      if (icon != null) return OutlinedButton.icon(
        onPressed: onPressed,
        style: style,
        icon: icon,
        label: child,
      );
      return OutlinedButton(
        onPressed: onPressed,
        style: style,
        child: child,
      );
    }
    return _action(context, onPressed: onPressed, style: style, icon: icon, child: child);
  }
}

class EditionFilledButton extends StatelessWidget {
  const EditionFilledButton({
    super.key,
    required this.onPressed,
    this.style,
    required this.child,
  }) : icon = null, _primary = true;
  const EditionFilledButton.icon({
    super.key,
    required this.onPressed,
    this.style,
    this.icon,
    required Widget label,
  }) : child = label, _primary = true;
  const EditionFilledButton.tonal({
    super.key,
    required this.onPressed,
    this.style,
    required this.child,
  }) : icon = null, _primary = false;
  const EditionFilledButton.tonalIcon({
    super.key,
    required this.onPressed,
    this.style,
    this.icon,
    required Widget label,
  }) : child = label, _primary = false;

  final VoidCallback? onPressed;
  final ButtonStyle? style;
  final Widget child;
  final Widget? icon;
  final bool _primary;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      if (icon != null && _primary) return FilledButton.icon(
        onPressed: onPressed,
        style: style,
        icon: icon,
        label: child,
      );
      if (icon == null && !_primary) return FilledButton.tonal(
        onPressed: onPressed,
        style: style,
        child: child,
      );
      if (icon != null && !_primary) return FilledButton.tonalIcon(
        onPressed: onPressed,
        style: style,
        icon: icon,
        label: child,
      );
      return FilledButton(
        onPressed: onPressed,
        style: style,
        child: child,
      );
    }
    return _action(context, onPressed: onPressed, style: style, icon: icon, child: child,
      primary: _primary,
    );
  }
}

Widget _action(BuildContext context, {
  required VoidCallback? onPressed, required Widget child, ButtonStyle? style,
  Widget? icon, IconAlignment? iconAlignment, bool plain = false, bool primary = false,
}) {
    final enabled = onPressed != null;
    final iconLast = (iconAlignment ?? style?.iconAlignment) == IconAlignment.end;
    final label = icon == null ? child : Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!iconLast) ...[icon, const SizedBox(width: 8)],
        Flexible(child: child),
        if (iconLast) ...[const SizedBox(width: 8), icon],
      ],
    );
    final states = <WidgetState>{if (!enabled) WidgetState.disabled};
    final theme = MiuixTheme.of(context);
    final defaults = primary
        ? MiuixButtonDefaults.buttonColorsPrimary(context)
        : MiuixButtonDefaults.buttonColors(context);
    final foreground = style?.foregroundColor?.resolve(states) ??
        (!enabled ? defaults.disabledContentColor : plain ? theme.colors.primary : defaults.contentColor);
    final background = style?.backgroundColor?.resolve(states) ??
        (plain ? Colors.transparent : enabled ? defaults.color : defaults.disabledColor);
    final minimum = style?.minimumSize?.resolve(states);
    final fixed = style?.fixedSize?.resolve(states);
    final colors = MiuixButtonColors(
      color: background, disabledColor: background,
      contentColor: foreground, disabledContentColor: foreground,
    );
    final button = MiuixButton(
      onPressed: onPressed,
      colors: colors,
      minHeight: minimum?.height ?? 40,
      minWidth: minimum?.width ?? (plain ? 0 : 58),
      insideMargin: style?.padding?.resolve(states) ??
          EdgeInsets.symmetric(horizontal: plain ? 12 : 16, vertical: 8),
      child: IconTheme.merge(
        data: IconThemeData(color: style?.iconColor?.resolve(states) ?? foreground,
          size: style?.iconSize?.resolve(states) ?? 18),
        child: DefaultTextStyle.merge(
          style: style?.textStyle?.resolve(states),
          child: label,
        ),
      ),
    );
    return fixed == null ? button : SizedBox(
      width: fixed.width.isFinite ? fixed.width : null,
      height: fixed.height.isFinite ? fixed.height : null,
      child: button,
    );
}

enum _IconVariant { plain, filled, tonal, outlined }

class EditionIconButton extends StatelessWidget {
  const EditionIconButton({
    super.key,
    required this.onPressed,
    required this.icon,
    this.tooltip,
    this.style,
    this.constraints,
    this.padding,
    this.visualDensity,
    this.color,
    this.iconSize,
    this.disabledColor,
    this.enableFeedback,
    this.isSelected,
    this.selectedIcon,
  }) : _variant = _IconVariant.plain;
  const EditionIconButton.filled({
    super.key,
    required this.onPressed,
    required this.icon,
    this.tooltip,
    this.style,
    this.isSelected,
    this.selectedIcon,
  }) : _variant = _IconVariant.filled, color = null, constraints = null, disabledColor = null, enableFeedback = null, iconSize = null, padding = null, visualDensity = null;
  const EditionIconButton.filledTonal({
    super.key,
    required this.onPressed,
    required this.icon,
    this.tooltip,
    this.style,
    this.isSelected,
    this.selectedIcon,
    this.visualDensity,
    this.color,
  }) : _variant = _IconVariant.tonal, constraints = null, disabledColor = null, enableFeedback = null, iconSize = null, padding = null;
  const EditionIconButton.outlined({
    super.key,
    required this.onPressed,
    required this.icon,
    this.tooltip,
    this.style,
    this.isSelected,
    this.selectedIcon,
  }) : _variant = _IconVariant.outlined, color = null, constraints = null, disabledColor = null, enableFeedback = null, iconSize = null, padding = null, visualDensity = null;

  final VoidCallback? onPressed;
  final Widget icon;
  final String? tooltip;
  final ButtonStyle? style;
  final BoxConstraints? constraints;
  final EdgeInsetsGeometry? padding;
  final VisualDensity? visualDensity;
  final Color? color;
  final double? iconSize;
  final Color? disabledColor;
  final bool? enableFeedback;
  final bool? isSelected;
  final Widget? selectedIcon;
  final _IconVariant _variant;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return switch (_variant) {
        _IconVariant.plain => IconButton(
          onPressed: onPressed,
          icon: icon,
          tooltip: tooltip,
          style: style,
          constraints: constraints,
          padding: padding,
          visualDensity: visualDensity,
          color: color,
          iconSize: iconSize,
          disabledColor: disabledColor,
          enableFeedback: enableFeedback,
          isSelected: isSelected,
          selectedIcon: selectedIcon,
        ),
        _IconVariant.filled => IconButton.filled(
          onPressed: onPressed,
          icon: icon,
          tooltip: tooltip,
          style: style,
          isSelected: isSelected,
          selectedIcon: selectedIcon,
        ),
        _IconVariant.tonal => IconButton.filledTonal(
          onPressed: onPressed,
          icon: icon,
          tooltip: tooltip,
          style: style,
          isSelected: isSelected,
          selectedIcon: selectedIcon,
          visualDensity: visualDensity,
          color: color,
        ),
        _IconVariant.outlined => IconButton.outlined(
          onPressed: onPressed,
          icon: icon,
          tooltip: tooltip,
          style: style,
          isSelected: isSelected,
          selectedIcon: selectedIcon,
        ),
      };
    final colors = MiuixTheme.of(context).colors;
    final disabled = onPressed == null;
    final selected = isSelected == true;
    final states = <WidgetState>{if (disabled) WidgetState.disabled, if (selected) WidgetState.selected};
    final filled = _variant == _IconVariant.filled;
    final background = style?.backgroundColor?.resolve(states) ?? switch (_variant) {
      _IconVariant.plain => null,
      _IconVariant.filled => disabled ? colors.disabledPrimaryButton : colors.primary,
      _ => colors.secondaryContainer,
    };
    final foreground = style?.foregroundColor?.resolve(states) ?? (disabled
        ? disabledColor ?? colors.disabledOnSecondaryVariant
        : color ?? (filled ? colors.onPrimary : selected ? colors.primary : colors.onSurface));
    final size = style?.fixedSize?.resolve(states) ?? style?.minimumSize?.resolve(states);
    final bounds = constraints ?? const BoxConstraints();
    final inset = padding ?? style?.padding?.resolve(states) ?? EdgeInsets.zero;
    final button = ConstrainedBox(
      constraints: bounds,
      child: MiuixIconButton(
        onPressed: onPressed,
        minWidth: bounds.constrainWidth(size?.width ?? (visualDensity == VisualDensity.compact ? 32 : 40)),
        minHeight: bounds.constrainHeight(size?.height ?? (visualDensity == VisualDensity.compact ? 32 : 40)),
        backgroundColor: background,
        child: Padding(
          padding: inset,
          child: MiuixContentColor(
            color: foreground,
            child: IconTheme.merge(
              data: IconThemeData(color: foreground, size: iconSize ?? style?.iconSize?.resolve(states) ?? 22),
              child: selected ? selectedIcon ?? icon : icon,
            ),
          ),
        ),
      ),
    );
    final result = isSelected == null ? button : Semantics(selected: selected, child: button);
    return tooltip == null ? result : EditionTooltip(message: tooltip!, child: result);
  }
}

class EditionTooltip extends StatefulWidget {
  const EditionTooltip({
    super.key,
    required this.message,
    required this.child,
    this.waitDuration,
    this.preferBelow,
    this.excludeFromSemantics,
    this.triggerMode,
  });

  final String? message;
  final Widget? child;
  final Duration? waitDuration;
  final bool? preferBelow;
  final bool? excludeFromSemantics;
  final TooltipTriggerMode? triggerMode;

  @override
  State<EditionTooltip> createState() => EditionTooltipState();
}

class EditionTooltipState extends State<EditionTooltip> {
  final _tip = MiuixTooltipState();

  final _standard = GlobalKey<TooltipState>();

  bool ensureTooltipVisible() {
    if (!_miuix) return _standard.currentState?.ensureTooltipVisible() ?? false;
    if (_tip.isVisible || (widget.message ?? '').isEmpty) return false;
    _tip.show();
    return true;
  }

  @override
  void dispose() {
    _tip.dispose();
    super.dispose();
  }
  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Tooltip(
        key: _standard,
        message: widget.message,
        child: widget.child,
        waitDuration: widget.waitDuration,
        preferBelow: widget.preferBelow,
        excludeFromSemantics: widget.excludeFromSemantics,
        triggerMode: widget.triggerMode,
      );
    }
    final message = widget.message ?? '';
    if (message.isEmpty) return widget.child!;
    return MiuixTooltipBox(
      state: _tip,
      enableUserInput: widget.triggerMode != TooltipTriggerMode.manual,
      positioning: widget.preferBelow == true ? MiuixTooltipAnchorPosition.below : MiuixTooltipAnchorPosition.above,
      semanticLabel: widget.excludeFromSemantics == true ? '' : message,
      tooltip: (context, scope) => MiuixPlainTooltip(scope: scope, child: Text(message)),
      child: widget.child!,
    );
  }
}

class EditionInkWell extends StatelessWidget {
  const EditionInkWell({
    super.key,
    this.child,
    this.onTap,
    this.onLongPress,
    this.onSecondaryTap,
    this.onSecondaryTapUp,
    this.onDoubleTap,
    this.onTapDown,
    this.onTapUp,
    this.onTapCancel,
    this.onHover,
    this.onFocusChange,
    this.onHighlightChanged,
    this.mouseCursor,
    this.canRequestFocus = true,
    this.focusColor,
    this.borderRadius,
    this.customBorder,
    this.highlightColor,
    this.hoverColor,
    this.splashColor,
    this.splashFactory,
    this.overlayColor,
  });

  final Widget? child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final VoidCallback? onSecondaryTap;
  final ValueChanged<TapUpDetails>? onSecondaryTapUp;
  final VoidCallback? onDoubleTap;
  final ValueChanged<TapDownDetails>? onTapDown;
  final ValueChanged<TapUpDetails>? onTapUp;
  final VoidCallback? onTapCancel;
  final ValueChanged<bool>? onHover;
  final ValueChanged<bool>? onFocusChange;
  final ValueChanged<bool>? onHighlightChanged;
  final MouseCursor? mouseCursor;
  final bool canRequestFocus;
  final Color? focusColor;
  final BorderRadius? borderRadius;
  final ShapeBorder? customBorder;
  final Color? highlightColor;
  final Color? hoverColor;
  final Color? splashColor;
  final InteractiveInkFeatureFactory? splashFactory;
  final WidgetStateProperty<Color?>? overlayColor;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return InkWell(
        child: child,
        onTap: onTap,
        onLongPress: onLongPress,
        onSecondaryTap: onSecondaryTap,
        onSecondaryTapUp: onSecondaryTapUp,
        onDoubleTap: onDoubleTap,
        onTapDown: onTapDown,
        onTapUp: onTapUp,
        onTapCancel: onTapCancel,
        onHover: onHover,
        onFocusChange: onFocusChange,
        onHighlightChanged: onHighlightChanged,
        mouseCursor: mouseCursor,
        canRequestFocus: canRequestFocus,
        focusColor: focusColor,
        borderRadius: borderRadius,
        customBorder: customBorder,
        highlightColor: highlightColor,
        hoverColor: hoverColor,
        splashColor: splashColor,
        splashFactory: splashFactory,
        overlayColor: overlayColor,
      );
    final content = child ?? const SizedBox.shrink();
    Widget target = MiuixPressable(
      onPressed: onTap,
      onLongPress: onLongPress,
      onDoubleTap: onDoubleTap,
      onTapDown: onTapDown,
      onTapUp: onTapUp,
      onTapCancel: onTapCancel,
      onHover: onHover,
      onFocusChange: onFocusChange,
      onHighlightChanged: onHighlightChanged,
      canRequestFocus: canRequestFocus,
      mouseCursor: mouseCursor,
      shape: customBorder,
      borderRadius: borderRadius,
      child: content,
    );
    if (onSecondaryTap != null || onSecondaryTapUp != null) {
      target = GestureDetector(onSecondaryTap: onSecondaryTap,
        onSecondaryTapUp: onSecondaryTapUp, child: target);
    }
    return target;
  }
}

class EditionInkResponse extends StatelessWidget {
  const EditionInkResponse({
    super.key,
    this.child,
    this.onTap,
    this.radius,
    this.containedInkWell = false,
  });

  final Widget? child;
  final VoidCallback? onTap;
  final double? radius;
  final bool containedInkWell;

  @override
  Widget build(BuildContext context) => !_miuix ? InkResponse(
        child: child,
        onTap: onTap,
        radius: radius,
        containedInkWell: containedInkWell,
      ) : MiuixPressable(
    onPressed: onTap, borderRadius: BorderRadius.circular(radius ?? 20),
    child: child ?? const SizedBox.shrink(),
  );
}
