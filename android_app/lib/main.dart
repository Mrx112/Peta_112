import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:geolocator/geolocator.dart';
import 'package:url_launcher/url_launcher.dart';
import 'api.dart';
import 'jelajah.dart';
import 'tempat.dart';

void main() => runApp(const PetaApp());

Color hexColor(String h) {
  h = h.replaceAll('#', '').trim();
  if (h.length == 6) h = 'FF$h';
  return Color(int.tryParse(h, radix: 16) ?? 0xFF64748B);
}

const katColor = <String, int>{
  'kriminal': 0xFFEF4444, 'kecelakaan': 0xFFF97316, 'kebakaran': 0xFFDC2626,
  'banjir': 0xFF3B82F6, 'bencana': 0xFFB45309, 'lalulintas': 0xFFF59E0B,
  'tawuran': 0xFFE11D48, 'narkoba': 0xFF7C3AED, 'judi': 0xFF9333EA, 'preman': 0xFFBE123C,
  'prostitusi': 0xFFDB2777, 'acara': 0xFF8B5CF6, 'event': 0xFF8B5CF6,
  'pembangunan': 0xFF14B8A6, 'ekonomi': 0xFF10B981, 'promosi': 0xFF059669,
  'wisata': 0xFFEC4899, 'cuaca': 0xFF0EA5E9, 'lainnya': 0xFF64748B,
};
int catC(String k) => katColor[k] ?? 0xFF64748B;

const center = LatLng(-7.0245, 110.4203);

class PetaApp extends StatelessWidget {
  const PetaApp({super.key});
  @override
  Widget build(BuildContext context) {
    final scheme = ColorScheme.fromSeed(seedColor: const Color(0xFF2563EB), brightness: Brightness.dark);
    return MaterialApp(
      title: 'Peta Jelajah Semarang',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(useMaterial3: true, colorScheme: scheme, scaffoldBackgroundColor: const Color(0xFF0B1220)),
      home: const Home(),
    );
  }
}

class AppData {
  List<Kecamatan> kec = [];
  List<Berita> berita = [];
  List<Cctv> cctv = [];
  AutoInfo auto = AutoInfo(diperbarui: '-', model: '-', kejadian: const []);
  final Jelajah jelajah = Jelajah();
  List<List<dynamic>> get kecList => kec.map((k) => <dynamic>[k.id, k.lat, k.lng]).toList();
}

class Home extends StatefulWidget {
  const Home({super.key});
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> {
  int tab = 0;
  bool loading = true;
  String? error;
  final data = AppData();

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    setState(() { loading = true; error = null; });
    try {
      await data.jelajah.load();
      final res = await Future.wait([Api.kecamatan(), Api.berita(), Api.cctv(), Api.auto()]);
      data.kec = res[0] as List<Kecamatan>;
      data.berita = res[1] as List<Berita>;
      data.cctv = res[2] as List<Cctv>;
      data.auto = res[3] as AutoInfo;
    } catch (e) {
      error = '$e';
    }
    if (mounted) setState(() => loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final tabs = [
      MapTab(data: data, onJelajah: () => setState(() {})),
      JelajahTab(data: data, onChange: () => setState(() {})),
      BeritaTab(data: data),
      AiTab(data: data),
      const LaporTab(),
    ];
    return Scaffold(
      appBar: AppBar(
        title: const Text('Peta Jelajah Semarang'),
        backgroundColor: const Color(0xFF111827),
        actions: [IconButton(onPressed: loading ? null : load, icon: const Icon(Icons.refresh))],
      ),
      body: loading
          ? const Center(child: CircularProgressIndicator())
          : error != null
              ? _ErrorView(msg: error!, onRetry: load)
              : IndexedStack(index: tab, children: tabs),
      bottomNavigationBar: NavigationBar(
        selectedIndex: tab,
        onDestinationSelected: (i) => setState(() => tab = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.map), label: 'Peta'),
          NavigationDestination(icon: Icon(Icons.explore), label: 'Jelajah'),
          NavigationDestination(icon: Icon(Icons.article), label: 'Berita'),
          NavigationDestination(icon: Icon(Icons.smart_toy), label: 'AI'),
          NavigationDestination(icon: Icon(Icons.add_location_alt), label: 'Lapor'),
        ],
      ),
    );
  }
}

