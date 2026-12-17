// ignore_for_file: file_names

import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

class M3LoadingIndicator extends StatefulWidget {
  const M3LoadingIndicator({super.key, this.size = 36, this.color});

  final double size;
  final Color? color;

  @override
  State<M3LoadingIndicator> createState() => _M3LoadingIndicatorState();
}

class _M3LoadingIndicatorState extends State<M3LoadingIndicator>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 4800),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _controller.stop();
      _controller.value = 0;
    } else if (!_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final color = widget.color ?? Theme.of(context).colorScheme.primary;
    return RepaintBoundary(
      child: SizedBox.square(
        dimension: widget.size,
        child: CustomPaint(
          painter: _M3LoadingPolygonPainter(
            color: color,
            animation: _controller,
          ),
        ),
      ),
    );
  }
}

class _M3LoadingPolygonPainter extends CustomPainter {
  _M3LoadingPolygonPainter({required this.color, required this.animation})
    : super(repaint: animation);

  final Color color;
  final Animation<double> animation;

  static const List<int> _sides = <int>[5, 6, 8, 10];
  // All shapes use the same angular samples, including their exact vertices.
  static const int _samples = 120;
  static final List<List<Offset>> _shapes = <List<Offset>>[
    for (final sides in _sides)
      <Offset>[
        for (var i = 0; i < _samples; i++) _polygonPoint(sides, i),
      ],
  ];

  static Offset _polygonPoint(int sides, int sample) {
    final angle = math.pi * 2 * sample / _samples;
    final halfSector = math.pi / sides;
    final localAngle = (angle % (halfSector * 2)) - halfSector;
    final radius = math.cos(halfSector) / math.cos(localAngle);
    return Offset(math.cos(angle) * radius, math.sin(angle) * radius);
  }

  @override
  void paint(Canvas canvas, Size size) {
    final progress = animation.value;
    final phase = progress * _sides.length;
    final index = phase.floor() % _sides.length;
    final morph = Curves.easeInOutCubic.transform(phase - phase.floor());
    final from = _shapes[index];
    final to = _shapes[(index + 1) % _shapes.length];
    final radius = math.min(size.width, size.height) * 0.34;
    final path = Path();
    for (var i = 0; i < _samples; i++) {
      final point = Offset.lerp(from[i], to[i], morph)! * radius;
      if (i == 0) {
        path.moveTo(point.dx, point.dy);
      } else {
        path.lineTo(point.dx, point.dy);
      }
    }
    path.close();
    canvas.save();
    canvas.translate(size.width / 2, size.height / 2);
    canvas.rotate(progress * math.pi * 2 - math.pi / 2);
    // One opaque contour avoids the brightness pulse of overlapping fades.
    canvas.drawPath(path, Paint()..color = color);
    canvas.restore();
  }

  @override
  bool shouldRepaint(_M3LoadingPolygonPainter oldDelegate) {
    return oldDelegate.color != color || oldDelegate.animation != animation;
  }
}

class M3LoadingPane extends StatelessWidget {
  const M3LoadingPane({super.key, this.size = 38});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Center(child: M3LoadingIndicator(size: size));
  }
}

/// Avoids a spinner flash for switches that finish within a few frames.
class M3LoadingOverlay extends StatefulWidget {
  const M3LoadingOverlay({super.key});

  @override
  State<M3LoadingOverlay> createState() => _M3LoadingOverlayState();
}

class _M3LoadingOverlayState extends State<M3LoadingOverlay> {
  Timer? _delay;
  bool _visible = false;

  @override
  void initState() {
    super.initState();
    _delay = Timer(const Duration(milliseconds: 180), () {
      if (mounted) setState(() => _visible = true);
    });
  }

  @override
  void dispose() {
    _delay?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!_visible) return const SizedBox.expand();
    return ColoredBox(
      color: Theme.of(context).colorScheme.surface.withValues(alpha: 0.85),
      child: const M3LoadingPane(size: 42),
    );
  }
}

class M3LoadingFooter extends StatelessWidget {
  const M3LoadingFooter({super.key});

  @override
  Widget build(BuildContext context) {
    return const Center(child: M3LoadingIndicator(size: 24));
  }
}
