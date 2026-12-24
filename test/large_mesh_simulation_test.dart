import 'dart:collection';
import 'dart:math';
import 'package:flutter_test/flutter_test.dart';
import 'package:meshtalk/models/presence_models.dart';

/// Simulated network packet in the large mesh simulator
class SimPacket {
  final String uid;
  final String type; // 'presence' or 'msg'
  final String from;
  final String to; // 'broadcast' or specific deviceId
  final dynamic payload;
  final int seq;
  int ttl;
  final int originTimestamp;
  final Set<String> visitedNodes;

  SimPacket({
    required this.uid,
    required this.type,
    required this.from,
    required this.to,
    required this.payload,
    required this.seq,
    required this.ttl,
    required this.originTimestamp,
    Set<String>? visited,
  }) : visitedNodes = visited ?? {from};

  SimPacket copyWithHop(int newTtl, String currentNode) {
    return SimPacket(
      uid: uid,
      type: type,
      from: from,
      to: to,
      payload: payload,
      seq: seq,
      ttl: newTtl,
      originTimestamp: originTimestamp,
      visited: Set<String>.from(visitedNodes)..add(currentNode),
    );
  }
}

/// Simulated Mesh Node representing an algorithm instance running on a phone
class SimMeshNode {
  final String deviceId;
  final String displayName;
  final int maxPhysicalLinks; // Bounded hardware budget (e.g., 5)

  // Direct physical radio links (neighborId -> latency/rssi)
  final Set<String> directNeighbors = {};

  // Logical presence roster: known multi-hop participants
  final Map<String, ParticipantPresence> participants = {};

  // Shortest hop distance routing table
  final Map<String, int> hopDistances = {};

  // Deduplication cache with LRU / bounded capacity (matching MeshService 5,000 cap)
  final LinkedHashSet<String> seenPacketUids = LinkedHashSet<String>();
  static const int maxSeenWindow = 5000;

  int sequenceNumber = 0;
  int messagesDelivered = 0;
  int duplicatePacketsDropped = 0;
  int presenceAnnouncementsProcessed = 0;

  SimMeshNode({
    required this.deviceId,
    required this.displayName,
    this.maxPhysicalLinks = 5,
  });

  /// Add a physical direct link (if budget allows)
  bool addPhysicalLink(String peerId) {
    if (directNeighbors.length >= maxPhysicalLinks) return false;
    directNeighbors.add(peerId);
    return true;
  }

  void removePhysicalLink(String peerId) {
    directNeighbors.remove(peerId);
  }

  /// Creates a room presence announcement packet
  SimPacket createPresencePacket({int ttl = 7}) {
    sequenceNumber++;
    final uid = 'pres_${deviceId}_$sequenceNumber';
    return SimPacket(
      uid: uid,
      type: 'presence',
      from: deviceId,
      to: 'broadcast',
      payload: {
        'deviceId': deviceId,
        'name': displayName,
        'seq': sequenceNumber,
        'epoch': 1,
      },
      seq: sequenceNumber,
      ttl: ttl,
      originTimestamp: DateTime.now().millisecondsSinceEpoch,
    );
  }

  /// Creates a text message packet
  SimPacket createMessagePacket({required String body, int ttl = 7}) {
    sequenceNumber++;
    final uid = 'msg_${deviceId}_$sequenceNumber';
    return SimPacket(
      uid: uid,
      type: 'msg',
      from: deviceId,
      to: 'broadcast',
      payload: {
        'text': body,
      },
      seq: sequenceNumber,
      ttl: ttl,
      originTimestamp: DateTime.now().millisecondsSinceEpoch,
    );
  }

