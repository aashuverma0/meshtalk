import 'dart:async';

import 'package:flutter/services.dart';

/// Android reports adapter state separately from Nearby Connections. Nearby
/// only tells us that starting failed, which cannot distinguish a switched-off
/// Bluetooth/Wi-Fi radio from a transient connection failure.
class RadioStatus {
  static const _channel = EventChannel('chitchat/radio_status');

  static Stream<({bool bluetooth, bool wifi})> get changes => _channel
      .receiveBroadcastStream()
      .where((event) => event is Map)
      .map((event) {
        final values = Map<Object?, Object?>.from(event as Map);
        return (
          bluetooth: values['bluetooth'] == true,
          wifi: values['wifi'] == true,
        );
      });
}
