import 'dart:io';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:permission_handler/permission_handler.dart';

/// Version-aware permission resolution service adhering strictly to Android
/// platform specifications for API <=30 (Android 11-), API 31-32 (Android 12),
/// and API 33-36 (Android 13+).
class PermissionService {
  static const MethodChannel _channel = MethodChannel('chitchat/media_store');

  /// Fetches the runtime Android SDK integer (e.g. 33 for Tiramisu, 36 for Baklava).
  static Future<int> getAndroidSdkInt() async {
    if (!Platform.isAndroid) return 0;
    try {
      final int? sdk = await _channel.invokeMethod<int>('getAndroidSdkInt');
      return sdk ?? 34;
    } catch (_) {
      return 34; // Safe modern default
    }
  }

  /// Pure deterministic function mapping Android SDK integer to the exact list
  /// of essential permissions required to run Nearby Connections.
  static List<Permission> requiredPermissionsForSdk(int sdkInt) {
    if (sdkInt <= 30) {
      // Android 11 and lower: Bluetooth & BluetoothAdmin are install-time permissions in Manifest.
      // Fine Location is the only runtime permission needed for BLE/Nearby discovery.
      return [Permission.location];
    } else if (sdkInt == 31 || sdkInt == 32) {
      // Android 12 (API 31/32): Dedicated Bluetooth runtime permissions + Location fallback.
      return [
        Permission.bluetoothScan,
        Permission.bluetoothAdvertise,
        Permission.bluetoothConnect,
        Permission.location,
      ];
    } else {
      // Android 13 to 36 (API 33-36): Nearby Wi-Fi Devices + Bluetooth (neverForLocation).
      // Location is explicitly NOT required because neverForLocation flag is declared.
      return [
        Permission.bluetoothScan,
        Permission.bluetoothAdvertise,
        Permission.bluetoothConnect,
        Permission.nearbyWifiDevices,
      ];
    }
  }

  /// Auxiliary permissions (e.g. notifications for background delivery, battery optimization).
  static List<Permission> optionalPermissionsForSdk(int sdkInt) {
    final list = <Permission>[];
    if (sdkInt >= 33) {
      list.add(Permission.notification);
    }
    return list;
  }

  /// Requests the required and optional permissions for the given SDK level.
  static Future<PermissionCheckResult> requestPermissions({int? sdkIntOverride}) async {
    final sdk = sdkIntOverride ?? await getAndroidSdkInt();
    final required = requiredPermissionsForSdk(sdk);
    final optional = optionalPermissionsForSdk(sdk);

    // Request battery optimization exemption gracefully in background
    try {
      await Permission.ignoreBatteryOptimizations.request();
    } catch (e) {
      debugPrint('[PermissionService] Battery optimization request exception: $e');
    }

    final toRequest = [...required, ...optional];
    final statuses = await toRequest.request();

    bool allRequiredGranted = true;
    bool anyPermanentlyDenied = false;

    for (final perm in required) {
      final status = statuses[perm] ?? await perm.status;
      if (!status.isGranted && !status.isLimited) {
        allRequiredGranted = false;
      }
      if (status.isPermanentlyDenied) {
        anyPermanentlyDenied = true;
      }
    }

    // Check hardware radio switches
    bool btEnabled = true;
    bool locEnabled = true;
    try {
      btEnabled = await Permission.bluetooth.serviceStatus.isEnabled;
      locEnabled = await Permission.location.serviceStatus.isEnabled;
    } catch (_) {}

    return PermissionCheckResult(
      sdkInt: sdk,
      granted: allRequiredGranted,
      permanentlyDenied: anyPermanentlyDenied,
      bluetoothSwitchEnabled: btEnabled,
      locationSwitchEnabled: locEnabled,
      statuses: statuses,
    );
  }
}

class PermissionCheckResult {
  final int sdkInt;
  final bool granted;
  final bool permanentlyDenied;
  final bool bluetoothSwitchEnabled;
  final bool locationSwitchEnabled;
  final Map<Permission, PermissionStatus> statuses;

  const PermissionCheckResult({
    required this.sdkInt,
    required this.granted,
    required this.permanentlyDenied,
    required this.bluetoothSwitchEnabled,
    required this.locationSwitchEnabled,
    required this.statuses,
  });
}