class _ErrorView extends StatelessWidget {
  final String msg;
  final VoidCallback onRetry;
  const _ErrorView({required this.msg, required this.onRetry});
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off, size: 48, color: Colors.white54),
            const SizedBox(height: 12),
            const Text('Gagal terhubung ke server', style: TextStyle(fontWeight: FontWeight.bold)),
            const SizedBox(height: 6),
            Text(msg, textAlign: TextAlign.center, style: const TextStyle(color: Colors.white54, fontSize: 12)),
            const SizedBox(height: 16),
            FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh), label: const Text('Coba lagi')),
            const SizedBox(height: 8),
            const Text(kBaseUrl, style: TextStyle(color: Colors.white38, fontSize: 11)),
          ]),
        ),
      );
}

// ================= PETA =================
class MapTab extends StatefulWidget {
  final AppData data;
  final VoidCallback onJelajah;
  const MapTab({super.key, required this.data, required this.onJelajah});
  @override
  State<MapTab> createState() => _MapTabState();
}

class _MapTabState extends State<MapTab> {
  final mapCtrl = MapController();
  final searchCtrl = TextEditingController();
  LatLng? me;
  double? acc;
  StreamSubscription<Position>? sub;
  bool follow = false;
  bool showCctv = true, showBerita = true, showAi = true, showFog = true;
  List<Place> results = [];
  LatLng? searchPin;
  bool searching = false;

  @override
  void dispose() { sub?.cancel(); searchCtrl.dispose(); super.dispose(); }

