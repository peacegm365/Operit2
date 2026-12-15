part of '../../edition_controls.dart';

/// Both anchored menus and contextual menus use the Miuix popup layout. Keep
/// the caller's Navigator so dismissal, back and typed results use one route.
class _MenuSurface extends StatefulWidget {
  const _MenuSurface({required this.anchor, required this.items, this.constraints,
    this.padding, this.animation, this.dismiss, this.group});

  final Rect anchor;
  final List<Widget> items;
  final BoxConstraints? constraints;
  final EdgeInsetsGeometry? padding;
  final Animation<double>? animation;
  final VoidCallback? dismiss;
  final Object? group;

  @override
  State<_MenuSurface> createState() => _MenuSurfaceState();
}

class _MenuSurfaceState extends State<_MenuSurface> {
  Size _size = Size.zero;

  @override
  Widget build(BuildContext context) {
    final info = computeListPopupLayoutInfo(context,
      alignment: MiuixPopupAlign.start,
      popupPositionProvider: MiuixListPopupDefaults.dropdownPosition,
      parentBounds: widget.anchor, popupContentSize: _size,
    );
    final insets = info.popupMargin;
    final available = BoxConstraints(
      maxHeight: (info.windowBounds.height - insets.vertical - MediaQuery.viewInsetsOf(context).bottom).clamp(0, double.infinity),
      maxWidth: (info.windowBounds.width - insets.horizontal).clamp(0, double.infinity),
    );
    final offset = info.calculatedOffset;
    final anim = widget.animation;
    final dismiss = widget.dismiss;
    Widget popup = MiuixListPopupContent(
      popupContentSize: _size,
      onPopupContentSizeChange: (size) {
        if (mounted && _size != size) setState(() => _size = size);
      },
      fractionProgress: () => anim?.value ?? 1,
      alphaProgress: () => anim?.value ?? 1,
      popupLayoutPosition: info.popupLayoutPosition,
      localTransformOrigin: info.localTransformOrigin,
      animation: anim,
      child: Material(type: MaterialType.transparency, child: Padding(
        padding: widget.padding ?? const EdgeInsets.symmetric(vertical: 5),
        child: MiuixListPopupColumn(children: widget.items),
      )),
    );
    if (dismiss != null) {
      popup = TapRegion(groupId: widget.group, onTapOutside: (_) => dismiss(),
        child: CallbackShortcuts(bindings: {const SingleActivator(LogicalKeyboardKey.escape): dismiss},
          child: Focus(autofocus: true, child: popup)));
    }
    return Stack(children: [
      Positioned(left: offset.dx, top: offset.dy,
        child: ConstrainedBox(constraints: (widget.constraints ?? const BoxConstraints()).enforce(available), child: popup)),
    ]);
  }
}

Future<T?> showEditionMenu<T>({
  required BuildContext context, required RelativeRect position,
  required List<PopupMenuEntry<T>> items, T? initialValue,
  double? elevation, Color? shadowColor, ShapeBorder? shape, Color? color,
  EdgeInsetsGeometry? menuPadding, BoxConstraints? constraints,
  AnimationStyle? popUpAnimationStyle, bool useRootNavigator = false,
  bool barrierDismissible = true,
}) {
  if (!_miuix) {
    return showMenu<T>(context: context, position: position, items: items, initialValue: initialValue,
      elevation: elevation, shadowColor: shadowColor, shape: shape, color: color,
      menuPadding: menuPadding, constraints: constraints, popUpAnimationStyle: popUpAnimationStyle,
      useRootNavigator: useRootNavigator);
  }
  final navigator = Navigator.of(context, rootNavigator: useRootNavigator);
  final overlay = navigator.overlay!.context.findRenderObject()! as RenderBox;
  final anchor = position.toRect(Offset.zero & overlay.size);
  final themes = InheritedTheme.capture(from: context, to: navigator.context);
  return showGeneralDialog<T>(
    context: context, useRootNavigator: useRootNavigator,
    barrierDismissible: barrierDismissible, barrierColor: Colors.transparent,
    barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
    transitionDuration: popUpAnimationStyle?.duration ?? MiuixListPopupDefaults.alphaEnterAnimationSpec.duration,
    transitionBuilder: (context, animation, secondary, child) => child,
    pageBuilder: (context, animation, secondary) => themes.wrap(_MenuSurface(
      animation: animation, anchor: anchor, constraints: constraints, padding: menuPadding,
      items: [for (final item in items)
        if (item is PopupMenuDivider) EditionDivider(height: item.height)
        else if (item is PopupMenuItem<T>) _menuOption<T>(context, item, initialValue),
      ],
    )),
  );
}

