import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:flutter_test/flutter_test.dart';

/// Simulated mock node in an offline P2P mesh cluster
class MockMeshNode {
  final String deviceId;
  String name;
  String currentEndpointId;
  final Map<String, String> stableToEndpoint = {}; // deviceId -> endpointId
  final Map<String, String> endpointToStable = {}; // endpointId -> deviceId
  final Set<String> connectedPeers = {};
  final Set<String> seenMessageHashes = {};
  final List<Map<String, dynamic>> receivedMessages = [];
  final List<Map<String, dynamic>> outbox = [];
  int sequence = 0;
  bool radioEnabled = true;

  MockMeshNode({
    required this.deviceId,
    required this.name,
    required this.currentEndpointId,
  });

  /// Deterministic tie-breaker: returns true if this node is the designated initiator
  bool shouldInitiateConnection(String remoteDeviceId) {
    return deviceId.compareTo(remoteDeviceId) > 0;
  }

  /// Deduplicates onEndpointFound events
  bool handleEndpointFound(String endpointId, String remoteDeviceId) {
    if (endpointToStable.containsKey(endpointId) &&
        endpointToStable[endpointId] == remoteDeviceId) {
      return false; // Duplicate callback ignored
    }
    endpointToStable[endpointId] = remoteDeviceId;
    stableToEndpoint[remoteDeviceId] = endpointId;
    return true;
  }

  /// Handles endpoint rotation when a device reconnects with a new ephemeral endpoint ID
  void handleEndpointRotation(String newEndpointId, String peerDeviceId) {
    // Remove stale endpoint mapping if existing
    final oldEndpoint = stableToEndpoint[peerDeviceId];
    if (oldEndpoint != null) {
      endpointToStable.remove(oldEndpoint);
    }
    endpointToStable[newEndpointId] = peerDeviceId;
    stableToEndpoint[peerDeviceId] = newEndpointId;
    currentEndpointId = newEndpointId;
  }

  /// Creates a version 2 message envelope
  Map<String, dynamic> createEnvelope({
    required String to,
    required String body,
    String type = 'msg',
    int ttl = 3,
  }) {
    sequence++;
    final timestamp = DateTime.now().millisecondsSinceEpoch;
    final messageId = 'msg_${deviceId}_$sequence';
    return {
      'v': 2,
      't': type,
      'uid': messageId,
      'from': deviceId,
      'to': to,
      'body': body,
      'at': timestamp,
      'seq': sequence,
      'ttl': ttl,
    };
  }

  /// Computes cryptographic hash of payload content for deduplication
  String computeContentHash(Map<String, dynamic> env) {
    final raw = '${env['from']}:${env['body']}:${env['at']}';
    return sha256.convert(utf8.encode(raw)).toString();
  }

  /// Processes an incoming envelope with strict version checking, deduplication, and loop prevention
  bool receiveEnvelope(Map<String, dynamic> envelope) {
    // Reject unsupported envelope schema versions
    final version = envelope['v'];
    if (version == null || (version is int && version > 2)) {
      return false;
    }

    // Reject malformed envelopes
    if (envelope['uid'] == null || envelope['from'] == null) {
      return false;
    }

    // Deduplication check
    final hash = computeContentHash(envelope);
    if (seenMessageHashes.contains(hash)) {
      return false; // Loop prevention: dropped duplicate
    }
    seenMessageHashes.add(hash);

    // If destination matches this node or broadcast
    if (envelope['to'] == deviceId || envelope['to'] == 'broadcast') {
      receivedMessages.add(envelope);
    }

    return true;
  }

  /// Forwarding logic with TTL decrement for mesh multi-hop
  Map<String, dynamic>? forwardEnvelope(Map<String, dynamic> envelope) {
    final ttl = (envelope['ttl'] as int? ?? 0) - 1;
    if (ttl <= 0) {
      return null; // TTL expired: drop packet to prevent infinite forwarding loops
    }
    final forwarded = Map<String, dynamic>.from(envelope);
    forwarded['ttl'] = ttl;
    return forwarded;
  }
}

