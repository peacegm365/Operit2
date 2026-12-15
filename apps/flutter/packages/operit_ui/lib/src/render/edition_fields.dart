part of '../../edition_controls.dart';

class EditionTextField extends StatelessWidget {
  const EditionTextField({
    super.key,
    this.controller,
    this.focusNode,
    this.enabled,
    this.readOnly = false,
    this.autofocus = false,
    this.style,
    this.decoration = const InputDecoration(),
    this.inputFormatters,
    this.keyboardType,
    this.textInputAction,
    this.textAlign = TextAlign.start,
    this.textAlignVertical,
    this.minLines,
    this.maxLines = 1,
    this.expands = false,
    this.maxLength,
    this.obscureText = false,
    this.autocorrect,
    this.enableSuggestions = true,
    this.cursorColor,
    this.cursorWidth = 2.0,
    this.cursorHeight,
    this.contextMenuBuilder = _defaultMenu,
    this.contentInsertionConfiguration,
    this.onChanged,
    this.onSubmitted,
    this.enableIMEPersonalizedLearning = true,
    this.smartDashesType,
    this.smartQuotesType,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final bool? enabled;
  final bool readOnly;
  final bool autofocus;
  final TextStyle? style;
  final InputDecoration? decoration;
  final List<TextInputFormatter>? inputFormatters;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final TextAlign textAlign;
  final TextAlignVertical? textAlignVertical;
  final int? minLines;
  final int? maxLines;
  final bool expands;
  final int? maxLength;
  final bool obscureText;
  final bool? autocorrect;
  final bool enableSuggestions;
  final Color? cursorColor;
  final double cursorWidth;
  final double? cursorHeight;
  final EditableTextContextMenuBuilder? contextMenuBuilder;
  final ContentInsertionConfiguration? contentInsertionConfiguration;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final bool enableIMEPersonalizedLearning;
  final SmartDashesType? smartDashesType;
  final SmartQuotesType? smartQuotesType;

  static Widget _defaultMenu(BuildContext context, EditableTextState state) =>
      editionEditorToolbar(editableTextState: state);

  @override
  Widget build(BuildContext context) {
    if (_miuix) return _editor(context, this);
    return TextField(
      controller: controller,
      focusNode: focusNode,
      enabled: enabled,
      readOnly: readOnly,
      autofocus: autofocus,
      style: style,
      decoration: decoration,
      inputFormatters: inputFormatters,
      keyboardType: keyboardType,
      textInputAction: textInputAction,
      textAlign: textAlign,
      textAlignVertical: textAlignVertical,
      minLines: minLines,
      maxLines: maxLines,
      expands: expands,
      maxLength: maxLength,
      obscureText: obscureText,
      autocorrect: autocorrect,
      enableSuggestions: enableSuggestions,
      cursorColor: cursorColor,
      cursorWidth: cursorWidth,
      cursorHeight: cursorHeight,
      contextMenuBuilder: contextMenuBuilder,
      contentInsertionConfiguration: contentInsertionConfiguration,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      enableIMEPersonalizedLearning: enableIMEPersonalizedLearning,
      smartDashesType: smartDashesType,
      smartQuotesType: smartQuotesType,
    );
  }
}

class EditionTextFormField extends StatelessWidget {
  const EditionTextFormField({
    super.key,
    this.controller,
    this.initialValue,
    this.focusNode,
    this.enabled,
    this.autofocus = false,
    this.readOnly = false,
    this.obscureText = false,
    this.keyboardType,
    this.minLines,
    this.maxLines = 1,
    this.autocorrect = true,
    this.enableSuggestions = true,
    this.enableIMEPersonalizedLearning = true,
    this.smartDashesType,
    this.smartQuotesType,
    this.style,
    this.decoration = const InputDecoration(),
    this.inputFormatters,
    this.onChanged,
    this.onFieldSubmitted,
    this.validator,
    this.onSaved,
    this.autovalidateMode,
  }) : assert(initialValue == null || controller == null);

  final TextEditingController? controller;
  final String? initialValue;
  final FocusNode? focusNode;
  final bool? enabled;
  final bool autofocus;
  final bool readOnly;
  final bool obscureText;
  final TextInputType? keyboardType;
  final int? minLines;
  final int? maxLines;
  final bool autocorrect;
  final bool enableSuggestions;
  final bool enableIMEPersonalizedLearning;
  final SmartDashesType? smartDashesType;
  final SmartQuotesType? smartQuotesType;
  final TextStyle? style;
  final InputDecoration? decoration;
  final List<TextInputFormatter>? inputFormatters;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onFieldSubmitted;
  final String? Function(String?)? validator;
  final ValueChanged<String?>? onSaved;
  final AutovalidateMode? autovalidateMode;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return TextFormField(
        controller: controller,
        initialValue: initialValue,
        focusNode: focusNode,
        enabled: enabled,
        autofocus: autofocus,
        readOnly: readOnly,
        obscureText: obscureText,
        keyboardType: keyboardType,
        minLines: minLines,
        maxLines: maxLines,
        autocorrect: autocorrect,
        enableSuggestions: enableSuggestions,
        enableIMEPersonalizedLearning: enableIMEPersonalizedLearning,
        smartDashesType: smartDashesType,
        smartQuotesType: smartQuotesType,
        style: style,
        decoration: decoration,
        inputFormatters: inputFormatters,
        onChanged: onChanged,
        onFieldSubmitted: onFieldSubmitted,
        validator: validator,
        onSaved: onSaved,
        autovalidateMode: autovalidateMode,
      );
    }
    return _MiuixFormInput(this);
  }
}

