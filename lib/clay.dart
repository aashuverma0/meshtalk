import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'theme.dart';

/// The clay look, in one place.
///
/// Every raised thing in the app is the same recipe: a soft fill, a shadow the
/// light casts down to the right, and a paler one bouncing back from the upper
/// left. That second shadow is what makes a shape look moulded rather than
/// pasted on, and leaving it out is the usual reason "soft UI" looks flat.
///
/// Deliberately no blur anywhere. The previous look leaned on BackdropFilter,
/// which forces the whole stack underneath to be re-rendered into a texture on
/// every frame — it is the single most expensive thing a phone can be asked to
/// do while scrolling, and on a mid-range device it is the difference between
/// smooth and not. Solid fills and shadows cost almost nothing.
class Clay {
  static List<BoxShadow> raised({double depth = 1, bool pressed = false}) {
    if (pressed) {
      return [
        BoxShadow(
          color: tone.shadowDark.withValues(alpha: tone.shadowDark.a * 0.5),
          offset: const Offset(2, 2),
          blurRadius: 5,
        ),
      ];
    }
    return [
      BoxShadow(
        color: tone.shadowDark,
        offset: Offset(5 * depth, 6 * depth),
        blurRadius: 16 * depth,
      ),
      BoxShadow(
        color: tone.shadowLight,
        offset: Offset(-4 * depth, -4 * depth),
        blurRadius: 12 * depth,
      ),
    ];
  }

  /// A barely-there vertical sheen so a flat fill still reads as rounded.
  static LinearGradient sheen(Color base) => LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [
          Color.alphaBlend(Colors.white.withValues(alpha: tone.isDark ? 0.05 : 0.7), base),
          base,
        ],
      );
}

/// A raised panel — the workhorse of every screen.
class ClayCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final double radius;
  final Color? color;
  final double depth;
  final VoidCallback? onTap;

  /// A wash of colour over the surface, for cards that carry a meaning.
  final Color? tint;
  final double tintStrength;

  const ClayCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.margin,
    this.radius = 24,
    this.color,
    this.depth = 1,
    this.onTap,
    this.tint,
    this.tintStrength = 0.14,
  });

  @override
  Widget build(BuildContext context) {
    var base = color ?? tone.surface;
    if (tint != null) base = Color.alphaBlend(tint!.withValues(alpha: tintStrength), base);

    final body = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: Clay.sheen(base),
        border: Border.all(
          color: (tint ?? tone.line).withValues(alpha: tone.isDark ? 0.30 : 0.65),
          width: 0.8,
        ),
        boxShadow: Clay.raised(depth: depth),
      ),
      child: Padding(padding: padding, child: child),
    );

    final spaced =
        margin == null ? body : Padding(padding: margin!, child: body);

    if (onTap == null) return spaced;
    return _Pressable(radius: radius, onTap: onTap!, child: spaced);
  }
}

/// A well pressed into the surface: search fields, message inputs, tracks.
class ClayWell extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final Color? color;

  const ClayWell({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
    this.radius = 20,
    this.color,
  });

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          color: color ?? tone.sunken,
          borderRadius: BorderRadius.circular(radius),
          border: Border.all(
            color: tone.line.withValues(alpha: tone.isDark ? 0.4 : 0.8),
            width: 0.8,
          ),
        ),
        child: Padding(padding: padding, child: child),
      );
}

/// The round buttons: the big blue one, and the quieter surface-coloured ones.
class ClayButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;
  final double size;
  final Color? color;
  final Color? iconColor;
  final String? tooltip;

  const ClayButton({
    super.key,
    required this.icon,
    this.onTap,
    this.size = 46,
    this.color,
    this.iconColor,
    this.tooltip,
  });

  @override
  Widget build(BuildContext context) {
    final fill = color ?? tone.surface;
    final button = _Pressable(
      radius: size,
      onTap: onTap,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: Clay.sheen(fill),
          border: Border.all(
            color: (color ?? tone.line).withValues(alpha: tone.isDark ? 0.35 : 0.7),
            width: 0.8,
          ),
          boxShadow: Clay.raised(depth: 0.85),
        ),
        alignment: Alignment.center,
        child: Icon(icon, size: size * 0.44, color: iconColor ?? tone.dim),
      ),
    );

    return tooltip == null ? button : Tooltip(message: tooltip!, child: button);
  }
}

/// A small rounded label.
class ClayPill extends StatelessWidget {
  final Widget child;
  final Color? tint;
  final EdgeInsetsGeometry padding;

  const ClayPill({
    super.key,
    required this.child,
    this.tint,
    this.padding = const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
  });

  @override
  Widget build(BuildContext context) {
    final base = tint ?? tone.primary;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: base.withValues(alpha: tone.isDark ? 0.22 : 0.16),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Padding(padding: padding, child: child),
    );
  }
}

/// Slides and fades a message in as it arrives.
///
/// Only the newest few animate. A list where every row replays its entrance on
/// each scroll feels broken, and on a long history it also costs a controller
/// per row for no benefit.
class ArriveIn extends StatefulWidget {
  final Widget child;
  final bool fromRight;
  final bool enabled;

  const ArriveIn({
    super.key,
    required this.child,
    this.fromRight = false,
    this.enabled = true,
  });

  @override
  State<ArriveIn> createState() => _ArriveInState();
}

class _ArriveInState extends State<ArriveIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 340),
    value: widget.enabled ? 0 : 1,
  );

  @override
  void initState() {
    super.initState();
    if (widget.enabled) _c.forward();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.enabled) return widget.child;

    final curve = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);
    return FadeTransition(
      opacity: curve,
      child: SlideTransition(
        position: Tween(
          begin: Offset(widget.fromRight ? 0.14 : -0.14, 0.10),
          end: Offset.zero,
        ).animate(curve),
        child: widget.child,
      ),
    );
  }
}

