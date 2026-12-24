import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../clay.dart';
import '../db.dart';
import '../main.dart';
import '../mesh_service.dart';
import '../theme.dart';
import 'chat_screen.dart';
import 'group_screen.dart';
import 'pick_people.dart';

/// The private side: who is actually within reach, and a thread with each of
/// them that nobody else in the room can read.
class PeopleView extends StatefulWidget {
  const PeopleView({super.key});

  @override
  State<PeopleView> createState() => _PeopleViewState();
}

class _PeopleViewState extends State<PeopleView> with SingleTickerProviderStateMixin {
  late final AnimationController _sweep =
      AnimationController(vsync: this, duration: const Duration(seconds: 5))..repeat();
  late final TextEditingController _searchCtrl = TextEditingController();
  String _query = '';

  @override
  void initState() {
    super.initState();
    _searchCtrl.addListener(() {
      setState(() {
        _query = _searchCtrl.text.trim().toLowerCase();
      });
    });
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    _sweep.dispose();
    super.dispose();
  }

  /// Tapping somebody does not drop you into their messages.
  ///
  /// Being in range is not an invitation, so the first tap only asks. The
  /// thread opens once they have said yes.
  Future<void> _openThread(NearbyPeer peer) async {
    Feel.tap();

    switch (mesh.consentWith(peer.deviceId)) {
      case 'allowed':
        break;
      case 'incoming':
        await _answerRequest(peer);
        return;
      case 'asked':
        mesh.statusLine = 'Waiting for ${peer.name} to accept';
        return;
      case 'refused':
        mesh.statusLine = '${peer.name} declined a private chat';
        return;
      case 'blocked':
        await _confirmUnblock(peer);
        return;
      default:
        // The service reports the outcome itself — it knows whether the ask
        // actually reached them.
        await mesh.askToChatPrivately(peer.deviceId);
        return;
    }

    await mesh.openChat(peer.deviceId);
    if (!mounted) return;
    await Navigator.of(context)
        .push(clayRoute(ChatScreen(peerDeviceId: peer.deviceId)));
    mesh.closeChat();
  }

  Future<void> _answerRequest(NearbyPeer peer) async {
    final allow = await showDialog<bool>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.55),
      builder: (context) => Dialog(
        backgroundColor: Colors.transparent,
        insetPadding: const EdgeInsets.symmetric(horizontal: 28),
        child: ClayCard(
          radius: 28,
          padding: const EdgeInsets.fromLTRB(22, 24, 22, 16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.lock_outline_rounded,
                      color: tone.violet, size: 20),
                  const SizedBox(width: 9),
                  Expanded(
                    child: Text('${peer.name} wants to chat privately',
                        style: T.head(17)),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                'Only the two of you will see these messages — they do not go '
                'through anyone else, and they never appear in the room.',
                style: T.body(13, c: tone.dim),
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.pop(context, false),
                    child: Text('Ignore', style: T.body(14, c: tone.dim)),
                  ),
                  const SizedBox(width: 4),
                  FilledButton(
                    onPressed: () => Navigator.pop(context, true),
                    style: FilledButton.styleFrom(
                      backgroundColor: tone.mint,
                      foregroundColor: tone.bgBottom,
                    ),
                    child: Text('Allow', style: T.head(14, c: tone.bgBottom)),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );

    if (allow == null) return;
    await mesh.answerPrivateRequest(peer.deviceId, allow);
    if (allow && mounted) await _openThread(peer);
  }

  Future<void> _confirmUnblock(NearbyPeer peer) async {
    final yes = await showDialog<bool>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.55),
      builder: (context) => AlertDialog(
        backgroundColor: tone.bgBottom,
        title: Text('Allow ${peer.name} again?', style: T.head(17)),
        content: Text('You turned down a private chat with them earlier.',
            style: T.body(13.5, c: tone.dim)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: Text('Keep blocked', style: T.body(14, c: tone.dim)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text('Allow', style: T.body(14, c: tone.mint)),
          ),
        ],
      ),
    );