  /// Process incoming packet.
  /// Returns a forward packet to schedule for relay (or null if dropped)
  SimPacket? receivePacket(SimPacket packet, String ingressNeighbor) {
    // 1. Deduplication check
    if (seenPacketUids.contains(packet.uid)) {
      duplicatePacketsDropped++;
      return null;
    }

    // Insert into bounded LRU cache
    seenPacketUids.add(packet.uid);
    if (seenPacketUids.length > maxSeenWindow) {
      seenPacketUids.remove(seenPacketUids.first);
    }

    // 2. Process payload according to packet type
    final hopsTraveled = packet.visitedNodes.length;
    if (packet.type == 'presence') {
      presenceAnnouncementsProcessed++;
      final data = packet.payload as Map<String, dynamic>;
      final senderId = data['deviceId'] as String;
      final senderName = data['name'] as String;

      // Update logical participant table
      final isDirect = directNeighbors.contains(senderId);
      participants[senderId] = ParticipantPresence(
        deviceId: senderId,
        displayName: senderName,
        category: isDirect ? PresenceCategory.direct : PresenceCategory.viaMesh,
        hopCount: isDirect ? 1 : hopsTraveled,
        lastSeenAt: DateTime.now(),
        sequence: packet.seq,
      );
      hopDistances[senderId] = hopsTraveled;
    } else if (packet.type == 'msg') {
      messagesDelivered++;
    }

    // 3. Forward packet if TTL > 1
    if (packet.ttl <= 1) {
      return null;
    }

    return packet.copyWithHop(packet.ttl - 1, deviceId);
  }

  /// Prunes stale presence older than threshold
  void pruneStalePresence(Duration maxAge) {
    final cutoff = DateTime.now().subtract(maxAge);
    participants.removeWhere((id, p) {
      if (id == deviceId) return false;
      return p.lastSeenAt.isBefore(cutoff);
    });
  }
}

/// In-process discrete event mesh network simulation engine
class MeshSimulationEngine {
  final Map<String, SimMeshNode> nodes = {};
  final Random rng;

  MeshSimulationEngine({int seed = 42}) : rng = Random(seed);

  void addNode(SimMeshNode node) {
    nodes[node.deviceId] = node;
  }

  /// Connect nodes into a realistic small-world clustered mesh graph with degree budget 4-5
  void buildScaleFreeClusteredTopology({int minDegree = 3, int maxDegree = 5}) {
    final nodeList = nodes.values.toList();
    final n = nodeList.length;
    if (n < 2) return;

    // 1. Guaranteed backbone ring
    for (int i = 0; i < n; i++) {
      final nextIdx = (i + 1) % n;
      _connectPair(nodeList[i], nodeList[nextIdx]);
    }

    // 2. Add clustered shortcuts (local cluster links within radio neighborhood)
    for (int i = 0; i < n; i++) {
      final localTarget = (i + 2 + rng.nextInt(min(8, n))) % n;
      _connectPair(nodeList[i], nodeList[localTarget]);
    }

    // 3. Add small-world bridging edges (simulating multi-radio bridges or overlapping cluster heads)
    for (int step = 0; step < n * 2; step++) {
      final i = rng.nextInt(n);
      final j = rng.nextInt(n);
      _connectPair(nodeList[i], nodeList[j]);
    }
  }

  void _connectPair(SimMeshNode a, SimMeshNode b) {
    if (a.deviceId == b.deviceId) return;
    if (a.directNeighbors.contains(b.deviceId)) return;
    if (a.directNeighbors.length < a.maxPhysicalLinks &&
        b.directNeighbors.length < b.maxPhysicalLinks) {
      a.addPhysicalLink(b.deviceId);
      b.addPhysicalLink(a.deviceId);
    }
  }