  Future<void> toggleGps() async {
    if (me != null) { sub?.cancel(); setState(() { me = null; follow = false; }); return; }
    if (!await Geolocator.isLocationServiceEnabled()) { _snack('Aktifkan GPS/Lokasi di HP Anda.'); return; }
    var p = await Geolocator.checkPermission();
    if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
    if (p == LocationPermission.denied || p == LocationPermission.deniedForever) { _snack('Izin lokasi ditolak.'); return; }
    setState(() => follow = true);
    sub = Geolocator.getPositionStream(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 4),
    ).listen((pos) {
      final c = LatLng(pos.latitude, pos.longitude);
      final baru = widget.data.jelajah.record(pos.latitude, pos.longitude, widget.data.kecList);
      setState(() { me = c; acc = pos.accuracy; });
      if (baru) widget.onJelajah();
      if (follow) mapCtrl.move(c, mapCtrl.camera.zoom < 15 ? 16 : mapCtrl.camera.zoom);
    });
  }

  Future<void> alamatSaya() async {
    if (me == null) { _snack('Aktifkan "Posisi saya" dulu.'); return; }
    _snack('Mengambil alamat…');
    final a = await Tempat.alamat(me!.latitude, me!.longitude);
    if (!mounted) return;
    showModalBottomSheet(context: context, showDragHandle: true, builder: (_) => Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('📍 Lokasi Anda', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
        const SizedBox(height: 8),
        Text(a.isEmpty ? 'Alamat tidak ditemukan.' : a),
        const SizedBox(height: 8),
        Text('${me!.latitude.toStringAsFixed(5)}, ${me!.longitude.toStringAsFixed(5)}', style: const TextStyle(color: Colors.white54, fontSize: 12)),
      ]),
    ));
  }

  Future<void> cari(String q) async {
    setState(() => searching = true);
    try {
      final r = await Tempat.cari(q);
      if (mounted) setState(() => results = r);
      if (r.isEmpty) _snack('Tempat tidak ditemukan.');
    } catch (_) {
      _snack('Pencarian gagal (jaringan).');
    }
    if (mounted) setState(() => searching = false);
  }

  void pilih(Place p) {
    setState(() { searchPin = LatLng(p.lat, p.lng); results = []; });
    mapCtrl.move(searchPin!, 16);
    FocusScope.of(context).unfocus();
  }

  void _snack(String s) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(s), duration: const Duration(seconds: 2)));

  @override
  Widget build(BuildContext context) {
    final d = widget.data;
    final j = d.jelajah;

    final polys = <Polygon>[];
    if (showFog) {
      final keys = j.petak.keys.toList();
      final start = keys.length > 2500 ? keys.length - 2500 : 0;
      for (var i = start; i < keys.length; i++) {
        final b = Jelajah.cellBounds(keys[i]);
        polys.add(Polygon(points: [LatLng(b[0], b[1]), LatLng(b[0], b[3]), LatLng(b[2], b[3]), LatLng(b[2], b[1])],
          color: const Color(0x3322C55E), borderColor: const Color(0x5522C55E), borderStrokeWidth: 0.5));
      }
    }

    final markers = <Marker>[];
    for (final k in d.kec) {
      final visited = j.kecamatan.containsKey(k.id);
      markers.add(Marker(point: LatLng(k.lat, k.lng), width: 130, height: 42, child: _dot(hexColor(k.color), k.name, visited)));
    }
    if (showBerita) {
      for (final b in d.berita.where((e) => e.hasCoord)) {
        markers.add(Marker(point: LatLng(b.y, b.x), width: 26, height: 26, child: _pin(Color(catC(b.kat)), Icons.warning_amber_rounded, () => _beritaSheet(b))));
      }
    }
    if (showAi) {
      for (final b in d.auto.kejadian.where((e) => e.hasCoord)) {
        markers.add(Marker(point: LatLng(b.y, b.x), width: 26, height: 26, child: _pin(Color(catC(b.kat)), Icons.smart_toy, () => _beritaSheet(b, ai: true))));
      }
    }
    if (showCctv) {
      for (final c in d.cctv) {
        markers.add(Marker(point: LatLng(c.y, c.x), width: 24, height: 24, child: _pin(const Color(0xFF0EA5E9), Icons.videocam, () => _cctvSheet(c))));
      }
    }
    if (searchPin != null) {
      markers.add(Marker(point: searchPin!, width: 30, height: 30, child: const Icon(Icons.place, color: Color(0xFFEF4444), size: 30)));
    }
    if (me != null) {
      markers.add(Marker(point: me!, width: 26, height: 26, child: Container(
        decoration: BoxDecoration(color: const Color(0xFF2563EB), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 3),
          boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 4)]))));
    }

    return Stack(children: [
      FlutterMap(
        mapController: mapCtrl,
        options: const MapOptions(initialCenter: center, initialZoom: 11.3, maxZoom: 18, minZoom: 9),
        children: [
          TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.mrx112.peta', maxZoom: 19),
          if (polys.isNotEmpty) PolygonLayer(polygons: polys),
          if (me != null && acc != null && acc! > 1)
            CircleLayer(circles: [CircleMarker(point: me!, radius: acc!, useRadiusInMeter: true,
              color: const Color(0x222563EB), borderColor: const Color(0x882563EB), borderStrokeWidth: 1)]),
          MarkerLayer(markers: markers),
          const RichAttributionWidget(attributions: [TextSourceAttribution('OpenStreetMap')]),
        ],
      ),
      Positioned(top: 8, left: 8, right: 8, child: Column(children: [
        Material(elevation: 3, borderRadius: BorderRadius.circular(10), color: const Color(0xFF1F2937),
          child: TextField(controller: searchCtrl, textInputAction: TextInputAction.search, onSubmitted: cari,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(hintText: 'Cari tempat di Semarang…', border: InputBorder.none,
              contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              prefixIcon: searching ? const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))) : const Icon(Icons.search),
              suffixIcon: searchCtrl.text.isEmpty ? null : IconButton(icon: const Icon(Icons.close), onPressed: () => setState(() { searchCtrl.clear(); results = []; searchPin = null; }))))),
        if (results.isNotEmpty) Container(
          margin: const EdgeInsets.only(top: 4), constraints: const BoxConstraints(maxHeight: 260),
          decoration: BoxDecoration(color: const Color(0xFF1F2937), borderRadius: BorderRadius.circular(10)),
          child: ListView(shrinkWrap: true, children: results.map((p) => ListTile(dense: true,
            leading: const Icon(Icons.place_outlined, size: 20), title: Text(p.nama, maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: p.tipe.isEmpty ? null : Text(p.tipe, style: const TextStyle(fontSize: 11)), onTap: () => pilih(p))).toList())),
      ])),
      Positioned(left: 8, bottom: 8, child: Wrap(spacing: 6, children: [
        _chip('📹', showCctv, () => setState(() => showCctv = !showCctv)),
        _chip('📰', showBerita, () => setState(() => showBerita = !showBerita)),
        _chip('🤖', showAi, () => setState(() => showAi = !showAi)),
        _chip('🟩 jelajah', showFog, () => setState(() => showFog = !showFog)),
      ])),
      Positioned(right: 12, bottom: 12, child: Column(children: [
        FloatingActionButton.small(heroTag: 'adr', onPressed: alamatSaya, child: const Icon(Icons.place)),
        const SizedBox(height: 8),
        FloatingActionButton.small(heroTag: 'z+', onPressed: () => mapCtrl.move(mapCtrl.camera.center, mapCtrl.camera.zoom + 1), child: const Icon(Icons.add)),
        const SizedBox(height: 8),
        FloatingActionButton.small(heroTag: 'z-', onPressed: () => mapCtrl.move(mapCtrl.camera.center, mapCtrl.camera.zoom - 1), child: const Icon(Icons.remove)),
        const SizedBox(height: 8),
        FloatingActionButton(heroTag: 'gps', backgroundColor: me != null ? const Color(0xFF2563EB) : null,
          onPressed: toggleGps, child: Icon(me != null ? Icons.my_location : Icons.location_searching)),
      ])),
    ]);
  }

  Widget _chip(String t, bool on, VoidCallback f) => FilterChip(
      label: Text(t, style: const TextStyle(fontSize: 11)), selected: on, onSelected: (_) => f(),
      visualDensity: VisualDensity.compact, backgroundColor: Colors.black54);

  Widget _dot(Color c, String name, bool visited) => Column(mainAxisSize: MainAxisSize.min, children: [
        Container(width: visited ? 12 : 9, height: visited ? 12 : 9,
          decoration: BoxDecoration(color: visited ? const Color(0xFF22C55E) : c, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 1.4)),
          child: visited ? const Icon(Icons.check, size: 8, color: Colors.white) : null),
        Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 9, fontWeight: FontWeight.bold, shadows: [Shadow(color: Colors.white, blurRadius: 3)], color: Color(0xFF111827)))),
      ]);
  Widget _pin(Color c, IconData i, VoidCallback onTap) => GestureDetector(onTap: onTap, child: Container(
        decoration: BoxDecoration(color: c, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 1.5)),
        child: Icon(i, size: 14, color: Colors.white)));

  void _beritaSheet(Berita b, {bool ai = false}) => showModalBottomSheet(context: context, showDragHandle: true, builder: (_) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            _badge(b.kat, Color(catC(b.kat))),
            if (ai) const Padding(padding: EdgeInsets.only(left: 6), child: _BadgeText('🤖 AI • belum diverifikasi', Color(0xFF92400E))),
          ]),
          const SizedBox(height: 8),
          Text(b.judul, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          if (b.ringkasan.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(b.ringkasan)),
          const SizedBox(height: 6),
          Text('📍 ${b.lokasi}  •  ${b.tanggal}', style: const TextStyle(color: Colors.white54, fontSize: 12)),
          const SizedBox(height: 10),
          ...b.sumber.map((s) => TextButton.icon(onPressed: () => _open(s.url), icon: const Icon(Icons.open_in_new, size: 16), label: Text(s.judul, maxLines: 2))),
        ]),
      ));

  void _cctvSheet(Cctv c) => showModalBottomSheet(context: context, showDragHandle: true, builder: (_) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const _BadgeText('📹 CCTV Publik', Color(0xFF0EA5E9)),
          const SizedBox(height: 8),
          Text(c.n, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          const SizedBox(height: 10),
          FilledButton.icon(onPressed: () => _open(c.u), icon: const Icon(Icons.play_arrow), label: const Text('Tonton stream (HLS)')),
          const SizedBox(height: 6),
          const Text('Sumber: PantauSemar Pemkot Semarang', style: TextStyle(color: Colors.white54, fontSize: 12)),
        ]),
      ));

  Future<void> _open(String url) async {
    final ok = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    if (!ok && mounted) _snack('Tidak bisa membuka tautan.');
  }
}

