import 'dart:io';

import 'package:flutter/material.dart';

import '../db.dart';
import '../clay.dart';
import '../emoji.dart';
import '../media_store.dart';
import '../theme.dart';
import 'presence.dart';
import 'video_view.dart';
import 'voice_note.dart';
import '../cashu.dart';

/// One message, in the room or in a private thread.
///
/// Everything is the same slab of glass, stained amber when it is yours and
/// left clear when it is somebody else's — so who said what is readable at a
/// glance without two different bubble designs fighting each other.
class MessageBubble extends StatelessWidget {
  final ChatMessage message;

  /// In the room several people are talking, so names go on the messages. In a
  /// private thread the name is already in the title bar.
  final bool showSender;

  const MessageBubble({super.key, required this.message, this.showSender = false});

  @override
  Widget build(BuildContext context) {
    final mine = message.isMine;
    final accent = mine ? Colors.white70 : tone.mint;

    // A bare emoji is not a bubble. Putting an 8-bit sprite inside a glass
    // panel shrinks it into a sticker; on its own it reads as a reaction.
    if (message.kind == 'emoji') {
      return _emojiOnly(context, mine, accent);
    }

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: MediaQuery.of(context).size.width * 0.78),
        child: Container(
          margin: const EdgeInsets.symmetric(vertical: 3.0, horizontal: 12),
          decoration: BoxDecoration(
            gradient: mine
                ? LinearGradient(
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                    colors: [tone.primary, tone.primaryDeep],
                  )
                : null,
            color: mine ? null : tone.surface,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(18),
              topRight: const Radius.circular(18),
              bottomLeft: Radius.circular(mine ? 18 : 4),
              bottomRight: Radius.circular(mine ? 4 : 18),
            ),
            border: mine
                ? null
                : Border.all(
                    color: tone.line.withValues(alpha: tone.isDark ? 0.4 : 0.6),
                    width: 0.8,
                  ),
            boxShadow: mine
                ? [
                    BoxShadow(
                      color: tone.primary.withValues(alpha: 0.2),
                      blurRadius: 6,
                      offset: const Offset(0, 2),
                    ),
                  ]
                : Clay.raised(depth: 0.35),
          ),
          padding: EdgeInsets.fromLTRB(
            message.kind == 'photo' ? 4 : 13,
            message.kind == 'photo' ? 4 : 9,
            message.kind == 'photo' ? 4 : 13,
            message.kind == 'photo' ? 4 : 7,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (showSender && !mine) ...[
                Padding(
                  padding: EdgeInsets.only(left: message.kind == 'photo' ? 6 : 0, bottom: 3),
                  child: Text(message.peerName, style: T.head(12, c: tone.primary, w: FontWeight.w700)),
                ),
              ],
              _body(context, accent, mine),
              Padding(
                padding: EdgeInsets.only(left: message.kind == 'photo' ? 6 : 0, top: 3),
                child: _footline(accent, mine),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _body(BuildContext context, Color accent, bool mine) {
    if (message.kind == 'cashu' ||
        (message.text?.startsWith('cashuA') == true) ||
        (message.text?.startsWith('cashuB') == true)) {
      final token = CashuToken.parse(message.text ?? '');
      if (token != null) {
        return CashuVoucherCard(token: token, isMine: mine);
      }
    }

    return switch (message.kind) {
      'photo' => _photo(context),
      'video' => VideoCard(
          path: message.filePath,
          name: message.fileName ?? 'Video',
          accent: accent,
        ),
      'voice' => VoiceNoteBubble(
          path: message.filePath,
          durationMs: message.durationMs,
          accent: accent,
        ),
      'file' => _file(context, mine),
      _ => Text(
          message.text ?? '',
          style: T.body(15, c: mine ? Colors.white : tone.text),
        ),
    };
  }

  Widget _emojiOnly(BuildContext context, bool mine, Color accent) {
    final emoji = Emoji.resolve(message.text ?? '');

    return Align(
      alignment: mine ? Alignment.centerRight : Alignment.centerLeft,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 6, 20, 6),
        child: Column(
          crossAxisAlignment: mine ? CrossAxisAlignment.end : CrossAxisAlignment.start,
          children: [
            if (showSender && !mine)
              Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(message.peerName, style: T.head(12.5, c: tone.mint)),
              ),
            // Whatever the character is, the phone's own emoji font draws it —
            // there is no such thing as one this build does not know.
            EmojiBurst(emoji: emoji, size: 68),
            const SizedBox(height: 4),
            _footline(accent, mine),
          ],
        ),
      ),
    );
  }

  Widget _photo(BuildContext context) {
    final path = message.filePath;
    if (path == null || !File(path).existsSync()) return _file(context);

    return GestureDetector(
      onTap: () {
        Feel.tap();
        Navigator.of(context).push(PageRouteBuilder(
          opaque: false,
          barrierColor: Colors.black.withValues(alpha: 0.86),
          pageBuilder: (_, __, ___) =>
              _PhotoViewer(path: path, name: message.fileName),
        ));
      },
      child: Hero(
        tag: path,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(17),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 320, minWidth: 160),
            child: Image.file(File(path), fit: BoxFit.cover),
          ),
        ),
      ),
    );
  }

  Widget _file(BuildContext context, [bool mine = false]) {
    final path = message.filePath;
    final downloaded = path != null && File(path).existsSync();

    return GestureDetector(
      onTap: () {
        Feel.tap();
        if (!downloaded) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text('File is waiting for download...',
                style: T.body(13.5, c: tone.onPrimary)),
            backgroundColor: tone.primaryDeep,
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 2),
          ));
          return;
        }

        final name = message.fileName ?? 'file_${DateTime.now().millisecondsSinceEpoch}';
        _showFileBottomSheet(context, path, name);
      },
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: (mine ? Colors.white : tone.surfaceAlt).withValues(alpha: mine ? 0.15 : 0.6),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: (mine ? Colors.white : tone.line).withValues(alpha: mine ? 0.25 : 0.6),
            width: 0.8,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: mine ? Colors.white.withValues(alpha: 0.2) : tone.surface,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(
                downloaded ? Icons.insert_drive_file_rounded : Icons.downloading_rounded,
                size: 20,
                color: mine ? Colors.white : (downloaded ? tone.amber : tone.dim),
              ),
            ),
            const SizedBox(width: 10),
            Flexible(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    message.fileName ?? 'File',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: T.body(14, c: mine ? Colors.white : tone.text, w: FontWeight.w600),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    downloaded ? 'Tap to open or save' : 'Downloading…',
                    style: T.data(10, c: mine ? Colors.white70 : (downloaded ? tone.mint : tone.dim)),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _showFileBottomSheet(BuildContext context, String path, String name) {
    showModalBottomSheet(
      context: context,
      backgroundColor: tone.bgTop,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: tone.line,
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(
                      color: tone.surface,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Icon(Icons.insert_drive_file_rounded, color: tone.amber, size: 24),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.head(15)),
                        const SizedBox(height: 2),
                        Text(
                          File(path).existsSync()
                              ? '${(File(path).lengthSync() / 1024).toStringAsFixed(1)} KB'
                              : 'File ready',
                          style: T.data(11, c: tone.dim),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              ListTile(
                leading: Icon(Icons.open_in_new_rounded, color: tone.mint),
                title: Text('Open file', style: T.head(14)),
                subtitle: Text('Open with default viewer / app', style: T.data(11, c: tone.dim)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                tileColor: tone.surface,
                onTap: () async {
                  Navigator.pop(ctx);
                  final ok = await MediaStore.open(path: path);
                  if (!ok && context.mounted) {
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                      content: Text('Could not open file with external app', style: T.body(13.5, c: tone.onPrimary)),
                      backgroundColor: tone.primaryDeep,
                      behavior: SnackBarBehavior.floating,
                    ));
                  }
                },
              ),
              const SizedBox(height: 10),
              ListTile(
                leading: Icon(Icons.download_rounded, color: tone.amber),
                title: Text('Save to Downloads folder', style: T.head(14)),
                subtitle: Text('Export to /Downloads/chitchat', style: T.data(11, c: tone.dim)),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                tileColor: tone.surface,
                onTap: () async {
                  Navigator.pop(ctx);
                  final saved = await MediaStore.export(path: path, name: name, kind: 'file');
                  if (context.mounted) {
                    Feel.ok();
                    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                      content: Text(
                        saved != null ? 'Saved to Downloads/chitchat' : 'Could not export file',
                        style: T.body(13.5, c: tone.onPrimary),
                      ),
                      backgroundColor: tone.primaryDeep,
                      behavior: SnackBarBehavior.floating,
                    ));
                  }
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _footline(Color accent, bool mine) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(_clock(message.createdAt), style: T.data(10)),
          const SizedBox(width: 8),
          // Two indicators for one fact was one too many. How it arrived is
          // either unremarkable (straight from them) or worth a word (it came
          // through a stranger's phone), so only the second gets one.
          ViaMark(
            via: message.via,
            colour: message.via == 'relay' ? tone.violet : accent,
          ),
          if (mine) ...[
            const SizedBox(width: 8),
            Icon(_statusIcon(message.status), size: 13, color: _statusColor(message.status)),
          ],
        ],
      );

  static IconData _statusIcon(String s) => switch (s) {
        'sending' => Icons.schedule_rounded,
        'sent' => Icons.check_rounded,
        'delivered' => Icons.done_all_rounded,
        'failed' => Icons.error_outline_rounded,
        _ => Icons.check_rounded,
      };

  static Color _statusColor(String s) => switch (s) {
        'failed' => tone.red,
        'sending' => tone.faint,
        _ => tone.dim,
      };

  static String _clock(DateTime t) =>
      '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
}

