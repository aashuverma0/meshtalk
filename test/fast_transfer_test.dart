import 'dart:io';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:meshtalk/fast_transfer.dart';

/// The socket half of file sending can be tested for real without any phones:
/// server and client both run here, over loopback, using the same code the app
/// ships. What cannot be tested here is whether two phones can see each other's
/// IP at all — that is the one thing the fallback exists for.
void main() {
  late Directory temp;
  late File source;
  late Uint8List contents;

  setUp(() async {
    temp = await Directory.systemTemp.createTemp('chitchat_fast_');
    final random = Random(42);
    contents = Uint8List.fromList(
      List.generate(3 * 1024 * 1024, (_) => random.nextInt(256)),
    );
    source = File('${temp.path}/payload.bin');
    await source.writeAsBytes(contents);
  });

  tearDown(() async {
    await temp.delete(recursive: true);
  });

  LanOffer offerFor(FileServer server, {String? token}) => LanOffer(
        id: 'f1',
        ip: InternetAddress.loopbackIPv4.address,
        port: server.port,
        token: token ?? server.token,
        size: server.size,
        name: 'payload.bin',
        kind: 'file',
      );

  test('delivers the file byte for byte, and reports progress', () async {
    final server = await FileServer.start(source.path);
    expect(server, isNotNull);

    final seen = <int>[];
    final destination = '${temp.path}/out.bin';
    final result = await fetchFile(
      offerFor(server!),
      destination,
      onProgress: seen.add,
    );

    expect(result.ok, isTrue);
    expect(result.bytes, contents.length);
    expect(await File(destination).readAsBytes(), contents);
    expect(seen, isNotEmpty, reason: 'progress should be reported while streaming');
    expect(seen.last, contents.length);

    await server.close();
  });

  test('refuses a connection that does not present the token', () async {
    final server = await FileServer.start(source.path);
    final destination = '${temp.path}/nope.bin';

    final result = await fetchFile(
      offerFor(server!, token: '0' * 32),
      destination,
      connectTimeout: const Duration(seconds: 2),
    );

    expect(result.ok, isFalse);
    expect(result.bytes, 0, reason: 'not one byte should leave without the token');
    expect(File(destination).existsSync(), isFalse);

    await server.close();
  });

  test('leaves nothing behind when the sender disappears mid-transfer', () async {
    final server = await FileServer.start(source.path);
    final destination = '${temp.path}/partial.bin';

    // Claim a bigger file than exists, so the read ends short of the promise.
    final lying = LanOffer(
      id: 'f1',
      ip: InternetAddress.loopbackIPv4.address,
      port: server!.port,
      token: server.token,
      size: contents.length * 2,
      name: 'payload.bin',
      kind: 'file',
    );

    final result = await fetchFile(lying, destination);

    expect(result.ok, isFalse);
    expect(File(destination).existsSync(), isFalse,
        reason: 'a half file must not be left looking like a whole one');

    await server.close();
  });

  test('reports a speed', () async {
    final server = await FileServer.start(source.path);
    final result = await fetchFile(offerFor(server!), '${temp.path}/speed.bin');

    expect(result.ok, isTrue);
    expect(result.bytesPerSecond, greaterThan(0));
    expect(formatSpeed(result.bytesPerSecond), isNotEmpty);

    await server.close();
  });

  test('reassembles a multi-stream file in the right order', () async {
    // 3 MB over several sockets: every slice must land at its own offset, or
    // the file arrives complete in size and scrambled in content.
    expect(streamsFor(contents.length), greaterThan(1),
        reason: 'a file this size should be pulled in parallel');

    final server = await FileServer.start(source.path);
    final destination = '${temp.path}/turbo.bin';
    final result = await fetchFile(offerFor(server!), destination);

    expect(result.ok, isTrue);
    expect(await File(destination).readAsBytes(), contents,
        reason: 'slices must be stitched back in order');

    await server.close();
  });

  test('uses a single stream for a small file', () {
    expect(streamsFor(1024), 1);
    expect(streamsFor(64 * 1024 * 1024), kTurboStreams);
  });

  test('an aborted transfer leaves no file behind', () async {
    final server = await FileServer.start(source.path);
    final destination = '${temp.path}/aborted.bin';
    final abort = TransferAbort()..abort();

    final result = await fetchFile(offerFor(server!), destination, abort: abort);

    expect(result.ok, isFalse);
    expect(File(destination).existsSync(), isFalse);

    await server.close();
  });

  test('formats sizes and speeds the way a transfer app should', () {
    expect(formatSize(512), '512 B');
    expect(formatSize(2048), '2.0 KB');
    expect(formatSize(5 * 1024 * 1024), '5.0 MB');
    expect(formatSpeed(0), '');
    expect(formatSpeed(12.5 * 1024 * 1024), '13 MB/s');
  });
}