Widget _badge(String t, Color c) => Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(20)),
    child: Text(t, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)));

class _BadgeText extends StatelessWidget {
  final String t; final Color c;
  const _BadgeText(this.t, this.c);
  @override
  Widget build(BuildContext context) => Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(20)),
      child: Text(t, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)));
}

// ================= JELAJAH =================
class JelajahTab extends StatelessWidget {
  final AppData data;
  final VoidCallback onChange;
  const JelajahTab({super.key, required this.data, required this.onChange});
  @override
  Widget build(BuildContext context) {
    final j = data.jelajah;
    final total = data.kec.length;
    final sudah = j.kecamatan.length;
    final belum = data.kec.where((k) => !j.kecamatan.containsKey(k.id)).toList();
    final visited = data.kec.where((k) => j.kecamatan.containsKey(k.id)).toList()
      ..sort((a, b) => (j.kecamatan[b.id] ?? '').compareTo(j.kecamatan[a.id] ?? ''));
    return ListView(padding: const EdgeInsets.all(16), children: [
      const Text('🧭 Penjelajahan saya', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
      const SizedBox(height: 4),
      const Text('Area yang Anda lewati saat GPS aktif ditandai otomatis beserta tanggalnya. Tersimpan di HP ini saja.',
        style: TextStyle(color: Colors.white54, fontSize: 12)),
      const SizedBox(height: 14),
      Row(children: [
        _stat('Kecamatan', '$sudah / $total', const Color(0xFF22C55E)),
        const SizedBox(width: 10),
        _stat('Petak (±380 m)', '${j.petak.length}', const Color(0xFF3B82F6)),
      ]),
      const SizedBox(height: 8),
      LinearProgressIndicator(value: total == 0 ? 0 : sudah / total, minHeight: 8, backgroundColor: Colors.white12),
      const SizedBox(height: 16),
      if (visited.isNotEmpty) ...[
        const Text('Sudah dijelajahi', style: TextStyle(fontWeight: FontWeight.bold)),
        ...visited.map((k) => ListTile(dense: true,
          leading: const CircleAvatar(radius: 14, backgroundColor: Color(0xFF22C55E), child: Icon(Icons.check, size: 16, color: Colors.white)),
          title: Text(k.name), trailing: Text(j.kecamatan[k.id] ?? '', style: const TextStyle(color: Colors.white54, fontSize: 12)))),
      ],
      if (belum.isNotEmpty) ...[
        const SizedBox(height: 10),
        const Text('Belum dijelajahi', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.white54)),
        ...belum.map((k) => ListTile(dense: true,
          leading: const CircleAvatar(radius: 14, backgroundColor: Colors.white24, child: Icon(Icons.lock_outline, size: 15, color: Colors.white70)),
          title: Text(k.name, style: const TextStyle(color: Colors.white54)))),
      ],
      const SizedBox(height: 16),
      OutlinedButton.icon(onPressed: () async {
        final yes = await showDialog<bool>(context: context, builder: (_) => AlertDialog(
          title: const Text('Hapus riwayat jelajah?'),
          content: const Text('Semua penandaan area & tanggal di HP ini akan dihapus.'),
          actions: [TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Batal')),
            FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Hapus'))]));
        if (yes == true) { await j.reset(); onChange(); }
      }, icon: const Icon(Icons.delete_outline), label: const Text('Reset riwayat jelajah')),
    ]);
  }

  Widget _stat(String label, String val, Color c) => Expanded(child: Container(
      padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: const Color(0xFF111827), borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(val, style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: c)),
        Text(label, style: const TextStyle(fontSize: 11, color: Colors.white54)),
      ])));
}

