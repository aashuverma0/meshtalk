import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../services/startapp_service.dart';
import '../subscription_service.dart';
import '../theme.dart';
import 'composer.dart';
import 'group_screen.dart';
import 'message_bubble.dart';
import 'pick_people.dart';
import 'pro_paywall.dart';
import 'transfer_bar.dart';

/// A private thread with one person.
///
/// Unlike the room, nothing here is relayed. Messages go over the direct
/// encrypted link to that phone and no other, so no third phone ever holds a
/// copy it could read. The trade is range: if they are not directly reachable
/// the message waits rather than travelling through somebody else.
class ChatScreen extends StatelessWidget {
  final String peerDeviceId;
  const ChatScreen({super.key, required this.peerDeviceId});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) {
        final peer = mesh.peers[peerDeviceId];
        final messages = mesh.openChatMessages;
        final live = peer?.connected ?? false;

        return ClaySky(
          energy: live ? 0.7 : 0.2,
          child: Scaffold(
            backgroundColor: Colors.transparent,
            resizeToAvoidBottomInset: true,
            body: SafeArea(
              bottom: false,
              child: Column(
                children: [
                  _header(context, peer?.name ?? 'Private', live),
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
                        ? _empty(peer?.name)
                        : ListView.builder(
                            reverse: true,
                            padding: const EdgeInsets.only(top: 12, bottom: 6),
                            itemCount: messages.length,
                            itemBuilder: (_, i) => ArriveIn(
                              enabled: i < 3,
                              fromRight: messages[i].isMine,
                              child: MessageBubble(message: messages[i]),
                            ),
                          ),
                  ),
                  MeshComposer(
                    hint: live ? 'Private message' : 'Waiting for them to be in range',
                    onText: (text) {
                      mesh.sendText(peerDeviceId, text);
                      StartAppService.instance.onMessageSent();
                    },
                    onEmoji: (emoji) {
                      mesh.sendEmoji(emoji, peerDeviceId: peerDeviceId);
                      StartAppService.instance.onMessageSent();
                    },
                    onMedia: (path, name, kind) =>
                        mesh.sendFile(path, name, peerDeviceId: peerDeviceId, kind: kind),
                    onVoice: (path, ms) => mesh.sendFile(
                      path,
                      'voice-note.m4a',
                      peerDeviceId: peerDeviceId,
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

  /// Adding somebody to a one-to-one chat makes a group.
  ///
  /// The existing thread is left where it is rather than absorbed. Two people
  /// said things to each other in private; quietly widening the audience for
  /// those messages afterwards is not something an app should do.
  Future<void> _startGroup(BuildContext context) async {
    final peer = mesh.peers[peerDeviceId];
    if (peer == null) return;

    final picked = await PickPeople.show(
      context,
      title: 'New group',
      exclude: {mesh.deviceId, peerDeviceId},
    );
    if (picked == null || picked.isEmpty) return;

    var name = 'Group';
    final members = <String>[peerDeviceId];
    for (final entry in picked) {
      if (entry.startsWith('name:')) {
        name = entry.substring(5);
      } else {
        members.add(entry);
      }
    }

    final group = await mesh.createGroup(name, members);
    if (group == null || !context.mounted) return;

    await mesh.openChat(group.id);
    if (!context.mounted) return;
    await Navigator.of(context).push(clayRoute(GroupScreen(groupId: group.id)));
    mesh.closeChat();
    await mesh.openChat(peerDeviceId);
  }

  /// Permission given is permission that can be taken back.
  Future<void> _offerToStop(BuildContext context) async {
    final peer = mesh.peers[peerDeviceId];
    if (peer == null) return;

    final stop = await showDialog<bool>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.55),
      builder: (context) => AlertDialog(
        backgroundColor: tone.bgBottom,
        title: Text('Private with ${peer.name}', style: T.head(17)),
        content: Text(
          'These messages go straight to their phone and nowhere else. '
          'You can stop them messaging you privately at any time.',
          style: T.body(13.5, c: tone.dim),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text('Keep it open', style: T.body(14, c: tone.dim)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text('Stop private chat', style: T.body(14, c: tone.red)),
          ),
        ],
      ),
    );

    if (stop != true) return;
    await mesh.revokePrivateChat(peer.deviceId);
    if (context.mounted) Navigator.pop(context);
  }

  Widget _header(BuildContext context, String name, bool live) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 14, 8),
        child: Row(
          children: [
            ClayButton(
              icon: Icons.arrow_back_rounded,
              size: 40,
              onTap: () {
                StartAppService.instance.onNavigationTransition();
                Navigator.pop(context);
              },
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.head(19)),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      SignalBars(
                        bars: live ? 3 : 0,
                        color: live ? tone.mint : tone.red,
                        size: 9,
                      ),
                      const SizedBox(width: 6),
                      Text(live ? 'connected' : 'out of range',
                          style: T.data(10.5, c: live ? tone.mint : tone.red)),
                    ],
                  ),
                ],
              ),
            ),
            ClayButton(
              icon: Icons.person_add_alt_rounded,
              size: 40,
              tooltip: 'Add people to this chat',
              onTap: () => _startGroup(context),
            ),
            const SizedBox(width: 8),
            if (live) ...[
              _TalkButton(peerDeviceId: peerDeviceId),
              const SizedBox(width: 10),
            ],
            GestureDetector(
              onTap: () => _offerToStop(context),
              child: ClayPill(
                tint: tone.violet,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.lock_outline_rounded, size: 12, color: tone.text),
                    const SizedBox(width: 5),
                    Text('private', style: T.data(9.5, c: tone.text, w: FontWeight.w700)),
                  ],
                ),
              ),
            ),
          ],
        ),
      );

  Widget _empty(String? name) => Center(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 44),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.lock_outline_rounded, size: 40, color: tone.faint),
              const SizedBox(height: 16),
              Text('Just you and ${name ?? 'them'}',
                  textAlign: TextAlign.center, style: T.head(18)),
              const SizedBox(height: 9),
              Text(
                'Goes straight to their phone over the encrypted link — never '
                'through anyone else, and never into the room.',
                textAlign: TextAlign.center,
                style: T.body(13, c: tone.dim),
              ),
            ],
          ),
        ),
      );
}

