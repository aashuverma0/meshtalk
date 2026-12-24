import 'package:flutter/material.dart';

import '../fast_transfer.dart';
import '../main.dart';
import '../mesh_service.dart';
import '../theme.dart';

/// 21st.dev inspired Floating Glassmorphism Transfer Bar.
///
/// Features smooth animated progress interpolation, subtle glowing border,
/// animated status badges, and zero-flicker state transitions.
class TransferBar extends StatefulWidget {
  final FileProgress progress;
  const TransferBar({super.key, required this.progress});

  @override
  State<TransferBar> createState() => _TransferBarState();
}

class _TransferBarState extends State<TransferBar>
    with SingleTickerProviderStateMixin {
  late AnimationController _pulseCtrl;

  @override
  void initState() {
    super.initState();
    _pulseCtrl = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1400),
    )..repeat(reverse: true);

    if (widget.progress.state == 'done' || widget.progress.state == 'failed') {
      Future.delayed(const Duration(milliseconds: 2000), () {
        if (mounted) {
          mesh.dismissTransfer(widget.progress.payloadId);
        }
      });
    }
  }

  @override
  void didUpdateWidget(covariant TransferBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if ((widget.progress.state == 'done' || widget.progress.state == 'failed') &&
        oldWidget.progress.state == 'running') {
      Future.delayed(const Duration(milliseconds: 2000), () {
        if (mounted) {
          mesh.dismissTransfer(widget.progress.payloadId);
        }
      });
    }
  }

  @override
  void dispose() {
    _pulseCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final progress = widget.progress;
    final isDone = progress.state == 'done';
    final isFailed = progress.state == 'failed';
    final isRunning = progress.state == 'running';

    final Color accent = isDone
        ? tone.mint
        : isFailed
            ? tone.red
            : (progress.fast ? const Color(0xFF06B6D4) : const Color(0xFF818CF8));

    final speed = formatSpeed(progress.bytesPerSecond);

    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 2, 14, 8),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 300),
        curve: Curves.easeOutCubic,
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [
              Color.lerp(tone.surface, accent, 0.08) ?? tone.surface,
              tone.surface,
            ],
          ),
          borderRadius: BorderRadius.circular(20),
          border: Border.all(
            color: accent.withValues(alpha: isDone ? 0.6 : (tone.isDark ? 0.35 : 0.5)),
            width: 1.0,
          ),
          boxShadow: [
            BoxShadow(
              color: accent.withValues(alpha: isRunning ? 0.12 : (isDone ? 0.2 : 0.05)),
              blurRadius: 16,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                // Glowing Mode Icon
                AnimatedBuilder(
                  animation: _pulseCtrl,
                  builder: (context, child) {
                    final scale = isRunning ? (0.95 + 0.08 * _pulseCtrl.value) : 1.0;
                    return Transform.scale(
                      scale: scale,
                      child: Container(
                        width: 30,
                        height: 30,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: accent.withValues(alpha: 0.15),
                          border: Border.all(
                            color: accent.withValues(alpha: 0.3),
                            width: 0.8,
                          ),
                        ),
                        alignment: Alignment.center,
                        child: Icon(
                          isDone
                              ? Icons.check_circle_rounded
                              : isFailed
                                  ? Icons.error_outline_rounded
                                  : (progress.fast
                                      ? Icons.bolt_rounded
                                      : Icons.hub_rounded),
                          size: 16,
                          color: accent,
                        ),
                      ),
                    );
                  },
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        progress.fileName,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: T.body(13.5, w: FontWeight.w600),
                      ),
                      const SizedBox(height: 1),
                      Text(
                        isDone
                            ? 'Transfer Complete'
                            : isFailed
                                ? 'Transfer Interrupted'
                                : (progress.fast
                                    ? 'Turbo Direct Socket'
                                    : 'P2P Mesh Stream'),
                        style: T.data(9.5, c: isDone ? tone.mint : tone.dim),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                // Status Pill Badge
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(
                      color: accent.withValues(alpha: 0.25),
                      width: 0.7,
                    ),
                  ),
                  child: Text(
                    isDone
                        ? '100% ✓'
                        : isFailed
                            ? 'Failed'
                            : '${(progress.fraction * 100).toStringAsFixed(0)}%',
                    style: T.data(11, c: accent, w: FontWeight.w800),
                  ),
                ),
                if (isRunning) ...[
                  const SizedBox(width: 4),
                  GestureDetector(
                    onTap: () {
                      Feel.tap();
                      mesh.cancelTransfer(progress.payloadId);
                    },
                    behavior: HitTestBehavior.opaque,
                    child: Padding(
                      padding: const EdgeInsets.only(left: 6, top: 2, bottom: 2),
                      child: Icon(Icons.close_rounded, size: 16, color: tone.dim),
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 10),
            // Smooth Animated Progress Bar
            TweenAnimationBuilder<double>(
              tween: Tween<double>(
                begin: 0.0,
                end: isDone ? 1.0 : (isFailed ? 0.0 : progress.fraction.clamp(0.0, 1.0)),
              ),
              duration: const Duration(milliseconds: 250),
              curve: Curves.easeOutCubic,
              builder: (context, value, _) {
                return Stack(
                  children: [
                    Container(
                      height: 5,
                      width: double.infinity,
                      decoration: BoxDecoration(
                        color: tone.sunken,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                    FractionallySizedBox(
                      widthFactor: value.clamp(0.01, 1.0),
                      child: Container(
                        height: 5,
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            colors: isDone
                                ? [const Color(0xFF10B981), const Color(0xFF34D399)]
                                : isFailed
                                    ? [const Color(0xFFEF4444), const Color(0xFFF87171)]
                                    : progress.fast
                                        ? [const Color(0xFF06B6D4), const Color(0xFF3B82F6)]
                                        : [const Color(0xFF6366F1), const Color(0xFF8B5CF6)],
                          ),
                          borderRadius: BorderRadius.circular(99),
                          boxShadow: [
                            BoxShadow(
                              color: accent.withValues(alpha: 0.4),
                              blurRadius: 6,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Text(
                  '${formatSize(progress.moved)} / ${formatSize(progress.total)}',
                  style: T.data(10, c: tone.dim),
                ),
                const Spacer(),
                if (isRunning && speed.isNotEmpty)
                  Text(
                    speed,
                    style: T.data(10, c: accent, w: FontWeight.w700),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
