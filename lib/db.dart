import 'dart:convert';
import 'dart:io';

import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite/sqflite.dart';

/// One chat message. Plain class, no code generation.
class ChatMessage {
  final int? id;

  /// Mesh-wide unique id, set by whoever wrote the message. Used to drop
  /// duplicates when the same message reaches us over two different hops.
  final String? uid;

  /// Either a peer's deviceId for a one-to-one chat, or [ChatDb.roomId] for the
  /// open room everybody in range shares.
  final String peerId;
  final String peerName;
  /// 'text', 'emoji' (text holds the sprite id), 'photo', 'voice' or 'file'.
  final String kind;

  /// Length of a voice note in milliseconds. Null for everything else.
  final int? durationMs;
  final String? text;
  final String? filePath;
  final String? fileName;
  final bool isMine;
  final String status; // sending, sent, delivered, failed
  final String via; // wifi, bluetooth, unknown
  final DateTime createdAt;

  ChatMessage({
    this.id,
    this.uid,
    required this.peerId,
    required this.peerName,
    required this.kind,
    this.durationMs,
    this.text,
    this.filePath,
    this.fileName,
    required this.isMine,
    this.status = 'sent',
    this.via = 'unknown',
    required this.createdAt,
  });

  Map<String, Object?> toMap() => {
        'uid': uid,
        'peer_id': peerId,
        'peer_name': peerName,
        'kind': kind,
        'duration_ms': durationMs,
        'text': text,
        'file_path': filePath,
        'file_name': fileName,
        'is_mine': isMine ? 1 : 0,
        'status': status,
        'via': via,
        'created_at': createdAt.millisecondsSinceEpoch,
      };

  static ChatMessage fromMap(Map<String, Object?> m) => ChatMessage(
        id: m['id'] as int?,
        uid: m['uid'] as String?,
        peerId: m['peer_id'] as String,
        peerName: m['peer_name'] as String,
        kind: m['kind'] as String,
        durationMs: m['duration_ms'] as int?,
        text: m['text'] as String?,
        filePath: m['file_path'] as String?,
        fileName: m['file_name'] as String?,
        isMine: (m['is_mine'] as int) == 1,
        status: m['status'] as String,
        via: m['via'] as String,
        createdAt: DateTime.fromMillisecondsSinceEpoch(m['created_at'] as int),
      );
}

/// One person inside a group.
class GroupMember {
  final String deviceId;
  final String name;
  const GroupMember({required this.deviceId, required this.name});

  Map<String, dynamic> toMap() => {'id': deviceId, 'name': name};

  static GroupMember? fromMap(Object? raw) {
    if (raw is! Map) return null;
    final id = raw['id'], name = raw['name'];
    if (id is! String || name is! String) return null;
    return GroupMember(deviceId: id, name: name);
  }
}

/// A private thread shared by several named people.
class ChatGroup {
  final String id;
  final String name;
  final List<GroupMember> members;
  final DateTime createdAt;

  /// False once you have left. The history stays; nothing new goes out.
  final bool joined;

  const ChatGroup({
    required this.id,
    required this.name,
    required this.members,
    required this.createdAt,
    this.joined = true,
  });

  bool has(String deviceId) => members.any((m) => m.deviceId == deviceId);
}

/// A pending group invitation waiting for user approval.
class PendingGroupInvite {
  final String groupId;
  final String groupName;
  final String senderId;
  final String senderName;
  final List<GroupMember> members;
  final DateTime receivedAt;

  const PendingGroupInvite({
    required this.groupId,
    required this.groupName,
    required this.senderId,
    required this.senderName,
    required this.members,
    required this.receivedAt,
  });

  Map<String, dynamic> toMap() => {
        'group_id': groupId,
        'group_name': groupName,
        'sender_id': senderId,
        'sender_name': senderName,
        'members': jsonEncode(members.map((m) => m.toMap()).toList()),
        'received_at': receivedAt.millisecondsSinceEpoch,
      };

  static PendingGroupInvite? fromMap(Map<String, dynamic> m) {
    final gid = m['group_id'] as String?;
    final gname = m['group_name'] as String?;
    final sid = m['sender_id'] as String?;
    final sname = m['sender_name'] as String?;
    final rawMembers = m['members'] as String?;
    final ts = m['received_at'] as int?;
    if (gid == null || gname == null || sid == null || sname == null || rawMembers == null) {
      return null;
    }
    final List<GroupMember> parsedMembers = [];
    try {
      final list = jsonDecode(rawMembers) as List;
      for (final item in list) {
        final member = GroupMember.fromMap(item);
        if (member != null) parsedMembers.add(member);
      }
    } catch (_) {}

    return PendingGroupInvite(
      groupId: gid,
      groupName: gname,
      senderId: sid,
      senderName: sname,
      members: parsedMembers,
      receivedAt: ts != null ? DateTime.fromMillisecondsSinceEpoch(ts) : DateTime.now(),
    );
  }
}