// ================= BERITA =================
class BeritaTab extends StatefulWidget {
  final AppData data;
  const BeritaTab({super.key, required this.data});
  @override
  State<BeritaTab> createState() => _BeritaTabState();
}

class _BeritaTabState extends State<BeritaTab> {
  String q = '';
  @override
  Widget build(BuildContext context) {
    final all = [...widget.data.berita, ...widget.data.auto.kejadian];
    all.sort((a, b) => b.tanggal.compareTo(a.tanggal));
    final rows = all.where((b) => q.isEmpty || ('${b.judul} ${b.lokasi} ${b.kat}').toLowerCase().contains(q.toLowerCase())).toList();
    return Column(children: [
      Padding(padding: const EdgeInsets.all(10), child: TextField(
        decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Cari berita / lokasi…', isDense: true, border: OutlineInputBorder()),
        onChanged: (v) => setState(() => q = v))),
      Expanded(child: ListView.separated(
        itemCount: rows.length,
        separatorBuilder: (_, __) => const Divider(height: 1),
        itemBuilder: (_, i) {
          final b = rows[i];
          return ListTile(
            leading: CircleAvatar(backgroundColor: Color(catC(b.kat)), child: Icon(b.ai ? Icons.smart_toy : Icons.warning_amber_rounded, size: 18, color: Colors.white)),
            title: Text(b.judul, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5)),
            subtitle: Text('${b.lokasi} • ${b.tanggal} • ${b.kat}${b.ai ? ' • 🤖AI' : ''}', style: const TextStyle(fontSize: 11)),
            onTap: () => showModalBottomSheet(context: context, showDragHandle: true, builder: (_) => Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                _badge(b.kat, Color(catC(b.kat))),
                const SizedBox(height: 8),
                Text(b.judul, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                if (b.ringkasan.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(b.ringkasan)),
                const SizedBox(height: 6),
                Text('📍 ${b.lokasi} • ${b.tanggal}', style: const TextStyle(color: Colors.white54, fontSize: 12)),
                if (b.ai) const Padding(padding: EdgeInsets.only(top: 6), child: Text('🤖 Otomatis oleh AI — belum diverifikasi.', style: TextStyle(color: Color(0xFFFBBF24), fontSize: 11))),
                const SizedBox(height: 8),
                ...b.sumber.map((s) => TextButton.icon(onPressed: () => launchUrl(Uri.parse(s.url), mode: LaunchMode.externalApplication),
                  icon: const Icon(Icons.open_in_new, size: 16), label: Text(s.judul, maxLines: 2))),
              ]),
            )),
          );
        },
      )),
    ]);
  }
}

