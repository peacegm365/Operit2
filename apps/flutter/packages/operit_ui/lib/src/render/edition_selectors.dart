part of '../../edition_controls.dart';

class EditionSwitch extends StatelessWidget {
  const EditionSwitch({
    super.key,
    required this.value,
    required this.onChanged,
    this.trackColor,
    this.thumbColor,
    this.materialTapTargetSize,
  });

  final bool value;
  final ValueChanged<bool>? onChanged;
  final WidgetStateProperty<Color?>? trackColor;
  final WidgetStateProperty<Color?>? thumbColor;
  final MaterialTapTargetSize? materialTapTargetSize;

  @override
  Widget build(BuildContext context) => !_miuix ? Switch(
        value: value,
        onChanged: onChanged,
        trackColor: trackColor,
        thumbColor: thumbColor,
        materialTapTargetSize: materialTapTargetSize,
      ) : MiuixSwitch(
    value: value, enabled: onChanged != null, onChanged: onChanged,
  );
}

class EditionSwitchListTile extends StatelessWidget {
  const EditionSwitchListTile({
    super.key,
    this.title,
    this.subtitle,
    this.secondary,
    this.contentPadding,
    required this.value,
    required this.onChanged,
  });

  final Widget? title;
  final Widget? subtitle;
  final Widget? secondary;
  final EdgeInsetsGeometry? contentPadding;
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => !_miuix ? SwitchListTile(
        title: title,
        subtitle: subtitle,
        secondary: secondary,
        contentPadding: contentPadding,
        value: value,
        onChanged: onChanged,
      ) : MergeSemantics(
    child: EditionListTile(
      title: title, subtitle: subtitle, leading: secondary, contentPadding: contentPadding,
      enabled: onChanged != null, onTap: onChanged == null ? null : () => onChanged!(!value),
      trailing: MiuixSwitch(value: value, enabled: onChanged != null, onChanged: onChanged),
    ),
  );
}

class EditionCheckbox extends StatelessWidget {
  const EditionCheckbox({
    super.key,
    required this.value,
    required this.onChanged,
  });

  final bool? value;
  final ValueChanged<bool?>? onChanged;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Checkbox(
        value: value,
        onChanged: onChanged,
      );
    }
    return Semantics(
    checked: value, enabled: onChanged != null,
    child: MiuixCheckbox(value: value, enabled: onChanged != null,
      onChanged: onChanged),
  );
  }
}

class EditionCheckboxListTile extends StatelessWidget {
  const EditionCheckboxListTile({
    super.key,
    this.title,
    this.dense,
    this.contentPadding,
    required this.value,
    required this.onChanged,
  });

  final Widget? title;
  final bool? dense;
  final EdgeInsetsGeometry? contentPadding;
  final bool? value;
  final ValueChanged<bool?>? onChanged;

  @override
  Widget build(BuildContext context) => !_miuix ? CheckboxListTile(
        title: title,
        dense: dense,
        contentPadding: contentPadding,
        value: value,
        onChanged: onChanged,
      ) : MergeSemantics(
    child: EditionListTile(
      title: title, contentPadding: contentPadding, dense: dense,
      enabled: onChanged != null, onTap: onChanged == null ? null : () => onChanged!(value != true),
      trailing: EditionCheckbox(value: value, onChanged: onChanged),
    ),
  );
}

class EditionRadio<T> extends StatefulWidget {
  const EditionRadio({
    super.key,
    required this.value,
    this.enabled,
  });

  final T value;
  final bool? enabled;

  @override
  State<EditionRadio<T>> createState() => _RadioState<T>();
}

class _RadioState<T> extends State<EditionRadio<T>> {
  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Radio<T>(
        value: widget.value,
        enabled: widget.enabled,
      );
    }
    final group = RadioGroup.maybeOf<T>(context);
    final selected = group?.groupValue == widget.value;
    final enabled = widget.enabled != false && group != null;
    return Semantics(
      checked: selected, enabled: enabled, inMutuallyExclusiveGroup: true,
      child: MiuixRadioButton(selected: selected, enabled: enabled,
        onChanged: enabled ? (_) => group.onChanged(widget.value) : null),
    );
  }
}

class EditionRadioListTile<T> extends StatefulWidget {
  const EditionRadioListTile({
    super.key,
    required this.value,
    this.title,
    this.contentPadding,
  });

  final T value;
  final Widget? title;
  final EdgeInsetsGeometry? contentPadding;

  @override
  State<EditionRadioListTile<T>> createState() => _RadioTileState<T>();
}

