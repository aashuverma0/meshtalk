import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// Tells you something happened while you were looking elsewhere.
///
/// Deliberately narrow: the open room can be busy and buzzing for every line in
/// it would be unbearable, so only the two things aimed specifically at you get
/// through — somebody asking to talk privately, and a private message once they
/// are allowed to send one.
class Notify {
  static final _plugin = FlutterLocalNotificationsPlugin();
  static bool _ready = false;

  /// Separate channels so the two kinds can be silenced independently from
  /// Android's own settings.
  static const _requestChannel = AndroidNotificationChannel(
    'private_requests',
    'Private chat requests',
    description: 'Someone nearby wants to start a private chat',
    importance: Importance.high,
  );

  static const _messageChannel = AndroidNotificationChannel(
    'private_messages',
    'Private messages',
    description: 'Messages sent just to you',
    importance: Importance.high,
  );

  static Future<void> init() async {
    if (_ready) return;

    await _plugin.initialize(
      const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
    );

    final android = _plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    await android?.createNotificationChannel(_requestChannel);
    await android?.createNotificationChannel(_messageChannel);
    await android?.requestNotificationsPermission();

    _ready = true;
  }

  static Future<void> _show(
      int id, String title, String body, AndroidNotificationChannel channel) async {
    if (!_ready) return;
    await _plugin.show(
      id,
      title,
      body,
      NotificationDetails(
        android: AndroidNotificationDetails(
          channel.id,
          channel.name,
          channelDescription: channel.description,
          importance: Importance.high,
          priority: Priority.high,
          styleInformation: BigTextStyleInformation(body),
        ),
      ),
    );
  }

  static Future<void> privateRequest(String from) => _show(
        from.hashCode & 0x7fffffff,
        '$from wants to chat privately',
        'Open chitchat to allow or ignore it.',
        _requestChannel,
      );

  static Future<void> privateAccepted(String from) => _show(
        ('a$from').hashCode & 0x7fffffff,
        '$from accepted your private chat',
        'You can message each other now.',
        _requestChannel,
      );

  static Future<void> privateMessage(String from, String preview) => _show(
        ('m$from').hashCode & 0x7fffffff,
        from,
        preview,
        _messageChannel,
      );

  static Future<void> groupDeclined(String from, String groupName) => _show(
        ('gd$from$groupName').hashCode & 0x7fffffff,
        'Group Invite Declined',
        '$from declined your invitation to join $groupName',
        _requestChannel,
      );

  static Future<void> clearFor(String from) async {
    if (!_ready) return;
    await _plugin.cancel(from.hashCode & 0x7fffffff);
    await _plugin.cancel(('m$from').hashCode & 0x7fffffff);
  }
}