    if (yes == true) await mesh.answerPrivateRequest(peer.deviceId, true);
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: mesh,
      builder: (context, _) {
        final peers = mesh.peers.values.toList()
          ..sort((a, b) => (b.connected ? 1 : 0).compareTo(a.connected ? 1 : 0));

        final groups = mesh.groups.where((g) => g.joined).toList();
        final invites = mesh.pendingGroupInvites;

        final allParticipants = mesh.participants.values.toList();
        final filtered = _query.isEmpty
            ? allParticipants
            : allParticipants
                .where((p) =>
                    p.displayName.toLowerCase().contains(_query) ||
                    p.deviceId.toLowerCase().contains(_query))
                .toList();

        final directList = filtered
            .where((p) => p.category == PresenceCategory.direct)
            .toList()
          ..sort((a, b) => a.displayName.compareTo(b.displayName));

        final meshList = filtered
            .where((p) => p.category == PresenceCategory.viaMesh)
            .toList()
          ..sort((a, b) => a.hopCount.compareTo(b.hopCount));

        final reconnectingList = filtered
            .where((p) => p.category == PresenceCategory.reconnecting)
            .toList();

        final lastSeenList = filtered
            .where((p) => p.category == PresenceCategory.lastSeen)
            .toList()
          ..sort((a, b) => b.lastSeenAt.compareTo(a.lastSeenAt));

        final totalReachable = mesh.reachableParticipantCount;
        final totalKnown = mesh.totalKnownCount;

        return CustomScrollView(
          slivers: [
            SliverPadding(
              padding: const EdgeInsets.fromLTRB(14, 4, 14, 0),
              sliver: SliverToBoxAdapter(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _searchBar(),
                    _rosterMetrics(
                      filteredCount: filtered.length,
                      reachableCount: totalReachable,
                      totalCount: totalKnown,
                    ),
                    if (_query.isEmpty) ...[
                      _radar(peers),
                      const SizedBox(height: 18),
                      if (invites.isNotEmpty) ...[
                        _sectionLabel('Group Invitations'),
                        for (final invite in invites) _groupInviteCard(invite),
                        const SizedBox(height: 8),
                      ],
                      if (groups.isNotEmpty) ...[
                        _sectionLabel('Groups'),
                        for (final group in groups) _groupCard(group),
                        const SizedBox(height: 8),
                      ],
                      _newGroupButton(),
                      const SizedBox(height: 14),
                    ],
                    if (filtered.isEmpty && _query.isEmpty) _empty(),
                  ],
                ),
              ),
            ),
            if (directList.isNotEmpty) ...[
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 6),
                sliver: SliverToBoxAdapter(
                  child: _sectionLabel('Direct Radio Neighbors (${directList.length})'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => _participantCard(directList[i]),
                    childCount: directList.length,
                  ),
                ),
              ),
            ],
            if (meshList.isNotEmpty) ...[
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                sliver: SliverToBoxAdapter(
                  child: _sectionLabel('Via Mesh (${meshList.length})'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => _participantCard(meshList[i]),
                    childCount: meshList.length,
                  ),
                ),
              ),
            ],
            if (reconnectingList.isNotEmpty) ...[
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                sliver: SliverToBoxAdapter(
                  child: _sectionLabel('Reconnecting (${reconnectingList.length})'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 14),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => _participantCard(reconnectingList[i]),
                    childCount: reconnectingList.length,
                  ),
                ),
              ),
            ],
            if (lastSeenList.isNotEmpty) ...[
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
                sliver: SliverToBoxAdapter(
                  child: _sectionLabel('Last Seen (${lastSeenList.length})'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(14, 0, 14, 24),
                sliver: SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (_, i) => _participantCard(lastSeenList[i]),
                    childCount: lastSeenList.length,
                  ),
                ),
              ),
            ],
          ],
        );
      },
    );
  }

  Widget _groupInviteCard(PendingGroupInvite invite) => ClayCard(
        radius: 22,
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
        margin: const EdgeInsets.only(bottom: 10),
        tint: tone.violet,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.group_add_rounded, color: tone.violet, size: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(invite.groupName, style: T.head(15)),
                      const SizedBox(height: 2),
                      Text(
                        'Invited by ${invite.senderName} · ${invite.members.length} members',
                        style: T.data(11, c: tone.dim),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => mesh.declineGroupInvite(invite.groupId),
                  child: Text('Decline', style: T.body(13, c: tone.dim)),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  onPressed: () => mesh.acceptGroupInvite(invite.groupId),
                  style: FilledButton.styleFrom(
                    backgroundColor: tone.mint,
                    foregroundColor: tone.bgBottom,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  ),
                  child: Text('Accept', style: T.head(13, c: tone.bgBottom)),
                ),
              ],
            ),
          ],
        ),
      );

  Widget _radar(List<NearbyPeer> peers) => SizedBox(
        height: 230,
        child: LayoutBuilder(
          builder: (context, box) {
            final side = math.min(box.maxWidth, box.maxHeight);
            return Center(
              child: SizedBox(
                width: side,
                height: side,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    RepaintBoundary(
                      child: AnimatedBuilder(
                        animation: _sweep,
                        builder: (_, __) => CustomPaint(
                          size: Size.square(side),
                          painter: _RadarPainter(_sweep.value),
                        ),
                      ),
                    ),
                    for (var i = 0; i < peers.length; i++)
                      _dot(peers[i], i, math.max(peers.length, 1), side),
                  ],
                ),
              ),
            );
          },
        ),
      );

  /// Nearby Connections does not report signal strength, so a distance here
  /// would be invented. Peers are spaced evenly around the dial instead —
  /// honest about what we know, and stable so nobody drifts out from under a
  /// finger reaching for them.
  Widget _dot(NearbyPeer peer, int index, int count, double field) {
    // One ring holds about eight faces before they start overlapping, so a
    // crowd spills onto further rings rather than piling up on one.
    const perRing = 8;
    final ring = index ~/ perRing;
    final onThisRing = math.min(perRing, count - ring * perRing);
    final place = index % perRing;

    final angle = (place / onThisRing) * 2 * math.pi - math.pi / 2;
    final rings = (count / perRing).ceil();
    final outer = (field / 2 - 34);
    final radius = rings == 1
        ? outer * 0.66
        : outer * (0.34 + 0.60 * (ring / math.max(rings - 1, 1)));
    final color = mesh.canChatPrivately(peer.deviceId)
        ? tone.mint
        : peer.connected
            ? tone.dim
            : tone.faint;

    return Transform.translate(
      offset: Offset(math.cos(angle) * radius, math.sin(angle) * radius),
      child: GestureDetector(
        onTap: () => _openThread(peer),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 40,
              height: 40,
              decoration: BoxDecoration(
                color: tone.bgBottom.withValues(alpha: 0.7),
                shape: BoxShape.circle,
                border: Border.all(color: color, width: 1.4),
                boxShadow: [
                  BoxShadow(color: color.withValues(alpha: 0.35), blurRadius: 14),
                ],
              ),
              alignment: Alignment.center,
              child: peer.connecting
                  ? SizedBox(
                      width: 15,
                      height: 15,
                      child: CircularProgressIndicator(strokeWidth: 2, color: tone.amber),
                    )
                  : Text(_initial(peer.name), style: T.head(16, c: color)),
            ),
            const SizedBox(height: 5),
            SizedBox(
              width: 74,
              child: Text(peer.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: T.data(9.5)),
            ),
          ],
        ),
      ),
    );
  }

  String _subtitle(NearbyPeer peer) {
    if (peer.connecting) {
      return peer.attempts > 1
          ? 'reconnecting (attempt ${peer.attempts})…'
          : 'connecting…';
    }

    if (!peer.connected) {
      return peer.attempts == 0
          ? 'in range · linking…'
          : 'out of range · retrying automatically (attempt ${peer.attempts})';
    }

    return switch (mesh.consentWith(peer.deviceId)) {
      'allowed' => 'private chat open · tap to read it',
      'incoming' => 'wants a private chat · tap to answer',
      'asked' => 'asked · waiting for them to accept',
      'refused' => 'they declined a private chat',
      'blocked' => 'you turned them down · tap to undo',
      _ => 'in range · tap to ask for a private chat',
    };
  }

  Color _subtitleColour(NearbyPeer peer) {
    if (!peer.connected) return tone.dim;
    return switch (mesh.consentWith(peer.deviceId)) {
      'allowed' => tone.mint,
      'incoming' => tone.violet,
      'refused' || 'blocked' => tone.red,
      _ => tone.dim,
    };
  }

  Widget _sectionLabel(String text) => Padding(
        padding: const EdgeInsets.fromLTRB(6, 4, 0, 10),
        child: Text(text, style: T.head(14, c: tone.dim)),
      );

  Widget _newGroupButton() => ClayCard(
        radius: 22,

        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        onTap: _createGroup,
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: tone.primary.withValues(alpha: 0.16),
              ),
              alignment: Alignment.center,
              child: Icon(Icons.group_add_rounded, size: 20, color: tone.primary),
            ),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('New group', style: T.head(15.5)),
                  const SizedBox(height: 3),
                  Text('A private thread with several people',
                      style: T.data(10.5, c: tone.dim)),
                ],
              ),
            ),
          ],
        ),
      );

  Future<void> _createGroup() async {
    Feel.tap();
    final picked = await PickPeople.show(context, title: 'New group');
    if (picked == null || picked.isEmpty) return;

    // The sheet returns the name first when it was also naming the group.
    var name = 'Group';
    final members = <String>[];
    for (final entry in picked) {
      if (entry.startsWith('name:')) {
        name = entry.substring(5);
      } else {
        members.add(entry);
      }
    }

    final group = await mesh.createGroup(name, members);
    if (group == null || !mounted) return;
    await _openGroup(group.id);
  }

  Future<void> _openGroup(String groupId) async {
    await mesh.openChat(groupId);
    if (!mounted) return;
    await Navigator.of(context).push(clayRoute(GroupScreen(groupId: groupId)));
    mesh.closeChat();
  }

  Widget _groupCard(ChatGroup group) {
    final here = group.members
        .where((m) => m.deviceId != mesh.deviceId)
        .where((m) => mesh.peers[m.deviceId]?.connected ?? false)
        .length;

    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: ClayCard(
        radius: 22,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        onTap: () => _openGroup(group.id),
        child: Row(
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [
                    tone.violet.withValues(alpha: 0.42),
                    tone.violet.withValues(alpha: 0.14),
                  ],
                ),
                border: Border.all(color: tone.violet.withValues(alpha: 0.45)),
              ),
              alignment: Alignment.center,
              child: Icon(Icons.groups_rounded, size: 20, color: tone.text),
            ),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(group.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.head(15.5)),
                  const SizedBox(height: 3),
                  Text(
                    '${group.members.length} people · '
                    '${here == 0 ? 'nobody in range' : '$here in range'}',
                    style: T.data(10.5, c: here > 0 ? tone.mint : tone.dim),
                  ),
                ],
              ),
            ),
            if (mesh.unreadFor(group.id) > 0)
              _unreadBadge(mesh.unreadFor(group.id))
            else
              Icon(Icons.chevron_right_rounded, color: tone.faint),
          ],
        ),
      ),
    );
  }

  Widget _unreadBadge(int count) => Container(
        constraints: const BoxConstraints(minWidth: 22),
        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
        decoration: BoxDecoration(
          color: tone.primary,
          borderRadius: BorderRadius.circular(999),
        ),
        alignment: Alignment.center,
        child: Text(count > 99 ? '99+' : '$count',
            style: T.data(10.5, c: tone.onPrimary, w: FontWeight.w700)),
      );

  Widget _searchBar() => ClayCard(
        radius: 18,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        margin: const EdgeInsets.only(bottom: 8),
        child: Row(
          children: [
            Icon(Icons.search_rounded, size: 20, color: tone.dim),
            const SizedBox(width: 10),
            Expanded(
              child: TextField(
                controller: _searchCtrl,
                style: T.body(13.5),
                decoration: InputDecoration(
                  hintText: 'Search people by name or ID…',
                  hintStyle: T.body(13.5, c: tone.dim),
                  border: InputBorder.none,
                  isDense: true,
                ),
              ),
            ),
            if (_query.isNotEmpty)
              GestureDetector(
                onTap: () {
                  Feel.tap();
                  _searchCtrl.clear();
                },
                child: Icon(Icons.close_rounded, size: 18, color: tone.dim),
              ),
          ],
        ),
      );

  Widget _rosterMetrics({
    required int filteredCount,
    required int reachableCount,
    required int totalCount,
  }) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12, left: 2, right: 2),
        child: Row(
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: tone.mint.withValues(alpha: 0.15),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: tone.mint.withValues(alpha: 0.3), width: 0.8),
              ),
              child: Text(
                '$reachableCount reachable nearby',
                style: T.data(10, c: tone.mint, w: FontWeight.w700),
              ),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: tone.surface.withValues(alpha: 0.5),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                '$totalCount known',
                style: T.data(10, c: tone.dim),
              ),
            ),
            const Spacer(),
            if (_query.isNotEmpty)
              Text(
                'Showing $filteredCount',
                style: T.data(10, c: tone.dim),
              ),
          ],
        ),
      );

  Widget _participantCard(ParticipantPresence p) {
    final directPeer = mesh.peers[p.deviceId];
    final isDirect = directPeer != null && (p.category == PresenceCategory.direct || directPeer.connected);
    final canChat = mesh.canChatPrivately(p.deviceId);

    final Color color;
    if (canChat) {
      color = tone.mint;
    } else if (isDirect) {
      color = directPeer.connected ? tone.dim : tone.amber;
    } else if (p.category == PresenceCategory.viaMesh) {
      color = tone.cyan;
    } else if (p.category == PresenceCategory.reconnecting) {
      color = tone.amber;
    } else {
      color = tone.faint;
    }

    String subtitleText;
    Color subtitleColor = tone.dim;

    if (isDirect) {
      subtitleText = _subtitle(directPeer);
      subtitleColor = _subtitleColour(directPeer);
    } else if (p.category == PresenceCategory.viaMesh) {
      subtitleText = '${p.hopCount} ${p.hopCount == 1 ? "hop" : "hops"} away via mesh';
      subtitleColor = tone.cyan;
    } else if (p.category == PresenceCategory.reconnecting) {
      subtitleText = 'connection lost · reconnecting…';
      subtitleColor = tone.amber;
    } else {
      final ago = _formatAgo(p.lastSeenAt);
      subtitleText = 'offline · last seen $ago';
      subtitleColor = tone.faint;
    }

    return Padding(
      key: ValueKey(p.deviceId),
      padding: const EdgeInsets.only(bottom: 10),
      child: ClayCard(
        radius: 22,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        onTap: () {
          if (directPeer != null) {
            _openThread(directPeer);
          } else {
            Feel.tap();
            _showParticipantDetails(p);
          }
        },
        child: Row(
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Container(
                  width: 42,
                  height: 42,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [
                        color.withValues(alpha: 0.42),
                        color.withValues(alpha: 0.14),
                      ],
                    ),
                    border: Border.all(color: color.withValues(alpha: 0.45)),
                  ),
                  alignment: Alignment.center,
                  child: Text(_initial(p.displayName), style: T.head(17, c: tone.text)),
                ),
                if (p.hopCount > 0)
                  Positioned(
                    right: -2,
                    bottom: -2,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                      decoration: BoxDecoration(
                        color: tone.bgBottom,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: tone.cyan.withValues(alpha: 0.7), width: 0.8),
                      ),
                      child: Text(
                        '${p.hopCount}h',
                        style: T.data(8, c: tone.cyan, w: FontWeight.w800),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(width: 13),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: Text(
                          p.displayName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.head(15.5),
                        ),
                      ),
                      if (p.rssi != null) ...[
                        const SizedBox(width: 6),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                          decoration: BoxDecoration(
                            color: tone.surface.withValues(alpha: 0.5),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            '${p.rssi} dBm',
                            style: T.data(8.5, c: tone.dim),
                          ),
                        ),
                      ],
                    ],
                  ),
                  const SizedBox(height: 3),
                  Text(
                    subtitleText,
                    style: T.data(10.5, c: subtitleColor),
                  ),
                ],
              ),
            ),
            if (mesh.unreadFor(p.deviceId) > 0) ...[
              _unreadBadge(mesh.unreadFor(p.deviceId)),
              const SizedBox(width: 8),
            ],
            if (isDirect && !directPeer.connected)
              ClayButton(
                icon: directPeer.connecting
                    ? Icons.more_horiz_rounded
                    : Icons.refresh_rounded,
                size: 38,
                tooltip: 'Try connecting again',
                onTap: directPeer.connecting
                    ? null
                    : () {
                        Feel.tap();
                        mesh.retryConnect(directPeer.deviceId);
                      },
              )
            else if (mesh.consentWith(p.deviceId) == 'incoming')
              ClayPill(
                tint: tone.violet,
                child: Text('asked you',
                    style: T.data(9.5, c: tone.text, w: FontWeight.w700)),
              )
            else
              Icon(Icons.chevron_right_rounded, color: tone.faint),
          ],
        ),
      ),
    );
  }

  void _showParticipantDetails(ParticipantPresence p) {
    showDialog(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.55),
      builder: (context) => AlertDialog(
        backgroundColor: tone.bgBottom,
        title: Row(
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: tone.cyan.withValues(alpha: 0.2),
              ),
              alignment: Alignment.center,
              child: Text(_initial(p.displayName), style: T.head(14, c: tone.cyan)),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(p.displayName, style: T.head(17)),
            ),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Device ID: ${p.deviceId}', style: T.data(11, c: tone.dim)),
            const SizedBox(height: 8),
            Text('Reachability: ${p.categoryLabel}', style: T.body(13, c: tone.text)),
            const SizedBox(height: 4),
            Text('Last seen: ${_formatAgo(p.lastSeenAt)}', style: T.data(11, c: tone.dim)),
            if (p.hopCount > 1) ...[
              const SizedBox(height: 8),
              Text(
                'This participant is ${p.hopCount} hops away across the mesh gossip relay. Move into direct radio range to initiate a private direct chat.',
                style: T.body(12, c: tone.dim),
              ),
            ],
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: Text('Close', style: T.body(14, c: tone.dim)),
          ),
        ],
      ),
    );
  }

  String _formatAgo(DateTime dt) {
    final diff = DateTime.now().difference(dt);
    if (diff.inSeconds < 60) return 'just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    return '${diff.inDays}d ago';
  }

  Widget _empty() => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 30, vertical: 10),
        child: Column(
          children: [
            Text('No one nearby yet', textAlign: TextAlign.center, style: T.head(18)),
            const SizedBox(height: 9),
            Text(
              'Phones running chitchat appear here on their own — there is nothing '
              'to pair and no code to type. Private threads stay between the two '
              'of you; the room never sees them.',
              textAlign: TextAlign.center,
              style: T.body(13, c: tone.dim),
            ),
          ],
        ),
      );

  static String _initial(String name) =>
      name.trim().isEmpty ? '?' : name.trim().characters.first.toUpperCase();
}