class _RadioTileState<T> extends State<EditionRadioListTile<T>> {
  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return RadioListTile<T>(
        value: widget.value,
        title: widget.title,
        contentPadding: widget.contentPadding,
      );
    }
    final group = RadioGroup.maybeOf<T>(context);
    return MergeSemantics(child: EditionListTile(
      title: widget.title, contentPadding: widget.contentPadding,
      onTap: group == null ? null : () => group.onChanged(widget.value),
      trailing: EditionRadio<T>(value: widget.value),
    ));
  }
}

class EditionSlider extends StatefulWidget {
  const EditionSlider({
    super.key,
    required this.value,
    required this.onChanged,
    this.min = 0.0,
    this.max = 1.0,
    this.divisions,
    this.label,
    this.onChangeEnd,
  });

  final double value;
  final ValueChanged<double>? onChanged;
  final double min;
  final double max;
  final int? divisions;
  final String? label;
  final ValueChanged<double>? onChangeEnd;

  @override
  State<EditionSlider> createState() => _SliderState();
}

class _SliderState extends State<EditionSlider> {
  double? _pending;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return Slider(
        value: widget.value,
        onChanged: widget.onChanged,
        min: widget.min,
        max: widget.max,
        divisions: widget.divisions,
        label: widget.label,
        onChangeEnd: widget.onChangeEnd,
      );
    }
    return Semantics(
    value: widget.label, slider: true,
    child: MiuixSlider(
      value: widget.value, min: widget.min, max: widget.max,
      steps: (widget.divisions ?? 1) - 1,
      enabled: widget.onChanged != null && widget.min < widget.max,
      onValueChanged: widget.onChanged == null ? null : (value) {
        _pending = value;
        widget.onChanged!(value);
      },
      onValueChangeFinished: () {
        widget.onChangeEnd?.call(_pending ?? widget.value);
        _pending = null;
      },
    ),
  );
  }
}

class EditionRangeSlider extends StatefulWidget {
  const EditionRangeSlider({
    super.key,
    required this.values,
    required this.onChanged,
    this.labels,
  });

  final RangeValues values;
  final ValueChanged<RangeValues>? onChanged;
  final RangeLabels? labels;

  @override
  State<EditionRangeSlider> createState() => _RangeState();
}

class _RangeState extends State<EditionRangeSlider> {
  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return RangeSlider(
        values: widget.values,
        onChanged: widget.onChanged,
        labels: widget.labels,
      );
    }
    return Semantics(
    value: widget.labels == null ? null : '${widget.labels!.start} – ${widget.labels!.end}',
    child: MiuixRangeSlider(
      startValue: widget.values.start, endValue: widget.values.end,
      min: 0, max: 1, enabled: widget.onChanged != null,
      onValueChanged: widget.onChanged == null ? null : (range) =>
          widget.onChanged!(RangeValues(range.$1, range.$2)),
    ),
  );
  }
}

Widget _chip(BuildContext context, {
  required Widget label, Widget? avatar, Widget? trailing, bool selected = false,
  TextStyle? labelStyle, String? tooltip, VoidCallback? onPressed, bool enabled = true,
  Color? background, Color? selectedColor, Color? disabledColor, EdgeInsetsGeometry? padding,
}) {
  final theme = MiuixTheme.of(context);
  final colors = theme.colors;
  final foreground = !enabled ? colors.disabledOnSurface : selected ? colors.primary : colors.onSurface;
  final fill = selected ? selectedColor ?? colors.primaryContainer : background ?? colors.secondaryContainer;
  final body = Padding(
    padding: padding ?? const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (avatar != null) ...[avatar, const SizedBox(width: 6)],
      Flexible(child: DefaultTextStyle.merge(
        style: theme.textStyles.body2.copyWith(color: foreground).merge(labelStyle), child: label)),
      if (trailing != null) ...[const SizedBox(width: 4), trailing],
    ]),
  );
  final result = Semantics(
    selected: selected, enabled: enabled,
    child: MiuixCard(
      cornerRadius: 24,
      colors: MiuixCardColors(color: enabled ? fill : disabledColor ?? colors.disabledSecondary, contentColor: foreground),
      onPressed: enabled ? onPressed : null, child: body,
    ),
  );
  return tooltip == null ? result : EditionTooltip(message: tooltip, child: result);
}

class EditionChoiceChip extends StatelessWidget {
  const EditionChoiceChip({
    super.key,
    required this.label,
    required this.selected,
    this.onSelected,
    this.avatar,
    this.backgroundColor,
    this.labelStyle,
    this.side,
    this.shape,
    this.showCheckmark,
    this.visualDensity,
  });

  final Widget label;
  final bool selected;
  final ValueChanged<bool>? onSelected;
  final Widget? avatar;
  final Color? backgroundColor;
  final TextStyle? labelStyle;
  final BorderSide? side;
  final OutlinedBorder? shape;
  final bool? showCheckmark;
  final VisualDensity? visualDensity;