// ================= AI =================
class AiTab extends StatelessWidget {
  final AppData data;
  const AiTab({super.key, required this.data});
  @override
  Widget build(BuildContext context) {
    final a = data.auto;
    final cnt = <String, int>{};
    for (final k in a.kejadian) { cnt[k.kat] = (cnt[k.kat] ?? 0) + 1; }
    final entries = cnt.entries.toList()..sort((x, y) => y.value.compareTo(x.value));
    return ListView(padding: const EdgeInsets.all(16), children: [
      const Text('🤖 AI Autonomous (Ollama)', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
      const SizedBox(height: 4),
      Text('Diperbarui: ${a.diperbarui}  •  model: ${a.model}', style: const TextStyle(color: Colors.white54, fontSize: 12)),
      const SizedBox(height: 12),
      if (a.kejadian.isEmpty)
        const Card(child: Padding(padding: EdgeInsets.all(16), child: Text(
          'Belum ada temuan AI. Worker Ollama di server perlu berjalan dulu (layanan peta-ollama).')))
      else ...[
        Wrap(spacing: 8, runSpacing: 8, children: entries.map((e) => Chip(
          avatar: CircleAvatar(backgroundColor: Color(catC(e.key)), radius: 6),
          label: Text('${e.key}: ${e.value}'))).toList()),
        const SizedBox(height: 12),
        ...a.kejadian.take(50).map((b) => Card(child: ListTile(
          leading: CircleAvatar(backgroundColor: Color(catC(b.kat)), child: const Icon(Icons.smart_toy, size: 18, color: Colors.white)),
          title: Text(b.judul, style: const TextStyle(fontSize: 13.5)),
          subtitle: Text('${b.lokasi} • ${b.tanggal}', style: const TextStyle(fontSize: 11)),
          onTap: b.sumber.isEmpty ? null : () => launchUrl(Uri.parse(b.sumber.first.url), mode: LaunchMode.externalApplication),
        ))),
      ],
      const SizedBox(height: 16),
      const Text('Semua temuan AI dikumpulkan otomatis dari berita publik & belum diverifikasi manusia.',
        style: TextStyle(color: Colors.white38, fontSize: 11)),
    ]);
  }
}

// ================= LAPOR =================
class LaporTab extends StatefulWidget {
  const LaporTab({super.key});
  @override
  State<LaporTab> createState() => _LaporTabState();
}

class _LaporTabState extends State<LaporTab> {
  final judul = TextEditingController();
  final catatan = TextEditingController();
  String kat = 'kriminal';
  Position? pos;
  bool loadingGps = false;

