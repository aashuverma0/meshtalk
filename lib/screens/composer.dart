import 'dart:async';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../cashu.dart';
import '../clay.dart';
import '../emoji.dart';
import '../geohash.dart';
import '../main.dart';
import '../subscription_service.dart';
import '../theme.dart';
import 'pro_paywall.dart';
import 'voice_note.dart';

/// The bar along the bottom of every conversation.
///
/// Four ways to say something, and the same code path behind the room and a
/// private thread — the only difference between them is which callback runs.
class MeshComposer extends StatefulWidget {
  final String hint;
  final void Function(String text) onText;
  final void Function(String emoji) onEmoji;
  final void Function(String path, String name, String kind) onMedia;
  final void Function(String path, int ms) onVoice;

  const MeshComposer({
    super.key,
    required this.hint,
    required this.onText,
    required this.onEmoji,
    required this.onMedia,
    required this.onVoice,
  });

  @override
  State<MeshComposer> createState() => _MeshComposerState();
}

class _MeshComposerState extends State<MeshComposer> {
  final _input = TextEditingController();
  final _recorder = VoiceRecorder();

  bool _recording = false;
  Duration _elapsed = Duration.zero;
  Timer? _tick;
  bool _hasText = false;

  /// Guards against a second tap landing while the microphone is still opening.
  bool _starting = false;

  /// A voice note stops itself eventually. If the release is ever lost — the
  /// app is backgrounded mid-press, a system dialog steals the pointer — the
  /// microphone would otherwise stay open and quietly fill the phone.
  static const _maxRecording = Duration(minutes: 2);

  @override
  void initState() {
    super.initState();
    _input.addListener(() {
      final has = _input.text.trim().isNotEmpty;
      if (has != _hasText) setState(() => _hasText = has);
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _input.dispose();
    _recorder.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final text = _input.text;
    final trimmed = text.trim();
    if (trimmed.isEmpty) return;

    // IRC-Style Mesh Slash Commands
    if (trimmed.startsWith('/')) {
      final parts = trimmed.split(' ');
      final cmd = parts[0].toLowerCase();
      final arg = parts.length > 1 ? parts.sublist(1).join(' ') : '';

      _input.clear();
      Feel.tap();

      if (cmd == '/shred' || cmd == '/panic') {
        await mesh.panicWipe();
        return;
      } else if (cmd == '/lock') {
        mesh.setRoomPasscode(arg.isEmpty ? 'secret123' : arg);
        mesh.statusLine = '🔒 Room locked with AES-256 encryption';
        return;
      } else if (cmd == '/unlock') {
        mesh.setRoomPasscode(null);
        mesh.statusLine = '🔓 Room unlocked (Public mesh mode)';
        return;
      } else if (cmd == '/who') {
        final peers = mesh.connectedPeers;
        mesh.statusLine = peers.isEmpty
            ? 'Nobody in range right now'
            : '${peers.length} peers: ${peers.map((p) => p.name).join(", ")}';
        return;
      } else if (cmd == '/cashu' ||
          cmd == '/tip' ||
          (cmd == '/pay' &&
              arg.isNotEmpty &&
              int.tryParse(arg.split(' ')[0]) != null)) {
        final amount = int.tryParse(arg.split(' ')[0]) ?? 21;
        final memo = arg.contains(' ')
            ? arg.substring(arg.indexOf(' ') + 1)
            : 'P2P Mesh Tip';
        final token = CashuToken.generateToken(amount: amount, memo: memo);
        Feel.heavy();
        widget.onText(token);
        return;
      } else if (cmd == '/geohash' || cmd == '/join') {
        final hash = arg.replaceAll('#', '').trim();
        if (hash.isNotEmpty) {
          mesh.setGeohashChannel(hash);
          mesh.statusLine = '📍 Joined #$hash (${Geohash.regionName(hash)})';
        } else {
          mesh.setGeohashChannel(null);
          mesh.statusLine = '📍 Reset to global mesh channel';
        }
        return;
      } else if (cmd == '/pay') {
        ProPaywallSheet.show(context);
        return;
      } else if (cmd == '/help') {
        mesh.statusLine =
            'Commands: /cashu <sats>, /join <geohash>, /lock <key>, /unlock, /who, /pay, /panic';
        return;
      }
    }

    if (!subscriptions.canSendMessage) {
      ProPaywallSheet.show(context, feature: ProFeature.unlimitedMessaging);
      return;
    }

    _input.clear();
    Feel.tap();
    await subscriptions.recordMessageSent();
    widget.onText(text);
  }

  // ── voice ───────────────────────────────────────────────────────────────

  /// Recording is a toggle, not a hold.
  ///
  /// Holding a button means the recording ends on an event that can simply not
  /// arrive — the app is backgrounded, a dialog steals the pointer, the gesture
  /// is cancelled — and then the microphone stays open with nothing on screen
  /// able to close it. A tap to start and a tap to stop cannot get stuck.
  Future<void> _startRecording() async {
    if (_recording || _starting) return;
    _starting = true;

    final ok = await _recorder.start();
    _starting = false;

    if (!ok) {
      if (mounted) _toast('Microphone permission is off for this app');
      return;
    }

    Feel.heavy();
    if (mounted) setState(() => _recording = true);
    _tick = Timer.periodic(const Duration(milliseconds: 100), (_) {
      if (!mounted) return;
      setState(() => _elapsed = _recorder.elapsed);
      if (_elapsed >= _maxRecording) _finishRecording();
    });
  }

  Future<void> _finishRecording() async {
    _tick?.cancel();

    if (!_recorder.isRecording) {
      if (mounted) setState(() => _recording = false);
      return;
    }

    final note = await _recorder.stop();
    if (mounted) {
      setState(() {
        _recording = false;
        _elapsed = Duration.zero;
      });
    }
    if (note == null) {
      if (mounted) _toast('That was too short to send');
      return;
    }
    Feel.ok();
    await subscriptions.recordMessageSent();
    widget.onVoice(note.path, note.ms);
  }

  Future<void> _cancelRecording() async {
    _tick?.cancel();
    await _recorder.cancel();
    if (mounted) {
      setState(() {
        _recording = false;
        _elapsed = Duration.zero;
      });
    }
  }

  // ── attachments ─────────────────────────────────────────────────────────

  Future<void> _takePhoto() async {
    try {
      final photo = await ImagePicker().pickImage(
        source: ImageSource.camera,
        imageQuality: 88,
      );
      if (photo == null) return;
      Feel.ok();
      widget.onMedia(photo.path, photo.name, 'photo');
    } catch (e) {
      debugPrint('[COMPOSER] Take photo error: $e');
    }
  }

  Future<void> _pickPhotos() async {
    try {
      final photos = await ImagePicker().pickMultiImage(imageQuality: 88);
      for (final photo in photos) {
        Feel.ok();
        widget.onMedia(photo.path, photo.name, 'photo');
      }
    } catch (e) {
      debugPrint('[COMPOSER] Pick photos error: $e');
    }
  }

  Future<void> _pickVideo(ImageSource source) async {
    try {
      final video = await ImagePicker().pickVideo(
        source: source,
        maxDuration: const Duration(minutes: 5),
      );
      if (video == null) return;
      Feel.ok();
      widget.onMedia(video.path, video.name, 'video');
    } catch (e) {
      debugPrint('[COMPOSER] Pick video error: $e');
    }
  }

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.platform.pickFiles(withReadStream: false);
      final file = result?.files.single;
      if (file?.path == null) return;
      Feel.ok();
      widget.onMedia(file!.path!, file.name, 'file');
    } catch (e) {
      debugPrint('[COMPOSER] Pick file error: $e');
    }
  }

