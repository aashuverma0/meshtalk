import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../services/startapp_service.dart';
import '../theme.dart';
import 'composer.dart';
import 'message_bubble.dart';
import 'transfer_bar.dart';

/// The public side: one room shared by everyone in range, and through them,
/// everyone in range of them.
class RoomView extends StatelessWidget {
  const RoomView({super.key});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) {
        final messages = mesh.roomMessages;
        final direct = mesh.connectedCount;
        final reachable = mesh.reachableParticipantCount;
        final transfers = mesh.transfers.values.toList();

        return Column(
          children: [
            if (mesh.statusLine != null) _banner(mesh.statusLine!),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: () => _showPasscodeDialog(context),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: mesh.roomPasscode != null
                            ? tone.mint.withValues(alpha: 0.15)
                            : tone.surface.withValues(alpha: 0.6),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: mesh.roomPasscode != null
                              ? tone.mint.withValues(alpha: 0.5)
                              : tone.line.withValues(alpha: 0.3),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            mesh.roomPasscode != null
                                ? Icons.lock_rounded
                                : Icons.lock_open_rounded,
                            size: 13,
                            color: mesh.roomPasscode != null ? tone.mint : tone.dim,
                          ),
                          const SizedBox(width: 6),
                          Text(
                            mesh.roomPasscode != null
                                ? 'AES-256 Encrypted'
                                : 'Public Mesh',
                            style: T.body(11.5,
                                c: mesh.roomPasscode != null ? tone.mint : tone.dim),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  GestureDetector(
                    onTap: () => _showGeohashDialog(context),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
                      decoration: BoxDecoration(
                        color: mesh.geohashChannel != null
                            ? tone.primary.withValues(alpha: 0.15)
                            : tone.surface.withValues(alpha: 0.6),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: mesh.geohashChannel != null
                              ? tone.primary.withValues(alpha: 0.5)
                              : tone.line.withValues(alpha: 0.3),
                          width: 1,
                        ),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            Icons.location_on_rounded,
                            size: 13,
                            color: mesh.geohashChannel != null ? tone.primary : tone.dim,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            mesh.geohashChannel != null
                                ? '#${mesh.geohashChannel}'
                                : 'Geohash',
                            style: T.body(11.5,
                                c: mesh.geohashChannel != null ? tone.primary : tone.dim),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const Spacer(),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(
                      color: tone.surface.withValues(alpha: 0.4),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.hub_outlined, size: 12, color: tone.primary),
                        const SizedBox(width: 4),
                        Text('TTL 7 Hops',
                            style: T.body(11, c: tone.dim)),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            AnimatedSize(
              duration: const Duration(milliseconds: 300),
              curve: Curves.easeOutCubic,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final t in transfers)
                    TransferBar(key: ValueKey(t.payloadId), progress: t),
                ],
              ),
            ),
            Expanded(
              child: messages.isEmpty
                  ? _empty(reachable, direct)
                  : ListView.builder(
                      reverse: true,
                      padding: const EdgeInsets.only(top: 12, bottom: 6),
                      itemCount: messages.length,
                      itemBuilder: (_, i) => ArriveIn(
                        // Reversed list: index 0 is the newest.
                        enabled: i < 3,
                        fromRight: messages[i].isMine,
                        child: MessageBubble(
                            message: messages[i], showSender: true),
                      ),
                    ),
            ),
            MeshComposer(
              hint: 'Message everyone nearby',
              onText: (text) {
                mesh.sendToRoom(text);
                StartAppService.instance.onMessageSent();
              },
              onEmoji: (emoji) {
                mesh.sendEmoji(emoji);
                StartAppService.instance.onMessageSent();
              },
              onMedia: (path, name, kind) => mesh.sendFile(path, name, kind: kind),
              onVoice: (path, ms) => mesh.sendFile(
                path,
                'voice-note.m4a',
                kind: 'voice',
                durationMs: ms,
              ),
            ),
          ],
        );
      },
    );
  }

  Widget _banner(String text) => Padding(
        padding: const EdgeInsets.fromLTRB(14, 0, 14, 8),
        child: ClayCard(
          radius: 16,
          tint: tone.amber,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(
            children: [
              Expanded(child: Text(text, style: T.body(12.5))),
              GestureDetector(
                onTap: mesh.clearStatus,
                child: Icon(Icons.close_rounded, size: 16, color: tone.dim),
              ),
            ],
          ),
        ),
      );

  /// An empty screen is a place to say what happens next, not to apologise for
  /// having nothing on it. Both states end on something the person can do.
  Widget _empty(int reachable, int direct) => Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 34),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                  reachable > 0
                      ? '$reachable ${reachable == 1 ? 'participant' : 'participants'} in the room'
                      : (direct > 0
                          ? '$direct direct peer${direct == 1 ? '' : 's'} in range'
                          : 'The room is open'),
                  style: T.head(24)),
              const SizedBox(height: 10),
              Text(
                (reachable > 0 || direct > 0)
                    ? 'Everyone in range reads this one. For a message meant '
                        'for one person, use Private.'
                    : 'Anyone who opens chitchat within about 30 metres joins '
                        'on their own — nothing to pair, no code to type.',
                style: T.body(14, c: tone.dim),
              ),
              const SizedBox(height: 22),
              _hint(Icons.wifi_off_rounded, 'Works with no internet at all'),
              _hint(Icons.hub_rounded, 'Out of range? A nearer phone passes it on'),
              _hint(Icons.edit_rounded,
                  (reachable > 0 || direct > 0) ? 'Type below' : 'Type now — it goes out when someone arrives'),
            ],
          ),
        ),
      );

  Widget _hint(IconData icon, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 11),
        child: Row(
          children: [
            Icon(icon, size: 15, color: tone.primary),
            const SizedBox(width: 11),
            Expanded(child: Text(text, style: T.body(12.5, c: tone.dim))),
          ],
        ),
      );

  void _showPasscodeDialog(BuildContext context) {
    final ctrl = TextEditingController(text: mesh.roomPasscode ?? '');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(Icons.lock_outline_rounded, color: tone.mint, size: 22),
            const SizedBox(width: 8),
            Text('Room Encryption', style: T.head(18)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Set a shared password for this room. Outgoing messages are encrypted with AES-256 before hitting the mesh radio. Only people with the password can read them.',
              style: T.body(13, c: tone.dim),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: ctrl,
              autofocus: true,
              style: T.body(14),
              textInputAction: TextInputAction.done,
              onSubmitted: (val) {
                mesh.setRoomPasscode(val);
                Navigator.of(ctx).pop();
              },
              decoration: InputDecoration(
                hintText: 'Enter secret passphrase...',
                hintStyle: T.body(14, c: tone.faint),
                filled: true,
                fillColor: tone.surface,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
          ],
        ),
        actions: [
          if (mesh.roomPasscode != null)
            TextButton(
              onPressed: () {
                mesh.setRoomPasscode(null);
                Navigator.of(ctx).pop();
              },
              child: Text('Clear', style: T.body(14, c: tone.red)),
            ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('Cancel', style: T.body(14, c: tone.dim)),
          ),
          TextButton(
            onPressed: () {
              mesh.setRoomPasscode(ctrl.text);
              Navigator.of(ctx).pop();
            },
            child: Text('Save', style: T.body(14, c: tone.mint)),
          ),
        ],
      ),
    );
  }

  void _showGeohashDialog(BuildContext context) {
    final ctrl = TextEditingController(text: mesh.geohashChannel ?? '');
    final presets = [
      ('ttnf2', 'Delhi NCR'),
      ('te7u', 'Mumbai'),
      ('tdr5', 'Bangalore'),
      ('tf3w', 'Hyderabad'),
      ('tg9b', 'Chennai'),
      ('tupg', 'Kolkata'),
    ];

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(Icons.location_on_rounded, color: tone.primary, size: 22),
            const SizedBox(width: 8),
            Text('Geohash Channel', style: T.head(18)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Join a decentralized location channel based on GPS Geohash coordinates without revealing your actual location.',
              style: T.body(13, c: tone.dim),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: presets.map((p) {
                final selected = mesh.geohashChannel == p.$1;
                return ActionChip(
                  label: Text('#${p.$1} (${p.$2})'),
                  backgroundColor: selected
                      ? tone.primary.withValues(alpha: 0.2)
                      : tone.surface,
                  labelStyle: T.data(11,
                      c: selected ? tone.primary : tone.text,
                      w: selected ? FontWeight.w800 : FontWeight.normal),
                  onPressed: () {
                    mesh.setGeohashChannel(p.$1);
                    Navigator.of(ctx).pop();
                  },
                );
              }).toList(),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: ctrl,
              style: T.body(14),
              textInputAction: TextInputAction.done,
              onSubmitted: (val) {
                mesh.setGeohashChannel(val.replaceAll('#', ''));
                Navigator.of(ctx).pop();
              },
              decoration: InputDecoration(
                hintText: 'Custom geohash (e.g. ttnf2)...',
                hintStyle: T.body(14, c: tone.faint),
                filled: true,
                fillColor: tone.surface,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide.none,
                ),
              ),
            ),
          ],
        ),
        actions: [
          if (mesh.geohashChannel != null)
            TextButton(
              onPressed: () {
                mesh.setGeohashChannel(null);
                Navigator.of(ctx).pop();
              },
              child: Text('Reset to All', style: T.body(14, c: tone.red)),
            ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('Cancel', style: T.body(14, c: tone.dim)),
          ),
          TextButton(
            onPressed: () {
              mesh.setGeohashChannel(ctrl.text.replaceAll('#', ''));
              Navigator.of(ctx).pop();
            },
            child: Text('Join', style: T.body(14, c: tone.primary)),
          ),
        ],
      ),
    );
  }
}
