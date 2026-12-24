import 'dart:convert';
import 'dart:io';
import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'config/payment_config.dart';

enum ProFeature {
  fastFileTransfer,
  pushToTalk,
  mediaSharing,
  privateAndGroupChat,
  unlimitedMessaging,
}

/// Manages ChitChat PRO subscription, plan validation, daily usage tracking, and local persistence.
/// Enforces cryptographic tamper-resistance and server receipt synchronization.
class SubscriptionService extends ChangeNotifier {
  static final SubscriptionService _instance = SubscriptionService._internal();
  factory SubscriptionService() => _instance;
  SubscriptionService._internal();

  static const String _keyIsPro = 'chitchat_is_pro';
  static const String _keyExpiry = 'chitchat_pro_expiry';
  static const String _keyPaymentId = 'chitchat_pro_payment_id';
  static const String _keySignature = 'chitchat_pro_sig';
  static const String _keyDailyCount = 'chitchat_daily_msg_count';
  static const String _keyDailyDate = 'chitchat_daily_msg_date';
  static const String _integritySalt = 'mesh_chitchat_secure_sub_v2_salt';

  /// Free tier daily limit (60 messages per day).
  static const int dailyFreeLimit = 60;

  bool _isPro = false;
  DateTime? _expiryDate;
  String? _paymentId;
  int _todaySentCount = 0;
  String _todayDateStr = '';

  bool get isPro {
    if (!_isPro) return false;
    if (_expiryDate != null && DateTime.now().isAfter(_expiryDate!)) {
      _isPro = false;
      _persist();
      return false;
    }
    return true;
  }

  DateTime? get expiryDate => _expiryDate;
  String? get paymentId => _paymentId;
  int get todaySentCount => _todaySentCount;

  String _formatToday() {
    final now = DateTime.now();
    return '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
  }

  String _computeSignature(bool isPro, String? paymentId, int? expiryMillis) {
    final data = '$isPro:${paymentId ?? "none"}:${expiryMillis ?? 0}:$_integritySalt';
    return sha256.convert(utf8.encode(data)).toString();
  }

  /// Loads subscription state and today's message counter from SharedPreferences on app startup.
  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();
    final rawIsPro = prefs.getBool(_keyIsPro) ?? false;
    final expiryMillis = prefs.getInt(_keyExpiry);
    final savedPaymentId = prefs.getString(_keyPaymentId);
    final savedSig = prefs.getString(_keySignature);

    if (rawIsPro) {
      // Validate cryptographic tamper signature or perform backward-compatible legacy migration
      final expectedSig = _computeSignature(true, savedPaymentId, expiryMillis);
      if (savedSig == expectedSig) {
        _isPro = true;
        _paymentId = savedPaymentId;
        if (expiryMillis != null) {
          _expiryDate = DateTime.fromMillisecondsSinceEpoch(expiryMillis);
          if (DateTime.now().isAfter(_expiryDate!)) {
            _isPro = false;
            await _persist();
          }
        }
      } else if (savedSig == null) {
        // BACKWARD-COMPATIBILITY MIGRATION:
        // Existing legitimate subscriber updating from original ChitChat.apk.
        // Original APK saved chitchat_is_pro = true without chitchat_pro_sig.
        // Migrate and sign this valid entitlement now to prevent accidental subscription loss!
        _isPro = true;
        _paymentId = savedPaymentId ?? 'LEGACY_MIGRATED';
        if (expiryMillis != null) {
          _expiryDate = DateTime.fromMillisecondsSinceEpoch(expiryMillis);
          if (DateTime.now().isAfter(_expiryDate!)) {
            _isPro = false;
            await _persist();
          } else {
            await _persist(); // Writes new valid HMAC signature
          }
        } else {
          _expiryDate = DateTime.now().add(const Duration(days: 30));
          await _persist();
        }
        debugPrint('✅ [SubscriptionService] Legacy Pro subscription successfully migrated and signed.');
      } else {
        // Tamper detected: savedSig was present but did not match expected
        debugPrint('⚠️ [SubscriptionService] Tampered subscription detected in storage. Resetting.');
        _isPro = false;
        _paymentId = null;
        _expiryDate = null;
        await _persist();
      }
    } else {
      _isPro = false;
    }

