import 'package:flutter_test/flutter_test.dart';
import 'package:meshtalk/crypto_box.dart';

void main() {
  group('CryptoBox Tests', () {
    const password = 'MeshSecretPassword!123';
    const message = 'Decentralized Offline Mesh Message';

    test('encrypts with v2 prefix and decrypts accurately', () {
      final encrypted = CryptoBox.encrypt(message, password);
      expect(encrypted.startsWith('enc:v2:'), isTrue);
      expect(CryptoBox.isEncrypted(encrypted), isTrue);

      final decrypted = CryptoBox.decrypt(encrypted, password);
      expect(decrypted, equals(message));
    });

    test('fails decryption on incorrect password', () {
      final encrypted = CryptoBox.encrypt(message, password);
      final decrypted = CryptoBox.decrypt(encrypted, 'WrongPassword');
      expect(decrypted, isNull);
    });

    test('handles empty password cleanly', () {
      expect(CryptoBox.encrypt(message, ''), equals(message));
      expect(CryptoBox.decrypt('enc:v2:foo:bar', ''), isNull);
    });
  });
}