/// Pushes a screen with a soft slide-and-fade rather than the platform default.
Route<R> clayRoute<R>(Widget page) => PageRouteBuilder<R>(
      transitionDuration: const Duration(milliseconds: 320),
      reverseTransitionDuration: const Duration(milliseconds: 240),
      pageBuilder: (_, __, ___) => page,
      transitionsBuilder: (_, animation, __, child) {
        final curve = CurvedAnimation(
          parent: animation,
          curve: Curves.easeOutCubic,
          reverseCurve: Curves.easeInCubic,
        );
        return FadeTransition(
          opacity: curve,
          child: SlideTransition(
            position: Tween(begin: const Offset(0.06, 0), end: Offset.zero)
                .animate(curve),
            child: child,
          ),
        );
      },
    );

/// A quietly breathing dot, for "still listening".
class PulseDot extends StatefulWidget {
  final Color color;
  final double size;
  const PulseDot({super.key, required this.color, this.size = 9});

  @override
  State<PulseDot> createState() => _PulseDotState();
}

class _PulseDotState extends State<PulseDot> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  )..repeat(reverse: true);

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
        child: AnimatedBuilder(
          animation: _c,
          builder: (_, __) => Container(
            width: widget.size,
            height: widget.size,
            decoration: BoxDecoration(
              color: widget.color,
              shape: BoxShape.circle,
              boxShadow: [
                BoxShadow(
                  color: widget.color.withValues(alpha: 0.28 + _c.value * 0.42),
                  blurRadius: 5 + _c.value * 7,
                  spreadRadius: _c.value * 2,
                ),
              ],
            ),
          ),
        ),
      );
}

/// How a message reached us: two bars for a direct link, one for a relayed hop.
class SignalBars extends StatelessWidget {
  final int bars;
  final Color color;
  final double size;

  const SignalBars({super.key, required this.bars, required this.color, this.size = 8});

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < 3; i++)
            Padding(
              padding: const EdgeInsets.only(right: 1.5),
              child: Container(
                width: size * 0.26,
                height: size * (0.45 + i * 0.28),
                decoration: BoxDecoration(
                  color: i < bars ? color : color.withValues(alpha: 0.22),
                  borderRadius: BorderRadius.circular(1),
                ),
              ),
            ),
        ],
      );
}

/// Squashes very slightly on touch. Clay should feel like it gives.
class _Pressable extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double radius;

  const _Pressable({required this.child, required this.onTap, required this.radius});

  @override
  State<_Pressable> createState() => _PressableState();
}

class _PressableState extends State<_Pressable> {
  bool _down = false;

  @override
  Widget build(BuildContext context) => GestureDetector(
        onTap: widget.onTap,
        onTapDown: widget.onTap == null ? null : (_) => setState(() => _down = true),
        onTapUp: widget.onTap == null ? null : (_) => setState(() => _down = false),
        onTapCancel: widget.onTap == null ? null : () => setState(() => _down = false),
        behavior: HitTestBehavior.opaque,
        child: AnimatedScale(
          scale: _down ? 0.97 : 1,
          duration: const Duration(milliseconds: 110),
          curve: Curves.easeOut,
          child: widget.child,
        ),
      );
}

/// The background: a soft blue wash with a few drifting blooms of colour.
///
/// The blooms are painted once into a layer and only moved, never re-blurred,
/// so the whole thing costs a handful of transforms per frame instead of a
/// full-screen filter.
class ClaySky extends StatefulWidget {
  final Widget child;

  /// 0 when nobody is around, up to 1 when the room is busy.
  final double energy;

  const ClaySky({super.key, required this.child, this.energy = 0});

  @override
  State<ClaySky> createState() => _ClaySkyState();
}

class _ClaySkyState extends State<ClaySky> with SingleTickerProviderStateMixin {
  late final AnimationController _drift =
      AnimationController(vsync: this, duration: const Duration(seconds: 40))..repeat();

  @override
  void dispose() {
    _drift.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [tone.bgTop, tone.bgBottom],
        ),
      ),
      child: Stack(
        children: [
          Positioned.fill(
            child: RepaintBoundary(
              child: AnimatedBuilder(
                animation: _drift,
                builder: (_, __) => CustomPaint(
                  painter: _BloomPainter(_drift.value, widget.energy),
                ),
              ),
            ),
          ),
          widget.child,
        ],
      ),
    );
  }
}

class _BloomPainter extends CustomPainter {
  final double t;
  final double energy;
  const _BloomPainter(this.t, this.energy);

  @override
  void paint(Canvas canvas, Size size) {
    final blooms = [
      (tone.primary, 0.18, 0.12, 0.46),
      (tone.violet, 0.84, 0.30, 0.38),
      (tone.cyan, 0.30, 0.86, 0.42),
    ];

    for (var i = 0; i < blooms.length; i++) {
      final (colour, cx, cy, scale) = blooms[i];
      final phase = t * 2 * math.pi + i * 2.1;
      final centre = Offset(
        size.width * cx + math.cos(phase) * size.width * 0.07,
        size.height * cy + math.sin(phase * 0.8) * size.height * 0.05,
      );

      final paint = Paint()
        ..shader = RadialGradient(
          colors: [
            colour.withValues(alpha: (tone.isDark ? 0.16 : 0.34) * (0.55 + energy * 0.45)),
            colour.withValues(alpha: 0),
          ],
        ).createShader(Rect.fromCircle(center: centre, radius: size.width * scale));

      canvas.drawCircle(centre, size.width * scale, paint);
    }
  }

  @override
  bool shouldRepaint(_BloomPainter old) => old.t != t || old.energy != energy;
}
