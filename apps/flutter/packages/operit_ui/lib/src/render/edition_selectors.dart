part of '../../edition_controls.dart';

class EditionSwitch extends Switch {
  const EditionSwitch({super.key, required super.value, required super.onChanged,
    super.trackColor, super.thumbColor, super.materialTapTargetSize});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : MiuixSwitch(
    value: value, enabled: onChanged != null, onChanged: onChanged,
  );
}

class EditionSwitchListTile extends SwitchListTile {
  const EditionSwitchListTile({super.key, super.title, super.subtitle, super.secondary,
    super.contentPadding, required super.value, required super.onChanged});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : MergeSemantics(
    child: EditionListTile(
      title: title, subtitle: subtitle, leading: secondary, contentPadding: contentPadding,
      enabled: onChanged != null, onTap: onChanged == null ? null : () => onChanged!(!value),
      trailing: MiuixSwitch(value: value, enabled: onChanged != null, onChanged: onChanged),
    ),
  );
}

class EditionCheckbox extends Checkbox {
  const EditionCheckbox({super.key, required super.value, required super.onChanged});

  @override
  State<Checkbox> createState() => _miuix ? _CheckboxState() : super.createState();
}

class _CheckboxState extends State<Checkbox> {
  @override
  Widget build(BuildContext context) => Semantics(
    checked: widget.value, enabled: widget.onChanged != null,
    child: MiuixCheckbox(value: widget.value, enabled: widget.onChanged != null,
      onChanged: widget.onChanged),
  );
}

class EditionCheckboxListTile extends CheckboxListTile {
  const EditionCheckboxListTile({super.key, super.title, super.dense, super.contentPadding,
    required super.value, required super.onChanged});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : MergeSemantics(
    child: EditionListTile(
      title: title, contentPadding: contentPadding, dense: dense,
      enabled: onChanged != null, onTap: onChanged == null ? null : () => onChanged!(value != true),
      trailing: EditionCheckbox(value: value, onChanged: onChanged),
    ),
  );
}

class EditionRadio<T> extends Radio<T> {
  const EditionRadio({super.key, required super.value, super.enabled});

  @override
  State<Radio<T>> createState() => _miuix ? _RadioState<T>() : super.createState();
}

