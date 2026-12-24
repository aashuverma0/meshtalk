import 'dart:convert';
import 'dart:typed_data';
import 'package:crypto/crypto.dart';
import 'package:encrypt/encrypt.dart' as enc;

/// AES-256 symmetric encryption engine for password-protected mesh rooms & channels.
class CryptoBox {
  static const String prefixV1 = 'enc:v1:';
  static const String prefix = 'enc:v2:';

  /// Derives a 32-byte (256-bit) AES key using PBKDF2-style iterated SHA-256 rounds.
  static enc.Key deriveKey(String password, {int rounds = 10000}) {
    final salt = utf8.encode('chitchat:salt:v2:$password');
    var digest = sha256.convert(salt);
    for (int i = 1; i < rounds; i++) {
      digest = sha256.convert([...digest.bytes, ...salt]);
    }
    return enc.Key(Uint8List.fromList(digest.bytes));
  }

  /// Legacy V1 key derivation for backward compatibility.
  static enc.Key _deriveKeyV1(String password) {
    final bytes = utf8.encode('chitchat:salt:v1:$password');
    final digest = sha256.convert(bytes);
    return enc.Key(Uint8List.fromList(digest.bytes));
  }

  /// Encrypts plaintext with a given password.
  /// Returns a portable string in the format: `enc:v2:<iv_b64>:<ciphertext_b64>`
  static String encrypt(String plainText, String password) {
    if (password.trim().isEmpty) return plainText;
    try {
      final key = deriveKey(password);
      final iv = enc.IV.fromSecureRandom(16);
      final encrypter = enc.Encrypter(enc.AES(key, mode: enc.AESMode.cbc));
      final encrypted = encrypter.encrypt(plainText, iv: iv);
      return '$prefix${iv.base64}:${encrypted.base64}';
    } catch (_) {
      // Do not return unencrypted plaintext when encryption was requested
      return '$prefix:failed';
    }
  }

  /// Decrypts ciphertext with a given password.
  /// Supports both enc:v2: and legacy enc:v1:.
  /// If the password matches, returns decrypted string; otherwise returns null.
  static String? decrypt(String text, String password) {
    if (!text.startsWith(prefix) && !text.startsWith(prefixV1)) return text;
    if (password.trim().isEmpty) return null;

    final isV2 = text.startsWith(prefix);
    final pfx = isV2 ? prefix : prefixV1;

    try {
      final raw = text.substring(pfx.length);
      final parts = raw.split(':');
      if (parts.length != 2) return null;

      final iv = enc.IV.fromBase64(parts[0]);
      final key = isV2 ? deriveKey(password) : _deriveKeyV1(password);
      final encrypter = enc.Encrypter(enc.AES(key, mode: enc.AESMode.cbc));
      final decrypted = encrypter.decrypt(enc.Encrypted.fromBase64(parts[1]), iv: iv);
      return decrypted;
    } catch (_) {
      return null;
    }
  }

  /// Checks if a given text payload is encrypted.
  static bool isEncrypted(String? text) {
    if (text == null) return false;
    return text.startsWith(prefix) || text.startsWith(prefixV1);
  }
}
