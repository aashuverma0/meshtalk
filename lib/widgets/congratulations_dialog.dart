import 'package:flutter/material.dart';

import '../clay.dart';
import '../theme.dart';

/// Dazzling celebration dialog shown immediately upon successful Razorpay payment.
class CongratulationsDialog extends StatefulWidget {
  final String paymentId;
  final VoidCallback onDismiss;

  const CongratulationsDialog({
    super.key,
    required this.paymentId,
    required this.onDismiss,
  });

  static Future<void> show(BuildContext context, {required String paymentId}) {
    return showDialog(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => CongratulationsDialog(
        paymentId: paymentId,
        onDismiss: () => Navigator.of(ctx).pop(),
      ),
    );
  }

  @override
  State<CongratulationsDialog> createState() => _CongratulationsDialogState();
}

class _CongratulationsDialogState extends State<CongratulationsDialog>
    with SingleTickerProviderStateMixin {
  late AnimationController _animController;
  late Animation<double> _scaleAnim;
  late Animation<double> _glowAnim;

  @override
  void initState() {
    super.initState();
    _animController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 900),
    );

    _scaleAnim = CurvedAnimation(
      parent: _animController,
      curve: Curves.elasticOut,
    );

    _glowAnim = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(
        parent: _animController,
        curve: const Interval(0.2, 1.0, curve: Curves.easeOut),
      ),
    );

    _animController.forward();
    Feel.ok();
  }

  @override
  void dispose() {
    _animController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ScaleTransition(
      scale: _scaleAnim,
      child: Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
        child: Container(
          decoration: BoxDecoration(
            color: tone.surface,
            borderRadius: BorderRadius.circular(30),
            border: Border.all(
              color: tone.amber.withValues(alpha: 0.6),
              width: 1.8,
            ),
            boxShadow: [
              BoxShadow(
                color: tone.amber.withValues(alpha: 0.35),
                blurRadius: 36,
                spreadRadius: 2,
                offset: const Offset(0, 8),
              ),
              BoxShadow(
                color: Colors.black.withValues(alpha: 0.6),
                blurRadius: 40,
                offset: const Offset(0, 16),
              ),
            ],
          ),
          padding: const EdgeInsets.fromLTRB(22, 28, 22, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Animated Gold Crown / Celebration badge
              Stack(
                alignment: Alignment.center,
                children: [
                  AnimatedBuilder(
                    animation: _glowAnim,
                    builder: (context, _) => Container(
                      width: 84 * (1 + 0.15 * _glowAnim.value),
                      height: 84 * (1 + 0.15 * _glowAnim.value),
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: tone.amber.withValues(alpha: 0.15 * _glowAnim.value),
                      ),
                    ),
                  ),
                  Container(
                    width: 74,
                    height: 74,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      gradient: LinearGradient(
                        colors: [tone.amber, tone.pink],
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                      ),
                      boxShadow: [
                        BoxShadow(
                          color: tone.amber.withValues(alpha: 0.5),
                          blurRadius: 20,
                          offset: const Offset(0, 6),
                        ),
                      ],
                    ),
                    alignment: Alignment.center,
                    child: const Text('👑', style: TextStyle(fontSize: 38)),
                  ),
                ],
              ),
              const SizedBox(height: 18),

              // Title
              Text('Congratulations! 🎉', style: T.head(22, c: tone.amber, w: FontWeight.w900)),
              const SizedBox(height: 4),
              Text(
                'You are now a ChitChat PRO Member!',
                style: T.head(14, c: tone.text),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 16),

              // Info & Receipt Card
              ClayCard(
                radius: 18,
                padding: const EdgeInsets.all(14),
                child: Column(
                  children: [
                    _receiptRow('Plan', 'ChitChat PRO (1 Month)'),
                    const SizedBox(height: 6),
                    _receiptRow('Amount Paid', '₹99 (Verified)'),
                    const SizedBox(height: 6),
                    _receiptRow('Txn ID', widget.paymentId),
                    const Divider(height: 16, thickness: 0.8),
                    Row(
                      children: [
                        Icon(Icons.check_circle_rounded, size: 16, color: tone.mint),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            'All Pro features unlocked & active',
                            style: T.data(11.5, c: tone.mint, w: FontWeight.w700),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),

              // Unlocked features bullet summary
              _unlockedItem('♾️', 'Unlimited messages without interrupted'),
              _unlockedItem('⚡', 'High-Speed 50+ MB/s Socket File Transfer'),
              _unlockedItem('🎙️', 'HD Push-to-Talk Walkie Talkie'),
              _unlockedItem('📸', 'Full HD Photos & Video Sharing'),
              _unlockedItem('🔒', 'Encrypted Private & Group Mesh Chats'),
              const SizedBox(height: 22),

              // Action button
              SizedBox(
                width: double.infinity,
                height: 50,
                child: FilledButton(
                  onPressed: () {
                    Feel.tap();
                    widget.onDismiss();
                  },
                  style: FilledButton.styleFrom(
                    backgroundColor: tone.amber,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                    elevation: 4,
                  ),
                  child: Text(
                    'Start Using ChitChat PRO 🚀',
                    style: T.head(15, c: tone.bgBottom, w: FontWeight.w800),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _receiptRow(String label, String value) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: T.body(12, c: tone.dim)),
        Flexible(
          child: Text(
            value,
            style: T.data(12, c: tone.text, w: FontWeight.w700),
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  Widget _unlockedItem(String icon, String text) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2.5),
      child: Row(
        children: [
          Text(icon, style: const TextStyle(fontSize: 13)),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: T.body(12, c: tone.text))),
        ],
      ),
    );
  }
}
