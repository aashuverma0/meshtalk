import 'package:flutter/material.dart';

import 'clay.dart';
import 'theme.dart';

/// Emoji, as the phone itself draws them.
///
/// The app used to ship hand-drawn 8-bit sprites. They were charming and tiny
/// on the wire, but they were also eight of them, frozen in a style nobody
/// else uses. Sending the actual character instead means every phone renders
/// it with its own current emoji font — full colour, up to date, and hundreds
/// to choose from — while the payload stays a couple of bytes.
class Emoji {
  static const categories = <String, List<String>>{
    'Smileys': [
      '😀', '😃', '😄', '😁', '😆', '😅', '🤣', '😂',
      '🙂', '🙃', '😉', '😊', '😇', '🥰', '😍', '🤩',
      '😘', '😗', '😚', '😋', '😛', '😜', '🤪', '😝',
      '🤗', '🤭', '🤫', '🤔', '🤐', '😐', '😑', '😶',
      '😏', '😒', '🙄', '😬', '😮‍💨', '🤥', '😌', '😔',
      '😪', '🤤', '😴', '😷', '🤒', '🤕', '🤢', '🤮',
      '🥵', '🥶', '😵', '🤯', '🤠', '🥳', '🥸', '😎',
      '🤓', '🧐', '😕', '😟', '🙁', '😮', '😯', '😲',
      '😳', '🥺', '😦', '😧', '😨', '😰', '😥', '😢',
      '😭', '😱', '😖', '😣', '😞', '😓', '😩', '😫',
      '🥱', '😤', '😡', '😠', '🤬', '😈', '💀', '☠️',
      '🤡', '👻', '👽', '🤖', '🎃', '😺', '😹', '😻',
      '🫨', '🫠', '🫡', '🫣', '🫢', '🫡',
    ],
    'Gestures': [
      '👋', '🤚', '🖐️', '✋', '🖖', '👌', '🤌', '🤏',
      '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆',
      '👇', '☝️', '👍', '👎', '✊', '👊', '🤛', '🤜',
      '🫸', '🫷', '🫳', '🫴',
      '👏', '🙌', '👐', '🤲', '🤝', '🙏', '💪', '🦾',
      '🫶', '🫰', '🤳', '💅', '👀', '🧠', '🫀', '👅',
    ],
    'Hearts': [
      '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍',
      '🩷', '🩵', '🩶',
      '🤎', '💔', '❣️', '💕', '💞', '💓', '💗', '💖',
      '💘', '💝', '💟', '♥️', '💋', '🫂', '👨‍❤️‍👨', '💐',
    ],
    'Animals': [
      '🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼',
      '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵', '🙈',
      '🙉', '🙊', '🐔', '🐧', '🐦', '🐤', '🦆', '🦅',
      '🪿', '🐦‍⬛', '🪽', '🪼', '🫎', '🦤', '🦣', '🦫',
      '🦉', '🦇', '🐺', '🐗', '🐴', '🦄', '🐝', '🪲',
      '🦋', '🐌', '🐞', '🐢', '🐍', '🦖', '🐙', '🦀',
      '🐬', '🐳', '🐋', '🦈', '🐊', '🐘', '🦒', '🦓',
    ],
    'Food': [
      '🍏', '🍎', '🍐', '🍊', '🍋', '🍌', '🍉', '🍇',
      '🍓', '🫐', '🍈', '🍒', '🍑', '🥭', '🍍', '🥥',
      '🥝', '🍅', '🥑', '🌽', '🥕', '🌶️', '🫚', '🫛',
      '🫒', '🍔', '🍟', '🍕', '🌭', '🥪', '🌮', '🌯',
      '🥙', '🫔', '🫕', '🍜', '🍲', '🍛', '🍣', '🍱',
      '🥟', '🍤', '🍚', '🍙', '🍩', '🍪', '🎂', '🍰',
      '🧁', '🍫', '🍬', '☕', '🍵', '🧋', '🧃', '🥤',
      '🍺', '🍻', '🥂', '🍷', '🥃', '🧊',
    ],
    'Fun': [
      '🔥', '✨', '⭐', '🌟', '💫', '⚡', '💥', '💯',
      '🎉', '🎊', '🎈', '🎁', '🏆', '🥇', '⚽', '🏀',
      '🏏', '🎮', '🎧', '🎵', '🎸', '🥁', '🎤', '🎬',
      '📸', '💡', '🔑', '🚀', '✈️', '🚗', '🏠', '🌈',
      '🪻', '🪭', '🪇', '🪈', '🪯', '🛜', '🪄', '🪅',
      '☀️', '🌙', '⛅', '🌧️', '❄️', '🌊', '🌸', '🌻',
      '💤', '💩', '👑', '💎', '🕐', '✅', '❌', '❓',
    ],
  };

