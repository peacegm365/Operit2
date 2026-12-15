part of '../../edition_controls.dart';

/// Shared by the main navigator, startup, recovery and independent windows.
class EditionApp extends StatelessWidget {
  const EditionApp({
    super.key,
    required this.home,
    this.title = '',
    this.color,
    this.theme,
    this.darkTheme,
    this.themeMode = ThemeMode.system,
    this.themeAnimationDuration = kThemeAnimationDuration,
    this.localizationsDelegates,
    this.locale,
    this.supportedLocales = const [Locale('en', 'US')],
    this.builder,
  });

  final Widget home;
  final String title;
  final Color? color;
  final ThemeData? theme;
  final ThemeData? darkTheme;
  final ThemeMode themeMode;
  final Duration themeAnimationDuration;
  final Iterable<LocalizationsDelegate<dynamic>>? localizationsDelegates;
  final Locale? locale;
  final Iterable<Locale> supportedLocales;
  final TransitionBuilder? builder;

  @override
  Widget build(BuildContext context) {
    if (!_miuix) {
      return MaterialApp(
        debugShowCheckedModeBanner: false,
        title: title,
        color: color,
        theme: theme,
        darkTheme: darkTheme,
        themeMode: themeMode,
        themeAnimationDuration: themeAnimationDuration,
        localizationsDelegates: localizationsDelegates,
        locale: locale,
        supportedLocales: supportedLocales,
        builder: builder,
        home: home,
      );
    }
    return WidgetsApp(
      debugShowCheckedModeBanner: false,
      title: title,
      color: color ?? theme?.colorScheme.primary ?? const Color(0xff3482ff),
      localizationsDelegates: [
        ...?localizationsDelegates,
        DefaultMaterialLocalizations.delegate,
        DefaultCupertinoLocalizations.delegate,
      ],
      locale: locale,
      supportedLocales: supportedLocales,
      home: home,
      pageRouteBuilder: <T>(settings, builder) =>
          editionPageRoute<T>(settings: settings, builder: builder),
      builder: (context, navigator) {
        final dark = themeMode == ThemeMode.dark ||
            (themeMode == ThemeMode.system &&
                MediaQuery.platformBrightnessOf(context) == Brightness.dark);
        // Existing preferences supply fonts and accent colors. Keep Theme.of
        // available to consumers of those tokens, without a Material surface.
        final tokens = (dark ? darkTheme : null) ?? theme ?? ThemeData.light();
        return AnimatedTheme(
          data: tokens,
          duration: themeAnimationDuration,
          child: Builder(builder: (context) {
            final ambient = Theme.of(context);
            final scheme = ambient.colorScheme;
            final base = MiuixThemeData.of(
              scheme.brightness,
              fontWeightAdjustment: MediaQuery.boldTextOf(context) ? 100 : 0,
            );
            final colors = base.colors.copy(
              primary: scheme.primary,
              onPrimary: scheme.onPrimary,
              primaryContainer: scheme.primaryContainer,
              onPrimaryContainer: scheme.onPrimaryContainer,
            );
            return MiuixTheme(
              data: base.copyWith(colors: colors),
              child: MiuixContentColor(
                color: colors.onBackground,
                child: DefaultSelectionStyle(
                  cursorColor: colors.primary,
                  selectionColor: colors.primary.withValues(alpha: 0.32),
                  child: DefaultTextStyle(
                    style: ambient.textTheme.bodyMedium!.copyWith(color: colors.onBackground),
                    child: Builder(builder: (context) =>
                        builder?.call(context, navigator) ?? navigator!),
                  ),
                ),
              ),
            );
          }),
        );
      },
    );
  }
}

/// Each route keeps its popups below the Navigator and above nested scaffolds.
Widget _popupRoot(Widget child) => MiuixPopupScope(
  establishRoot: true,
  child: MiuixPopupHost(child: child),
);

PageRoute<T> editionPageRoute<T>({
  required WidgetBuilder builder,
  RouteSettings? settings,
  bool fullscreenDialog = false,
  bool maintainState = true,
}) {
  if (!_miuix) {
    return MaterialPageRoute<T>(
      builder: builder,
      settings: settings,
      fullscreenDialog: fullscreenDialog,
      maintainState: maintainState,
    );
  }
  return PageRouteBuilder<T>(
    settings: settings,
    fullscreenDialog: fullscreenDialog,
    maintainState: maintainState,
    pageBuilder: (context, animation, secondary) => _popupRoot(Builder(builder: builder)),
    transitionsBuilder: (context, animation, secondary, child) {
      final progress = animation.drive(CurveTween(curve: Curves.easeOutCubic));
      return FadeTransition(
        opacity: progress,
        child: SlideTransition(
          textDirection: Directionality.of(context),
          position: progress.drive(Tween<Offset>(
            begin: fullscreenDialog ? const Offset(0, 0.1) : const Offset(0.12, 0),
            end: Offset.zero,
          )),
          child: child,
        ),
      );
    },
  );
}

/// Retained pages need a local Overlay for Flutter portals and text selections.
/// Miuix dialogs and menus register with the popup host inside that overlay.
class EditionOverlay extends StatelessWidget {
  const EditionOverlay({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) => Overlay.wrap(
    child: _miuix ? _popupRoot(child) : child,
  );
}