Widget _menuOption<T>(BuildContext context, PopupMenuItem<T> item, T? selected) {
  final checked = item is CheckedPopupMenuItem<T> ? item.checked : selected != null && item.represents(selected);
  return EditionListTile(
    key: item.key, enabled: item.enabled, selected: checked,
    minTileHeight: item.height, contentPadding: item.padding ?? const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
    title: item.child,
    trailing: checked ? MiuixIcon(vector: MiuixIcons.os4.ok, size: 18, tint: MiuixTheme.of(context).colors.primary) : null,
    onTap: item.enabled ? () {
      Navigator.of(context).pop<T>(item.value);
      item.onTap?.call();
    } : null,
  );
}

RelativeRect _anchorRect(BuildContext context, Offset offset, {bool under = true}) {
  final box = context.findRenderObject()! as RenderBox;
  final overlay = Navigator.of(context).overlay!.context.findRenderObject()! as RenderBox;
  final origin = box.localToGlobal(offset, ancestor: overlay);
  return RelativeRect.fromSize(origin & Size(box.size.width, under ? box.size.height : 0), overlay.size);
}

class EditionPopupMenuButton<T> extends PopupMenuButton<T> {
  const EditionPopupMenuButton({super.key, required super.itemBuilder, super.initialValue,
    super.onOpened, super.onSelected, super.onCanceled, super.tooltip, super.elevation,
    super.shadowColor, super.padding, super.menuPadding, super.child, super.icon, super.iconSize,
    super.offset, super.enabled, super.shape, super.color, super.constraints, super.position,
    super.style, super.borderRadius});

  @override
  PopupMenuButtonState<T> createState() => _miuix ? _MenuButtonState<T>() : super.createState();
}

class _MenuButtonState<T> extends PopupMenuButtonState<T> {
  bool _open = false;

  @override
  void showButtonMenu() async {
    if (!widget.enabled || _open) return;
    final items = widget.itemBuilder(context);
    if (items.isEmpty) return;
    setState(() => _open = true);
    widget.onOpened?.call();
    final result = await showEditionMenu<T>(context: context, items: items,
      position: _anchorRect(context, widget.offset, under: widget.position != PopupMenuPosition.over),
      initialValue: widget.initialValue, constraints: widget.constraints, menuPadding: widget.menuPadding);
    if (!mounted) return;
    setState(() => _open = false);
    if (result == null) {
      widget.onCanceled?.call();
    } else {
      widget.onSelected?.call(result);
    }
  }

  @override
  Widget build(BuildContext context) {
    final open = widget.enabled ? showButtonMenu : null;
    return EditionTooltip(message: widget.tooltip ?? MaterialLocalizations.of(context).showMenuTooltip,
      child: Semantics(expanded: _open, child: widget.child != null
        ? MiuixPressable(onPressed: open, heldDown: _open, borderRadius: widget.borderRadius, child: widget.child!)
        : EditionIconButton(onPressed: open, iconSize: widget.iconSize, padding: widget.padding, style: widget.style,
            icon: widget.icon ?? MiuixIcon(vector: MiuixIcons.os4.more, size: widget.iconSize))),
    );
  }
}

class EditionMenuAnchor extends MenuAnchor {
  const EditionMenuAnchor({super.key, super.controller, super.alignmentOffset, super.onOpen,
    super.onClose, super.style, super.builder, required super.menuChildren});

  @override
  State<MenuAnchor> createState() => _miuix ? _AnchorState() : super.createState();
}

class _AnchorState extends State<MenuAnchor> {
  final _local = MenuController();

  @override
  Widget build(BuildContext context) {
    final controller = widget.controller ?? _local;
    return RawMenuAnchor(
      controller: controller, builder: widget.builder,
      onOpen: widget.onOpen, onClose: widget.onClose,
      overlayBuilder: (context, info) => _MenuSurface(
        anchor: info.anchorRect.shift(widget.alignmentOffset ?? Offset.zero),
        group: info.tapRegionGroupId, dismiss: controller.close,
        padding: widget.style?.padding?.resolve({}),
        items: [for (final child in widget.menuChildren)
          if (child is MenuItemButton) EditionListTile(
            key: child.key, enabled: child.onPressed != null,
            leading: child.leadingIcon, title: child.child,
            textColor: child.style?.foregroundColor?.resolve({}),
            onTap: child.onPressed == null ? null : () {
              controller.close();
              child.onPressed!();
            },
          ) else child,
        ],
      ),
    );
  }
}

class EditionDropdownButton<T> extends DropdownButton<T> {
  EditionDropdownButton({super.key, required super.items, super.value, super.isDense,
    super.style, required super.onChanged});

  @override
  State<DropdownButton<T>> createState() => _miuix ? _DropdownState<T>() : super.createState();
}

class _DropdownState<T> extends State<DropdownButton<T>> {
  @override
  Widget build(BuildContext context) => _Dropdown<T>(button: widget);
}

