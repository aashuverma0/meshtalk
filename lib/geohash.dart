/// Pure Dart implementation of standard Geohash algorithm.
/// Used for decentralized, privacy-preserving location-based mesh channels.
class Geohash {
  static const String _base32 = '0123456789bcdefghjkmnpqrstuvwxyz';

  /// Encodes latitude and longitude into a standard Geohash string.
  /// Precision:
  /// - 4 chars = ~20km (City level)
  /// - 5 chars = ~4.9km (District level)
  /// - 6 chars = ~1.2km (Neighborhood level)
  static String encode(double latitude, double longitude, {int precision = 6}) {
    var latMin = -90.0, latMax = 90.0;
    var lonMin = -180.0, lonMax = 180.0;
    final hash = StringBuffer();
    var isEven = true;
    var bit = 0;
    var ch = 0;

    while (hash.length < precision) {
      if (isEven) {
        final mid = (lonMin + lonMax) / 2;
        if (longitude > mid) {
          ch |= (1 << (4 - bit));
          lonMin = mid;
        } else {
          lonMax = mid;
        }
      } else {
        final mid = (latMin + latMax) / 2;
        if (latitude > mid) {
          ch |= (1 << (4 - bit));
          latMin = mid;
        } else {
          latMax = mid;
        }
      }
      isEven = !isEven;
      if (bit < 4) {
        bit++;
      } else {
        hash.write(_base32[ch]);
        bit = 0;
        ch = 0;
      }
    }
    return hash.toString();
  }

  /// Decodes a Geohash string into approximate (lat, lon) coordinates.
  static (double lat, double lon) decode(String geohash) {
    var latMin = -90.0, latMax = 90.0;
    var lonMin = -180.0, lonMax = 180.0;
    var isEven = true;

    for (var i = 0; i < geohash.length; i++) {
      final cd = _base32.indexOf(geohash[i].toLowerCase());
      if (cd == -1) continue;
      for (var j = 0; j < 5; j++) {
        final mask = 1 << (4 - j);
        if (isEven) {
          final mid = (lonMin + lonMax) / 2;
          if ((cd & mask) != 0) {
            lonMin = mid;
          } else {
            lonMax = mid;
          }
        } else {
          final mid = (latMin + latMax) / 2;
          if ((cd & mask) != 0) {
            latMin = mid;
          } else {
            latMax = mid;
          }
        }
        isEven = !isEven;
      }
    }
    return ((latMin + latMax) / 2, (lonMin + lonMax) / 2);
  }

  /// Human-readable city/region hint from common geohash prefixes
  static String regionName(String geohash) {
    final prefix = geohash.toLowerCase();
    if (prefix.startsWith('ttn')) return 'Delhi NCR';
    if (prefix.startsWith('te7')) return 'Mumbai';
    if (prefix.startsWith('tdr')) return 'Bangalore';
    if (prefix.startsWith('tf3')) return 'Hyderabad';
    if (prefix.startsWith('tg9')) return 'Chennai';
    if (prefix.startsWith('tup')) return 'Kolkata';
    if (prefix.startsWith('dr5')) return 'New York';
    if (prefix.startsWith('gcp')) return 'London';
    if (prefix.startsWith('xn7')) return 'Tokyo';
    return 'Area ${geohash.toUpperCase()}';
  }
}
