part of '../../edition_controls.dart';

class EditionTextField extends TextField {
  const EditionTextField({
    super.key, super.controller, super.focusNode, super.enabled, super.readOnly,
    super.autofocus, super.style, super.decoration, super.inputFormatters,
    super.keyboardType, super.textInputAction, super.textAlign, super.textAlignVertical,
    super.minLines, super.maxLines, super.expands, super.maxLength, super.obscureText,
    super.autocorrect, super.enableSuggestions, super.cursorColor, super.cursorWidth,
    super.cursorHeight, super.contextMenuBuilder, super.contentInsertionConfiguration,
    super.onChanged, super.onSubmitted,
  });

  @override
  State<TextField> createState() => _miuix ? _EditorState() : super.createState();
}

class _EditorState extends State<TextField> {
  @override
  Widget build(BuildContext context) => _editor(context, widget);
}

class EditionTextFormField extends TextFormField {
  EditionTextFormField({
    super.key, super.controller, super.initialValue, super.focusNode, super.enabled,
    super.autofocus, super.readOnly, super.obscureText, super.keyboardType,
    super.minLines, super.maxLines, super.autocorrect, super.enableSuggestions,
    super.enableIMEPersonalizedLearning, super.smartDashesType, super.smartQuotesType,
    super.style, super.decoration, super.inputFormatters, super.onChanged,
    super.onFieldSubmitted, super.validator, super.onSaved, super.autovalidateMode,
  });

  // Let TextFormField own the controller, reset, restoration and error state.
  // Replace only the editor returned by the pinned Flutter form builder.
  @override
  FormFieldBuilder<String> get builder {
    final original = super.builder;
    if (!_miuix) return original;
    return (field) {
      final scope = original(field);
      if (scope is! UnmanagedRestorationScope || scope.child is! TextField) {
        return scope;
      }
      return UnmanagedRestorationScope(
        bucket: scope.bucket,
        child: _editor(field.context, scope.child as TextField),
      );
    };
  }
}

Widget _editor(BuildContext context, TextField input) {
  final theme = MiuixTheme.of(context);
  final d = input.decoration ?? const InputDecoration();
  final padding = d.contentPadding?.resolve(Directionality.of(context)) ??
      EdgeInsets.symmetric(horizontal: 16, vertical: d.isDense == true ? 10 : 14);
  final outline = d.errorText != null || d.error != null ? theme.colors.error : theme.colors.primary;
  final background = d.filled == false ? Colors.transparent : d.fillColor ?? theme.colors.secondaryContainer;
  final leading = d.prefixIcon ?? d.prefix;
  final trailing = d.suffixIcon ?? d.suffix ?? (d.suffixText == null ? null : Text(d.suffixText!, style: d.suffixStyle));
  final field = MiuixTextField(
    controller: input.controller,
    focusNode: input.focusNode,
    enabled: input.enabled ?? d.enabled,
    readOnly: input.readOnly,
    autofocus: input.autofocus,
    keyboardType: input.keyboardType,
    textInputAction: input.textInputAction,
    textCapitalization: input.textCapitalization,
    inputFormatters: input.inputFormatters,
    minLines: input.minLines,
    maxLines: input.maxLines,
    expands: input.expands,
    maxLength: input.maxLength,
    obscureText: input.obscureText,
    autocorrect: input.autocorrect,
    enableSuggestions: input.enableSuggestions,
    enableIMEPersonalizedLearning: input.enableIMEPersonalizedLearning,
    smartDashesType: input.smartDashesType,
    smartQuotesType: input.smartQuotesType,
    cursorColor: input.cursorColor,
    cursorWidth: input.cursorWidth,
    cursorHeight: input.cursorHeight,
    textAlign: input.textAlign,
    textAlignVertical: input.textAlignVertical,
    textStyle: input.style,
    contentInsertionConfiguration: input.contentInsertionConfiguration,
    contextMenuBuilder: input.contextMenuBuilder,
    onChanged: input.onChanged,
    onSubmitted: input.onSubmitted,
    label: d.labelText ?? '',
    hint: d.hint,
    hintText: d.hintText,
    hintStyle: d.hintStyle,
    counterText: d.counterText,
    insideMargin: padding,
    colors: MiuixTextFieldColors(
      backgroundColor: background,
      labelColor: theme.colors.onSecondaryContainer,
      borderColor: background == Colors.transparent && d.border == InputBorder.none
          ? Colors.transparent : outline,
    ),
    leadingIcon: leading == null ? null : Padding(
      padding: EdgeInsets.only(left: 8, right: padding.left),
      child: ConstrainedBox(constraints: d.prefixIconConstraints ?? const BoxConstraints(), child: leading),
    ),
    trailingIcon: trailing == null ? null : Padding(
      padding: const EdgeInsetsDirectional.only(start: 6, end: 8),
      child: ConstrainedBox(constraints: d.suffixIconConstraints ?? const BoxConstraints(), child: trailing),
    ),
  );
  return _fieldDetails(context, d, field, expands: input.expands);
}

Widget _fieldDetails(BuildContext context, InputDecoration decoration, Widget child, {bool expands = false}) {
  final error = decoration.errorText;
  final helper = decoration.helperText;
  final theme = MiuixTheme.of(context);
  final detail = decoration.error ?? (error != null
      ? Semantics(liveRegion: true, child: Text(error, maxLines: decoration.errorMaxLines,
          style: decoration.errorStyle ?? theme.textStyles.footnote1.copyWith(color: theme.colors.error)))
      : decoration.helper ?? (helper == null ? null : Text(helper, maxLines: decoration.helperMaxLines,
          style: decoration.helperStyle ?? theme.textStyles.footnote1.copyWith(color: theme.colors.onSurfaceVariantSummary))));
  if (detail == null && decoration.label == null) return child;
  return Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    children: [
      if (decoration.label != null) decoration.label!,
      if (expands) Expanded(child: child) else child,
      if (detail != null) Padding(padding: const EdgeInsets.fromLTRB(12, 4, 12, 0), child: detail),
    ],
  );
}

class EditionInputDecorator extends InputDecorator {
  const EditionInputDecorator({super.key, required super.decoration, super.child});

  @override
  State<InputDecorator> createState() => _miuix ? _DecorationState() : super.createState();
}

class _DecorationState extends State<InputDecorator> {
  @override
  Widget build(BuildContext context) {
    final theme = MiuixTheme.of(context);
    final d = widget.decoration;
    return _fieldDetails(context, d, MiuixCard(
      cornerRadius: 14,
      colors: MiuixCardColors(color: d.fillColor ?? theme.colors.secondaryContainer, contentColor: theme.colors.onSurface),
      child: Padding(
        padding: d.contentPadding ?? const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (d.labelText != null) Text(d.labelText!, style: theme.textStyles.footnote1.copyWith(
            color: d.errorText == null ? theme.colors.onSurfaceVariantSummary : theme.colors.error)),
          if (d.prefixIcon == null && d.suffixIcon == null) ?widget.child
          else Row(children: [?d.prefixIcon, Expanded(child: widget.child ?? const SizedBox.shrink()), ?d.suffixIcon]),
        ]),
      ),
    ));
  }
}
