/* =========================================================
   LIVE — lampu sinyal kerawanan, CCTV publik Pemkot Semarang,
   analisis AI di browser (COCO-SSD) & animasi arus lalu lintas.
   Semua berat (video, AI) hanya dimuat saat dipakai.
   ========================================================= */
(function () {
  const S = window.Store, M = window.MapView;
  const D = window.DATA_CCTV || { kamera: [], jalan: { type: 'FeatureCollection', features: [] } };
  const CAM = Object.fromEntries(D.kamera.map(c => [c.id, c]));
  const LV = [
    { k: 'na', t: 'Belum dianalisis', c: '#94a3b8' },
    { k: 'lancar', t: 'Lancar', c: '#22c55e' },
    { k: 'ramai', t: 'Ramai', c: '#eab308' },
    { k: 'padat', t: 'Padat', c: '#f97316' },
    { k: 'macet', t: 'Macet', c: '#dc2626' },
  ];
  const LVC = Object.fromEntries(LV.map(l => [l.k, l]));
  const LABEL = { person: 'Orang', car: 'Mobil', motorcycle: 'Motor', bus: 'Bus', truck: 'Truk', bicycle: 'Sepeda' };
  const BOXC = { person: '#f472b6', car: '#38bdf8', motorcycle: '#a3e635', bus: '#fbbf24', truck: '#fb923c', bicycle: '#c084fc' };
  const VEH = new Set(['car', 'motorcycle', 'bus', 'truck', 'bicycle']);
  const STALE = 15 * 60 * 1000;
  const st = () => S.state.settings;
  const live = {};   // camId -> {lv, veh, ppl, moving, crowd, t}
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fc = f => ({ type: 'FeatureCollection', features: f });
  const pt = (c, p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: p });
  let map, ready = false;

  // ---------- lampu sinyal ----------
  function alarmFC() {
    const out = [], now = Date.now();
    for (const b of S.BERITA) {
      if (S.BERITA_KAT[b.kat].grup !== 'kejahatan' || !b.lng) continue;
      const age = (now - new Date(b.tanggal)) / 864e5;
      out.push(pt([b.lng, b.lat], { src: 'berita', w: age < 120 ? 1 : age < 400 ? 0.7 : 0.45, c: '#ef4444', n: b.judul }));
    }
    for (const l of S.state.laporan || []) {
      if (S.LAPORAN && S.LAPORAN[l.kat] && S.LAPORAN[l.kat].netral) continue;
      out.push(pt([l.lng, l.lat], { src: 'laporan', w: 0.6 + 0.1 * (l.tingkat || 1), c: '#ef4444', n: l.judul || 'Laporan saya' }));
    }
    for (const [id, v] of Object.entries(live)) {
      if (!v.crowd || now - v.t > STALE) continue;
      const c = CAM[id]; out.push(pt([c.x, c.y], { src: 'cctv', w: 1, c: '#f59e0b', n: `Kerumunan terpantau CCTV ${c.n}` }));
    }
    return fc(out);
  }
  // titik orang (perkiraan JUMLAH yang terdeteksi di tiap kamera, bukan posisi persis —
  // disebar acak-tetap di sekitar kamera supaya ringan)
  function peopleFC() {
    const out = [], now = Date.now();
    for (const [id, v] of Object.entries(live)) {
      if (!v.ppl || now - v.t > STALE) continue;
      const c = CAM[id], k = c.y * 1000 + c.x; let seed = Math.floor(k) % 9973;
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const n = Math.min(30, Math.round(v.ppl));
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, r = (0.3 + 0.7 * rnd()) * 55 / 111000;
        out.push(pt([c.x + Math.cos(a) * r / Math.cos(c.y * Math.PI / 180), c.y + Math.sin(a) * r], { cam: id, ph: Math.floor(rnd() * 100) }));
      }
    }
    return fc(out);
  }
  function camFC() {
    const now = Date.now();
    return fc(D.kamera.map(c => { const v = live[c.id]; const k = v && now - v.t < STALE ? v.lv : 'na'; return pt([c.x, c.y], { id: c.id, n: c.n, col: LVC[k].c, k }); }));
  }
  function trafficColorExpr() {
    const now = Date.now(), pairs = [];
    for (const [id, v] of Object.entries(live)) if (now - v.t < STALE) pairs.push(id, LVC[v.lv].c);
    return pairs.length ? ['match', ['get', 'cam'], ...pairs, LVC.na.c] : LVC.na.c;
  }
  function slowIds() { const now = Date.now(); return Object.entries(live).filter(([, v]) => now - v.t < STALE && (v.lv === 'padat' || v.lv === 'macet')).map(([k]) => k); }

  function addLayers() {
    map = M.map; ready = false;
    if (map.getSource('alarm')) return;
    const s = st();
    const vis = on => on ? 'visible' : 'none';
    map.addSource('traffic', { type: 'geojson', data: D.jalan });
    map.addLayer({ id: 'traffic-base', type: 'line', source: 'traffic', minzoom: 12, layout: { visibility: vis(s.traffic), 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': trafficColorExpr(), 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 17, 10], 'line-opacity': 0.55 } });
    map.addLayer({ id: 'traffic-flow', type: 'line', source: 'traffic', minzoom: 13, layout: { visibility: vis(s.traffic), 'line-join': 'round' },
      filter: ['!', ['in', ['get', 'cam'], ['literal', slowIds()]]],
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.5, 17, 3.5], 'line-opacity': 0.9, 'line-dasharray': [0, 4, 3] } });
    map.addLayer({ id: 'traffic-slow', type: 'line', source: 'traffic', minzoom: 13, layout: { visibility: vis(s.traffic), 'line-join': 'round' },
      filter: ['in', ['get', 'cam'], ['literal', slowIds()]],
      paint: { 'line-color': '#fff7ed', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.5, 17, 3.5], 'line-opacity': 0.9, 'line-dasharray': [0, 4, 3] } });

    map.addSource('alarm', { type: 'geojson', data: alarmFC() });
    map.addLayer({ id: 'alarm-wave1', type: 'circle', source: 'alarm', layout: { visibility: vis(s.alarm) },
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 10, 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 2.5, 'circle-stroke-opacity': 0.8, 'circle-pitch-alignment': 'map' } });
    map.addLayer({ id: 'alarm-wave2', type: 'circle', source: 'alarm', layout: { visibility: vis(s.alarm) },
      paint: { 'circle-color': 'rgba(0,0,0,0)', 'circle-radius': 10, 'circle-stroke-color': ['get', 'c'], 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.5, 'circle-pitch-alignment': 'map' } });
    map.addLayer({ id: 'alarm-glow', type: 'circle', source: 'alarm', layout: { visibility: vis(s.alarm) },
      paint: { 'circle-color': ['get', 'c'], 'circle-radius': 16, 'circle-blur': 0.9, 'circle-opacity': 0.7 } });
    map.addLayer({ id: 'alarm-core', type: 'circle', source: 'alarm', layout: { visibility: vis(s.alarm) },
      paint: { 'circle-color': ['get', 'c'], 'circle-radius': 4.5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });

    map.addSource('people', { type: 'geojson', data: peopleFC() });
    map.addLayer({ id: 'people-dot', type: 'circle', source: 'people', minzoom: 13, layout: { visibility: vis(s.people) },
      paint: { 'circle-color': '#22d3ee', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 2, 17, 4.5], 'circle-opacity': 0.9, 'circle-stroke-color': '#0e7490', 'circle-stroke-width': 0.5, 'circle-pitch-alignment': 'map' } });

    map.addSource('cctv', { type: 'geojson', data: camFC() });
    map.addLayer({ id: 'cctv-pt', type: 'circle', source: 'cctv', layout: { visibility: vis(s.cctv) },
      paint: { 'circle-color': ['get', 'col'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 15, 10], 'circle-stroke-color': '#0f172a', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'cctv-ico', type: 'symbol', source: 'cctv', layout: { visibility: vis(s.cctv), 'text-field': '📹', 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 8, 15, 13], 'text-allow-overlap': true } });
    map.addLayer({ id: 'cctv-lbl', type: 'symbol', source: 'cctv', minzoom: 14, layout: { visibility: vis(s.cctv), 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 9 },
      paint: { 'text-color': '#0f172a', 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    ready = true;
  }
  function refresh() {
    if (!ready) return;
    map.getSource('alarm').setData(alarmFC());
    map.getSource('cctv').setData(camFC());
    map.getSource('people').setData(peopleFC());
    map.setPaintProperty('traffic-base', 'line-color', trafficColorExpr());
    const slow = slowIds();
    map.setFilter('traffic-flow', ['!', ['in', ['get', 'cam'], ['literal', slow]]]);
    map.setFilter('traffic-slow', ['in', ['get', 'cam'], ['literal', slow]]);
    renderPane();
  }
  function setVis(key, layers, on) {
    st()[key] = on; S.save({ type: 'settings' });
    if (ready) layers.forEach(l => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'));
  }

  // ---------- loop animasi (±15 fps, hanya saat ada yg terlihat) ----------
  const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let lastA = 0, fastStep = 0, slowStep = 0, tick = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (!ready || document.hidden || t - lastA < 66) return;
    lastA = t; tick++;
    const s = st();
    if (s.alarm) {
      const z = map.getZoom(), base = Math.max(10, (z - 9) * 7);
      const k1 = (t % 1500) / 1500, k2 = ((t + 750) % 1500) / 1500;
      map.setPaintProperty('alarm-wave1', 'circle-radius', ['*', ['get', 'w'], 6 + k1 * base * 2.2]);
      map.setPaintProperty('alarm-wave1', 'circle-stroke-opacity', ['*', ['get', 'w'], 0.95 * (1 - k1)]);
      map.setPaintProperty('alarm-wave2', 'circle-radius', ['*', ['get', 'w'], 6 + k2 * base * 2.2]);
      map.setPaintProperty('alarm-wave2', 'circle-stroke-opacity', ['*', ['get', 'w'], 0.8 * (1 - k2)]);
      const on = Math.floor(t / 450) % 2 === 0;   // kedip seperti lampu sirene
      map.setPaintProperty('alarm-glow', 'circle-opacity', on ? 0.85 : 0.15);
      map.setPaintProperty('alarm-core', 'circle-color', on ? ['get', 'c'] : '#7f1d1d');
    }
    if (s.traffic && map.getZoom() >= 13) {
      fastStep = (fastStep + 1) % DASH.length;
      map.setPaintProperty('traffic-flow', 'line-dasharray', DASH[fastStep]);
      if (tick % 5 === 0) { slowStep = (slowStep + 1) % DASH.length; map.setPaintProperty('traffic-slow', 'line-dasharray', DASH[slowStep]); }
    }
    if (s.people && map.getZoom() >= 13) {   // kedip halus seperti gerak (tanpa setData/frame → ringan)
      map.setPaintProperty('people-dot', 'circle-opacity', ['interpolate', ['linear'], ['%', ['+', ['get', 'ph'], tick], 100], 0, 0.45, 50, 1, 100, 0.45]);
    }
  }

  // ---------- pemuatan pustaka (lazy) ----------
  const loaded = {};
  function loadScript(src) {
    return loaded[src] || (loaded[src] = new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej(new Error('Gagal memuat ' + src)); document.head.appendChild(el); }));
  }
  const loadHls = () => window.Hls ? Promise.resolve() : loadScript('https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js');
  let model = null, modelP = null;
  function loadModel() {
    if (model) return Promise.resolve(model);
    return modelP || (modelP = loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js')
      .then(() => loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js'))
      .then(() => window.cocoSsd.load({ base: 'lite_mobilenet_v2' })).then(m => (model = m)));
  }
  function attach(video, url) {
    return loadHls().then(() => {
      video.crossOrigin = 'anonymous'; video.muted = true; video.playsInline = true;
      if (window.Hls && Hls.isSupported()) {
        const h = new Hls({ maxBufferLength: 6, liveSyncDurationCount: 2, enableWorker: true });
        h.loadSource(url); h.attachMedia(video); video._hls = h;
        h.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) video.dispatchEvent(new Event('hlsfatal')); });
      } else video.src = url;
      return video.play().catch(() => {});
    });
  }
  function detach(video) { if (video._hls) { video._hls.destroy(); video._hls = null; } video.removeAttribute('src'); video.load(); }

  // ---------- analisis satu frame → kotak & ringkasan ----------
  function classify(hist) {
    // hist: array {veh, ppl, cents[]} beberapa frame terakhir
    const n = hist.length; if (!n) return null;
    const veh = hist.reduce((a, h) => a + h.veh, 0) / n, ppl = hist.reduce((a, h) => a + h.ppl, 0) / n;
    // pergerakan: rata-rata jarak pusat kendaraan ke tetangga terdekat di frame sebelumnya
    let movSum = 0, movN = 0;
    for (let i = 1; i < n; i++) for (const c of hist[i].cents) {
      let best = 1; for (const p of hist[i - 1].cents) best = Math.min(best, Math.hypot(c[0] - p[0], c[1] - p[1]));
      if (best < 0.25) { movSum += best; movN++; }
    }
    const moving = movN ? movSum / movN : null;   // satuan: fraksi lebar frame per interval
    let lv = veh <= 3 ? 'lancar' : veh <= 7 ? 'ramai' : veh <= 12 ? 'padat' : 'macet';
    if (moving != null && veh >= 5 && moving < 0.008) lv = veh >= 9 ? 'macet' : 'padat';   // banyak kendaraan tapi hampir diam
    return { lv, veh: Math.round(veh * 10) / 10, ppl: Math.round(ppl * 10) / 10, moving, crowd: ppl >= 8, t: Date.now() };
  }
  async function detectFrame(video) {
    if (!model || video.readyState < 2 || !video.videoWidth) return null;
    const preds = await model.detect(video, 30, 0.4);
    const W = video.videoWidth, H = video.videoHeight;
    const keep = preds.filter(p => LABEL[p.class]);
    return { preds: keep, veh: keep.filter(p => VEH.has(p.class)).length, ppl: keep.filter(p => p.class === 'person').length,
      cents: keep.filter(p => VEH.has(p.class)).map(p => [(p.bbox[0] + p.bbox[2] / 2) / W, (p.bbox[1] + p.bbox[3] / 2) / H]) };
  }
  function drawBoxes(canvas, video, preds, info) {
    const W = video.videoWidth || 352, H = video.videoHeight || 288;
    canvas.width = W; canvas.height = H;
    const g = canvas.getContext('2d'); g.clearRect(0, 0, W, H); g.lineWidth = 2; g.font = 'bold 11px sans-serif';
    for (const p of preds) {
      const [x, y, w, h] = p.bbox, c = BOXC[p.class];
      g.strokeStyle = c; g.strokeRect(x, y, w, h);
      const tx = `${LABEL[p.class]} ${Math.round(p.score * 100)}%`, tw = g.measureText(tx).width + 6;
      g.fillStyle = c; g.fillRect(x, Math.max(0, y - 14), tw, 14); g.fillStyle = '#000'; g.fillText(tx, x + 3, Math.max(10, y - 3));
    }
    if (info) {
      const l = LVC[info.lv];
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, H - 22, W, 22);
      g.fillStyle = l.c; g.fillRect(0, H - 22, 6, 22);
      g.fillStyle = '#fff'; g.fillText(`Trafik: ${l.t} · kendaraan ${info.veh} · orang ${info.ppl}${info.crowd ? ' · ⚠ kerumunan' : ''}`, 12, H - 7);
    }
  }

  // ---------- jendela penampil CCTV ----------
  let viewer = null, viewCam = null, aiOn = false, aiTimer = null, hist = [];
  function ensureViewer() {
    if (viewer) return viewer;
    viewer = document.createElement('div');
    viewer.id = 'cctv-viewer'; viewer.className = 'cctv-viewer hidden';
    viewer.innerHTML = `<div class="cv-head"><b id="cv-title">CCTV</b><span class="cv-live">● LIVE</span><button class="btn sm" id="cv-ai">🧠 Analisis AI</button><button class="btn sm" id="cv-size" title="Perbesar / kecilkan tampilan">⛶</button><button class="btn sm" id="cv-close">✕</button></div>
      <div class="cv-stage"><video id="cv-video" muted playsinline></video><canvas id="cv-canvas"></canvas><div id="cv-msg" class="cv-msg">Memuat stream…</div></div>
      <div class="cv-foot" id="cv-foot"></div>`;
    document.body.appendChild(viewer);
    viewer.querySelector('#cv-close').onclick = closeViewer;
    viewer.querySelector('#cv-ai').onclick = () => setAI(!aiOn);
    viewer.querySelector('#cv-size').onclick = () => { const big = viewer.classList.toggle('big'); viewer.querySelector('#cv-size').textContent = big ? '🗗' : '⛶'; };
    const v = viewer.querySelector('#cv-video');
    v.addEventListener('playing', () => viewer.querySelector('#cv-msg').classList.add('hidden'));
    v.addEventListener('hlsfatal', () => { const m = viewer.querySelector('#cv-msg'); m.textContent = 'Stream kamera sedang tidak tersedia (offline dari server Pemkot).'; m.classList.remove('hidden'); });
    return viewer;
  }
  function openCam(id) {
    const c = CAM[id]; if (!c) return;
    ensureViewer(); stopScan();
    const v = viewer.querySelector('#cv-video');
    if (viewCam) detach(v);
    viewCam = id; hist = [];
    viewer.classList.remove('hidden');
    viewer.querySelector('#cv-title').textContent = '📹 ' + c.n;
    const m = viewer.querySelector('#cv-msg'); m.textContent = 'Memuat stream…'; m.classList.remove('hidden');
    viewer.querySelector('#cv-canvas').getContext('2d').clearRect(0, 0, 9999, 9999);
    footer();
    attach(v, c.u);
    M.flyToPoint(c.x, c.y, 16.6);
  }
  function footer() {
    if (!viewer || !viewCam) return;
    const c = CAM[viewCam], v = live[viewCam];
    viewer.querySelector('#cv-foot').innerHTML = `${esc(c.r.join(' · ') || '')}<br><span class="muted">Sumber: ${esc(c.own)} via <a href="${esc(D.sumber)}" target="_blank" rel="noopener">PantauSemar</a>${v ? ` · analisis ${new Date(v.t).toLocaleTimeString('id-ID')}` : ''}</span>`;
    viewer.querySelector('#cv-ai').classList.toggle('primary', aiOn);
  }
  function closeViewer() {
    setAI(false);
    if (viewer) { detach(viewer.querySelector('#cv-video')); viewer.classList.add('hidden'); }
    viewCam = null;
  }
  async function setAI(on) {
    aiOn = on; clearTimeout(aiTimer); footer();
    const cv = viewer && viewer.querySelector('#cv-canvas');
    if (!on) { if (cv) cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); return; }
    const m = viewer.querySelector('#cv-msg');
    if (!model) { m.textContent = 'Memuat model AI (±5 MB, sekali saja)…'; m.classList.remove('hidden'); }
    try { await loadModel(); } catch (e) { m.textContent = 'Model AI gagal dimuat: ' + e.message; aiOn = false; footer(); return; }
    m.classList.add('hidden');
    const v = viewer.querySelector('#cv-video');
    const step = async () => {
      if (!aiOn || !viewCam) return;
      try {
        const r = await detectFrame(v);
        if (r) {
          hist.push(r); if (hist.length > 8) hist.shift();
          const info = classify(hist);
          drawBoxes(cv, v, r.preds, info);
          if (hist.length >= 3) { live[viewCam] = info; refresh(); footer(); }
        }
      } catch (e) {
        aiOn = false; footer();
        m.textContent = 'Analisis gagal: ' + e.message; m.classList.remove('hidden'); return;
      }
      aiTimer = setTimeout(step, 700);
    };
    step();
  }

  // ---------- pindai semua kamera bergiliran (1 stream sekaligus) ----------
  let scanning = false, scanIdx = 0, scanVideo = null;
  async function startScan() {
    closeViewer();
    scanning = true; renderPane();
    try { await loadModel(); } catch (e) { scanning = false; renderPane(); alert0('Model AI gagal dimuat.'); return; }
    scanVideo = scanVideo || Object.assign(document.createElement('video'), { muted: true });
    while (scanning) {
      const c = D.kamera[scanIdx % D.kamera.length]; scanIdx++;
      renderPane();
      try {
        await attach(scanVideo, c.u);
        await waitPlaying(scanVideo, 8000);
        const h = [];
        for (let i = 0; i < 6 && scanning; i++) { const r = await detectFrame(scanVideo); if (r) h.push(r); await sleep(600); }
        if (h.length >= 3) { live[c.id] = classify(h); refresh(); }
      } catch (e) { /* kamera offline → lewati */ }
      detach(scanVideo);
      await sleep(300);
    }
  }
  function stopScan() { scanning = false; if (scanVideo) detach(scanVideo); renderPane(); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function waitPlaying(v, ms) {
    return new Promise((res, rej) => {
      if (v.readyState >= 2) return res();
      const to = setTimeout(() => { cleanup(); rej(new Error('timeout')); }, ms);
      const ok = () => { cleanup(); res(); }, bad = () => { cleanup(); rej(new Error('offline')); };
      function cleanup() { clearTimeout(to); v.removeEventListener('loadeddata', ok); v.removeEventListener('hlsfatal', bad); }
      v.addEventListener('loadeddata', ok); v.addEventListener('hlsfatal', bad);
    });
  }
  function alert0(t) { const el = document.getElementById('live-msg'); if (el) el.textContent = t; }

  // ---------- panel sidebar ----------
  function renderPane() {
    const box = document.getElementById('live-pane'); if (!box) return;
    const now = Date.now(), act = Object.entries(live).filter(([, v]) => now - v.t < STALE);
    const cnt = Object.fromEntries(LV.map(l => [l.k, 0])); act.forEach(([, v]) => cnt[v.lv]++);
    const crowd = act.filter(([, v]) => v.crowd);
    const s = st();
    box.querySelector('#live-alarm').checked = !!s.alarm;
    box.querySelector('#live-cctv').checked = !!s.cctv;
    box.querySelector('#live-traffic').checked = !!s.traffic;
    box.querySelector('#live-people').checked = !!s.people;
    box.querySelector('#live-scan').textContent = scanning ? `⏹ Hentikan pindai (${(scanIdx - 1) % D.kamera.length + 1}/${D.kamera.length}: ${CAM[D.kamera[(scanIdx - 1 + D.kamera.length) % D.kamera.length].id].n})` : '🔄 Pindai semua kamera bergiliran (AI)';
    box.querySelector('#live-scan').classList.toggle('primary', scanning);
    box.querySelector('#live-stat').innerHTML = `<div class="lv-row">${LV.slice(1).map(l => `<span><i style="background:${l.c}"></i>${l.t}: <b>${cnt[l.k]}</b></span>`).join('')}</div>
      <div class="muted small">${act.length}/${D.kamera.length} kamera dianalisis dalam 15 menit terakhir.</div>
      ${crowd.length ? `<div class="small" style="color:#f59e0b">⚠ Kerumunan terpantau: ${crowd.map(([id]) => `<a data-cam="${id}">${esc(CAM[id].n)}</a>`).join(', ')}</div>` : ''}`;
    const q = (box.querySelector('#live-q').value || '').toLowerCase();
    const list = D.kamera.filter(c => !q || (c.n + ' ' + c.r.join(' ')).toLowerCase().includes(q));
    box.querySelector('#live-list').innerHTML = list.map(c => { const v = live[c.id], k = v && now - v.t < STALE ? v.lv : 'na';
      return `<div class="lv-cam" data-cam="${c.id}"><i style="background:${LVC[k].c}"></i><div><b>${esc(c.n)}</b><small>${esc(c.r.slice(0, 2).join(' · '))}</small></div><em>${LVC[k].t}</em></div>`; }).join('');
  }
  function buildPane() {
    const pane = document.getElementById('pane-aman'); if (!pane || document.getElementById('live-pane')) return;
    const box = document.createElement('div'); box.id = 'live-pane';
    box.innerHTML = `<h3>🚨 Pantau live</h3>
      <label class="switch"><input type="checkbox" id="live-alarm"><span></span>Lampu sinyal merah berkedip di titik rawan</label>
      <label class="switch"><input type="checkbox" id="live-cctv"><span></span>Kamera CCTV publik (${D.kamera.length})</label>
      <label class="switch"><input type="checkbox" id="live-traffic"><span></span>Animasi arus lalu lintas di sekitar CCTV</label>
      <label class="switch"><input type="checkbox" id="live-people"><span></span>Titik orang terdeteksi (perkiraan jumlah)</label>
      <button class="btn block" id="live-scan" style="margin-top:6px"></button>
      <div id="live-msg" class="muted small"></div>
      <div id="live-stat"></div>
      <input type="text" id="live-q" placeholder="Cari kamera / nama jalan…" style="margin-top:6px">
      <div id="live-list" class="lv-list"></div>
      <div class="note-box small">Lampu merah = kejadian kejahatan dari berita media (makin baru makin terang) &amp; laporan Anda; kuning = kerumunan yang terpantau AI di CCTV.
      AI (COCO-SSD, berjalan di browser Anda) hanya mengenali <b>orang &amp; kendaraan</b> untuk menilai kepadatan — ia <b>tidak dapat menilai apakah sesuatu itu kejahatan</b>, jadi kerumunan hanya ditandai "perlu dicek".
      Stream: <a href="${esc(D.sumber)}" target="_blank" rel="noopener">PantauSemar Pemkot Semarang</a>. Pemindaian memakai ±150 kbps per kamera.</div>`;
    pane.insertBefore(box, pane.firstChild.nextSibling);
    box.querySelector('#live-alarm').onchange = e => setVis('alarm', ['alarm-wave1', 'alarm-wave2', 'alarm-glow', 'alarm-core'], e.target.checked);
    box.querySelector('#live-cctv').onchange = e => setVis('cctv', ['cctv-pt', 'cctv-ico', 'cctv-lbl'], e.target.checked);
    box.querySelector('#live-traffic').onchange = e => setVis('traffic', ['traffic-base', 'traffic-flow', 'traffic-slow'], e.target.checked);
    box.querySelector('#live-people').onchange = e => setVis('people', ['people-dot'], e.target.checked);
    box.querySelector('#live-scan').onclick = () => scanning ? stopScan() : startScan();
    box.querySelector('#live-q').oninput = renderPane;
    box.addEventListener('click', e => { const c = e.target.closest('[data-cam]'); if (c) openCam(c.dataset.cam); });
    renderPane();
  }

  // dipanggil dari MapView.onClick — true bila klik ditangani
  function handleClick(e) {
    if (!ready || !st().cctv) return false;
    const f = map.queryRenderedFeatures(e.point, { layers: ['cctv-pt', 'cctv-ico'] })[0];
    if (!f) return false;
    openCam(f.properties.id); return true;
  }
  function hoverable(e) { return ready && st().cctv && map.queryRenderedFeatures(e.point, { layers: ['cctv-pt'] }).length > 0; }

  function init() {
    const s = st();
    if (s.alarm == null) s.alarm = true;
    if (s.cctv == null) s.cctv = true;
    if (s.traffic == null) s.traffic = true;
    if (s.people == null) s.people = true;
    const m = M.map;
    m.on('style.load', addLayers);
    if (m.getSource('kec')) addLayers();
    S.onChange && S.onChange(ev => { if (!ev || ev.type === 'laporan' || ev.type === 'region') { if (ready) map.getSource('alarm').setData(alarmFC()); } });
    buildPane();
    setInterval(() => { if (ready) refresh(); }, 60000);   // data basi (>15 mnt) → abu-abu
    requestAnimationFrame(loop);
  }
  window.Live = { init, handleClick, hoverable, openCam, refresh, live, startScan, stopScan, closeViewer };
})();
