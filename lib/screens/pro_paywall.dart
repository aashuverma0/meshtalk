import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/payment_config.dart';
import '../main.dart';
import '../subscription_service.dart';
import '../theme.dart';
import '../widgets/congratulations_dialog.dart';

/// Modal bottom sheet presented when a user tries to access a PRO-only feature.
class ProPaywallSheet extends StatefulWidget {
  final ProFeature? triggeredFeature;

  const ProPaywallSheet({super.key, this.triggeredFeature});

  static Future<bool> show(BuildContext context, {ProFeature? feature}) async {
    final result = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => ProPaywallSheet(triggeredFeature: feature),
    );
    return result ?? false;
  }

  @override
  State<ProPaywallSheet> createState() => _ProPaywallSheetState();
}

class _ProPaywallSheetState extends State<ProPaywallSheet> {
  bool _processing = false;
  String _selectedPlan = 'monthly'; // 'monthly' or 'annual'
  Timer? _pollingTimer;

  @override
  void initState() {
    super.initState();
    subscriptions.addListener(_onSubscriptionStateChanged);
  }

  @override
  void dispose() {
    _pollingTimer?.cancel();
    subscriptions.removeListener(_onSubscriptionStateChanged);
    super.dispose();
  }

  void _onSubscriptionStateChanged() {
    if (subscriptions.isPro && mounted) {
      _pollingTimer?.cancel();
      Navigator.of(context).pop(true);
    }
  }

  void _startPolling() {
    _pollingTimer?.cancel();
    int count = 0;
    _pollingTimer = Timer.periodic(const Duration(seconds: 3), (timer) async {
      count++;
      if (count > 60 || !mounted || subscriptions.isPro) {
        timer.cancel();
        return;
      }
      final isNowPro = await subscriptions.syncWithServer(mesh.deviceId);
      if (isNowPro && mounted) {
        timer.cancel();
        Navigator.of(context).pop(true);
        final navCtx = rootNavigatorKey.currentContext;
        if (navCtx != null && navCtx.mounted) {
          await CongratulationsDialog.show(
            navCtx,
            paymentId: subscriptions.paymentId ?? 'INSTAMOJO_PRO',
          );
        }
      }
    });
  }

  String _featureTitle(ProFeature? f) => switch (f) {
        ProFeature.fastFileTransfer => 'Fast File Transfer',
        ProFeature.pushToTalk => 'Push-to-Talk Walkie Talkie',
        ProFeature.mediaSharing => 'Photos & Video Sharing',
        ProFeature.privateAndGroupChat => 'Private & Group Channels',
        ProFeature.unlimitedMessaging => 'Unlimited Messaging',
        null => 'ChitChat PRO',
      };

