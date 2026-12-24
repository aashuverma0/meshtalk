import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:nearby_connections/nearby_connections.dart';
import 'package:path_provider/path_provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'background.dart';
import 'crypto_box.dart';
import 'db.dart';
import 'fast_transfer.dart';
import 'media_store.dart';
import 'notify.dart';
import 'radio_status.dart';
import 'walkie.dart';
import 'theme.dart';
import 'models/presence_models.dart';
export 'models/presence_models.dart';

/// Must be identical on every device, and unique enough that another app's
/// Nearby traffic never collides with ours.
const String kServiceId = 'com.meshtalk.offline.chat';

/// How many hops a message may travel before the mesh stops passing it on.
/// 7 hops provides wide multi-hop reach with gossip loop prevention.
const int kMaxHops = 7;

/// Deterministic connection states for MeshService.
enum MeshState {
  idle,
  discovering,
  advertising,
  connecting,
  connected,
  disconnecting,
  reconnecting,
}

/// Per-endpoint/per-identity state machine for deterministic connection lifecycle.
enum PeerConnectionState {
  discovered,
  requesting,
  authenticating,
  connected,
  backoff,
  disconnected,
}

/// A device we can see right now.
class NearbyPeer {
  /// Every endpoint id Nearby has used for this phone, newest last.
  final List<String> endpoints;

  /// Where to send right now: the endpoint the link actually came up on.
  String endpointId;

  final String deviceId; // stable, survives reinstall on their side
  final String name;

  /// Deterministic connection state for this peer candidate.
  PeerConnectionState state;

  int attempts; // how many times we have tried to open a link
  DateTime seenAt;

  /// When the last attempt went out, so retries can space themselves.
  DateTime? lastTry;

  /// Since when this phone has been visible but not connected.
  DateTime unconnectedSince = DateTime.now();

  /// When the current handshake began.
  DateTime? connectingSince;

  /// Cryptographic authentication digits / token reported during handshake.
  String? authDigits;

  /// Monotonic session generation to ignore stale callbacks from superseded attempts.
  int generation;

  /// Active retry timer for this peer (cancelled immediately upon connection).
  Timer? retryTimer;

  NearbyPeer({
    required this.endpointId,
    required this.deviceId,
    required this.name,
    this.state = PeerConnectionState.discovered,
    bool? connected,
    bool? connecting,
    this.attempts = 0,
    this.authDigits,
    this.generation = 0,
  })  : endpoints = [endpointId],
        seenAt = DateTime.now() {
    if (connected == true) state = PeerConnectionState.connected;
    if (connecting == true) state = PeerConnectionState.requesting;
  }

  bool get connected => state == PeerConnectionState.connected;
  set connected(bool val) {
    if (val) {
      state = PeerConnectionState.connected;
    } else if (state == PeerConnectionState.connected) {
      state = PeerConnectionState.disconnected;
    }
  }

  bool get connecting =>
      state == PeerConnectionState.requesting ||
      state == PeerConnectionState.authenticating;
  set connecting(bool val) {
    if (val) {
      if (state != PeerConnectionState.authenticating) {
        state = PeerConnectionState.requesting;
      }
    } else if (connecting) {
      state = PeerConnectionState.disconnected;
    }
  }

  /// Formats the raw authentication token / digits nicely (e.g. "482 910") for UI verification.
  String get formattedAuthToken {
    final digits = authDigits;
    if (digits == null || digits.isEmpty) return 'None';
    if (digits.length == 6) {
      return '${digits.substring(0, 3)} ${digits.substring(3)}';
    }
    return digits;
  }

  /// Records another id Nearby is using for this phone.
  void addEndpoint(String id) {
    if (!endpoints.contains(id)) endpoints.add(id);
    // Until a link is up, the newest id is the best guess for reaching them.
    if (!connected) endpointId = id;
  }

  bool knows(String id) => endpoints.contains(id);

  /// Called when a link comes up on a particular id: that is now the live one.
  void linkedOn(String id) {
    addEndpoint(id);
    endpointId = id;
  }
}

/// A file on its way in.
///
/// What a file *is* and what a file *contains* arrive as two separate payloads,
/// and Nearby promises no order between them. So each half records itself here
/// and whichever lands last does the saving — otherwise a photo that outruns
/// its own description gets stored as a nameless blob nobody can open.
class _Incoming {
  String? name;
  String kind = 'file';
  int? durationMs;
  bool private = false;
  String? peerDeviceId;
  String? peerName;

  /// Set when the file belongs to a group thread.
  String? groupId;

  /// Set when the describing envelope has been seen.
  bool announced = false;

  /// Where Nearby parked the bytes: a content:// uri on Android 11+, a real
  /// path below that.
  String? source;

  /// Set when the bytes have all arrived.
  bool complete = false;

  bool get ready => announced && complete;
}

/// Live progress for one file being sent or received.
class FileProgress {
  final int payloadId;
  final String peerId;

  /// Not final: an incoming file often starts moving before its name arrives.
  String fileName;
  int moved;
  int total;
  String state; // running, done, failed

  /// True when this is going over a direct socket rather than through Nearby.
  final bool fast;

  /// Set once the transfer starts, so a real speed can be shown.
  final Stopwatch _clock = Stopwatch()..start();

  FileProgress({
    required this.payloadId,
    required this.peerId,
    required this.fileName,
    this.moved = 0,
    this.total = 1,
    this.state = 'running',
    this.fast = false,
  });

  double get fraction => total == 0 ? 0 : (moved / total).clamp(0.0, 1.0);

  void rename(String? newName) {
    if (newName != null && newName.isNotEmpty) fileName = newName;
  }

  double get bytesPerSecond {
    final ms = _clock.elapsedMilliseconds;
    return ms == 0 ? 0 : moved * 1000 / ms;
  }

  void stopClock() => _clock.stop();
}

/// When a message was written, according to whoever wrote it.
///
/// Sorting by arrival looks right with two people and wrong with ten: a message
/// that came the long way round, through somebody else's phone, lands after
/// newer ones and jumps to the bottom of the thread. Clocks between phones
/// disagree a little, so anything wildly out of step is treated as a bad clock
/// and replaced with now.
DateTime _writtenAt(Object? raw) {
  if (raw is! int) return DateTime.now();

  final claimed = DateTime.fromMillisecondsSinceEpoch(raw);
  final drift = claimed.difference(DateTime.now()).abs();
  return drift > const Duration(hours: 6) ? DateTime.now() : claimed;
}

/// Everything the app knows about the world around it.
///
/// The rule this class follows: the user never connects to anybody. Turning
/// Bluetooth on is the whole interaction. We advertise and scan continuously,
/// accept every chitchat device we meet, and keep retrying in the background,
/// so by the time someone looks at the screen they are already in the room.
///
/// Nearby Connections does the radio part: it advertises over both Bluetooth
/// and Wi-Fi, negotiates whichever is faster, encrypts the link, and reconnects
/// on its own. This class turns that into a single shared room, and passes
/// messages along for phones that cannot hear each other directly.
class MeshService extends ChangeNotifier {
  final _nearby = Nearby();
  final _random = Random.secure();

  String deviceId = '';
  /// Empty until the person says who they are.
  ///
  /// There is deliberately no default. A shared default is worse than none at
  /// all: put six phones in a room and every one of them is "My phone", so
  /// nobody can tell who said what.
  String displayName = '';
  bool get hasName => displayName.trim().isNotEmpty;
  bool running = false;
  String? statusLine;

  /// `null` means Android has not reported the initial state yet. Wi-Fi is not
  /// required (Nearby can fall back to Bluetooth), but showing it makes a slow
  /// mesh connection understandable instead of mysterious.
  bool? bluetoothEnabled;
  bool? wifiEnabled;
  StreamSubscription<({bool bluetooth, bool wifi})>? _radioSubscription;

  /// Set when the user pressed Stop themselves. Stops the watchdog from
  /// helpfully turning everything back on behind their back.
  bool _userStopped = false;

  /// Guards against two starts racing — main() fires one, the gate may too.
  bool _starting = false;

  /// Live peers, keyed by their stable deviceId — one phone, one entry, always.
  final Map<String, NearbyPeer> peers = {};

  /// Logical participants in the mesh room, keyed by stable deviceId.
  final Map<String, ParticipantPresence> participants = {};

  /// Mesh route table: next hop endpoint and hop count for reachable participants.
  final Map<String, RouteInfo> routeTable = {};

  int _presenceSequence = 0;
  Timer? _presenceTimer;
  Timer? _presencePruneTimer;

  /// Periodic heartbeat timer to keep mesh connections active and prevent idle drops.
  DateTime _lastHeartbeat = DateTime.now();

  /// Private threads with more than two people in them.
  List<ChatGroup> groups = [];

  /// Pending invitations to join a group, waiting for user acceptance.
  List<PendingGroupInvite> pendingGroupInvites = [];

  ChatGroup? groupById(String id) {
    for (final g in groups) {
      if (g.id == id) return g;
    }
    return null;
  }

  PendingGroupInvite? inviteByGroupId(String id) {
    for (final i in pendingGroupInvites) {
      if (i.groupId == id) return i;
    }
    return null;
  }

  /// Starts a group and tells everyone in it.
  ///
  /// You can only add people who already agreed to a private chat with you.
  /// Being able to put a stranger into a thread they never opted into would
  /// undo the whole point of asking first.
  Future<ChatGroup?> createGroup(String name, List<String> memberDeviceIds) async {
    final chosen = memberDeviceIds
        .where(canChatPrivately)
        .map((id) => GroupMember(deviceId: id, name: peers[id]?.name ?? 'Someone'))
        .toList();
    if (chosen.isEmpty) return null;

    final group = ChatGroup(
      id: '${ChatDb.groupPrefix}${_newUid()}',
      name: name.trim().isEmpty ? 'Group' : name.trim(),
      createdAt: DateTime.now(),
      members: [
        GroupMember(deviceId: deviceId, name: displayName),
        ...chosen,
      ],
    );

    await ChatDb.saveGroup(group);
    groups = await ChatDb.groups();
    notifyListeners();

    await _announceGroup(group);
    return group;
  }

  /// Adds people to a group that already exists, and re-announces it so every
  /// member ends up with the same list.
  Future<void> addToGroup(String groupId, List<String> memberDeviceIds) async {
    final group = groupById(groupId);
    if (group == null) return;

    final added = memberDeviceIds
        .where(canChatPrivately)
        .where((id) => !group.has(id))
        .map((id) => GroupMember(deviceId: id, name: peers[id]?.name ?? 'Someone'));
    if (added.isEmpty) return;

    final grown = ChatGroup(
      id: group.id,
      name: group.name,
      createdAt: group.createdAt,
      members: [...group.members, ...added],
    );

    await ChatDb.saveGroup(grown);
    groups = await ChatDb.groups();
    notifyListeners();

    await _announceGroup(grown);
  }

  Future<void> acceptGroupInvite(String groupId) async {
    final invite = inviteByGroupId(groupId);
    if (invite == null) return;

    await ChatDb.saveGroup(ChatGroup(
      id: invite.groupId,
      name: invite.groupName,
      createdAt: invite.receivedAt,
      members: invite.members,
      joined: true,
    ));
    await ChatDb.removeGroupInvite(groupId);
    pendingGroupInvites = await ChatDb.getGroupInvites();
    groups = await ChatDb.groups();
    statusLine = 'Joined ${invite.groupName}';
    notifyListeners();
  }

  Future<void> declineGroupInvite(String groupId) async {
    final invite = inviteByGroupId(groupId);
    if (invite != null) {
      // Notify the sender that this user declined the group invitation
      await _tellDevice(invite.senderId, {
        't': 'gdec',
        'gid': invite.groupId,
        'name': invite.groupName,
        'from': displayName,
      });
    }
    await ChatDb.removeGroupInvite(groupId);
    pendingGroupInvites = await ChatDb.getGroupInvites();
    statusLine = 'Declined group invitation';
    notifyListeners();
  }

  Future<void> _onGroupDeclined(String endpointId, Map<String, dynamic> env) async {
    final decliner = env['from'] as String? ?? 'Someone';
    final groupName = env['name'] as String? ?? 'the group';
    statusLine = '$decliner declined the invite to $groupName';
    await Notify.groupDeclined(decliner, groupName);
    notifyListeners();
  }

  Future<void> leaveGroup(String groupId) async {
    await ChatDb.leaveGroup(groupId);
    groups = await ChatDb.groups();
    notifyListeners();
  }

  Future<void> _announceGroup(ChatGroup group) async {
    final envelope = {
      't': 'ginv',
      'gid': group.id,
      'name': group.name,
      'members': group.members.map((m) => m.toMap()).toList(),
    };

    for (final member in group.members) {
      if (member.deviceId == deviceId) continue;
      await _tellDevice(member.deviceId, envelope);
    }
  }

