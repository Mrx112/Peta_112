/* =========================================================
   BISNIS — analisis peluang usaha per wilayah
   Skor = model indikator sederhana dari data peta (OSM), profil
   kecamatan (BPS/PPID), berita media, dan penilaian pengguna.
   Ini alat bantu keputusan, BUKAN jaminan.
   ========================================================= */
(function () {
  const S = window.Store, P = window.DATA_PROFIL || { kota: { fakta: [], sumber: {} }, kecamatan: {} };
  const sat = (x, k) => 1 - Math.exp(-Math.max(0, x) / k);
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const MAJOR = new Set(['motorway', 'trunk', 'primary', 'secondary']);

  const FEAT_LABEL = {
    kampus: 'Dekat kampus / banyak mahasiswa', sekolah: 'Banyak sekolah', kesehatan: 'Banyak fasilitas kesehatan',
    belanja: 'Pusat belanja / pasar', hotel: 'Banyak hotel', wisata: 'Kawasan wisata', transport: 'Simpul transportasi',
    permukiman: 'Permukiman padat', kepadatan: 'Kepadatan penduduk tinggi', ibadah: 'Banyak tempat ibadah (komunitas warga)',
    jalan: 'Dilalui jalan utama (mudah diakses)', industri: 'Kawasan industri (pekerja pabrik)', cbd: 'Pusat bisnis / perkantoran',
    berkembang: 'Wilayah sedang berkembang (perumahan baru)', econ: 'Daya beli warga (penilaian Anda)', positif: 'Banyak berita positif / event',
  };

  const TYPES = {
    warung: { nama: 'Warung makan / angkringan', icon: '🍛', w: { permukiman: .25, kampus: .2, industri: .2, jalan: .15, sekolah: .1, cbd: .1 }, ess: .8, comp: .45, rob: .5, krim: .3, modal: 'Rp5–30 juta',
      promo: ['Daftar di GoFood/GrabFood/ShopeeFood sejak hari pertama', 'Menu paket hemat di bawah Rp15 ribu + jam buka sampai malam', 'Pasang foto menu & harga jelas di Google Maps'] },
    kafe: { nama: 'Kafe / coffee shop', icon: '☕', w: { kampus: .3, cbd: .25, wisata: .15, econ: .15, positif: .1, jalan: .05 }, ess: .2, comp: .6, rob: .4, krim: .4, modal: 'Rp50–300 juta',
      promo: ['Konten TikTok/Instagram Reels tiap minggu (spot foto, menu baru)', 'Wi-Fi kencang + colokan → target mahasiswa & pekerja remote', 'Live music / nobar / acara komunitas untuk ramai di hari sepi'] },
    laundry: { nama: 'Laundry kiloan', icon: '🧺', w: { kampus: .45, permukiman: .25, industri: .15, kepadatan: .15 }, ess: .7, comp: .4, rob: .5, krim: .2, modal: 'Rp20–60 juta',
      promo: ['Paket langganan bulanan (mis. 30 kg/bulan) untuk anak kos', 'Antar-jemput gratis radius 2 km via WhatsApp', 'Brosur & stiker di kos-kosan sekitar'] },
    kos: { nama: 'Kos-kosan / kontrakan', icon: '🏠', w: { kampus: .5, industri: .3, cbd: .1, berkembang: .1 }, ess: .75, comp: .4, rob: .7, krim: .4, modal: 'Rp300 juta–1,5 M (bangunan)',
      promo: ['Iklan di Mamikos, Facebook Marketplace & grup info kos kampus', 'Foto kamar terang + video tur 360°', 'Puncak permintaan Juli–September (mahasiswa baru)'] },
    fotokopi: { nama: 'Fotokopi, ATK & print', icon: '🖨️', w: { kampus: .45, sekolah: .35, cbd: .2 }, ess: .5, comp: .4, rob: .6, krim: .2, modal: 'Rp15–50 juta',
      promo: ['Terima file via WhatsApp → siap ambil (print online)', 'Paket jilid skripsi/laporan saat musim tugas akhir', 'Kerja sama dengan sekolah untuk cetak soal & seragam'] },
    kelontong: { nama: 'Toko kelontong / minimarket lokal', icon: '🛒', w: { permukiman: .4, kepadatan: .3, ibadah: .15, jalan: .15 }, ess: .9, comp: .3, compCat: ['belanja'], rob: .6, krim: .3, modal: 'Rp20–150 juta',
      promo: ['Pesan via WhatsApp & antar gratis ke rumah warga sekitar', 'Kartu stempel/member: belanja 10x dapat diskon', 'Jual gas, galon & token listrik → bikin warga rutin datang'] },
    bengkel: { nama: 'Bengkel motor & tambal ban', icon: '🔧', w: { jalan: .4, industri: .25, permukiman: .2, kampus: .15 }, ess: .75, comp: .35, rob: .4, krim: .2, modal: 'Rp15–80 juta',
      promo: ['Daftarkan di Google Maps (orang cari "bengkel terdekat" saat darurat)', 'Paket servis + ganti oli hemat untuk ojol & pekerja', 'Layanan panggilan (bengkel datang) via WhatsApp'] },
    apotek: { nama: 'Apotek / toko alat kesehatan', icon: '💊', w: { kesehatan: .45, permukiman: .3, kepadatan: .25 }, ess: .85, comp: .35, rob: .5, krim: .3, modal: 'Rp150–400 juta (wajib apoteker & izin)',
      promo: ['Gabung Halodoc/GoApotik untuk pesanan online', 'Dekati praktik dokter & klinik sekitar (resep)', 'Cek tensi/gula darah gratis tiap pekan'] },
    oleh: { nama: 'Toko oleh-oleh khas Semarang', icon: '🎁', w: { wisata: .45, hotel: .25, transport: .2, cbd: .1 }, ess: .3, comp: .4, compCat: ['belanja'], rob: .6, krim: .3, modal: 'Rp30–150 juta',
      promo: ['Kerja sama komisi dengan hotel, sopir travel & pemandu wisata', 'Kemasan siap bawa ke kereta/pesawat + label bahasa Inggris', 'Jualan online (Tokopedia/Shopee) untuk pembeli luar kota'] },
    penginapan: { nama: 'Guest house / penginapan', icon: '🛏️', w: { wisata: .35, cbd: .25, transport: .25, kampus: .15 }, ess: .35, comp: .3, compCat: ['hotel'], rob: .6, krim: .4, modal: 'Rp200 juta–2 M',
      promo: ['Daftar di Traveloka, Tiket.com, Booking.com & Airbnb', 'Kumpulkan ulasan bintang 5 sejak tamu pertama', 'Paket untuk orang tua wisuda/mahasiswa baru & peserta event'] },
    bimbel: { nama: 'Bimbel / kursus', icon: '📚', w: { sekolah: .55, econ: .25, permukiman: .2 }, ess: .5, comp: .35, rob: .3, krim: .2, modal: 'Rp20–100 juta',
      promo: ['Kelas uji coba gratis + presentasi di sekolah/komite', 'Testimoni nilai/kelulusan siswa di Instagram', 'Grup WhatsApp orang tua per kelas'] },
    salon: { nama: 'Salon / barbershop', icon: '💈', w: { permukiman: .35, kampus: .3, cbd: .2, econ: .15 }, ess: .5, comp: .45, rob: .4, krim: .2, modal: 'Rp15–100 juta',
      promo: ['Booking via WhatsApp/Instagram, tanpa antre', 'Konten before–after di TikTok/Instagram', 'Kartu member: potong ke-6 gratis'] },
    ekspedisi: { nama: 'Agen ekspedisi / paket & jastip', icon: '📦', w: { kampus: .3, permukiman: .3, industri: .2, cbd: .2 }, ess: .6, comp: .35, rob: .5, krim: .3, modal: 'Rp10–40 juta',
      promo: ['Gandeng UMKM & seller online sekitar (jemput paket gratis)', 'Buka sampai malam & hari Minggu', 'Titip spanduk di pasar/kampus'] },
    material: { nama: 'Toko bangunan / material', icon: '🧱', w: { berkembang: .55, permukiman: .25, jalan: .2 }, ess: .6, comp: .3, rob: .4, krim: .3, modal: 'Rp150–500 juta',
      promo: ['Dekati mandor, tukang & developer perumahan baru', 'Antar barang gratis jarak dekat + kredit/tempo untuk kontraktor', 'Daftarkan di Google Maps dengan foto stok'] },
    katering: { nama: 'Katering harian & nasi kotak', icon: '🍱', w: { industri: .45, cbd: .3, kampus: .15, sekolah: .1 }, ess: .6, comp: .35, rob: .3, krim: .1, modal: 'Rp10–50 juta',
      promo: ['Tawarkan langganan makan siang ke HRD pabrik & kantor', 'Contoh menu gratis untuk koperasi/admin kantor', 'Pesanan acara (pengajian, arisan, rapat) via grup WhatsApp'] },
    jajanan: { nama: 'Sarapan & jajanan dekat sekolah', icon: '🥪', w: { sekolah: .6, permukiman: .25, ibadah: .15 }, ess: .6, comp: .4, rob: .4, krim: .1, modal: 'Rp3–15 juta',
      promo: ['Buka sebelum jam masuk sekolah & saat pulang', 'Harga ramah pelajar + menu sehat untuk menarik orang tua', 'Pre-order sarapan via WhatsApp untuk guru & orang tua'] },
  };

  const TAG_PROMO = {
    kampus: ['Promo khusus mahasiswa (tunjukkan KTM), terutama saat awal semester', 'Endorse akun info kampus/BEM & sponsori acara himpunan'],
    industri: ['Sesuaikan jam buka dengan pergantian shift & jam istirahat pabrik', 'Sebar info di grup WhatsApp pekerja / mess & kos karyawan'],
    cbd: ['Wajib Google Business Profile + foto bagus (banyak pencarian "terdekat")', 'Promo jam makan siang & paket untuk karyawan kantor'],
    wisata: ['Konten bertema landmark sekitar (Kota Lama, Lawang Sewu, dll.)', 'Menu/papan informasi dwibahasa + terima QRIS & kartu'],
    permukiman: ['Masuk grup WhatsApp RT/RW, PKK & karang taruna (gunakan data warga yang sudah Anda kenal di aplikasi ini)', 'Sponsori kegiatan warga: 17-an, pengajian, jalan sehat'],
    berkembang: ['Hadir sejak awal di perumahan baru — jadi pilihan pertama penghuni', 'Kerja sama dengan pengelola/marketing perumahan'],
    pelabuhan: ['Target sopir truk & pekerja logistik: buka 24 jam, area parkir luas'],
    bandara: ['Target pelancong & awak maskapai: cepat saji, bisa dibawa'],
    perkantoran: ['Paket langganan/korporat untuk kantor sekitar'],
    rob: ['Promosikan layanan antar saat banjir/hujan deras — saat itu pesaing tutup'],
  };

  // ---------- indikator ----------
  const rawCache = new Map();
  function catchment(node) { return node.level === 'rw' || node.level === 'rt' ? S.kelOf(node) : node; }
  function raw(node) {
    if (rawCache.has(node.id)) return rawCache.get(node.id);
    const count = items => { const c = {}; items.forEach(p => c[p.c] = (c[p.c] || 0) + 1); return c; };
    const area = node.props.area || 0.05;
    const cat = catchment(node);
    const tc = count(S.tempatIn(cat)), own = node === cat ? tc : count(S.tempatIn(node));
    const roads = S.jalanIn(cat), ownRoads = node === cat ? roads : S.jalanIn(node);
    const r = {
      area: cat.props.area || area, ownArea: area, tc, own,
      major: roads.filter(x => MAJOR.has(x.h)).length, ownMajor: ownRoads.filter(x => MAJOR.has(x.h)).length,
      resid: roads.filter(x => x.h === 'residential' || x.h === 'living_street').length,
    };
    rawCache.set(node.id, r);
    return r;
  }
  function profileOf(node) { return P.kecamatan[S.kecOf(node).name] || { tags: [] }; }
  // metrik mentah per area layanan (kec/kel); dibandingkan relatif (persentil) dengan wilayah setingkat
  function metrics(node) {
    const r = raw(node), t = k => (r.tc[k] || 0), A = Math.max(0.3, r.area);
    return {
      kampus: t('kampus') / Math.sqrt(A), sekolah: t('sekolah') / A, kesehatan: t('kesehatan') / A,
      belanja: t('belanja') / Math.sqrt(A), hotel: t('hotel') / Math.sqrt(A), wisata: (t('wisata') + t('sejarah')) / Math.sqrt(A),
      transport: t('transportasi') / Math.sqrt(A), permukiman: r.resid / A, ibadah: (t('masjid') + t('gereja') + t('klenteng') + t('vihara') + t('ibadah')) / A,
      jalan: r.major / Math.sqrt(A),
    };
  }
  const pctCache = {};
  function pct(node, key) {
    const lv = node.level === 'kec' ? 'kec' : 'kel';
    if (!pctCache[lv]) {
      const all = S.list[lv].map(metrics), sorted = {};
      Object.keys(all[0]).forEach(k => sorted[k] = all.map(m => m[k]).sort((a, b) => a - b));
      pctCache[lv] = sorted;
    }
    const arr = pctCache[lv][key], v = metrics(node)[key];
    let lo = 0; while (lo < arr.length && arr[lo] < v) lo++;
    let hi = lo; while (hi < arr.length && arr[hi] === v) hi++;
    return v === 0 ? 0 : ((lo + hi) / 2) / arr.length;
  }
  function features(node) {
    const cat = catchment(node), pr = profileOf(node), tags = new Set(pr.tags || []);
    const p = k => pct(cat, k);
    const bn = S.beritaIn(node), allB = [...bn.tepat, ...bn.luas];
    const econ = S.effective(node, 'ekonomi');
    const f = {
      kampus: clamp(p('kampus') * 0.75 + (tags.has('kampus') ? 0.35 : 0)),
      sekolah: p('sekolah'),
      kesehatan: p('kesehatan'),
      belanja: p('belanja'),
      hotel: clamp(p('hotel') + (tags.has('cbd') ? .1 : 0)),
      wisata: clamp(p('wisata') * 0.8 + (tags.has('wisata') ? .3 : 0)),
      transport: clamp(p('transport') * 0.8 + (tags.has('bandara') || tags.has('pelabuhan') ? .3 : 0)),
      permukiman: clamp(p('permukiman') * 0.85 + (tags.has('permukiman') ? .15 : 0)),
      kepadatan: pr.kepadatan ? clamp(sat(pr.kepadatan, 7000)) : p('permukiman'),
      ibadah: p('ibadah'),
      jalan: p('jalan'),
      industri: clamp(tags.has('industri') ? .8 : 0),
      cbd: clamp((tags.has('cbd') ? .7 : 0) + (tags.has('perkantoran') ? .3 : 0) + sat(raw(cat).tc.pemerintahan || 0, 12) * .2),
      berkembang: clamp(tags.has('berkembang') ? .8 : 0),
      econ: econ ? (+econ.v - 1) / 4 : 0.5,
      positif: clamp(sat(allB.filter(b => S.BERITA_KAT[b.kat].grup === 'positif').length, 1.5)),
      rob: clamp((tags.has('rob') ? .5 : 0) + sat(allB.filter(b => b.kat === 'banjir').length, 1) * .5),
      krim: clamp(sat(S.beritaScore(node), 2.5)),
      aman: S.effective(node, 'keamanan'),
    };
    return f;
  }

  // ---------- skor ----------
  function analyzeType(node, key, f) {
    f = f || features(node);
    const T = typeOf(key);
    let demand = 0, contrib = [];
    for (const [k, w] of Object.entries(T.w)) { const v = f[k] * w; demand += v; contrib.push([k, v, f[k]]); }
    let comp = T.comp * clamp(demand * 1.1);
    let compNote = 'diperkirakan dari ramainya wilayah';
    if (T.compCat) {
      const r = raw(node), n = T.compCat.reduce((a, c) => a + (r.tc[c] || 0), 0);
      comp = clamp(0.15 + sat(n, 6) * 0.75);
      compNote = `${n} usaha sejenis tercatat di OSM pada wilayah sekitar`;
    }
    let riskAman = 0;
    if (f.aman) riskAman = (3 - +f.aman.v) * 0.06;
    const risk = T.rob * f.rob * 0.3 + T.krim * f.krim * 0.3 + riskAman;
    const growth = f.berkembang * 0.6 + f.positif * 0.4;
    const fit = clamp(demand * 1.25 - comp * 0.35);
    const surv = clamp(0.12 + demand * 0.6 + T.ess * 0.22 + f.jalan * 0.1 + growth * 0.08 + (f.econ - .5) * 0.1 - comp * 0.22 - risk);
    contrib.sort((a, b) => b[1] - a[1]);
    const plus = contrib.filter(c => c[2] >= 0.35).slice(0, 3).map(c => FEAT_LABEL[c[0]]);
    const minus = [];
    if (comp > 0.4) minus.push(`Persaingan cukup ketat (${compNote})`);
    if (f.rob * T.rob > 0.25) minus.push('Wilayah rawan banjir/rob — siapkan lantai tinggi & stok aman');
    if (f.krim * T.krim > 0.15) minus.push('Ada berita kejahatan di sekitar — pasang CCTV & penerangan, atur jam tutup');
    if (f.aman && +f.aman.v <= 2) minus.push('Anda menilai wilayah ini rawan');
    const weakest = contrib.filter(c => c[1] > 0).length ? null : 'Indikator permintaan rendah di wilayah ini';
    if (weakest) minus.push(weakest);
    return { key, T, demand, comp, compNote, risk, fit, surv, plus, minus };
  }
  function survivalLabel(v) {
    if (v >= .72) return { t: 'Sangat kuat bertahan', c: '#16a34a' };
    if (v >= .58) return { t: 'Kuat', c: '#65a30d' };
    if (v >= .45) return { t: 'Cukup — perlu strategi', c: '#ca8a04' };
    if (v >= .32) return { t: 'Berisiko', c: '#ea580c' };
    return { t: 'Sangat berisiko', c: '#dc2626' };
  }
  function analyze(node) {
    const f = features(node);
    const list = Object.keys(TYPES).map(k => analyzeType(node, k, f)).sort((a, b) => (b.fit + b.surv) - (a.fit + a.surv));
    return { f, list };
  }
  function promoFor(node, a) {
    const pr = profileOf(node), f = features(node);
    const tags = (pr.tags || []).slice();
    if (f.kampus > .5 && !tags.includes('kampus')) tags.push('kampus');
    if (f.permukiman > .5 && !tags.includes('permukiman')) tags.push('permukiman');
    const out = [...a.T.promo];
    tags.forEach(t => (TAG_PROMO[t] || []).forEach(p => out.push(p)));
    const r = S.region(node.id);
    const ak = S.effective(node, 'akrab');
    if (ak && +ak.v >= 3) out.unshift('Warga sudah kenal/akrab dengan Anda — manfaatkan promosi dari mulut ke mulut & ketua RT/RW sebagai pembuka');
    if (r && r.warga && r.warga.length) out.push(`Undang ${r.warga.length} warga yang sudah Anda catat ke pembukaan (soft opening / tester gratis)`);
    return [...new Set(out)].slice(0, 8);
  }
  // ---------- mesin pencari bisnis (input bebas) ----------
  // kata kunci tiap jenis baku
  const ALIAS = {
    warung: ['warung', 'makan', 'nasi', 'angkringan', 'resto', 'rumah makan', 'warteg', 'padang', 'soto', 'bakso', 'mie', 'ayam', 'penyetan', 'kuliner', 'gudeg', 'seblak'],
    kafe: ['kafe', 'cafe', 'coffee', 'kopi', 'ngopi', 'kedai kopi', 'coffeeshop', 'cafe estetik', 'nongkrong', 'boba', 'minuman', 'teh', 'dessert'],
    laundry: ['laundry', 'cuci', 'londri', 'cucian', 'setrika', 'binatu'],
    kos: ['kos', 'kost', 'kontrakan', 'sewa kamar', 'indekos', 'rumah sewa', 'kamar sewa'],
    fotokopi: ['fotokopi', 'fotocopy', 'print', 'cetak', 'atk', 'alat tulis', 'percetakan', 'jilid', 'stempel'],
    kelontong: ['kelontong', 'sembako', 'minimarket', 'toko', 'warung sembako', 'grocery', 'retail', 'toko harian'],
    bengkel: ['bengkel', 'tambal ban', 'servis motor', 'servis mobil', 'ganti oli', 'montir', 'sparepart', 'cuci motor', 'cuci mobil', 'doorsmeer'],
    apotek: ['apotek', 'apotik', 'obat', 'farmasi', 'alat kesehatan', 'klinik', 'toko obat'],
    oleh: ['oleh-oleh', 'oleh oleh', 'souvenir', 'cinderamata', 'buah tangan', 'bandeng', 'lunpia', 'lumpia', 'wingko', 'khas semarang'],
    penginapan: ['hotel', 'penginapan', 'guest house', 'homestay', 'losmen', 'wisma', 'villa', 'kamar menginap', 'airbnb'],
    bimbel: ['bimbel', 'les', 'kursus', 'bimbingan belajar', 'privat', 'ngaji', 'pelatihan', 'course', 'tutor'],
    salon: ['salon', 'barbershop', 'pangkas', 'cukur', 'potong rambut', 'kecantikan', 'spa', 'nail', 'facial', 'make up'],
    ekspedisi: ['ekspedisi', 'paket', 'jne', 'j&t', 'kurir', 'pengiriman', 'cargo', 'jastip', 'titip beli', 'agen pengiriman'],
    material: ['material', 'toko bangunan', 'bangunan', 'besi', 'semen', 'cat', 'bahan bangunan', 'keramik', 'pipa'],
    katering: ['katering', 'catering', 'nasi kotak', 'nasi box', 'prasmanan', 'makan siang', 'frozen food', 'snack box'],
    jajanan: ['jajan', 'jajanan', 'gorengan', 'cilok', 'cireng', 'sarapan', 'cemilan', 'camilan', 'kue', 'donat', 'martabak'],
  };
  // leksikon: kata → bobot indikator (untuk usaha yang tak sama persis dengan jenis baku)
  const LEX = [
    [['mahasiswa', 'kampus', 'kuliah', 'anak muda', 'gen z', 'kekinian', 'estetik'], { kampus: .4, econ: .1 }],
    [['sekolah', 'pelajar', 'siswa', 'anak sekolah', 'tk', 'paud'], { sekolah: .4 }],
    [['sehat', 'obat', 'medis', 'klinik', 'bidan', 'dokter', 'herbal', 'bpjs'], { kesehatan: .4, permukiman: .1 }],
    [['grosir', 'eceran', 'belanja', 'toko', 'retail', 'pasar', 'jual'], { belanja: .3, permukiman: .2 }],
    [['turis', 'wisata', 'wisatawan', 'liburan', 'oleh-oleh', 'foto', 'instagramable'], { wisata: .35, hotel: .15 }],
    [['nginap', 'menginap', 'hotel', 'kamar', 'tidur'], { hotel: .35, transport: .15 }],
    [['truk', 'logistik', 'kirim', 'gudang', 'distribusi', 'ekspedisi', 'pelabuhan'], { transport: .35, industri: .15, jalan: .1 }],
    [['pabrik', 'buruh', 'karyawan pabrik', 'industri', 'shift'], { industri: .4 }],
    [['kantor', 'karyawan', 'pegawai', 'perkantoran', 'korporat', 'meeting'], { cbd: .35 }],
    [['rumah', 'warga', 'perumahan', 'komplek', 'keluarga', 'ibu rumah tangga', 'harian'], { permukiman: .35, kepadatan: .15 }],
    [['pinggir jalan', 'ruko', 'jalan raya', 'drive thru', 'strategis', 'lalu lintas'], { jalan: .4 }],
    [['perumahan baru', 'properti', 'developer', 'cluster', 'renovasi', 'kontraktor'], { berkembang: .4, material: 0 }],
    [['mewah', 'premium', 'elit', 'kelas atas', 'mahal'], { econ: .35, cbd: .1 }],
    [['murah', 'hemat', 'ekonomis', 'kaki lima', 'umkm', 'rumahan'], { permukiman: .25, kampus: .1 }],
    [['makan', 'makanan', 'kuliner', 'minum', 'minuman', 'snack', 'frozen'], { permukiman: .2, kampus: .15, jalan: .1, cbd: .1 }],
    [['jasa', 'service', 'servis', 'perawatan', 'reparasi'], { permukiman: .2, jalan: .15, kampus: .1 }],
    [['digital', 'online', 'olshop', 'online shop', 'gadget', 'hp', 'komputer', 'warnet', 'game'], { kampus: .25, cbd: .15, permukiman: .1 }],
    [['anak', 'bayi', 'mainan', 'baju anak'], { permukiman: .3, sekolah: .15 }],
    [['fashion', 'baju', 'pakaian', 'distro', 'butik', 'thrift', 'hijab', 'konveksi'], { kampus: .2, belanja: .2, cbd: .15, econ: .1 }],
    [['otomotif', 'motor', 'mobil', 'kendaraan', 'ban', 'oli'], { jalan: .35, industri: .1 }],
  ];
  const CUSTOM = {};   // key custom → type sintesis
  function typeOf(key) { return CUSTOM[key] || TYPES[key] || TYPES.warung; }
  function norm(s) { return (s || '').toLowerCase().replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  // cari jenis baku yang paling cocok dengan teks
  function matchBaku(q) {
    let best = null, bs = 0;
    for (const [k, words] of Object.entries(ALIAS)) {
      let s = 0; for (const w of words) if (q.includes(w)) s += w.length >= 5 ? 2 : 1;
      if (s > bs) { bs = s; best = k; }
    }
    return bs >= 2 ? best : null;
  }
  // resolusi input bebas → {key, type, baku}
  function resolve(query) {
    const q = norm(query);
    if (!q) return { key: S.state.settings.bisnisType || 'warung', baku: true };
    const baku = matchBaku(q);
    if (baku) return { key: baku, baku: true };
    // sintesis profil dari leksikon
    const w = {}; let hits = 0;
    for (const [words, add] of LEX) if (words.some(x => q.includes(x))) { for (const k in add) w[k] = (w[k] || 0) + add[k]; hits++; }
    if (!hits) { w.permukiman = .3; w.jalan = .2; w.kampus = .1; w.cbd = .1; }
    // normalisasi bobot
    let sum = Object.values(w).reduce((a, b) => a + b, 0) || 1;
    for (const k in w) w[k] = w[k] / sum;
    const retail = /jual|toko|shop|grosir|baju|fashion|gadget|material|oleh|sembako|kelontong/.test(q);
    const T = {
      nama: query.trim().replace(/^\w/, c => c.toUpperCase()), icon: '🔎', custom: true, w,
      ess: 0.5, comp: retail ? 0.5 : 0.45, rob: 0.5, krim: 0.3, modal: 'Bergantung skala usaha — survei harga sewa & peralatan setempat',
      promo: ['Daftarkan usaha di Google Maps & media sosial sejak awal', 'Manfaatkan GoFood/GrabFood/marketplace bila relevan', 'Minta ulasan pelanggan pertama untuk membangun reputasi'],
    };
    const key = '__q:' + q;
    CUSTOM[key] = T; scoreCache.clear();
    return { key, type: T, baku: false };
  }

  // ---------- keterangan risiko / gangguan ----------
  function gangguan(node, a, f) {
    f = f || features(node);
    const T = a.T, pr = profileOf(node);
    const bn = S.beritaIn(node), allB = [...bn.tepat, ...bn.luas];
    const nPreman = allB.filter(b => b.kat === 'preman').length;
    const nKrim = allB.filter(b => S.BERITA_KAT[b.kat].grup === 'kejahatan').length;
    const aman = f.aman ? +f.aman.v : null;           // 1..5 (penilaian pengguna)
    const amanRisk = aman ? (5 - aman) / 4 : 0.4;      // belum dinilai → sedang
    const ak = S.effective(node, 'akrab'); const akV = ak ? +ak.v : 0;  // 0..4
    const pct = v => Math.round(clamp(v) * 100);
    const items = [];
    // 1. gangguan keamanan lokal
    items.push({ label: 'Gangguan keamanan lokal (pencurian, perusakan)',
      pct: pct(0.12 + f.krim * 0.5 * T.krim / 0.5 + amanRisk * 0.3),
      note: nKrim ? `${nKrim} berita kejahatan tercatat di sekitar sini.` : 'Belum ada berita kejahatan menonjol di sekitar sini.' });
    // 2. pungli / preman / ormas
    items.push({ label: 'Pungli / premanisme / "uang keamanan"',
      pct: pct(0.1 + sat(nPreman, 1) * 0.5 + (pr.tags || []).includes('industri') * 0.15 + (pr.tags || []).includes('cbd') * 0.1 + f.belanja * 0.15),
      note: nPreman ? 'Ada laporan premanisme di wilayah ini — kenali ketua RT/RW & aparat setempat.' : 'Rawan di area pasar, terminal & kawasan ramai; urus izin lingkungan sejak awal.' });
    // 3. gangguan dari luar daerah (orang yang tidak suka / sengaja mengganggu) — PERKIRAAN KASAR
    const luar = 0.1 + f.krim * 0.3 + (1 - akV / 4) * 0.3 + (f.cbd + f.wisata) * 0.1 + a.comp * 0.2;
    items.push({ label: 'Gangguan dari luar / pesaing / orang yang tidak suka', ext: true,
      pct: pct(luar),
      note: akV >= 3 ? 'Warga sudah mengenal Anda — ini menurunkan risiko gangguan dari luar.' : 'Makin dikenal & diterima warga sekitar, makin kecil risiko ini. Nilai keakraban warga di tab Jelajah.' });
    // 4. banjir / rob
    if (f.rob > 0.25) items.push({ label: 'Gangguan banjir / rob', pct: pct(f.rob * 0.9),
      note: 'Siapkan lantai tinggi, asuransi, & rencana saat musim hujan.' });
    // 5. persaingan
    items.push({ label: 'Tekanan persaingan usaha sejenis', pct: pct(a.comp),
      note: a.compNote });
    items.sort((x, y) => y.pct - x.pct);
    return items;
  }

  // nilai peluang (0..1) untuk pewarnaan peta
  const scoreCache = new Map();
  function scoreFor(node, key) {
    if (node.level === 'rw' || node.level === 'rt') node = S.kelOf(node); // area layanan = kelurahan (ringan)
    const ck = node.id + '|' + key;
    if (!scoreCache.has(ck)) { const a = analyzeType(node, key); scoreCache.set(ck, (a.fit + a.surv) / 2); }
    return scoreCache.get(ck);
  }
  if (S.onChange) S.onChange(() => scoreCache.clear());
  const RAMP = ['#7f1d1d', '#dc2626', '#f59e0b', '#a3e635', '#16a34a', '#065f46'];
  function colorFor(node, key) { const v = scoreFor(node, key); return RAMP[Math.min(5, Math.floor(v * 6))]; }

  // ---------- tampilan ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bar = (v, c) => `<div class="mini-bar" style="width:100%;height:7px"><span style="width:${Math.round(v * 100)}%;background:${c}"></span></div>`;
  function srcLink(key) { const s = P.kota.sumber[key]; return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.judul)}</a>` : ''; }
  function riskColor(p) { return p >= 65 ? '#dc2626' : p >= 45 ? '#f97316' : p >= 25 ? '#eab308' : '#22c55e'; }
  function card(node, a, open) {
    const sl = survivalLabel(a.surv);
    const g = gangguan(node, a);
    return `<details class="bz" ${open ? 'open' : ''}><summary>
        <span class="bz-ico">${a.T.icon}</span><span class="bz-name">${esc(a.T.nama)}</span>
        <span class="bz-tag" style="background:${sl.c}">${sl.t}</span></summary>
      <div class="bz-body">
        <div class="bz-row"><span>Kecocokan wilayah</span>${bar(a.fit, '#3a86ff')}<b>${Math.round(a.fit * 100)}</b></div>
        <div class="bz-row"><span>Daya tahan usaha</span>${bar(a.surv, sl.c)}<b>${Math.round(a.surv * 100)}</b></div>
        <div class="bz-row"><span>Tingkat persaingan</span>${bar(a.comp, '#f97316')}<b>${Math.round(a.comp * 100)}</b></div>
        ${a.plus.length ? `<div class="bz-h">✅ Kenapa cocok</div><ul>${a.plus.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${a.minus.length ? `<div class="bz-h">⚠️ Yang perlu diwaspadai</div><ul>${a.minus.map(p => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <div class="bz-h">🚧 Potensi gangguan yang mungkin Anda alami</div>
        ${g.map(x => `<div class="bz-risk"><div class="bz-row"><span>${x.ext ? '🎯 ' : ''}${esc(x.label)}</span>${bar(x.pct / 100, riskColor(x.pct))}<b>${x.pct}%</b></div><div class="bz-rnote">${esc(x.note)}</div></div>`).join('')}
        <div class="bz-h">📣 Pendekatan promosi</div><ul>${promoFor(node, a).map(p => `<li>${esc(p)}</li>`).join('')}</ul>
        <div class="bz-foot">Perkiraan modal awal umum: ${esc(a.T.modal)} · <a data-bmap="${a.key}">🗺️ Petakan peluang usaha ini di seluruh kota</a></div>
      </div></details>`;
  }
  function renderTab(node, pick) {
    const { f, list } = analyze(node);
    const pr = profileOf(node), kec = S.kecOf(node);
    const r = raw(node);
    const ind = [
      ['🎓', 'Kampus', (r.tc.kampus || 0)], ['🏫', 'Sekolah', (r.tc.sekolah || 0)], ['🏥', 'Faskes', (r.tc.kesehatan || 0)],
      ['🛍️', 'Pasar/belanja', (r.tc.belanja || 0)], ['🏨', 'Hotel', (r.tc.hotel || 0)], ['📸', 'Wisata/sejarah', (r.tc.wisata || 0) + (r.tc.sejarah || 0)],
      ['🛣️', 'Jalan utama', r.major], ['🏘️', 'Jalan permukiman', r.resid],
    ];
    const scopeNote = node.level === 'rw' || node.level === 'rt' ? `Indikator dihitung untuk area layanan (Kel. ${esc(S.kelOf(node).name)}), karena pelanggan datang dari sekitar ±1 km.` : '';
    const bn = S.beritaIn(node), crime = [...bn.tepat, ...bn.luas].filter(b => S.BERITA_KAT[b.kat].grup === 'kejahatan').length;
    const chosen = pick ? analyzeType(node, pick, f) : null;
    return `
      <div class="bz-profile">
        <div class="bz-h">📍 Gambaran Kec. ${esc(kec.name)}</div>
        <p>${esc(pr.karakter || '')}</p>
        <div class="chips">${(pr.tags || []).map(t => `<span class="chip static">${esc(t)}</span>`).join('')}</div>
        ${pr.penduduk ? `<p class="small">👥 Penduduk ${pr.penduduk.toLocaleString('id-ID')} jiwa · kepadatan ${pr.kepadatan.toLocaleString('id-ID')} jiwa/km² (${pr.tahun}) — ${srcLink(pr.src)}</p>` : '<p class="small muted">Data penduduk resmi per kecamatan untuk wilayah ini belum didapat; kepadatan diperkirakan dari kerapatan jalan permukiman.</p>'}
      </div>
      <div class="bz-h">📊 Indikator wilayah (data peta OSM)</div>
      <div class="bz-ind">${ind.map(i => `<div><span>${i[0]}</span><b>${i[2]}</b><small>${i[1]}</small></div>`).join('')}</div>
      <div class="small muted">${scopeNote} Berita kejahatan terkait: ${crime} · Banjir/rob: ${f.rob > .4 ? 'rawan' : 'tidak menonjol'} · Daya beli: ${S.effective(node, 'ekonomi') ? S.EKONOMI[S.effective(node, 'ekonomi').v - 1].label : 'belum Anda nilai (isi di tab Jelajah agar lebih akurat)'}</div>
      <div class="field"><label>🔎 Ketik usaha apa pun, sistem menganalisa &amp; memetakannya:</label>
        <div class="row gap"><input type="text" data-bq placeholder="mis. toko baju, cuci mobil, warnet game, apotek…" value="${esc(pick && typeOf(pick).custom ? typeOf(pick).nama : '')}"><button class="btn sm primary" data-bgo>Analisa</button></div>
        <select data-bpick style="margin-top:6px"><option value="">— atau pilih jenis umum —</option>${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === pick ? 'selected' : ''}>${t.icon} ${t.nama}</option>`).join('')}</select></div>
      ${chosen ? `<div class="bz-h">🔎 Analisis "${esc(chosen.T.nama)}" di ${esc(S.fullName(node))}</div>${card(node, chosen, true)}` : ''}
      <div class="bz-h">🏆 Usaha paling cocok di ${esc(S.fullName(node))}</div>
      ${list.slice(0, 6).map((a, i) => card(node, a, !chosen && i === 0)).join('')}
      <details class="bz"><summary><span class="bz-ico">📉</span><span class="bz-name">Kurang cocok di sini</span></summary><div class="bz-body"><ul>${list.slice(-4).map(a => `<li>${a.T.icon} ${esc(a.T.nama)} — kecocokan ${Math.round(a.fit * 100)}, daya tahan ${Math.round(a.surv * 100)}</li>`).join('')}</ul></div></details>
      <div class="bz-h">🌐 Fakta Kota Semarang (sumber internet)</div>
      <ul class="bz-facts">${P.kota.fakta.map(x => `<li><b>${esc(x.k)}:</b> ${esc(x.v)} <span class="muted">— ${srcLink(x.src)}</span></li>`).join('')}</ul>
      <p class="hint"><b>Cara membaca:</b> skor 0–100 adalah <b>model perkiraan</b> dari jumlah kampus, sekolah, faskes, pasar, hotel, wisata, dan kerapatan jalan (OpenStreetMap), profil kecamatan (BPS/PPID), berita media di aplikasi ini, serta penilaian ekonomi & keamanan yang Anda isi. Ini bukan kepastian. Sebelum membuka usaha, lakukan survei langsung: hitung lalu-lalang orang pada jam ramai, cek harga sewa, dan tanya pesaing terdekat.</p>`;
  }

  window.Bisnis = { TYPES, features, analyze, analyzeType, renderTab, colorFor, scoreFor, survivalLabel, RAMP, resolve, typeOf, gangguan };
})();