/// Keep validation and editing synchronized for both owned and external controllers.
class _MiuixFormInput extends FormField<String> {
  _MiuixFormInput(this.input) : super(
    initialValue: input.controller?.text ?? input.initialValue ?? '',
    enabled: input.enabled ?? input.decoration?.enabled ?? true,
    validator: input.validator,
    onSaved: input.onSaved,
    autovalidateMode: input.autovalidateMode,
    builder: (field) {
      final state = field as _MiuixFormInputState;
      final decoration = input.decoration ?? const InputDecoration();
      return EditionTextField(
        controller: state.controller,
        decoration: field.hasError ? decoration.copyWith(errorText: field.errorText) : decoration,
        onSubmitted: input.onFieldSubmitted,
        focusNode: input.focusNode,
        enabled: input.enabled,
        autofocus: input.autofocus,
        readOnly: input.readOnly,
        obscureText: input.obscureText,
        keyboardType: input.keyboardType,
        minLines: input.minLines,
        maxLines: input.maxLines,
        autocorrect: input.autocorrect,
        enableSuggestions: input.enableSuggestions,
        enableIMEPersonalizedLearning: input.enableIMEPersonalizedLearning,
        smartDashesType: input.smartDashesType,
        smartQuotesType: input.smartQuotesType,
        style: input.style,
        inputFormatters: input.inputFormatters,
        onChanged: input.onChanged,
      );
    },
  );

  final EditionTextFormField input;

  @override
  FormFieldState<String> createState() => _MiuixFormInputState();
}

class _MiuixFormInputState extends FormFieldState<String> {
  EditionTextFormField get input => (widget as _MiuixFormInput).input;
  late TextEditingController controller;

  @override
  void initState() {
    super.initState();
    controller = input.controller ?? TextEditingController(text: value);
    controller.addListener(_changed);
  }

  void _changed() {
    if (controller.text != value) didChange(controller.text);
  }

  @override
  void didUpdateWidget(_MiuixFormInput oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.input.controller == input.controller) return;
    final previous = controller;
    previous.removeListener(_changed);
    controller = input.controller ?? TextEditingController.fromValue(previous.value);
    if (oldWidget.input.controller == null) previous.dispose();
    controller.addListener(_changed);
    setValue(controller.text);
  }

  @override
  void reset() {
    super.reset();
    controller.value = TextEditingValue(text: value ?? '');
    input.onChanged?.call(controller.text);
  }

  @override
  void dispose() {
    controller.removeListener(_changed);
    if (input.controller == null) controller.dispose();
    super.dispose();
  }
}

Widget _editor(BuildContext context, EditionTextField input) {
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
    textCapitalization: TextCapitalization.none,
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

class EditionInputDecorator extends StatelessWidget {
  const EditionInputDecorator({
    super.key,
    required this.decoration,
    this.child,
  });

  final InputDecoration decoration;
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return InputDecorator(
        decoration: decoration,
        child: child,
      );
    }
    final theme = MiuixTheme.of(context);
    final d = decoration;
    return _fieldDetails(context, d, MiuixCard(
      cornerRadius: 14,
      colors: MiuixCardColors(color: d.fillColor ?? theme.colors.secondaryContainer, contentColor: theme.colors.onSurface),
      child: Padding(
        padding: d.contentPadding ?? const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (d.labelText != null) Text(d.labelText!, style: theme.textStyles.footnote1.copyWith(
            color: d.errorText == null ? theme.colors.onSurfaceVariantSummary : theme.colors.error)),
          if (d.prefixIcon == null && d.suffixIcon == null) ?child
          else Row(children: [?d.prefixIcon, Expanded(child: child ?? const SizedBox.shrink()), ?d.suffixIcon]),
        ]),
      ),
    ));
  }
}

Widget editionEditorToolbar({required EditableTextState editableTextState}) =>
    editionSelectionToolbar(
      anchors: editableTextState.contextMenuAnchors,
      buttonItems: editableTextState.contextMenuButtonItems,
    );

Widget editionSelectionToolbar({
  required TextSelectionToolbarAnchors anchors,
  required List<ContextMenuButtonItem> buttonItems,
}) => _miuix
    ? MiuixSelectionToolbar(anchors: anchors, buttonItems: buttonItems)
    : AdaptiveTextSelectionToolbar.buttonItems(anchors: anchors, buttonItems: buttonItems);

class EditionSelectionArea extends StatelessWidget {
  const EditionSelectionArea({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) return SelectionArea(child: child);
    return SelectableRegion(
      selectionControls: materialTextSelectionHandleControls,
      contextMenuBuilder: (context, state) => MiuixSelectionToolbar(
        anchors: state.contextMenuAnchors,
        buttonItems: state.contextMenuButtonItems,
      ),
      child: child,
    );
  }
}

class EditionSelectableText extends StatelessWidget {
  const EditionSelectableText(this.data, {
    super.key,
    this.style,
    this.textAlign,
    this.maxLines,
  });

  final String data;
  final TextStyle? style;
  final TextAlign? textAlign;
  final int? maxLines;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return SelectableText(data, style: style, textAlign: textAlign, maxLines: maxLines);
    }
    return EditionSelectionArea(
      child: Text(data, style: style, textAlign: textAlign, maxLines: maxLines),
    );
  }
}
