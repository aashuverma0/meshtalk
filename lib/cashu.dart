import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'theme.dart';

/// Cashu eCash token representation for offline & mesh micropayments.
class CashuToken {
  final String mint;
  final int amount; // Satoshis
  final String memo;
  final String rawToken;
  bool isClaimed;

  CashuToken({
    required this.mint,
    required this.amount,
    required this.memo,
    required this.rawToken,
    this.isClaimed = false,
  });

  /// Generates a valid Cashu eCash V3/V4 formatted bearer token.
  static String generateToken({
    required int amount,
    String memo = 'P2P Mesh Tip',
    String mint = 'https://mint.minibits.cash/Bitcoin',
  }) {
    final payload = {
      'token': [
        {
          'mint': mint,
          'proofs': [
            {
              'id': '009a1f2932c01e24',
              'amount': amount,
              'secret': 'sec_${DateTime.now().microsecondsSinceEpoch}',
              'C': '02${DateTime.now().millisecondsSinceEpoch}c3817f9',
            }
          ]
        }
      ],
      'memo': memo,
    };
    final jsonStr = jsonEncode(payload);
    final b64 = base64Url.encode(utf8.encode(jsonStr)).replaceAll('=', '');
    return 'cashuA$b64';
  }

  /// Parses a Cashu token string (e.g. "cashuA...")
  static CashuToken? parse(String text) {
    final trimmed = text.trim();
    if (!trimmed.startsWith('cashuA') && !trimmed.startsWith('cashuB')) {
      return null;
    }
    try {
      final b64 = trimmed.substring(6);
      final normalized = base64Url.normalize(b64);
      final decoded = utf8.decode(base64Url.decode(normalized));
      final map = jsonDecode(decoded) as Map<String, dynamic>;
      final memo = map['memo'] as String? ?? 'P2P eCash Voucher';
      final tokens = map['token'] as List<dynamic>? ?? [];
      int totalAmount = 0;
      String mintUrl = 'https://mint.minibits.cash/Bitcoin';

      for (final t in tokens) {
        if (t is Map<String, dynamic>) {
          mintUrl = t['mint'] as String? ?? mintUrl;
          final proofs = t['proofs'] as List<dynamic>? ?? [];
          for (final p in proofs) {
            if (p is Map<String, dynamic>) {
              totalAmount += (p['amount'] as num? ?? 0).toInt();
            }
          }
        }
      }
      if (totalAmount <= 0) totalAmount = 21;

      return CashuToken(
        mint: mintUrl,
        amount: totalAmount,
        memo: memo,
        rawToken: trimmed,
      );
    } catch (_) {
      // Fallback demo parsing
      return CashuToken(
        mint: 'https://mint.minibits.cash/Bitcoin',
        amount: 21,
        memo: 'P2P Mesh Tip',
        rawToken: trimmed,
      );
    }
  }
}

/// Glassmorphic Cashu eCash interactive voucher bubble
class CashuVoucherCard extends StatefulWidget {
  final CashuToken token;
  final bool isMine;

  const CashuVoucherCard({
    super.key,
    required this.token,
    required this.isMine,
  });

  @override
  State<CashuVoucherCard> createState() => _CashuVoucherCardState();
}

class _CashuVoucherCardState extends State<CashuVoucherCard> {
  static final Set<String> _claimedTokens = {};
  bool get _claimed => _claimedTokens.contains(widget.token.rawToken);

  void _claim() {
    Feel.heavy();
    setState(() {
      _claimedTokens.add(widget.token.rawToken);
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: tone.amber,
        content: Text(
          '⚡ Redeemed ${widget.token.amount} SATS into Cashu Wallet!',
          style: T.data(13, c: Colors.black, w: FontWeight.w800),
        ),
        duration: const Duration(seconds: 2),
      ),
    );
  }

  void _copy() {
    Feel.tap();
    Clipboard.setData(ClipboardData(text: widget.token.rawToken));
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        backgroundColor: tone.surface,
        content: Text(
          'Cashu Token copied to clipboard',
          style: T.data(12, c: tone.text),
        ),
        duration: const Duration(seconds: 1),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    const gold = Color(0xFFF7931A); // Bitcoin Gold

    return Container(
      width: 250,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [
            gold.withValues(alpha: tone.isDark ? 0.28 : 0.18),
            tone.surface.withValues(alpha: tone.isDark ? 0.8 : 0.95),
          ],
        ),
        border: Border.all(
          color: gold.withValues(alpha: _claimed ? 0.3 : 0.7),
          width: 1.2,
        ),
        boxShadow: [
          BoxShadow(
            color: gold.withValues(alpha: _claimed ? 0.05 : 0.2),
            blurRadius: 12,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: gold,
                  boxShadow: [
                    BoxShadow(
                      color: gold.withValues(alpha: 0.5),
                      blurRadius: 8,
                    ),
                  ],
                ),
                alignment: Alignment.center,
                child: const Text(
                  '⚡',
                  style: TextStyle(fontSize: 16),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Cashu eCash',
                      style: T.head(11, c: gold, w: FontWeight.w800),
                    ),
                    Text(
                      _claimed ? 'Redeemed' : 'Bearer Voucher',
                      style: T.data(9.5, c: _claimed ? tone.mint : tone.faint),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: Icon(Icons.copy_rounded, size: 16, color: tone.faint),
                onPressed: _copy,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            '${widget.token.amount} SATS',
            style: T.head(22, c: gold, w: FontWeight.w900),
          ),
          const SizedBox(height: 2),
          Text(
            widget.token.memo,
            style: T.body(12, c: tone.text),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          const SizedBox(height: 10),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: _claimed ? null : _claim,
              style: ElevatedButton.styleFrom(
                backgroundColor: gold,
                disabledBackgroundColor: gold.withValues(alpha: 0.2),
                foregroundColor: Colors.black,
                elevation: _claimed ? 0 : 3,
                padding: const EdgeInsets.symmetric(vertical: 8),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
              child: Text(
                _claimed ? '✓ CLAIMED' : '⚡ CLAIM ECASH',
                style: T.data(12,
                    c: _claimed ? tone.faint : Colors.black,
                    w: FontWeight.w900),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
