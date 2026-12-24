/**
 * Web Crypto implementation of ChitChat's CryptoBox.
 * 100% compatible with Flutter app's AES-256-CBC & 10,000 round PBKDF2-style key derivation.
 */
class CryptoEngine {
  static PREFIX_V1 = 'enc:v1:';
  static PREFIX_V2 = 'enc:v2:';

  static isEncrypted(text) {
    if (!text || typeof text !== 'string') return false;
    return text.startsWith(this.PREFIX_V2) || text.startsWith(this.PREFIX_V1);
  }

  // Multi-round SHA-256 key derivation matching Flutter CryptoBox.deriveKey
  static async deriveKeyV2(password, rounds = 10000) {
    const encoder = new TextEncoder();
    const salt = encoder.encode(`chitchat:salt:v2:${password}`);

    let digest = await crypto.subtle.digest('SHA-256', salt);
    for (let i = 1; i < rounds; i++) {
      const combined = new Uint8Array(digest.byteLength + salt.length);
      combined.set(new Uint8Array(digest), 0);
      combined.set(salt, digest.byteLength);
      digest = await crypto.subtle.digest('SHA-256', combined);
    }

    return crypto.subtle.importKey(
      'raw',
      digest,
      { name: 'AES-CBC' },
      false,
      ['encrypt', 'decrypt']
    );
  }

  // Legacy V1 single SHA-256 derivation
  static async deriveKeyV1(password) {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(`chitchat:salt:v1:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return crypto.subtle.importKey(
      'raw',
      digest,
      { name: 'AES-CBC' },
      false,
      ['encrypt', 'decrypt']
    );
  }

  // Encrypt plaintext with password -> returns "enc:v2:<iv_b64>:<ciphertext_b64>"
  static async encrypt(plainText, password) {
    if (!password || !password.trim()) return plainText;
    try {
      const key = await this.deriveKeyV2(password.trim());
      const iv = crypto.getRandomValues(new Uint8Array(16));
      const encoder = new TextEncoder();
      const data = encoder.encode(plainText);

      const cipherBuffer = await crypto.subtle.encrypt(
        { name: 'AES-CBC', iv },
        key,
        data
      );

      const ivB64 = btoa(String.fromCharCode(...iv));
      const cipherB64 = btoa(String.fromCharCode(...new Uint8Array(cipherBuffer)));
      return `${this.PREFIX_V2}${ivB64}:${cipherB64}`;
    } catch (e) {
      console.error('CryptoEngine encrypt error:', e);
      return `${this.PREFIX_V2}:failed`;
    }
  }

  // Decrypt ciphertext with password
  static async decrypt(text, password) {
    if (!this.isEncrypted(text)) return text;
    if (!password || !password.trim()) return null;

    const isV2 = text.startsWith(this.PREFIX_V2);
    const prefix = isV2 ? this.PREFIX_V2 : this.PREFIX_V1;

    try {
      const raw = text.substring(prefix.length);
      const parts = raw.split(':');
      if (parts.length !== 2) return null;

      const iv = Uint8Array.from(atob(parts[0]), c => c.charCodeAt(0));
      const cipherBytes = Uint8Array.from(atob(parts[1]), c => c.charCodeAt(0));

      const key = isV2
        ? await this.deriveKeyV2(password.trim())
        : await this.deriveKeyV1(password.trim());

      const decryptedBuffer = await crypto.subtle.decrypt(
        { name: 'AES-CBC', iv },
        key,
        cipherBytes
      );

      const decoder = new TextDecoder();
      return decoder.decode(decryptedBuffer);
    } catch (e) {
      return null;
    }
  }
}

window.CryptoEngine = CryptoEngine;