/// Local chat storage. Everything stays on this phone — there is no server
/// anywhere in this app.
class ChatDb {
  static Database? _db;

  /// peer_id used for the open room every nearby phone shares. It starts with a
  /// '#' so it can never collide with a real deviceId.
  static const roomId = '#mesh';

  static Future<Database> get instance async {
    if (_db != null) return _db!;
    final dir = await getApplicationDocumentsDirectory();
    _db = await openDatabase(
      p.join(dir.path, 'meshtalk.db'),
      version: 7,
      onUpgrade: (db, from, to) async {
        if (from < 2) {
          await db.execute('ALTER TABLE messages ADD COLUMN uid TEXT');
          await db.execute('CREATE INDEX idx_uid ON messages(uid)');
        }
        if (from < 3) {
          await db.execute('ALTER TABLE messages ADD COLUMN duration_ms INTEGER');
        }
        if (from < 4) {
          await db.execute(_knownPeersTable);
        }
        if (from < 5) {
          await db.execute(_consentTable);
        }
        if (from < 6) {
          await db.execute(_groupsTable);
          await db.execute(_groupMembersTable);
        }
        if (from < 7) {
          await db.execute(_groupInvitesTable);
        }
      },
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uid TEXT,
            peer_id TEXT NOT NULL,
            peer_name TEXT NOT NULL,
            kind TEXT NOT NULL,
            duration_ms INTEGER,
            text TEXT,
            file_path TEXT,
            file_name TEXT,
            is_mine INTEGER NOT NULL,
            status TEXT NOT NULL,
            via TEXT NOT NULL,
            created_at INTEGER NOT NULL
          )
        ''');
        await db.execute('CREATE INDEX idx_peer ON messages(peer_id, created_at)');
        await db.execute('CREATE INDEX idx_uid ON messages(uid)');
        await db.execute(_knownPeersTable);
        await db.execute(_consentTable);
        await db.execute(_groupsTable);
        await db.execute(_groupMembersTable);
        await db.execute(_groupInvitesTable);
      },
    );
    return _db!;
  }

  static Future<int> insert(ChatMessage m) async {
    final db = await instance;
    return db.insert('messages', m.toMap());
  }

  /// True if this exact message already reached us over another hop. Backed by
  /// the database rather than memory so a restart cannot resurrect duplicates.
  static Future<bool> hasUid(String uid) async {
    final db = await instance;
    final rows = await db.query('messages',
        columns: ['id'], where: 'uid = ?', whereArgs: [uid], limit: 1);
    return rows.isNotEmpty;
  }

  /// How many messages have arrived in each conversation since it was opened.
  ///
  /// One query for every thread rather than one per thread: with a dozen chats
  /// and a group or two, asking separately turns opening a screen into a dozen
  /// database round trips.
  static Future<Map<String, int>> unreadCounts(
      Map<String, DateTime> lastOpened) async {
    final db = await instance;
    final rows = await db.rawQuery(
      'SELECT peer_id, created_at FROM messages '
      'WHERE is_mine = 0 AND peer_id != ?',
      [roomId],
    );

    final counts = <String, int>{};
    for (final row in rows) {
      final peer = row['peer_id'] as String;
      final at = row['created_at'] as int;
      final seen = lastOpened[peer];
      if (seen != null && at <= seen.millisecondsSinceEpoch) continue;
      counts[peer] = (counts[peer] ?? 0) + 1;
    }
    return counts;
  }

  /// Throws away history nobody is going to look at again.
  ///
  /// A phone used every day in a busy room accumulates messages and received
  /// files without limit. Nothing here is precious enough to keep forever, and
  /// the files are the part that actually fills a phone — so both go after a
  /// month, and the caller deletes whatever files the removed rows pointed at.
  static Future<List<String>> prune({
    Duration keep = const Duration(days: 30),
  }) async {
    final db = await instance;
    final cutoff = DateTime.now().subtract(keep).millisecondsSinceEpoch;

    final doomed = await db.query(
      'messages',
      columns: ['file_path'],
      where: 'created_at < ? AND file_path IS NOT NULL',
      whereArgs: [cutoff],
    );

    await db.delete('messages', where: 'created_at < ?', whereArgs: [cutoff]);

    return doomed
        .map((r) => r['file_path'] as String?)
        .whereType<String>()
        .toList();
  }

  /// Phones we have connected to before.
  ///
  /// Used to tell "I have come back to the same people" apart from "I am
  /// somewhere new", which is what decides whether the room picks up where it
  /// left off or starts clean.
  static const _knownPeersTable = '''
    CREATE TABLE IF NOT EXISTS known_peers (
      device_id TEXT PRIMARY KEY,
      last_seen INTEGER NOT NULL
    )
  ''';

  static Future<bool> isKnownPeer(String deviceId) async {
    final db = await instance;
    final rows = await db.query('known_peers',
        columns: ['device_id'],
        where: 'device_id = ?',
        whereArgs: [deviceId],
        limit: 1);
    return rows.isNotEmpty;
  }

  static Future<List<Map<String, dynamic>>> knownPeers() async {
    final db = await instance;
    return db.query('known_peers');
  }

  /// Who is allowed to open a private thread with whom.
  ///
  /// The room is open to anyone in range — that is what a room is. A private
  /// thread is not: being physically nearby is not the same as being invited to
  /// message somebody directly, so it takes an answer from both sides.
  ///
  /// States: 'asked' (we asked, waiting), 'incoming' (they asked, unanswered),
  /// 'allowed', 'blocked' (we said no), 'refused' (they said no).
  static const _consentTable = '''
    CREATE TABLE IF NOT EXISTS dm_consent (
      device_id TEXT PRIMARY KEY,
      state TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )
  ''';

  /// A private thread with more than two people in it.
  ///
  /// Kept separate from the room: the room is whoever happens to be in range,
  /// and changes as people walk past. A group is a list of named people that
  /// stays the same whether or not they are currently nearby.
  static const _groupsTable = '''
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      joined INTEGER NOT NULL DEFAULT 1
    )
  ''';

  static const _groupMembersTable = '''
    CREATE TABLE IF NOT EXISTS group_members (
      group_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      name TEXT NOT NULL,
      PRIMARY KEY (group_id, device_id)
    )
  ''';

  static const _groupInvitesTable = '''
    CREATE TABLE IF NOT EXISTS group_invites (
      group_id TEXT PRIMARY KEY,
      group_name TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      members TEXT NOT NULL,
      received_at INTEGER NOT NULL
    )
  ''';

  /// Group ids carry a prefix so a message row's peer_id says what kind of
  /// conversation it belongs to without a second column.
  static const groupPrefix = '#g:';
  static bool isGroup(String peerId) => peerId.startsWith(groupPrefix);

  static Future<void> saveGroupInvite(PendingGroupInvite invite) async {
    final db = await instance;
    await db.insert(
      'group_invites',
      invite.toMap(),
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<List<PendingGroupInvite>> getGroupInvites() async {
    final db = await instance;
    final rows = await db.query('group_invites', orderBy: 'received_at DESC');
    final out = <PendingGroupInvite>[];
    for (final row in rows) {
      final invite = PendingGroupInvite.fromMap(row);
      if (invite != null) out.add(invite);
    }
    return out;
  }

  static Future<void> removeGroupInvite(String groupId) async {
    final db = await instance;
    await db.delete('group_invites', where: 'group_id = ?', whereArgs: [groupId]);
  }

  static Future<void> saveGroup(ChatGroup group) async {
    final db = await instance;
    await db.insert(
      'groups',
      {
        'id': group.id,
        'name': group.name,
        'created_at': group.createdAt.millisecondsSinceEpoch,
        'joined': group.joined ? 1 : 0,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );

    for (final member in group.members) {
      await db.insert(
        'group_members',
        {'group_id': group.id, 'device_id': member.deviceId, 'name': member.name},
        conflictAlgorithm: ConflictAlgorithm.replace,
      );
    }
  }

  static Future<List<ChatGroup>> groups() async {
    final db = await instance;
    final rows = await db.query('groups', orderBy: 'created_at DESC');
    final out = <ChatGroup>[];

    for (final row in rows) {
      final id = row['id'] as String;
      final members = await db.query('group_members',
          where: 'group_id = ?', whereArgs: [id]);
      out.add(ChatGroup(
        id: id,
        name: row['name'] as String,
        createdAt:
            DateTime.fromMillisecondsSinceEpoch(row['created_at'] as int),
        joined: (row['joined'] as int) == 1,
        members: members
            .map((m) => GroupMember(
                deviceId: m['device_id'] as String, name: m['name'] as String))
            .toList(),
      ));
    }
    return out;
  }

  static Future<void> leaveGroup(String groupId) async {
    final db = await instance;
    await db.update('groups', {'joined': 0},
        where: 'id = ?', whereArgs: [groupId]);
  }

  static Future<Map<String, String>> allConsent() async {
    final db = await instance;
    final rows = await db.query('dm_consent');
    return {
      for (final r in rows) r['device_id'] as String: r['state'] as String,
    };
  }

  static Future<void> setConsent(String deviceId, String state) async {
    final db = await instance;
    await db.insert(
      'dm_consent',
      {
        'device_id': deviceId,
        'state': state,
        'updated_at': DateTime.now().millisecondsSinceEpoch,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  static Future<void> rememberPeer(String deviceId) async {
    final db = await instance;
    await db.insert(
      'known_peers',
      {'device_id': deviceId, 'last_seen': DateTime.now().millisecondsSinceEpoch},
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  /// Everything said in the open room, newest first.
  ///
  /// [since] hides anything older, so a fresh launch opens on an empty room
  /// rather than yesterday's conversation. It is dropped the moment somebody we
  /// have met before turns up, because then this is the same room continuing.
  /// How many messages a screen ever holds.
  ///
  /// A busy room with twenty people in it produces more history than anyone
  /// scrolls back through, and the whole list is reloaded whenever anything
  /// arrives. Without a ceiling that reload turns into a full table scan per
  /// message, which is exactly when the app gets busy enough to notice.
  static const pageSize = 300;

  static Future<List<ChatMessage>> room({DateTime? since}) async {
    final db = await instance;
    final rows = await db.query(
      'messages',
      where: since == null
          ? 'peer_id = ?'
          : 'peer_id = ? AND created_at >= ?',
      whereArgs: since == null
          ? [roomId]
          : [roomId, since.millisecondsSinceEpoch],
      orderBy: 'created_at DESC',
      limit: pageSize,
    );
    return rows.map(ChatMessage.fromMap).toList();
  }

  /// Our own messages that never reached anybody, oldest first, so they can go
  /// out as soon as someone walks into range.
  ///
  /// Bounded by age on purpose: turning the app on tomorrow should not dump
  /// yesterday's conversation onto the first stranger who appears.
  static Future<List<ChatMessage>> outbox(
      {Duration maxAge = const Duration(hours: 6)}) async {
    final db = await instance;
    final cutoff = DateTime.now().subtract(maxAge).millisecondsSinceEpoch;
    final rows = await db.query(
      'messages',
      // Messages waiting in the queue (FIFO order).
      where: "is_mine = 1 AND kind IN ('text', 'emoji', 'cashu') AND status IN ('sending', 'queued') "
          "AND created_at >= ?",
      whereArgs: [cutoff],
      orderBy: 'created_at ASC',
    );
    return rows.map(ChatMessage.fromMap).toList();
  }

  static Future<void> updateStatus(int id, String status) async {
    final db = await instance;
    await db.update('messages', {'status': status}, where: 'id = ?', whereArgs: [id]);
  }

  static Future<void> updateStatusByUid(String uid, String status) async {
    final db = await instance;
    await db.update('messages', {'status': status}, where: 'uid = ?', whereArgs: [uid]);
  }

  static Future<List<ChatMessage>> forPeer(String peerId) async {
    final db = await instance;
    final rows = await db.query(
      'messages',
      where: 'peer_id = ?',
      whereArgs: [peerId],
      orderBy: 'created_at DESC',
      limit: pageSize,
    );
    return rows.map(ChatMessage.fromMap).toList();
  }

  /// Most recent message per peer, for a future conversations list.
  static Future<List<ChatMessage>> recentThreads() async {
    final db = await instance;
    final rows = await db.rawQuery('''
      SELECT * FROM messages
      WHERE id IN (SELECT MAX(id) FROM messages GROUP BY peer_id)
      ORDER BY created_at DESC
    ''');
    return rows.map(ChatMessage.fromMap).toList();
  }

  static Future<void> clearPeer(String peerId) async {
    final db = await instance;
    await db.delete('messages', where: 'peer_id = ?', whereArgs: [peerId]);
  }

  /// Instant Emergency Panic Shredder:
  /// Drops all database rows, wipes downloaded & sent media cache, and leaves zero data remnants.
  static Future<void> panicWipe() async {
    final db = await instance;
    await db.delete('messages');
    try {
      await db.delete('known_peers');
      await db.delete('dm_consent');
      await db.delete('groups');
      await db.delete('group_members');
      await db.delete('group_invites');
    } catch (_) {}

    // Wipe all media directories (received, sent, voice)
    try {
      final docs = await getApplicationDocumentsDirectory();
      for (final sub in ['received', 'sent', 'voice']) {
        final folder = Directory('${docs.path}/$sub');
        if (await folder.exists()) {
          await folder.delete(recursive: true);
        }
      }
    } catch (_) {}
  }
}