  /// Simulate gossip broadcast across the network with packet loss and relay jitter
  Map<String, dynamic> simulateBroadcast({
    required SimMeshNode origin,
    required SimPacket packet,
    double packetLossRate = 0.0,
    int maxQueueRounds = 30,
  }) {
    // Queue of (targetNodeId, ingressFromNodeId, packet)
    final queue = <Map<String, dynamic>>[];

    // Origin marks own packet as seen
    origin.seenPacketUids.add(packet.uid);

    // Initial transmission to origin's direct neighbors
    for (final neighborId in origin.directNeighbors) {
      queue.add({
        'target': neighborId,
        'ingress': origin.deviceId,
        'packet': packet.copyWithHop(packet.ttl, origin.deviceId),
      });
    }

    int totalRelayEvents = 0;
    int totalDroppedByLoss = 0;
    int rounds = 0;
    final reachedNodeIds = <String>{origin.deviceId};
    final hopDistribution = <int, int>{};

    while (queue.isNotEmpty && rounds < maxQueueRounds) {
      rounds++;
      final currentRoundItems = List<Map<String, dynamic>>.from(queue);
      queue.clear();

      for (final item in currentRoundItems) {
        totalRelayEvents++;
        final targetId = item['target'] as String;
        final ingressId = item['ingress'] as String;
        final pkt = item['packet'] as SimPacket;
        final targetNode = nodes[targetId];

        if (targetNode == null) continue;

        // Simulated radio channel packet loss
        if (packetLossRate > 0.0 && rng.nextDouble() < packetLossRate) {
          totalDroppedByLoss++;
          continue;
        }

        final fwd = targetNode.receivePacket(pkt, ingressId);
        if (targetNode.seenPacketUids.contains(pkt.uid)) {
          reachedNodeIds.add(targetId);
          final hops = pkt.visitedNodes.length;
          hopDistribution[hops] = (hopDistribution[hops] ?? 0) + 1;
        }

        // Enqueue forwarded packets for next transmission round
        if (fwd != null) {
          for (final nextNeighbor in targetNode.directNeighbors) {
            if (nextNeighbor != ingressId && !fwd.visitedNodes.contains(nextNeighbor)) {
              queue.add({
                'target': nextNeighbor,
                'ingress': targetId,
                'packet': fwd,
              });
            }
          }
        }
      }
    }

    final totalNodes = nodes.length;
    final deliveryRatio = reachedNodeIds.length / totalNodes;

    return {
      'totalNodes': totalNodes,
      'reachedNodes': reachedNodeIds.length,
      'deliveryRatio': deliveryRatio,
      'totalRelayEvents': totalRelayEvents,
      'totalDroppedByLoss': totalDroppedByLoss,
      'rounds': rounds,
      'hopDistribution': hopDistribution,
    };
  }

  /// Partition the network into two disconnected components
  void partitionNetwork(int splitIndex) {
    final nodeList = nodes.values.toList();
    for (int i = 0; i < splitIndex; i++) {
      for (int j = splitIndex; j < nodeList.length; j++) {
        nodeList[i].removePhysicalLink(nodeList[j].deviceId);
        nodeList[j].removePhysicalLink(nodeList[i].deviceId);
      }
    }
  }

  /// Bridge components back together (network partition merge)
  void bridgeComponents(int nodeAIdx, int nodeBIdx) {
    final nodeList = nodes.values.toList();
    if (nodeAIdx < nodeList.length && nodeBIdx < nodeList.length) {
      final a = nodeList[nodeAIdx];
      final b = nodeList[nodeBIdx];
      // Evict an existing neighbor if at hardware limit to accept the new bridging link
      if (a.directNeighbors.length >= a.maxPhysicalLinks && a.directNeighbors.isNotEmpty) {
        final evictId = a.directNeighbors.first;
        a.removePhysicalLink(evictId);
        nodes[evictId]?.removePhysicalLink(a.deviceId);
      }
      if (b.directNeighbors.length >= b.maxPhysicalLinks && b.directNeighbors.isNotEmpty) {
        final evictId = b.directNeighbors.first;
        b.removePhysicalLink(evictId);
        nodes[evictId]?.removePhysicalLink(b.deviceId);
      }
      a.addPhysicalLink(b.deviceId);
      b.addPhysicalLink(a.deviceId);
    }
  }
}

