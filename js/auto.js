/* =========================================================
   AUTO — Dashboard hasil AI autonomous (Ollama).
   Membaca data/auto/auto_info.json yang DIBUAT worker di server
   (server/ollama_worker.py). Front-end hanya MENAMPILKAN; tidak
   memanggil Ollama langsung (dihindari agar tak kena CORS/mixed-content).
   Item AI ditandai jelas "otomatis — belum diverifikasi".
   ========================================================= */
(function () {
  const S = window.Store, M = window.MapView;
  const st = () => S.state.settings;
  const URL = 'data/auto/auto_info.json';
  const REFRESH = 300000;   // 5 menit

  const KAT = {
    kriminal: { c: '#ef4444', i: '🚨' }, kecelakaan: { c: '#f97316', i: '💥' },
    kebakaran: { c: '#dc2626', i: '🔥' }, banjir: { c: '#3b82f6', i: '🌊' },
    bencana: { c: '#b45309', i: '⚠️' }, lalulintas: { c: '#f59e0b', i: '🚗' },
    acara: { c: '#8b5cf6', i: '🎪' }, pembangunan: { c: '#14b8a6', i: '🏗️' },
    ekonomi: { c: '#10b981', i: '💰' }, wisata: { c: '#ec4899', i: '🏖️' },
    cuaca: { c: '#0ea5e9', i: '⛅' }, lainnya: { c: '#64748b', i: '📰' },
  };
  const kcol = k => (KAT[k] || KAT.lainnya).c;
  const kico = k => (KAT[k] || KAT.lainnya).i;
  const esc = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let map, ready = false, data = null, popup = null, timer = null;
  const fc = f => ({ type: 'FeatureCollection', features: f });

  function featFC() {
    if (!data || !data.kejadian) return fc([]);
    return fc(data.kejadian.filter(k => k.x != null && k.y != null).map((k, i) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [k.x, k.y] },
      properties: { idx: i, kat: k.kat, col: kcol(k.kat), ico: kico(k.kat), judul: k.judul },
    })));
  }

  function addLayers() {
    map = M.map; if (map.getSource('auto')) { ready = true; refreshSource(); return; }
    const vis = st().autoShow === false ? 'none' : 'visible';
    map.addSource('auto', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'auto-halo', type: 'circle', source: 'auto', layout: { visibility: vis },
      paint: { 'circle-color': ['get', 'col'], 'circle-opacity': 0.18, 'circle-radius': 16, 'circle-blur': 0.5 } });
    map.addLayer({ id: 'auto-pt', type: 'circle', source: 'auto', layout: { visibility: vis },
      paint: { 'circle-color': ['get', 'col'], 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 16, 9],
        'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-stroke-opacity': 0.9 } });
    map.addLayer({ id: 'auto-ico', type: 'symbol', source: 'auto', layout: { visibility: vis,
      'text-field': ['get', 'ico'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9, 16, 13], 'text-allow-overlap': true } });
    map.addLayer({ id: 'auto-lbl', type: 'symbol', source: 'auto', minzoom: 13.5, layout: { visibility: vis,
      'text-field': ['concat', '🤖 ', ['get', 'judul']], 'text-font': ['Noto Sans Bold'], 'text-size': 10.5,
      'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-max-width': 12, 'text-optional': true },
      paint: { 'text-color': ['get', 'col'], 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });
    ready = true;
    refreshSource();
  }
  function refreshSource() { if (ready) map.getSource('auto').setData(featFC()); }

  function setShow(on) {
    st().autoShow = on; S.save({ type: 'settings' });
    if (ready) ['auto-halo', 'auto-pt', 'auto-ico', 'auto-lbl'].forEach(l => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'));
  }

  function openPopup(k) {
    if (popup) popup.remove();
    const src = (k.sumber || []).map(s => `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.judul)}</a>`).join('<br>');
    popup = new maplibregl.Popup({ offset: 14, maxWidth: '300px' })
      .setLngLat([k.x, k.y])
      .setHTML(`<div class="auto-pop"><span class="auto-badge" style="background:${kcol(k.kat)}">${kico(k.kat)} ${esc(k.kat)}</span>
        <h4>${esc(k.judul)}</h4>
        ${k.ringkasan ? `<p>${esc(k.ringkasan)}</p>` : ''}
        <small>📍 ${esc(k.lokasi || '-')} · ${esc(k.tanggal || '')}</small>
        <div class="auto-src">${src}</div>
        <div class="auto-warn">🤖 Dikumpulkan otomatis oleh AI — <b>belum diverifikasi</b>. Buka sumber untuk memastikan.</div></div>`)
      .addTo(map);
  }
  function handleClick(e) {
    if (!ready || st().autoShow === false) return false;
    const f = map.queryRenderedFeatures(e.point, { layers: ['auto-pt', 'auto-ico'] })[0];
    if (!f) return false;
    const k = data.kejadian[f.properties.idx]; if (k) { openPopup(k); map.flyTo({ center: [k.x, k.y], zoom: Math.max(map.getZoom(), 15), duration: 900 }); }
    return true;
  }
  function hoverable(e) { return ready && st().autoShow !== false && map.queryRenderedFeatures(e.point, { layers: ['auto-pt', 'auto-ico'] }).length > 0; }

  // ---------- data ----------
  async function load(manual) {
    try {
      const r = await fetch(URL + '?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      data = await r.json();
    } catch (e) {
      data = null;
      if (manual && window.UIToast) window.UIToast('Belum ada data AI otomatis (' + e.message + '). Worker di server belum berjalan?', 4200);
    }
    refreshSource();
    renderPane();
  }

  // ---------- panel ----------
  function renderPane() {
    const box = document.getElementById('auto-pane'); if (!box) return;
    box.querySelector('#auto-show').checked = st().autoShow !== false;
    const stat = box.querySelector('#auto-stat'), list = box.querySelector('#auto-list');
    if (!data || !data.kejadian || !data.kejadian.length) {
      stat.innerHTML = `<div class="muted small">Belum ada data. Worker <code>server/ollama_worker.py</code> harus dijalankan di server dulu (lihat <code>server/README.md</code>).</div>`;
      list.innerHTML = ''; return;
    }
    const cnt = {}; data.kejadian.forEach(k => cnt[k.kat] = (cnt[k.kat] || 0) + 1);
    const chips = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) =>
      `<span class="auto-chip"><i style="background:${kcol(k)}"></i>${kico(k)} ${esc(k)}: <b>${n}</b></span>`).join('');
    stat.innerHTML = `<div class="muted small">Diperbarui AI: <b>${esc(data.diperbarui || '-')}</b> · model <code>${esc(data.model || '?')}</code> · ${data.kejadian.length} item</div>
      <div class="auto-chips">${chips}</div>`;
    const q = (box.querySelector('#auto-q').value || '').toLowerCase();
    const rows = data.kejadian.filter(k => !q || (k.judul + ' ' + (k.lokasi || '') + ' ' + k.kat).toLowerCase().includes(q)).slice(0, 80);
    list.innerHTML = rows.map(k => `<div class="auto-item" data-id="${esc(k.id)}">
      <i style="background:${kcol(k.kat)}">${kico(k.kat)}</i>
      <div><b>${esc(k.judul)}</b><small>${esc(k.lokasi || '-')} · ${esc(k.tanggal || '')} · ${esc(k.kat)}</small></div></div>`).join('');
  }

  function buildPane() {
    const pane = document.getElementById('pane-aman'); if (!pane || document.getElementById('auto-pane')) return;
    const box = document.createElement('div'); box.id = 'auto-pane';
    box.innerHTML = `<h3>🤖 AI autonomous (Ollama)</h3>
      <label class="switch"><input type="checkbox" id="auto-show"><span></span>Tampilkan temuan AI di peta</label>
      <div class="row gap" style="margin-top:6px"><button class="btn sm" id="auto-reload">🔄 Muat ulang</button></div>
      <div id="auto-stat"></div>
      <input type="text" id="auto-q" placeholder="Cari temuan AI…" style="margin-top:6px">
      <div id="auto-list" class="auto-list"></div>
      <div class="note-box small">Diisi otomatis oleh AI (Ollama) dari <b>berita/informasi publik</b> — berita & kejadian, bisnis/ekonomi/wisata, cuaca/peringatan. Setiap item <b>belum diverifikasi manusia</b>; selalu cek sumbernya.
      Worker berjalan di server (<code>server/ollama_worker.py</code>), bukan di browser.</div>`;
    pane.insertBefore(box, pane.firstChild.nextSibling);
    box.querySelector('#auto-show').onchange = e => setShow(e.target.checked);
    box.querySelector('#auto-reload').onclick = () => load(true);
    box.querySelector('#auto-q').oninput = renderPane;
    box.addEventListener('click', e => { const it = e.target.closest('[data-id]'); if (!it) return;
      const k = data && data.kejadian.find(x => x.id === it.dataset.id); if (k && k.x != null) { openPopup(k); map.flyTo({ center: [k.x, k.y], zoom: 15, duration: 1000 }); } });
    renderPane();
  }

  function init() {
    if (st().autoShow == null) st().autoShow = true;
    const m = M.map;
    m.on('style.load', () => { ready = false; addLayers(); });
    if (m.getSource('kec')) addLayers();
    buildPane();
    load(false);
    timer = setInterval(() => load(false), REFRESH);
  }

  window.Auto = { init, handleClick, hoverable, load, get data() { return data; } };
})();
