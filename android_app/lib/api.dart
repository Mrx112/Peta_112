// Lapisan data: mengambil JSON dari server Peta Semarang.
import 'dart:convert';
import 'package:http/http.dart' as http;

// Alamat server (HTTPS via Tailscale Funnel). Ubah di sini bila domain berubah.
const String kBaseUrl = 'https://mrx112.tailb051db.ts.net/Peta_112';

class Api {
  static Future<dynamic> _get(String path) async {
    final uri = Uri.parse('$kBaseUrl/$path?t=${DateTime.now().millisecondsSinceEpoch}');
    final r = await http.get(uri).timeout(const Duration(seconds: 25));
    if (r.statusCode != 200) {
      throw Exception('HTTP ${r.statusCode} untuk $path');
    }
    return jsonDecode(utf8.decode(r.bodyBytes));
  }

  static Future<List<Kecamatan>> kecamatan() async {
    final d = await _get('data/api/kecamatan.json');
    return (d['kecamatan'] as List).map((e) => Kecamatan.fromJson(e)).toList();
  }

  static Future<List<Berita>> berita() async {
    final d = await _get('data/api/berita.json');
    return (d['kejadian'] as List).map((e) => Berita.fromJson(e)).toList();
  }

  static Future<List<Cctv>> cctv() async {
    final d = await _get('data/api/cctv.json');
    return (d['kamera'] as List).map((e) => Cctv.fromJson(e)).toList();
  }

  // Temuan AI otonom (diisi worker Ollama di server). Bisa kosong bila worker belum jalan.
  static Future<AutoInfo> auto() async {
    try {
      final d = await _get('data/auto/auto_info.json');
      return AutoInfo.fromJson(d);
    } catch (_) {
      return AutoInfo(diperbarui: '-', model: '-', kejadian: const []);
    }
  }
}

double _d(dynamic v) => v == null ? 0.0 : (v is num ? v.toDouble() : double.tryParse('$v') ?? 0.0);
String _s(dynamic v) => v == null ? '' : '$v';

class Kecamatan {
  final String id, name, color;
  final double lat, lng, area;
  final int nkel, nrw, nrt;
  Kecamatan(this.id, this.name, this.color, this.lat, this.lng, this.area, this.nkel, this.nrw, this.nrt);
  factory Kecamatan.fromJson(Map j) => Kecamatan(
        _s(j['id']), _s(j['name']), _s(j['color'].toString().isEmpty ? '#64748b' : j['color']),
        _d(j['lat']), _d(j['lng']), _d(j['area']),
        (j['nkel'] ?? 0) as int, (j['nrw'] ?? 0) as int, (j['nrt'] ?? 0) as int);
}

class Sumber {
  final String url, judul;
  Sumber(this.url, this.judul);
  factory Sumber.fromJson(Map j) => Sumber(_s(j['url']), _s(j['judul']));
}

class Berita {
  final String id, kat, judul, ringkasan, lokasi, presisi, tanggal;
  final double x, y;
  final List<Sumber> sumber;
  final bool ai;
  Berita(this.id, this.kat, this.judul, this.ringkasan, this.lokasi, this.presisi,
      this.tanggal, this.x, this.y, this.sumber, this.ai);
  factory Berita.fromJson(Map j) => Berita(
        _s(j['id']), _s(j['kat']), _s(j['judul']), _s(j['ringkasan']), _s(j['lokasi']),
        _s(j['presisi']), _s(j['tanggal']), _d(j['x']), _d(j['y']),
        ((j['sumber'] ?? []) as List).map((e) => Sumber.fromJson(e)).toList(),
        j['ai'] == true);
  bool get hasCoord => x != 0 && y != 0;
}

class Cctv {
  final String id, n, u;
  final double x, y;
  Cctv(this.id, this.n, this.u, this.x, this.y);
  factory Cctv.fromJson(Map j) => Cctv(_s(j['id']), _s(j['n']), _s(j['u']), _d(j['x']), _d(j['y']));
}

class AutoInfo {
  final String diperbarui, model;
  final List<Berita> kejadian;
  AutoInfo({required this.diperbarui, required this.model, required this.kejadian});
  factory AutoInfo.fromJson(Map j) => AutoInfo(
        diperbarui: _s(j['diperbarui']), model: _s(j['model']),
        kejadian: ((j['kejadian'] ?? []) as List).map((e) => Berita.fromJson(e)).toList());
}
