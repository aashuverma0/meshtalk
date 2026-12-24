import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../services/startapp_service.dart';
import '../subscription_service.dart';
import '../theme.dart';
import 'chat_screen.dart';
import 'people_view.dart';
import 'presence.dart';
import 'profile_screen.dart';
import 'room_view.dart';

/// The frame the whole app lives in.
///
/// Public and private are deliberately two places rather than two modes of one
/// screen. In a room where anyone in range can read what you post, "who can see
/// this" is the single most important thing to never get wrong, so it is a
/// visible switch you had to press, not a state you might have drifted into.
class ChitchatShell extends StatefulWidget {
  const ChitchatShell({super.key});

  @override
  State<ChitchatShell> createState() => _ChitchatShellState();
}

class _ChitchatShellState extends State<ChitchatShell> {
  int _tab = 0;
  bool _openingAcceptedChat = false;

  @override
  void initState() {
    super.initState();
    mesh.addListener(_openAcceptedChat);
  }

  @override
  void dispose() {
    mesh.removeListener(_openAcceptedChat);
    super.dispose();
  }

  /// Opens the thread the moment the other person says yes.
  ///
  /// Lives here rather than on the private tab because the person who sent the
  /// request rarely sits and stares at that tab while waiting. Listening from
  /// the shell means the answer lands wherever they happen to be, which is the
  /// whole point of asking and then getting on with something else.
  void _openAcceptedChat() {
    final deviceId = mesh.takeAcceptedChatDeviceId();
    if (deviceId == null || _openingAcceptedChat || !mounted) return;
    if (!mesh.canChatPrivately(deviceId)) return;

    _openingAcceptedChat = true;

    // The answer can arrive mid-rebuild, so navigate once the frame is done.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) {
        _openingAcceptedChat = false;
        return;
      }
      setState(() => _tab = 1);