class EditionDropdownButtonFormField<T> extends DropdownButtonFormField<T> {
  EditionDropdownButtonFormField({super.key, required super.items, super.selectedItemBuilder,
    super.initialValue, super.hint, super.disabledHint, required super.onChanged, super.onTap,
    super.elevation, super.style, super.icon, super.iconDisabledColor, super.iconEnabledColor,
    super.iconSize, super.isDense, super.isExpanded, super.itemHeight, super.focusColor,
    super.focusNode, super.autofocus, super.dropdownColor, super.decoration, super.onSaved,
    super.validator, super.autovalidateMode, super.menuMaxHeight, super.enableFeedback,
    super.alignment, super.borderRadius, super.padding, super.barrierDismissible,
    super.mouseCursor, super.dropdownMenuItemMouseCursor});

  @override
  FormFieldBuilder<T> get builder {
    final buildField = super.builder;
    if (!_miuix) return buildField;
    return (field) {
      // The Flutter form owns selection, validation, initialValue changes and reset.
      final scope = buildField(field) as Focus;
      final wrapper = scope.child as DropdownButtonHideUnderline;
      final button = wrapper.child as DropdownButton<T>;
      return _Dropdown<T>(button: button, input: decoration.copyWith(errorText: field.errorText));
    };
  }
}

class _Dropdown<T> extends StatelessWidget {
  const _Dropdown({required this.button, this.input});
  final DropdownButton<T> button;
  final InputDecoration? input;

  @override
  Widget build(BuildContext context) {
    final items = button.items ?? <DropdownMenuItem<T>>[];
    final enabled = items.isNotEmpty && button.onChanged != null && input?.enabled != false;
    final index = items.indexWhere((item) => item.value == button.value);
    final theme = MiuixTheme.of(context);
    final selected = index < 0 ? (enabled ? button.hint : button.disabledHint ?? button.hint)
        : button.selectedItemBuilder?.call(context)[index] ?? items[index].child;
    Future<void> open() async {
      button.onTap?.call();
      final result = await showEditionMenu<int>(context: context, position: _anchorRect(context, Offset.zero),
        initialValue: index < 0 ? null : index, barrierDismissible: button.barrierDismissible,
        constraints: BoxConstraints(maxHeight: button.menuMaxHeight ?? double.infinity),
        items: [for (var i = 0; i < items.length; i++) PopupMenuItem<int>(
          value: i, enabled: items[i].enabled, onTap: items[i].onTap,
          height: button.itemHeight ?? 44, child: items[i].child,
        )],
      );
      // A null item value can represent a valid choice. Only a missing index cancels.
      if (context.mounted && result != null) button.onChanged?.call(items[result].value);
    }
    final child = MiuixPressable(
      onPressed: enabled ? open : null, autofocus: button.autofocus, focusNode: button.focusNode,
      borderRadius: BorderRadius.circular(12),
      child: Padding(padding: button.padding ?? EdgeInsets.zero, child: Row(
        mainAxisSize: button.isExpanded ? MainAxisSize.max : MainAxisSize.min,
        children: [
          Flexible(fit: button.isExpanded ? FlexFit.tight : FlexFit.loose,
            child: DefaultTextStyle.merge(style: button.style ?? theme.textStyles.body1,
              child: selected ?? const SizedBox.shrink())),
          const SizedBox(width: 6),
          button.icon ?? MiuixIcon(vector: MiuixIcons.os4.expandMore, size: button.iconSize,
            tint: enabled ? theme.colors.onSurface : theme.colors.disabledOnSurface),
        ],
      )),
    );
    return input == null ? child : EditionInputDecorator(decoration: input!, child: child);
  }
}

class EditionDropdownMenu<T> extends DropdownMenu<T> {
  const EditionDropdownMenu({super.key, super.enabled, super.initialSelection,
    super.expandedInsets, required super.dropdownMenuEntries, super.onSelected});

  @override
  State<DropdownMenu<T>> createState() => _miuix ? _DropdownMenuState<T>() : super.createState();
}

class _DropdownMenuState<T> extends State<DropdownMenu<T>> {
  late T? _selection = widget.initialSelection;

  @override
  void didUpdateWidget(DropdownMenu<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialSelection != oldWidget.initialSelection) _selection = widget.initialSelection;
  }

  @override
  Widget build(BuildContext context) => _Dropdown<T>(
    input: const InputDecoration(),
    button: DropdownButton<T>(
      value: widget.dropdownMenuEntries.any((e) => e.value == _selection) ? _selection : null,
      isExpanded: true,
      items: [for (final e in widget.dropdownMenuEntries)
        DropdownMenuItem<T>(value: e.value, enabled: e.enabled, child: e.labelWidget ?? Text(e.label))],
      onChanged: !widget.enabled ? null : (value) {
        setState(() => _selection = value);
        widget.onSelected?.call(value);
      },
    ),
  );
}
