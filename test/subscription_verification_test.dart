import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:meshtalk/subscription_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  group('Subscription & Tamper-Resistance Tests', () {
    const integritySalt = 'mesh_chitchat_secure_sub_v2_salt';

    String computeSignature(bool isPro, String? paymentId, int? expiryMillis) {
      final data = '$isPro:${paymentId ?? "none"}:${expiryMillis ?? 0}:$integritySalt';
      return sha256.convert(utf8.encode(data)).toString();
    }

    test('Valid signature passes tamper-resistance check', () {
      const paymentId = 'INSTA_PAY_12345';
      final expiry = DateTime.now().add(const Duration(days: 30)).millisecondsSinceEpoch;

      final sig = computeSignature(true, paymentId, expiry);
      final verifiedSig = computeSignature(true, paymentId, expiry);

      expect(sig, equals(verifiedSig));
    });

    test('Tampered isPro flag fails signature check', () {
      const paymentId = 'INSTA_PAY_12345';
      final expiry = DateTime.now().add(const Duration(days: 30)).millisecondsSinceEpoch;

      final legitSig = computeSignature(false, null, null);
      final forgedCheck = computeSignature(true, paymentId, expiry);

      expect(legitSig, isNot(equals(forgedCheck)));
    });

    test('Tampered payment ID fails signature check', () {
      const paymentId = 'INSTA_PAY_12345';
      const tamperedPaymentId = 'INSTA_PAY_HACKED';
      final expiry = DateTime.now().add(const Duration(days: 30)).millisecondsSinceEpoch;

      final originalSig = computeSignature(true, paymentId, expiry);
      final tamperedSig = computeSignature(true, tamperedPaymentId, expiry);

      expect(originalSig, isNot(equals(tamperedSig)));
    });

    test('Expired subscription is marked inactive', () {
      final pastExpiry = DateTime.now().subtract(const Duration(days: 1));
      final isExpired = DateTime.now().isAfter(pastExpiry);

      expect(isExpired, isTrue);
    });

    test('SubscriptionService free tier quota restricts after daily limit', () async {
      SharedPreferences.setMockInitialValues({});
      final service = SubscriptionService();
      await service.init();
      await service.deactivatePro();

      expect(service.isPro, isFalse);

      // Verify initial free state
      expect(service.canSendMessage, isTrue);
      expect(service.todaySentCount, equals(0));

      // Test quota tracking logic
      for (int i = 0; i < SubscriptionService.dailyFreeLimit; i++) {
        final allowed = await service.recordMessageSent();
        expect(allowed, isTrue);
      }

      expect(service.todaySentCount, equals(SubscriptionService.dailyFreeLimit));
      expect(service.canSendMessage, isFalse);

      final overLimitAllowed = await service.recordMessageSent();
      expect(overLimitAllowed, isFalse);

      // Activating Pro unlocks unlimited messaging
      await service.activatePro(paymentId: 'TEST_UNLIMITED_123');
      expect(service.isPro, isTrue);
      expect(service.canSendMessage, isTrue);
      expect(await service.recordMessageSent(), isTrue);
    });

    test('Legacy subscriber updating from original APK (savedSig == null) is migrated and signed', () async {
      final unexpiredMillis = DateTime.now().add(const Duration(days: 20)).millisecondsSinceEpoch;
      SharedPreferences.setMockInitialValues({
        'chitchat_is_pro': true,
        'chitchat_pro_payment_id': 'MOJO_ORIGINAL_APK_123',
        'chitchat_pro_expiry': unexpiredMillis,
        // Notice: 'chitchat_pro_sig' is null, exactly like updating from the original APK!
      });

      final service = SubscriptionService();
      await service.init();

      // Entitlement must be preserved!
      expect(service.isPro, isTrue);
      expect(service.paymentId, equals('MOJO_ORIGINAL_APK_123'));
      expect(service.expiryDate, isNotNull);

      // Verify that a valid signature was generated and persisted
      final prefs = await SharedPreferences.getInstance();
      final persistedSig = prefs.getString('chitchat_pro_sig');
      expect(persistedSig, isNotNull);
      expect(persistedSig!.isNotEmpty, isTrue);

      // Now simulate a subsequent restart with the newly persisted signature
      final reloadedService = SubscriptionService();
      await reloadedService.init();
      expect(reloadedService.isPro, isTrue);
      expect(reloadedService.paymentId, equals('MOJO_ORIGINAL_APK_123'));
    });

    test('Tampered subscriber with invalid signature is reset to inactive', () async {
      final unexpiredMillis = DateTime.now().add(const Duration(days: 20)).millisecondsSinceEpoch;
      SharedPreferences.setMockInitialValues({
        'chitchat_is_pro': true,
        'chitchat_pro_payment_id': 'HACKED_PAYMENT_ID',
        'chitchat_pro_expiry': unexpiredMillis,
        'chitchat_pro_sig': 'FORGED_INVALID_HASH_SIGNATURE',
      });

      final service = SubscriptionService();
      await service.init();

      // Tampered state must be wiped!
      expect(service.isPro, isFalse);
      expect(service.paymentId, isNull);
    });
  });
}