/// Hold to talk, release to stop.
///
/// A hold is right here in a way it was wrong for voice notes: there is nothing
/// to lose if the release is missed, because the far side stops hearing you the
/// moment the audio stops arriving, and letting go of a live microphone is the
/// behaviour everyone already expects from a walkie-talkie.
class _TalkButton extends StatefulWidget {
  final String peerDeviceId;
  const _TalkButton({required this.peerDeviceId});

  @override
  State<_TalkButton> createState() => _TalkButtonState();
}

class _TalkButtonState extends State<_TalkButton> {
  @override
  Widget build(BuildContext context) {
    final talking = mesh.talkingTo == widget.peerDeviceId;
    final hearing = mesh.hearingFrom == widget.peerDeviceId;

    return GestureDetector(
      onTap: () {
        if (!subscriptions.isPro) {
          ProPaywallSheet.show(context, feature: ProFeature.pushToTalk);
          return;
        }
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text('Hold to talk', style: T.body(13.5, c: tone.onPrimary)),
          backgroundColor: tone.primaryDeep,
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 2),
        ));
      },
      onLongPressStart: (_) async {
        if (!subscriptions.isPro) {
          ProPaywallSheet.show(context, feature: ProFeature.pushToTalk);
          return;
        }
        Feel.heavy();
        await mesh.startTalking(widget.peerDeviceId);
        if (mounted) setState(() {});
      },
      onLongPressEnd: (_) async {
        if (!subscriptions.isPro) return;
        await mesh.stopTalking();
        if (mounted) setState(() {});
      },
      onLongPressCancel: () async {
        if (!subscriptions.isPro) return;
        await mesh.stopTalking();
        if (mounted) setState(() {});
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        width: 50,
        height: 50,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          gradient: talking
              ? LinearGradient(colors: [tone.red, const Color(0xFFB91C1C)])
              : (hearing
                  ? LinearGradient(colors: [tone.mint, const Color(0xFF047857)])
                  : Clay.sheen(tone.surface)),
          border: Border.all(
            color: (talking
                    ? tone.red
                    : (hearing ? tone.mint : tone.primary))
                .withValues(alpha: 0.45),
            width: 1.0,
          ),
          boxShadow: [
            BoxShadow(
              color: (talking
                      ? tone.red
                      : (hearing ? tone.mint : tone.primary))
                  .withValues(alpha: talking || hearing ? 0.45 : 0.15),
              blurRadius: talking || hearing ? 16 : 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        alignment: Alignment.center,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              hearing ? Icons.volume_up_rounded : Icons.mic_rounded,
              size: 18,
              color: talking || hearing ? Colors.white : tone.primary,
            ),
            const SizedBox(height: 1),
            Text(
              talking ? 'LIVE' : (hearing ? 'HEAR' : 'PUSH'),
              style: TextStyle(
                fontFamily: 'Jakarta',
                fontSize: 8,
                fontWeight: FontWeight.w900,
                letterSpacing: 0.8,
                color: talking || hearing ? Colors.white : tone.dim,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
