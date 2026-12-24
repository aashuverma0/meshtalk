import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Every colour in the app, in one of two moods.
///
/// Held as an instance rather than a pile of constants so light and dark are
/// the same object with different values — a screen never asks which mode it is
/// in, it just paints with [tone].
class Palette {
  final Brightness brightness;

  /// The two ends of the background wash.
  final Color bgTop;
  final Color bgBottom;

  /// Raised surfaces. [surface] is the card, [sunken] is a well pressed into it.
  final Color surface;
  final Color surfaceAlt;
  final Color sunken;

  /// The clay effect is two shadows: one the light casts down, one bouncing
  /// back up. Without both, a shape looks stuck on rather than moulded.
  final Color shadowDark;
  final Color shadowLight;

  final Color primary;
  final Color primaryDeep;
  final Color onPrimary;

  final Color text;
  final Color dim;
  final Color faint;
  final Color line;

  final Color violet;
  final Color mint;
  final Color pink;
  final Color amber;
  final Color red;
  final Color cyan;

  const Palette({
    required this.brightness,
    required this.bgTop,
    required this.bgBottom,
    required this.surface,
    required this.surfaceAlt,
    required this.sunken,
    required this.shadowDark,
    required this.shadowLight,
    required this.primary,
    required this.primaryDeep,
    required this.onPrimary,
    required this.text,
    required this.dim,
    required this.faint,
    required this.line,
    required this.violet,
    required this.mint,
    required this.pink,
    required this.amber,
    required this.red,
    required this.cyan,
  });

  static const light = Palette(
    brightness: Brightness.light,
    bgTop: Color(0xFFFAFAFA),
    bgBottom: Color(0xFFF4F4F5),
    surface: Color(0xFFFFFFFF),
    surfaceAlt: Color(0xFFF4F4F5),
    sunken: Color(0xFFE4E4E7),
    shadowDark: Color(0x1A09090B),
    shadowLight: Color(0xE6FFFFFF),
    primary: Color(0xFF7C3AED),
    primaryDeep: Color(0xFF6D28D9),
    onPrimary: Color(0xFFFFFFFF),
    text: Color(0xFF09090B),
    dim: Color(0xFF52525B),
    faint: Color(0xFF71717A),
    line: Color(0xFFE4E4E7),
    violet: Color(0xFF7C3AED),
    mint: Color(0xFF059669),
    pink: Color(0xFFE11D48),
    amber: Color(0xFFD97706),
    red: Color(0xFFDC2626),
    cyan: Color(0xFF0891B2),
  );

  static const dark = Palette(
    brightness: Brightness.dark,
    bgTop: Color(0xFF09090B),
    bgBottom: Color(0xFF000000),
    surface: Color(0xFF121215),
    surfaceAlt: Color(0xFF18181B),
    sunken: Color(0xFF09090C),
    shadowDark: Color(0x99000000),
    shadowLight: Color(0x14FFFFFF),
    primary: Color(0xFF8B5CF6),
    primaryDeep: Color(0xFF7C3AED),
    onPrimary: Color(0xFFFFFFFF),
    text: Color(0xFFFAFAFA),
    dim: Color(0xFFA1A1AA),
    faint: Color(0xFF71717A),
    line: Color(0xFF27272A),
    violet: Color(0xFF8B5CF6),
    mint: Color(0xFF10B981),
    pink: Color(0xFFF43F5E),
    amber: Color(0xFFF59E0B),
    red: Color(0xFFEF4444),
    cyan: Color(0xFF06B6D4),
  );

  bool get isDark => brightness == Brightness.dark;
}

/// The palette in force. Swapped by [ThemeController] and read everywhere.
Palette tone = Palette.light;

/// Remembers which mode the person chose and rebuilds the app when it changes.
class ThemeController extends ChangeNotifier {
  ThemeMode _mode = ThemeMode.system;
  ThemeMode get mode => _mode;

  /// Injected so this file does not have to know about storage.
  Future<void> Function(String)? save;

  void load(String? saved) {
    _mode = switch (saved) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
  }

  void set(ThemeMode mode) {
    if (_mode == mode) return;
    _mode = mode;
    save?.call(mode.name);
    notifyListeners();
  }

  /// Called on every build so [tone] matches what is actually on screen,
  /// including when the choice is left to the system.
  void sync(Brightness platform) {
    final wantDark = switch (_mode) {
      ThemeMode.dark => true,
      ThemeMode.light => false,
      ThemeMode.system => platform == Brightness.dark,
    };
    tone = wantDark ? Palette.dark : Palette.light;
  }
}

final themes = ThemeController();

/// Apple-inspired Typography System.
/// Plus Jakarta Sans for reading and UI, Outfit for bold headings, JetBrains Mono for data.
class T {
  static TextStyle head(double size, {Color? c, FontWeight w = FontWeight.w700}) =>
      TextStyle(
        fontFamily: 'Outfit',
        fontSize: size,
        fontWeight: w,
        color: c ?? tone.text,
        height: 1.16,
        letterSpacing: -0.35,
      );

  static TextStyle body(double size, {Color? c, FontWeight w = FontWeight.w500}) =>
      TextStyle(
        fontFamily: 'Jakarta',
        fontSize: size,
        fontWeight: w,
        color: c ?? tone.text,
        height: 1.34,
        letterSpacing: -0.15,
      );

  static TextStyle sub(double size, {Color? c, FontWeight w = FontWeight.w400}) =>
      TextStyle(
        fontFamily: 'Jakarta',
        fontSize: size,
        fontWeight: w,
        color: c ?? tone.dim,
        height: 1.28,
        letterSpacing: -0.1,
      );

  static TextStyle data(double size, {Color? c, FontWeight w = FontWeight.w500}) =>
      TextStyle(
        fontFamily: 'JetBrainsMono',
        fontSize: size,
        fontWeight: w,
        color: c ?? tone.dim,
        letterSpacing: -0.25,
      );
}

ThemeData chitchatTheme(Palette p) => ThemeData(
      useMaterial3: true,
      brightness: p.brightness,
      scaffoldBackgroundColor: p.bgBottom,
      colorScheme: ColorScheme.fromSeed(
        seedColor: p.primary,
        brightness: p.brightness,
        surface: p.surface,
      ),
      splashFactory: InkSparkle.splashFactory,
      fontFamily: 'Jakarta',
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CupertinoPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.macOS: CupertinoPageTransitionsBuilder(),
        },
      ),
    );

/// Small haptics. Every tap that changes something gets one; nothing else does.
class Feel {
  static void tap() => HapticFeedback.selectionClick();
  static void ok() => HapticFeedback.lightImpact();
  static void heavy() => HapticFeedback.mediumImpact();
}

/// 21st.dev Motion & spring curve tokens
class Motion {
  static const spring = Cubic(0.16, 1.0, 0.3, 1.0);
  static const smooth = Curves.easeOutCubic;
  static const bounce = Cubic(0.34, 1.56, 0.64, 1.0);

  static const durationFast = Duration(milliseconds: 180);
  static const durationNormal = Duration(milliseconds: 320);
  static const durationSlow = Duration(milliseconds: 500);
}

