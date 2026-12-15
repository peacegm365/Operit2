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
      child: Padding(
        padding: widget.padding ?? const EdgeInsets.symmetric(vertical: 5),
        child: MiuixListPopupColumn(children: widget.items),
      ),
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

class EditionPopupMenuButton<T> extends StatefulWidget {
  const EditionPopupMenuButton({
    super.key,
    required this.itemBuilder,
    this.initialValue,
    this.onOpened,
    this.onSelected,
    this.onCanceled,
    this.tooltip,
    this.elevation,
    this.shadowColor,
    this.padding = const EdgeInsets.all(8.0),
    this.menuPadding,
    this.child,
    this.icon,
    this.iconSize,
    this.offset = Offset.zero,
    this.enabled = true,
    this.shape,
    this.color,
    this.constraints,
    this.position,
    this.style,
    this.borderRadius,
  });

  final PopupMenuItemBuilder<T> itemBuilder;
  final T? initialValue;
  final VoidCallback? onOpened;
  final ValueChanged<T>? onSelected;
  final VoidCallback? onCanceled;
  final String? tooltip;
  final double? elevation;
  final Color? shadowColor;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? menuPadding;
  final Widget? child;
  final Widget? icon;
  final double? iconSize;
  final Offset offset;
  final bool enabled;
  final ShapeBorder? shape;
  final Color? color;
  final BoxConstraints? constraints;
  final PopupMenuPosition? position;
  final ButtonStyle? style;
  final BorderRadius? borderRadius;

  @override
  State<EditionPopupMenuButton<T>> createState() => _MenuButtonState<T>();
}

class _MenuButtonState<T> extends State<EditionPopupMenuButton<T>> {
  bool _open = false;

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
    if (!_miuix) {
      return PopupMenuButton<T>(
        itemBuilder: widget.itemBuilder,
        initialValue: widget.initialValue,
        onOpened: widget.onOpened,
        onSelected: widget.onSelected,
        onCanceled: widget.onCanceled,
        tooltip: widget.tooltip,
        elevation: widget.elevation,
        shadowColor: widget.shadowColor,
        padding: widget.padding,
        menuPadding: widget.menuPadding,
        child: widget.child,
        icon: widget.icon,
        iconSize: widget.iconSize,
        offset: widget.offset,
        enabled: widget.enabled,
        shape: widget.shape,
        color: widget.color,
        constraints: widget.constraints,
        position: widget.position,
        style: widget.style,
        borderRadius: widget.borderRadius,
      );
    }
    final open = widget.enabled ? showButtonMenu : null;
    return EditionTooltip(message: widget.tooltip ?? MaterialLocalizations.of(context).showMenuTooltip,
      child: Semantics(expanded: _open, child: widget.child != null
        ? MiuixPressable(onPressed: open, heldDown: _open, borderRadius: widget.borderRadius, child: widget.child!)
        : EditionIconButton(onPressed: open, iconSize: widget.iconSize, padding: widget.padding, style: widget.style,
            icon: widget.icon ?? MiuixIcon(vector: MiuixIcons.os4.more, size: widget.iconSize))),
    );
  }
}

class EditionMenuAnchor extends StatefulWidget {
  const EditionMenuAnchor({
    super.key,
    this.controller,
    this.alignmentOffset = Offset.zero,
    this.onOpen,
    this.onClose,
    this.style,
    this.builder,
    required this.menuChildren,
  });

  final MenuController? controller;
  final Offset? alignmentOffset;
  final VoidCallback? onOpen;
  final VoidCallback? onClose;
  final MenuStyle? style;
  final MenuAnchorChildBuilder? builder;
  final List<Widget> menuChildren;

  @override
  State<EditionMenuAnchor> createState() => _AnchorState();
}

class _AnchorState extends State<EditionMenuAnchor> {
  final _local = MenuController();

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return MenuAnchor(
        controller: widget.controller,
        alignmentOffset: widget.alignmentOffset,
        onOpen: widget.onOpen,
        onClose: widget.onClose,
        style: widget.style,
        builder: widget.builder,
        menuChildren: widget.menuChildren,
      );
    }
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

class EditionDropdownButton<T> extends StatelessWidget {
  const EditionDropdownButton({
    super.key,
    required this.items,
    this.value,
    this.isDense = false,
    this.style,
    required this.onChanged,
  });

  final List<DropdownMenuItem<T>>? items;
  final T? value;
  final bool isDense;
  final TextStyle? style;
  final ValueChanged<T?>? onChanged;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return DropdownButton<T>(
        items: items,
        value: value,
        isDense: isDense,
        style: style,
        onChanged: onChanged,
      );
    }
    return _Dropdown<T>(items: items, value: value, style: style, onChanged: onChanged);
  }
}

