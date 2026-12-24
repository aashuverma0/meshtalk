import 'dart:io';

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';

import '../clay.dart';
import '../media_store.dart';
import '../theme.dart';

/// The card a video shows as inside a conversation.
class VideoCard extends StatelessWidget {
  final String? path;
  final String name;
  final Color accent;

  const VideoCard({super.key, required this.path, required this.name, required this.accent});

  @override
  Widget build(BuildContext context) {
    final downloaded = path != null && File(path!).existsSync();

    return GestureDetector(
      onTap: !downloaded
          ? () {
              ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                content: Text('Video is downloading or waiting for transfer...',
                    style: T.body(13.5, c: tone.onPrimary)),
                backgroundColor: tone.primaryDeep,
                behavior: SnackBarBehavior.floating,
                duration: const Duration(seconds: 2),
              ));
            }
          : () {
              Feel.tap();
              Navigator.of(context).push(PageRouteBuilder(
                opaque: false,
                barrierColor: Colors.black.withValues(alpha: 0.9),
                pageBuilder: (_, __, ___) => VideoViewer(path: path!, name: name),
              ));
            },
      child: SizedBox(
        width: 220,
        child: Row(
          children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(
                color: accent.withValues(alpha: downloaded ? 0.30 : 0.16),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Icon(
                downloaded ? Icons.play_arrow_rounded : Icons.downloading_rounded,
                color: downloaded ? tone.text : tone.dim,
                size: 26,
              ),
            ),
            const SizedBox(width: 11),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.body(13.5, w: FontWeight.w600)),
                  const SizedBox(height: 3),
                  Text(downloaded ? 'Ready · Tap to play' : 'Downloading video…',
                      style: T.data(10, c: downloaded ? tone.mint : tone.dim)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Fullscreen playback.
class VideoViewer extends StatefulWidget {
  final String path;
  final String? name;
  const VideoViewer({super.key, required this.path, this.name});

  @override
  State<VideoViewer> createState() => _VideoViewerState();
}

class _VideoViewerState extends State<VideoViewer> {
  late final VideoPlayerController _controller =
      VideoPlayerController.file(File(widget.path));
  bool _ready = false;
  String? _error;
  bool _saved = false;

  @override
  void initState() {
    super.initState();
    _controller.initialize().then((_) {
      if (!mounted) return;
      setState(() => _ready = true);
      _controller.play();
      _controller.setLooping(true);
    }).catchError((Object e) {
      if (mounted) setState(() => _error = 'This video could not be played');
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _saveVideo() async {
    final fileName = widget.name ?? 'video_${DateTime.now().millisecondsSinceEpoch}.mp4';
    final savedPath = await MediaStore.export(
      path: widget.path,
      name: fileName,
      kind: 'video',
    );
    if (!mounted) return;
    setState(() => _saved = true);
    Feel.ok();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(
        savedPath != null
            ? 'Saved to Movies/chitchat'
            : 'Could not export video to storage',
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
        content: Text('No external video player found', style: T.body(13.5, c: tone.onPrimary)),
        backgroundColor: tone.primaryDeep,
        behavior: SnackBarBehavior.floating,
      ));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Stack(
        children: [
          Center(
            child: _error != null
                ? Text(_error!, style: T.body(14, c: tone.dim))
                : !_ready
                    ? CircularProgressIndicator(color: tone.amber)
                    : GestureDetector(
                        onTap: () => setState(() {
                          _controller.value.isPlaying
                              ? _controller.pause()
                              : _controller.play();
                        }),
                        child: AspectRatio(
                          aspectRatio: _controller.value.aspectRatio,
                          child: VideoPlayer(_controller),
                        ),
                      ),
          ),
          if (_ready)
            Positioned(
              left: 20,
              right: 20,
              bottom: 40,
              child: VideoProgressIndicator(
                _controller,
                allowScrubbing: true,
                colors: VideoProgressColors(
                  playedColor: tone.amber,
                  bufferedColor: tone.faint,
                  backgroundColor: tone.line,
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
                        tooltip: 'Open in external player',
                        onTap: _openExternal,
                      ),
                      const SizedBox(width: 8),
                      ClayButton(
                        icon: _saved ? Icons.check_circle_rounded : Icons.download_rounded,
                        size: 40,
                        tooltip: 'Save video to gallery',
                        onTap: _saveVideo,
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
}
