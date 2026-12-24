import 'dart:async';
import 'dart:io';
import 'dart:math';
import 'package:flutter/foundation.dart';
import 'package:crypto/crypto.dart';

/// Moves file bytes over a direct TCP socket instead of through Nearby.
///
/// Why this exists: the room needs P2P_CLUSTER, which is the *lowest*
/// bandwidth strategy Nearby offers — it is what lets many phones talk to many
/// phones, and it often settles on Bluetooth. Fine for a sentence, painful for
/// a video.
///
/// So the mesh is used for what it is good at — finding people and carrying
/// small encrypted messages — and the bytes themselves go over a plain socket
/// on whatever network both phones are already on. That is the same trick the
/// dedicated file-sending apps use, and it is the difference between a couple
/// of hundred kilobytes a second and filling the Wi-Fi link.
///
/// If the two phones cannot reach each other by IP, nothing here applies and
/// the caller falls back to Nearby.

/// What the sender publishes over the mesh so a receiver can come and get it.
class LanOffer {
  final String id; // matches the chat message this belongs to
  final String ip;
  final int port;
  final String token;
  final int size;
  final String name;
  final String kind;
  final int? durationMs;
  final bool private;
  final String? sha256;

  /// Set when the file belongs to a group thread rather than the room or a
  /// one-to-one chat.
  final String? groupId;

  const LanOffer({
    required this.id,
    required this.ip,
    required this.port,
    required this.token,
    required this.size,
    required this.name,
    required this.kind,
    this.durationMs,
    this.private = false,
    this.groupId,
    this.sha256,
  });

  Map<String, dynamic> toMap() => {
        'id': id,
        'ip': ip,
        'port': port,
        'tok': token,
        'size': size,
        'name': name,
        'kind': kind,
        if (durationMs != null) 'ms': durationMs,
        if (private) 'dm': true,
        if (groupId != null) 'gid': groupId,
        if (sha256 != null) 'sha256': sha256,
      };

  static LanOffer? fromMap(Map<String, dynamic> m) {
    final id = m['id'], ip = m['ip'], port = m['port'], tok = m['tok'], size = m['size'];
    if (id is! String || ip is! String || port is! int || tok is! String || size is! int) {
      return null;
    }
    return LanOffer(
      id: id,
      ip: ip,
      port: port,
      token: tok,
      size: size,
      name: m['name'] as String? ?? 'file',
      kind: m['kind'] as String? ?? 'file',
      durationMs: m['ms'] as int?,
      private: m['dm'] == true,
      groupId: m['gid'] as String?,
      sha256: m['sha256'] as String?,
    );
  }
}

/// The token is 16 random bytes as hex. It travels inside the mesh envelope,
/// which Nearby has already encrypted, and the socket refuses any connection
/// that does not present it — so a stranger on the same Wi-Fi cannot simply
/// guess a port and pull the file.
const int _tokenChars = 32;

/// Token plus a fixed-width "start,length" range request.
const int _rangeChars = 32;
const int _headerChars = _tokenChars + _rangeChars;

/// How many sockets a single file is pulled through at once.
///
/// One TCP stream rarely saturates a Wi-Fi link on its own: it spends much of
/// its time waiting on acknowledgements and ramping its congestion window back
/// up. Several streams pulling different slices keep the radio busy, which is
/// most of where "turbo" transfer speed actually comes from.
const int kTurboStreams = 12;

/// Below this a second connection costs more in setup than it saves.
const int _turboFloor = 256 * 1024;

String _rangeHeader(int start, int length) =>
    '$start,$length'.padRight(_rangeChars).substring(0, _rangeChars);

/// How many parallel streams to use for a file of this size.
int streamsFor(int size) =>
    size < _turboFloor ? 1 : min(kTurboStreams, (size / _turboFloor).ceil());

