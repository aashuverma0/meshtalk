import 'package:flutter/services.dart';

/// Puts a received file somewhere the person can actually find it.
///
/// The chat keeps its own copy in app storage — that one is guaranteed to stay
/// put and is what the bubble opens. This is the second copy, in the phone's
/// own Pictures / Movies / Downloads, so a photo somebody sent turns up in the
/// gallery instead of living only inside chitchat.
class MediaStore {
  static const _channel = MethodChannel('chitchat/media_store');

  /// Returns the public path it landed at, or null if it could not be saved.
  /// Never throws: failing to export is a nuisance, not a lost file.
  static Future<String?> export({
    required String path,
    required String name,
    required String kind,
  }) async {
    try {
      return await _channel.invokeMethod<String>('export', {
        'path': path,
        'name': name,
        'kind': kind,
      });
    } catch (_) {
      return null;
    }
  }

  /// Opens a file in the default external application using Android FileProvider intent.
  static Future<bool> open({required String path}) async {
    try {
      final res = await _channel.invokeMethod<bool>('open', {
        'path': path,
      });
      return res ?? false;
    } catch (_) {
      return false;
    }
  }
}
