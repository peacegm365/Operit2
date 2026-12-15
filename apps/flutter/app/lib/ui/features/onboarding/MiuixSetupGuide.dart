// ignore_for_file: file_names

import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_miuix/miuix.dart';

/// Keeps the welcome screen and the setup pages on one Miuix backdrop.
/// The route owns the animations so returning to the welcome screen reverses
/// the reveal without replaying the initial delay.
class MiuixSetupGuide extends StatelessWidget {
  const MiuixSetupGuide({
    super.key,
    required this.intro,
    required this.transition,
    required this.backdrop,
    required this.title,
    required this.tagline,
    required this.startLabel,
    required this.onStart,
    required this.child,
  });

  final Animation<double> intro;
  final Animation<double> transition;
  final MiuixLayerBackdrop backdrop;
  final String title;
  final String tagline;
  final String startLabel;
  final VoidCallback? onStart;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final colors = MiuixTheme.of(context).colors;
    return Stack(
      fit: StackFit.expand,
      children: [
        MiuixLayerBackdropCapture(
          backdrop: backdrop,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  Color.alphaBlend(colors.primary.withValues(alpha: .16), colors.background),
                  colors.background,
                  Color.alphaBlend(colors.primary.withValues(alpha: .09), colors.background),
                ],
              ),
            ),
          ),
        ),
        SafeArea(
          child: LayoutBuilder(builder: (context, bounds) {
            final h = bounds.maxHeight;
            final buttonY = math.min(h * .78, h - 42);
            return AnimatedBuilder(
              animation: transition,
              child: child,
              builder: (context, pages) {
                final t = Curves.easeInOutCubicEmphasized.transform(transition.value);
                return Stack(
                  fit: StackFit.expand,
                  children: [
                    if (t < 1)
                      IgnorePointer(
                        ignoring: t > 0,
                        child: Opacity(
                          opacity: 1 - t,
                          child: _welcome(context, buttonY),
                        ),
                      ),
                    Offstage(
                      offstage: t == 0,
                      child: IgnorePointer(
                        ignoring: t < 1,
                        child: ClipRRect(
                          clipper: _SetupReveal(buttonY, t),
                          child: ColoredBox(
                            color: colors.primary.withValues(alpha: (1 - t) * .85),
                            child: Opacity(
                              opacity: t,
                              child: Transform.scale(
                                alignment: Alignment.bottomCenter,


                                scale: .88 + .12 * t,
                                child: pages,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                );
              },
            );
          }),
        ),
      ],
    );
  }
  Widget _welcome(BuildContext context, double buttonY) {
    final colors = MiuixTheme.of(context).colors;
    final brand = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        MiuixIcon(vector: MiuixIcons.os4.aiScan, size: 90, tint: colors.primary),
        const SizedBox(height: 20),
        MiuixText(
          title,
          textAlign: TextAlign.center,
          color: colors.onBackground,
          fontSize: 46,
          height: 1.1,
          letterSpacing: -1.2,
          fontWeight: FontWeight.w900,
        ),
        const SizedBox(height: 10),
        MiuixText(
          tagline,
          textAlign: TextAlign.center,
          color: colors.onBackgroundVariant,
          fontSize: 14,
          fontWeight: FontWeight.w600,
          letterSpacing: .5,
        ),
      ],
    );
    return AnimatedBuilder(
      animation: intro,
      child: brand,
      builder: (context, child) {
        final t = intro.value;
        final scale = t < .246
            ? .5 + .45 * Curves.easeOutSine.transform(t / .246)
            : .95 + .05 * const Interval(.246, .637, curve: Curves.easeOutCubic).transform(t);
        final fade = const Interval(.034, .257, curve: Curves.easeOutCubic).transform(t);
        final button = const Interval(.749, 1, curve: Curves.easeOutCubic).transform(t);
        return Stack(
          fit: StackFit.expand,
          children: [
            DecoratedBox(
              decoration: BoxDecoration(
                gradient: RadialGradient(
                  center: const Alignment(0, -.48),
                  radius: .2 + .85 * Curves.easeOutCubic.transform(t),
                  colors: [
                    colors.primary.withValues(alpha: 0),
                    colors.primary.withValues(alpha: .22 - .14 * t),
                    colors.primary.withValues(alpha: 0),
                  ],
                  stops: const [0, .56, 1],
                ),
              ),
            ),
            Positioned(
              top: 0,
              left: 24,
              right: 24,
              height: math.max(0, buttonY - 48),
              child: Opacity(
                opacity: fade,
                child: Transform.scale(scale: scale, child: FittedBox(fit: BoxFit.scaleDown, child: child)),
              ),
            ),
            Positioned(
              top: buttonY - 35,
              left: 0,
              right: 0,
              child: Center(
                child: Opacity(
                  opacity: button,
                  child: Transform.scale(
                    scale: .9 + .1 * button,
                    child: MiuixGlassIconButton(
                      backdrop: backdrop,
                      size: 70,
                      shape: const MiuixGlassShape(cornerRadius: 35, smoothing: 0),
                      inheritTopBarMaterial: false,
                      fill: colors.primary,
                      material: MiuixGlassMaterial(
                        blurRadius: 24,
                        first: MiuixGlassColorLayer(
                          colors.primary.withValues(alpha: .88),
                          MiuixGlassColorBlendMode.srcOver,
                        ),
                      ),
                      semanticLabel: startLabel,
                      onPressed: button > 0 ? onStart : null,
                      child: MiuixIcon(
                        vector: MiuixIcons.os4.chevronForward,
                        size: 30,
                        tint: colors.onPrimary,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Expands the exact circular start-button bounds into the setup viewport.
class _SetupReveal extends CustomClipper<RRect> {
  const _SetupReveal(this.centerY, this.progress);
  final double centerY;
  final double progress;

  @override
  RRect getClip(Size size) => RRect.lerp(
    RRect.fromRectAndRadius(
      Rect.fromCircle(center: Offset(size.width / 2, centerY), radius: 35),
      const Radius.circular(35),
    ),
    RRect.fromRectAndRadius(Offset.zero & size, Radius.zero),
    progress,
  )!;

  @override
  bool shouldReclip(_SetupReveal oldClipper) =>
      centerY != oldClipper.centerY || progress != oldClipper.progress;
}
