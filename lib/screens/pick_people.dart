import 'package:flutter/material.dart';

import '../clay.dart';
import '../main.dart';
import '../theme.dart';

/// Choose who goes into a group.
///
/// Only people who have already agreed to a private chat appear. Putting
/// somebody into a thread they never opted into would undo the point of asking
/// first, so the list simply cannot offer them.
class PickPeople extends StatefulWidget {
  final String title;
  final Set<String> exclude;

  const PickPeople({super.key, required this.title, this.exclude = const {}});

  static Future<List<String>?> show(
    BuildContext context, {
    required String title,
    Set<String> exclude = const {},
  }) =>
      showModalBottomSheet<List<String>>(
        context: context,
        backgroundColor: Colors.transparent,
        barrierColor: Colors.black.withValues(alpha: 0.45),
        isScrollControlled: true,
        builder: (_) => PickPeople(title: title, exclude: exclude),
      );

  @override
  State<PickPeople> createState() => _PickPeopleState();
}

class _PickPeopleState extends State<PickPeople> {
  final _chosen = <String>{};
  final _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  /// Whether this sheet is also naming a new group, or just adding to one.
  bool get _naming => widget.title.startsWith('New');

  @override
  Widget build(BuildContext context) {
    final available = mesh.peers.values
        .where((p) => mesh.canChatPrivately(p.deviceId))
        .where((p) => !widget.exclude.contains(p.deviceId))
        .toList();

    return Padding(
      padding: EdgeInsets.only(
        left: 12,
        right: 12,
        bottom: MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: ClayCard(
        radius: 30,
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(widget.title, style: T.head(19)),
            const SizedBox(height: 6),
            Text(
              available.isEmpty
                  ? 'Nobody to add yet. Open a private chat with someone first '
                      'and they will show up here.'
                  : 'Only people who accepted a private chat with you.',
              style: T.body(12.5, c: tone.dim),
            ),
            if (_naming && available.isNotEmpty) ...[
              const SizedBox(height: 16),
              ClayWell(
                child: TextField(
                  controller: _name,
                  style: T.body(15),
                  cursorColor: tone.primary,
                  textCapitalization: TextCapitalization.sentences,
                  maxLength: 30,
                  decoration: InputDecoration(
                    border: InputBorder.none,
                    isDense: true,
                    counterText: '',
                    hintText: 'Group name',
                    hintStyle: T.body(15, c: tone.faint),
                  ),
                ),
              ),
            ],
            if (available.isNotEmpty) ...[
              const SizedBox(height: 14),
              ConstrainedBox(
                constraints: BoxConstraints(
                  maxHeight: MediaQuery.of(context).size.height * 0.34,
                ),
                child: ListView.builder(
                  shrinkWrap: true,
                  itemCount: available.length,
                  itemBuilder: (_, i) {
                    final peer = available[i];
                    final on = _chosen.contains(peer.deviceId);

                    return GestureDetector(
                      onTap: () {
                        Feel.tap();
                        setState(() => on
                            ? _chosen.remove(peer.deviceId)
                            : _chosen.add(peer.deviceId));
                      },
                      behavior: HitTestBehavior.opaque,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 9),
                        child: Row(
                          children: [
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 150),
                              width: 22,
                              height: 22,
                              decoration: BoxDecoration(
                                color: on ? tone.primary : Colors.transparent,
                                borderRadius: BorderRadius.circular(7),
                                border: Border.all(
                                  color: on ? tone.primary : tone.line,
                                  width: 1.6,
                                ),
                              ),
                              child: on
                                  ? Icon(Icons.check_rounded,
                                      size: 15, color: tone.onPrimary)
                                  : null,
                            ),
                            const SizedBox(width: 13),
                            Expanded(
                              child: Text(peer.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: T.body(15)),
                            ),
                            if (!peer.connected)
                              Text('out of range', style: T.data(9.5)),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              ),
            ],
            const SizedBox(height: 14),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: () => Navigator.pop(context),
                  child: Text('Cancel', style: T.body(14, c: tone.dim)),
                ),
                const SizedBox(width: 4),
                FilledButton(
                  onPressed: _chosen.isEmpty
                      ? null
                      : () {
                          Feel.ok();
                          Navigator.pop(context, [
                            if (_naming) 'name:${_name.text}',
                            ..._chosen,
                          ]);
                        },
                  style: FilledButton.styleFrom(
                    backgroundColor: tone.primary,
                    foregroundColor: tone.onPrimary,
                    disabledBackgroundColor: tone.sunken,
                    disabledForegroundColor: tone.faint,
                  ),
                  child: Text(
                    _naming ? 'Create' : 'Add',
                    style: T.head(14,
                        c: _chosen.isEmpty ? tone.faint : tone.onPrimary),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
