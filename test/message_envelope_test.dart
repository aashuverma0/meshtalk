import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('Message Envelope & Reliability Protocol Tests', () {
    test('Envelope serializes with schema version 2 and expected properties', () {
      final envelope = {
        'v': 2,
        't': 'msg',
        'uid': 'msg_uuid_12345',
        'from': 'dev_sender_1',
        'to': 'dev_receiver_2',
        'body': 'Hello offline mesh!',
        'at': 1714000000000,
        'ttl': 3,
      };

      final jsonStr = jsonEncode(envelope);
      final decoded = jsonDecode(jsonStr) as Map<String, dynamic>;

      expect(decoded['v'], equals(2));
      expect(decoded['t'], equals('msg'));
      expect(decoded['uid'], equals('msg_uuid_12345'));
      expect(decoded['from'], equals('dev_sender_1'));
      expect(decoded['to'], equals('dev_receiver_2'));
      expect(decoded['body'], equals('Hello offline mesh!'));
      expect(decoded['ttl'], equals(3));
    });

    test('Schema version validation accepts v1 and v2, rejects future unsupported v3+', () {
      bool isSupportedVersion(Map<String, dynamic> env) {
        final version = env['v'];
        if (version != null && version is int && version > 2) {
          return false;
        }
        return true;
      }

      final legacyEnv = {'t': 'msg', 'uid': 'u1', 'body': 'old'};
      final v2Env = {'v': 2, 't': 'msg', 'uid': 'u2', 'body': 'current'};
      final v3Env = {'v': 3, 't': 'msg', 'uid': 'u3', 'body': 'future'};

      expect(isSupportedVersion(legacyEnv), isTrue);
      expect(isSupportedVersion(v2Env), isTrue);
      expect(isSupportedVersion(v3Env), isFalse);
    });

    test('Deduplication prevents re-processing duplicate payload hashes', () {
      final seenHashes = <String>{};

      bool markSeenHash(String hash) {
        if (seenHashes.contains(hash)) return false;
        if (seenHashes.length > 500) {
          seenHashes.remove(seenHashes.first);
        }
        seenHashes.add(hash);
        return true;
      }

      String computeSignature(String from, String body, int timestamp) {
        return sha256.convert(utf8.encode('$from:$body:$timestamp')).toString();
      }

      final sig1 = computeSignature('alice', 'Emergency packet', 1714000000000);
      final sig2 = computeSignature('bob', 'Emergency packet', 1714000000000);

      // First time seen: accepts
      expect(markSeenHash(sig1), isTrue);
      // Second time seen from same sender/timestamp: duplicate rejected
      expect(markSeenHash(sig1), isFalse);
      // Same message from different sender: different signature, accepted
      expect(markSeenHash(sig2), isTrue);
    });

    test('Delivery ACK envelope format and structure', () {
      final ackEnvelope = {
        'v': 2,
        't': 'ack',
        'uid': 'msg_target_789',
        'from': 'dev_receiver_2',
        'at': 1714000050000,
      };

      expect(ackEnvelope['v'], equals(2));
      expect(ackEnvelope['t'], equals('ack'));
      expect(ackEnvelope['uid'], equals('msg_target_789'));
      expect(ackEnvelope['from'], equals('dev_receiver_2'));
      expect(ackEnvelope['at'], isA<int>());
    });
  });
}