class _PhotoViewer extends StatefulWidget {
  final String path;
  final String? name;
  const _PhotoViewer({required this.path, this.name});

  @override
  State<_PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<_PhotoViewer> {
  bool _saved = false;

  Future<void> _savePhoto() async {
    final fileName = widget.name ?? 'photo_${DateTime.now().millisecondsSinceEpoch}.jpg';
    final savedPath = await MediaStore.export(
      path: widget.path,
      name: fileName,
      kind: 'photo',
    );
    if (!mounted) return;
    setState(() => _saved = true);
    Feel.ok();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(
        savedPath != null
            ? 'Saved to Pictures/chitchat'
            : 'Could not export photo to gallery',
        style: T.body(13.5, c: tone.onPrimary),
      ),
      backgroundColor: tone.primaryDeep,
      behavior: SnackBarBehavior.floating,
      duration: const Duration(seconds: 2),
    ));
  }

  Future<void> _openExternal() async {
    final ok = await MediaStore.open(path: widget.path);
    if (!ok && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('No external gallery app found', style: T.body(13.5, c: tone.onPrimary)),
        backgroundColor: tone.primaryDeep,
        behavior: SnackBarBehavior.floating,
      ));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.transparent,
        body: Stack(
          children: [
            GestureDetector(
              onTap: () => Navigator.pop(context),
              child: Center(
                child: Hero(
                  tag: widget.path,
                  child: InteractiveViewer(
                    maxScale: 5,
                    child: Image.file(File(widget.path), fit: BoxFit.contain),
                  ),
                ),
              ),
            ),
            SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    ClayButton(
                      icon: Icons.close_rounded,
                      size: 40,
                      onTap: () => Navigator.pop(context),
                    ),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ClayButton(
                          icon: Icons.open_in_new_rounded,
                          size: 40,
                          tooltip: 'Open with App',
                          onTap: _openExternal,
                        ),
                        const SizedBox(width: 8),
                        ClayButton(
                          icon: _saved ? Icons.check_circle_rounded : Icons.download_rounded,
                          size: 40,
                          tooltip: 'Save photo to gallery',
                          onTap: _savePhoto,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
}
