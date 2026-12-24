import 'package:flutter/material.dart';

import '../clay.dart';
import '../db.dart';
import '../main.dart';
import '../services/startapp_service.dart';
import '../theme.dart';
import 'composer.dart';
import 'message_bubble.dart';
import 'transfer_bar.dart';
import 'pick_people.dart';

/// A private thread shared by several named people.
///
/// Unlike the room, membership is a list rather than whoever is in range, and
/// unlike a one-to-one thread these messages are relayed — but only ever by
/// other members, so nobody outside the group carries a copy.
class GroupScreen extends StatelessWidget {
  final String groupId;
  const GroupScreen({super.key, required this.groupId});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) {
        final group = mesh.groupById(groupId);
        if (group == null) return const SizedBox.shrink();

        final messages = mesh.openChatMessages;
        final here = group.members
            .where((m) => m.deviceId != mesh.deviceId)
            .where((m) => mesh.peers[m.deviceId]?.connected ?? false)
            .length;

        return ClaySky(
          energy: here > 0 ? 0.7 : 0,
          child: Scaffold(
            backgroundColor: Colors.transparent,
            body: SafeArea(
              child: Column(
                children: [
                  _header(context, group, here),
                  AnimatedSize(
                    duration: const Duration(milliseconds: 300),
                    curve: Curves.easeOutCubic,
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (final t in mesh.transfers.values)
                          TransferBar(key: ValueKey(t.payloadId), progress: t),
                      ],
                    ),
                  ),
                  Expanded(
                    child: messages.isEmpty
                        ? _empty(group)
                        : ListView.builder(
                            reverse: true,
                            padding: const EdgeInsets.only(top: 12, bottom: 6),
                            itemCount: messages.length,
                            itemBuilder: (_, i) => ArriveIn(
                              enabled: i < 3,
                              fromRight: messages[i].isMine,
                              child: MessageBubble(
                                  message: messages[i], showSender: true),
                            ),
                          ),
                  ),
                  MeshComposer(
                    hint: group.joined
                        ? 'Message ${group.name}'
                        : 'You left this group',
                    onText: (text) {
                      mesh.sendToGroup(groupId, text);
                      StartAppService.instance.onMessageSent();
                    },
                    onEmoji: (emoji) {
                      mesh.sendToGroup(groupId, emoji, kind: 'emoji');
                      StartAppService.instance.onMessageSent();
                    },
                    onMedia: (path, name, kind) => mesh.sendFile(path, name,
                        groupId: groupId, kind: kind),
                    onVoice: (path, ms) => mesh.sendFile(
                      path,
                      'voice-note.m4a',
                      groupId: groupId,
                      kind: 'voice',
                      durationMs: ms,
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _header(BuildContext context, ChatGroup group, int here) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 14, 8),
        child: Row(
          children: [
            ClayButton(
              icon: Icons.arrow_back_rounded,
              size: 40,
              onTap: () => Navigator.pop(context),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(group.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.head(19)),
                  const SizedBox(height: 3),
                  Text(
                    '${group.members.length} people · '
                    '${here == 0 ? 'nobody in range' : '$here in range'}',
                    style: T.data(10.5, c: here > 0 ? tone.mint : tone.dim),
                  ),
                ],
              ),
            ),
            if (group.joined)
              ClayButton(
                icon: Icons.person_add_alt_rounded,
                size: 40,
                tooltip: 'Add people',
                onTap: () => _addPeople(context, group),
              ),
            const SizedBox(width: 8),
            ClayButton(
              icon: Icons.more_horiz_rounded,
              size: 40,
              tooltip: 'Group details',
              onTap: () => _details(context, group),
            ),
          ],
        ),
      );

  Future<void> _addPeople(BuildContext context, ChatGroup group) async {
    final picked = await PickPeople.show(
      context,
      title: 'Add to ${group.name}',
      // Only people who already agreed to talk to you, and are not in already.
      exclude: group.members.map((m) => m.deviceId).toSet(),
    );
    if (picked == null || picked.isEmpty) return;
    await mesh.addToGroup(group.id, picked);
  }

  Future<void> _details(BuildContext context, ChatGroup group) async {
    await showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      barrierColor: Colors.black.withValues(alpha: 0.4),
      builder: (sheet) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
        child: ClayCard(
          radius: 30,
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(group.name, style: T.head(19)),
              const SizedBox(height: 4),
              Text('Messages here go only to these people, and are passed on '
                  'only by them.', style: T.body(12.5, c: tone.dim)),
              const SizedBox(height: 16),
              for (final member in group.members)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Row(
                    children: [
                      Icon(
                        member.deviceId == mesh.deviceId
                            ? Icons.person_rounded
                            : (mesh.peers[member.deviceId]?.connected ?? false)
                                ? Icons.circle
                                : Icons.circle_outlined,
                        size: 11,
                        color: member.deviceId == mesh.deviceId
                            ? tone.dim
                            : (mesh.peers[member.deviceId]?.connected ?? false)
                                ? tone.mint
                                : tone.faint,
                      ),
                      const SizedBox(width: 10),
                      Text(
                        member.deviceId == mesh.deviceId
                            ? '${member.name} (you)'
                            : member.name,
                        style: T.body(14),
                      ),
                    ],
                  ),
                ),
              if (group.joined) ...[
                const SizedBox(height: 6),
                TextButton(
                  onPressed: () async {
                    Navigator.pop(sheet);
                    await mesh.leaveGroup(group.id);
                    if (context.mounted) Navigator.pop(context);
                  },
                  child: Text('Leave group', style: T.body(14, c: tone.red)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _empty(ChatGroup group) => Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 34),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(group.name, style: T.head(24)),
              const SizedBox(height: 10),
              Text(
                'Only the ${group.members.length} of you see this. Messages hop '
                'between members, so somebody at the far end of the room still '
                'gets them.',
                style: T.body(14, c: tone.dim),
              ),
            ],
          ),
        ),
      );
}