  /// Everything, in one flat list.
  static final all = [
    for (final list in categories.values) ...list,
  ];

  /// What the old 8-bit sprites become, so a phone still running the previous
  /// build does not appear to send an empty box.
  static const _legacy = {
    'heart': '❤️', 'smile': '😄', 'fire': '🔥', 'star': '⭐',
    'bolt': '⚡', 'thumb': '👍', 'wave': '👋', 'skull': '💀',
    'lol': '😂', 'cool': '😎', 'wink': '😉', 'party': '🎉',
    'cat': '🐱', 'poop': '💩', 'alien': '👽', 'ghost': '👻',
    'robot': '🤖',
  };

  /// Turns whatever arrived over the wire into something drawable.
  static String resolve(String raw) => _legacy[raw] ?? raw;
}

/// One emoji, arriving with a little bounce.
///
/// The animation only runs when the bubble is first built, so a scrolling list
/// of old messages stays still — a chat where everything jiggles forever is
/// exhausting to read.
class EmojiBurst extends StatefulWidget {
  final String emoji;
  final double size;

  const EmojiBurst({super.key, required this.emoji, this.size = 64});

  @override
  State<EmojiBurst> createState() => _EmojiBurstState();
}

class _EmojiBurstState extends State<EmojiBurst> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 620),
  )..forward();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ScaleTransition(
        scale: CurvedAnimation(parent: _c, curve: Curves.elasticOut),
        child: Text(
          widget.emoji,
          style: TextStyle(fontSize: widget.size, height: 1.15),
        ),
      );
}

/// The picker: categories down the top, a scrolling grid underneath.
class EmojiSheet extends StatefulWidget {
  final void Function(String emoji) onPick;
  const EmojiSheet({super.key, required this.onPick});

  static Future<void> show(BuildContext context, void Function(String) onPick) =>
      showModalBottomSheet(
        context: context,
        backgroundColor: Colors.transparent,
        barrierColor: Colors.black.withValues(alpha: 0.4),
        isScrollControlled: true,
        builder: (_) => EmojiSheet(onPick: onPick),
      );

  @override
  State<EmojiSheet> createState() => _EmojiSheetState();
}

class _EmojiSheetState extends State<EmojiSheet> {
  String _category = Emoji.categories.keys.first;

  @override
  Widget build(BuildContext context) {
    final emojis = Emoji.categories[_category]!;

    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 0, 10, 14),
      child: ClayCard(
        radius: 30,
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 38,
              height: 4,
              decoration: BoxDecoration(
                color: tone.faint,
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 16),
            SizedBox(
              height: 36,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: [
                  for (final name in Emoji.categories.keys)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: GestureDetector(
                        onTap: () {
                          Feel.tap();
                          setState(() => _category = name);
                        },
                        behavior: HitTestBehavior.opaque,
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          padding:
                              const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                          decoration: BoxDecoration(
                            color: name == _category
                                ? tone.primary.withValues(alpha: 0.18)
                                : tone.sunken,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Text(
                            name,
                            style: T.body(12.5,
                                c: name == _category ? tone.primary : tone.dim,
                                w: name == _category
                                    ? FontWeight.w700
                                    : FontWeight.w500),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: MediaQuery.of(context).size.height * 0.34,
              child: GridView.builder(
                gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
                  maxCrossAxisExtent: 54,
                  mainAxisSpacing: 4,
                  crossAxisSpacing: 4,
                ),
                itemCount: emojis.length,
                itemBuilder: (_, i) => GestureDetector(
                  onTap: () {
                    Feel.ok();
                    Navigator.pop(context);
                    widget.onPick(emojis[i]);
                  },
                  behavior: HitTestBehavior.opaque,
                  child: Center(
                    child: Text(emojis[i],
                        style: const TextStyle(fontSize: 28, height: 1.2)),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