class _RadarPainter extends CustomPainter {
  final double t;
  _RadarPainter(this.t);

  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final r = size.width / 2;

    final ring = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    for (var i = 1; i <= 4; i++) {
      canvas.drawCircle(
        center,
        r * i / 4,
        ring..color = Colors.white.withValues(alpha: 0.12 - i * 0.015),
      );
    }

    final angle = t * 2 * math.pi;
    canvas.drawCircle(
      center,
      r,
      Paint()
        ..shader = SweepGradient(
          startAngle: angle - 0.9,
          endAngle: angle,
          colors: [tone.mint.withValues(alpha: 0), tone.mint.withValues(alpha: 0.16)],
          // Without decal the gradient clamps its end colour across the rest of
          // the circle, and the sweep turns into a filled wedge.
          tileMode: TileMode.decal,
        ).createShader(Rect.fromCircle(center: center, radius: r)),
    );

    canvas.drawLine(
      center,
      center + Offset(math.cos(angle), math.sin(angle)) * r,
      Paint()
        ..strokeWidth = 1.4
        ..shader = LinearGradient(
          colors: [tone.mint.withValues(alpha: 0), tone.mint.withValues(alpha: 0.6)],
        ).createShader(Rect.fromCircle(center: center, radius: r)),
    );

    canvas.drawCircle(center, 6, Paint()..color = tone.amber);
    final pulse = t * 2 % 1;
    canvas.drawCircle(
      center,
      6 + 11 * (1 - pulse),
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.4
        ..color = tone.amber.withValues(alpha: pulse * 0.45),
    );
  }

  @override
  bool shouldRepaint(_RadarPainter old) => old.t != t;
}