void main() {
  group('Track 2: In-Process Large Mesh Algorithm Simulations', () {
    // -------------------------------------------------------------
    // Test 1: 100 Nodes Scale
    // -------------------------------------------------------------
    test('Scale 100 Nodes: Multi-hop presence propagation, convergence, and partition recovery', () {
      final sim = MeshSimulationEngine(seed: 101);
      final nodes = List.generate(
        100,
        (i) => SimMeshNode(
          deviceId: 'node_100_${i.toString().padLeft(3, '0')}',
          displayName: 'Participant $i',
          maxPhysicalLinks: 5,
        ),
      );

      for (final n in nodes) {
        sim.addNode(n);
      }

      // Build clustered mesh topology with max 5 direct links per node
      sim.buildScaleFreeClusteredTopology(minDegree: 3, maxDegree: 5);

      // Verify physical constraint: no node exceeds 5 direct neighbors
      for (final n in nodes) {
        expect(n.directNeighbors.length, lessThanOrEqualTo(5));
        expect(n.directNeighbors.isNotEmpty, isTrue);
      }

      // Step 1: Node 0 announces presence
      final origin = nodes[0];
      final presencePkt = origin.createPresencePacket(ttl: 7);
      final presStats = sim.simulateBroadcast(
        origin: origin,
        packet: presencePkt,
        packetLossRate: 0.02, // 2% realistic packet loss
      );

      // Verify high delivery ratio (>90% reached despite 2% loss in 7-hop radius)
      expect(presStats['deliveryRatio'], greaterThan(0.90));
      // Verify origin has at most 5 physical neighbors, but logical reach is >90 nodes
      expect(origin.directNeighbors.length, lessThanOrEqualTo(5));

      // Step 2: Message broadcast from a remote node
      final remoteNode = nodes[50];
      final msgPkt = remoteNode.createMessagePacket(body: 'Hello 100-Node Mesh', ttl: 7);
      final msgStats = sim.simulateBroadcast(
        origin: remoteNode,
        packet: msgPkt,
        packetLossRate: 0.02,
      );
      expect(msgStats['deliveryRatio'], greaterThan(0.90));

      // Step 3: Network partition split (Nodes 0-49 separated from Nodes 50-99)
      sim.partitionNetwork(50);

      // Broadcast from Node 0 after partition
      final partitionedPkt = origin.createPresencePacket(ttl: 7);
      final partStats = sim.simulateBroadcast(
        origin: origin,
        packet: partitionedPkt,
      );

      // Nodes 50-99 should NOT receive Node 0's update across the partition
      expect(partStats['reachedNodes'], lessThanOrEqualTo(50));

      // Step 4: Stale presence aging
      // Simulate passage of time (>90s)
      for (final n in nodes.sublist(50)) {
        n.pruneStalePresence(const Duration(seconds: 0)); // Instant prune for simulation
      }
      // Node 0 presence should now be pruned in partitioned component
      expect(nodes[75].participants.containsKey(origin.deviceId), isFalse);

      // Step 5: Partition merge via bridge links
      sim.bridgeComponents(25, 75);
      final bridgeNode = nodes[25];
      final healPkt = bridgeNode.createPresencePacket(ttl: 7);
      final healStats = sim.simulateBroadcast(
        origin: bridgeNode,
        packet: healPkt,
      );
      expect(healStats['reachedNodes'], greaterThan(75));
    });

    // -------------------------------------------------------------
    // Test 2: 1,000 Nodes Scale
    // -------------------------------------------------------------
    test('Scale 1,000 Nodes: Direct link budgets, hop distribution, and deduplication stability', () {
      final sim = MeshSimulationEngine(seed: 202);
      final nodes = List.generate(
        1000,
        (i) => SimMeshNode(
          deviceId: 'node_1k_${i.toString().padLeft(4, '0')}',
          displayName: 'Member $i',
          maxPhysicalLinks: 5,
        ),
      );

      for (final n in nodes) {
        sim.addNode(n);
      }

      sim.buildScaleFreeClusteredTopology(minDegree: 3, maxDegree: 5);

      // Confirm physical link budget is strictly bounded to hardware limit (5)
      for (final n in nodes) {
        expect(n.directNeighbors.length, lessThanOrEqualTo(5));
      }

      // Node 500 initiates a mesh-wide room announcement
      final origin = nodes[500];
      final pkt = origin.createPresencePacket(ttl: 8);
      final stats = sim.simulateBroadcast(
        origin: origin,
        packet: pkt,
        packetLossRate: 0.03, // 3% channel loss
        maxQueueRounds: 15,
      );

      // Verify wide reach across multi-hop paths
      final reachedCount = stats['reachedNodes'] as int;
      final deliveryRatio = stats['deliveryRatio'] as double;
      expect(reachedCount, greaterThan(850));
      expect(deliveryRatio, greaterThan(0.85));

      // Verify hop distribution: packets span multiple hops (1, 2, 3, 4, 5, 6, 7)
      final hopDist = stats['hopDistribution'] as Map<int, int>;
      expect(hopDist.keys.length, greaterThanOrEqualTo(4));

      // Verify deduplication: duplicate drops prevent infinite forwarding loops
      int totalDuplicatesDropped = 0;
      for (final n in nodes) {
        totalDuplicatesDropped += n.duplicatePacketsDropped;
        expect(n.seenPacketUids.length, lessThanOrEqualTo(SimMeshNode.maxSeenWindow));
      }
      expect(totalDuplicatesDropped, greaterThan(1000));
    });

    // -------------------------------------------------------------
    // Test 3: 5,000 Nodes Scale
    // -------------------------------------------------------------
    test('Scale 5,000 Nodes: Memory bounded LRU deduplication, high packet load, and fast search indexing', () {
      final nodes = List.generate(
        5000,
        (i) => SimMeshNode(
          deviceId: 'node_5k_${i.toString().padLeft(5, '0')}',
          displayName: 'User $i',
          maxPhysicalLinks: 5,
        ),
      );

      // Verify memory-bounded LRU deduplication window (5,000 entries max)
      final testNode = nodes[0];
      for (int p = 0; p < 7500; p++) {
        final mockPkt = SimPacket(
          uid: 'load_pkt_$p',
          type: 'msg',
          from: 'remote_sender',
          to: 'broadcast',
          payload: {'msg': 'p$p'},
          seq: p,
          ttl: 3,
          originTimestamp: 1000 + p,
        );
        testNode.receivePacket(mockPkt, 'dummy_ingress');
      }

      // Memory constraint: seen cache must NEVER exceed maxSeenWindow (5,000)
      expect(testNode.seenPacketUids.length, equals(SimMeshNode.maxSeenWindow));
      // Oldest entry (0) must have been evicted by LRU
      expect(testNode.seenPacketUids.contains('load_pkt_0'), isFalse);
      // Newest entry (7499) must be retained
      expect(testNode.seenPacketUids.contains('load_pkt_7499'), isTrue);

      // Fast roster search verification on 5,000 participants
      final roster = <String, ParticipantPresence>{};
      for (int i = 0; i < 5000; i++) {
        roster['node_5k_$i'] = ParticipantPresence(
          deviceId: 'node_5k_$i',
          displayName: 'Participant $i',
          category: i < 5 ? PresenceCategory.direct : PresenceCategory.viaMesh,
          hopCount: i < 5 ? 1 : 3,
          lastSeenAt: DateTime.now(),
          sequence: 1,
        );
      }

      final stopwatch = Stopwatch()..start();
      // Simulate real-time UI search queries over 5,000 entries
      const query = '499';
      final searchResults = roster.values.where((p) {
        return p.displayName.toLowerCase().contains(query) ||
               p.deviceId.toLowerCase().contains(query);
      }).toList();
      stopwatch.stop();

      // UI search across 5,000 entries must complete within 25 milliseconds
      expect(stopwatch.elapsedMilliseconds, lessThan(25));
      expect(searchResults.isNotEmpty, isTrue);
    });

    // -------------------------------------------------------------
    // Test 4: Truthful presence categorization & metric decoupling
    // -------------------------------------------------------------
    test('Direct neighbor count does NOT equal total room membership', () {
      final node = SimMeshNode(deviceId: 'host_node', displayName: 'Host', maxPhysicalLinks: 5);

      // Node has only 3 direct Bluetooth radio connections
      node.addPhysicalLink('peer_1');
      node.addPhysicalLink('peer_2');
      node.addPhysicalLink('peer_3');

      // But via mesh gossip, node learns about 250 participants
      for (int i = 1; i <= 250; i++) {
        final id = 'remote_peer_$i';
        final isDirect = i <= 3;
        node.participants[id] = ParticipantPresence(
          deviceId: id,
          displayName: 'Remote User $i',
          category: isDirect ? PresenceCategory.direct : PresenceCategory.viaMesh,
          hopCount: isDirect ? 1 : (2 + (i % 4)),
          lastSeenAt: DateTime.now(),
          sequence: 1,
        );
      }

      // Truthful assertion: physical connection count is 3, NOT 250
      expect(node.directNeighbors.length, equals(3));
      // Truthful assertion: logical reachable room count is 250
      expect(node.participants.length, equals(250));

      final directCount = node.participants.values.where((p) => p.isDirect).length;
      final meshCount = node.participants.values.where((p) => p.isViaMesh).length;

      expect(directCount, equals(3));
      expect(meshCount, equals(247));
    });
  });
}