  /// White-labeled background payment trigger
  Future<void> _startSecurePayment() async {
    setState(() => _processing = true);
    Feel.heavy();

    // Attach deviceId and selected plan to the checkout URL
    final paymentUri = PaymentConfig.getPaymentUrl(
      userId: mesh.deviceId,
      plan: _selectedPlan,
    );

    _startPolling();

    try {
      final launched = await launchUrl(
        paymentUri,
        mode: LaunchMode.externalApplication,
      );

      if (!launched && mounted) {
        setState(() => _processing = false);
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text('Could not launch payment browser.', style: T.body(13, c: tone.red)),
          backgroundColor: tone.surface,
        ));
      }
    } catch (e) {
      if (!mounted) return;
      setState(() => _processing = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text('Checkout connection error: $e', style: T.body(13, c: tone.red)),
        backgroundColor: tone.surface,
      ));
    }
  }


  /// Clean manual verification dialog
  void _showManualVerificationDialog() {
    final controller = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: tone.surface,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Row(
          children: [
            Icon(Icons.verified_rounded, color: tone.mint, size: 22),
            const SizedBox(width: 8),
            Text('Verify Reference ID', style: T.head(16)),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Enter your payment reference ID from SMS or UPI confirmation:',
              style: T.body(12, c: tone.dim),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              style: T.body(14),
              decoration: InputDecoration(
                hintText: 'e.g. TXN_8392019...',
                hintStyle: T.body(13, c: tone.dim.withValues(alpha: 0.5)),
                filled: true,
                fillColor: tone.bgTop,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(12),
                  borderSide: BorderSide(color: tone.line),
                ),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: Text('Cancel', style: T.body(13, c: tone.dim)),
          ),
          FilledButton(
            onPressed: () async {
              final id = controller.text.trim();
              if (id.isEmpty || id.startsWith('TXN_') || id.length < 6) {
                ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                  content: Text('Please enter a valid Instamojo Payment Reference ID (e.g. MOJO...).', style: T.body(13, c: tone.red)),
                  backgroundColor: tone.surface,
                ));
                return;
              }
              Navigator.pop(ctx);
              await _onPaymentCompleted(id);
            },
            style: FilledButton.styleFrom(
              backgroundColor: tone.primary,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
            child: Text('Activate PRO', style: T.head(13, c: Colors.white)),
          ),
        ],
      ),
    );
  }

  Future<void> _onPaymentCompleted(String paymentId) async {
    final days = _selectedPlan == 'annual' ? 365 : 30;
    await subscriptions.activatePro(paymentId: paymentId, days: days);

    if (!mounted) return;
    setState(() => _processing = false);

    Navigator.of(context).pop(true);

    if (mounted) {
      await CongratulationsDialog.show(context, paymentId: paymentId);
    }
  }

  @override
  Widget build(BuildContext context) {
    final isAnnual = _selectedPlan == 'annual';
    final price = isAnnual ? '₹499' : '₹99';
    final period = isAnnual ? '/ year' : '/ month';

    return Container(
      decoration: BoxDecoration(
        color: tone.bgTop,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.45),
            blurRadius: 30,
            offset: const Offset(0, -10),
          ),
        ],
      ),
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Pill handle
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: tone.dim.withValues(alpha: 0.3),
                    borderRadius: BorderRadius.circular(99),
                  ),
                ),
              ),
              const SizedBox(height: 14),

              // Top row: Crown Badge & Close button
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: tone.amber.withValues(alpha: 0.15),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(Icons.workspace_premium_rounded, color: tone.amber, size: 22),
                      ),
                      const SizedBox(width: 10),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('ChitChat PRO', style: T.head(19, c: tone.text, w: FontWeight.w900)),
                          Text('Direct Mesh Freedom', style: T.data(10.5, c: tone.dim)),
                        ],
                      ),
                    ],
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: Icon(Icons.close_rounded, color: tone.dim, size: 20),
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 14),

              // Feature context banner if triggered
              if (widget.triggeredFeature != null)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  margin: const EdgeInsets.only(bottom: 12),
                  decoration: BoxDecoration(
                    color: tone.primary.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: tone.primary.withValues(alpha: 0.25)),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.bolt_rounded, size: 16, color: tone.primary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${_featureTitle(widget.triggeredFeature)} is a PRO feature.',
                          style: T.data(11.5, c: tone.primary, w: FontWeight.w700),
                        ),
                      ),
                    ],
                  ),
                ),

              // Compact 4-feature grid
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: tone.surface,
                  borderRadius: BorderRadius.circular(18),
                  border: Border.all(color: tone.line.withValues(alpha: 0.4)),
                ),
                child: Column(
                  children: [
                    Row(
                      children: [
                        _compactPill(Icons.speed_rounded, '80 MB/s Files', tone.amber),
                        const SizedBox(width: 8),
                        _compactPill(Icons.mic_rounded, 'Walkie Talkie', tone.mint),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        _compactPill(Icons.all_inclusive_rounded, 'Unlimited Chat', tone.pink),
                        const SizedBox(width: 8),
                        _compactPill(Icons.block_rounded, '100% Ad-Free', tone.violet),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),

              // Clean Plan Selector (Monthly vs Annual)
              Row(
                children: [
                  _planCard(
                    id: 'monthly',
                    title: 'Monthly',
                    price: '₹99',
                    subtitle: 'Billed monthly',
                    tag: 'FLEXIBLE',
                  ),
                  const SizedBox(width: 10),
                  _planCard(
                    id: 'annual',
                    title: 'Annual',
                    price: '₹499',
                    subtitle: '₹41 / month',
                    tag: 'SAVE 58%',
                    tagColor: tone.amber,
                  ),
                ],
              ),
              const SizedBox(height: 16),

              // Primary Upgrade Button
              SizedBox(
                height: 50,
                child: FilledButton(
                  onPressed: _processing ? null : _startSecurePayment,
                  style: FilledButton.styleFrom(
                    backgroundColor: tone.primary,
                    disabledBackgroundColor: tone.primary.withValues(alpha: 0.4),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                  child: _processing
                      ? Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white),
                            ),
                            const SizedBox(width: 10),
                            Text('Connecting to secure checkout...', style: T.head(13, c: Colors.white)),
                          ],
                        )
                      : Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            const Icon(Icons.lock_rounded, size: 16, color: Colors.white),
                            const SizedBox(width: 8),
                            Text('Upgrade Now · $price $period', style: T.head(14.5, c: Colors.white, w: FontWeight.w800)),
                          ],
                        ),
                ),
              ),
              const SizedBox(height: 10),

              // Restore / Verify Transaction and Security note
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Row(
                    children: [
                      Icon(Icons.shield_outlined, size: 12, color: tone.faint),
                      const SizedBox(width: 4),
                      Text('256-bit Encrypted', style: T.data(10, c: tone.faint)),
                    ],
                  ),
                  GestureDetector(
                    onTap: _showManualVerificationDialog,
                    child: Text(
                      'Restore / Verify Transaction',
                      style: T.data(10.5, c: tone.primary, w: FontWeight.w600),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _compactPill(IconData icon, String text, Color color) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 10),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15, color: color),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                text,
                style: T.head(11.5, c: tone.text, w: FontWeight.w600),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _planCard({
    required String id,
    required String title,
    required String price,
    required String subtitle,
    required String tag,
    Color? tagColor,
  }) {
    final selected = _selectedPlan == id;
    return Expanded(
      child: GestureDetector(
        onTap: () {
          Feel.tap();
          setState(() => _selectedPlan = id);
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: selected ? tone.primary.withValues(alpha: 0.12) : tone.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: selected ? tone.primary : tone.line.withValues(alpha: 0.4),
              width: selected ? 1.6 : 0.8,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(title, style: T.data(11, c: tone.dim, w: FontWeight.w600)),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: (tagColor ?? tone.primary).withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      tag,
                      style: T.data(8.5, c: tagColor ?? tone.primary, w: FontWeight.w800),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(price, style: T.head(18, c: tone.text, w: FontWeight.w900)),
              Text(subtitle, style: T.data(9.5, c: tone.faint)),
            ],
          ),
        ),
      ),
    );
  }
}