  @override
  Widget build(BuildContext context) => !_miuix ? ChoiceChip(
        label: label,
        selected: selected,
        onSelected: onSelected,
        avatar: avatar,
        backgroundColor: backgroundColor,
        labelStyle: labelStyle,
        side: side,
        shape: shape,
        showCheckmark: showCheckmark,
        visualDensity: visualDensity,
      ) : _chip(context,
    label: label, avatar: avatar, selected: selected, labelStyle: labelStyle,
    enabled: onSelected != null, background: backgroundColor,
    onPressed: () => onSelected?.call(!selected),
  );
}

class EditionFilterChip extends StatelessWidget {
  const EditionFilterChip({
    super.key,
    required this.label,
    this.selected = false,
    required this.onSelected,
    this.avatar,
    this.backgroundColor,
    this.disabledColor,
    this.elevation,
    this.labelPadding,
    this.labelStyle,
    this.materialTapTargetSize,
    this.padding,
    this.selectedColor,
    this.shape,
    this.showCheckmark,
    this.side,
    this.tooltip,
    this.visualDensity,
  });

  final Widget label;
  final bool selected;
  final ValueChanged<bool>? onSelected;
  final Widget? avatar;
  final Color? backgroundColor;
  final Color? disabledColor;
  final double? elevation;
  final EdgeInsetsGeometry? labelPadding;
  final TextStyle? labelStyle;
  final MaterialTapTargetSize? materialTapTargetSize;
  final EdgeInsetsGeometry? padding;
  final Color? selectedColor;
  final OutlinedBorder? shape;
  final bool? showCheckmark;
  final BorderSide? side;
  final String? tooltip;
  final VisualDensity? visualDensity;

  @override
  Widget build(BuildContext context) => !_miuix ? FilterChip(
        label: label,
        selected: selected,
        onSelected: onSelected,
        avatar: avatar,
        backgroundColor: backgroundColor,
        disabledColor: disabledColor,
        elevation: elevation,
        labelPadding: labelPadding,
        labelStyle: labelStyle,
        materialTapTargetSize: materialTapTargetSize,
        padding: padding,
        selectedColor: selectedColor,
        shape: shape,
        showCheckmark: showCheckmark,
        side: side,
        tooltip: tooltip,
        visualDensity: visualDensity,
      ) : _chip(context,
    label: label, avatar: avatar, selected: selected, labelStyle: labelStyle,
    background: backgroundColor, disabledColor: disabledColor, selectedColor: selectedColor,
    padding: padding, tooltip: tooltip, enabled: onSelected != null,
    onPressed: () => onSelected?.call(!selected),
  );
}

class EditionChip extends StatelessWidget {
  const EditionChip({
    super.key,
    required this.label,
    this.avatar,
    this.visualDensity,
  });

  final Widget label;
  final Widget? avatar;
  final VisualDensity? visualDensity;

  @override
  Widget build(BuildContext context) => !_miuix ? Chip(
        label: label,
        avatar: avatar,
        visualDensity: visualDensity,
      ) : _chip(context, label: label, avatar: avatar);
}

class EditionActionChip extends StatelessWidget {
  const EditionActionChip({
    super.key,
    required this.label,
    this.labelStyle,
    this.onPressed,
    this.backgroundColor,
    this.disabledColor,
    this.elevation,
    this.shape,
  });

  final Widget label;
  final TextStyle? labelStyle;
  final VoidCallback? onPressed;
  final Color? backgroundColor;
  final Color? disabledColor;
  final double? elevation;
  final OutlinedBorder? shape;

  @override
  Widget build(BuildContext context) => !_miuix ? ActionChip(
        label: label,
        labelStyle: labelStyle,
        onPressed: onPressed,
        backgroundColor: backgroundColor,
        disabledColor: disabledColor,
        elevation: elevation,
        shape: shape,
      ) : _chip(context,
    label: label, labelStyle: labelStyle, onPressed: onPressed, enabled: onPressed != null,
    background: backgroundColor, disabledColor: disabledColor,
  );
}

class EditionInputChip extends StatelessWidget {
  const EditionInputChip({
    super.key,
    required this.label,
    this.labelStyle,
    this.onPressed,
    this.selected = false,
    this.selectedColor,
    this.backgroundColor,
    this.disabledColor,
    this.deleteIcon,
    this.onDeleted,
    this.shape,
  });

  final Widget label;
  final TextStyle? labelStyle;
  final VoidCallback? onPressed;
  final bool selected;
  final Color? selectedColor;
  final Color? backgroundColor;
  final Color? disabledColor;
  final Widget? deleteIcon;
  final VoidCallback? onDeleted;
  final OutlinedBorder? shape;