class EditionDropdownButtonFormField<T> extends StatelessWidget {
  const EditionDropdownButtonFormField({
    super.key,
    required this.items,
    this.selectedItemBuilder,
    this.initialValue,
    this.hint,
    this.disabledHint,
    required this.onChanged,
    this.onTap,
    this.elevation = 8,
    this.style,
    this.icon,
    this.iconDisabledColor,
    this.iconEnabledColor,
    this.iconSize = 24.0,
    this.isDense = true,
    this.isExpanded = false,
    this.itemHeight,
    this.focusColor,
    this.focusNode,
    this.autofocus = false,
    this.dropdownColor,
    this.decoration,
    this.onSaved,
    this.validator,
    this.autovalidateMode,
    this.menuMaxHeight,
    this.enableFeedback,
    this.alignment = AlignmentDirectional.centerStart,
    this.borderRadius,
    this.padding,
    this.barrierDismissible = true,
    this.mouseCursor,
    this.dropdownMenuItemMouseCursor,
  });

  final List<DropdownMenuItem<T>>? items;
  final DropdownButtonBuilder? selectedItemBuilder;
  final T? initialValue;
  final Widget? hint;
  final Widget? disabledHint;
  final ValueChanged<T?>? onChanged;
  final VoidCallback? onTap;
  final int elevation;
  final TextStyle? style;
  final Widget? icon;
  final Color? iconDisabledColor;
  final Color? iconEnabledColor;
  final double iconSize;
  final bool isDense;
  final bool isExpanded;
  final double? itemHeight;
  final Color? focusColor;
  final FocusNode? focusNode;
  final bool autofocus;
  final Color? dropdownColor;
  final InputDecoration? decoration;
  final ValueChanged<T?>? onSaved;
  final String? Function(T?)? validator;
  final AutovalidateMode? autovalidateMode;
  final double? menuMaxHeight;
  final bool? enableFeedback;
  final AlignmentGeometry alignment;
  final BorderRadius? borderRadius;
  final EdgeInsetsGeometry? padding;
  final bool barrierDismissible;
  final MouseCursor? mouseCursor;
  final MouseCursor? dropdownMenuItemMouseCursor;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return DropdownButtonFormField<T>(
        items: items,
        selectedItemBuilder: selectedItemBuilder,
        initialValue: initialValue,
        hint: hint,
        disabledHint: disabledHint,
        onChanged: onChanged,
        onTap: onTap,
        elevation: elevation,
        style: style,
        icon: icon,
        iconDisabledColor: iconDisabledColor,
        iconEnabledColor: iconEnabledColor,
        iconSize: iconSize,
        isDense: isDense,
        isExpanded: isExpanded,
        itemHeight: itemHeight,
        focusColor: focusColor,
        focusNode: focusNode,
        autofocus: autofocus,
        dropdownColor: dropdownColor,
        decoration: decoration,
        onSaved: onSaved,
        validator: validator,
        autovalidateMode: autovalidateMode,
        menuMaxHeight: menuMaxHeight,
        enableFeedback: enableFeedback,
        alignment: alignment,
        borderRadius: borderRadius,
        padding: padding,
        barrierDismissible: barrierDismissible,
        mouseCursor: mouseCursor,
        dropdownMenuItemMouseCursor: dropdownMenuItemMouseCursor,
      );
    }
    return _ChoiceFormField<T>(this);
  }
}

class _ChoiceFormField<T> extends FormField<T> {
  _ChoiceFormField(this.control) : super(
    initialValue: control.initialValue,
    autovalidateMode: control.autovalidateMode,
    validator: control.validator,
    onSaved: control.onSaved,
    enabled: control.onChanged != null && control.decoration?.enabled != false,
    builder: (field) {
      final decoration = control.decoration ?? const InputDecoration();
      return _Dropdown<T>(
        items: control.items,
        style: control.style,
        value: field.value,
        input: field.hasError ? decoration.copyWith(errorText: field.errorText) : decoration,
        onChanged: control.onChanged == null ? null : field.didChange,
        selectedItemBuilder: control.selectedItemBuilder,
        hint: control.hint,
        disabledHint: control.disabledHint,
        onTap: control.onTap,
        icon: control.icon,
        iconSize: control.iconSize,
        isExpanded: control.isExpanded,
        itemHeight: control.itemHeight,
        focusNode: control.focusNode,
        autofocus: control.autofocus,
        menuMaxHeight: control.menuMaxHeight,
        padding: control.padding,
        barrierDismissible: control.barrierDismissible,
      );
    },
  );

  final EditionDropdownButtonFormField<T> control;

  @override
  FormFieldState<T> createState() => _ChoiceFormState<T>();
}

class _ChoiceFormState<T> extends FormFieldState<T> {
  EditionDropdownButtonFormField<T> get control => (widget as _ChoiceFormField<T>).control;

  @override
  void didChange(T? value) {
    super.didChange(value);
    control.onChanged?.call(value);
  }

  @override
  void didUpdateWidget(_ChoiceFormField<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.initialValue != widget.initialValue) setValue(widget.initialValue);
  }

  @override
  void reset() {
    super.reset();
    control.onChanged?.call(value);
  }
}