  Future<void> _onGroupInvite(String endpointId, Map<String, dynamic> env) async {
    final sender = peerAt(endpointId);
    final gid = env['gid'];
    if (sender == null || gid is! String) return;

    // Only somebody we already talk to privately can put us in a group.
    if (!canChatPrivately(sender.deviceId)) return;

    final members = <GroupMember>[];
    for (final raw in (env['members'] as List? ?? [])) {
      final member = GroupMember.fromMap(raw);
      if (member != null) members.add(member);
    }
    if (!members.any((m) => m.deviceId == deviceId)) return;

    final known = groupById(gid);
    if (known != null && known.joined) {
      await ChatDb.saveGroup(ChatGroup(
        id: gid,
        name: env['name'] as String? ?? known.name,
        createdAt: known.createdAt,
        members: members,
        joined: true,
      ));
      groups = await ChatDb.groups();
      notifyListeners();
      return;
    }

    final invite = PendingGroupInvite(
      groupId: gid,
      groupName: env['name'] as String? ?? 'Group',
      senderId: sender.deviceId,
      senderName: sender.name,
      members: members,
      receivedAt: DateTime.now(),
    );
    await ChatDb.saveGroupInvite(invite);
    pendingGroupInvites = await ChatDb.getGroupInvites();
    statusLine = '${sender.name} invited you to ${invite.groupName}';
    await Notify.privateRequest(sender.name);
    notifyListeners();
  }

  /// Sends to every member we can reach, and asks them to pass it on.
  ///
  /// Group messages *are* relayed, unlike one-to-one ones — but only ever by
  /// members. A phone that is not in the group never carries it, so the promise
  /// that a private thread is never handed to a stranger still holds, while the
  /// group keeps working when two members cannot see each other directly.
  Future<int> _floodGroup(ChatGroup group, Map<String, dynamic> env,
      {String? except}) async {
    var sent = 0;
    for (final member in group.members) {
      if (member.deviceId == deviceId) continue;
      for (final link in _linksTo(member.deviceId)) {
        if (except != null && link.knows(except)) continue;
        if (await _sendToPeer(link, env)) sent++;
      }
    }
    return sent;
  }

  /// Push-to-talk. Only ever one direction at a time — see [Walkie].
  final Walkie walkie = Walkie();

  /// Who we are currently holding the button for, if anyone.
  String? talkingTo;

  /// Who is currently talking to us.
  String? hearingFrom;
  Timer? _hearingTimeout;

  /// Starts sending live audio to one person.
  Future<bool> startTalking(String peerDeviceId) async {
    if (!canChatPrivately(peerDeviceId)) return false;
    if (talkingTo != null) return false;

    walkie.onChunk = (chunk) {
      // Voice is sent raw rather than as a JSON envelope: base64 in JSON would
      // add a third again to every packet, forty times a second.
      for (final link in _linksTo(peerDeviceId)) {
        _nearby
            .sendBytesPayload(link.endpointId, _tagVoice(chunk))
            .catchError((_) {});
      }
    };

    final ok = await walkie.startTalking();
    if (!ok) {
      statusLine = 'Microphone permission is off for this app';
      notifyListeners();
      return false;
    }

    talkingTo = peerDeviceId;
    notifyListeners();
    return true;
  }

  Future<void> stopTalking() async {
    if (talkingTo == null) return;
    talkingTo = null;
    await walkie.stopTalking();
    notifyListeners();
  }

  /// Voice chunks carry a one-byte marker so the receiver can tell them from
  /// the JSON everything else uses, without parsing anything.
  static const _voiceTag = 0x01;

  Uint8List _tagVoice(Uint8List chunk) {
    final out = Uint8List(chunk.length + 1);
    out[0] = _voiceTag;
    out.setRange(1, out.length, chunk);
    return out;
  }

  Future<void> _onVoiceChunk(NearbyPeer from, Uint8List chunk) async {
    if (!canChatPrivately(from.deviceId)) return;
    if (talkingTo != null) return; // Prevent acoustic feedback loop when user is speaking

    if (hearingFrom != from.deviceId) {
      hearingFrom = from.deviceId;
      notifyListeners();
    }

    // The speaker releases the button and simply stops sending; there is no
    // "finished" packet, so silence is what ends it.
    _hearingTimeout?.cancel();
    _hearingTimeout = Timer(const Duration(milliseconds: 2000), () {
      hearingFrom = null;
      walkie.stopListening();
      notifyListeners();
    });

    await walkie.play(chunk);
  }

  /// Nearby's callbacks speak in endpoint ids, so they need translating back.
  NearbyPeer? peerAt(String? endpointId) {
    if (endpointId == null) return null;
    for (final peer in peers.values) {
      if (peer.knows(endpointId)) return peer;
    }
    return null;
  }

  /// When this run of the app began.
  ///
  /// Opening the app somewhere new should not drop you into a conversation you
  /// had yesterday with people who are not here, so the room starts at this
  /// moment and only reaches further back once a familiar phone shows up.
  final DateTime _openedAt = DateTime.now();
  bool _freshRoom = true;

  /// The open room everyone in range shares, newest first.
  List<ChatMessage> roomMessages = [];

  /// Who may open a private thread with us, and who we have asked. Keyed by the
  /// other phone's stable deviceId, so it survives them walking out and back in.
  Map<String, String> consent = {};

  String consentWith(String? deviceId) =>
      deviceId == null ? 'none' : consent[deviceId] ?? 'none';

  bool canChatPrivately(String? deviceId) => consentWith(deviceId) == 'allowed';

  /// People who have asked to talk to us and are still waiting on an answer.
  List<NearbyPeer> get pendingRequests => peers.values
      .where((p) => consentWith(p.deviceId) == 'incoming')
      .toList();

  /// When each conversation was last on screen, and what has arrived since.
  final Map<String, DateTime> _lastOpened = {};
  Map<String, int> unread = {};

  int unreadFor(String id) => unread[id] ?? 0;

  /// A one-to-one chat, if one is open on top of the room.
  /// The device whose private thread is open, if any.
  String? openChatDeviceId;
  List<ChatMessage> openChatMessages = [];

  /// A private request was accepted while the requester was still in the app.
  ///
  /// This is deliberately a one-shot UI event rather than a second consent
  /// state. Consent answers whether a thread *may* open; this tells the
  /// private screen to actually open it on the phone that sent the request.
  String? _acceptedChatDeviceId;

  String? takeAcceptedChatDeviceId() {
    final id = _acceptedChatDeviceId;
    _acceptedChatDeviceId = null;
    return id;
  }

  /// File transfers in flight, keyed by Nearby's payload id.
  final Map<int, FileProgress> transfers = {};

  /// Nearby delivers a file's bytes and everything we know about it as two
  /// separate payloads, so we hold the description until the bytes arrive.
  final Map<int, _Incoming> _pendingFiles = {};

  Timer? _watchdog;

  /// Message ids we have already dealt with, newest last.
  ///
  /// The database catches repeats of anything we stored, and survives a
  /// restart. It cannot catch the other kind: a message addressed to somebody
  /// else is forwarded without ever being written down, so without this set
  /// every extra path through the mesh would look like a brand new message and
  /// get forwarded again.
  final _seenUids = <String>{};
  final _seenOrder = <String>[];

  /// SHA-256 payload content hash deduplication window.
  final _seenHashes = <String>{};
  final _seenHashOrder = <String>[];

  /// Records a message id. False if we had already seen it.
  bool _markSeen(String uid) {
    if (!_seenUids.add(uid)) return false;
    _seenOrder.add(uid);
    // Sized for a busy room rather than a quiet one. Rolling this window over
    // makes an old message look new again, and it gets forwarded a second time.
    if (_seenOrder.length > 4000) {
      _seenUids.remove(_seenOrder.removeAt(0));
    }
    return true;
  }

  /// Records a payload SHA-256 hash. False if already seen within cache window.
  bool _markSeenHash(String hash) {
    if (!_seenHashes.add(hash)) return false;
    _seenHashOrder.add(hash);
    if (_seenHashOrder.length > 4000) {
      _seenHashes.remove(_seenHashOrder.removeAt(0));
    }
    return true;
  }

  MeshState _state = MeshState.idle;
  MeshState get state => _state;

  void _setState(MeshState s) {
    if (_state != s) {
      _log('MeshState: ${_state.name} -> ${s.name}');
      _state = s;
      notifyListeners();
    }
  }

  List<NearbyPeer> get connectedPeers =>
      peers.values.where((p) => p.connected).toList();

  int get connectedCount => connectedPeers.length;

  /// Reachable logical participants across direct and multi-hop mesh links.
  List<ParticipantPresence> get reachableParticipants =>
      participants.values.where((p) => p.isReachable).toList();

  /// Total count of reachable room participants (truthful room population).
  int get reachableParticipantCount => reachableParticipants.length;

  /// Total count of all known participants (reachable + reconnecting + historic lastSeen).
  int get totalKnownCount => participants.length;

  /// Optional AES-256 password lock for the open room / mesh broadcast.
  String? roomPasscode;

  /// Regional Geohash location-based channel (e.g. 'ttnf2' for Delhi, 'te7u' for Mumbai).
  String? geohashChannel;

  void setRoomPasscode(String? passcode) {
    roomPasscode = (passcode != null && passcode.trim().isNotEmpty)
        ? passcode.trim()
        : null;
    notifyListeners();
  }

  void setGeohashChannel(String? hash) {
    geohashChannel = (hash != null && hash.trim().isNotEmpty)
        ? hash.trim().toLowerCase()
        : null;
    notifyListeners();
  }

  /// Instant Emergency Panic Shredder:
  /// Drops all chat history, unlinks media files, resets device keys, and returns to factory state.
  Future<void> panicWipe() async {
    await ChatDb.panicWipe();
    roomMessages.clear();
    transfers.clear();
    _pendingFiles.clear();
    _seenUids.clear();
    _seenOrder.clear();
    peers.clear();
    roomPasscode = null;

    final prefs = await SharedPreferences.getInstance();
    await prefs.clear();

    // Generate fresh cryptographic identity
    deviceId = List.generate(6, (_) => _random.nextInt(36).toRadixString(36)).join();
    displayName = 'User${Random().nextInt(900) + 100}';
    await prefs.setString('device_id', deviceId);
    await prefs.setString('display_name', displayName);

    statusLine = '🚨 Emergency Panic Wipe Executed: All data shredded';
    await _refresh();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Setup
  // ───────────────────────────────────────────────────────────────────────────

  Future<void> init() async {
    final prefs = await SharedPreferences.getInstance();

    deviceId = prefs.getString('device_id') ?? '';
    if (deviceId.isEmpty) {
      deviceId =
          List.generate(6, (_) => _random.nextInt(36).toRadixString(36)).join();
      await prefs.setString('device_id', deviceId);
    }

    displayName = prefs.getString('display_name') ?? '';

    _radioSubscription = RadioStatus.changes.listen((status) {
      final bluetoothChanged = bluetoothEnabled != status.bluetooth;
      bluetoothEnabled = status.bluetooth;
      wifiEnabled = status.wifi;

      if (!status.bluetooth) {
        running = false;
        statusLine = 'Bluetooth is off — turn it on to join nearby chats';
      } else if (!status.wifi) {
        statusLine = 'Wi-Fi is off — nearby chat is using Bluetooth';
      } else if (bluetoothChanged && !_userStopped) {
        // The OS has just made Bluetooth available again. Restart immediately
        // instead of making someone wait for the watchdog's next pass.
        unawaited(start(silent: true));
      }
      notifyListeners();
    }, onError: (_) {
      // Older/non-Android hosts have no channel. Nearby remains the source of
      // truth there, so absence of this optional diagnostic must not block it.
    });

    themes.load(prefs.getString('theme_mode'));
    themes.save = (mode) => prefs.setString('theme_mode', mode);

    // Radios first, everything else after.
    //
    // Identity comes out of preferences in a millisecond and is all the mesh
    // needs to start. Opening the database, reading history and registering
    // notification channels take far longer, and none of it is a reason for
    // somebody standing in the room to still be invisible.
    if (hasName) unawaited(start(silent: true));

    consent = await ChatDb.allConsent();
    groups = await ChatDb.groups();
    pendingGroupInvites = await ChatDb.getGroupInvites();

    // Old history and the files it pointed at, cleared once per launch rather
    // than growing for as long as the app is installed.
    unawaited(_pruneOldHistory());
    roomMessages = await ChatDb.room(since: _freshRoom ? _openedAt : null);
    unawaited(_loadKnownPeers());
    _presenceTimer?.cancel();
    _presenceTimer = Timer.periodic(const Duration(seconds: 35), (_) {
      announcePresence();
    });
    _presencePruneTimer?.cancel();
    _presencePruneTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      _pruneStalePresence();
    });