      await mesh.openChat(deviceId);
      if (mounted) {
        await Navigator.of(context)
            .push(clayRoute(ChatScreen(peerDeviceId: deviceId)));
      }
      mesh.closeChat();
      _openingAcceptedChat = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) {
        final direct = mesh.connectedCount;
        final reachable = mesh.reachableParticipantCount;

        return ClaySky(
          energy: (direct == 0 && reachable == 0)
              ? 0
              : ((direct + reachable) / 6).clamp(0.3, 1.0),
          child: Scaffold(
            backgroundColor: Colors.transparent,
            resizeToAvoidBottomInset: true,
            body: SafeArea(
              bottom: false,
              child: Column(
                children: [
                  _header(context, direct: direct, reachable: reachable),
                  const PresenceStrip(),
                  const SizedBox(height: 12),
                  _tabs(),
                  Expanded(
                    // Not const: a const subtree keeps the widget instance
                    // across rebuilds, which means it also keeps whatever
                    // palette was in force the first time it was built.
                    child: IndexedStack(
                      index: _tab,
                      children: const [RoomView(), PeopleView()],
                    ),
                  ),
                  const StartAppBottomBanner(),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  int _logoTapCount = 0;
  DateTime? _lastLogoTap;

  void _onLogoTapped() {
    final now = DateTime.now();
    if (_lastLogoTap == null || now.difference(_lastLogoTap!) > const Duration(milliseconds: 600)) {
      _logoTapCount = 1;
    } else {
      _logoTapCount++;
    }
    _lastLogoTap = now;

    if (_logoTapCount >= 3) {
      _logoTapCount = 0;
      Feel.heavy();
      _showEmergencyPanicDialog();
    }
  }

  void _showEmergencyPanicDialog() {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(Icons.warning_rounded, color: tone.red, size: 24),
            const SizedBox(width: 8),
            Text('Panic Data Shred', style: T.head(18, c: tone.red)),
          ],
        ),
        content: Text(
          'Triple-tap panic triggered! Do you want to instantly shred all local chats, media files, and cryptographic keys?',
          style: T.body(13, c: tone.dim),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('Cancel', style: T.body(14, c: tone.dim)),
          ),
          FilledButton(
            onPressed: () async {
              Navigator.of(ctx).pop();
              await mesh.panicWipe();
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: const Text('🚨 All data permanently shredded.'),
                    backgroundColor: tone.red,
                  ),
                );
              }
            },
            style: FilledButton.styleFrom(backgroundColor: tone.red),
            child: const Text('Shred Everything'),
          ),
        ],
      ),
    );
  }

  Widget _header(BuildContext context, {required int direct, required int reachable}) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 10, 14, 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  GestureDetector(
                    onTap: _onLogoTapped,
                    behavior: HitTestBehavior.opaque,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        ShaderMask(
                          shaderCallback: (bounds) => LinearGradient(
                            colors: [
                              tone.text,
                              Color.alphaBlend(tone.primary.withValues(alpha: 0.6), tone.text),
                            ],
                          ).createShader(bounds),
                          child: Text('chitchat',
                              style: T.head(28, w: FontWeight.w800)),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: [
                                tone.mint.withValues(alpha: 0.22),
                                tone.cyan.withValues(alpha: 0.12),
                              ],
                            ),
                            borderRadius: BorderRadius.circular(999),
                            border: Border.all(
                              color: tone.mint.withValues(alpha: 0.35),
                              width: 0.8,
                            ),
                          ),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Container(
                                width: 5,
                                height: 5,
                                decoration: BoxDecoration(
                                  color: tone.mint,
                                  shape: BoxShape.circle,
                                  border: Border.all(color: tone.surface, width: 2),
                                ),
                              ),
                              const SizedBox(width: 4),
                              Text('P2P MESH',
                                  style: T.data(9, c: tone.mint, w: FontWeight.w800)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    'Design by Rupesh Verma',
                    style: TextStyle(
                      fontFamily: 'Jakarta',
                      fontStyle: FontStyle.italic,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w600,
                      letterSpacing: 0.4,
                      color: tone.amber.withValues(alpha: 0.85),
                    ),
                  ),
                  const SizedBox(height: 3),
                  Row(
                    children: [
                      PulseDot(
                        color: (direct > 0 || reachable > 0)
                            ? tone.mint
                            : mesh.running
                                ? tone.amber
                                : tone.red,
                        size: 7,
                      ),
                      const SizedBox(width: 7),
                      Flexible(
                        child: Text(
                          !mesh.running
                              ? (mesh.bluetoothEnabled == false
                                  ? 'Bluetooth off — turn it on'
                                  : 'Nearby chat paused')
                              : reachable > 0
                                  ? '$reachable reachable in room · $direct direct links'
                                  : direct > 0
                                      ? '$direct direct peer${direct == 1 ? '' : 's'} in range'
                                      : (mesh.wifiEnabled == false
                                          ? 'Wi-Fi off · listening over Bluetooth'
                                          : 'Direct peer-to-peer · zero internet'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: (direct > 0 || reachable > 0)
                              ? T.data(11.5, c: tone.mint, w: FontWeight.w700)
                              : T.sub(11.5, c: tone.dim),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            ClayButton(
              size: 40,
              icon: Icons.battery_charging_full_rounded,
              tooltip: 'Background & Battery Guide (Xiaomi/Vivo/Oppo)',
              onTap: () {
                Feel.tap();
                showOemBatteryGuide(context);
              },
            ),
            const SizedBox(width: 8),
            ClayButton(
              size: 40,
              icon: switch (themes.mode) {
                ThemeMode.light => Icons.light_mode_rounded,
                ThemeMode.dark => Icons.dark_mode_rounded,
                ThemeMode.system => Icons.brightness_auto_rounded,
              },
              tooltip: 'Light, dark or follow phone theme',
              onTap: () {
                Feel.tap();
                themes.set(switch (themes.mode) {
                  ThemeMode.system => ThemeMode.light,
                  ThemeMode.light => ThemeMode.dark,
                  ThemeMode.dark => ThemeMode.system,
                });
              },
            ),
            const SizedBox(width: 8),
            ListenableBuilder(
              listenable: subscriptions,
              builder: (context, _) {
                final isPro = subscriptions.isPro;
                return GestureDetector(
                  onTap: () {
                    Feel.tap();
                    ProfileSheet.show(context);
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(999),
                      gradient: LinearGradient(
                        colors: isPro
                            ? [tone.surfaceAlt, tone.surface]
                            : [tone.surface, tone.surfaceAlt],
                      ),
                      border: Border.all(
                        color: isPro
                            ? tone.amber.withValues(alpha: 0.4)
                            : tone.primary.withValues(alpha: 0.3),
                        width: 1.0,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: (isPro ? tone.amber : tone.primary).withValues(alpha: 0.12),
                          blurRadius: 10,
                          offset: const Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Container(
                          width: 26,
                          height: 26,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            gradient: LinearGradient(
                              colors: isPro
                                  ? [tone.amber, tone.pink]
                                  : [tone.primary, tone.cyan],
                            ),
                          ),
                          alignment: Alignment.center,
                          child: Text(
                            mesh.displayName.isNotEmpty
                                ? mesh.displayName.characters.first.toUpperCase()
                                : 'M',
                            style: T.head(12, c: Colors.white, w: FontWeight.w800),
                          ),
                        ),
                        const SizedBox(width: 6),
                        Text(
                          isPro ? 'PRO' : 'FREE',
                          style: T.data(10,
                              c: isPro ? tone.amber : tone.primary,
                              w: FontWeight.w900),
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ],
        ),
      );

  Widget _tabs() => Padding(
        padding: const EdgeInsets.fromLTRB(14, 2, 14, 10),
        child: ClayCard(
          radius: 999,
          padding: const EdgeInsets.all(4),
          child: Row(
            children: [
              _tabButton(0, 'Room', Icons.public_rounded, tone.primary),
              _tabButton(1, 'Private', Icons.lock_outline_rounded, tone.violet),
            ],
          ),
        ),
      );

  Widget _tabButton(int index, String label, IconData icon, Color tint) {
    final selected = _tab == index;
    final waiting = mesh.pendingRequests.length +
        mesh.unread.values.fold<int>(0, (sum, n) => sum + n);

    return Expanded(
      child: GestureDetector(
        onTap: () {
          if (selected) return;
          Feel.tap();
          setState(() => _tab = index);
          if (index == 1) {
            StartAppService.instance.showInterstitialAd();
          }
        },
        behavior: HitTestBehavior.opaque,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(999),
            gradient: selected
                ? LinearGradient(
                    colors: [
                      tint.withValues(alpha: tone.isDark ? 0.35 : 0.22),
                      tint.withValues(alpha: tone.isDark ? 0.15 : 0.08),
                    ],
                  )
                : null,
            border: Border.all(
              color: selected ? tint.withValues(alpha: 0.5) : Colors.transparent,
              width: 0.9,
            ),
            boxShadow: selected
                ? [
                    BoxShadow(
                      color: tint.withValues(alpha: 0.15),
                      blurRadius: 10,
                      offset: const Offset(0, 2),
                    ),
                  ]
                : null,
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: selected ? tone.text : tone.faint),
              const SizedBox(width: 7),
              Text(
                label,
                style: T.body(
                  13.5,
                  c: selected ? tone.text : tone.faint,
                  w: selected ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
              if (index == 1 && waiting > 0) ...[
                const SizedBox(width: 7),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
                  decoration: BoxDecoration(
                    color: tone.violet,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '$waiting',
                    style: T.data(9, c: Colors.white, w: FontWeight.w800),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