class _Dropdown<T> extends StatelessWidget {
  const _Dropdown({
    required this.items,
    required this.value,
    required this.onChanged,
    this.style,
    this.input,
    this.selectedItemBuilder,
    this.hint,
    this.disabledHint,
    this.onTap,
    this.icon,
    this.iconSize = 24.0,
    this.isExpanded = false,
    this.itemHeight,
    this.focusNode,
    this.autofocus = false,
    this.menuMaxHeight,
    this.padding,
    this.barrierDismissible = true,
  });

  final List<DropdownMenuItem<T>>? items;
  final T? value;
  final ValueChanged<T?>? onChanged;
  final TextStyle? style;
  final InputDecoration? input;
  final DropdownButtonBuilder? selectedItemBuilder;
  final Widget? hint;
  final Widget? disabledHint;
  final VoidCallback? onTap;
  final Widget? icon;
  final double iconSize;
  final bool isExpanded;
  final double? itemHeight;
  final FocusNode? focusNode;
  final bool autofocus;
  final double? menuMaxHeight;
  final EdgeInsetsGeometry? padding;
  final bool barrierDismissible;

  @override
  Widget build(BuildContext context) {
    final items = this.items ?? <DropdownMenuItem<T>>[];
    final enabled = items.isNotEmpty && onChanged != null && input?.enabled != false;
    final index = items.indexWhere((item) => item.value == value);
    final theme = MiuixTheme.of(context);
    final selected = index < 0 ? (enabled ? hint : disabledHint ?? hint)
        : selectedItemBuilder?.call(context)[index] ?? items[index].child;
    Future<void> open() async {
      onTap?.call();
      final result = await showEditionMenu<int>(context: context, position: _anchorRect(context, Offset.zero),
        initialValue: index < 0 ? null : index, barrierDismissible: barrierDismissible,
        constraints: BoxConstraints(maxHeight: menuMaxHeight ?? double.infinity),
        items: [for (var i = 0; i < items.length; i++) PopupMenuItem<int>(
          value: i, enabled: items[i].enabled, onTap: items[i].onTap,
          height: itemHeight ?? 44, child: items[i].child,
        )],
      );
      // A null item value can represent a valid choice. Only a missing index cancels.
      if (context.mounted && result != null) onChanged?.call(items[result].value);
    }
    final child = MiuixPressable(
      onPressed: enabled ? open : null, autofocus: autofocus, focusNode: focusNode,
      borderRadius: BorderRadius.circular(12),
      child: Padding(padding: padding ?? EdgeInsets.zero, child: Row(
        mainAxisSize: isExpanded ? MainAxisSize.max : MainAxisSize.min,
        children: [
          Flexible(fit: isExpanded ? FlexFit.tight : FlexFit.loose,
            child: DefaultTextStyle.merge(style: style ?? theme.textStyles.body1,
              child: selected ?? const SizedBox.shrink())),
          const SizedBox(width: 6),
          icon ?? MiuixIcon(vector: MiuixIcons.os4.expandMore, size: iconSize,
            tint: enabled ? theme.colors.onSurface : theme.colors.disabledOnSurface),
        ],
      )),
    );
    return input == null ? child : EditionInputDecorator(decoration: input!, child: child);
  }
}

class EditionDropdownMenu<T> extends StatefulWidget {
  const EditionDropdownMenu({
    super.key,
    this.enabled = true,
    this.initialSelection,
    this.expandedInsets,
    required this.dropdownMenuEntries,
    this.onSelected,
  });

  final bool enabled;
  final T? initialSelection;
  final EdgeInsetsGeometry? expandedInsets;
  final List<DropdownMenuEntry<T>> dropdownMenuEntries;
  final ValueChanged<T?>? onSelected;

  @override
  State<EditionDropdownMenu<T>> createState() => _DropdownMenuState<T>();
}

class _DropdownMenuState<T> extends State<EditionDropdownMenu<T>> {
  late T? _selection = widget.initialSelection;

  @override
  void didUpdateWidget(EditionDropdownMenu<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialSelection != oldWidget.initialSelection) _selection = widget.initialSelection;
  }

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return DropdownMenu<T>(
        enabled: widget.enabled,
        initialSelection: widget.initialSelection,
        expandedInsets: widget.expandedInsets,
        dropdownMenuEntries: widget.dropdownMenuEntries,
        onSelected: widget.onSelected,
      );
    }
    return _Dropdown<T>(
    input: const InputDecoration(),
      value: widget.dropdownMenuEntries.any((e) => e.value == _selection) ? _selection : null,
      isExpanded: true,
      items: [for (final e in widget.dropdownMenuEntries)
        DropdownMenuItem<T>(value: e.value, enabled: e.enabled, child: e.labelWidget ?? Text(e.label))],
      onChanged: !widget.enabled ? null : (value) {
        setState(() => _selection = value);
        widget.onSelected?.call(value);
      },
    );
  }
}
