/* =========================================================
   STORE — data wilayah, indeks, dan data jelajah pengguna
   ========================================================= */
(function () {
  const W = window.DATA_WILAYAH, R = window.DATA_RTRW;
  const LS_KEY = 'petaSemarang.v1';

  // ---------- Konstanta status ----------
  const STATUS = [
    { v: 0, key: 'belum', label: 'Belum dijelajahi', color: '#8b95a5' },
    { v: 1, key: 'rencana', label: 'Rencana dikunjungi', color: '#ffd166' },
    { v: 2, key: 'sedang', label: 'Sedang dijelajahi', color: '#f4a261' },
    { v: 3, key: 'dijelajahi', label: 'Sudah dijelajahi', color: '#2ec4a6' },
    { v: 4, key: 'dipetakan', label: 'Sudah dipetakan lengkap', color: '#3a86ff' },
  ];
  const AKRAB = [
    { v: 0, label: 'Belum kenal', color: '#cbd5e1' },
    { v: 1, label: 'Pernah bertemu', color: '#fde68a' },
    { v: 2, label: 'Kenal sebagian warga', color: '#fbbf24' },
    { v: 3, label: 'Akrab dengan warga', color: '#34d399' },
    { v: 4, label: 'Warga sudah hafal kita', color: '#059669' },
  ];
  const WARGA_STATUS = [
    { v: 'belum', label: 'Belum kenal', color: '#94a3b8' },
    { v: 'kenal', label: 'Kenal', color: '#fbbf24' },
    { v: 'hafal', label: 'Sudah hafal kita', color: '#10b981' },
  ];
  const KATEGORI = {
    masjid: { label: 'Masjid / Musala', color: '#16a34a', icon: '🕌', major: false },
    gereja: { label: 'Gereja', color: '#7c3aed', icon: '⛪', major: false },
    klenteng: { label: 'Klenteng', color: '#dc2626', icon: '🏮', major: true },
    vihara: { label: 'Vihara', color: '#f59e0b', icon: '☸️', major: true },
    pura: { label: 'Pura', color: '#ea580c', icon: '🛕', major: true },
    ibadah: { label: 'Tempat ibadah lain', color: '#65a30d', icon: '🙏', major: false },
    sekolah: { label: 'Sekolah', color: '#0ea5e9', icon: '🏫', major: false },
    kampus: { label: 'Kampus', color: '#2563eb', icon: '🎓', major: true },
    kesehatan: { label: 'Kesehatan', color: '#ef4444', icon: '🏥', major: false },
    pemerintahan: { label: 'Pemerintahan & layanan', color: '#64748b', icon: '🏛️', major: false },
    belanja: { label: 'Pasar & belanja', color: '#db2777', icon: '🛍️', major: true },
    transportasi: { label: 'Transportasi', color: '#0f766e', icon: '🚉', major: true },
    hotel: { label: 'Hotel & penginapan', color: '#a855f7', icon: '🏨', major: false },
    sejarah: { label: 'Bangunan bersejarah', color: '#b45309', icon: '🏯', major: true },
    wisata: { label: 'Wisata', color: '#e11d48', icon: '📸', major: true },
    taman: { label: 'Taman & olahraga', color: '#22c55e', icon: '🌳', major: false },
    lainnya: { label: 'Lainnya', color: '#6b7280', icon: '📍', major: false },
    custom: { label: 'Bangunan buatan saya', color: '#ff006e', icon: '⭐', major: true },
  };
  // ---- Kondisi sosial, ekonomi & keamanan (penilaian pengguna, skala 1-5) ----
  const KEAMANAN = [
    { v: 1, label: 'Sangat rawan — hindari', color: '#b91c1c' },
    { v: 2, label: 'Rawan', color: '#f97316' },
    { v: 3, label: 'Waspada / sedang', color: '#facc15' },
    { v: 4, label: 'Aman', color: '#84cc16' },
    { v: 5, label: 'Sangat aman', color: '#15803d' },
  ];
  const EKONOMI = [
    { v: 1, label: 'Ekonomi sangat rendah', color: '#7f1d1d' },
    { v: 2, label: 'Ekonomi rendah', color: '#c2410c' },
    { v: 3, label: 'Ekonomi menengah', color: '#eab308' },
    { v: 4, label: 'Ekonomi menengah-atas', color: '#0ea5e9' },
    { v: 5, label: 'Ekonomi tinggi', color: '#1d4ed8' },
  ];
  const SOSIAL = [
    { v: 1, label: 'Rentan konflik', color: '#9f1239' },
    { v: 2, label: 'Kurang kondusif', color: '#e11d48' },
    { v: 3, label: 'Biasa', color: '#a3a3a3' },
    { v: 4, label: 'Rukun / guyub', color: '#14b8a6' },
    { v: 5, label: 'Sangat rukun & aktif', color: '#0f766e' },
  ];
  // Kategori penanda keamanan yang diisi sendiri oleh pengguna
  const LAPORAN = {
    kriminal: { label: 'Rawan pencurian / begal / jambret', color: '#dc2626', icon: '🚨' },
    preman: { label: 'Rawan premanisme / pemalakan', color: '#9a3412', icon: '⚠️' },
    narkoba: { label: 'Rawan peredaran narkoba (dilaporkan)', color: '#7e22ce', icon: '💊' },
    prostitusi: { label: 'Prostitusi (dilaporkan)', color: '#db2777', icon: '🚫' },
    judi: { label: 'Perjudian (dilaporkan)', color: '#a16207', icon: '🎲' },
    tawuran: { label: 'Tawuran / konflik', color: '#b91c1c', icon: '💥' },
    gelap: { label: 'Jalan gelap / sepi', color: '#334155', icon: '🌑' },
    kecelakaan: { label: 'Rawan kecelakaan', color: '#ea580c', icon: '🚧' },
    banjir: { label: 'Rawan banjir / rob', color: '#0284c7', icon: '🌊' },
    aman: { label: 'Titik aman (pos kamling, ramai)', color: '#16a34a', icon: '🛡️' },
    lainnya: { label: 'Lainnya', color: '#6b7280', icon: '📌' },
  };
  const TINGKAT = ['', 'Rendah', 'Sedang', 'Tinggi'];
  const HIGHWAY = {
    motorway: 'Jalan tol', trunk: 'Jalan arteri utama', primary: 'Jalan arteri primer', secondary: 'Jalan kolektor',
    tertiary: 'Jalan lokal utama', unclassified: 'Jalan lokal', residential: 'Jalan permukiman', living_street: 'Gang / jalan lingkungan',
  };
  const LEVELS = ['kec', 'kel', 'rw', 'rt'];
  const LEVEL_NAME = { kota: 'Kota', kec: 'Kecamatan', kel: 'Kelurahan', rw: 'RW', rt: 'RT' };

  // ---------- Indeks wilayah ----------
  const byId = {};           // id -> {id, level, name, props, feature, parent, children[]}
  const list = { kec: [], kel: [], rw: [], rt: [] };

  function centroid(geom) {
    // titik label: pusat luasan cincin luar terbesar
    let rings = geom.type === 'Polygon' ? [geom.coordinates[0]] : geom.coordinates.map(p => p[0]);
    let best = null, bestA = -1;
    for (const r of rings) {
      let a = 0, cx = 0, cy = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
        a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
      }
      if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; }
    }
    return best;
  }
  function bbox(geom) {
    let b = [180, 90, -180, -90];
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const p of polys) for (const c of p[0]) {
      if (c[0] < b[0]) b[0] = c[0]; if (c[1] < b[1]) b[1] = c[1];
      if (c[0] > b[2]) b[2] = c[0]; if (c[1] > b[3]) b[3] = c[1];
    }
    return b;
  }
  function add(level, f, parentId) {
    const p = f.properties;
    const node = {
      id: p.id, level, name: p.name, props: p, feature: f, parent: parentId ? byId[parentId] : null, children: [],
      label: p.label || centroid(f.geometry), bbox: bbox(f.geometry),
    };
    byId[p.id] = node; list[level].push(node);
    if (node.parent) node.parent.children.push(node);
  }
  W.kecamatan.features.forEach(f => add('kec', f, null));
  W.kelurahan.features.forEach(f => add('kel', f, f.properties.kec));
  R.rw.features.forEach(f => add('rw', f, f.properties.kel));
  R.rt.features.forEach(f => add('rt', f, f.properties.rw));

  function fullName(node) {
    if (!node) return 'Kota Semarang';
    if (node.level === 'kec') return 'Kec. ' + node.name;
    if (node.level === 'kel') return 'Kel. ' + node.name;
    if (node.level === 'rw') return node.name + ' ' + node.parent.name;
    return node.name + ' / ' + node.parent.name + ' ' + node.parent.parent.name;
  }
  function ancestors(node) { const a = []; let n = node; while (n) { a.unshift(n); n = n.parent; } return a; }
  function kelOf(node) { return node.level === 'kel' ? node : node.level === 'kec' ? null : node.level === 'rw' ? node.parent : node.parent.parent; }
  function kecOf(node) { let n = node; while (n.parent) n = n.parent; return n; }

  // titik-dalam-poligon (ray casting)
  function pip(pt, geom) {
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    let inside = false;
    for (const poly of polys) {
      let inPoly = false;
      for (let k = 0; k < poly.length; k++) {
        const r = poly[k]; let c = false;
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
          if (((r[i][1] > pt[1]) !== (r[j][1] > pt[1])) && (pt[0] < (r[j][0] - r[i][0]) * (pt[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0])) c = !c;
        }
        if (k === 0) inPoly = c; else if (c) inPoly = false;
      }
      if (inPoly) inside = true;
    }
    return inside;
  }
  function locate(lng, lat) {
    // cari kecamatan -> kelurahan -> rw -> rt yang memuat titik
    const out = {};
    let pool = list.kec;
    for (const lv of LEVELS) {
      const hit = pool.find(n => lng >= n.bbox[0] && lng <= n.bbox[2] && lat >= n.bbox[1] && lat <= n.bbox[3] && pip([lng, lat], n.feature.geometry));
      if (!hit) break;
      out[lv] = hit; pool = hit.children;
    }
    return out;
  }

  // ---------- Tempat & jalan ----------
  const TEMPAT = window.DATA_TEMPAT.map((p, i) => ({ ...p, i }));
  const JALAN = window.DATA_JALAN.map((r, i) => ({ ...r, i }));
  const tempatByKel = {}, jalanByKel = {};
  TEMPAT.forEach(p => (tempatByKel[p.k] = tempatByKel[p.k] || []).push(p));
  JALAN.forEach(r => (jalanByKel[r.k] = jalanByKel[r.k] || []).push(r));

  function itemsIn(node, byKel) {
    if (!node) return Object.values(byKel).flat();
    if (node.level === 'kec') return node.children.flatMap(k => byKel[k.id] || []);
    if (node.level === 'kel') return byKel[node.id] || [];
    const kel = kelOf(node);
    return (byKel[kel.id] || []).filter(p => pip([p.x, p.y], node.feature.geometry));
  }

  // ---------- State pengguna (localStorage) ----------
  const DEFAULT = {
    version: 1,
    regions: {},       // id -> {status, akrab, color, note, ketua, kontak, tanggal, warga[], kunjungan[], updated}
    buildings: [],     // bangunan buatan / bangunan OSM yang diberi nama
    drawings: [],      // area gambar bebas
    laporan: [],       // penanda keamanan buatan pengguna
    settings: {
      style: 'liberty', colorMode: 'wilayah', bisnisType: 'warung', alarm: true, cctv: true, traffic: true, people: true, extrude: false, extrudeBy: 'jelajah', terrain: false,
      buildings3d: true, labels: { kec: true, kel: true, rw: true, rt: true, jalan: true, tempat: true },
      lines: { kec: true, kel: true, rw: true, rt: true }, kategori: {}, autoRotate: false, fillOpacity: 0.45,
      lite: true, safety: false, berita: true, beritaOff: {}, beritaTahun: '', safetyHeat: true, safetyPolice: true, laporanOff: {},
    },
  };
  let state;
  try { state = JSON.parse(localStorage.getItem(LS_KEY)) || null; } catch (e) { state = null; }
  state = deepMerge(structuredClone(DEFAULT), state || {});
  function deepMerge(a, b) {
    for (const k in b) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deepMerge(a[k], b[k]);
      else a[k] = b[k];
    }
    return a;
  }
  const listeners = [];
  let saveTimer = null;
  function save(reason) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { console.warn('Gagal simpan', e); }
    }, 150);
    listeners.forEach(fn => fn(reason));
  }
  function onChange(fn) { listeners.push(fn); }

  function region(id, create) {
    if (!state.regions[id] && create) state.regions[id] = { warga: [], kunjungan: [] };
    return state.regions[id] || null;
  }
  function setRegion(id, patch) {
    const r = region(id, true);
    Object.assign(r, patch, { updated: new Date().toISOString() });
    cleanup(id);
    save({ type: 'region', id });
  }
  function cleanup(id) {
    const r = state.regions[id];
    if (!r) return;
    const empty = r.status == null && r.akrab == null && r.keamanan == null && r.ekonomi == null && r.sosial == null && !r.rawanWaktu && !r.color && !r.note && !r.ketua && !r.kontak && !r.tanggal &&
      !(r.warga && r.warga.length) && !(r.kunjungan && r.kunjungan.length);
    if (empty) delete state.regions[id];
  }
  function clearRegion(id, recursive) {
    delete state.regions[id];
    if (recursive) descendants(byId[id]).forEach(n => delete state.regions[n.id]);
    save({ type: 'region', id });
  }
  function descendants(node) {
    const out = [];
    (function walk(n) { n.children.forEach(c => { out.push(c); walk(c); }); })(node);
    return out;
  }
  function applyToChildren(id, fields) {
    const src = region(id) || {};
    descendants(byId[id]).forEach(n => {
      const r = region(n.id, true);
      fields.forEach(f => { if (src[f] == null || src[f] === '') delete r[f]; else r[f] = src[f]; });
      cleanup(n.id);
    });
    save({ type: 'bulk', id });
  }

  // nilai efektif: milik sendiri, atau diwarisi dari induk
  function effective(node, field) {
    let n = node;
    while (n) { const r = state.regions[n.id]; if (r && r[field] != null && r[field] !== '') return { v: r[field], own: n === node, from: n }; n = n.parent; }
    return null;
  }

  // statistik progres per wilayah (berdasarkan RT efektif)
  function progress(node) {
    const rts = node ? (node.level === 'rt' ? [node] : descendants(node).filter(n => n.level === 'rt')) : list.rt;
    const c = [0, 0, 0, 0, 0]; let ak = 0, akN = 0;
    for (const rt of rts) {
      const e = effective(rt, 'status'); c[e ? +e.v : 0]++;
      const a = effective(rt, 'akrab'); if (a) { ak += +a.v; akN++; }
    }
    const total = rts.length || 1;
    return {
      total: rts.length, counts: c, explored: (c[3] + c[4]) / total, touched: (c[1] + c[2] + c[3] + c[4]) / total,
      mapped: c[4] / total, akrab: akN ? ak / akN : 0, akrabCoverage: akN / total,
    };
  }
  function wargaStats(node) {
    const ids = node ? [node, ...descendants(node)].map(n => n.id) : Object.keys(state.regions);
    let t = 0, h = 0, k = 0;
    ids.forEach(id => { const r = state.regions[id]; if (r && r.warga) r.warga.forEach(w => { t++; if (w.status === 'hafal') h++; else if (w.status === 'kenal') k++; }); });
    return { total: t, hafal: h, kenal: k, belum: t - h - k };
  }

  // ---------- Berita (dari media) ----------
  const BERITA_KAT = {
    kriminal: { label: 'Begal / jambret / pencurian', color: '#dc2626', icon: '🚨', grup: 'kejahatan' },
    preman: { label: 'Premanisme / pemalakan', color: '#9a3412', icon: '⚠️', grup: 'kejahatan' },
    narkoba: { label: 'Narkoba', color: '#7e22ce', icon: '💊', grup: 'kejahatan' },
    prostitusi: { label: 'Prostitusi', color: '#db2777', icon: '🚫', grup: 'kejahatan' },
    judi: { label: 'Perjudian', color: '#a16207', icon: '🎲', grup: 'kejahatan' },
    tawuran: { label: 'Tawuran / gangster', color: '#b91c1c', icon: '💥', grup: 'kejahatan' },
    banjir: { label: 'Banjir / rob', color: '#0284c7', icon: '🌊', grup: 'bencana' },
    event: { label: 'Event & festival', color: '#16a34a', icon: '🎉', grup: 'positif' },
    promosi: { label: 'Promosi & wisata', color: '#0d9488', icon: '📣', grup: 'positif' },
    ekonomi: { label: 'Ekonomi & UMKM', color: '#ca8a04', icon: '💰', grup: 'positif' },
    pembangunan: { label: 'Pembangunan', color: '#2563eb', icon: '🏗️', grup: 'positif' },
  };
  const BERITA_GRUP = { kejahatan: 'Kejahatan', bencana: 'Bencana', positif: 'Positif & promosi' };
  const PRESISI_LV = { kecamatan: 'kec', kelurahan: 'kel', jalan: 'rt', titik: 'rt' };
  const BERITA = ((window.DATA_BERITA || {}).kejadian || []).map((b, i) => {
    let x = b.x, y = b.y;
    if (b.at) {
      const n = b.at.kec ? list.kec.find(k => k.name === b.at.kec) : list.kel.find(k => k.name === b.at.kel);
      if (n) { x = n.label[0] + (b.at.dx || 0); y = n.label[1] + (b.at.dy || 0); }
    }
    const loc = locate(x, y), upto = LEVELS.indexOf(PRESISI_LV[b.presisi] || 'rt');
    const ids = LEVELS.filter((lv, k) => k <= upto && loc[lv]).map(lv => loc[lv].id);
    return { ...b, i, x, y, ids, finest: ids.length ? byId[ids[ids.length - 1]] : null };
  });
  // berita di dalam wilayah (lokasi tepat) + berita yang lokasinya hanya disebut di tingkat lebih luas
  function beritaIn(node) {
    if (!node) return { tepat: BERITA, luas: [] };
    const anc = new Set(ancestors(node).map(a => a.id));
    const tepat = [], luas = [];
    for (const b of BERITA) {
      if (b.ids.includes(node.id)) tepat.push(b);
      else if (b.finest && anc.has(b.finest.id)) luas.push(b);
    }
    return { tepat, luas };
  }
  // skor kerawanan dari berita: jumlah berita kejahatan yang menyangkut wilayah ini
  const scoreCache = new Map();
  function beritaScore(node) {
    if (scoreCache.has(node.id)) return scoreCache.get(node.id);
    const r = beritaIn(node);
    const crime = b => BERITA_KAT[b.kat] && BERITA_KAT[b.kat].grup === 'kejahatan';
    const v = r.tepat.filter(crime).length + 0.5 * r.luas.filter(crime).length;
    scoreCache.set(node.id, v);
    return v;
  }
  const BERITA_LEVEL = [
    { min: 0, label: 'Tidak ada berita kejahatan', color: '#d1fae5' },
    { min: 0.5, label: 'Sedikit (berita di sekitar)', color: '#fde68a' },
    { min: 1, label: 'Ada berita kejahatan', color: '#fb923c' },
    { min: 2, label: 'Beberapa berita kejahatan', color: '#ef4444' },
    { min: 4, label: 'Banyak berita kejahatan', color: '#7f1d1d' },
  ];
  function beritaLevel(v) { let r = BERITA_LEVEL[0]; for (const l of BERITA_LEVEL) if (v >= l.min) r = l; return r; }
  const MEDIA = [
    ['detik.com', 'detikcom', '#c4161c'], ['kompas.com', 'Kompas.com', '#0d5ca6'], ['kompas.tv', 'Kompas TV', '#0d5ca6'], ['liputan6.com', 'Liputan6', '#f26522'],
    ['okezone.com', 'Okezone', '#2b9bd7'], ['tribunnews.com', 'Tribunnews', '#0b4ea2'], ['tirto.id', 'Tirto', '#1d3557'], ['merdeka.com', 'Merdeka', '#e02826'],
    ['rri.co.id', 'RRI', '#0b5aa2'], ['inews.id', 'iNews', '#1e3a8a'], ['rctiplus.com', 'RCTI+ / iNews', '#1e40af'], ['cnnindonesia.com', 'CNN Indonesia', '#cc0000'],
    ['metrotvnews.com', 'Metro TV', '#1b3f8b'], ['antaranews.com', 'ANTARA', '#c8102e'], ['suaramerdeka.com', 'Suara Merdeka', '#00529b'], ['republika.co.id', 'Republika', '#0f7a3b'],
    ['tempo.co', 'Tempo', '#d7001f'], ['jawapos.com', 'Jawa Pos', '#e30613'], ['espos.id', 'Espos', '#e2231a'], ['solopos.com', 'Solopos', '#e2231a'], ['jpnn.com', 'JPNN', '#ee1d23'],
    ['katadata.co.id', 'Katadata', '#0a7c86'], ['bisnis.com', 'Bisnis.com', '#00395d'], ['cnbcindonesia.com', 'CNBC Indonesia', '#003c71'], ['voi.id', 'VOI', '#e4002b'],
    ['rmol.id', 'RMOL', '#b91c1c'], ['polri.go.id', 'Humas/Tribrata Polri', '#4b5563'], ['mongabay.co.id', 'Mongabay', '#3f7d20'], ['ayosemarang.com', 'Ayo Semarang', '#ef6c00'],
    ['indonesia.travel', 'Indonesia.travel', '#0e7490'], ['koran-jakarta.com', 'Koran Jakarta', '#1f2937'], ['medcom.id', 'Medcom', '#ed1c24'], ['tvku.tv', 'TVKU', '#1e40af'],
    ['merahputih.com', 'MerahPutih', '#dc2626'], ['inilah.com', 'Inilah.com', '#d32f2f'],
  ];
  function media(url) {
    let h = ''; try { h = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { }
    const m = MEDIA.find(([d]) => h === d || h.endsWith('.' + d));
    return m ? { nama: m[1], color: m[2], host: h } : { nama: h.split('.').slice(-2, -1)[0] || h, color: '#475569', host: h };
  }

  function uid() { return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }

  window.Store = {
    STATUS, AKRAB, WARGA_STATUS, KEAMANAN, EKONOMI, SOSIAL, LAPORAN, TINGKAT, KATEGORI, HIGHWAY, LEVELS, LEVEL_NAME,
    byId, list, TEMPAT, JALAN, tempatByKel, jalanByKel,
    get state() { return state; },
    setState(s) { state = deepMerge(structuredClone(DEFAULT), s); save({ type: 'all' }); },
    reset() { state = structuredClone(DEFAULT); save({ type: 'all' }); },
    save, onChange, region, setRegion, clearRegion, applyToChildren, effective, progress, wargaStats, descendants,
    fullName, ancestors, kelOf, kecOf, pip, locate, itemsIn, centroid, uid,
    BERITA, BERITA_KAT, BERITA_GRUP, BERITA_LEVEL, BERITA_REKAP: (window.DATA_BERITA || {}).rekap || [], BERITA_UPDATE: (window.DATA_BERITA || {}).diperbarui,
    beritaIn, beritaScore, beritaLevel, media,
    tempatIn: n => itemsIn(n, tempatByKel), jalanIn: n => itemsIn(n, jalanByKel),
  };
})();