  Future<void> getGps() async {
    setState(() => loadingGps = true);
    try {
      if (!await Geolocator.isLocationServiceEnabled()) throw 'GPS mati';
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) throw 'Izin ditolak';
      pos = await Geolocator.getCurrentPosition();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Lokasi gagal: $e')));
    }
    if (mounted) setState(() => loadingGps = false);
  }

  Future<void> kirim() async {
    if (judul.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Isi judul laporan.'))); return;
    }
    final loc = pos != null ? '${pos!.latitude},${pos!.longitude}' : '(tanpa lokasi)';
    final body = 'Laporan Peta Semarang\nKategori: $kat\nJudul: ${judul.text}\nLokasi: $loc\n'
        '${pos != null ? 'Peta: https://maps.google.com/?q=$loc\n' : ''}Catatan: ${catatan.text}';
    final uri = Uri(scheme: 'mailto', path: '', query: 'subject=${Uri.encodeComponent('Laporan: ${judul.text}')}&body=${Uri.encodeComponent(body)}');
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Tidak ada aplikasi email.')));
  }

  @override
  Widget build(BuildContext context) {
    const kats = ['kriminal', 'kecelakaan', 'kebakaran', 'banjir', 'bencana', 'lalulintas', 'lainnya'];
    return ListView(padding: const EdgeInsets.all(16), children: [
      const Text('📍 Lapor kejadian', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
      const SizedBox(height: 12),
      DropdownButtonFormField<String>(value: kat, decoration: const InputDecoration(labelText: 'Kategori', border: OutlineInputBorder()),
        items: kats.map((k) => DropdownMenuItem(value: k, child: Text(k))).toList(), onChanged: (v) => setState(() => kat = v ?? kat)),
      const SizedBox(height: 12),
      TextField(controller: judul, decoration: const InputDecoration(labelText: 'Judul / apa yang terjadi', border: OutlineInputBorder())),
      const SizedBox(height: 12),
      TextField(controller: catatan, maxLines: 3, decoration: const InputDecoration(labelText: 'Catatan (opsional)', border: OutlineInputBorder())),
      const SizedBox(height: 12),
      OutlinedButton.icon(onPressed: loadingGps ? null : getGps, icon: const Icon(Icons.my_location),
        label: Text(pos != null ? 'Lokasi: ${pos!.latitude.toStringAsFixed(5)}, ${pos!.longitude.toStringAsFixed(5)}' : (loadingGps ? 'Mengambil lokasi…' : 'Ambil lokasi saya'))),
      const SizedBox(height: 16),
      FilledButton.icon(onPressed: kirim, icon: const Icon(Icons.send), label: const Text('Kirim laporan')),
      const SizedBox(height: 10),
      const Text('Laporan dikirim lewat aplikasi email Anda. (Integrasi kirim langsung ke server bisa ditambah bila endpoint laporan sudah aktif.)',
        style: TextStyle(color: Colors.white38, fontSize: 11)),
    ]);
  }
}
