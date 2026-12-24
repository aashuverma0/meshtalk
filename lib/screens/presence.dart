import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../theme.dart';

/// Who is actually within reach, along the top of every screen.
///
/// This replaces a line of text that read "1 person connected". The count was
/// the least interesting true thing the app knew: the whole point of chitchat
/// is that these are specific people standing near you right now, and that
/// changes as they move. So the state is shown as the people themselves —
/// arriving, holding a signal, and slipping away — rather than described.
///
/// It sits above both tabs on purpose. Proximity is not a feature of the
/// private side; it is the condition the entire app runs under.
class PresenceStrip extends StatelessWidget {
  const PresenceStrip({super.key});

  @override
  Widget build(BuildContext context) {
    // Listens for itself rather than trusting the parent to rebuild it. This
    // widget is placed as a const in the shell, and a const widget is reused
    // wholesale — so without its own subscription it painted the peers exactly
    // once, at startup, and then showed everyone as merely in range forever
    // however healthy their links were.
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) => _build(context),
    );
  }

  Widget _build(BuildContext context) {
    final direct = mesh.peers.values.map((p) => _FaceItem(
      deviceId: p.deviceId,
      name: p.name,
      live: p.connected,
      waiting: mesh.consentWith(p.deviceId) == 'incoming',
      hopCount: 0,
      isDirect: true,
    )).toList();

    final directIds = mesh.peers.keys.toSet();
    final meshParticipants = mesh.reachableParticipants
        .where((p) => !directIds.contains(p.deviceId))
        .map((p) => _FaceItem(
          deviceId: p.deviceId,
          name: p.displayName,
          live: true,
          waiting: mesh.consentWith(p.deviceId) == 'incoming',
          hopCount: p.hopCount,
          isDirect: false,
        ))
        .toList();

    final items = [...direct, ...meshParticipants]
      ..sort((a, b) {
        final liveScore = (b.live ? 1 : 0).compareTo(a.live ? 1 : 0);
        if (liveScore != 0) return liveScore;
        final directScore = (a.isDirect ? 0 : 1).compareTo(b.isDirect ? 0 : 1);
        if (directScore != 0) return directScore;
        return a.name.compareTo(b.name);
      });

    final stuck = mesh.peers.values.any((p) => !p.connected && !p.connecting);

    return SizedBox(
      height: 68,
      child: Row(
        children: [
          Expanded(
            child: items.isEmpty
                ? _Listening(running: mesh.running)
                : ListView.builder(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    itemCount: items.length,
                    itemBuilder: (_, i) => _Face(item: items[i]),
                  ),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 16, bottom: 12),
            child: ClayButton(
              icon: Icons.refresh_rounded,
              size: 40,
              tooltip: 'Refresh — restart the radios and try everyone again',
              iconColor: stuck ? tone.amber : tone.primary,
              onTap: () {
                Feel.tap();
                mesh.retryEverything();
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Nobody yet. A slow sweep, so the app looks like it is doing the one thing
/// it claims to be doing.
class _Listening extends StatefulWidget {
  final bool running;
  const _Listening({required this.running});

  @override
  State<_Listening> createState() => _ListeningState();
}

class _ListeningState extends State<_Listening> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 3),
  )..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.running) {
      final bluetoothOff = mesh.bluetoothEnabled == false;
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Row(
          children: [
            Icon(Icons.bluetooth_disabled_rounded, size: 15, color: tone.red),
            const SizedBox(width: 8),
            Text(
              bluetoothOff ? 'Bluetooth is off — turn it on to join' : 'Nearby chat is paused',
              style: T.body(13, c: tone.red),
            ),
          ],
        ),
      );
    }

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      child: Row(
        children: [
          RepaintBoundary(
            child: AnimatedBuilder(
              animation: _c,
              builder: (_, __) => CustomPaint(
                size: const Size(30, 30),
                painter: _SweepPainter(_c.value),
              ),
            ),
          ),
          const SizedBox(width: 11),
          Text(
            mesh.wifiEnabled == false
                ? 'Wi-Fi off · listening over Bluetooth'
                : 'Listening for people nearby',
            style: T.body(13, c: tone.dim),
          ),
        ],
      ),
    );
  }
}

