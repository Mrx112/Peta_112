// Penjelajahan (fog-of-war): menandai petak & kecamatan yang sudah dilewati HP + tanggalnya.
// Semua disimpan LOKAL di HP (shared_preferences). Tidak dikirim ke mana pun.
import 'dart:convert';
import 'dart:math' as math;
import 'package:shared_preferences/shared_preferences.dart';

const double kGridStep = 0.0035; // ~380 m per petak

class Jelajah {
  // kunci petak "ix_iy" -> tanggal pertama dijelajahi (YYYY-MM-DD)
  final Map<String, String> petak = {};
  // id kecamatan -> tanggal pertama dijelajahi
  final Map<String, String> kecamatan = {};

  static String cellKey(double lat, double lng) =>
      '${(lat / kGridStep).floor()}_${(lng / kGridStep).floor()}';

  // Batas kotak sebuah petak: [south, west, north, east]
  static List<double> cellBounds(String key) {
    final p = key.split('_');
    final iy = int.parse(p[0]), ix = int.parse(p[1]);
    final s = iy * kGridStep, w = ix * kGridStep;
    return [s, w, s + kGridStep, w + kGridStep];
  }

  static String today() => DateTime.now().toIso8601String().substring(0, 10);

  Future<void> load() async {
    final sp = await SharedPreferences.getInstance();
    petak..clear()..addAll(_decode(sp.getString('jelajah_petak')));
    kecamatan..clear()..addAll(_decode(sp.getString('jelajah_kec')));
  }

  Future<void> _save() async {
    final sp = await SharedPreferences.getInstance();
    await sp.setString('jelajah_petak', jsonEncode(petak));
    await sp.setString('jelajah_kec', jsonEncode(kecamatan));
  }

  Map<String, String> _decode(String? s) {
    if (s == null || s.isEmpty) return {};
    try {
      return (jsonDecode(s) as Map).map((k, v) => MapEntry('$k', '$v'));
    } catch (_) {
      return {};
    }
  }

  Future<void> reset() async {
    petak.clear();
    kecamatan.clear();
    await _save();
  }

  // Catat posisi terkini. Mengembalikan true bila ada petak/kecamatan BARU.
  // kecList: daftar [id, lat, lng] untuk mencari kecamatan terdekat.
  bool record(double lat, double lng, List<List<dynamic>> kecList) {
    bool baru = false;
    final hari = today();
    final key = cellKey(lat, lng);
    if (!petak.containsKey(key)) { petak[key] = hari; baru = true; }

    // kecamatan terdekat (dalam ~4 km)
    String? near;
    double best = 4000;
    for (final k in kecList) {
      final d = _haversine(lat, lng, (k[1] as num).toDouble(), (k[2] as num).toDouble());
      if (d < best) { best = d; near = k[0] as String; }
    }
    if (near != null && !kecamatan.containsKey(near)) { kecamatan[near] = hari; baru = true; }

    if (baru) _save();
    return baru;
  }

  double _haversine(double la1, double lo1, double la2, double lo2) {
    const r = 6371000.0;
    final dLa = (la2 - la1) * math.pi / 180, dLo = (lo2 - lo1) * math.pi / 180;
    final a = math.sin(dLa / 2) * math.sin(dLa / 2) +
        math.cos(la1 * math.pi / 180) * math.cos(la2 * math.pi / 180) *
            math.sin(dLo / 2) * math.sin(dLo / 2);
    return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
  }
}
