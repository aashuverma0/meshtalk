import 'package:flutter/foundation.dart';
import 'package:flutter_foreground_task/flutter_foreground_task.dart';

/// Keeps chitchat running when it is not the app on screen.
///
/// Android stops a backgrounded app within seconds: the radios go quiet, the
/// mesh link drops, and a private message sent while you were reading something
/// else simply never arrives. A foreground service is the only way to stay
/// reachable, and it comes with a permanent notification — which is the honest
/// trade, since the phone is genuinely still listening.
class MeshBackground {
  static bool _configured = false;

  static void configure() {
    if (_configured) return;
    _configured = true;

    FlutterForegroundTask.init(
      androidNotificationOptions: AndroidNotificationOptions(
        channelId: 'mesh_service',
        channelName: 'Staying reachable',
        channelDescription:
            'Keeps chitchat listening for people nearby while it is in the background',
        // Low: the ongoing notice should sit quietly in the shade rather than
        // announce itself. The messages themselves are what deserve attention.
        channelImportance: NotificationChannelImportance.LOW,
        priority: NotificationPriority.LOW,
      ),
      iosNotificationOptions: const IOSNotificationOptions(),
      foregroundTaskOptions: ForegroundTaskOptions(
        eventAction: ForegroundTaskEventAction.nothing(),
        autoRunOnBoot: false,
        allowWakeLock: true,
        allowWifiLock: true,
      ),
    );
  }

  static Future<void> start() async {
    configure();
    if (await FlutterForegroundTask.isRunningService) return;

    // The plugin swallows its own failures into a result object rather than
    // throwing, so a silent no-op is the default way for this to go wrong.
    final result = await FlutterForegroundTask.startService(
      serviceId: 3411,
      notificationTitle: 'chitchat is listening',
      notificationText: 'You can still be reached by people nearby',
    );

    if (result is ServiceRequestFailure) {
      lastError = result.error.toString();
      debugPrint('chitchat: foreground service did not start — $lastError');
    }
  }

  /// Why the background service is not running, if it is not.
  static String? lastError;

  static Future<void> stop() async {
    if (await FlutterForegroundTask.isRunningService) {
      await FlutterForegroundTask.stopService();
    }
  }

  /// Checks whether the app is exempt from OEM battery optimizations.
  static Future<bool> isIgnoringBatteryOptimizations() async {
    return await FlutterForegroundTask.isIgnoringBatteryOptimizations;
  }

  /// Requests exemption from OEM battery optimizations so radios stay active in background.
  static Future<bool> requestIgnoreBatteryOptimization() async {
    return await FlutterForegroundTask.requestIgnoreBatteryOptimization();
  }
}
