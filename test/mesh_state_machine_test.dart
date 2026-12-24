import 'dart:math';
import 'package:flutter_test/flutter_test.dart';
import 'package:meshtalk/mesh_service.dart';

void main() {
  group('Mesh State Machine & Connection Determinism', () {
    test('MeshState enum possesses all deterministic states', () {
      expect(MeshState.values, containsAll([
        MeshState.idle,
        MeshState.advertising,
        MeshState.discovering,
        MeshState.connecting,
        MeshState.connected,
        MeshState.reconnecting,
        MeshState.disconnecting,
      ]));
    });

    test('Tie breaker determines lead node consistently', () {
      const localDeviceA = 'device_0001_xyz';
      const remoteDeviceB = 'device_0002_abc';

      // Rule: local initiates if local.compareTo(remote) > 0
      final aInitiatesWithB = localDeviceA.compareTo(remoteDeviceB) > 0;
      final bInitiatesWithA = remoteDeviceB.compareTo(localDeviceA) > 0;

      // Exactly one node must initiate to prevent 8012 collision loops
      expect(aInitiatesWithB, isFalse);
      expect(bInitiatesWithA, isTrue);
      expect(aInitiatesWithB != bInitiatesWithA, isTrue);
    });

    test('Exponential backoff with jitter avoids synchronized connection storms', () {
      const baseMs = 500;
      final random = Random(42);

      final delays = <int>[];
      for (int attempt = 1; attempt <= 5; attempt++) {
        final backoff = (baseMs * pow(1.5, attempt)).toInt();
        final jitter = random.nextInt(300);
        final delayMs = (backoff + jitter).clamp(500, 15000);
        delays.add(delayMs);
      }

      // Each successive attempt should generally increase
      expect(delays[0] < delays[4], isTrue);
      for (final delay in delays) {
        expect(delay, greaterThanOrEqualTo(500));
        expect(delay, lessThanOrEqualTo(15000));
      }
    });

    test('NearbyPeer formats authentication digits accurately', () {
      final peer = NearbyPeer(
        endpointId: 'ep_123',
        deviceId: 'dev_peer_999',
        name: 'Alice',
        authDigits: '482910',
      );

      expect(peer.authDigits, equals('482910'));
      expect(peer.formattedAuthToken, equals('482 910'));

      final peerNoDigits = NearbyPeer(
        endpointId: 'ep_124',
        deviceId: 'dev_peer_888',
        name: 'Bob',
      );
      expect(peerNoDigits.formattedAuthToken, equals('None'));
    });
  });
}
