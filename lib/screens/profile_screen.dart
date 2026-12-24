import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../clay.dart';
import '../config/app_config.dart';
import '../main.dart';
import '../subscription_service.dart';
import '../theme.dart';
import 'diagnostics_screen.dart';
import 'pro_paywall.dart';

/// Apple-style Profile, Pro Plans, and Settings modal screen.
class ProfileSheet extends StatefulWidget {
  const ProfileSheet({super.key});

  static Future<void> show(BuildContext context) {
    return showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => const ProfileSheet(),
    );
  }

  @override
  State<ProfileSheet> createState() => _ProfileSheetState();
}

class _ProfileSheetState extends State<ProfileSheet> {
  bool _copied = false;

  Future<void> _rename() async {
    final controller = TextEditingController(text: mesh.displayName);
    final formKey = GlobalKey<FormState>();

    final newName = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        title: Text('Edit Profile Name', style: T.head(18)),
        content: Form(
          key: formKey,
          child: TextFormField(
            controller: controller,
            autofocus: true,
            maxLength: 24,
            style: T.body(16),
            decoration: InputDecoration(
              hintText: 'Enter your name',
              hintStyle: T.body(16, c: tone.faint),
              counterText: '',
              filled: true,
              fillColor: tone.sunken,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: BorderSide.none,
              ),
            ),
            validator: (v) => (v == null || v.trim().isEmpty) ? 'Name cannot be empty' : null,
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text('Cancel', style: T.body(14, c: tone.dim)),
          ),
          FilledButton(
            onPressed: () {
              if (formKey.currentState?.validate() == true) {
                Navigator.pop(ctx, controller.text.trim());
              }
            },
            style: FilledButton.styleFrom(
              backgroundColor: tone.primary,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: Text('Save', style: T.head(14, c: Colors.white)),
          ),
        ],
      ),
    );

    if (newName != null && newName.isNotEmpty && newName != mesh.displayName) {
      await mesh.setName(newName);
      setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: tone.bgTop,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.35),
            blurRadius: 30,
            offset: const Offset(0, -10),
          ),
        ],
      ),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Grab handle
              Center(
                child: Container(
                  width: 40,
                  height: 4.5,
                  decoration: BoxDecoration(
                    color: tone.dim.withValues(alpha: 0.35),
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 16),

              // Title bar
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Profile & Settings', style: T.head(20)),
                      const SizedBox(height: 2),
                      Text(
                        'Design by Rupesh Verma',
                        style: TextStyle(
                          fontFamily: 'Jakarta',
                          fontStyle: FontStyle.italic,
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          letterSpacing: 0.3,
                          color: tone.amber.withValues(alpha: 0.85),
                        ),
                      ),
                    ],
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: Icon(Icons.close_rounded, color: tone.dim, size: 22),
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Profile Card
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(18),
                child: Row(
                  children: [
                    Container(
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        gradient: LinearGradient(
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                          colors: [tone.amber, tone.pink],
                        ),
                        boxShadow: [
                          BoxShadow(
                            color: tone.amber.withValues(alpha: 0.3),
                            blurRadius: 10,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        mesh.displayName.isNotEmpty
                            ? mesh.displayName.characters.first.toUpperCase()
                            : 'M',
                        style: T.head(24, c: Colors.white),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  mesh.displayName.isNotEmpty ? mesh.displayName : 'Anonymous',
                                  style: T.head(17),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                              const SizedBox(width: 6),
                              ListenableBuilder(
                                listenable: subscriptions,
                                builder: (context, _) {
                                  final isPro = subscriptions.isPro;
                                  return Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: (isPro ? tone.mint : tone.primary).withValues(alpha: 0.15),
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      isPro ? 'PRO' : 'FREE',
                                      style: T.data(9, c: isPro ? tone.mint : tone.primary, w: FontWeight.w800),
                                    ),
                                  );
                                },
                              ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          GestureDetector(
                            onTap: () {
                              Clipboard.setData(ClipboardData(text: mesh.deviceId));
                              setState(() => _copied = true);
                              Feel.ok();
                              Future.delayed(const Duration(seconds: 2), () {
                                if (mounted) setState(() => _copied = false);
                              });
                            },
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text('ID: ${mesh.deviceId}', style: T.data(11.5, c: tone.dim)),
                                const SizedBox(width: 4),
                                Icon(
                                  _copied ? Icons.check_rounded : Icons.copy_rounded,
                                  size: 13,
                                  color: _copied ? tone.mint : tone.faint,
                                ),
                                if (_copied) ...[
                                  const SizedBox(width: 4),
                                  Text('Copied', style: T.data(10, c: tone.mint)),
                                ],
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    ClayButton(
                      icon: Icons.edit_rounded,
                      size: 38,
                      tooltip: 'Change name',
                      onTap: _rename,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // PRO Plans Showcase
              ListenableBuilder(
                listenable: subscriptions,
                builder: (context, _) {
                  final isPro = subscriptions.isPro;
                  return Container(
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(22),
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          tone.amber.withValues(alpha: isPro ? 0.18 : 0.12),
                          tone.primary.withValues(alpha: isPro ? 0.08 : 0.05),
                        ],
                      ),
                      border: Border.all(
                        color: tone.amber.withValues(alpha: isPro ? 0.35 : 0.25),
                        width: 1.2,
                      ),
                    ),
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Row(
                              children: [
                                Icon(Icons.workspace_premium_rounded, color: tone.amber, size: 24),
                                const SizedBox(width: 8),
                                Text('ChitChat PRO', style: T.head(17, c: tone.amber)),
                              ],
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                              decoration: BoxDecoration(
                                color: isPro ? tone.amber : tone.sunken,
                                borderRadius: BorderRadius.circular(99),
                              ),
                              child: Text(
                                isPro ? 'ACTIVATED' : '₹99 / MONTH',
                                style: T.data(10, c: isPro ? tone.bgBottom : tone.amber, w: FontWeight.w800),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          isPro
                              ? 'All next-gen high-speed and mesh features unlocked in this version.'
                              : 'Upgrade to PRO to unlock Turbo Socket transfers, Walkie Talkie, Photos & Private Chat.',
                          style: T.body(13, c: tone.dim),
                        ),
                        const SizedBox(height: 14),
                        _proFeature(Icons.bolt_rounded, '8x Turbo High-Speed Socket Transfer (50+ MB/s)'),
                        _proFeature(Icons.wifi_tethering_rounded, 'Extended 5-Hop Priority Mesh Relay'),
                        _proFeature(Icons.mic_external_on_rounded, 'Ultra-Low Latency HD Push-to-Talk'),
                        _proFeature(Icons.photo_library_rounded, 'Full HD Photos & Video Sharing'),
                        _proFeature(Icons.lock_outline_rounded, 'Encrypted Private & Group Mesh Chats'),
                        _proFeature(Icons.all_inclusive_rounded, 'Unlimited messages without interrupted'),
                        const SizedBox(height: 14),
                        if (isPro)
                          Container(
                            width: double.infinity,
                            padding: const EdgeInsets.symmetric(vertical: 10),
                            decoration: BoxDecoration(
                              color: tone.surface.withValues(alpha: 0.7),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              '✓ Pro Tier Active · Auto Offline Sync',
                              style: T.head(13, c: tone.mint),
                            ),
                          )
                        else
                          SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                              onPressed: () => ProPaywallSheet.show(context),
                              icon: const Icon(Icons.star_rounded, size: 18),
                              label: const Text('Upgrade to PRO · ₹99/mo'),
                              style: FilledButton.styleFrom(
                                backgroundColor: tone.primary,
                                padding: const EdgeInsets.symmetric(vertical: 13),
                                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
                              ),
                            ),
                          ),
                      ],
                    ),
                  );
                },
              ),
              const SizedBox(height: 18),

              // Appearance Settings
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Appearance', style: T.head(15)),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: _themeOption(
                            mode: ThemeMode.light,
                            label: 'Light',
                            icon: Icons.light_mode_rounded,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _themeOption(
                            mode: ThemeMode.dark,
                            label: 'Dark',
                            icon: Icons.dark_mode_rounded,
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: _themeOption(
                            mode: ThemeMode.system,
                            label: 'Auto',
                            icon: Icons.brightness_auto_rounded,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // Emergency Panic Shredder
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(16),
                tint: tone.red.withValues(alpha: 0.08),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(Icons.warning_amber_rounded, color: tone.red, size: 20),
                        const SizedBox(width: 8),
                        Text('Emergency Panic Wipe', style: T.head(15, c: tone.red)),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Instantly shreds and wipes all messages, media cache, and cryptographic keys. Resets device to clean factory state with zero data trace.',
                      style: T.body(12, c: tone.dim),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () => _confirmPanicWipe(context),
                        icon: Icon(Icons.delete_forever_rounded, size: 16, color: tone.red),
                        label: Text('Panic Shred All Data', style: T.head(13, c: tone.red)),
                        style: OutlinedButton.styleFrom(
                          side: BorderSide(color: tone.red.withValues(alpha: 0.4), width: 1.2),
                          padding: const EdgeInsets.symmetric(vertical: 10),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              // Start.io Ad Testing Card
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Start.io Ads', style: T.head(14)),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: tone.amber.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text('App ID: 208132828', style: T.data(10, c: tone.amber, w: FontWeight.w700)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: tone.surface.withValues(alpha: 0.6),
                        borderRadius: BorderRadius.circular(14),
                        border: Border.all(color: tone.line.withValues(alpha: 0.3)),
                      ),
                      child: Row(
                        children: [
                          Icon(Icons.auto_awesome_rounded, color: tone.amber, size: 20),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Automated Ads Active · Banner and full-screen interstitials appear automatically during chat & navigation.',
                              style: T.body(12, c: tone.dim),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // Mesh Diagnostics
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text('Mesh Diagnostics', style: T.head(14)),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(
                            color: (mesh.running ? tone.mint : tone.dim).withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            mesh.running ? 'Mesh Active' : 'Offline',
                            style: T.data(10, c: mesh.running ? tone.mint : tone.dim, w: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Inspect cluster nodes, hardware radios, store-and-forward queues, and transport status.',
                      style: T.body(12, c: tone.dim),
                    ),
                    const SizedBox(height: 12),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        onPressed: () {
                          Feel.tap();
                          Navigator.of(context).push(
                            clayRoute(const ConnectionDiagnosticsScreen()),
                          );
                        },
                        icon: const Icon(Icons.hub_rounded, size: 18),
                        label: const Text('Open Diagnostics Console'),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: tone.primary,
                          side: BorderSide(color: tone.primary.withValues(alpha: 0.5)),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),

              // App Version (Clean Play Store Edition)
              ClayCard(
                radius: 20,
                padding: const EdgeInsets.all(16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('App Version', style: T.head(14)),
                        const SizedBox(height: 2),
                        Text('${AppConfig.appName} ${AppConfig.fullVersion}', style: T.data(12, c: tone.dim)),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: tone.mint.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(99),
                      ),
                      child: Text(AppConfig.edition, style: T.data(11, c: tone.mint, w: FontWeight.w700)),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Center(
                child: Text(
                  'Crafted with 💜 · Design by Rupesh Verma',
                  style: TextStyle(
                    fontFamily: 'Jakarta',
                    fontStyle: FontStyle.italic,
                    fontSize: 11.5,
                    fontWeight: FontWeight.w500,
                    color: tone.dim,
                    letterSpacing: 0.3,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _proFeature(IconData icon, String title) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          children: [
            Icon(icon, size: 17, color: tone.amber),
            const SizedBox(width: 10),
            Expanded(child: Text(title, style: T.body(12.5))),
          ],
        ),
      );

  Widget _themeOption({required ThemeMode mode, required String label, required IconData icon}) {
    final active = themes.mode == mode;
    return GestureDetector(
      onTap: () {
        Feel.tap();
        themes.set(mode);
        setState(() {});
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: BoxDecoration(
          color: active ? tone.primary : tone.sunken,
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          children: [
            Icon(icon, size: 20, color: active ? Colors.white : tone.dim),
            const SizedBox(height: 4),
            Text(label, style: T.head(12, c: active ? Colors.white : tone.dim)),
          ],
        ),
      ),
    );
  }

  void _confirmPanicWipe(BuildContext context) {
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(Icons.warning_rounded, color: tone.red, size: 24),
            const SizedBox(width: 8),
            Text('Confirm Panic Shred', style: T.head(18, c: tone.red)),
          ],
        ),
        content: Text(
          'This action is irreversible. All local chats, photos, voice notes, and cryptographic identities will be permanently shredded.',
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
              if (context.mounted) {
                Navigator.of(context).pop();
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
}