String newToken() {
  final r = Random.secure();
  return List.generate(16, (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0')).join();
}

/// This phone's address on whatever network it is attached to.
Future<String?> localAddress() async {
  try {
    final interfaces = await NetworkInterface.list(
      type: InternetAddressType.IPv4,
      includeLoopback: false,
    );
    // Wi-Fi / Hotspot / P2P first
    for (final wanted in [true, false]) {
      for (final i in interfaces) {
        final isWifi = i.name.startsWith('wlan') ||
            i.name.startsWith('ap') ||
            i.name.startsWith('swlan') ||
            i.name.startsWith('p2p') ||
            i.name.startsWith('eth') ||
            i.name.startsWith('en');
        if (isWifi != wanted) continue;
        for (final a in i.addresses) {
          if (!a.address.startsWith('169.254.') && !a.address.startsWith('127.')) {
            return a.address;
          }
        }
      }
    }
  } catch (_) {}
  return null;
}

/// The sending half: holds the file open on a port and serves it to whoever
/// arrives with the right token.
class FileServer {
  final String filePath;
  final int size;
  final String token;
  final String sha256Checksum;
  final ServerSocket _server;

  /// Called with bytes sent for the furthest-along receiver.
  final void Function(int sent)? onProgress;

  /// Called once each time a receiver takes the whole file. The sender has no
  /// other way to know a fast transfer landed, and waiting on a timeout to find
  /// out is not an answer.
  void Function()? onServed;

  int _best = 0;
  int _finished = 0;
  var _served = 0;

  FileServer._(this._server, this.filePath, this.size, this.token, this.sha256Checksum, this.onProgress);

  int get port => _server.port;
  int get served => _served;

  static Future<FileServer?> start(
    String filePath, {
    void Function(int sent)? onProgress,
  }) async {
    final file = File(filePath);
    if (!await file.exists()) return null;

    try {
      final checksum = (await sha256.bind(file.openRead()).first).toString();
      final server = await ServerSocket.bind(InternetAddress.anyIPv4, 0);
      final fs = FileServer._(
        server,
        filePath,
        await file.length(),
        newToken(),
        checksum,
        onProgress,
      );
      fs._listen();
      return fs;
    } catch (_) {
      return null;
    }
  }

  void _listen() {
    _server.listen((socket) async {
      socket.setOption(SocketOption.tcpNoDelay, true);
      try {
        final range = await _readHeader(socket);
        if (range == null) {
          socket.destroy();
          return;
        }

        final (start, length) = range;
        final end = min(start + length, size);
        if (start >= size || end <= start) {
          socket.destroy();
          return;
        }

        // Fast chunk read with 256KB buffers for maximum throughput
        final file = await File(filePath).open(mode: FileMode.read);
        await file.setPosition(start);
        var bytesLeft = end - start;
        const chunkSize = 256 * 1024; // 256 KB buffer

        while (bytesLeft > 0) {
          final toRead = min(chunkSize, bytesLeft);
          final buffer = await file.read(toRead);
          if (buffer.isEmpty) break;
          socket.add(buffer);
          _best += buffer.length;
          onProgress?.call(min(_best, size));
          bytesLeft -= buffer.length;
        }
        await file.close();
        await socket.flush();

        _finished += end - start;
        if (_finished >= size) {
          _finished = 0;
          _served++;
          onServed?.call();
        }
      } catch (_) {
        // A receiver walking out of range mid-transfer is normal, not an error
        // worth surfacing — their side reports the failure.
      } finally {
        try {
          await socket.close();
        } catch (_) {}
      }
    });
  }

  /// Reads the token and the requested range, and nothing else, before any
  /// bytes go out. Returns null if the token is wrong or never turns up.
  Future<(int, int)?> _readHeader(Socket socket) async {
    final buffer = <int>[];
    final completer = Completer<(int, int)?>();
    late StreamSubscription sub;

    final timeout = Timer(const Duration(seconds: 5), () {
      if (!completer.isCompleted) completer.complete(null);
    });

    sub = socket.listen(
      (data) {
        buffer.addAll(data);
        if (buffer.length < _headerChars || completer.isCompleted) return;

        final header = String.fromCharCodes(buffer.take(_headerChars));
        if (header.substring(0, _tokenChars) != token) {
          completer.complete(null);
          return;
        }

        final parts = header.substring(_tokenChars).trim().split(',');
        final start = int.tryParse(parts.first);
        final length = parts.length > 1 ? int.tryParse(parts[1]) : null;
        completer.complete(
            start == null || length == null ? null : (start, length));
      },
      onDone: () => completer.isCompleted ? null : completer.complete(null),
      onError: (_) => completer.isCompleted ? null : completer.complete(null),
      cancelOnError: true,
    );

    final result = await completer.future;
    timeout.cancel();
    // Stop listening before writing, or our own reader eats nothing and the
    // subscription keeps the socket half-open.
    await sub.cancel();
    return result;
  }

  Future<void> close() async {
    try {
      await _server.close();
    } catch (_) {}
  }
}

/// Lets a transfer in progress be called off from the outside.
///
/// A send that is going to take a while has to be stoppable, or the only way
/// out of a wrong file is to wait for it.
class TransferAbort {
  bool _stopped = false;
  final _sockets = <Socket>[];

  bool get stopped => _stopped;

  void register(Socket socket) {
    if (_stopped) {
      socket.destroy();
      return;
    }
    _sockets.add(socket);
  }

  void abort() {
    _stopped = true;
    for (final socket in _sockets) {
      try {
        socket.destroy();
      } catch (_) {}
    }
    _sockets.clear();
  }
}

/// Result of pulling a file down the fast path.
class FetchResult {
  final bool ok;
  final int bytes;
  final Duration took;
  const FetchResult(this.ok, this.bytes, this.took);

  /// Bytes per second, for showing a real speed rather than a spinner.
  double get bytesPerSecond =>
      took.inMilliseconds == 0 ? 0 : bytes * 1000 / took.inMilliseconds;
}

/// The receiving half: pulls the file down over several sockets at once.
Future<FetchResult> fetchFile(
  LanOffer offer,
  String destination, {
  void Function(int received)? onProgress,
  Duration connectTimeout = const Duration(seconds: 5),
  TransferAbort? abort,
}) async {
  final started = Stopwatch()..start();
  final file = File(destination);
  final streams = streamsFor(offer.size);

  // One counter shared by every slice, since they finish out of order and the
  // person watching only cares about the total.
  var received = 0;
  void count(int bytes) {
    received += bytes;
    onProgress?.call(received);
  }

  RandomAccessFile? handle;

  try {
    // Fast reachability probe: verify socket connectivity within 1500ms before starting streams
    Socket? probe;
    try {
      probe = await Socket.connect(offer.ip, offer.port,
          timeout: const Duration(milliseconds: 1500));
      probe.destroy();
    } catch (_) {
      started.stop();
      return FetchResult(false, 0, started.elapsed);
    }

    // Lay the file down at full length first so each slice can seek straight to
    // its own offset instead of waiting its turn.
    handle = await file.open(mode: FileMode.write);
    if (offer.size > 0) await handle.setPosition(offer.size - 1);
    await handle.writeByte(0);
    await handle.close();
    handle = null;

    final slice = (offer.size / streams).ceil();
    final work = <Future<void>>[];

    for (var i = 0; i < streams; i++) {
      final start = i * slice;
      if (start >= offer.size) break;
      final length = min(slice, offer.size - start);
      work.add(_fetchSlice(
        offer,
        destination,
        start,
        length,
        connectTimeout,
        count,
        abort,
      ));
    }

    await Future.wait(work);
    started.stop();

    if (abort?.stopped == true) {
      await file.delete().catchError((_) => file);
      return FetchResult(false, received, started.elapsed);
    }

    // A short read means a sender vanished part-way. Do not leave half a photo
    // behind pretending to be a photo.
    if (received != offer.size) {
      await file.delete().catchError((_) => file);
      return FetchResult(false, received, started.elapsed);
    }

    // Verify cryptographic SHA-256 integrity checksum if available
    if (offer.sha256 != null && offer.sha256!.isNotEmpty) {
      try {
        final downloadedHash = (await sha256.bind(file.openRead()).first).toString();
        if (downloadedHash.toLowerCase() != offer.sha256!.toLowerCase()) {
          debugPrint('[LAN] SHA-256 integrity mismatch: expected ${offer.sha256}, got $downloadedHash');
          await file.delete().catchError((_) => file);
          return FetchResult(false, received, started.elapsed);
        }
      } catch (_) {
        await file.delete().catchError((_) => file);
        return FetchResult(false, received, started.elapsed);
      }
    }

    return FetchResult(true, received, started.elapsed);
  } catch (_) {
    started.stop();
    try {
      await handle?.close();
      await file.delete();
    } catch (_) {}
    return FetchResult(false, received, started.elapsed);
  }
}

/// Pulls one byte range into its place in the destination file.
Future<void> _fetchSlice(
  LanOffer offer,
  String destination,
  int start,
  int length,
  Duration connectTimeout,
  void Function(int bytes) count,
  TransferAbort? abort,
) async {
  Socket? socket;
  RandomAccessFile? handle;

  try {
    socket = await Socket.connect(offer.ip, offer.port, timeout: connectTimeout);
    socket.setOption(SocketOption.tcpNoDelay, true);
    abort?.register(socket);
    if (abort?.stopped == true) return;

    socket.add(Uint8List.fromList(
      (offer.token + _rangeHeader(start, length)).codeUnits,
    ));
    await socket.flush();

    // Its own handle, so seeking in one slice cannot disturb another.
    handle = await File(destination).open(mode: FileMode.writeOnlyAppend);
    await handle.setPosition(start);

    // Enforce 15-second read timeout per chunk so dead sockets never hang indefinitely
    await for (final chunk in socket.timeout(const Duration(seconds: 15))) {
      if (abort?.stopped == true) break;
      await handle.writeFrom(chunk);
      count(chunk.length);
    }
  } catch (_) {
    // The caller notices through the byte count coming up short.
  } finally {
    try {
      await handle?.close();
    } catch (_) {}
    try {
      await socket?.close();
    } catch (_) {}
  }
}

/// "12.4 MB/s" — what a transfer app is expected to show.
String formatSpeed(double bytesPerSecond) {
  if (bytesPerSecond <= 0) return '';
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  var value = bytesPerSecond;
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return '${value.toStringAsFixed(value >= 10 || unit == 0 ? 0 : 1)} ${units[unit]}';
}

String formatSize(int bytes) {
  const units = ['B', 'KB', 'MB', 'GB'];
  var value = bytes.toDouble();
  var unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return '${value.toStringAsFixed(value >= 10 || unit == 0 ? 0 : 1)} ${units[unit]}';
}