    await Notify.init();
    notifyListeners();
  }

  Future<void> _pruneOldHistory() async {
    try {
      for (final path in await ChatDb.prune()) {
        try {
          final file = File(path);
          if (await file.exists()) await file.delete();
        } catch (_) {}
      }
    } catch (_) {}
  }

  Future<void> setName(String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return; // never fall back to a name everyone shares

    displayName = trimmed;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('display_name', displayName);
    notifyListeners();
    if (running) {
      await stop(byUser: false);
      await start();
    }
  }

  /// The string other phones see. deviceId first so we can tell two people with
  /// the same display name apart.
  String get _advertisedName => '$deviceId|$displayName';

  String _newUid() =>
      List.generate(12, (_) => _random.nextInt(36).toRadixString(36)).join();

  // ───────────────────────────────────────────────────────────────────────────
  // Discovery — advertise and scan at the same time, so two phones running this
  // app find each other without anyone choosing a "host" role.
  // ───────────────────────────────────────────────────────────────────────────

  bool _discoveryRunning = false;
  DateTime _discoveryStartedAt = DateTime.now();
  Timer? _discoveryCycleTimer;
  bool _isTransferActive = false;

  /// Informs the mesh service of high-throughput file transfer activity.
  /// When active, pauses Nearby discovery to protect Bluetooth/Wi-Fi radio bandwidth.
  /// When inactive, immediately resumes discovery schedule.
  void notifyTransferState({required bool active}) {
    if (_isTransferActive == active) return;
    _isTransferActive = active;
    debugPrint('[MESH] notifyTransferState: transferActive=$active');
    _scheduleDiscoveryCycle();
  }

  /// Triggers an immediate active discovery burst (e.g. on start, disconnect, or manual refresh).
  void _triggerDiscoveryBurst() {
    _discoveryStartedAt = DateTime.now();
    _startDiscoveryInternal();
    _scheduleDiscoveryCycle();
  }

  /// Starts or advances the adaptive discovery schedule:
  /// - Initial burst: continuous discovery for the first 30s or whenever connectedCount == 0.
  /// - Duty cycling when connected (connectedCount >= 1):
  ///   12s scan window, 8s quiet window (with randomized jitter).
  ///   Reduces radio contention while keeping advertising 100% active.
  void _scheduleDiscoveryCycle() {
    _discoveryCycleTimer?.cancel();
    if (!running || _userStopped || bluetoothEnabled == false) return;

    final now = DateTime.now();
    final inInitialBurst = now.difference(_discoveryStartedAt).inSeconds < 30;

    // During active file transfers, pause discovery completely to prevent packet drops
    if (_isTransferActive) {
      if (_discoveryRunning) {
        _nearby.stopDiscovery().catchError((_) => false);
        _discoveryRunning = false;
        debugPrint('[MESH] Adaptive discovery: paused for active file transfer');
      }
      _discoveryCycleTimer = Timer(const Duration(seconds: 2), _scheduleDiscoveryCycle);
      return;
    }

    // Zero connected peers or within initial burst -> keep continuous discovery running
    if (connectedCount == 0 || inInitialBurst) {
      if (!_discoveryRunning) {
        _startDiscoveryInternal();
      }
      _discoveryCycleTimer = Timer(const Duration(seconds: 5), _scheduleDiscoveryCycle);
      return;
    }

    // Adaptive cycling when we have established direct links
    if (_discoveryRunning) {
      // Pause discovery for quiet window: 8s + jitter
      _nearby.stopDiscovery().catchError((_) => false);
      _discoveryRunning = false;
      final quietMs = 7000 + Random().nextInt(3000);
      debugPrint('[MESH] Adaptive discovery: quiet window for ${quietMs}ms to protect active links');
      _discoveryCycleTimer = Timer(Duration(milliseconds: quietMs), _scheduleDiscoveryCycle);
    } else {
      // Resume discovery for scan window: 12s + jitter
      _startDiscoveryInternal();
      final scanMs = 11000 + Random().nextInt(3000);
      debugPrint('[MESH] Adaptive discovery: scan window for ${scanMs}ms');
      _discoveryCycleTimer = Timer(Duration(milliseconds: scanMs), _scheduleDiscoveryCycle);
    }
  }

  Future<void> _startDiscoveryInternal() async {
    if (_userStopped || bluetoothEnabled == false || !running) return;
    try {
      await _nearby.startDiscovery(
        _advertisedName,
        Strategy.P2P_CLUSTER,
        serviceId: kServiceId,
        onEndpointFound: _onEndpointFound,
        onEndpointLost: _onEndpointLost,
      );
      _discoveryRunning = true;
    } catch (e) {
      debugPrint('[MESH] _startDiscoveryInternal error: $e');
    }
  }

  Future<void> start({bool silent = false}) async {
    if (running || _starting) return;
    if (bluetoothEnabled == false) {
      if (!silent) {
        statusLine = 'Bluetooth is off — turn it on to join nearby chats';
        notifyListeners();
      }
      return;
    }
    _starting = true;
    _userStopped = false;

    // A half-dead session refuses the next one, and the session outlives this
    // process: Nearby runs inside Play Services, so a killed app leaves its
    // advertising behind. Clearing it is not optional even on a cold start.
    try {
      await _nearby.stopAllEndpoints();
    } catch (_) {}
    try {
      await _nearby.stopAdvertising();
    } catch (_) {}
    try {
      await _nearby.stopDiscovery();
    } catch (_) {}

    try {
      debugPrint('[MESH] startAdvertising: name=$_advertisedName, strategy=P2P_CLUSTER, serviceId=$kServiceId');
      final advertising = _nearby.startAdvertising(
        _advertisedName,
        Strategy.P2P_CLUSTER,
        serviceId: kServiceId,
        onConnectionInitiated: _onConnectionInitiated,
        onConnectionResult: _onConnectionResult,
        onDisconnected: _onDisconnected,
      );

      await advertising;
      running = true;
      _setState(MeshState.discovering);
      statusLine = null;

      _triggerDiscoveryBurst();
      debugPrint('[MESH] startAdvertising & startDiscovery: SUCCESS');

      unawaited(MeshBackground.start());
    } catch (e) {
      debugPrint('[MESH] startAdvertising/startDiscovery ERROR: $e');
      running = false;
      _setState(MeshState.idle);
      if (!silent) {
        statusLine = bluetoothEnabled == false
            ? 'Bluetooth is off — turn it on to join nearby chats'
            : 'Could not start nearby discovery — try Refresh';
      }
    }

    _starting = false;
    _startWatchdog();
    notifyListeners();
  }

  Future<void> stop({bool byUser = true}) async {
    _setState(MeshState.disconnecting);
    _discoveryCycleTimer?.cancel();
    _discoveryCycleTimer = null;
    _discoveryRunning = false;
    try {
      await _nearby.stopAdvertising();
      await _nearby.stopDiscovery();
      await _nearby.stopAllEndpoints();
    } catch (_) {}
    // Only drop the ongoing notice when the person meant to go offline; a
    // restart between name changes should not flicker it away and back.
    if (byUser) await MeshBackground.stop();
    peers.clear();
    running = false;
    _setState(MeshState.idle);
    if (byUser) {
      _userStopped = true;
      _watchdog?.cancel();
      _watchdog = null;
    }
    notifyListeners();
  }

  /// Triggered on app resume to refresh mesh connections.
  Future<void> onAppResume() async {
    if (_userStopped || bluetoothEnabled == false) return;
    if (!running) {
      await start(silent: true);
    } else {
      await retryEverything();
    }
  }

  /// Keeps the mesh alive without anybody tapping anything: restarts discovery
  /// once Bluetooth comes back, retries peers with zero interruption, and
  /// maintains keep-alive heartbeat pings across all connected links.
  void _startWatchdog() {
    _watchdog?.cancel();
    _watchdog = Timer.periodic(const Duration(milliseconds: 1000), (_) async {
      if (_userStopped || bluetoothEnabled == false) return;

      if (!running) {
        await start(silent: true);
        return;
      }

      final now = DateTime.now();

      // Consent is too important to depend on one packet arriving. An answer
      // that did not land, or an ask whose answer never came back, leaves one
      // side watching "waiting" for good — so both keep being retried until
      // the state settles.
      unawaited(_retryPendingConsent());

      // ── Keep-Alive Heartbeat Ping ──────────────────────────────────────
      // Pings all connected links every 4 seconds to keep radio sockets hot
      // and prevent Android OS power managers from dropping background connections.
      if (now.difference(_lastHeartbeat) > const Duration(seconds: 4)) {
        _lastHeartbeat = now;
        for (final peer in connectedPeers) {
          _sendEnvelope(peer.endpointId, {'t': 'ping'}).catchError((_) {});
        }
        if (connectedCount > 0) {
          _flushOutbox();
        }
      }

      for (final peer in peers.values.toList()) {
        // A handshake that never answered. Release it after 4s so it can be retried cleanly.
        if (peer.connecting &&
            peer.connectingSince != null &&
            now.difference(peer.connectingSince!) > const Duration(seconds: 4)) {
          peer.state = PeerConnectionState.backoff;
          peer.connecting = false;
          peer.connectingSince = null;
          _handshakesInFlight.remove(peer.deviceId);
          notifyListeners();
        }

        if (peer.connected || peer.connecting) continue;
        if (connectedCount >= _maxPhysicalDirectLinks) continue;

        // Anti-Collision Deterministic Lead Node:
        // Lexicographically higher deviceId acts as primary initiator to prevent 8012 collision storms.
        // Lower deviceId takes over after 2.5 seconds of seeing the peer unconnected (fast recovery).
        final preferred = deviceId.compareTo(peer.deviceId) > 0;
        final stale = now.difference(peer.unconnectedSince) > const Duration(milliseconds: 2500);
        final weAsk = preferred || stale;
        if (!weAsk) continue;

        final wait = _retryDelay(peer.attempts);
        if (peer.lastTry != null && now.difference(peer.lastTry!) < wait) {
          continue;
        }

        await connectTo(peer.endpointId);
      }
    });
  }

  /// Scalable mesh reconnection delays with exponential backoff and jitter.
  static Duration _retryDelay(int attempts) {
    const steps = [1000, 2500, 5000, 10000, 20000];
    final base = attempts < steps.length ? steps[attempts] : 25000;
    final jitter = Random().nextInt(500);
    return Duration(milliseconds: base + jitter);
  }

  /// Tries a peer right now, whatever the backoff said.
  ///
  /// The auto-connect is the normal path and usually enough, but when it is not
  /// there has to be something to press rather than just waiting and hoping.
  Future<void> retryConnect(String peerDeviceId) async {
    final peer = peers[peerDeviceId];
    if (peer == null || peer.connected) return;

    peer.retryTimer?.cancel();
    peer.retryTimer = null;
    peer.attempts = 0;
    peer.lastTry = null;
    peer.connecting = false;
    peer.connectingSince = null;
    statusLine = 'Reaching ${peer.name}…';
    notifyListeners();

    await connectTo(peer.endpointId);
  }

  /// Restarts the radios and tries everyone. The big hammer for when nothing
  /// is connecting and no single peer is obviously at fault.
  Future<void> retryEverything() async {
    statusLine = 'Restarting the mesh…';
    notifyListeners();

    for (final peer in peers.values) {
      peer.retryTimer?.cancel();
      peer.retryTimer = null;
      peer.attempts = 0;
      peer.lastTry = null;
      peer.connecting = false;
      peer.connectingSince = null;
    }

    try {
      await _nearby.stopDiscovery();
      await _nearby.stopAdvertising();
    } catch (_) {}

    running = false;
    await start(silent: true);
    _triggerDiscoveryBurst();
  }

  /// User-facing refresh: restart discovery and advertising, then reconnect.
  /// It is safe while already connected; Nearby keeps established endpoints
  /// until the restart itself closes them and the watchdog rebuilds the mesh.
  Future<void> refreshNearby() async {
    _triggerDiscoveryBurst();
    await retryEverything();
  }

  void _onEndpointFound(
      String endpointId, String endpointName, String serviceId) {
    debugPrint('[MESH] onEndpointFound: endpointId=$endpointId, endpointName=$endpointName, serviceId=$serviceId');
    final parts = endpointName.split('|');
    if (parts.length < 2) return; // not one of ours

    // Our own advertisement can come back to us — Nearby's Wi-Fi discovery sees
    // whatever is on the network, including this phone. Without this guard you
    // appear in your own list of people nearby, the connected count is wrong,
    // and a private chat request loops straight back and answers itself.
    if (parts[0] == deviceId) {
      debugPrint('[MESH] onEndpointFound: ignoring own device advertisement ($deviceId)');
      return;
    }

    // Nearby re-reports the same phone under new endpoint ids. Keyed by device,
    // that is an address change rather than a second person.
    final known = peers[parts[0]];
    if (known != null) {
      known.seenAt = DateTime.now();

      // A new endpoint id means they restarted advertising, so whatever went
      // wrong before is worth trying again immediately.
      if (!known.knows(endpointId)) {
        known.retryTimer?.cancel();
        known.retryTimer = null;
        known.attempts = 0;
        known.lastTry = null;
        known.state = PeerConnectionState.discovered;
      }
      known.addEndpoint(endpointId);
      notifyListeners();

      // Already talking to them on some id: nothing more to do.
      if (known.connected || known.connecting) return;
    } else {
      peers[parts[0]] = NearbyPeer(
        endpointId: endpointId,
        deviceId: parts[0],
        name: parts.sublist(1).join('|'),
      );
      notifyListeners();
    }

    // No tapping, no pairing screen: we saw a chitchat phone, so we join it.
    // Asymmetric deterministic lead node with robust collision prevention:
    // 1. Lexicographically higher deviceId initiates immediately (0ms).
    // 2. Lexicographically lower deviceId defers and sets a backup timer (7.0s - 9.0s),
    //    giving ample time for mutual discovery without collision.
    if (connectedCount < _maxPhysicalDirectLinks) {
      if (deviceId.compareTo(parts[0]) > 0) {
        debugPrint('[MESH] onEndpointFound: higher node initiating immediately to $endpointId (${parts.sublist(1).join('|')})');
        connectTo(endpointId);
      } else {
        debugPrint('[MESH] onEndpointFound: lower node deferring to higher node for $endpointId (${parts.sublist(1).join('|')})');
        final pRef = peers[parts[0]];
        final gen = pRef?.generation ?? 0;
        pRef?.retryTimer?.cancel();
        pRef?.retryTimer = Timer(Duration(milliseconds: 7000 + _random.nextInt(2000)), () {
          final p = peers[parts[0]];
          if (p != null &&
              !p.connected &&
              !p.connecting &&
              p.state != PeerConnectionState.authenticating &&
              p.state != PeerConnectionState.backoff &&
              !_handshakesInFlight.contains(p.deviceId) &&
              connectedCount < _maxPhysicalDirectLinks &&
              p.generation == gen) {
            debugPrint('[MESH] onEndpointFound: lower node backup initiating to ${p.endpointId} (one-sided recovery)');
            connectTo(p.endpointId);
          }
        });
      }
    }
  }

  void _onEndpointLost(String? endpointId) {
    debugPrint('[MESH] onEndpointLost: endpointId=$endpointId');
    if (endpointId == null) return;
    final peer = peerAt(endpointId);
    if (peer == null) return;
    peer.endpoints.remove(endpointId);
    // Keep connected peers on screen — Nearby reports "lost" for discovery even
    // while the connection itself is alive and fine.
    if (peer.connected) return;
    if (peer.endpoints.isEmpty) {
      peers.remove(peer.deviceId);
      notifyListeners();
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Connecting
  // ───────────────────────────────────────────────────────────────────────────

  /// Maximum simultaneous physical direct links per phone.
  /// Hardware Bluetooth/Wi-Fi chips maintain up to 5-7 physical connections.
  /// Multi-Hop gossip relays (TTL=7) propagate messages across 50+ phones
  /// through this sparse cluster topology without overloading hardware radios.
  static const _maxPhysicalDirectLinks = 5;

  /// How many handshakes may be open at once.
  static const _maxHandshakes = 3;
  final Set<String> _handshakesInFlight = {};

  bool get _handshaking => _handshakesInFlight.length >= _maxHandshakes;

  Future<void> connectTo(String endpointId) async {
    final peer = peerAt(endpointId);
    if (peer == null || peer.connected || peer.connecting) return;
    if (peer.state == PeerConnectionState.authenticating || peer.state == PeerConnectionState.connected) return;
    if (_handshakesInFlight.contains(peer.deviceId)) return;
    if (connectedCount >= _maxPhysicalDirectLinks) return;
    if (_handshaking) return;
    peer.retryTimer?.cancel();
    peer.retryTimer = null;
    _handshakesInFlight.add(peer.deviceId);
    // A handshake that never resolves must not hold its slot for good.
    Timer(const Duration(seconds: 8),
        () => _handshakesInFlight.remove(peer.deviceId));

    peer.state = PeerConnectionState.requesting;
    peer.generation++;
    final attemptGen = peer.generation;
    peer.connecting = true;
    peer.connectingSince = DateTime.now();
    peer.lastTry = DateTime.now();
    peer.attempts++;
    _setState(MeshState.connecting);
    statusLine = 'Connecting to ${peer.name}...';
    notifyListeners();

    debugPrint('[MESH] requestConnection: target=$endpointId (${peer.name}), myName=$_advertisedName, attempt=${peer.attempts}');
    try {
      await _nearby.requestConnection(
        _advertisedName,
        endpointId,
        onConnectionInitiated: _onConnectionInitiated,
        onConnectionResult: _onConnectionResult,
        onDisconnected: _onDisconnected,
      );
    } catch (e) {
      debugPrint('[MESH] requestConnection ERROR on $endpointId: $e');
      final errStr = e.toString();
      if (errStr.contains('8003') || errStr.contains('ALREADY_CONNECTED')) {
        debugPrint('[MESH] requestConnection: already connected or in-flight negotiation on $endpointId');
        return;
      }
      if (peer.generation == attemptGen && !peer.connected && peer.state != PeerConnectionState.authenticating) {
        peer.state = PeerConnectionState.backoff;
        peer.connecting = false;
        peer.connectingSince = null;
      }
      _handshakesInFlight.remove(peer.deviceId);
      notifyListeners();
    }
  }

  /// Both sides must accept before the link opens. We verify authentication token
  /// and prevent duplicate connection loops.
  void _onConnectionInitiated(String endpointId, ConnectionInfo info) {
    debugPrint('[MESH] onConnectionInitiated: endpointId=$endpointId, endpointName=${info.endpointName}, authCode=${info.authenticationToken}, isIncoming=${info.isIncomingConnection}');
    final parts = info.endpointName.split('|');

    // Refuse a link to ourselves from this side too — discovery is not the only
    // way one can start.
    if (parts.isNotEmpty && parts[0] == deviceId) {
      debugPrint('[MESH] onConnectionInitiated: loopback rejected on $endpointId');
      _nearby.rejectConnection(endpointId).catchError((_) => false);
      return;
    }

    // Verify authentication token from Nearby Connections handshake
    final authToken = info.authenticationToken;
    if (authToken.isEmpty) {
      debugPrint('[MESH] onConnectionInitiated: rejecting connection on $endpointId due to empty authentication token');
      _nearby.rejectConnection(endpointId).catchError((_) => false);
      return;
    }

    final id = parts.isNotEmpty ? parts[0] : endpointId;
    final existing = peers[id];
    if (existing != null && existing.connected && existing.endpointId != endpointId) {
      debugPrint('[MESH] onConnectionInitiated: duplicate connection to already connected peer $id, rejecting $endpointId');
      _nearby.rejectConnection(endpointId).catchError((_) => false);
      return;
    }

    if (existing == null) {
      peers[id] = NearbyPeer(
        endpointId: endpointId,
        deviceId: id,
        name: parts.length > 1 ? parts.sublist(1).join('|') : info.endpointName,
        authDigits: authToken,
      );
    } else {
      existing.addEndpoint(endpointId);
      existing.authDigits = authToken;
    }
    peers[id]!.retryTimer?.cancel();
    peers[id]!.retryTimer = null;
    peers[id]!.state = PeerConnectionState.authenticating;
    peers[id]!.connecting = true;
    peers[id]!.connectingSince = DateTime.now();
    _handshakesInFlight.add(id);
    Timer(const Duration(seconds: 5), () => _handshakesInFlight.remove(id));
    notifyListeners();

    debugPrint('[MESH] acceptConnection: endpointId=$endpointId, verifiedAuthCode=$authToken');
    try {
      _nearby.acceptConnection(
        endpointId,
        onPayLoadRecieved: _onPayloadReceived,
        onPayloadTransferUpdate: _onPayloadTransferUpdate,
      ).catchError((e) {
        debugPrint('[MESH] acceptConnection error on $endpointId: $e');
        return false;
      });
    } catch (e) {
      debugPrint('[MESH] acceptConnection synchronous error on $endpointId: $e');
    }
  }

  void _onConnectionResult(String endpointId, Status status) {
    debugPrint('[MESH] onConnectionResult: endpointId=$endpointId, status=${status.name} (raw: $status)');
    final peer = peerAt(endpointId);
    if (peer == null) return;
    _handshakesInFlight.remove(peer.deviceId);
    peer.retryTimer?.cancel();
    peer.retryTimer = null;

    peer.connecting = false;
    peer.connectingSince = null;
    peer.connected = status == Status.CONNECTED;

    if (!peer.connected) {
      peer.state = PeerConnectionState.backoff;
      peer.lastTry = DateTime.now();
      // Scalable exponential backoff schedule: 2s -> 5s -> 10s -> 15s (with jitter)
      final backoffSteps = [2000, 5000, 10000, 15000];
      final stepIndex = (peer.attempts - 1).clamp(0, backoffSteps.length - 1);
      final delayMs = backoffSteps[stepIndex] + (DateTime.now().millisecond % 1000);

      statusLine = 'Out of range — retrying automatically in ${delayMs ~/ 1000}s';
      debugPrint('[MESH] onConnectionResult: reconnect scheduled in ${delayMs}ms (attempt ${peer.attempts})');

      if (connectedCount == 0) {
        _setState(MeshState.reconnecting);
      }

      final isLead = deviceId.compareTo(peer.deviceId) > 0;
      final effectiveDelay = isLead ? delayMs : (delayMs + 8000);
      final targetGen = peer.generation;
      peer.retryTimer = Timer(Duration(milliseconds: effectiveDelay), () {
        if (!peer.connected &&
            !peer.connecting &&
            peer.state != PeerConnectionState.authenticating &&
            !_handshakesInFlight.contains(peer.deviceId) &&
            peer.generation == targetGen &&
            connectedCount < _maxPhysicalDirectLinks) {
          debugPrint('[MESH] onConnectionResult: ${isLead ? "Lead" : "Standby"} node attempting reconnect to ${peer.endpointId}');
          connectTo(peer.endpointId);
        }
      });
    }

    if (peer.connected) {
      peer.state = PeerConnectionState.connected;
      peer.linkedOn(endpointId);
      peer.attempts = 0;
      peer.unconnectedSince = DateTime.now();
      _setState(MeshState.connected);
      statusLine = 'Connected to ${peer.name}';
      Timer(const Duration(seconds: 4), () {
        if (statusLine == 'Connected to ${peer.name}') {
          statusLine = null;
          notifyListeners();
        }
      });
      debugPrint('[MESH] onConnectionResult: LINK ESTABLISHED with ${peer.name} ($endpointId)');

      _recordDirectPresence(peer, endpointId);
      announcePresence();

      _rejoinIfKnown(peer.deviceId);
      unawaited(_flushConsent(peer.deviceId));
      _flushOutbox();
    }
    notifyListeners();
  }

  /// Meeting someone we have met before means this is the same room continuing,
  /// so the earlier conversation comes back. Meeting only strangers leaves the
  /// room as it opened: empty.
  Future<void> _rejoinIfKnown(String peerDeviceId) async {
    if (!_freshRoom) return;

    if (await ChatDb.isKnownPeer(peerDeviceId)) {
      _freshRoom = false;
      await _refresh();
    }
    await ChatDb.rememberPeer(peerDeviceId);
  }

  void _onDisconnected(String endpointId) {
    debugPrint('[MESH] onDisconnected: endpointId=$endpointId');
    final peer = peerAt(endpointId);
    if (peer == null) return;

    peer.retryTimer?.cancel();
    peer.retryTimer = null;

    // That particular id is finished. Drop it so it is not tried again, but
    // keep the peer if another id is still carrying the link.
    peer.endpoints.remove(endpointId);
    if (peer.endpoints.isNotEmpty) {
      peer.endpointId = peer.endpoints.last;
      notifyListeners();
      return;
    }
    peer.endpoints.add(endpointId);
    peer.state = PeerConnectionState.disconnected;
    peer.connected = false;
    peer.connecting = false;
    peer.unconnectedSince = DateTime.now();
    peer.attempts++;

    _recordDirectDisconnect(peer);

    if (connectedCount == 0) {
      _setState(MeshState.reconnecting);
    }

    if (connectedCount < _maxPhysicalDirectLinks) {
      _triggerDiscoveryBurst();
    }

    // Progressive exponential backoff on disconnect: 2s -> 5s -> 10s -> 15s
    final backoffSteps = [2000, 5000, 10000, 15000];
    final stepIndex = (peer.attempts - 1).clamp(0, backoffSteps.length - 1);
    final delayMs = backoffSteps[stepIndex] + (DateTime.now().millisecond % 1000);

    statusLine = 'Disconnected — reconnecting to ${peer.name} (attempt ${peer.attempts})...';
    debugPrint('[MESH] onDisconnected: auto-reconnect scheduled in ${delayMs}ms (attempt ${peer.attempts})');
    notifyListeners();

    final isLead = deviceId.compareTo(peer.deviceId) > 0;
    final effectiveDelay = isLead ? delayMs : (delayMs + 8000);
    final targetGen = peer.generation;
    peer.retryTimer = Timer(Duration(milliseconds: effectiveDelay), () {
      if (!peer.connected &&
          !peer.connecting &&
          peer.state != PeerConnectionState.authenticating &&
          !_handshakesInFlight.contains(peer.deviceId) &&
          peer.generation == targetGen &&
          connectedCount < _maxPhysicalDirectLinks) {
        connectTo(peer.endpointId);
      }
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Sending
  // ───────────────────────────────────────────────────────────────────────────

  /// Every envelope in and out, so a message that goes missing can be traced to
  /// the hop that dropped it rather than guessed at.
  static const _trace = kDebugMode;

  void _log(String line) {
    if (_trace) debugPrint('[mesh] $line');
  }

  /// Sends to every endpoint id this phone answers to.
  ///
  /// Two phones that reach for each other at the same time end up with two
  /// Nearby connections, and Nearby quietly tears one of them down. Sending on
  /// a closed endpoint raises nothing — the bytes simply vanish — so picking
  /// one id and hoping is how a healthy-looking pair ends up unable to hear
  /// each other. Every known id gets a copy; the duplicates are dropped by uid
  /// on arrival, and the surviving link delivers.
  Future<bool> _sendToPeer(NearbyPeer peer, Map<String, dynamic> env) async {
    var sent = false;
    for (final id in peer.endpoints.toList()) {
      try {
        await _sendEnvelope(id, env);
        sent = true;
      } catch (_) {}
    }
    return sent;
  }

  Future<void> _sendEnvelope(String endpointId, Map<String, dynamic> env) async {
    final versioned = {'v': 2, ...env};
    _log('send ${versioned['t']} (v${versioned['v']}) -> $endpointId');
    try {
      await _nearby.sendBytesPayload(
          endpointId, Uint8List.fromList(utf8.encode(jsonEncode(versioned))));
    } catch (e) {
      _log('send ${versioned['t']} -> $endpointId FAILED: $e');
      rethrow;
    }
  }

  /// Hands an envelope straight to one person, and to nobody else.
  ///
  /// Private messages are deliberately never relayed. The envelope is plain
  /// JSON, so any phone asked to pass it along could simply read it — a mesh
  /// that forwards private mail would be handing it to strangers. Nearby
  /// encrypts the direct link, so a message that only ever travels over one
  /// link is only ever readable by the two people on it. The cost is that
  /// somebody out of direct range has to come closer; the message waits in the
  /// outbox until they do.
  Future<int> _sendDirect(String toDeviceId, Map<String, dynamic> env) async {
    for (final peer in connectedPeers) {
      if (peer.deviceId != toDeviceId) continue;
      if (await _sendToPeer(peer, env)) return 1;
    }
    return 0;
  }

  /// Hands an envelope to every phone we can hear that has not already had it.
  ///
  /// The envelope carries the list of devices it has been delivered to. Without
  /// it, a room where everyone can hear everyone is quadratic: each of the N-1
  /// phones that got a message directly then forwards it to the N-2 others, who
  /// all discard it as a duplicate. Twenty people turn one message into several
  /// hundred sends, which is far past what Bluetooth will carry.
  ///
  /// With the list, a relay only bothers with phones the sender could not
  /// reach — so a dense room costs one send per person, and a spread-out one
  /// still reaches the far side.
  Future<int> _flood(Map<String, dynamic> env, {String? except}) async {
    final covered = <String>{
      deviceId,
      ...((env['seen'] as List?)?.whereType<String>() ?? const []),
    };

    final targets = connectedPeers
        .where((p) => !covered.contains(p.deviceId))
        // A peer answers to several endpoint ids. Comparing only the current
        // one sent the message straight back where it came from.
        .where((p) => except == null || !p.knows(except))
        .toList();

    if (targets.isEmpty) return 0;

    // Tell each recipient who else is getting it, so they do not repeat our work.
    final outgoing = {
      ...env,
      'seen': [...covered, ...targets.map((p) => p.deviceId)],
    };

    var delivered = 0;
    for (final peer in targets) {
      if (await _sendToPeer(peer, outgoing)) delivered++;
    }
    return delivered;
  }

  /// Say something to everybody in range — and, through them, to everybody in
  /// range of them.
  // ───────────────────────────────────────────────────────────────────────────
  // Consent for private threads
  // ───────────────────────────────────────────────────────────────────────────

  /// Every live link to one phone.
  ///
  /// A phone that drops and comes back is a new endpoint with the same
  /// deviceId, and the old entry can linger. Answering over a single remembered
  /// endpoint is how a "yes" ends up going nowhere and the other side sits on
  /// "waiting" forever, so anything that matters goes out over all of them.
  Iterable<NearbyPeer> _linksTo(String deviceId) =>
      peers.values.where((p) => p.deviceId == deviceId && p.connected);

  Future<bool> _tellDevice(String deviceId, Map<String, dynamic> env) async {
    var sent = false;
    for (final link in _linksTo(deviceId).toList()) {
      if (await _sendToPeer(link, env)) sent = true;
    }
    return sent;
  }

  /// Asks somebody if we may message them directly.
  Future<void> askToChatPrivately(String peerDeviceId) async {
    final peer = peers[peerDeviceId];
    if (peer == null || canChatPrivately(peer.deviceId)) return;

    await _setConsent(peer.deviceId, 'asked');
    final sent = await _tellDevice(
        peer.deviceId, {'t': 'dmreq', 'name': displayName});

    if (!sent) {
      await _setConsent(peer.deviceId, 'none');
      statusLine = 'Could not reach ${peer.name} just now';
    } else {
      statusLine = 'Asked ${peer.name} for a private chat';
    }
    notifyListeners();
  }

  /// Answers somebody who asked us.
  Future<void> answerPrivateRequest(String peerDeviceId, bool allow) async {
    final peer = peers[peerDeviceId];
    if (peer == null) return;

    await _setConsent(peer.deviceId, allow ? 'allowed' : 'blocked');
    await Notify.clearFor(peer.name);

    final answer = {'t': allow ? 'dmok' : 'dmno'};
    final delivered = await _tellDevice(peer.deviceId, answer);

    if (allow) {
      _acceptedChatDeviceId = peer.deviceId;
    }

    // An answer that did not land is the difference between a chat opening and
    // somebody watching "waiting" for good. Hold it and send it again the next
    // time that phone is reachable.
    if (!delivered) {
      _unsentAnswers[peer.deviceId] = answer;
      statusLine = '${peer.name} is out of range — they will get your answer '
          'when they are back';
    }
    notifyListeners();
  }

  /// Consent answers that could not be delivered yet, by device.
  final Map<String, Map<String, dynamic>> _unsentAnswers = {};

  /// Last time we re-sent each consent message, so this does not spam.
  final Map<String, DateTime> _consentRetriedAt = {};

  Future<void> _retryPendingConsent() async {
    final now = DateTime.now();

    for (final peer in connectedPeers) {
      final state = consentWith(peer.deviceId);
      final pending = _unsentAnswers.containsKey(peer.deviceId);
      if (!pending && state != 'asked') continue;

      final last = _consentRetriedAt[peer.deviceId];
      if (last != null && now.difference(last) < const Duration(seconds: 6)) {
        continue;
      }
      _consentRetriedAt[peer.deviceId] = now;

      await _flushConsent(peer.deviceId);
    }
  }

  Future<void> _flushConsent(String peerDeviceId) async {
    final answer = _unsentAnswers[peerDeviceId];
    if (answer != null && await _tellDevice(peerDeviceId, answer)) {
      _unsentAnswers.remove(peerDeviceId);
    }

    // The other half of the same problem: we asked, they may have answered
    // while we were away, and neither side would ever mention it again. Asking
    // once more on reconnect costs one small message and settles it.
    if (consentWith(peerDeviceId) == 'asked') {
      await _tellDevice(
          peerDeviceId, {'t': 'dmreq', 'name': displayName});
    }
  }

  /// Takes back access already given.
  Future<void> revokePrivateChat(String deviceId) =>
      _setConsent(deviceId, 'blocked');

  Future<void> _setConsent(String deviceId, String state) async {
    consent[deviceId] = state;
    await ChatDb.setConsent(deviceId, state);
    notifyListeners();
  }

  Future<void> _onDmRequest(String endpointId, Map<String, dynamic> env) async {
    final peer = peerAt(endpointId);
    if (peer == null) return;

    final state = consentWith(peer.deviceId);

    // Already said yes. Say it again rather than staying silent — a repeat ask
    // means their side never heard the first answer, and silence leaves them
    // waiting forever.
    if (state == 'allowed') {
      await _tellDevice(peer.deviceId, {'t': 'dmok'});
      return;
    }
    if (state == 'blocked') {
      await _tellDevice(peer.deviceId, {'t': 'dmno'});
      return;
    }

    // Both sides asking at once should just mean yes, not a standoff.
    if (state == 'asked') {
      await _setConsent(peer.deviceId, 'allowed');
      try {
        await _sendEnvelope(endpointId, {'t': 'dmok'});
      } catch (_) {}
      return;
    }

    await _setConsent(peer.deviceId, 'incoming');
    await Notify.privateRequest(env['name'] as String? ?? peer.name);
  }

  /// A one-line summary for a notification. Never the file itself.
  String _preview(Map<String, dynamic> env) => switch (env['kind']) {
        'emoji' => 'Sent an emoji',
        _ => (env['body'] as String? ?? '').trim().isEmpty
            ? 'Sent you something'
            : env['body'] as String,
      };

  Future<void> _onDmAnswer(String endpointId, bool allowed) async {
    final peer = peerAt(endpointId);
    if (peer == null) return;
    if (consentWith(peer.deviceId) == 'blocked') return;

    await _setConsent(peer.deviceId, allowed ? 'allowed' : 'refused');
    statusLine = allowed
        ? '${peer.name} accepted — your private chat is open'
        : '${peer.name} declined the private chat';

    if (allowed) _acceptedChatDeviceId = peer.deviceId;

    // The person who asked has probably gone back to something else, so the
    // news reaches them the same way any other message would.
    if (allowed) await Notify.privateAccepted(peer.name);
    notifyListeners();
  }

  /// The room is open to all; a private thread needs their agreement first.
  /// Checked here rather than only in the UI so nothing can slip past.
  bool _privateAllowed(String? toDeviceId) {
    if (toDeviceId == null) return true;
    if (canChatPrivately(toDeviceId)) return true;
    statusLine = 'They have not accepted a private chat yet';
    notifyListeners();
    return false;
  }

  Future<void> sendToRoom(String text) => _send(text, to: null);

  /// Say something to a group.
  Future<void> sendToGroup(String groupId, String text,
      {String kind = 'text'}) async {
    final group = groupById(groupId);
    if (group == null || !group.joined) return;

    final body = text.trim();
    if (body.isEmpty) return;

    final uid = _newUid();
    _markSeen(uid);

    final id = await ChatDb.insert(ChatMessage(
      uid: uid,
      peerId: group.id,
      peerName: displayName,
      kind: kind,
      text: body,
      isMine: true,
      status: 'sending',
      via: 'direct',
      createdAt: DateTime.now(),
    ));
    await _refresh();

    final sent = await _floodGroup(group, {
      't': 'gmsg',
      'uid': uid,
      'gid': group.id,
      'from': deviceId,
      'at': DateTime.now().millisecondsSinceEpoch,
      'name': displayName,
      'kind': kind,
      'body': body,
      'ttl': kMaxHops,
    });

    await ChatDb.updateStatus(id, sent > 0 ? 'sent' : 'sending');
    if (sent == 0) statusLine = 'Nobody from the group is in range yet';
    await _refresh();
  }

  Future<void> _onGroupMessage(String fromEndpoint, Map<String, dynamic> env) async {
    final uid = env['uid'], gid = env['gid'], from = env['from'];
    if (uid is! String || gid is! String || from is! String) return;
    if (from == deviceId) return;

    final group = groupById(gid);
    // Not our group, or we left it: do not store it and do not pass it on.
    if (group == null || !group.joined) return;

    // Only carry what a member sent. Anyone else has no business in here.
    if (!group.has(from)) return;

    final payloadSignature = sha256.convert(utf8.encode('$from:$gid:${env['body']}:${env['at']}')).toString();
    if (!_markSeen(uid) || !_markSeenHash(payloadSignature)) return;
    if (await ChatDb.hasUid(uid)) return;

    final ttl = env['ttl'] as int? ?? 0;
    await ChatDb.insert(ChatMessage(
      uid: uid,
      peerId: gid,
      peerName: env['name'] as String? ?? 'Someone',
      kind: env['kind'] as String? ?? 'text',
      text: env['body'] as String? ?? '',
      isMine: false,
      status: 'delivered',
      via: ttl == kMaxHops ? 'direct' : 'relay',
      createdAt: _writtenAt(env['at']),
    ));
    await _refresh();

    if (openChatDeviceId != gid) {
      await Notify.privateMessage(
          '${env['name'] ?? 'Someone'} · ${group.name}', _preview(env));
    }

    // Pass it along to the members this phone can see and the sender may not.
    if (ttl > 1) {
      await _floodGroup(group, {...env, 'ttl': ttl - 1}, except: fromEndpoint);
    }
  }

  /// Say something to one person. Addressed by their deviceId rather than a
  /// link, so it still arrives if they are two hops away.
  Future<void> sendText(String peerDeviceId, String text) async {
    final peer = peers[peerDeviceId];
    if (peer == null) return;
    await _send(text, to: peer.deviceId, peerName: peer.name);
  }

  /// An 8-bit emoji travels as its sprite id, not as a picture — a handful of
  /// bytes that both phones already know how to draw.
  Future<void> sendEmoji(String emojiId, {String? peerDeviceId}) async {
    final peer = peerDeviceId == null ? null : peers[peerDeviceId];
    await _send(emojiId, to: peer?.deviceId, peerName: peer?.name, kind: 'emoji');
  }

  Future<void> _send(String text,
      {String? to, String? peerName, String kind = 'text'}) async {
    if (!_privateAllowed(to)) return;

    final body = text.trim();
    if (body.isEmpty) return;

    final isEncryptedRoom = to == null && roomPasscode != null && roomPasscode!.isNotEmpty;
    final outboundBody = isEncryptedRoom ? CryptoBox.encrypt(body, roomPasscode!) : body;

    final uid = _newUid();
    final envelope = <String, dynamic>{
      't': 'msg',
      'uid': uid,
      'from': deviceId,
      'name': displayName,
      'body': outboundBody,
      'kind': kind,
      'ttl': kMaxHops,
      if (isEncryptedRoom) 'enc': true,
      if (to != null) 'to': to,
    };

    final initialStatus =
        (to == null ? connectedCount > 0 : (peers[to]?.connected == true))
            ? 'sending'
            : 'queued';
    final id = await ChatDb.insert(ChatMessage(
      uid: uid,
      peerId: to ?? ChatDb.roomId,
      peerName: to == null ? displayName : (peerName ?? ''),
      kind: kind,
      text: body,
      isMine: true,
      status: initialStatus,
      via: 'direct',
      createdAt: DateTime.now(),
    ));
    await _refresh();

    final delivered =
        to == null ? await _flood(envelope) : await _sendDirect(to, envelope);

    // If delivered, mark sent; otherwise mark queued for FIFO outbox flush upon reconnect
    await ChatDb.updateStatus(id, delivered > 0 ? 'sent' : 'queued');
    if (delivered == 0) {
      statusLine = to == null
          ? 'Message queued — will send automatically when someone connects'
          : 'Peer out of range — queued for auto-delivery';
    }
    await _refresh();
  }

  /// Messages typed into an empty room are not errors, they are just early.
  /// The moment a link opens, everything still waiting goes out.
  Timer? _outboxDebounce;

  /// Sends what is waiting, once, shortly after the room settles.
  ///
  /// Fired on every connection. In a crowd that means a dozen calls in a few
  /// seconds, each re-flooding the whole backlog — so it waits for the rush to
  /// finish and then goes once.
  void _flushOutbox() {
    _outboxDebounce?.cancel();
    _outboxDebounce = Timer(const Duration(milliseconds: 300), _flushOutboxNow);
  }

  Future<void> _flushOutboxNow() async {
    if (connectedCount == 0) return;

    final waiting = await ChatDb.outbox();
    if (waiting.isEmpty) return;

    for (final message in waiting) {
      final uid = message.uid;
      final id = message.id;
      if (uid == null || id == null) continue;

      final isRoom = message.peerId == ChatDb.roomId;
      final rawBody = message.text ?? '';
      final isEncryptedRoom = isRoom && roomPasscode != null && roomPasscode!.isNotEmpty;
      final outboundBody = isEncryptedRoom ? CryptoBox.encrypt(rawBody, roomPasscode!) : rawBody;

      final envelope = <String, dynamic>{
        't': 'msg',
        'uid': uid,
        'from': deviceId,
        'at': DateTime.now().millisecondsSinceEpoch,
        'name': displayName,
        'body': outboundBody,
        'kind': message.kind,
        'ttl': kMaxHops,
        if (isEncryptedRoom) 'enc': true,
        if (!isRoom) 'to': message.peerId,
      };

      final delivered = isRoom
          ? await _flood(envelope)
          : await _sendDirect(message.peerId, envelope);

      if (delivered > 0) await ChatDb.updateStatus(id, 'sent');
    }

    statusLine = null;
    await _refresh();
  }

  /// Files go to the phones we can hear directly. They are not relayed onward —
  /// passing a large file through someone else's phone without asking them is
  /// not a decision this app should make quietly.
  Future<void> sendFile(String filePath, String fileName,
      {String? peerDeviceId,
      String? groupId,
      String kind = 'file',
      int? durationMs}) async {
    if (peerDeviceId != null && !_privateAllowed(peerDeviceId)) {
      return;
    }

    final group = groupId == null ? null : groupById(groupId);
    if (groupId != null && (group == null || !group.joined)) return;

    // Keep our own copy first. The picker and the camera hand back a file in a
    // cache directory that Android is free to empty whenever it likes, so a
    // photo sent last week would later open as nothing on the sender's own
    // phone — the message would still be there, pointing at a file that is not.
    filePath = await _keepOwnCopy(filePath, fileName);

    final targets = peerDeviceId != null
        ? peers.values.where((p) => p.deviceId == peerDeviceId && p.connected)
        : group != null
            // Group files go to the members who are here, and nobody else.
            ? peers.values.where((p) => p.connected && group.has(p.deviceId))
            : connectedPeers;

    // The row goes in before we know whether anyone can take it. A voice note
    // nobody was around to receive is still a recording the person made — it
    // belongs in the conversation, marked as unsent, not silently dropped with
    // its file left orphaned on disk.
    final dbId = await ChatDb.insert(ChatMessage(
      uid: _newUid(),
      peerId: peerDeviceId ?? groupId ?? ChatDb.roomId,
      peerName: displayName,
      kind: kind,
      durationMs: durationMs,
      filePath: filePath,
      fileName: fileName,
      isMine: true,
      status: 'sending',
      via: 'direct',
      createdAt: DateTime.now(),
    ));
    await _refresh();

    if (targets.isEmpty) {
      await ChatDb.updateStatus(dbId, 'failed');
      statusLine = 'Nobody in range to send that to';
      await _refresh();
      return;
    }

    // Try the direct socket first. If both phones are on the same Wi-Fi this is
    // one or two orders of magnitude faster than pushing the bytes through the
    // cluster mesh, which frequently settles on Bluetooth.
    final offered = await _offerOverLan(
      dbId: dbId,
      filePath: filePath,
      fileName: fileName,
      kind: kind,
      durationMs: durationMs,
      targets: targets.toList(),
      private: peerDeviceId != null,
      groupId: groupId,
    );
    if (offered) return;

    var sent = 0;
    for (final peer in targets.toList()) {
      try {
        debugPrint('[MESH] sendFilePayload (Nearby P2P): ${peer.endpointId} (${peer.name}) -> $fileName ($filePath)');
        final payloadId = await _nearby.sendFilePayload(peer.endpointId, filePath);

        transfers[payloadId] = FileProgress(
          payloadId: payloadId,
          peerId: peer.deviceId,
          fileName: fileName,
          total: await File(filePath).length(),
        );
        notifyListeners();

        // The receiver gets the bytes and the name separately, so tell it which
        // name belongs to which payload.
        await _sendEnvelope(peer.endpointId, {
          't': 'filename',
          'id': payloadId,
          'name': fileName,
          'kind': kind,
          if (durationMs != null) 'ms': durationMs,
          if (peerDeviceId != null) 'dm': true,
          if (groupId != null) 'gid': groupId,
        });
        sent++;
      } catch (e) {
        debugPrint('[MESH] sendFilePayload ERROR to ${peer.endpointId}: $e');
      }
    }

    await ChatDb.updateStatus(dbId, sent > 0 ? 'sent' : 'failed');
    if (sent == 0) statusLine = 'File did not send';
    await _refresh();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // The fast path
  // ───────────────────────────────────────────────────────────────────────────

  /// Servers we are currently holding open, keyed by the message they belong to.
  final Map<String, FileServer> _servers = {};

  /// How to call off each transfer in flight. What "stop" means depends on the
  /// road the bytes are taking, so each one registers its own way out.
  final Map<int, Future<void> Function()> _cancelActions = {};

  /// Stops a transfer that is still running, from either end.
  Future<void> cancelTransfer(int payloadId) async {
    final progress = transfers[payloadId];
    if (progress == null) return;

    final stop = _cancelActions.remove(payloadId);
    if (stop != null) {
      await stop();
    } else {
      try {
        await _nearby.cancelPayload(payloadId);
      } catch (_) {}
    }

    progress.stopClock();
    progress.state = 'failed';
    transfers.remove(payloadId);
    statusLine = 'Cancelled ${progress.fileName}';
    await _refresh();
  }

  /// Cleanly dismisses a finished or failed transfer from the HUD.
  void dismissTransfer(int payloadId) {
    if (transfers.remove(payloadId) != null) {
      notifyListeners();
    }
  }

  /// Peers that told us they could not reach our socket, so we know to fall
  /// back for them specifically rather than for everybody.
  final Map<String, Set<String>> _lanRefusals = {};

  /// How many receivers each offer was made to, and how many took it. Once
  /// every receiver has either finished or refused there is nothing left to
  /// wait for, so the port closes immediately instead of sitting open with a
  /// progress bar frozen at nothing.
  final Map<String, int> _lanExpected = {};
  final Map<String, int> _lanServed = {};

  /// The offer itself, kept so a fallback can describe the file the same way
  /// the fast path would have — otherwise a photo arrives as a nameless blob.
  final Map<String, LanOffer> _lanOffers = {};

  /// Publishes a file on a local port and tells the targets where to find it.
  ///
  /// Returns true if the offer went out. It does not mean anyone succeeded —
  /// receivers that cannot reach us answer with a refusal, and [_onLanRefused]
  /// resends those over Nearby.
  Future<bool> _offerOverLan({
    required int dbId,
    required String filePath,
    required String fileName,
    required String kind,
    int? durationMs,
    required List<NearbyPeer> targets,
    required bool private,
    String? groupId,
  }) async {
    final ip = await localAddress();
    if (ip == null) return false; // no network to reach us on

    final id = 'f$dbId';
    final progress = FileProgress(
      payloadId: -dbId, // negative ids keep LAN transfers out of Nearby's space
      peerId: targets.first.deviceId,
      fileName: fileName,
      fast: true,
    );

    final server = await FileServer.start(
      filePath,
      onProgress: (sent) {
        progress.moved = sent;
        notifyListeners();
      },
    );
    if (server == null) return false;

    progress.total = server.size;
    transfers[progress.payloadId] = progress;
    _servers[id] = server;
    _lanExpected[id] = targets.length;
    _lanServed[id] = 0;

    server.onServed = () async {
      _lanServed[id] = (_lanServed[id] ?? 0) + 1;
      await ChatDb.updateStatus(dbId, 'sent');
      await _settleLan(id, dbId);
    };
    notifyListeners();

    final offer = LanOffer(
      id: id,
      ip: ip,
      port: server.port,
      token: server.token,
      size: server.size,
      name: fileName,
      kind: kind,
      durationMs: durationMs,
      private: private,
      groupId: groupId,
      sha256: server.sha256Checksum,
    );

    _lanOffers[id] = offer;
    _cancelActions[progress.payloadId] = () => _closeServer(id, dbId);

    for (final peer in targets) {
      try {
        await _sendEnvelope(peer.endpointId, {'t': 'lan', ...offer.toMap()});
      } catch (_) {}
    }

    // Adaptive fallback timer: if socket transfer has not served or connected within 3.5s, fall back to Nearby payload
    Timer(const Duration(milliseconds: 3500), () async {
      if ((_lanServed[id] ?? 0) == 0 && (_lanRefusals[id]?.isEmpty ?? true)) {
        debugPrint('[MESH] LAN fast socket timeout for $id -> auto fallback to Nearby P2P Payload');
        for (final peer in targets) {
          await _onLanRefused(peer.endpointId, id);
        }
      }
    });

    // A backstop only. Normally the port closes the moment every receiver has
    // either finished or refused.
    Timer(const Duration(minutes: 10), () => _closeServer(id, dbId));
    return true;
  }

  /// Closes the offer once nobody is still expected to come and get it.
  Future<void> _settleLan(String id, int dbId) async {
    final expected = _lanExpected[id];
    if (expected == null) return;

    final done = (_lanServed[id] ?? 0) + (_lanRefusals[id]?.length ?? 0);
    if (done < expected) {
      notifyListeners();
      return;
    }
    await _closeServer(id, dbId);
  }

  Future<void> _closeServer(String id, int dbId) async {
    final server = _servers.remove(id);
    _lanExpected.remove(id);
    _lanOffers.remove(id);
    if (server == null) return;
    await server.close();

    final progress = transfers.remove(-dbId);
    progress?.stopClock();

    // Only claim failure if the fast path served nobody AND no fallback was
    // started for anyone — otherwise the Nearby transfer owns the outcome.
    final served = _lanServed.remove(id) ?? 0;
    final refused = _lanRefusals.remove(id)?.length ?? 0;
    if (served == 0 && refused == 0) {
      await ChatDb.updateStatus(dbId, 'failed');
    }
    await _refresh();
  }

  /// A receiver could not reach our socket. Send them the slow way instead.
  Future<void> _onLanRefused(String endpointId, String id) async {
    debugPrint('[MESH] _onLanRefused: endpointId=$endpointId, id=$id');
    final refused = _lanRefusals.putIfAbsent(id, () => {});
    if (!refused.add(endpointId)) return;

    final server = _servers[id];
    final offer = _lanOffers[id];
    if (server == null || offer == null) {
      debugPrint('[MESH] _onLanRefused: server or offer was null for $id');
      return;
    }

    final dbId = int.tryParse(id.substring(1));
    if (dbId != null) {
      transfers.remove(-dbId);
    }

    try {
      debugPrint('[MESH] Starting Nearby sendFilePayload fallback to $endpointId: ${offer.name} (${server.filePath})');
      final payloadId = await _nearby.sendFilePayload(endpointId, server.filePath);
      transfers[payloadId] = FileProgress(
        payloadId: payloadId,
        peerId: peerAt(endpointId)?.deviceId ?? '',
        fileName: offer.name,
        total: server.size,
      );
      // Describe it exactly as the fast path would have, or a photo turns into
      // an unnamed file on the far side.
      await _sendEnvelope(endpointId, {
        't': 'filename',
        'id': payloadId,
        'name': offer.name,
        'kind': offer.kind,
        if (offer.durationMs != null) 'ms': offer.durationMs,
        if (offer.private) 'dm': true,
        if (offer.groupId != null) 'gid': offer.groupId,
      });
      if (dbId != null) await ChatDb.updateStatus(dbId, 'sent');
      notifyListeners();
    } catch (e) {
      debugPrint('[MESH] Fallback sendFilePayload ERROR: $e');
    }

    if (dbId != null) await _settleLan(id, dbId);
  }

  /// Somebody published a file for us. Go and get it.
  Future<void> _onLanOffer(String endpointId, Map<String, dynamic> env) async {
    final peer = peerAt(endpointId);
    final offer = LanOffer.fromMap(env);
    if (offer == null) return;

    final docs = await getApplicationDocumentsDirectory();
    final folder = Directory('${docs.path}/received');
    if (!await folder.exists()) await folder.create(recursive: true);
    final safeFileName = offer.name
        .replaceAll(RegExp(r'[\\/\r\n\x00]'), '_')
        .replaceAll(RegExp(r'^\.+'), '');
    final cleanName = safeFileName.isEmpty ? 'file' : safeFileName;
    final destination =
        '${folder.path}/${DateTime.now().millisecondsSinceEpoch}_$cleanName';

    final progress = FileProgress(
      payloadId: -DateTime.now().millisecondsSinceEpoch,
      peerId: peer?.deviceId ?? '',
      fileName: offer.name,
      total: offer.size,
      fast: true,
    );
    transfers[progress.payloadId] = progress;

    final abort = TransferAbort();
    _cancelActions[progress.payloadId] = () async => abort.abort();
    notifyListeners();

    debugPrint('[MESH] lan fetch start ip=${offer.ip}:${offer.port} size=${offer.size}');
    final result = await fetchFile(
      offer,
      destination,
      abort: abort,
      onProgress: (received) {
        progress.moved = received;
        notifyListeners();
      },
    );

    debugPrint('[MESH] lan fetch done ok=${result.ok} bytes=${result.bytes}');
    progress.stopClock();
    transfers.remove(progress.payloadId);
    _cancelActions.remove(progress.payloadId);

    // Cancelled on purpose: no complaint, no fallback, no message.
    if (abort.stopped) {
      await _refresh();
      return;
    }

    if (!result.ok) {
      // Different networks, or the router keeps clients apart. Ask for the slow
      // route rather than losing the file.
      try {
        debugPrint('[MESH] Sending lanno refusal to $endpointId for ${offer.id}');
        await _sendEnvelope(endpointId, {'t': 'lanno', 'id': offer.id});
      } catch (e) {
        debugPrint('[MESH] Failed to send lanno: $e');
      }
      notifyListeners();
      return;
    }

    // Also drop it into the phone's own folders, so it exists somewhere the
    // person can find it without opening chitchat.
    await MediaStore.export(
        path: destination, name: offer.name, kind: offer.kind);

    await ChatDb.insert(ChatMessage(
      uid: _newUid(),
      peerId: offer.groupId ??
          (offer.private ? (peer?.deviceId ?? '') : ChatDb.roomId),
      peerName: peer?.name ?? 'Nearby Peer',
      kind: offer.kind,
      durationMs: offer.durationMs,
      filePath: destination,
      fileName: offer.name,
      isMine: false,
      status: 'delivered',
      via: 'direct',
      createdAt: DateTime.now(),
    ));
    statusLine = '${offer.name} received at ${formatSpeed(result.bytesPerSecond)}';
    await _refresh();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Receiving
  // ───────────────────────────────────────────────────────────────────────────

  void _onPayloadReceived(String endpointId, Payload payload) async {
    debugPrint('[MESH] onPayloadReceived: endpointId=$endpointId, payloadId=${payload.id}, type=${payload.type.name}');
    final peer = peerAt(endpointId);
    if (peer == null) {
      debugPrint('[MESH] DROPPED payload from unknown endpoint $endpointId');
      return;
    }

    if (payload.type == PayloadType.BYTES && payload.bytes != null) {
      final bytes = payload.bytes!;
      if (bytes.isNotEmpty && bytes[0] == _voiceTag) {
        await _onVoiceChunk(peer, Uint8List.fromList(bytes.sublist(1)));
        return;
      }

      final raw = utf8.decode(bytes, allowMalformed: true);
      Map<String, dynamic> envelope;
      try {
        final decoded = jsonDecode(raw);
        if (decoded is! Map<String, dynamic>) return;
        envelope = decoded;
      } catch (_) {
        return;
      }

      final version = envelope['v'];
      if (version != null && version is int && version > 2) {
        debugPrint('[MESH] Dropping envelope with unsupported future schema version: $version');
        return;
      }

      debugPrint('[MESH] recv ${envelope['t']} (v${envelope['v'] ?? 1}) <- $endpointId (${peer.name})');

      switch (envelope['t']) {
        case 'ping':
          _sendEnvelope(endpointId, {'t': 'pong'}).catchError((_) {});
          break;
        case 'pong':
          // Keep-alive acknowledged
          break;
        case 'ack':
          final ackUid = envelope['uid'] as String?;
          if (ackUid != null) {
            await ChatDb.updateStatusByUid(ackUid, 'delivered');
            await _refresh();
          }
          break;
        case 'presence':
          await _onPresenceEnvelope(endpointId, envelope);
          break;
        case 'msg':
          await _onMessageEnvelope(endpointId, envelope);
          break;
        case 'gmsg':
          await _onGroupMessage(endpointId, envelope);
          break;
        case 'ginv':
          await _onGroupInvite(endpointId, envelope);
          break;
        case 'gdec':
          await _onGroupDeclined(endpointId, envelope);
          break;
        case 'dmreq':
          await _onDmRequest(endpointId, envelope);
          break;
        case 'dmok':
          await _onDmAnswer(endpointId, true);
          break;
        case 'dmno':
          await _onDmAnswer(endpointId, false);
          break;
        case 'lan':
          await _onLanOffer(endpointId, envelope);
          break;
        case 'lanno':
          await _onLanRefused(endpointId, envelope['id'] as String? ?? '');
          break;
        case 'filename':
          final id = envelope['id'] as int;
          final incoming = _pendingFiles.putIfAbsent(id, _Incoming.new)
            ..name = envelope['name'] as String?
            ..kind = envelope['kind'] as String? ?? 'file'
            ..durationMs = envelope['ms'] as int?
            ..private = envelope['dm'] == true
            ..groupId = envelope['gid'] as String?
            ..peerDeviceId = peer.deviceId
            ..peerName = peer.name
            ..announced = true;

          transfers[id]?.rename(incoming.name);
          await _tryFinishIncoming(endpointId, id);
          break;
      }
    }

    if (payload.type == PayloadType.FILE) {
      debugPrint('[MESH] FILE payload ${payload.id} uri=${payload.uri}');
      // The uri is the only handle we ever get on these bytes. Losing it means
      // the file cannot be copied out of Nearby's scratch space, which leaves a
      // message pointing at nothing.
      // filePath is deprecated but it is the only handle Android 10 and below
      // give us — uri is null there.
      // ignore: deprecated_member_use
      final source = payload.uri ?? payload.filePath;
      final inc = _pendingFiles.putIfAbsent(payload.id, _Incoming.new);
      inc.source = source;
      inc.peerDeviceId ??= peer.deviceId;
      inc.peerName ??= peer.name;

      transfers[payload.id] = FileProgress(
        payloadId: payload.id,
        peerId: peer.deviceId,
        fileName: inc.name ?? 'Incoming file',
      );
      notifyListeners();
    }
  }

  /// The mesh part. A message either belongs to us, or belongs to someone we
  /// can still reach — often both, for room messages.
  Future<void> _onMessageEnvelope(
      String fromEndpoint, Map<String, dynamic> env) async {
    final uid = env['uid'] as String?;
    final from = env['from'] as String?;
    if (uid == null || from == null) return;
    if (from == deviceId) return; // our own message, looped back through a peer

    // The same message reaches us once per path through the mesh. Keep the
    // first, ignore the rest — including the ones we only pass along.
    final payloadSignature = sha256.convert(utf8.encode('$from:${env['body']}:${env['at']}')).toString();
    if (!_markSeen(uid) || !_markSeenHash(payloadSignature)) return;
    if (await ChatDb.hasUid(uid)) return;

    final to = env['to'] as String?;
    final ttl = env['ttl'] as int? ?? 0;
    final forMe = to == null || to == deviceId;

    // Record participant presence and route evidence across mesh
    final senderName = env['name'] as String? ?? 'Someone';
    final hops = max(1, kMaxHops - ttl + 1);
    final now = DateTime.now();
    final existingPresence = participants[from];
    if (existingPresence == null) {
      participants[from] = ParticipantPresence(
        deviceId: from,
        displayName: senderName,
        category: (to != null && peerAt(fromEndpoint)?.deviceId == from)
            ? PresenceCategory.direct
            : PresenceCategory.viaMesh,
        hopCount: hops,
        lastSeenAt: now,
        nextHopEndpoint: fromEndpoint,
      );
    } else {
      existingPresence.displayName = senderName;
      existingPresence.lastSeenAt = now;
      existingPresence.hopCount = hops;
      existingPresence.nextHopEndpoint = fromEndpoint;
      if (existingPresence.category == PresenceCategory.reconnecting ||
          existingPresence.category == PresenceCategory.lastSeen) {
        existingPresence.category = PresenceCategory.viaMesh;
      }
    }
    routeTable[from] = RouteInfo(
      targetDeviceId: from,
      nextHopEndpoint: fromEndpoint,
      hopCount: hops,
      updatedAt: now,
      expiresAt: now.add(const Duration(seconds: 120)),
    );

    // A private message from somebody we never agreed to talk to is dropped.
    // Private threads are never relayed, so the phone that handed it to us is
    // the phone that wrote it.
    if (forMe && to != null) {
      final sender = peerAt(fromEndpoint);
      if (sender == null || !canChatPrivately(sender.deviceId)) {
        if (sender != null && consentWith(sender.deviceId) == 'none') {
          // They are messaging without asking. Treat it as the ask.
          await _onDmRequest(fromEndpoint, {'name': env['name']});
        }
        return;
      }
    }

    if (forMe) {
      String messageBody = env['body'] as String? ?? '';
      if (CryptoBox.isEncrypted(messageBody)) {
        if (roomPasscode != null && roomPasscode!.isNotEmpty) {
          final decrypted = CryptoBox.decrypt(messageBody, roomPasscode!);
          if (decrypted != null) {
            messageBody = decrypted;
          } else {
            messageBody = '🔒 Encrypted message (Wrong passcode)';
          }
        } else {
          messageBody = '🔒 Encrypted message (Set passcode in room)';
        }
      }

      await ChatDb.insert(ChatMessage(
        uid: uid,
        peerId: to == null ? ChatDb.roomId : from,
        peerName: env['name'] as String? ?? 'Someone',
        // Older builds did not label the kind; those were all plain text.
        kind: env['kind'] as String? ?? 'text',
        text: messageBody,
        isMine: false,
        status: 'delivered',
        // A full-strength ttl means it came straight from whoever wrote it.
        via: ttl == kMaxHops ? 'direct' : 'relay',
        createdAt: _writtenAt(env['at']),
      ));
      await _refresh();

      // Buzz only for messages aimed at us personally, and only when that
      // thread is not already on screen. The room is left to speak for itself.
      if (to != null) {
        unawaited(_sendEnvelope(fromEndpoint, {
          'v': 2,
          't': 'ack',
          'uid': uid,
          'from': deviceId,
          'at': DateTime.now().millisecondsSinceEpoch,
        }).catchError((_) {}));

        final sender = peerAt(fromEndpoint);
        if (sender != null && openChatDeviceId != sender.deviceId) {
          await Notify.privateMessage(sender.name, _preview(env));
        }
      }
    }

    // Only room messages travel onward. A private message is never carried by
    // anyone but its sender — see _sendDirect for why.
    if (to == null && ttl > 1) {
      // Controlled gossip relay: randomized jitter (30-100ms) to prevent collision storms
      final jitterMs = 30 + _random.nextInt(70);
      Future.delayed(Duration(milliseconds: jitterMs), () async {
        await _flood({...env, 'ttl': ttl - 1}, except: fromEndpoint);
      });
    }
  }

  void _recordDirectPresence(NearbyPeer peer, String endpointId) {
    final now = DateTime.now();
    participants[peer.deviceId] = ParticipantPresence(
      deviceId: peer.deviceId,
      displayName: peer.name,
      category: PresenceCategory.direct,
      hopCount: 0,
      rssi: -50,
      lastSeenAt: now,
      nextHopEndpoint: endpointId,
      authVerified: peer.authDigits != null,
    );
    routeTable[peer.deviceId] = RouteInfo(
      targetDeviceId: peer.deviceId,
      nextHopEndpoint: endpointId,
      hopCount: 0,
      updatedAt: now,
      expiresAt: now.add(const Duration(seconds: 120)),
    );
    notifyListeners();
  }

  void _recordDirectDisconnect(NearbyPeer peer) {
    final presence = participants[peer.deviceId];
    if (presence != null && presence.category == PresenceCategory.direct) {
      presence.category = PresenceCategory.reconnecting;
      presence.lastSeenAt = DateTime.now();
    }
    routeTable.remove(peer.deviceId);
    notifyListeners();
  }

  Future<void> announcePresence() async {
    if (connectedCount == 0) return;
    _presenceSequence++;
    final packet = {
      'v': 2,
      't': 'presence',
      'uid': 'pres_${deviceId}_$_presenceSequence',
      'from': deviceId,
      'name': displayName.isEmpty ? 'Someone' : displayName,
      'seq': _presenceSequence,
      'ttl': 5,
      'at': DateTime.now().millisecondsSinceEpoch,
      'room': geohashChannel,
    };
    await _flood(packet);
  }

  Future<void> _onPresenceEnvelope(String fromEndpoint, Map<String, dynamic> env) async {
    final from = env['from'] as String?;
    final name = env['name'] as String? ?? 'Someone';
    final uid = env['uid'] as String?;
    final seq = env['seq'] as int? ?? 0;
    final ttl = env['ttl'] as int? ?? 0;
    final room = env['room'] as String?;

    if (from == null || from == deviceId) return; // ignore own echo
    if (uid != null && !_markSeen(uid)) return; // deduplicate

    final hash = sha256.convert(utf8.encode('$from:$name:$seq:${env['at']}')).toString();
    if (!_markSeenHash(hash)) return;

    final existing = participants[from];
    if (existing != null && seq > 0 && seq < existing.sequence) {
      return; // stale sequence update
    }

    final hops = max(1, kMaxHops - ttl + 1);
    final now = DateTime.now();

    if (existing == null) {
      participants[from] = ParticipantPresence(
        deviceId: from,
        displayName: name,
        category: PresenceCategory.viaMesh,
        hopCount: hops,
        lastSeenAt: now,
        nextHopEndpoint: fromEndpoint,
        sequence: seq,
        geohash: room,
      );
    } else {
      existing.displayName = name;
      existing.category = PresenceCategory.viaMesh;
      existing.hopCount = hops;
      existing.lastSeenAt = now;
      existing.nextHopEndpoint = fromEndpoint;
      existing.sequence = seq;
      if (room != null) existing.geohash = room;
    }

    routeTable[from] = RouteInfo(
      targetDeviceId: from,
      nextHopEndpoint: fromEndpoint,
      hopCount: hops,
      updatedAt: now,
      expiresAt: now.add(const Duration(seconds: 120)),
    );

    notifyListeners();

    if (ttl > 1) {
      final jitterMs = 30 + _random.nextInt(70);
      Future.delayed(Duration(milliseconds: jitterMs), () async {
        await _flood({...env, 'ttl': ttl - 1}, except: fromEndpoint);
      });
    }
  }

  void _pruneStalePresence() {
    final now = DateTime.now();
    bool changed = false;

    routeTable.removeWhere((_, r) => r.isExpired);

    for (final p in participants.values) {
      if (p.category == PresenceCategory.direct) {
        final peer = peers[p.deviceId];
        if (peer == null || !peer.connected) {
          p.category = PresenceCategory.reconnecting;
          changed = true;
        }
      } else if (p.category == PresenceCategory.viaMesh) {
        if (now.difference(p.lastSeenAt).inSeconds > 90) {
          p.category = PresenceCategory.lastSeen;
          changed = true;
        }
      } else if (p.category == PresenceCategory.reconnecting) {
        if (now.difference(p.lastSeenAt).inSeconds > 45) {
          p.category = PresenceCategory.lastSeen;
          changed = true;
        }
      }
    }

    if (changed) notifyListeners();
  }

  Future<void> _loadKnownPeers() async {
    try {
      final known = await ChatDb.knownPeers();
      for (final row in known) {
        final dId = row['device_id'] as String?;
        final lastSeenMs = row['last_seen'] as int?;
        if (dId != null && dId != deviceId && !participants.containsKey(dId)) {
          participants[dId] = ParticipantPresence(
            deviceId: dId,
            displayName: dId.length > 8 ? dId.substring(0, 8) : dId,
            category: PresenceCategory.lastSeen,
            lastSeenAt: lastSeenMs != null
                ? DateTime.fromMillisecondsSinceEpoch(lastSeenMs)
                : DateTime.now().subtract(const Duration(days: 1)),
          );
        }
      }
    } catch (_) {}
  }

  void _onPayloadTransferUpdate(
      String endpointId, PayloadTransferUpdate update) async {
    debugPrint('[MESH] onPayloadTransferUpdate: endpointId=$endpointId, payloadId=${update.id}, status=${update.status.name}, bytes=${update.bytesTransferred}/${update.totalBytes}');
    // Saving the file comes first and does not depend on there being a progress
    // bar. The bar is created when the payload is announced, and these updates
    // do not promise to arrive after that — so gating the save on the bar meant
    // a file that finished too quickly was received and then quietly dropped.
    if (update.status == PayloadStatus.SUCCESS) {
      final incoming = _pendingFiles[update.id];
      if (incoming != null) {
        incoming.complete = true;
        await _tryFinishIncoming(endpointId, update.id);
      }
    }

    // Only track actual file transfers that were registered or announced in _pendingFiles
    var progress = transfers[update.id];
    if (progress == null) {
      final incoming = _pendingFiles[update.id];
      if (incoming == null) {
        // This is a plain byte envelope / ping packet / json message, NOT a file transfer.
        return;
      }
      final peer = peerAt(endpointId);
      progress = FileProgress(
        payloadId: update.id,
        peerId: peer?.deviceId ?? '',
        fileName: incoming.name ?? 'File transfer',
        total: update.totalBytes > 0 ? update.totalBytes : 1,
      );
      transfers[update.id] = progress;
    }

    progress.moved = update.bytesTransferred;
    if (update.totalBytes > 0) progress.total = update.totalBytes;

    if (update.status == PayloadStatus.SUCCESS) {
      progress.state = 'done';
      // Leave the finished bar up for 2 seconds so user sees the 100% checkmark, then smoothly dismiss
      Future.delayed(const Duration(seconds: 2), () {
        dismissTransfer(update.id);
      });
    } else if (update.status == PayloadStatus.FAILURE ||
        update.status == PayloadStatus.CANCELED) {
      progress.state = 'failed';
      statusLine = 'Transfer of ${progress.fileName} failed';
      Future.delayed(const Duration(milliseconds: 2500), () {
        dismissTransfer(update.id);
      });
    }

    notifyListeners();
  }

  /// Saves an incoming file once both its description and its bytes are here.
  ///
  /// Nearby drops the bytes in its own scratch space under a numeric name, so
  /// they have to be copied out under the real filename before the chat can
  /// open them.
  Future<void> _tryFinishIncoming(String endpointId, int payloadId) async {
    final incoming = _pendingFiles[payloadId];
    if (incoming == null) return;

    // A peer running an older build never sends the describing envelope. Rather
    // than hold the bytes forever, save them as a plain file after a moment.
    if (incoming.complete && !incoming.announced) {
      Future.delayed(const Duration(seconds: 4), () {
        final still = _pendingFiles[payloadId];
        if (still == null || still.announced) return;
        still.announced = true;
        still.name ??= 'Received file';
        _tryFinishIncoming(endpointId, payloadId);
      });
      return;
    }

    debugPrint('[MESH] file $payloadId ready=${incoming.ready} '
        'announced=${incoming.announced} complete=${incoming.complete} '
        'kind=${incoming.kind} src=${incoming.source}');
    if (!incoming.ready) return;
    _pendingFiles.remove(payloadId);

    final peer = peerAt(endpointId);
    final peerDeviceId = incoming.peerDeviceId ?? peer?.deviceId ?? 'unknown';
    final peerName = incoming.peerName ?? peer?.name ?? 'Nearby Peer';
    final name = incoming.name ?? 'Received file';

    try {
      final docs = await getApplicationDocumentsDirectory();
      final folder = Directory('${docs.path}/received');
      if (!await folder.exists()) await folder.create(recursive: true);

      final destination =
          '${folder.path}/${DateTime.now().millisecondsSinceEpoch}_$name';

      final saved = await _rescueBytes(incoming.source, destination);
      debugPrint('[MESH] file saved=$saved -> $destination');

      if (saved) {
        await MediaStore.export(
            path: destination, name: name, kind: incoming.kind);
      }

      await ChatDb.insert(ChatMessage(
        uid: _newUid(),
        // A file sent inside a private thread belongs in that thread, not in
        // the room where everyone can see it.
        peerId: incoming.groupId ??
            (incoming.private ? peerDeviceId : ChatDb.roomId),
        peerName: peerName,
        kind: incoming.kind,
        durationMs: incoming.durationMs,
        filePath: saved ? destination : null,
        fileName: name,
        isMine: false,
        status: 'delivered',
        via: 'direct',
        createdAt: DateTime.now(),
      ));
      if (!saved) statusLine = 'Received $name but could not save it';
      await _refresh();
    } catch (e) {
      debugPrint('[MESH] _tryFinishIncoming ERROR: $e');
      statusLine = 'Received $name but could not save it';
      notifyListeners();
    }
  }

  /// Moves an outgoing file into storage we control, and returns where it went.
  ///
  /// Falls back to the original path if the copy fails — a send that still
  /// works but might not reopen later beats no send at all.
  Future<String> _keepOwnCopy(String filePath, String fileName) async {
    try {
      final docs = await getApplicationDocumentsDirectory();
      final folder = Directory('${docs.path}/sent');
      if (!await folder.exists()) await folder.create(recursive: true);

      final source = File(filePath);
      if (!await source.exists()) return filePath;

      // Already ours — a voice note is recorded straight into app storage.
      if (filePath.startsWith(docs.path)) return filePath;

      final destination =
          '${folder.path}/${DateTime.now().millisecondsSinceEpoch}_$fileName';
      await source.copy(destination);
      return destination;
    } catch (_) {
      return filePath;
    }
  }

  /// Gets the bytes out of wherever Nearby left them.
  ///
  /// Android 11 and up hand back a content:// uri that only the plugin can
  /// read; older versions give a real path we can move ourselves.
  Future<bool> _rescueBytes(String? source, String destination) async {
    if (source == null || source.isEmpty) {
      debugPrint('[MESH] _rescueBytes failed: source is null or empty');
      return false;
    }

    var cleanSource = source;
    if (cleanSource.startsWith('file://')) {
      cleanSource = cleanSource.replaceFirst('file://', '');
    }

    if (cleanSource.startsWith('content://')) {
      for (var attempt = 1; attempt <= 3; attempt++) {
        try {
          final ok = await _nearby.copyFileAndDeleteOriginal(cleanSource, destination);
          if (ok == true && await File(destination).exists()) {
            debugPrint('[MESH] _rescueBytes SUCCESS (content URI attempt $attempt): $destination');
            return true;
          }
        } catch (e) {
          debugPrint('[MESH] _rescueBytes content URI attempt $attempt error: $e');
        }
        await Future.delayed(const Duration(milliseconds: 150));
      }
      return false;
    }

    // Direct filesystem path
    try {
      final srcFile = File(cleanSource);
      if (await srcFile.exists()) {
        try {
          await srcFile.rename(destination);
          debugPrint('[MESH] _rescueBytes SUCCESS (rename): $destination');
          return true;
        } catch (_) {
          await srcFile.copy(destination);
          debugPrint('[MESH] _rescueBytes SUCCESS (copy): $destination');
          return true;
        }
      } else {
        debugPrint('[MESH] _rescueBytes source file does not exist: $cleanSource');
      }
    } catch (e) {
      debugPrint('[MESH] _rescueBytes filesystem error: $e');
    }
    return false;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Chat view state
  // ───────────────────────────────────────────────────────────────────────────

  Future<void> openChat(String peerDeviceId) async {
    openChatDeviceId = peerDeviceId;
    // Reading it is what clears it.
    _lastOpened[peerDeviceId] = DateTime.now();
    unread.remove(peerDeviceId);
    await _refresh();
  }

  void closeChat() {
    openChatDeviceId = null;
    openChatMessages = [];
    notifyListeners();
  }

  Timer? _refreshDebounce;
  bool _refreshQueued = false;

  /// Reloads the visible history, at most a few times a second.
  ///
  /// Every arriving message used to trigger a full reload of both lists. With
  /// two people that is invisible; with twenty talking at once it is a database
  /// read per message per phone, and the UI spends its time rebuilding lists
  /// instead of drawing them. Bursts now collapse into one read.
  Future<void> _refresh() async {
    if (_refreshDebounce?.isActive ?? false) {
      _refreshQueued = true;
      return;
    }

    await _reloadNow();

    _refreshDebounce = Timer(const Duration(milliseconds: 180), () {
      if (!_refreshQueued) return;
      _refreshQueued = false;
      _refresh();
    });
  }

  Future<void> _reloadNow() async {
    roomMessages = await ChatDb.room(since: _freshRoom ? _openedAt : null);

    final open = openChatDeviceId;
    if (open != null) {
      openChatMessages = await ChatDb.forPeer(open);
      // Still on screen, so nothing arriving in it is unread.
      _lastOpened[open] = DateTime.now();
    }

    unread = await ChatDb.unreadCounts(_lastOpened);
    notifyListeners();
  }

  void clearStatus() {
    statusLine = null;
    notifyListeners();
  }

  @override
  void dispose() {
    _presenceTimer?.cancel();
    _presencePruneTimer?.cancel();
    _watchdog?.cancel();
    _radioSubscription?.cancel();
    stop();
    super.dispose();
  }
}
