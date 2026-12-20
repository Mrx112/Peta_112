/* =========================================================
   MAPVIEW — MapLibre 3D: layer wilayah, bangunan, jalan,
   animasi, tur, mode gambar & tambah bangunan
   ========================================================= */
(function () {
  const S = window.Store;
  const FONT = ['Noto Sans Regular'], FONT_B = ['Noto Sans Bold'];
  const Z = { kel: 11.6, rw: 14.0, rt: 15.3 };
  const CENTER = [110.4203, -7.0245];
  const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const STYLES = {
    liberty: { label: 'Liberty 3D (default)', url: 'https://tiles.openfreemap.org/styles/liberty' },
    bright: { label: 'Bright', url: 'https://tiles.openfreemap.org/styles/bright' },
    positron: { label: 'Positron (terang)', url: 'https://tiles.openfreemap.org/styles/positron' },
    dark: { label: 'Dark (malam)', url: 'https://tiles.openfreemap.org/styles/dark' },
    fiord: { label: 'Fiord (biru)', url: 'https://tiles.openfreemap.org/styles/fiord' },
    satelit: { label: 'Satelit (Esri)', url: null },
  };
  function satelliteStyle() {
    return {
      version: 8, glyphs: GLYPHS,
      sources: {
        esri: { type: 'raster', tileSize: 256, maxzoom: 19, attribution: 'Citra © Esri, Maxar, Earthstar Geographics',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] },
        openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#0b1320' } },
        { id: 'esri', type: 'raster', source: 'esri' },
        { id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
          paint: { 'fill-extrusion-color': '#e8e1d5', 'fill-extrusion-height': ['get', 'render_height'], 'fill-extrusion-base': ['get', 'render_min_height'], 'fill-extrusion-opacity': 0.75 } },
        { id: 'highway-name-sat', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 13,
          layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:id'], ['get', 'name']], 'text-font': FONT, 'text-size': 12 },
          paint: { 'text-color': '#fff', 'text-halo-color': '#000', 'text-halo-width': 1.4 } },
      ],
    };
  }

  let map, ready = false, selected = null, hovered = null, mode = 'select';
  let extrudeK = 0, dashStep = 0, pulseT = 0, tourTimer = null, touring = false, rotating = false;
  const cb = {};   // callback ke UI
  const fc = (features) => ({ type: 'FeatureCollection', features });
  const pt = (c, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: props || {} });

  // ---------- inisialisasi ----------
  function init(callbacks) {
    Object.assign(cb, callbacks);
    const st = S.state.settings;
    map = new maplibregl.Map({
      container: 'map', style: styleOf(st.style), center: [110.2, -7.3], zoom: 6.2, pitch: 0, bearing: 0,
      maxPitch: 80, hash: false, attributionControl: { compact: true },
      // Mode ringan: resolusi 1x, tanpa antialias, tanpa animasi fade label
      pixelRatio: st.lite ? 1 : window.devicePixelRatio, fadeDuration: st.lite ? 0 : 300,
      canvasContextAttributes: { antialias: !st.lite, powerPreference: 'high-performance' }, maxTileCacheSize: st.lite ? 60 : null,
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showZoom: true }), 'bottom-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: true }), 'bottom-right');
    map.on('style.load', onStyleLoad);
    let mvEv = null;
    map.on('mousemove', e => { if (!mvEv) requestAnimationFrame(() => { const ev = mvEv; mvEv = null; onMove(ev); }); mvEv = e; });
    map.on('mouseout', () => setHover(null));
    map.on('click', onClick);
    map.on('dblclick', e => { if (mode === 'draw') { e.preventDefault(); finishDraw(); } });
    map.on('zoom', () => cb.onView && cb.onView(viewInfo()));
    map.on('moveend', () => cb.onView && cb.onView(viewInfo()));
    ['mousedown', 'touchstart', 'wheel'].forEach(ev => map.on(ev, () => { if (touring) stopTour(); }));
    map.once('load', intro);
    requestAnimationFrame(animate);
    window.addEventListener('keydown', e => { if (e.key === 'Escape') { if (mode !== 'select') setMode('select'); if (touring) stopTour(); } });
    return map;
  }
  function styleOf(key) { return key === 'satelit' ? satelliteStyle() : (STYLES[key] || STYLES.liberty).url; }
  function setBaseStyle(key) { S.state.settings.style = key; S.save({ type: 'settings' }); map.setStyle(styleOf(key), { diff: false }); }

  function intro() {
    map.flyTo({ center: CENTER, zoom: 11.4, pitch: 52, bearing: -18, duration: 5200, essential: true, curve: 1.6 });
    let t0 = performance.now();
    (function fade() {
      const k = Math.min(1, (performance.now() - t0) / 4500);
      if (ready) map.setPaintProperty('kec-fill', 'fill-opacity', fillOpacity('kec', k));
      if (k < 1) requestAnimationFrame(fade);
    })();
  }

  // ---------- layer ----------
  function firstSymbolId() {
    const l = map.getStyle().layers.find(l => l.type === 'symbol');
    return l ? l.id : undefined;
  }
  function fillOpacity(level, k = 1) {
    const o = S.state.settings.fillOpacity * k;
    const fo = ['*', o, ['coalesce', ['feature-state', 'o'], baseOpacity()]];
    const r = {
      kec: [0, fo, Z.kel - 0.3, fo, Z.kel + 0.4, 0.06 * k],
      kel: [Z.kel - 0.3, 0, Z.kel + 0.4, fo, Z.rw - 0.3, fo, Z.rw + 0.3, 0],
      rw: [Z.rw - 0.3, 0, Z.rw + 0.3, fo, Z.rt - 0.3, fo, Z.rt + 0.3, 0],
      rt: [Z.rt - 0.3, 0, Z.rt + 0.3, fo, 22, fo],
    }[level];
    return ['interpolate', ['linear'], ['zoom'], ...r];
  }

  // warna/opasitas dasar per mode — hanya wilayah yang punya data yang diberi feature-state
  function baseColor() {
    const m = S.state.settings.colorMode;
    return m === 'wilayah' ? ['get', 'color'] : m === 'jelajah' ? '#8b95a5' : m === 'custom' ? '#d1d5db' : '#cbd5e1';
  }
  function baseOpacity() { return S.state.settings.colorMode === 'wilayah' ? 1 : 0.45; }
  function onStyleLoad() {
    ready = false;
    const before = firstSymbolId();
    const st = S.state.settings;
    const srcData = {
      kec: window.DATA_WILAYAH.kecamatan, kel: window.DATA_WILAYAH.kelurahan, rw: window.DATA_RTRW.rw, rt: window.DATA_RTRW.rt,
    };
    // terrain (relief perbukitan Semarang selatan)
    if (!map.getSource('dem')) map.addSource('dem', { type: 'raster-dem', url: 'https://tiles.mapterhorn.com/tilejson.json', encoding: 'terrarium', tileSize: 512 });
    map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem', layout: { visibility: st.terrain ? 'visible' : 'none' },
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#2b3440' } }, before);

    for (const lv of S.LEVELS) {
      map.addSource(lv, { type: 'geojson', data: srcData[lv], promoteId: 'id' });
      map.addLayer({ id: lv + '-fill', type: 'fill', source: lv, paint: {
        'fill-color': ['coalesce', ['feature-state', 'fill'], baseColor()], 'fill-opacity': fillOpacity(lv) } }, before);
      const ext = { kec: [0, Z.kel], kel: [Z.kel, Z.rw], rw: [Z.rw, Z.rt], rt: [Z.rt, 24] }[lv];
      map.addLayer({ id: lv + '-ext', type: 'fill-extrusion', source: lv, minzoom: ext[0], maxzoom: ext[1],
        layout: { visibility: st.extrude ? 'visible' : 'none' },
        paint: { 'fill-extrusion-color': ['coalesce', ['feature-state', 'fill'], baseColor()],
          'fill-extrusion-height': ['*', ['coalesce', ['feature-state', 'h'], 50], extrudeK],
          'fill-extrusion-opacity': 0.82, 'fill-extrusion-vertical-gradient': true } });
    }
    // garis batas
    const lineDef = {
      kec: { min: 0, w: ['interpolate', ['linear'], ['zoom'], 9, 1.6, 13, 3.2, 17, 5], c: '#1b2430', dash: null },
      kel: { min: 10.5, w: ['interpolate', ['linear'], ['zoom'], 11, 0.6, 14, 1.8, 17, 3], c: '#ffffff', dash: null },
      rw: { min: 13.2, w: ['interpolate', ['linear'], ['zoom'], 13.5, 0.5, 17, 2], c: '#ffffff', dash: [3, 2] },
      rt: { min: 14.6, w: ['interpolate', ['linear'], ['zoom'], 15, 0.4, 18, 1.4], c: '#ffffff', dash: [1, 2] },
    };
    for (const lv of S.LEVELS) {
      const d = lineDef[lv];
      if (lv === 'kec') map.addLayer({ id: 'kec-casing', type: 'line', source: 'kec', paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.5, 13, 6, 17, 9], 'line-opacity': 0.55 } });
      const paint = { 'line-color': lv === 'kec' ? ['get', 'color'] : d.c, 'line-width': d.w,
        'line-opacity': lv === 'kec' ? 1 : ['interpolate', ['linear'], ['zoom'], d.min, 0, d.min + 0.6, 0.85] };
      if (d.dash) paint['line-dasharray'] = d.dash;
      map.addLayer({ id: lv + '-line', type: 'line', source: lv, minzoom: d.min, layout: { visibility: st.lines[lv] ? 'visible' : 'none', 'line-join': 'round' }, paint });
      map.addLayer({ id: lv + '-hover', type: 'line', source: lv, paint: { 'line-color': '#ffffff',
        'line-width': lv === 'kec' ? 5 : 3.5, 'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.95, 0] } });
    }
    // area gambar bebas
    map.addSource('drawings', { type: 'geojson', data: drawingsFC() });
    map.addLayer({ id: 'drawings-fill', type: 'fill', source: 'drawings', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.42 } });
    map.addLayer({ id: 'drawings-line', type: 'line', source: 'drawings', paint: { 'line-color': ['get', 'color'], 'line-width': 2.5 } });
    // seleksi
    map.addSource('sel', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'sel-fill', type: 'fill', source: 'sel', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.14 } });
    map.addLayer({ id: 'sel-glow', type: 'line', source: 'sel', paint: { 'line-color': '#ffe066', 'line-width': 12, 'line-blur': 8, 'line-opacity': 0.75 } });
    map.addLayer({ id: 'sel-line', type: 'line', source: 'sel', paint: { 'line-color': '#ffe066', 'line-width': 3.5, 'line-dasharray': [0, 4, 3] } });

    // bangunan OSM 3D (dari peta dasar) — warnai berdasarkan tinggi
    if (map.getLayer('building-3d')) {
      map.setLayerZoomRange('building-3d', st.lite ? 15 : 13.5, 24);
      map.setPaintProperty('building-3d', 'fill-extrusion-color', ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 0],
        0, '#e4ddd1', 12, '#d6cdbf', 30, '#bcc8d8', 80, '#90a9cc', 160, '#5e7fb0']);
      map.setPaintProperty('building-3d', 'fill-extrusion-opacity', 0.88);
      map.setLayoutProperty('building-3d', 'visibility', st.buildings3d ? 'visible' : 'none');
    }
    // bangunan terpilih + bangunan buatan pengguna
    map.addSource('bsel', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'bsel', type: 'fill-extrusion', source: 'bsel', paint: { 'fill-extrusion-color': '#ff006e',
      'fill-extrusion-height': ['+', ['get', 'h'], 1.5], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-opacity': 0.92 } });
    map.addSource('custom-b', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'custom-b', type: 'fill-extrusion', source: 'custom-b', paint: { 'fill-extrusion-color': ['get', 'color'],
      'fill-extrusion-height': ['*', ['get', 'h'], ['coalesce', ['feature-state', 'grow'], 1]], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.95 } });

    // tempat / POI
    map.addSource('tempat', { type: 'geojson', data: tempatFC() });
    const catColor = ['match', ['get', 'c'], ...Object.entries(S.KATEGORI).flatMap(([k, v]) => [k, v.color]), '#6b7280'];
    const majors = Object.entries(S.KATEGORI).filter(([, v]) => v.major).map(([k]) => k);
    map.addLayer({ id: 'tempat-major', type: 'circle', source: 'tempat', minzoom: 11, filter: ['in', ['get', 'c'], ['literal', majors]],
      paint: { 'circle-color': catColor, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 3.5, 16, 7], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
    map.addLayer({ id: 'tempat-minor', type: 'circle', source: 'tempat', minzoom: 14, filter: ['!', ['in', ['get', 'c'], ['literal', majors]]],
      paint: { 'circle-color': catColor, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 17, 6], 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 } });
    map.addLayer({ id: 'tempat-label', type: 'symbol', source: 'tempat', minzoom: 15,
      layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-max-width': 9, 'text-optional': true,
        'symbol-sort-key': ['case', ['in', ['get', 'c'], ['literal', majors]], 0, 1], visibility: st.labels.tempat ? 'visible' : 'none' },
      paint: { 'text-color': catColor, 'text-halo-color': '#fff', 'text-halo-width': 1.6 } });
    map.addLayer({ id: 'tempat-major-label', type: 'symbol', source: 'tempat', minzoom: 12.5, maxzoom: 15, filter: ['in', ['get', 'c'], ['literal', majors]],
      layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 10.5, 'text-offset': [0, 1], 'text-anchor': 'top', 'text-max-width': 8, 'text-optional': true, visibility: st.labels.tempat ? 'visible' : 'none' },
      paint: { 'text-color': '#1f2937', 'text-halo-color': '#fff', 'text-halo-width': 1.5 } });

    // label wilayah
    const lblDef = {
      kec: { min: 9, max: 13.2, size: ['interpolate', ['linear'], ['zoom'], 9, 12, 12, 18], font: FONT_B, tf: ['upcase', ['get', 'name']], halo: 2.2 },
      kel: { min: 11.8, max: 15.5, size: ['interpolate', ['linear'], ['zoom'], 12, 10.5, 15, 14], font: FONT_B, tf: ['get', 'name'], halo: 1.8 },
      rw: { min: 14.2, max: 16.5, size: 11.5, font: FONT_B, tf: ['get', 'name'], halo: 1.6 },
      rt: { min: 15.6, max: 24, size: 10.5, font: FONT, tf: ['get', 'name'], halo: 1.5 },
    };
    for (const lv of S.LEVELS) {
      const d = lblDef[lv];
      map.addSource('lbl-' + lv, { type: 'geojson', data: fc(S.list[lv].map(n => pt(n.label, { id: n.id, name: n.name, color: n.props.color }))) });
      map.addLayer({ id: 'lbl-' + lv, type: 'symbol', source: 'lbl-' + lv, minzoom: d.min, maxzoom: d.max,
        layout: { 'text-field': d.tf, 'text-font': d.font, 'text-size': d.size, 'text-letter-spacing': lv === 'kec' ? 0.08 : 0.02,
          'text-max-width': 8, 'text-allow-overlap': lv === 'kec', 'text-padding': 2, visibility: st.labels[lv] ? 'visible' : 'none',
          'text-pitch-alignment': 'viewport' },
        paint: { 'text-color': lv === 'kec' ? ['get', 'color'] : lv === 'kel' ? '#111827' : '#334155',
          'text-halo-color': lv === 'kec' ? '#ffffff' : 'rgba(255,255,255,.92)', 'text-halo-width': d.halo } });
    }
    map.addSource('custom-b-lbl', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'custom-b-lbl', type: 'symbol', source: 'custom-b-lbl', minzoom: 13,
      layout: { 'text-field': ['concat', '★ ', ['get', 'name']], 'text-font': FONT_B, 'text-size': 12, 'text-offset': [0, -1.2], 'text-allow-overlap': true },
      paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addSource('drawings-lbl', { type: 'geojson', data: drawingsLabelFC() });
    map.addLayer({ id: 'drawings-lbl', type: 'symbol', source: 'drawings-lbl', layout: { 'text-field': ['get', 'name'], 'text-font': FONT_B, 'text-size': 13 },
      paint: { 'text-color': ['get', 'color'], 'text-halo-color': '#fff', 'text-halo-width': 2 } });

    // ---- lapisan keamanan (penanda pengguna + pos polisi OSM) ----
    const lapColor = ['match', ['get', 'kat'], ...Object.entries(S.LAPORAN).flatMap(([k, v]) => [k, v.color]), '#6b7280'];
    const sv = st.safety ? 'visible' : 'none';
    map.addSource('laporan', { type: 'geojson', data: laporanFC() });
    map.addLayer({ id: 'laporan-heat', type: 'heatmap', source: 'laporan', maxzoom: 16, filter: ['!=', ['get', 'kat'], 'aman'],
      layout: { visibility: st.safety && st.safetyHeat ? 'visible' : 'none' },
      paint: { 'heatmap-weight': ['/', ['get', 'tingkat'], 3], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 15, 2],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 13, 40, 16, 70],
        'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, 'rgba(250,204,21,.45)', 0.5, 'rgba(249,115,22,.6)', 0.8, 'rgba(220,38,38,.72)', 1, 'rgba(127,29,29,.85)'],
        'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.85, 16, 0.25] } });
    map.addLayer({ id: 'laporan-zone', type: 'circle', source: 'laporan', minzoom: 13, layout: { visibility: sv },
      paint: { 'circle-color': lapColor, 'circle-opacity': 0.13, 'circle-stroke-color': lapColor, 'circle-stroke-width': 1, 'circle-stroke-opacity': 0.5, 'circle-pitch-alignment': 'map',
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 13, ['*', ['get', 'r'], 0.0527], 20, ['*', ['get', 'r'], 6.75]] } });
    map.addLayer({ id: 'laporan-pt', type: 'circle', source: 'laporan', layout: { visibility: sv },
      paint: { 'circle-color': lapColor, 'circle-radius': ['+', 5, ['*', ['get', 'tingkat'], 2]], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
    map.addLayer({ id: 'laporan-lbl', type: 'symbol', source: 'laporan', minzoom: 13, layout: { visibility: sv, 'text-field': ['concat', ['get', 'icon'], ' ', ['get', 'judul']],
      'text-font': FONT_B, 'text-size': 11.5, 'text-offset': [0, 1.3], 'text-anchor': 'top', 'text-max-width': 10 },
      paint: { 'text-color': lapColor, 'text-halo-color': '#fff', 'text-halo-width': 2 } });
    map.addSource('police', { type: 'geojson', data: fc(S.TEMPAT.filter(p => p.s === 'police').map(p => pt([p.x, p.y], { i: p.i, n: p.n }))) });
    map.addLayer({ id: 'police', type: 'circle', source: 'police', layout: { visibility: st.safety && st.safetyPolice ? 'visible' : 'none' },
      paint: { 'circle-color': '#1e40af', 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 9], 'circle-stroke-color': '#93c5fd', 'circle-stroke-width': 2.5 } });
    map.addLayer({ id: 'police-lbl', type: 'symbol', source: 'police', minzoom: 12.5, layout: { visibility: st.safety && st.safetyPolice ? 'visible' : 'none',
      'text-field': ['concat', '👮 ', ['get', 'n']], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.2], 'text-anchor': 'top', 'text-max-width': 9 },
      paint: { 'text-color': '#1e3a8a', 'text-halo-color': '#fff', 'text-halo-width': 1.8 } });

    // ---- bubble berita media ----
    const bc = ['match', ['get', 'kat'], ...Object.entries(S.BERITA_KAT).flatMap(([k, v]) => [k, v.color]), '#64748b'];
    const bv = st.berita ? 'visible' : 'none';
    map.addSource('berita', { type: 'geojson', data: beritaFC() });
    map.addLayer({ id: 'berita-halo', type: 'circle', source: 'berita', layout: { visibility: bv },
      paint: { 'circle-color': bc, 'circle-opacity': 0.22, 'circle-radius': ['+', 14, ['*', 5, ['sqrt', ['get', 'n']]]], 'circle-blur': 0.4 } });
    map.addLayer({ id: 'berita-bubble', type: 'circle', source: 'berita', layout: { visibility: bv },
      paint: { 'circle-color': bc, 'circle-radius': ['+', 8, ['*', 3.2, ['sqrt', ['get', 'n']]]], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
    map.addLayer({ id: 'berita-count', type: 'symbol', source: 'berita', layout: { visibility: bv, 'text-field': ['concat', ['get', 'icon'], ['to-string', ['get', 'n']]],
      'text-font': FONT_B, 'text-size': 11, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
    map.addLayer({ id: 'berita-title', type: 'symbol', source: 'berita', minzoom: 13.5, layout: { visibility: bv, 'text-field': ['get', 'judul'],
      'text-font': FONT_B, 'text-size': 11.5, 'text-offset': [0, 1.9], 'text-anchor': 'top', 'text-max-width': 12, 'text-optional': true },
      paint: { 'text-color': bc, 'text-halo-color': '#fff', 'text-halo-width': 2 } });

    // titik jalan/tempat terpilih (berdenyut)
    map.addSource('pulse', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'pulse-ring', type: 'circle', source: 'pulse', paint: { 'circle-color': '#ff006e', 'circle-opacity': 0.25, 'circle-radius': 10, 'circle-stroke-color': '#ff006e', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'map' } });
    map.addLayer({ id: 'pulse-dot', type: 'circle', source: 'pulse', paint: { 'circle-color': '#ff006e', 'circle-radius': 6, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
    map.addLayer({ id: 'pulse-label', type: 'symbol', source: 'pulse', layout: { 'text-field': ['get', 'name'], 'text-font': FONT_B, 'text-size': 13, 'text-offset': [0, -1.6], 'text-anchor': 'bottom', 'text-allow-overlap': true },
      paint: { 'text-color': '#ff006e', 'text-halo-color': '#fff', 'text-halo-width': 2.2 } });

    // gambar sementara
    map.addSource('draw-temp', { type: 'geojson', data: fc([]) });
    map.addLayer({ id: 'draw-temp-fill', type: 'fill', source: 'draw-temp', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#ff006e', 'fill-opacity': 0.2 } });
    map.addLayer({ id: 'draw-temp-line', type: 'line', source: 'draw-temp', paint: { 'line-color': '#ff006e', 'line-width': 2.5, 'line-dasharray': [2, 1] } });
    map.addLayer({ id: 'draw-temp-pt', type: 'circle', source: 'draw-temp', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': '#fff', 'circle-radius': 5, 'circle-stroke-color': '#ff006e', 'circle-stroke-width': 2.5 } });

    // label jalan & poi bawaan peta dasar
    applyBaseLabelVisibility();
    ready = true;
    setTerrain(st.terrain, true);
    refreshColors();
    refreshCustom();
    if (selected) highlight(selected);
    cb.onReady && cb.onReady();
  }

  function applyBaseLabelVisibility() {
    const st = S.state.settings;
    for (const l of map.getStyle().layers) {
      if (l.source !== 'openmaptiles') continue;
      if (l['source-layer'] === 'transportation_name') map.setLayoutProperty(l.id, 'visibility', st.labels.jalan ? 'visible' : 'none');
      if (l['source-layer'] === 'poi') map.setLayoutProperty(l.id, 'visibility', st.labels.tempat ? 'none' : 'visible');
    }
  }

  function tempatFC() {
    const off = S.state.settings.kategori || {};
    return fc(S.TEMPAT.filter(p => off[p.c] !== false).map(p => pt([p.x, p.y], { i: p.i, n: p.n, c: p.c })));
  }
  function laporanFC() {
    const off = S.state.settings.laporanOff || {};
    return fc((S.state.laporan || []).filter(l => off[l.kat] !== true && l.aktif !== false).map(l => {
      const k = S.LAPORAN[l.kat] || S.LAPORAN.lainnya;
      return pt([l.lng, l.lat], { id: l.id, kat: l.kat, tingkat: l.tingkat || 2, judul: l.judul || k.label, icon: k.icon, r: l.radius || 150 });
    }));
  }
  function beritaFC() {
    const st = S.state.settings, off = st.beritaOff || {};
    return fc(S.BERITA.filter(b => !off[b.kat] && (!st.beritaTahun || b.tanggal.startsWith(st.beritaTahun))).map(b => {
      const k = S.BERITA_KAT[b.kat] || {};
      return pt([b.x, b.y], { i: b.i, kat: b.kat, n: b.sumber.length, judul: b.judul, icon: k.icon || '' });
    }));
  }
  function refreshBerita() { if (ready) map.getSource('berita').setData(beritaFC()); }
  function setBerita(on) {
    S.state.settings.berita = on; S.save({ type: 'settings' });
    if (ready) ['berita-halo', 'berita-bubble', 'berita-count', 'berita-title'].forEach(l => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none'));
  }
  function refreshLaporan() { if (ready) map.getSource('laporan').setData(laporanFC()); }
  function setSafety(on, opts = {}) {
    const st = S.state.settings;
    st.safety = on; Object.assign(st, opts); S.save({ type: 'settings' });
    if (!ready) return;
    const v = b => (b ? 'visible' : 'none');
    ['laporan-zone', 'laporan-pt', 'laporan-lbl'].forEach(l => map.setLayoutProperty(l, 'visibility', v(on)));
    map.setLayoutProperty('laporan-heat', 'visibility', v(on && st.safetyHeat));
    ['police', 'police-lbl'].forEach(l => map.setLayoutProperty(l, 'visibility', v(on && st.safetyPolice)));
  }
  function drawingsFC() {
    return fc(S.state.drawings.map(d => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...d.coords, d.coords[0]]] }, properties: { id: d.id, name: d.name, color: d.color } })));
  }
  function drawingsLabelFC() {
    return fc(S.state.drawings.map(d => pt(S.centroid({ type: 'Polygon', coordinates: [[...d.coords, d.coords[0]]] }), { name: d.name, color: d.color })));
  }

  // ---------- warna & tinggi wilayah ----------
  function colorFor(node, modeKey) {
    if (modeKey === 'jelajah') { const e = S.effective(node, 'status'); return e ? S.STATUS[+e.v].color : '#8b95a5'; }
    if (modeKey === 'akrab') { const e = S.effective(node, 'akrab'); return e ? S.AKRAB[+e.v].color : '#cbd5e1'; }
    if (modeKey === 'berita') return S.beritaLevel(S.beritaScore(node)).color;
    if (modeKey === 'bisnis') return window.Bisnis.colorFor(node, S.state.settings.bisnisType || 'warung');
    const SC = { keamanan: S.KEAMANAN, ekonomi: S.EKONOMI, sosial: S.SOSIAL }[modeKey];
    if (SC) { const e = S.effective(node, modeKey); return e ? SC[+e.v - 1].color : '#cbd5e1'; }
    const c = S.effective(node, 'color');
    if (c) return c.v;
    return modeKey === 'custom' ? '#d1d5db' : node.props.color;
  }
  function heightFor(node) {
    const scale = { kec: 1, kel: 0.55, rw: 0.28, rt: 0.14 }[node.level];
    const by = S.state.settings.extrudeBy;
    let v;
    if (by === 'jelajah') { const e = S.effective(node, 'status'); v = 40 + (e ? +e.v : 0) * 260; }
    else if (by === 'akrab') { const e = S.effective(node, 'akrab'); v = 40 + (e ? +e.v : 0) * 260; }
    else if (by === 'luas') v = 60 + Math.sqrt(node.props.area || 0.2) * 200 * (node.level === 'kec' ? 0.5 : 1);
    else if (by === 'tempat') v = 40 + Math.min(1000, S.tempatIn(node).length * (node.level === 'kec' ? 2 : node.level === 'kel' ? 8 : 30));
    else v = 400;
    return v * scale;
  }
  let colorTimer = null;
  function refreshColors() {
    if (!ready) return;
    clearTimeout(colorTimer);
    colorTimer = setTimeout(() => {
      const m = S.state.settings.colorMode, ext = S.state.settings.extrude;
      const field = m === 'jelajah' ? 'status' : m === 'custom' || m === 'wilayah' ? 'color' : m;
      for (const lv of S.LEVELS) {
        map.removeFeatureState({ source: lv });
        map.setPaintProperty(lv + '-fill', 'fill-color', ['coalesce', ['feature-state', 'fill'], baseColor()]);
        map.setPaintProperty(lv + '-fill', 'fill-opacity', fillOpacity(lv));
        map.setPaintProperty(lv + '-ext', 'fill-extrusion-color', ['coalesce', ['feature-state', 'fill'], baseColor()]);
      }
      // hanya wilayah yg (mewarisi) data diberi state; sisanya pakai warna dasar
      const touched = new Set();
      if (m === 'berita') for (const lv of S.LEVELS) for (const n of S.list[lv]) if (S.beritaScore(n) > 0) touched.add(n);
      if (m === 'bisnis') for (const lv of S.LEVELS) for (const n of S.list[lv]) touched.add(n);
      if (m !== 'berita' && m !== 'bisnis') for (const id in S.state.regions) {
        const n = S.byId[id], r = S.state.regions[id];
        if (!n || r[field] == null || r[field] === '') continue;
        touched.add(n); S.descendants(n).forEach(d => touched.add(d));
      }
      for (const n of touched) map.setFeatureState({ source: n.level, id: n.id }, { fill: colorFor(n, m), o: m === 'wilayah' ? 1.3 : 1.25 });
      if (ext) for (const lv of S.LEVELS) for (const n of S.list[lv]) map.setFeatureState({ source: lv, id: n.id }, { h: heightFor(n) });
      hovered = null;
    }, 60);
  }

  function refreshCustom() {
    if (!ready) return;
    const feats = [], lbls = [];
    for (const b of S.state.buildings) {
      let ring = b.footprint;
      if (!ring) {
        const s = (b.size || 14) / 2, dx = s / (111320 * Math.cos(b.lat * Math.PI / 180)), dy = s / 110540;
        ring = [[b.lng - dx, b.lat - dy], [b.lng + dx, b.lat - dy], [b.lng + dx, b.lat + dy], [b.lng - dx, b.lat + dy], [b.lng - dx, b.lat - dy]];
      }
      feats.push({ type: 'Feature', id: feats.length, geometry: { type: 'Polygon', coordinates: [ring] }, properties: { id: b.id, name: b.name, color: b.color || '#ff006e', h: (b.height || 12) + (b.footprint ? 0.6 : 0) } });
      lbls.push(pt([b.lng, b.lat], { id: b.id, name: b.name, color: b.color || '#ff006e' }));
    }
    map.getSource('custom-b').setData(fc(feats));
    map.getSource('custom-b-lbl').setData(fc(lbls));
    map.getSource('drawings').setData(drawingsFC());
    map.getSource('drawings-lbl').setData(drawingsLabelFC());
  }
  function refreshTempat() { if (ready) map.getSource('tempat').setData(tempatFC()); }

  // ---------- 3D & terrain ----------
  function setExtrude(on) {
    S.state.settings.extrude = on; S.save({ type: 'settings' });
    S.LEVELS.forEach(lv => map.setLayoutProperty(lv + '-ext', 'visibility', on ? 'visible' : 'none'));
    if (on) refreshColors();
    if (on && map.getPitch() < 40) map.easeTo({ pitch: 58, duration: 1200 });
    const from = extrudeK, to = on ? 1 : 0, t0 = performance.now();
    (function step() {
      const k = Math.min(1, (performance.now() - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
      extrudeK = from + (to - from) * e;
      S.LEVELS.forEach(lv => map.setPaintProperty(lv + '-ext', 'fill-extrusion-height', ['*', ['coalesce', ['feature-state', 'h'], 50], extrudeK]));
      if (k < 1) requestAnimationFrame(step);
      else if (!on) S.LEVELS.forEach(lv => map.setLayoutProperty(lv + '-ext', 'visibility', 'none'));
    })();
  }
  function setTerrain(on, silent) {
    S.state.settings.terrain = on; if (!silent) S.save({ type: 'settings' });
    try {
      map.setTerrain(on ? { source: 'dem', exaggeration: 1.8 } : null);
      map.setLayoutProperty('hillshade', 'visibility', on ? 'visible' : 'none');
      if (on && !silent && map.getPitch() < 45) map.easeTo({ pitch: 62, zoom: Math.max(map.getZoom(), 11.5), duration: 1500 });
    } catch (e) { console.warn(e); }
  }
  function setBuildings(on) { S.state.settings.buildings3d = on; S.save({ type: 'settings' }); if (map.getLayer('building-3d')) map.setLayoutProperty('building-3d', 'visibility', on ? 'visible' : 'none'); }
  function setLabel(key, on) {
    S.state.settings.labels[key] = on; S.save({ type: 'settings' });
    if (key === 'jalan' || key === 'tempat') { applyBaseLabelVisibility(); if (key === 'tempat') ['tempat-label', 'tempat-major-label'].forEach(l => map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none')); }
    else map.setLayoutProperty('lbl-' + key, 'visibility', on ? 'visible' : 'none');
  }
  function setLine(lv, on) { S.state.settings.lines[lv] = on; S.save({ type: 'settings' }); map.setLayoutProperty(lv + '-line', 'visibility', on ? 'visible' : 'none'); }
  function setFillOpacity(v) { S.state.settings.fillOpacity = v; S.save({ type: 'settings' }); S.LEVELS.forEach(lv => map.setPaintProperty(lv + '-fill', 'fill-opacity', fillOpacity(lv))); }

  // ---------- interaksi ----------
  function activeLevel() {
    const z = map.getZoom();
    return z < Z.kel ? 'kec' : z < Z.rw ? 'kel' : z < Z.rt ? 'rw' : 'rt';
  }
  function regionAt(point) {
    const lv = activeLevel();
    const f = map.queryRenderedFeatures(point, { layers: [lv + '-fill', lv + '-ext'].filter(l => map.getLayer(l)) })[0];
    if (f) return S.byId[f.properties.id];
    const ll = map.unproject(point); const loc = S.locate(ll.lng, ll.lat);
    return loc[lv] || loc.rt || loc.rw || loc.kel || loc.kec || null;
  }
  function setHover(node) {
    if (hovered && (!node || hovered.id !== node.id)) map.setFeatureState({ source: hovered.level, id: hovered.id }, { hover: false });
    hovered = node;
    if (node) map.setFeatureState({ source: node.level, id: node.id }, { hover: true });
  }
  function onMove(e) {
    if (!ready) return;
    cb.onCursor && cb.onCursor(e.lngLat);
    if (mode === 'draw') { updateDrawTemp(e.lngLat); return; }
    if (mode !== 'select') return;
    if (window.Live && Live.hoverable(e)) { map.getCanvas().style.cursor = 'pointer'; setHover(null); cb.onHover && cb.onHover(null, e.point); return; }
    if (window.Auto && Auto.hoverable(e)) { map.getCanvas().style.cursor = 'pointer'; setHover(null); cb.onHover && cb.onHover(null, e.point); return; }
    const bh = map.queryRenderedFeatures(e.point, { layers: ['berita-bubble'] })[0];
    if (bh) { map.getCanvas().style.cursor = 'pointer'; setHover(null); cb.onHover && cb.onHover({ kind: 'berita', b: S.BERITA[bh.properties.i] }, e.point); return; }
    const lap = map.queryRenderedFeatures(e.point, { layers: ['laporan-pt'] })[0];
    if (lap) { map.getCanvas().style.cursor = 'pointer'; setHover(null); cb.onHover && cb.onHover({ kind: 'laporan', name: lap.properties.judul, kat: lap.properties.kat, tingkat: lap.properties.tingkat }, e.point); return; }
    const poi = map.queryRenderedFeatures(e.point, { layers: ['tempat-major', 'tempat-minor', 'custom-b', 'police'] })[0];
    if (poi) { map.getCanvas().style.cursor = 'pointer'; setHover(null); cb.onHover && cb.onHover({ kind: 'tempat', name: poi.properties.n || poi.properties.name, cat: poi.properties.c }, e.point); return; }
    const node = regionAt(e.point);
    setHover(node);
    map.getCanvas().style.cursor = node ? 'pointer' : '';
    cb.onHover && cb.onHover(node ? { kind: 'region', node } : null, e.point);
  }
  function onClick(e) {
    if (!ready) return;
    if (mode === 'draw') { addDrawPoint(e.lngLat); return; }
    if (mode === 'addBuilding') { const ll = e.lngLat; setMode('select'); cb.onAddBuildingAt && cb.onAddBuildingAt(ll); return; }
    if (mode === 'addReport') { const ll = e.lngLat; setMode('select'); cb.onAddReportAt && cb.onAddReportAt(ll); return; }
    if (window.Live && Live.handleClick(e)) return;
    if (window.Auto && Auto.handleClick(e)) return;
    const bb = map.getLayer('berita-bubble') && map.queryRenderedFeatures(e.point, { layers: ['berita-bubble', 'berita-count'] })[0];
    if (bb) { cb.onSelectBerita && cb.onSelectBerita(S.BERITA[bb.properties.i]); return; }
    const lap = map.getLayer('laporan-pt') && map.queryRenderedFeatures(e.point, { layers: ['laporan-pt'] })[0];
    if (lap) { const l = S.state.laporan.find(x => x.id === lap.properties.id); if (l) { cb.onSelectLaporan && cb.onSelectLaporan(l); return; } }
    const pol = map.getLayer('police') && map.queryRenderedFeatures(e.point, { layers: ['police'] })[0];
    if (pol) { const p = S.TEMPAT[pol.properties.i]; showPlace(p); cb.onSelectPlace && cb.onSelectPlace(p); return; }
    const poi = map.queryRenderedFeatures(e.point, { layers: ['tempat-major', 'tempat-minor'] })[0];
    if (poi) { const p = S.TEMPAT[poi.properties.i]; showPlace(p); cb.onSelectPlace && cb.onSelectPlace(p); return; }
    const cust = map.queryRenderedFeatures(e.point, { layers: ['custom-b'] })[0];
    if (cust) { const b = S.state.buildings.find(x => x.id === cust.properties.id); if (b) { cb.onSelectBuilding && cb.onSelectBuilding({ custom: b, lngLat: e.lngLat }); return; } }
    const dr = map.queryRenderedFeatures(e.point, { layers: ['drawings-fill'] })[0];
    if (dr && !e.originalEvent.shiftKey) { cb.onSelectDrawing && cb.onSelectDrawing(S.state.drawings.find(d => d.id === dr.properties.id)); return; }
    if (map.getZoom() >= 14.5 && map.getLayer('building-3d') && map.getLayoutProperty('building-3d', 'visibility') !== 'none') {
      const b = map.queryRenderedFeatures(e.point, { layers: ['building-3d'] })[0];
      if (b) { selectBuildingFeature(b, e.lngLat); return; }
    }
    const node = regionAt(e.point);
    if (node) { select(node, false); }
  }

  function selectBuildingFeature(f, lngLat) {
    const geom = f.geometry, h = f.properties.render_height || 6, base = f.properties.render_min_height || 0;
    map.getSource('bsel').setData(fc([{ type: 'Feature', geometry: geom, properties: { h, b: base } }]));
    const ring = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0][0];
    const center = S.centroid(geom.type === 'Polygon' ? geom : { type: 'Polygon', coordinates: geom.coordinates[0] });
    // nama: dari POI peta dasar di dekatnya atau data tempat OSM
    const px = map.project(lngLat);
    const poiLayers = map.getStyle().layers.filter(l => l['source-layer'] === 'poi').map(l => l.id);
    const near = map.queryRenderedFeatures([[px.x - 25, px.y - 25], [px.x + 25, px.y + 25]], { layers: [...poiLayers, 'tempat-major', 'tempat-minor'].filter(l => map.getLayer(l)) });
    const names = [...new Set(near.map(n => n.properties.n || n.properties['name:id'] || n.properties.name).filter(Boolean))];
    let nearest = null, best = 1e9;
    for (const p of S.TEMPAT) {
      const d = (p.x - center[0]) ** 2 + (p.y - center[1]) ** 2;
      if (d < best) { best = d; nearest = p; }
    }
    const distM = Math.sqrt(best) * 111000;
    const insideTempat = nearest && distM < 35 ? nearest : null;
    // perkiraan jalan terdekat
    const loc = S.locate(center[0], center[1]);
    let road = null, rb = 1e9;
    for (const r of (loc.kel ? S.jalanByKel[loc.kel.id] || [] : S.JALAN)) { const d = (r.x - center[0]) ** 2 + (r.y - center[1]) ** 2; if (d < rb) { rb = d; road = r; } }
    const saved = S.state.buildings.find(b => b.fid != null && f.id != null && b.fid === f.id);
    cb.onSelectBuilding && cb.onSelectBuilding({
      osm: { id: f.id, height: h, base, levels: f.properties.levels || Math.max(1, Math.round(h / 3.2)), footprint: ring, center, colour: f.properties.colour },
      names, tempat: insideTempat, road, loc, saved, lngLat,
    });
  }
  function clearBuildingSel() { if (ready) map.getSource('bsel').setData(fc([])); }

  // ---------- seleksi wilayah ----------
  function select(node, fly = true) {
    selected = node;
    highlight(node);
    if (fly && node) flyToNode(node);
    cb.onSelectRegion && cb.onSelectRegion(node);
  }
  function highlight(node) {
    if (!ready) return;
    map.getSource('sel').setData(node ? fc([node.feature]) : fc([]));
  }
  function flyToNode(node, opts = {}) {
    const pad = { top: 90, bottom: 60, left: window.innerWidth > 900 ? 420 : 30, right: window.innerWidth > 900 ? 430 : 30 };
    const cam = map.cameraForBounds([[node.bbox[0], node.bbox[1]], [node.bbox[2], node.bbox[3]]], { padding: pad });
    if (!cam) return;
    const z = Math.min(cam.zoom, { kec: 13.2, kel: 15, rw: 16.4, rt: 17.6 }[node.level]);
    map.flyTo({ center: cam.center, zoom: Math.max(z, { kec: 11, kel: Z.kel + 0.6, rw: Z.rw + 0.4, rt: Z.rt + 0.4 }[node.level]),
      pitch: opts.pitch ?? Math.max(map.getPitch(), 45), bearing: opts.bearing ?? map.getBearing(), duration: opts.duration ?? 2200, essential: true, curve: 1.3 });
  }
  function showPlace(p, label) {
    if (!ready) return;
    map.getSource('pulse').setData(fc([pt([p.x, p.y], { name: label || p.n })]));
    pulseT = performance.now();
  }
  function flyToPoint(x, y, zoom = 17, name) {
    if (name) showPlace({ x, y, n: name });
    map.flyTo({ center: [x, y], zoom, pitch: 60, duration: 2200, essential: true });
  }
  function clearPulse() { if (ready) map.getSource('pulse').setData(fc([])); }

  // ---------- mode gambar ----------
  let drawPts = [];
  function setMode(m) {
    mode = m;
    drawPts = [];
    if (ready) map.getSource('draw-temp').setData(fc([]));
    if (m === 'draw') map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
    map.getCanvas().style.cursor = m === 'select' ? '' : 'crosshair';
    cb.onMode && cb.onMode(m);
  }
  function addDrawPoint(ll) {
    if (drawPts.length >= 3) {
      const p0 = map.project(drawPts[0]), p = map.project(ll);
      if (Math.hypot(p0.x - p.x, p0.y - p.y) < 12) { finishDraw(); return; }
    }
    drawPts.push([ll.lng, ll.lat]);
    updateDrawTemp(ll);
  }
  function updateDrawTemp(ll) {
    if (!ready || mode !== 'draw') return;
    const pts = drawPts.map(c => pt(c));
    const coords = ll ? [...drawPts, [ll.lng, ll.lat]] : drawPts;
    const feats = [...pts];
    if (coords.length >= 2) feats.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} });
    if (coords.length >= 3) feats.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] }, properties: {} });
    map.getSource('draw-temp').setData(fc(feats));
  }
  function finishDraw() {
    // dblclick menambah titik duplikat — buang titik yang terlalu rapat
    const pts = drawPts.filter((c, i) => i === 0 || Math.hypot(c[0] - drawPts[i - 1][0], c[1] - drawPts[i - 1][1]) > 1e-7);
    if (pts.length < 3) { cb.onToast && cb.onToast('Butuh minimal 3 titik untuk membuat area'); return; }
    setMode('select');
    cb.onDrawFinish && cb.onDrawFinish(pts);
  }
  function undoDrawPoint() { drawPts.pop(); updateDrawTemp(null); }

  // ---------- tur animasi ----------
  function startTour(nodes) {
    stopRotate();
    touring = true; let i = 0;
    const list = nodes && nodes.length ? nodes : S.list.kec;
    cb.onTour && cb.onTour(true);
    (function next() {
      if (!touring) return;
      const n = list[i % list.length];
      select(n, false);
      flyToNode(n, { pitch: 62, bearing: (i * 47) % 360 - 180, duration: 3800 });
      cb.onTourStep && cb.onTourStep(n, i % list.length, list.length);
      i++;
      tourTimer = setTimeout(next, 7200);
    })();
  }
  function stopTour() { touring = false; clearTimeout(tourTimer); cb.onTour && cb.onTour(false); }
  function startRotate() { rotating = true; cb.onRotate && cb.onRotate(true); }
  function stopRotate() { rotating = false; cb.onRotate && cb.onRotate(false); }

  // ---------- loop animasi ----------
  const DASH = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0], [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5]];
  let lastDash = 0;
  function animate(t) {
    if (ready) {
      const lite = S.state.settings.lite;
      // animasi garis seleksi hanya di mode penuh (memaksa render ulang tiap frame)
      if (!lite && selected && t - lastDash > 90) {
        lastDash = t; dashStep = (dashStep + 1) % DASH.length;
        map.setPaintProperty('sel-line', 'line-dasharray', DASH[dashStep]);
        map.setPaintProperty('sel-glow', 'line-opacity', 0.45 + 0.35 * Math.sin(t / 380));
      }
      if (pulseT) {
        const age = t - pulseT;
        if (lite || age > 6400) {   // berhenti berdenyut → statis, tak membebani GPU
          map.setPaintProperty('pulse-ring', 'circle-radius', 16);
          map.setPaintProperty('pulse-ring', 'circle-opacity', 0.2);
          map.setPaintProperty('pulse-ring', 'circle-stroke-opacity', 0.8);
          pulseT = 0;
        } else {
          const k = (age % 1600) / 1600;
          map.setPaintProperty('pulse-ring', 'circle-radius', 8 + k * 26);
          map.setPaintProperty('pulse-ring', 'circle-opacity', 0.35 * (1 - k));
          map.setPaintProperty('pulse-ring', 'circle-stroke-opacity', 1 - k);
        }
      }
      if (rotating && !map.isMoving()) map.setBearing((map.getBearing() + (lite ? 0.12 : 0.06)) % 360);
    }
    requestAnimationFrame(animate);
  }
  function setLite(on) {
    S.state.settings.lite = on; S.save({ type: 'settings' });
    map.setPixelRatio(on ? 1 : window.devicePixelRatio);
    if (map.getLayer('building-3d')) map.setLayerZoomRange('building-3d', on ? 15 : 13.5, 24);
    if (on) { map.setPaintProperty('sel-line', 'line-dasharray', [3, 2]); map.setPaintProperty('sel-glow', 'line-opacity', 0.6); if (S.state.settings.terrain) setTerrain(false); }
  }

  function viewInfo() { return { zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing(), level: activeLevel() }; }
  function resetView() { map.flyTo({ center: CENTER, zoom: 11.4, pitch: 52, bearing: -18, duration: 2500 }); }
  function toggle2D3D() { const p = map.getPitch(); map.easeTo({ pitch: p > 10 ? 0 : 60, bearing: p > 10 ? 0 : -20, duration: 1200 }); }

  window.MapView = {
    STYLES, Z, init, setBaseStyle, refreshColors, refreshCustom, refreshTempat, setExtrude, setTerrain, setBuildings, setLabel, setLine,
    setFillOpacity, select, highlight, flyToNode, flyToPoint, showPlace, clearPulse, clearBuildingSel, setMode, undoDrawPoint, finishDraw,
    startTour, stopTour, startRotate, stopRotate, resetView, toggle2D3D, activeLevel,
    colorFor, setSafety, refreshLaporan, setLite, setBerita, refreshBerita,
    get map() { return map; }, get mode() { return mode; }, get touring() { return touring; }, get rotating() { return rotating; },
    get selected() { return selected; },
  };
})();
