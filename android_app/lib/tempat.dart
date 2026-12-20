// Pencarian tempat & alamat (gaya Google Maps) memakai Nominatim (OpenStreetMap, gratis, tanpa kunci).
// Dipakai on-demand (saat mencari / menekan tombol), bukan streaming lokasi terus-menerus.
import 'dart:convert';
import 'package:http/http.dart' as http;

class Place {
  final String nama, tipe;
  final double lat, lng;
  Place(this.nama, this.tipe, this.lat, this.lng);
}

class Tempat {
  static const _ua = 'PetaSemarang/1.0 (aplikasi peta komunitas)';
  // Kotak wilayah Semarang: lon_min, lat_min(atas), lon_max, lat_max(bawah)
  static const _viewbox = '110.30,-6.90,110.55,-7.15';

  static Future<List<Place>> cari(String q) async {
    if (q.trim().isEmpty) return [];
    final uri = Uri.parse('https://nominatim.openstreetmap.org/search').replace(queryParameters: {
      'q': '$q, Semarang', 'format': 'jsonv2', 'limit': '8', 'viewbox': _viewbox, 'bounded': '1',
    });
    final r = await http.get(uri, headers: {'User-Agent': _ua}).timeout(const Duration(seconds: 20));
    if (r.statusCode != 200) return [];
    final List data = jsonDecode(utf8.decode(r.bodyBytes));
    return data.map((e) {
      final m = e as Map;
      return Place(
        (m['display_name'] ?? '').toString().split(',').first,
        (m['type'] ?? m['category'] ?? '').toString(),
        double.tryParse('${m['lat']}') ?? 0, double.tryParse('${m['lon']}') ?? 0,
      );
    }).where((p) => p.lat != 0).toList();
  }

  static Future<String> alamat(double lat, double lng) async {
    final uri = Uri.parse('https://nominatim.openstreetmap.org/reverse').replace(queryParameters: {
      'lat': '$lat', 'lon': '$lng', 'format': 'jsonv2', 'zoom': '18',
    });
    final r = await http.get(uri, headers: {'User-Agent': _ua}).timeout(const Duration(seconds: 20));
    if (r.statusCode != 200) return '';
    final m = jsonDecode(utf8.decode(r.bodyBytes)) as Map;
    return (m['display_name'] ?? '').toString();
  }
}
