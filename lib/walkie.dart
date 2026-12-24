import 'dart:async';
import 'dart:typed_data';

import 'package:flutter_pcm_sound/flutter_pcm_sound.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:record/record.dart';

/// Live voice over the mesh, walkie-talkie style.
///
/// Not a phone call, on purpose. A full duplex call needs echo cancellation —
/// without it two phones in a room feed each other's speakers back and howl —
/// and it needs latency low enough that people do not talk over each other,
/// which a Bluetooth link cannot promise. Half duplex removes both problems at
/// once: only one side has its microphone open, so there is nothing to echo,
/// and a couple of hundred milliseconds of delay is unremarkable when you are
/// taking turns.
///
/// The audio itself is 16-bit PCM at 16 kHz mono — 32 KB a second. That is
/// comfortable over Wi-Fi and survives Bluetooth. Chunks go out as ordinary
/// mesh payloads, which are already encrypted.
class Walkie {
  static const sampleRate = 16000;

  /// About 40 ms of audio per chunk. Small enough to feel immediate, large
  /// enough that the per-payload overhead stays irrelevant.
  static const _chunkFrames = 640;

  final AudioRecorder _recorder = AudioRecorder();
  StreamSubscription<Uint8List>? _mic;
  bool _speaking = false;
  bool _playing = false;

  /// Fired for each chunk of captured audio, ready to be sent.
  void Function(Uint8List chunk)? onChunk;

  bool get speaking => _speaking;

  Future<bool> startTalking() async {
    if (_speaking) return true;
    final hasPerm = await _recorder.hasPermission();
    if (!hasPerm) {
      final status = await Permission.microphone.request();
      if (!status.isGranted) return false;
    }

    try {
      final stream = await _recorder.startStream(const RecordConfig(
        encoder: AudioEncoder.pcm16bits,
        sampleRate: sampleRate,
        numChannels: 1,
        androidConfig:
            AndroidRecordConfig(audioSource: AndroidAudioSource.mic),
      ));

      final buffer = BytesBuilder();
      _mic = stream.listen((data) {
        buffer.add(data);
        while (buffer.length >= _chunkFrames * 2) {
          final all = buffer.takeBytes();
          var offset = 0;
          while (all.length - offset >= _chunkFrames * 2) {
            onChunk?.call(
                Uint8List.fromList(all.sublist(offset, offset + _chunkFrames * 2)));
            offset += _chunkFrames * 2;
          }
          if (offset < all.length) {
            buffer.add(Uint8List.fromList(all.sublist(offset)));
          }
        }
      });

      _speaking = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> stopTalking() async {
    if (!_speaking) return;
    _speaking = false;
    await _mic?.cancel();
    _mic = null;
    try {
      await _recorder.stop();
    } catch (_) {}
  }

  /// Opens the speaker so incoming chunks can be played as they arrive.
  Future<void> startListening() async {
    if (_playing) return;
    try {
      await FlutterPcmSound.setLogLevel(LogLevel.none);
      await FlutterPcmSound.setup(sampleRate: sampleRate, channelCount: 1);
      _playing = true;
    } catch (_) {}
  }

  Future<void> play(Uint8List chunk) async {
    if (chunk.isEmpty) return;
    if (!_playing) await startListening();

    // Ensure the bytes are clean, independent, and 2-byte aligned for 16-bit PCM.
    final Uint8List aligned;
    if (chunk.offsetInBytes != 0 || chunk.lengthInBytes % 2 != 0) {
      final len = (chunk.lengthInBytes ~/ 2) * 2;
      aligned = Uint8List.fromList(chunk.sublist(0, len));
    } else {
      aligned = Uint8List.fromList(chunk);
    }

    if (aligned.isEmpty) return;
    try {
      await FlutterPcmSound.feed(
          PcmArrayInt16(bytes: aligned.buffer.asByteData(0, aligned.lengthInBytes)));
    } catch (_) {}
  }

  Future<void> stopListening() async {
    if (!_playing) return;
    _playing = false;
    try {
      await FlutterPcmSound.release();
    } catch (_) {}
  }

  Future<void> dispose() async {
    await stopTalking();
    await stopListening();
    try {
      await _recorder.dispose();
    } catch (_) {}
  }
}