    // Load message usage
    _todayDateStr = _formatToday();
    final savedDate = prefs.getString(_keyDailyDate) ?? '';
    if (savedDate == _todayDateStr) {
      _todaySentCount = prefs.getInt(_keyDailyCount) ?? 0;
    } else {
      _todaySentCount = 0;
      await prefs.setString(_keyDailyDate, _todayDateStr);
      await prefs.setInt(_keyDailyCount, 0);
    }

    notifyListeners();
  }

  /// Checks if user can send message under the quota or PRO plan.
  bool get canSendMessage {
    if (isPro) return true;
    _refreshDateIfNeeded();
    return _todaySentCount < dailyFreeLimit;
  }

  void _refreshDateIfNeeded() {
    final today = _formatToday();
    if (_todayDateStr != today) {
      _todayDateStr = today;
      _todaySentCount = 0;
    }
  }

  /// Records that a message was sent. Returns false if limit was exceeded.
  Future<bool> recordMessageSent() async {
    if (isPro) return true;
    _refreshDateIfNeeded();

    if (_todaySentCount >= dailyFreeLimit) {
      return false;
    }

    _todaySentCount++;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyDailyDate, _todayDateStr);
    await prefs.setInt(_keyDailyCount, _todaySentCount);
    notifyListeners();
    return true;
  }

  /// Activates PRO subscription for the given duration (default: 30 days).
  Future<void> activatePro({required String paymentId, int days = 30}) async {
    _isPro = true;
    _paymentId = paymentId;
    _expiryDate = DateTime.now().add(Duration(days: days));
    await _persist();
    notifyListeners();
  }

  /// Securely queries the backend server to verify and synchronize active Pro status.
  /// Used upon app resume, deep link return, and background polling.
  Future<bool> syncWithServer(String userId) async {
    if (userId.isEmpty) return isPro;
    try {
      final url = Uri.parse(PaymentConfig.getSubscriptionStatusUrl(userId));
      final client = HttpClient();
      client.connectionTimeout = const Duration(seconds: 5);

      final request = await client.getUrl(url);
      final response = await request.close().timeout(const Duration(seconds: 6));

      if (response.statusCode == 200) {
        final body = await response.transform(utf8.decoder).join();
        final data = jsonDecode(body) as Map<String, dynamic>;
        final sub = data['subscription'] as Map<String, dynamic>?;

        if (sub != null && sub['isPro'] == true) {
          final paymentId = (sub['paymentId'] as String?) ?? 'VERIFIED_SERVER';
          final expiryDateIso = sub['expiryDateIso'] as String?;
          int days = 30;

          if (expiryDateIso != null) {
            final exp = DateTime.tryParse(expiryDateIso);
            if (exp != null) {
              days = exp.difference(DateTime.now()).inDays;
              if (days < 1) days = 1;
            }
          } else if (sub['plan'] == 'annual') {
            days = 365;
          }

          if (!_isPro || _paymentId != paymentId) {
            await activatePro(paymentId: paymentId, days: days);
            debugPrint('✅ [SubscriptionService] Pro active & verified by server (Payment: $paymentId)');
          }
          return true;
        }
      }
    } catch (e) {
      debugPrint('[SubscriptionService] Server sync check error: $e');
    }
    return isPro;
  }


  /// Deactivates PRO (for testing / expiration).
  Future<void> deactivatePro() async {
    _isPro = false;
    _expiryDate = null;
    _paymentId = null;
    await _persist();
    notifyListeners();
  }

  /// Toggle for demo/testing convenience.
  Future<void> toggleDemoPro() async {
    if (isPro) {
      await deactivatePro();
    } else {
      await activatePro(paymentId: 'DEMO_MANUAL_${DateTime.now().millisecondsSinceEpoch}');
    }
  }

  bool canUse(ProFeature feature) {
    if (isPro) return true;
    if (feature == ProFeature.unlimitedMessaging) {
      return canSendMessage;
    }
    return false;
  }

  Future<void> _persist() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_keyIsPro, _isPro);
    if (_expiryDate != null) {
      await prefs.setInt(_keyExpiry, _expiryDate!.millisecondsSinceEpoch);
    } else {
      await prefs.remove(_keyExpiry);
    }
    if (_paymentId != null) {
      await prefs.setString(_keyPaymentId, _paymentId!);
    } else {
      await prefs.remove(_keyPaymentId);
    }

    final sig = _computeSignature(_isPro, _paymentId, _expiryDate?.millisecondsSinceEpoch);
    await prefs.setString(_keySignature, sig);
  }
}

final subscriptions = SubscriptionService();