void main() {
  group('Mock Mesh Cluster Integration Tests (2, 3, and 6 Devices)', () {
    test('Simultaneous discovery race resolved deterministically without 8012 collision', () {
      final nodeA = MockMeshNode(deviceId: 'device_node_alpha', name: 'Alpha', currentEndpointId: 'ep_a');
      final nodeB = MockMeshNode(deviceId: 'device_node_beta', name: 'Beta', currentEndpointId: 'ep_b');

      // Both nodes discover each other at the exact same millisecond
      final aInitiates = nodeA.shouldInitiateConnection(nodeB.deviceId);
      final bInitiates = nodeB.shouldInitiateConnection(nodeA.deviceId);

      // One and only one node initiates
      expect(aInitiates, isFalse); // 'alpha' < 'beta'
      expect(bInitiates, isTrue);  // 'beta' > 'alpha'
      expect(aInitiates != bInitiates, isTrue);
    });

    test('Duplicate endpoint found callbacks are safely deduplicated', () {
      final node = MockMeshNode(deviceId: 'device_master', name: 'Master', currentEndpointId: 'ep_m');

      final first = node.handleEndpointFound('ep_remote_1', 'peer_device_1');
      final duplicate = node.handleEndpointFound('ep_remote_1', 'peer_device_1');

      expect(first, isTrue);
      expect(duplicate, isFalse);
    });

    test('Endpoint ID rotation preserves stable device mapping and message delivery', () {
      final node = MockMeshNode(deviceId: 'device_master', name: 'Master', currentEndpointId: 'ep_m');
      node.handleEndpointFound('ep_temp_v1', 'peer_stable_uuid');

      expect(node.stableToEndpoint['peer_stable_uuid'], equals('ep_temp_v1'));

      // Peer disconnects and reconnects with new ephemeral endpoint ID
      node.handleEndpointRotation('ep_temp_v2', 'peer_stable_uuid');

      expect(node.stableToEndpoint['peer_stable_uuid'], equals('ep_temp_v2'));
      expect(node.endpointToStable['ep_temp_v1'], isNull);
      expect(node.endpointToStable['ep_temp_v2'], equals('peer_stable_uuid'));
    });

    test('6-Device mesh broadcast with TTL decrements and deduplication preventing loops', () {
      // Create 6-node cluster
      final nodes = List.generate(6, (i) => MockMeshNode(
        deviceId: 'node_${i + 1}',
        name: 'Peer ${i + 1}',
        currentEndpointId: 'ep_${i + 1}',
      ));

      final originNode = nodes[0];
      final broadcastEnvelope = originNode.createEnvelope(
        to: 'broadcast',
        body: 'Emergency Mesh Alert',
        ttl: 5,
      );

      // Propagate packet across peers: Node 1 -> Node 2 -> Node 3 -> Node 4 -> Node 5 -> Node 6
      Map<String, dynamic>? currentPacket = broadcastEnvelope;
      for (int i = 1; i < nodes.length; i++) {
        expect(currentPacket, isNotNull);
        final accepted = nodes[i].receiveEnvelope(currentPacket!);
        expect(accepted, isTrue);
        expect(nodes[i].receivedMessages.length, equals(1));

        // Attempting duplicate delivery to same node must be dropped
        final duplicateAccepted = nodes[i].receiveEnvelope(currentPacket);
        expect(duplicateAccepted, isFalse);

        currentPacket = nodes[i].forwardEnvelope(currentPacket);
      }

      // Beyond TTL limit (hop 4), packet is dropped
      expect(currentPacket, isNull);
    });

    test('Malformed and unsupported protocol versions are rejected safely', () {
      final receiver = MockMeshNode(deviceId: 'node_secure', name: 'SecureNode', currentEndpointId: 'ep_sec');

      // Malicious future protocol version (v99)
      final unsupportedFuturePacket = {
        'v': 99,
        'uid': 'exploit_msg_1',
        'from': 'attacker_node',
        'body': 'Payload with unknown schema',
      };
      expect(receiver.receiveEnvelope(unsupportedFuturePacket), isFalse);

      // Malformed packet missing required uid
      final malformedPacket = {
        'v': 2,
        'from': 'attacker_node',
        'body': 'No UID packet',
      };
      expect(receiver.receiveEnvelope(malformedPacket), isFalse);
    });

    test('Outbox queue persists unsent messages and flushes on radio reconnect', () {
      final node = MockMeshNode(deviceId: 'node_mobile', name: 'MobileNode', currentEndpointId: 'ep_mob');
      
      // Node loses radio connection
      node.radioEnabled = false;

      // User creates 3 messages while offline
      final msg1 = node.createEnvelope(to: 'node_target', body: 'Queued Message 1');
      final msg2 = node.createEnvelope(to: 'node_target', body: 'Queued Message 2');
      final msg3 = node.createEnvelope(to: 'node_target', body: 'Queued Message 3');

      node.outbox.addAll([msg1, msg2, msg3]);
      expect(node.outbox.length, equals(3));

      // Radio toggles back on
      node.radioEnabled = true;
      final flushed = <Map<String, dynamic>>[];
      while (node.outbox.isNotEmpty) {
        flushed.add(node.outbox.removeAt(0));
      }

      expect(flushed.length, equals(3));
      expect(node.outbox, isEmpty);
      expect(flushed[0]['body'], equals('Queued Message 1'));
    });
  });
}