  Future<void> _attachSheet() async {
    Feel.tap();
    await showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      barrierColor: Colors.black.withValues(alpha: 0.4),
      builder: (sheetContext) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
        child: ClayCard(
          radius: 30,
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 26),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 38,
                height: 4,
                decoration: BoxDecoration(
                  color: tone.faint,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 20),
              Row(
                children: [
                  _attachOption(sheetContext, Icons.photo_camera_rounded, 'Camera',
                      tone.pink, _takePhoto),
                  _attachOption(sheetContext, Icons.photo_library_rounded, 'Photos',
                      tone.violet, _pickPhotos),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  _attachOption(sheetContext, Icons.videocam_rounded, 'Video',
                      tone.mint, () => _pickVideo(ImageSource.gallery)),
                  _attachOption(sheetContext, Icons.folder_rounded, 'File',
                      tone.cyan, _pickFile),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  _attachOption(
                      sheetContext,
                      Icons.bolt_rounded,
                      'eCash (Cashu)',
                      const Color(0xFFF7931A),
                      () => _showCashuSendSheet(context)),
                  _attachOption(
                      sheetContext,
                      Icons.location_on_rounded,
                      'Geohash',
                      tone.primary,
                      () => _showGeohashPicker(context)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _attachOption(
      BuildContext sheetContext, IconData icon, String label, Color tint, VoidCallback go) {
    return Expanded(
      child: GestureDetector(
        onTap: () {
          Feel.tap();
          Navigator.pop(sheetContext);
          go();
        },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 5),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 18),
            decoration: BoxDecoration(
              color: tone.surface,
              borderRadius: BorderRadius.circular(22),
              border: Border.all(
                color: tint.withValues(alpha: tone.isDark ? 0.35 : 0.5),
                width: 0.9,
              ),
              boxShadow: Clay.raised(depth: 0.6),
            ),
            child: Column(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        tint.withValues(alpha: 0.25),
                        tint.withValues(alpha: 0.10),
                      ],
                    ),
                    border: Border.all(
                      color: tint.withValues(alpha: 0.4),
                      width: 0.8,
                    ),
                  ),
                  alignment: Alignment.center,
                  child: Icon(icon, color: tint, size: 22),
                ),
                const SizedBox(height: 10),
                Text(label, style: T.head(13, c: tone.text, w: FontWeight.w700)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showCashuSendSheet(BuildContext context) {
    int amount = 21;
    final memoCtrl = TextEditingController(text: 'P2P Mesh Tip');

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.only(
            bottom: MediaQuery.of(ctx).viewInsets.bottom + 16,
            left: 12,
            right: 12,
            top: 12,
          ),
          child: ClayCard(
            radius: 28,
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 36,
                      height: 36,
                      decoration: const BoxDecoration(
                        shape: BoxShape.circle,
                        color: Color(0xFFF7931A),
                      ),
                      alignment: Alignment.center,
                      child: const Text('⚡', style: TextStyle(fontSize: 20)),
                    ),
                    const SizedBox(width: 10),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Send Cashu eCash', style: T.head(17)),
                        Text('Offline P2P Bearer Token',
                            style: T.data(11, c: tone.dim)),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                Text('Select Amount (Satoshis):',
                    style: T.data(12, c: tone.dim, w: FontWeight.w700)),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  children: [10, 21, 50, 100, 500, 1000].map((sats) {
                    final selected = amount == sats;
                    return ChoiceChip(
                      label: Text('$sats SATS'),
                      selected: selected,
                      selectedColor:
                          const Color(0xFFF7931A).withValues(alpha: 0.3),
                      labelStyle: T.data(12,
                          c: selected ? const Color(0xFFF7931A) : tone.text,
                          w: selected ? FontWeight.w900 : FontWeight.normal),
                      onSelected: (_) {
                        Feel.tap();
                        setSheetState(() => amount = sats);
                      },
                    );
                  }).toList(),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: memoCtrl,
                  style: T.body(14),
                  decoration: InputDecoration(
                    labelText: 'Memo / Note',
                    labelStyle: T.body(13, c: tone.dim),
                    filled: true,
                    fillColor: tone.surface,
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12),
                      borderSide: BorderSide.none,
                    ),
                  ),
                ),
                const SizedBox(height: 18),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed: () async {
                      if (!subscriptions.canSendMessage) {
                        Navigator.pop(ctx);
                        ProPaywallSheet.show(context,
                            feature: ProFeature.unlimitedMessaging);
                        return;
                      }
                      Navigator.pop(ctx);
                      final token = CashuToken.generateToken(
                        amount: amount,
                        memo: memoCtrl.text.trim().isEmpty
                            ? 'P2P Mesh Tip'
                            : memoCtrl.text.trim(),
                      );
                      Feel.heavy();
                      await subscriptions.recordMessageSent();
                      widget.onText(token);
                    },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: const Color(0xFFF7931A),
                      foregroundColor: Colors.black,
                      padding: const EdgeInsets.symmetric(vertical: 13),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14),
                      ),
                    ),
                    child: Text('⚡ GENERATE & SEND $amount SATS',
                        style:
                            T.data(13, c: Colors.black, w: FontWeight.w900)),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _showGeohashPicker(BuildContext context) {
    final presets = [
      ('ttnf2', 'Delhi NCR'),
      ('te7u', 'Mumbai'),
      ('tdr5', 'Bangalore'),
      ('tf3w', 'Hyderabad'),
      ('tg9b', 'Chennai'),
      ('tupg', 'Kolkata'),
    ];

    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(16),
        child: ClayCard(
          radius: 28,
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('📍 Geohash Regional Channels', style: T.head(17)),
              const SizedBox(height: 6),
              Text(
                'Scope mesh messages to regional location grids without revealing GPS coordinates.',
                style: T.body(12, c: tone.dim),
              ),
              const SizedBox(height: 14),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: presets.map((p) {
                  final sel = mesh.geohashChannel == p.$1;
                  return ActionChip(
                    label: Text('#${p.$1} (${p.$2})'),
                    backgroundColor:
                        sel ? tone.primary.withValues(alpha: 0.25) : tone.surface,
                    labelStyle: T.data(12,
                        c: sel ? tone.primary : tone.text,
                        w: sel ? FontWeight.w800 : FontWeight.normal),
                    onPressed: () {
                      Feel.tap();
                      mesh.setGeohashChannel(p.$1);
                      mesh.statusLine = '📍 Joined #${p.$1} (${p.$2})';
                      Navigator.pop(ctx);
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 12),
              if (mesh.geohashChannel != null)
                TextButton(
                  onPressed: () {
                    mesh.setGeohashChannel(null);
                    mesh.statusLine = '📍 Reset to global mesh channel';
                    Navigator.pop(ctx);
                  },
                  child: Text('Reset to All Channels',
                      style: T.body(13, c: tone.red)),
                ),
            ],
          ),
        ),
      ),
    );
  }

  void _toast(String message) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(message, style: T.body(13)),
      backgroundColor: tone.surface,
      behavior: SnackBarBehavior.floating,
    ));
  }

  // ── build ───────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
        child: Container(
          decoration: BoxDecoration(
            color: tone.surface,
            borderRadius: BorderRadius.circular(30),
            border: Border.all(
              color: tone.line.withValues(alpha: tone.isDark ? 0.35 : 0.7),
              width: 0.9,
            ),
            boxShadow: Clay.raised(depth: 0.7),
          ),
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
          child: _recording ? _recordingRow() : _normalRow(),
        ),
      ),
    );
  }

  Widget _normalRow() => Row(
        children: [
          _attachButton(),
          _iconButton(
            Icons.auto_awesome_rounded,
            () {
              if (!subscriptions.canSendMessage) {
                ProPaywallSheet.show(context, feature: ProFeature.unlimitedMessaging);
                return;
              }
              EmojiSheet.show(context, (emoji) async {
                if (!subscriptions.canSendMessage) {
                  ProPaywallSheet.show(context, feature: ProFeature.unlimitedMessaging);
                  return;
                }
                await subscriptions.recordMessageSent();
                widget.onEmoji(emoji);
              });
            },
            'Motion emoji',
          ),
          Expanded(
            child: TextField(
              controller: _input,
              minLines: 1,
              maxLines: 5,
              style: T.body(15),
              cursorColor: tone.primary,
              decoration: InputDecoration(
                border: InputBorder.none,
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
                hintText: widget.hint,
                hintStyle: T.body(14.5, c: tone.faint),
              ),
              onSubmitted: (_) => _send(),
            ),
          ),
          const SizedBox(width: 4),
          _hasText
              ? _primaryButton(Icons.arrow_upward_rounded, _send)
              : _primaryButton(Icons.mic_rounded, _startRecording),
        ],
      );

  Widget _recordingRow() => Row(
        children: [
          const SizedBox(width: 10),
          PulseDot(color: tone.red, size: 9),
          const SizedBox(width: 6),
          Text(_stopwatch(_elapsed), style: T.data(13, c: tone.text)),
          const SizedBox(width: 14),
          Expanded(
            child: Text('Recording · tap ■ to send',
                maxLines: 1, overflow: TextOverflow.ellipsis, style: T.body(12.5, c: tone.dim)),
          ),
          GestureDetector(
            onTap: () {
              Feel.tap();
              _cancelRecording();
            },
            behavior: HitTestBehavior.opaque,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Icon(Icons.delete_outline_rounded, color: tone.red, size: 22),
            ),
          ),
          _primaryButton(Icons.stop_rounded, _finishRecording, tint: tone.red),
        ],
      );

  Widget _attachButton() => Tooltip(
        message: 'Send a photo, video or file — turbo',
        child: GestureDetector(
          onTap: _attachSheet,
          behavior: HitTestBehavior.opaque,
          child: SizedBox(
            width: 40,
            height: 44,
            child: Stack(
              alignment: Alignment.center,
              clipBehavior: Clip.none,
              children: [
                Icon(Icons.add_rounded, color: tone.dim, size: 22),
                Positioned(
                  right: 3,
                  top: 8,
                  child: Container(
                    width: 13,
                    height: 13,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [tone.mint, tone.cyan],
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: tone.mint.withValues(alpha: 0.5),
                          blurRadius: 6,
                        ),
                      ],
                    ),
                    child: const Icon(Icons.bolt_rounded, size: 9, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
        ),
      );

  Widget _iconButton(IconData icon, VoidCallback onTap, String tooltip) => Tooltip(
        message: tooltip,
        child: GestureDetector(
          onTap: onTap,
          behavior: HitTestBehavior.opaque,
          child: SizedBox(
            width: 40,
            height: 44,
            child: Icon(icon, color: tone.dim, size: 22),
          ),
        ),
      );

  Widget _primaryButton(IconData icon, VoidCallback? onTap, {Color? tint}) {
    final fill = tint ?? tone.primary;
    return GestureDetector(
      onTap: onTap,
      child: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [fill, tone.primaryDeep],
          ),
          boxShadow: [
            BoxShadow(
              color: fill.withValues(alpha: 0.35),
              blurRadius: 10,
              offset: const Offset(0, 3),
            ),
          ],
        ),
        child: Icon(icon, color: Colors.white, size: 20),
      ),
    );
  }

  static String _stopwatch(Duration d) {
    final m = d.inMinutes;
    final s = d.inSeconds % 60;
    return "$m:${s.toString().padLeft(2, '0')}";
  }
}
