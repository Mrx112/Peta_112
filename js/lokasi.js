/* =========================================================
   LOKASI — "Posisi saya": menampilkan HP pengguna sendiri
   di peta memakai GPS browser (navigator.geolocation).
   100% di perangkat: tidak mengirim lokasi ke mana pun.
   Fitur: titik biru berdenyut, lingkaran akurasi, jejak,
   ikuti posisi, mode arah 3D (kompas / heading GPS).
   ========================================================= */
(function () {
  const S = window.Store, M = window.MapView;
  const st = () => S.state.settings;

  let map, ready = false, watchId = null, active = false;
  let marker = null, lastPos = null, heading = null, orientOn = false, gotFirst = false;
  const trail = [];                 // [{lng,lat,t}] titik jejak
  const TRAIL_MAX = 600, TRAIL_MIN_M = 4;   // simpan ±jejak, jarak min antar titik

  const fc = (features) => ({ type: 'FeatureCollection', features });

  // lingkaran poligon radius meter (untuk akurasi GPS)
  function circle(lng, lat, radiusM, pts = 56) {
    const coords = [], dLat = radiusM / 110540, dLng = radiusM / (111320 * Math.cos(lat * Math.PI / 180));
    for (let i = 0; i <= pts; i++) { const a = (i / pts) * 2 * Math.PI; coords.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]); }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: {} };
  }
  function trailFC() {
    if (trail.length < 2) return fc([]);
    return fc([{ type: 'Feature', geometry: { type: 'LineString', coordinates: trail.map(p => [p.lng, p.lat]) }, properties: {} }]);
  }

  function addLayers() {
    map = M.map; if (map.getSource('me-acc')) { ready = true; return; }
    map.addSource('me-acc', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'me-acc-fill', type: 'fill', source: 'me-acc', paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.12 } });
    map.addLayer({ id: 'me-acc-line', type: 'line', source: 'me-acc', paint: { 'line-color': '#2563eb', 'line-width': 1, 'line-opacity': 0.5 } });
    map.addSource('me-trail', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'me-trail-line', type: 'line', source: 'me-trail',
      layout: { 'line-cap': 'round', 'line-join': 'round', visibility: st().meTrail === false ? 'none' : 'visible' },
      paint: { 'line-color': '#2563eb', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2, 17, 5], 'line-opacity': 0.7, 'line-blur': 0.4 } });
    ready = true;
    if (active && lastPos) draw(lastPos);
  }

  function makeMarker() {
    const el = document.createElement('div');
    el.className = 'me-wrap';
    el.innerHTML = '<div class="me-arrow"></div><div class="me-pulse"></div><div class="me-dot"></div>';
    marker = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' });
    return marker;
  }

  // ---------- GPS ----------
  function start() {
    if (active) return;
    if (!('geolocation' in navigator)) { msg('❌ Browser ini tidak mendukung GPS.', 'err', true); return; }
    if (!window.isSecureContext) {
      // Penyebab tersering: situs dibuka via http:// atau file:// — browser memblokir GPS total.
      msg('⚠️ GPS diblokir karena halaman bukan HTTPS (sekarang: ' + location.protocol + '//' + location.host + '). GPS hanya jalan di https:// atau http://localhost. Buka situs lewat HTTPS agar posisi bisa tampil seperti Google Maps.', 'err', true);
      active = false; setBtn(); return;
    }
    active = true; gotFirst = false; setBtn(); msg('⏳ Meminta izin lokasi… klik "Izinkan" di HP Anda.', '', true);
    watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 1500, timeout: 20000 });
    if (st().meHeading) enableOrient();
  }
  function stop() {
    active = false;
    if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
    disableOrient();
    if (marker) marker.remove();
    if (ready) { map.getSource('me-acc').setData(fc([])); }
    setBtn(); msg('Posisi dimatikan. Jejak tetap tersimpan sampai halaman ditutup.');
  }
  function onPos(p) {
    const c = p.coords;
    lastPos = { lng: c.longitude, lat: c.latitude, acc: c.accuracy || 0, heading: (c.heading != null && !isNaN(c.heading) && c.speed > 0.5) ? c.heading : null, speed: c.speed };
    if (lastPos.heading != null) heading = lastPos.heading;
    // jejak
    const last = trail[trail.length - 1];
    if (!last || distM(last, lastPos) >= TRAIL_MIN_M) { trail.push({ lng: lastPos.lng, lat: lastPos.lat, t: Date.now() }); if (trail.length > TRAIL_MAX) trail.shift(); }
    draw(lastPos);
    const accTxt = lastPos.acc ? `±${Math.round(lastPos.acc)} m` : '';
    msg(`📍 Terkunci. Akurasi ${accTxt}${lastPos.speed > 0.5 ? ` · ${(lastPos.speed * 3.6).toFixed(0)} km/j` : ''}. Lokasi hanya di HP Anda — tidak dikirim ke mana pun.`, 'ok', !gotFirst);
    if (ready && map && !gotFirst) { gotFirst = true; map.flyTo({ center: [lastPos.lng, lastPos.lat], zoom: Math.max(map.getZoom(), 16.5), duration: 1400, essential: true }); }
    const rb = document.getElementById('me-recenter'); if (rb) rb.disabled = false;
  }
  function onErr(e) {
    const t = e.code === 1 ? '❌ Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser HP.'
      : e.code === 2 ? '❌ Lokasi tak tersedia (GPS/sinyal). Coba di luar ruangan.'
      : e.code === 3 ? '⌛ Waktu habis mencari sinyal GPS. Mencoba lagi…' : '❌ Gagal mengambil lokasi.';
    msg(t, 'err', true);
    if (e.code === 1) { active = false; if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } setBtn(); }
  }

  function draw(pos) {
    if (!ready) return;
    if (!marker) makeMarker();
    marker.setLngLat([pos.lng, pos.lat]);
    if (!marker._map) marker.addTo(map);
    applyRotation();
    map.getSource('me-acc').setData(pos.acc > 1 ? fc([circle(pos.lng, pos.lat, pos.acc)]) : fc([]));
    if (st().meTrail !== false) map.getSource('me-trail').setData(trailFC());
    // ikuti posisi
    if (st().meFollow !== false) {
      const useHead = st().meHeading && heading != null;
      map.easeTo({ center: [pos.lng, pos.lat], bearing: useHead ? heading : map.getBearing(),
        pitch: useHead ? Math.max(map.getPitch(), 55) : map.getPitch(),
        zoom: Math.max(map.getZoom(), 16), duration: 900, essential: true });
    }
  }
  function applyRotation() {
    if (!marker) return;
    const wrap = marker.getElement();
    const show = st().meHeading && heading != null;
    wrap.classList.toggle('has-head', show);
    if (show) marker.setRotation(heading);
  }
  function recenter() {
    if (!lastPos) return;
    const useHead = st().meHeading && heading != null;
    map.flyTo({ center: [lastPos.lng, lastPos.lat], zoom: Math.max(map.getZoom(), 16.5),
      bearing: useHead ? heading : map.getBearing(), pitch: useHead ? 58 : map.getPitch(), duration: 1200, essential: true });
  }

  // ---------- kompas (deviceorientation) ----------
  function onOrient(e) {
    let h = null;
    if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;          // iOS
    else if (e.absolute && typeof e.alpha === 'number') h = 360 - e.alpha;               // Android absolute
    if (h == null || isNaN(h)) return;
    // saat diam, pakai kompas; saat bergerak, heading GPS lebih akurat (di-set di onPos)
    if (!lastPos || !(lastPos.speed > 1)) { heading = h; applyRotation(); }
  }
  function enableOrient() {
    if (orientOn) return;
    const add = () => { window.addEventListener('deviceorientationabsolute', onOrient, true); window.addEventListener('deviceorientation', onOrient, true); orientOn = true; };
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') add(); }).catch(() => {});
    } else add();
  }
  function disableOrient() { if (!orientOn) return; window.removeEventListener('deviceorientationabsolute', onOrient, true); window.removeEventListener('deviceorientation', onOrient, true); orientOn = false; }

  // ---------- util ----------
  function distM(a, b) { const dy = (b.lat - a.lat) * 110540, dx = (b.lng - a.lng) * 111320 * Math.cos(a.lat * Math.PI / 180); return Math.hypot(dx, dy); }
  function msg(t, cls, pop) { const el = document.getElementById('me-msg'); if (el) { el.textContent = t; el.className = 'me-msg' + (cls ? ' ' + cls : ''); } if (pop && window.UIToast) window.UIToast(t, 5200); }
  function setBtn() {
    const b = document.getElementById('btn-me');
    if (b) { b.textContent = active ? '■ Posisi' : '📍 Posisi'; b.classList.toggle('on', active); b.title = active ? 'Matikan posisi saya' : 'Tampilkan posisi HP saya (GPS) — perlu HTTPS/localhost'; }
    const s = document.getElementById('set-me-toggle');
    if (s) { s.textContent = active ? '⏹ Matikan posisi saya' : '📍 Aktifkan posisi saya'; s.classList.toggle('primary', !active); }
  }
  function clearTrail() { trail.length = 0; if (ready) map.getSource('me-trail').setData(fc([])); msg('Jejak dibersihkan.'); }

  function buildPane() {
    const pane = document.getElementById('pane-aman'); if (!pane || document.getElementById('me-pane')) return;
    const s = st();
    const box = document.createElement('div'); box.id = 'me-pane';
    box.innerHTML = `<h3>📍 Posisi saya (HP)</h3>
      <div class="hint">Aktifkan lewat tombol <b>📍 Posisi</b> di bar atas (dekat Tur, Grafik 3D). Opsi di bawah berlaku saat posisi aktif.</div>
      <div class="grid2" style="margin-top:6px">
        <label class="switch"><input type="checkbox" id="me-follow" ${s.meFollow !== false ? 'checked' : ''}><span></span>Ikuti posisi</label>
        <label class="switch"><input type="checkbox" id="me-trail" ${s.meTrail !== false ? 'checked' : ''}><span></span>Jejak rute</label>
        <label class="switch"><input type="checkbox" id="me-heading" ${s.meHeading ? 'checked' : ''}><span></span>Mode arah 3D (kompas)</label>
      </div>
      <div class="row gap" style="margin-top:6px">
        <button class="btn sm" id="me-recenter" disabled>🎯 Pusatkan ke saya</button>
        <button class="btn sm" id="me-cleartrail">🧹 Hapus jejak</button>
      </div>
      <div id="me-msg" class="me-msg"></div>
      <div class="note-box small">Memakai GPS browser HP Anda. Lokasi <b>hanya diproses di perangkat Anda</b> dan tidak dikirim ke server mana pun.
      Perlu <b>HTTPS</b> (atau <i>localhost</i>) — di halaman <code>http://</code> biasa, browser memblokir GPS. HP akan meminta izin lokasi; klik "Izinkan".</div>`;
    pane.insertBefore(box, pane.firstChild.nextSibling);
    box.querySelector('#me-follow').onchange = e => { s.meFollow = e.target.checked; S.save({ type: 'settings' }); if (active && lastPos && e.target.checked) recenter(); };
    box.querySelector('#me-trail').onchange = e => { s.meTrail = e.target.checked; S.save({ type: 'settings' }); if (ready) { map.setLayoutProperty('me-trail-line', 'visibility', e.target.checked ? 'visible' : 'none'); if (e.target.checked) map.getSource('me-trail').setData(trailFC()); } };
    box.querySelector('#me-heading').onchange = e => { s.meHeading = e.target.checked; S.save({ type: 'settings' }); if (e.target.checked) { if (active) enableOrient(); } else { disableOrient(); if (marker) { marker.setRotation(0); marker.getElement().classList.remove('has-head'); } } applyRotation(); };
    box.querySelector('#me-recenter').onclick = recenter;
    box.querySelector('#me-cleartrail').onclick = clearTrail;
    setBtn();
  }

  function init() {
    const s = st();
    if (s.meFollow == null) s.meFollow = true;
    if (s.meTrail == null) s.meTrail = true;
    if (s.meHeading == null) s.meHeading = false;
    const m = M.map;
    m.on('style.load', () => { ready = false; addLayers(); });
    if (m.getSource('kec')) addLayers();
    buildPane();
    const toggle = () => active ? stop() : start();
    const pill = document.getElementById('btn-me'); if (pill) pill.onclick = toggle;
    const setBtn2 = document.getElementById('set-me-toggle'); if (setBtn2) setBtn2.onclick = toggle;
    setBtn();
  }

  window.Lokasi = { init, start, stop, recenter, get active() { return active; } };
})();
