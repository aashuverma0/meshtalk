/// Presence categories representing how a logical participant is reached.
enum PresenceCategory {
  /// Directly connected or heard over physical radio (Bluetooth / Wi-Fi Direct).
  direct,

  /// Reached via multi-hop mesh gossip relay (1..7 hops away).
  viaMesh,

  /// Reached via optional internet relay / gateway.
  onlineRelay,

  /// Temporarily disconnected; within reconnection grace period.
  reconnecting,

  /// Historic / offline participant recorded in local database.
  lastSeen,
}

/// Truthful representation of a logical participant in ChitChat/MeshTalk.
///
/// Decouples logical participants from physical direct radio links.
class ParticipantPresence {
  final String deviceId;
  String displayName;
  PresenceCategory category;
  int hopCount;
  int? rssi; // Only non-null for direct physical radio observations!
  DateTime lastSeenAt;
  String? nextHopEndpoint;
  bool authVerified;
  int sequence;
  String? geohash;

  ParticipantPresence({
    required this.deviceId,
    required this.displayName,
    this.category = PresenceCategory.viaMesh,
    this.hopCount = 1,
    this.rssi,
    required this.lastSeenAt,
    this.nextHopEndpoint,
    this.authVerified = false,
    this.sequence = 0,
    this.geohash,
  });

  /// Whether this participant is a direct physical radio neighbor.
  bool get isDirect => category == PresenceCategory.direct;

  /// Whether this participant is reached via multi-hop mesh gossip.
  bool get isViaMesh => category == PresenceCategory.viaMesh;

  /// Whether the participant was heard from within the active freshness window (e.g., 90 seconds).
  bool get isReachable =>
      category == PresenceCategory.direct ||
      category == PresenceCategory.viaMesh ||
      category == PresenceCategory.onlineRelay;

  /// Formats category name for UI display.
  String get categoryLabel {
    switch (category) {
      case PresenceCategory.direct:
        return 'Direct';
      case PresenceCategory.viaMesh:
        return '$hopCount ${hopCount == 1 ? "hop" : "hops"}';
      case PresenceCategory.onlineRelay:
        return 'Relay';
      case PresenceCategory.reconnecting:
        return 'Reconnecting';
      case PresenceCategory.lastSeen:
        return 'Offline';
    }
  }

  ParticipantPresence copyWith({
    String? displayName,
    PresenceCategory? category,
    int? hopCount,
    int? rssi,
    DateTime? lastSeenAt,
    String? nextHopEndpoint,
    bool? authVerified,
    int? sequence,
    String? geohash,
  }) {
    return ParticipantPresence(
      deviceId: deviceId,
      displayName: displayName ?? this.displayName,
      category: category ?? this.category,
      hopCount: hopCount ?? this.hopCount,
      rssi: rssi ?? this.rssi,
      lastSeenAt: lastSeenAt ?? this.lastSeenAt,
      nextHopEndpoint: nextHopEndpoint ?? this.nextHopEndpoint,
      authVerified: authVerified ?? this.authVerified,
      sequence: sequence ?? this.sequence,
      geohash: geohash ?? this.geohash,
    );
  }
}

/// Routing entry for forwarding packets to remote mesh participants.
class RouteInfo {
  final String targetDeviceId;
  final String nextHopEndpoint;
  final int hopCount;
  final DateTime updatedAt;
  final DateTime expiresAt;

  RouteInfo({
    required this.targetDeviceId,
    required this.nextHopEndpoint,
    required this.hopCount,
    required this.updatedAt,
    required this.expiresAt,
  });

  bool get isExpired => DateTime.now().isAfter(expiresAt);
}
