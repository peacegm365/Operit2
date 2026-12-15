part of '../../edition_controls.dart';

// Keep the original constructors for standard builds, including icon alignment.
// The Miuix branch renders the same action and label with Miuix interaction.
class EditionTextButton extends TextButton {
  const EditionTextButton({super.key, required super.onPressed, super.style, required super.child});
  EditionTextButton.icon({super.key, required super.onPressed, super.style, super.icon, super.iconAlignment, required super.label}) : super.icon();

  @override
  State<ButtonStyleButton> createState() => _miuix ? _ActionState() : super.createState();
}

class EditionFilledButton extends FilledButton {
  const EditionFilledButton({super.key, required super.onPressed, super.style, required super.child}) : primary = true;
  EditionFilledButton.icon({super.key, required super.onPressed, super.style, super.icon, required super.label}) : primary = true, super.icon();
  const EditionFilledButton.tonal({super.key, required super.onPressed, super.style, required super.child}) : primary = false, super.tonal();
  EditionFilledButton.tonalIcon({super.key, required super.onPressed, super.style, super.icon, required super.label}) : primary = false, super.tonalIcon();

  final bool primary;

  @override
  State<ButtonStyleButton> createState() => _miuix ? _ActionState() : super.createState();
}

class EditionOutlinedButton extends OutlinedButton {
  const EditionOutlinedButton({super.key, required super.onPressed, super.style, required super.child});
  EditionOutlinedButton.icon({super.key, required super.onPressed, super.style, super.icon, required super.label}) : super.icon();

  @override
  State<ButtonStyleButton> createState() => _miuix ? _ActionState() : super.createState();
}

class _ActionState extends State<ButtonStyleButton> {
  @override
  Widget build(BuildContext context) {
    final action = widget;
    final plain = action is TextButton;
    final style = action.style;
    final states = <WidgetState>{if (!action.enabled) WidgetState.disabled};
    final theme = MiuixTheme.of(context);
    final defaults = action is EditionFilledButton && action.primary
        ? MiuixButtonDefaults.buttonColorsPrimary(context)
        : MiuixButtonDefaults.buttonColors(context);
    final foreground = style?.foregroundColor?.resolve(states) ??
        (!action.enabled ? defaults.disabledContentColor : plain ? theme.colors.primary : defaults.contentColor);
    final background = style?.backgroundColor?.resolve(states) ??
        (plain ? Colors.transparent : action.enabled ? defaults.color : defaults.disabledColor);
    final minimum = style?.minimumSize?.resolve(states);
    final fixed = style?.fixedSize?.resolve(states);
    final colors = MiuixButtonColors(
      color: background, disabledColor: background,
      contentColor: foreground, disabledContentColor: foreground,
    );
    final button = MiuixButton(
      onPressed: action.onPressed,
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
          child: action.child!,
        ),
      ),
    );
    return fixed == null ? button : SizedBox(
      width: fixed.width.isFinite ? fixed.width : null,
      height: fixed.height.isFinite ? fixed.height : null,
      child: button,
    );
  }
}

enum _IconVariant { plain, filled, tonal, outlined }

class EditionIconButton extends IconButton {
  const EditionIconButton({super.key, required super.onPressed, required super.icon,
    super.tooltip, super.style, super.constraints, super.padding, super.visualDensity,
    super.color, super.iconSize, super.disabledColor, super.enableFeedback,
    super.isSelected, super.selectedIcon}) : _variant = _IconVariant.plain;
  const EditionIconButton.filled({super.key, required super.onPressed, required super.icon,
    super.tooltip, super.style, super.isSelected, super.selectedIcon})
      : _variant = _IconVariant.filled, super.filled();
  const EditionIconButton.filledTonal({super.key, required super.onPressed, required super.icon,
    super.tooltip, super.style, super.isSelected, super.selectedIcon, super.visualDensity, super.color})
      : _variant = _IconVariant.tonal, super.filledTonal();
  const EditionIconButton.outlined({super.key, required super.onPressed, required super.icon,
    super.tooltip, super.style, super.isSelected, super.selectedIcon})
      : _variant = _IconVariant.outlined, super.outlined();

  final _IconVariant _variant;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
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

class EditionTooltip extends Tooltip {
  const EditionTooltip({super.key, required super.message, required super.child,
    super.waitDuration, super.preferBelow, super.excludeFromSemantics, super.triggerMode});

  @override
  State<Tooltip> createState() => _miuix ? _TooltipState() : super.createState();
}

class _TooltipState extends TooltipState {
  final _tip = MiuixTooltipState();

  @override
  bool ensureTooltipVisible() {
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

class EditionInkWell extends InkWell {
  const EditionInkWell({super.key, super.child, super.onTap, super.onLongPress,
    super.onSecondaryTap, super.onSecondaryTapUp, super.onDoubleTap, super.onTapDown,
    super.onTapUp, super.onTapCancel, super.onHover, super.onFocusChange,
    super.onHighlightChanged, super.mouseCursor, super.canRequestFocus, super.focusColor,
    super.borderRadius, super.customBorder, super.highlightColor, super.hoverColor,
    super.splashColor, super.splashFactory, super.overlayColor});

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return super.build(context);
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

class EditionInkResponse extends InkResponse {
  const EditionInkResponse({super.key, super.child, super.onTap, super.radius, super.containedInkWell});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : MiuixPressable(
    onPressed: onTap, borderRadius: BorderRadius.circular(radius ?? 20),
    child: child ?? const SizedBox.shrink(),
  );
}
