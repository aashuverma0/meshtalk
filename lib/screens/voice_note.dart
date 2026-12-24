import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

import '../theme.dart';

/// Records a voice note to a file. Owned by the composer, one per screen.
class VoiceRecorder {
  final _recorder = AudioRecorder();
  DateTime? _startedAt;
  String? _path;

  bool get isRecording => _startedAt != null;

  Duration get elapsed =>
      _startedAt == null ? Duration.zero : DateTime.now().difference(_startedAt!);

  /// Returns false if the microphone was refused, so the caller can say so
  /// instead of silently recording nothing.
  Future<bool> start() async {
    if (!await _recorder.hasPermission()) return false;

    final dir = await getApplicationDocumentsDirectory();
    final folder = Directory('${dir.path}/voice');
    if (!await folder.exists()) await folder.create(recursive: true);

    _path = '${folder.path}/${DateTime.now().millisecondsSinceEpoch}.m4a';
    // AAC in an m4a container: small enough to cross a Bluetooth link quickly
    // and playable on any Android phone without shipping a codec.
    await _recorder.start(
      const RecordConfig(encoder: AudioEncoder.aacLc, bitRate: 64000, numChannels: 1),
      path: _path!,
    );
    _startedAt = DateTime.now();
    return true;
  }

  /// Stops and hands back the file, or null if it was too short to be a message.
  Future<({String path, int ms})?> stop() async {
    if (_startedAt == null) return null;
    final ms = elapsed.inMilliseconds;
    _startedAt = null;

    final path = await _recorder.stop();
    if (path == null) return null;

    if (ms < 500) {
      await File(path).delete().catchError((_) => File(path));
      return null;
    }
    return (path: path, ms: ms);
  }

  Future<void> cancel() async {
    if (_startedAt == null) return;
    _startedAt = null;
    final path = await _recorder.stop();
    if (path != null) await File(path).delete().catchError((_) => File(path));
  }

  void dispose() => _recorder.dispose();
}

/// Plays one voice note, with a bar scrubber that fills as it goes.
///
/// The bars are not a real waveform — decoding audio just to draw it would cost
/// more than the feature is worth on a phone that is also running a mesh. They
/// are a stable pattern derived from the file's own name, so a given note always
/// looks the same without pretending to be measured data.
class VoiceNoteBubble extends StatefulWidget {
  final String? path;
  final int? durationMs;
  final Color accent;

  const VoiceNoteBubble({
    super.key,
    required this.path,
    required this.durationMs,
    required this.accent,
  });

  @override
  State<VoiceNoteBubble> createState() => _VoiceNoteBubbleState();
}

class _VoiceNoteBubbleState extends State<VoiceNoteBubble> {
  final _player = AudioPlayer();
  StreamSubscription<Duration>? _positionSub;
  StreamSubscription<void>? _completeSub;

  bool _playing = false;
  Duration _position = Duration.zero;

  @override
  void initState() {
    super.initState();
    _positionSub = _player.onPositionChanged.listen((p) {
      if (mounted) setState(() => _position = p);
    });
    _completeSub = _player.onPlayerComplete.listen((_) {
      if (mounted) {
        setState(() {
          _playing = false;
          _position = Duration.zero;
        });
      }
    });
  }

  @override
  void dispose() {
    _positionSub?.cancel();
    _completeSub?.cancel();
    _player.dispose();
    super.dispose();
  }

  Future<void> _toggle() async {
    final path = widget.path;
    if (path == null || !File(path).existsSync()) return;

    Feel.tap();
    if (_playing) {
      await _player.pause();
      if (mounted) setState(() => _playing = false);
    } else {
      await _player.play(DeviceFileSource(path));
      if (mounted) setState(() => _playing = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = Duration(milliseconds: widget.durationMs ?? 0);
    final fraction = total.inMilliseconds == 0
        ? 0.0
        : (_position.inMilliseconds / total.inMilliseconds).clamp(0.0, 1.0);
    final missing = widget.path == null || !File(widget.path!).existsSync();

    return SizedBox(
      width: 196,
      child: Row(
        children: [
          GestureDetector(
            onTap: missing ? null : _toggle,
            child: Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: widget.accent.withValues(alpha: missing ? 0.16 : 0.30),
                shape: BoxShape.circle,
              ),
              child: Icon(
                missing
                    ? Icons.error_outline_rounded
                    : _playing
                        ? Icons.pause_rounded
                        : Icons.play_arrow_rounded,
                size: 19,
                color: missing ? tone.dim : tone.text,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                SizedBox(
                  height: 24,
                  child: CustomPaint(
                    size: const Size(double.infinity, 24),
                    painter: _WavePainter(
                      seed: (widget.path ?? 'x').hashCode,
                      progress: fraction,
                      accent: widget.accent,
                    ),
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  missing ? 'not saved' : _clock(_playing ? _position : total),
                  style: T.data(10),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  static String _clock(Duration d) {
    final m = d.inMinutes;
    final s = d.inSeconds % 60;
    return "$m:${s.toString().padLeft(2, '0')}";
  }
}

class _WavePainter extends CustomPainter {
  final int seed;
  final double progress;
  final Color accent;
  _WavePainter({required this.seed, required this.progress, required this.accent});

  @override
  void paint(Canvas canvas, Size size) {
    const count = 26;
    final random = math.Random(seed);
    final gap = size.width / count;
    final paint = Paint()
      ..strokeCap = StrokeCap.round
      ..strokeWidth = gap * 0.44;

    for (var i = 0; i < count; i++) {
      final h = size.height * (0.22 + random.nextDouble() * 0.78);
      final played = i / count <= progress;
      paint.color = played ? accent : accent.withValues(alpha: 0.26);
      final x = gap * (i + 0.5);
      canvas.drawLine(
        Offset(x, (size.height - h) / 2),
        Offset(x, (size.height + h) / 2),
        paint,
      );
    }
  }

  @override
  bool shouldRepaint(_WavePainter old) =>
      old.progress != progress || old.seed != seed || old.accent != accent;
}