class _RadioState<T> extends State<Radio<T>> {
  @override
  Widget build(BuildContext context) {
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

class EditionRadioListTile<T> extends RadioListTile<T> {
  const EditionRadioListTile({super.key, required super.value, super.title, super.contentPadding});

  @override
  State<RadioListTile<T>> createState() => _miuix ? _RadioTileState<T>() : super.createState();
}

class _RadioTileState<T> extends State<RadioListTile<T>> {
  @override
  Widget build(BuildContext context) {
    final group = RadioGroup.maybeOf<T>(context);
    return MergeSemantics(child: EditionListTile(
      title: widget.title, contentPadding: widget.contentPadding,
      onTap: group == null ? null : () => group.onChanged(widget.value),
      trailing: EditionRadio<T>(value: widget.value),
    ));
  }
}

class EditionSlider extends Slider {
  const EditionSlider({super.key, required super.value, required super.onChanged,
    super.min, super.max, super.divisions, super.label, super.onChangeEnd});

  @override
  State<Slider> createState() => _miuix ? _SliderState() : super.createState();
}

class _SliderState extends State<Slider> {
  double? _pending;

  @override
  Widget build(BuildContext context) => Semantics(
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

class EditionRangeSlider extends RangeSlider {
  EditionRangeSlider({super.key, required super.values, required super.onChanged, super.labels});

  @override
  State<RangeSlider> createState() => _miuix ? _RangeState() : super.createState();
}

class _RangeState extends State<RangeSlider> {
  @override
  Widget build(BuildContext context) => Semantics(
    value: widget.labels == null ? null : '${widget.labels!.start} – ${widget.labels!.end}',
    child: MiuixRangeSlider(
      startValue: widget.values.start, endValue: widget.values.end,
      min: widget.min, max: widget.max, enabled: widget.onChanged != null,
      onValueChanged: widget.onChanged == null ? null : (range) =>
          widget.onChanged!(RangeValues(range.$1, range.$2)),
    ),
  );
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

class EditionChoiceChip extends ChoiceChip {
  const EditionChoiceChip({super.key, required super.label, required super.selected,
    super.onSelected, super.avatar, super.backgroundColor, super.labelStyle, super.side,
    super.shape, super.showCheckmark, super.visualDensity});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : _chip(context,
    label: label, avatar: avatar, selected: selected, labelStyle: labelStyle,
    enabled: onSelected != null, background: backgroundColor,
    onPressed: () => onSelected?.call(!selected),
  );
}

class EditionFilterChip extends FilterChip {
  const EditionFilterChip({super.key, required super.label, super.selected, required super.onSelected,
    super.avatar, super.backgroundColor, super.disabledColor, super.elevation, super.labelPadding,
    super.labelStyle, super.materialTapTargetSize, super.padding, super.selectedColor, super.shape,
    super.showCheckmark, super.side, super.tooltip, super.visualDensity});

  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : _chip(context,
    label: label, avatar: avatar, selected: selected, labelStyle: labelStyle,
    background: backgroundColor, disabledColor: disabledColor, selectedColor: selectedColor,
    padding: padding, tooltip: tooltip, enabled: onSelected != null,
    onPressed: () => onSelected?.call(!selected),
  );
}

class EditionChip extends Chip {
  const EditionChip({super.key, required super.label, super.avatar, super.visualDensity});
  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : _chip(context, label: label, avatar: avatar);
}

class EditionActionChip extends ActionChip {
  const EditionActionChip({super.key, required super.label, super.labelStyle, super.onPressed,
    super.backgroundColor, super.disabledColor, super.elevation, super.shape});
  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : _chip(context,
    label: label, labelStyle: labelStyle, onPressed: onPressed, enabled: onPressed != null,
    background: backgroundColor, disabledColor: disabledColor,
  );
}

class EditionInputChip extends InputChip {
  const EditionInputChip({super.key, required super.label, super.labelStyle, super.onPressed,
    super.selected, super.selectedColor, super.backgroundColor, super.disabledColor,
    super.deleteIcon, super.onDeleted, super.shape});
  @override
  Widget build(BuildContext context) => !_miuix ? super.build(context) : _chip(context,
    label: label, labelStyle: labelStyle, selected: selected, onPressed: onPressed,
    background: backgroundColor, selectedColor: selectedColor, disabledColor: disabledColor,
    enabled: onPressed != null || onDeleted != null,
    trailing: onDeleted == null ? null : MiuixIconButton(
      minWidth: 24, minHeight: 24, onPressed: onDeleted,
      child: deleteIcon ?? MiuixIcon(vector: MiuixIcons.os4.close, size: 16),
    ),
  );
}

class EditionSegmentedButton<T> extends SegmentedButton<T> {
  const EditionSegmentedButton({super.key, required super.segments, required super.selected,
    super.onSelectionChanged, super.emptySelectionAllowed, super.showSelectedIcon, super.style});

  @override
  State<SegmentedButton<T>> createState() => _miuix ? _SegmentState<T>() : super.createState();
}

class _SegmentState<T> extends State<SegmentedButton<T>> {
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

class EditionTabBar extends TabBar {
  const EditionTabBar({super.key, required super.tabs, super.controller, super.isScrollable,
    super.labelColor, super.labelPadding, super.onTap});

  @override
  State<TabBar> createState() => _miuix ? _TabState() : super.createState();
}

class _TabState extends State<TabBar> {
  @override
  Widget build(BuildContext context) {
    final controller = widget.controller ?? DefaultTabController.of(context);
    final tabs = widget.tabs;
    void select(int index) {
      controller.animateTo(index);
      widget.onTap?.call(index);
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
          padding: widget.labelPadding ?? const EdgeInsets.symmetric(horizontal: 12)),
      ]);
      return SingleChildScrollView(scrollDirection: Axis.horizontal, child: row);
    });
  }
}