class _SweepPainter extends CustomPainter {
  final double t;
  const _SweepPainter(this.t);

  @override
  void paint(Canvas canvas, Size size) {
    final centre = size.center(Offset.zero);
    final max = size.width / 2;

    // Three rings leaving at staggered intervals, fading as they widen.
    for (var i = 0; i < 3; i++) {
      final phase = (t + i / 3) % 1;
      final paint = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.6
        ..color = tone.primary.withValues(alpha: (1 - phase) * 0.5);
      canvas.drawCircle(centre, max * phase, paint);
    }

    canvas.drawCircle(centre, 3, Paint()..color = tone.primary);
  }

  @override
  bool shouldRepaint(_SweepPainter old) => old.t != t;
}

class _FaceItem {
  final String deviceId;
  final String name;
  final bool live;
  final bool waiting;
  final int hopCount;
  final bool isDirect;

  _FaceItem({
    required this.deviceId,
    required this.name,
    required this.live,
    this.waiting = false,
    this.hopCount = 0,
    this.isDirect = true,
  });
}

/// One person: their initial, a ring that reads as signal, and their name.
class _Face extends StatelessWidget {
  final _FaceItem item;
  const _Face({required this.item});

  @override
  Widget build(BuildContext context) {
    final live = item.live;
    final colour = !item.isDirect
        ? tone.cyan
        : (live ? tone.mint : tone.amber);
    final waiting = item.waiting;

    return Padding(
      padding: const EdgeInsets.only(right: 14),
      child: SizedBox(
        width: 52,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: Clay.sheen(
                        Color.alphaBlend(colour.withValues(alpha: 0.26), tone.surface)),
                    boxShadow: Clay.raised(depth: 0.55),
                    border: Border.all(color: colour.withValues(alpha: 0.55), width: 1.4),
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    item.name.isEmpty ? '?' : item.name.characters.first.toUpperCase(),
                    style: T.head(15, c: tone.text),
                  ),
                ),
                if (item.hopCount > 0)
                  Positioned(
                    left: -2,
                    bottom: -2,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 1),
                      decoration: BoxDecoration(
                        color: tone.bgBottom,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: tone.cyan.withValues(alpha: 0.6), width: 0.8),
                      ),
                      child: Text(
                        '${item.hopCount}h',
                        style: T.data(7.5, c: tone.cyan, w: FontWeight.w700),
                      ),
                    ),
                  ),
                if (waiting)
                  Positioned(
                    right: -1,
                    top: -1,
                    child: Container(
                      width: 13,
                      height: 13,
                      decoration: BoxDecoration(
                        color: tone.violet,
                        shape: BoxShape.circle,
                        border: Border.all(color: tone.surface, width: 2),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              item.name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: T.body(10.5, c: live ? tone.text : tone.faint).copyWith(height: 1.1),
            ),
          ],
        ),
      ),
    );
  }
}

/// A short label for how a message reached you.
///
/// Kept because it is genuinely load-bearing here and nowhere else: a relayed
/// message passed through somebody else's phone to get to you, which is worth
/// knowing in a room full of strangers.
class ViaMark extends StatelessWidget {
  final String via;
  final Color colour;
  const ViaMark({super.key, required this.via, required this.colour});

  @override
  Widget build(BuildContext context) {
    if (via != 'relay') {
      return Icon(Icons.near_me_rounded, size: 11, color: colour.withValues(alpha: 0.75));
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Transform.rotate(
          angle: math.pi / 2,
          child: Icon(Icons.multiple_stop_rounded, size: 12, color: colour),
        ),
        const SizedBox(width: 3),
        Text('relayed', style: T.data(9, c: colour)),
      ],
    );
  }
}