  @override
  Widget build(BuildContext context) => !_miuix ? InputChip(
        label: label,
        labelStyle: labelStyle,
        onPressed: onPressed,
        selected: selected,
        selectedColor: selectedColor,
        backgroundColor: backgroundColor,
        disabledColor: disabledColor,
        deleteIcon: deleteIcon,
        onDeleted: onDeleted,
        shape: shape,
      ) : _chip(context,
    label: label, labelStyle: labelStyle, selected: selected, onPressed: onPressed,
    background: backgroundColor, selectedColor: selectedColor, disabledColor: disabledColor,
    enabled: onPressed != null || onDeleted != null,
    trailing: onDeleted == null ? null : MiuixIconButton(
      minWidth: 24, minHeight: 24, onPressed: onDeleted,
      child: deleteIcon ?? MiuixIcon(vector: MiuixIcons.os4.close, size: 16),
    ),
  );
}

class EditionSegmentedButton<T> extends StatefulWidget {
  const EditionSegmentedButton({
    super.key,
    required this.segments,
    required this.selected,
    this.onSelectionChanged,
    this.emptySelectionAllowed = false,
    this.showSelectedIcon = true,
    this.style,
  });

  final List<ButtonSegment<T>> segments;
  final Set<T> selected;
  final ValueChanged<Set<T>>? onSelectionChanged;
  final bool emptySelectionAllowed;
  final bool showSelectedIcon;
  final ButtonStyle? style;

  @override
  State<EditionSegmentedButton<T>> createState() => _SegmentState<T>();
}

class _SegmentState<T> extends State<EditionSegmentedButton<T>> {
  void _select(ButtonSegment<T> item) {
    if (!item.enabled) return;
    if (widget.selected.contains(item.value)) {
      if (widget.emptySelectionAllowed) widget.onSelectionChanged?.call(<T>{});
      return;
    }
    widget.onSelectionChanged?.call({item.value});
  }

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return SegmentedButton<T>(
        segments: widget.segments,
        selected: widget.selected,
        onSelectionChanged: widget.onSelectionChanged,
        emptySelectionAllowed: widget.emptySelectionAllowed,
        showSelectedIcon: widget.showSelectedIcon,
        style: widget.style,
      );
    }
    final items = widget.segments;
    final selected = items.indexWhere((item) => widget.selected.contains(item.value));
    if (selected >= 0 && !widget.emptySelectionAllowed && widget.onSelectionChanged != null &&
        items.every((item) => item.enabled && item.icon == null && item.label is Text && (item.label as Text).data != null)) {
      return MiuixTabRow(
        tabs: [for (final item in items) (item.label as Text).data!],
        selectedTabIndex: selected, onTabSelected: (index) => _select(items[index]),
      );
    }
    return Wrap(spacing: 5, runSpacing: 5, children: [
      for (final item in items) _chip(context,
        label: item.label ?? item.icon!, avatar: item.label == null ? null : item.icon,
        tooltip: item.tooltip, selected: widget.selected.contains(item.value),
        enabled: item.enabled && widget.onSelectionChanged != null, onPressed: () => _select(item)),
    ]);
  }
}

class EditionTabBar extends StatelessWidget {
  const EditionTabBar({
    super.key,
    required this.tabs,
    this.controller,
    this.isScrollable = false,
    this.labelColor,
    this.labelPadding,
    this.onTap,
  });

  final List<Widget> tabs;
  final TabController? controller;
  final bool isScrollable;
  final Color? labelColor;
  final EdgeInsetsGeometry? labelPadding;
  final ValueChanged<int>? onTap;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return TabBar(
        tabs: this.tabs,
        controller: this.controller,
        isScrollable: isScrollable,
        labelColor: labelColor,
        labelPadding: labelPadding,
        onTap: onTap,
      );
    }
    final controller = this.controller ?? DefaultTabController.of(context);
    final tabs = this.tabs;
    void select(int index) {
      controller.animateTo(index);
      onTap?.call(index);
    }
    return ListenableBuilder(listenable: controller, builder: (context, _) {
      if (tabs.every((tab) => tab is Tab && tab.text != null && tab.icon == null)) {
        return MiuixTabRow(
          tabs: [for (final tab in tabs) (tab as Tab).text!],
          selectedTabIndex: controller.index, onTabSelected: select,
        );
      }
      final row = Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 0; i < tabs.length; i++) _chip(context,
          label: tabs[i], selected: i == controller.index, onPressed: () => select(i),
          padding: labelPadding ?? const EdgeInsets.symmetric(horizontal: 12)),
      ]);
      return SingleChildScrollView(scrollDirection: Axis.horizontal, child: row);
    });
  }
}
