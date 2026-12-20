/* =========================================================
   UI — panel kiri, panel detail, pencarian, statistik, form
   ========================================================= */
(function () {
  const S = window.Store, M = window.MapView;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
  const pct = v => Math.round(v * 100) + '%';
  const SWATCH = ['#e63946', '#f77f00', '#fcbf49', '#ffd60a', '#80ed99', '#2ec4a6', '#06d6a0', '#3a86ff', '#4361ee', '#7209b7', '#b5179e', '#ff006e', '#8d6e63', '#264653', '#ffffff', '#111827'];
  const BTYPES = ['Rumah warga', 'Rumah ketua RT/RW', 'Rumah tokoh masyarakat', 'Warung / toko', 'Masjid / musala', 'Gereja', 'Sekolah', 'Kantor', 'Posko / balai warga', 'Pabrik / gudang', 'Fasilitas umum', 'Lainnya'];
  let detailCtx = null;      // {kind, ...}
  let detailTab = 'jelajah';
  const openSet = new Set();

  // ---------- util ----------
  function toast(msg, ms = 2600) {
    const t = $('#toast'); t.innerHTML = msg; t.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms);
  }
  window.UIToast = toast;
  function modal(html, onMount) {
    $('#modal-card').innerHTML = html; $('#modal').classList.remove('hidden');
    onMount && onMount($('#modal-card'));
  }
  function closeModal() { $('#modal').classList.add('hidden'); }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  function confirmBox(title, text, okLabel, onOk) {
    modal(`<h2>${esc(title)}</h2><p class="muted">${text}</p><div class="modal-actions"><button class="btn" data-x>Batal</button><button class="btn danger" data-ok>${esc(okLabel)}</button></div>`, c => {
      c.querySelector('[data-x]').onclick = closeModal;
      c.querySelector('[data-ok]').onclick = () => { closeModal(); onOk(); };
    });
  }
  function geomArea(geom) {
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    let a = 0;
    for (const p of polys) p.forEach((r, k) => {
      let s = 0; const lat = r[0][1] * Math.PI / 180;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] * r[i][1] - r[i][0] * r[j][1]);
      a += (k === 0 ? 1 : -1) * Math.abs(s / 2) * 111.32 * 111.32 * Math.cos(lat);
    });
    return a;
  }
  function areaOf(node) { return node.props.area ?? geomArea(node.feature.geometry); }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function catOf(c) { return S.KATEGORI[c] || S.KATEGORI.lainnya; }
  function statusOf(node) { const e = S.effective(node, 'status'); return e ? S.STATUS[+e.v] : null; }
  function initials(n) { return (n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase(); }
  function hashColor(s) { let h = 0; for (const c of s || '') h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; }
  function locText(lng, lat) {
    const l = S.locate(lng, lat);
    return l.kec ? [l.rt && l.rt.name, l.rw && l.rw.name, l.kel && 'Kel. ' + l.kel.name, 'Kec. ' + l.kec.name].filter(Boolean).join(', ') : 'Di luar Kota Semarang';
  }
  function crumbLinks(lng, lat) {
    const l = S.locate(lng, lat);
    return ['kec', 'kel', 'rw', 'rt'].filter(k => l[k]).map(k => `<a data-goto="${l[k].id}">${esc(S.LEVEL_NAME[k] + ' ' + l[k].name.replace(/^(RW|RT) /, ''))}</a>`).join(' › ');
  }

  // ---------- inisialisasi peta ----------
  let firstReady = true;
  M.init({
    onReady() {
      if (firstReady) {
        firstReady = false;
        setTimeout(() => $('#loader').classList.add('done'), 400);
        if (S.state.settings.autoRotate) M.startRotate();
        if (window.Live) Live.init();
        if (window.Lokasi) Lokasi.init();
        if (window.Auto) Auto.init();
      }
      syncButtons();
    },
    onSelectRegion: node => { if (node) openRegion(node); },
    onSelectPlace: p => openPlace(p),
    onSelectBuilding: info => openBuilding(info),
    onSelectDrawing: d => d && openDrawing(d),
    onHover: showTooltip,
    onCursor: ll => { $('#sb-coord').textContent = `${ll.lat.toFixed(5)}, ${ll.lng.toFixed(5)}`; },
    onView: v => {
      $('#sb-zoom').textContent = `Zoom ${v.zoom.toFixed(1)} · Pitch ${Math.round(v.pitch)}°`;
      $('#sb-level').textContent = `Level aktif: ${S.LEVEL_NAME[v.level]}`;
    },
    onMode: setModeUI,
    onDrawFinish: coords => drawingForm(null, coords),
    onAddBuildingAt: ll => buildingForm(null, { lng: ll.lng, lat: ll.lat }),
    onAddReportAt: ll => laporanForm(null, { lng: ll.lng, lat: ll.lat }),
    onSelectLaporan: l => openLaporan(l),
    onSelectBerita: b => openBeritaPopup(b),
    onTour: on => { $('#btn-tour').classList.toggle('on', on); $('#btn-tour').textContent = on ? '■ Stop tur' : '▶ Tur'; if (!on) $('#tourcard').classList.add('hidden'); },
    onTourStep: (n, i, total) => {
      const pr = S.progress(n);
      const tc = $('#tourcard'); tc.classList.remove('hidden'); tc.style.animation = 'none'; tc.offsetHeight; tc.style.animation = '';
      tc.innerHTML = `<small class="muted">Tur kecamatan ${i + 1}/${total}</small><b style="color:${n.props.color}">Kec. ${esc(n.name)}</b>
        <small class="muted">${n.props.nkel} kelurahan · ${n.props.nrw} RW · ${n.props.nrt} RT · ${nf.format(n.props.area)} km² · dijelajahi ${pct(pr.explored)}</small>`;
    },
    onRotate: on => $('#btn-rotate').classList.toggle('on', on),
    onToast: toast,
  });

  // ---------- topbar ----------
  $('#btn-tour').onclick = () => M.touring ? M.stopTour() : M.startTour();
  $('#btn-extrude').onclick = () => { M.setExtrude(!S.state.settings.extrude); syncButtons(); };
  $('#btn-terrain').onclick = () => { M.setTerrain(!S.state.settings.terrain); syncButtons(); };
  $('#btn-rotate').onclick = () => { if (M.rotating) M.stopRotate(); else M.startRotate(); S.state.settings.autoRotate = M.rotating; S.save({ type: 'settings' }); syncButtons(); };
  $('#btn-pitch').onclick = () => M.toggle2D3D();
  $('#btn-home').onclick = () => { M.resetView(); M.highlight(null); };
  $('#btn-menu').onclick = () => { $('#sidebar').classList.toggle('collapsed'); $('#legend').classList.toggle('full', $('#sidebar').classList.contains('collapsed')); };
  $('#detail-close').onclick = closeDetail;
  function syncButtons() {
    const st = S.state.settings;
    $('#btn-extrude').classList.toggle('on', st.extrude);
    $('#btn-terrain').classList.toggle('on', st.terrain);
    $('#btn-rotate').classList.toggle('on', M.rotating);
    $('#set-extrude').checked = st.extrude; $('#set-terrain').checked = st.terrain; $('#set-rotate').checked = M.rotating;
  }

  // ---------- tab ----------
  $$('.tabs button').forEach(b => b.onclick = () => {
    $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
    $$('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + b.dataset.tab));
    if (b.dataset.tab === 'jelajah') renderStats();
    if (b.dataset.tab === 'tempat') renderTempat();
    if (b.dataset.tab === 'jalan') renderJalan();
    if (b.dataset.tab === 'alat') renderAlat();
    if (b.dataset.tab === 'aman') renderAman();
  });

  // ---------- mode warna ----------
  function setColorMode(m) {
    S.state.settings.colorMode = m; S.save({ type: 'settings' });
    $$('#colormode button, #safetymode button').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    $('#btn-mode-berita').classList.toggle('primary', m === 'berita');
    $('#btn-mode-bisnis').classList.toggle('primary', m === 'bisnis');
    M.refreshColors(); renderTree(); renderLegend();
  }
  $$('#colormode button').forEach(b => b.onclick = () => setColorMode(b.dataset.mode));

  function nodeColor(n) { return M.colorFor(n, S.state.settings.colorMode); }

  // ---------- pohon wilayah ----------
  $('#tree-filter').addEventListener('input', () => renderTree());
  function renderTree() {
    const q = $('#tree-filter').value.trim().toLowerCase();
    const parts = [];
    let shown = 0;
    for (const kec of S.list.kec) {
      const kecHit = !q || kec.name.toLowerCase().includes(q);
      const kels = kec.children.filter(k => kecHit || k.name.toLowerCase().includes(q));
      if (!kecHit && !kels.length) continue;
      shown++;
      const open = openSet.has(kec.id) || (q && !kecHit);
      parts.push(treeNode(kec, open, open ? (q && !kecHit ? kels : kec.children) : null));
    }
    $('#tree').innerHTML = parts.join('') || '<p class="muted">Tidak ada wilayah yang cocok.</p>';
    const pr = S.progress(null);
    $('#tree-summary').innerHTML = `16 kecamatan · 177 kelurahan · ${S.list.rw.length} RW · ${S.list.rt.length} RT — <b style="color:var(--ok)">${pct(pr.explored)}</b> RT sudah dijelajahi`;
  }
  function treeNode(n, open, kids) {
    const st = statusOf(n);
    const hasKids = n.children.length > 0;
    const meta = n.level === 'kec' ? `${n.children.length} kel` : n.level === 'kel' ? `${n.children.length} RW` : n.level === 'rw' ? `${n.children.length} RT` : '';
    let bar = '';
    if (n.level === 'kec' || n.level === 'kel') { const pr = S.progress(n); bar = `<div class="mini-bar" title="${pct(pr.explored)} dijelajahi"><span style="width:${pr.explored * 100}%"></span></div>`; }
    const r = S.region(n.id);
    const wargaN = r && r.warga && r.warga.length ? ` · 👥${r.warga.length}` : '';
    const sel = M.selected && M.selected.id === n.id ? ' sel' : '';
    let html = `<div class="lvl-${n.level}"><div class="t-row${sel}" data-id="${n.id}">
      <span class="t-tog ${open ? 'open' : ''} ${hasKids ? '' : 'leaf'}" data-tog="${n.id}">▶</span>
      <span class="dot" style="background:${nodeColor(n)}"></span>
      <span class="t-name">${esc(n.name)}</span>
      ${st ? `<span class="t-st" title="${st.label}" style="background:${st.color}"></span>` : ''}
      <span class="t-meta">${meta}${wargaN}</span>${bar}</div>`;
    if (open && hasKids) html += `<div class="t-children">${(kids || n.children).map(c => treeNode(c, openSet.has(c.id), null)).join('')}</div>`;
    return html + '</div>';
  }
  $('#tree').addEventListener('click', e => {
    const tog = e.target.closest('[data-tog]');
    if (tog) { const id = tog.dataset.tog; openSet.has(id) ? openSet.delete(id) : openSet.add(id); renderTree(); return; }
    const row = e.target.closest('.t-row');
    if (row) { const n = S.byId[row.dataset.id]; openSet.add(n.id); M.select(n, true); }
  });
  function revealInTree(n) {
    S.ancestors(n).slice(0, -1).forEach(a => openSet.add(a.id));
    renderTree();
    const row = $(`.t-row[data-id="${n.id}"]`);
    if (row && $('#pane-wilayah').classList.contains('active')) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ---------- legenda ----------
  function renderLegend() {
    const m = S.state.settings.colorMode;
    let title, items;
    if (m === 'wilayah') { title = 'Kecamatan'; items = S.list.kec.map(k => ({ c: k.props.color, l: k.name, id: k.id })); }
    else if (m === 'jelajah') { title = 'Status jelajah'; items = S.STATUS.map(s => ({ c: s.color, l: s.label })); }
    else if (m === 'akrab') { title = 'Keakraban warga'; items = S.AKRAB.map(s => ({ c: s.color, l: s.label })); }
    else if (m === 'bisnis') { const T = window.Bisnis.TYPES[S.state.settings.bisnisType || 'warung']; title = `Peluang: ${T.icon} ${T.nama}`; items = ['Sangat lemah', 'Lemah', 'Sedang', 'Cukup baik', 'Baik', 'Sangat baik'].map((l, i) => ({ c: window.Bisnis.RAMP[i], l })); }
    else if (m === 'berita') { title = 'Kerawanan dari berita media'; items = S.BERITA_LEVEL.map(l => ({ c: l.color, l: l.label })); }
    else if (m === 'keamanan' || m === 'ekonomi' || m === 'sosial') {
      title = { keamanan: 'Tingkat keamanan (penilaian saya)', ekonomi: 'Tingkat ekonomi (penilaian saya)', sosial: 'Kondisi sosial (penilaian saya)' }[m];
      items = [...{ keamanan: S.KEAMANAN, ekonomi: S.EKONOMI, sosial: S.SOSIAL }[m].map(s => ({ c: s.color, l: s.label })), { c: '#cbd5e1', l: 'Belum dinilai' }];
    }
    else {
      title = 'Warna saya';
      const used = {};
      Object.entries(S.state.regions).forEach(([id, r]) => { if (r.color) (used[r.color] = used[r.color] || []).push(S.byId[id]); });
      items = Object.entries(used).map(([c, ns]) => ({ c, l: ns.length === 1 ? ns[0]?.name : `${ns.length} wilayah`, id: ns.length === 1 ? ns[0]?.id : null }));
      items.push({ c: '#d1d5db', l: 'Belum diberi warna' });
    }
    $('#legend').innerHTML = `<h4>${title}</h4><div class="lg">${items.map(i => `<div ${i.id ? `data-goto="${i.id}"` : ''}><i style="background:${i.c}"></i>${esc(i.l)}</div>`).join('')}</div>`;
  }
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-goto]');
    if (g && S.byId[g.dataset.goto]) { e.preventDefault(); M.select(S.byId[g.dataset.goto], true); }
  });

  // ---------- tooltip ----------
  function showTooltip(info, p) {
    const t = $('#tooltip');
    if (!info) { t.classList.add('hidden'); return; }
    let html;
    if (info.kind === 'berita') { const k = S.BERITA_KAT[info.b.kat]; html = `<b>${k.icon} ${esc(info.b.judul)}</b><small>${esc(info.b.tanggalTeks)} · ${info.b.sumber.length} sumber berita — klik untuk pilih platform</small>`; }
    else if (info.kind === 'laporan') { const k = S.LAPORAN[info.kat] || S.LAPORAN.lainnya; html = `<b>${k.icon} ${esc(info.name)}</b><small>${k.label} · tingkat ${S.TINGKAT[info.tingkat]}</small>`; }
    else if (info.kind === 'tempat') html = `<b>${esc(info.name)}</b><small>${catOf(info.cat).icon} ${catOf(info.cat).label}</small>`;
    else {
      const n = info.node, st = statusOf(n), ak = S.effective(n, 'akrab');
      html = `<b>${esc(S.fullName(n))}</b><small>${S.LEVEL_NAME[n.level]}${n.level !== 'kec' ? ' · Kec. ' + esc(S.kecOf(n).name) : ''}</small>
        <small>${st ? `<span style="color:${st.color}">● ${st.label}</span>` : '○ Belum dijelajahi'}${ak ? ` · ${S.AKRAB[+ak.v].label}` : ''}</small>
        ${(() => { const r = S.beritaIn(n); const c = r.tepat.length; return c ? `<small>🗞️ ${c} berita di wilayah ini</small>` : ''; })()}
        ${(() => { const k = S.effective(n, 'keamanan'); return k ? `<small style="color:${S.KEAMANAN[k.v - 1].color}">🛡️ ${S.KEAMANAN[k.v - 1].label}</small>` : ''; })()}`;
    }
    t.innerHTML = html; t.classList.remove('hidden');
    t.style.left = Math.min(p.x + 16, window.innerWidth - 270) + 'px'; t.style.top = (p.y + 16) + 'px';
  }

  // ---------- panel detail: wilayah ----------
  function openRegion(node, tab) {
    detailCtx = { kind: 'region', node };
    if (tab) detailTab = tab;
    if (node.level === 'rt' && detailTab === 'sub') detailTab = 'jelajah';
    M.clearBuildingSel();
    renderDetail();
    revealInTree(node);
  }
  function showDetail() { $('#detail').classList.remove('hidden'); document.body.classList.add('with-detail'); }
  function closeDetail() {
    $('#detail').classList.add('hidden'); document.body.classList.remove('with-detail');
    detailCtx = null; M.highlight(null); M.clearPulse(); M.clearBuildingSel();
  }
  function renderDetail() {
    if (!detailCtx) return;
    showDetail();
    const fn = { region: renderRegion, place: renderPlace, building: renderBuilding, drawing: renderDrawing, laporan: renderLaporan }[detailCtx.kind];
    const scroll = $('#detail').scrollTop;
    $('#detail-body').innerHTML = fn(detailCtx);
    $('#detail').scrollTop = scroll;
    bindDetail();
  }
  function progressBar(pr) {
    return `<div class="prog"><div class="prog-bar">${S.STATUS.slice(1).reverse().map(s => `<span style="width:${pr.counts[s.v] / (pr.total || 1) * 100}%;background:${s.color}"></span>`).join('')}</div>
      <div class="prog-legend">${S.STATUS.map(s => `<span><i style="background:${s.color}"></i>${s.label.replace('Sudah ', '')}: ${pr.counts[s.v]}</span>`).join('')}</div></div>`;
  }
  function renderRegion({ node }) {
    const r = S.region(node.id) || {};
    const color = nodeColor(node);
    const tempat = S.tempatIn(node), jalan = S.jalanIn(node);
    const pr = S.progress(node), ws = S.wargaStats(node);
    const crumbs = ['<a data-home>Kota Semarang</a>', ...S.ancestors(node).slice(0, -1).map(a => `<a data-goto="${a.id}">${esc(S.LEVEL_NAME[a.level] + ' ' + a.name.replace(/^(RW|RT) /, ''))}</a>`)].join(' › ');
    const subLabel = { kec: 'Kelurahan', kel: 'RW', rw: 'RT' }[node.level];
    const stats = [
      [nf.format(areaOf(node)) + ' km²', 'Luas'],
      node.level === 'kec' ? [node.props.nkel, 'Kelurahan'] : node.level === 'kel' ? [node.props.nrw, 'RW'] : node.level === 'rw' ? [node.props.nrt, 'RT'] : [S.LEVEL_NAME[node.parent.level] + ' ' + node.parent.name.replace('RW ', ''), 'Induk'],
      node.level === 'kec' ? [node.props.nrt, 'RT'] : node.level === 'kel' ? [node.props.nrt, 'RT'] : [tempat.length, 'Bangunan'],
      [tempat.length, 'Bangunan / tempat'], [jalan.length, 'Nama jalan'], [`${ws.hafal}/${ws.total}`, 'Warga hafal kita'],
    ];
    const br = S.beritaIn(node);
    const tabs = [['jelajah', 'Jelajah'], ['berita', '🗞️ Berita', br.tepat.length + br.luas.length], ['bisnis', '💼 Bisnis'], ['warga', 'Warga', (r.warga || []).length], ['tempat', 'Bangunan', tempat.length], ['jalan', 'Jalan', jalan.length]];
    if (node.level !== 'rt') tabs.push(['sub', subLabel, node.children.length]);
    if (!tabs.find(t => t[0] === detailTab)) detailTab = 'jelajah';
    let body = '';
    if (detailTab === 'jelajah') body = regionForm(node, r);
    else if (detailTab === 'warga') body = wargaTab(node, r);
    else if (detailTab === 'berita') body = beritaTab(node, br);
    else if (detailTab === 'bisnis') body = window.Bisnis.renderTab(node, bisnisPick);
    else if (detailTab === 'tempat') body = tempatTab(tempat);
    else if (detailTab === 'jalan') body = jalanTab(jalan);
    else body = subTab(node);
    return `<div class="d-head" style="--c:${color}">
        <span class="d-badge">${S.LEVEL_NAME[node.level]}</span>
        <div class="d-title">${esc(node.level === 'rt' ? `${node.name} / ${node.parent.name}` : node.name)}</div>
        <div class="crumbs">${crumbs}</div>
      </div>
      <div class="d-body">
        <div class="row gap wrap">
          <button class="btn sm" data-act="fly">🎯 Fokus</button>
          <button class="btn sm" data-act="fly3d">🎥 Orbit 3D</button>
          ${node.parent ? `<button class="btn sm" data-goto="${node.parent.id}">⬆ ${S.LEVEL_NAME[node.parent.level]}</button>` : ''}
          ${node.level !== 'rt' ? `<button class="btn sm" data-act="tour-sub">▶ Tur ${subLabel}</button>` : ''}
        </div>
        <div class="stat-grid">${stats.map(s => `<div class="stat"><b>${esc(s[0])}</b><small>${s[1]}</small></div>`).join('')}</div>
        ${node.level !== 'rt' ? `<div class="muted small">Progres jelajah ${pr.total} RT di dalamnya — <b style="color:var(--ok)">${pct(pr.explored)}</b> dijelajahi, ${pct(pr.mapped)} dipetakan lengkap</div>${progressBar(pr)}` : ''}
        <div class="d-tabs">${tabs.map(t => `<button data-dtab="${t[0]}" class="${t[0] === detailTab ? 'active' : ''}">${t[1]}${t[2] != null ? `<em>${t[2]}</em>` : ''}</button>`).join('')}</div>
        ${body}
      </div>`;
  }
  function inheritNote(node, field, fmt) {
    const e = S.effective(node, field);
    if (!e || e.own) return '';
    return `<div class="inherit">↳ Diwarisi dari ${esc(S.fullName(e.from))}: ${fmt(e.v)}</div>`;
  }
  function regionForm(node, r) {
    const lead = { kec: 'Camat / kontak kecamatan', kel: 'Lurah / kontak kelurahan', rw: 'Ketua RW', rt: 'Ketua RT' }[node.level];
    return `
      <div class="field"><label>Status jelajah / pemetaan</label>
        <div class="status-btns">${S.STATUS.map(s => `<button data-status="${s.v}" style="--c:${s.color}" class="${r.status == s.v ? 'active' : ''}"><i style="background:${s.color}"></i>${s.label}</button>`).join('')}</div>
        ${inheritNote(node, 'status', v => S.STATUS[v].label)}
      </div>
      <div class="field"><label>Apakah warga sudah hafal / kenal dengan kita?</label>
        <div class="akrab">${S.AKRAB.map(a => `<button data-akrab="${a.v}" style="--c:${a.color}" class="${r.akrab == a.v ? 'active' : ''}" title="${a.label}">${['😶', '👋', '🙂', '😊', '🤝'][a.v]}</button>`).join('')}</div>
        <div class="akrab-label">${r.akrab != null ? S.AKRAB[r.akrab].label : '<span class="muted">Belum dinilai</span>'}</div>
        ${inheritNote(node, 'akrab', v => S.AKRAB[v].label)}
      </div>
      <div class="field"><label>Warna wilayah (bebas)</label>
        <div class="swatches">${SWATCH.map(c => `<span class="sw ${r.color === c ? 'active' : ''}" data-color="${c}" style="background:${c}"></span>`).join('')}
          <input type="color" data-colorpick value="${r.color || node.props.color}">
          ${r.color ? '<button class="btn sm" data-color="">Hapus</button>' : ''}</div>
        ${inheritNote(node, 'color', v => `<span class="dot" style="display:inline-block;vertical-align:middle;background:${v}"></span>`)}
        <div class="hint">Warna tampil di mode <b>Per kecamatan</b> &amp; <b>Warna saya</b>, dan diwariskan ke sub-wilayah.</div>
      </div>
      <div class="field"><label>🛡️ Tingkat keamanan</label>${scale5('keamanan', S.KEAMANAN, r, node)}</div>
      <div class="field"><label>💰 Tingkat ekonomi warga</label>${scale5('ekonomi', S.EKONOMI, r, node)}</div>
      <div class="field"><label>🤝 Kondisi sosial / kerukunan</label>${scale5('sosial', S.SOSIAL, r, node)}</div>
      <div class="field"><label>Waktu / kondisi rawan</label><input type="text" data-field="rawanWaktu" value="${esc(r.rawanWaktu)}" placeholder="mis. hindari lewat jam 22.00–04.00, rawan rob saat hujan"></div>
      <div class="two">
        <div class="field"><label>${lead}</label><input type="text" data-field="ketua" value="${esc(r.ketua)}" placeholder="Nama"></div>
        <div class="field"><label>Kontak</label><input type="tel" data-field="kontak" value="${esc(r.kontak)}" placeholder="08xx…"></div>
      </div>
      <div class="field"><label>Tanggal terakhir dikunjungi</label><input type="date" data-field="tanggal" value="${esc(r.tanggal)}"></div>
      <div class="field"><label>Catatan wilayah</label><textarea data-field="note" placeholder="Kondisi wilayah, akses jalan, potensi, kebutuhan warga…">${esc(r.note)}</textarea></div>
      <div class="field"><label>Riwayat kunjungan</label>
        <div class="row gap"><input type="date" id="visit-date" value="${new Date().toISOString().slice(0, 10)}" style="width:150px"><input type="text" id="visit-note" placeholder="Apa yang dilakukan…"><button class="btn sm primary" data-act="add-visit">＋</button></div>
        ${(r.kunjungan || []).slice().reverse().map((v, i, arr) => `<div class="visit"><small>${esc(v.tgl)}</small>${esc(v.catatan)}<span class="x" data-delvisit="${arr.length - 1 - i}">✕</span></div>`).join('') || '<div class="hint">Belum ada kunjungan tercatat.</div>'}
      </div>
      <hr class="sep">
      ${node.level !== 'rt' ? `<div class="row gap wrap"><button class="btn sm" data-act="cascade">⬇ Terapkan status, keakraban, warna &amp; penilaian ke semua sub-wilayah</button></div>` : ''}
      <div class="row gap wrap"><button class="btn sm danger" data-act="clear">🗑 Hapus data wilayah ini</button>${node.level !== 'rt' ? '<button class="btn sm danger" data-act="clear-all">🗑 Hapus termasuk sub-wilayah</button>' : ''}</div>
      ${r.updated ? `<div class="hint">Terakhir diubah: ${new Date(r.updated).toLocaleString('id-ID')}</div>` : ''}`;
  }
  // ---------- berita per wilayah ----------
  let beritaFilter = 'semua';
  const beritaMatch = b => beritaFilter === 'semua' || S.BERITA_KAT[b.kat].grup === beritaFilter || b.kat === beritaFilter;
  function mediaChips(b) {
    return `<div class="mchips">${b.sumber.map(x => { const m = S.media(x.url); return `<a href="${esc(x.url)}" target="_blank" rel="noopener" style="background:${m.color}" title="${esc(x.judul)}">${esc(m.nama)}</a>`; }).join('')}</div>`;
  }
  function beritaRow(b, luas) {
    const k = S.BERITA_KAT[b.kat];
    return `<div class="brow" data-berita="${b.i}"><div class="bm"><span style="color:${k.color};font-weight:700">${k.icon} ${k.label}</span> · ${esc(b.tanggalTeks)}<span class="prec">${luas ? 'lokasi: ' + b.presisi : b.presisi}</span></div>
      <div class="bt">${esc(b.judul)}</div><div class="bm">${esc(b.lokasi)}</div>${mediaChips(b)}</div>`;
  }
  function beritaTab(node, br) {
    const all = [...br.tepat, ...br.luas];
    const sc = S.beritaScore(node), lvl = S.beritaLevel(sc);
    const cnt = {}; all.forEach(b => { const g = S.BERITA_KAT[b.kat].grup; cnt[g] = (cnt[g] || 0) + 1; cnt[b.kat] = (cnt[b.kat] || 0) + 1; });
    const chip = (key, label, color) => `<span class="chip ${beritaFilter === key ? '' : 'off'}" data-bf="${key}" style="text-decoration:none">${color ? `<i style="background:${color}"></i>` : ''}${label} <b>${key === 'semua' ? all.length : cnt[key] || 0}</b></span>`;
    const sort = a => a.filter(beritaMatch).sort((x, y) => y.tanggal.localeCompare(x.tanggal));
    const t = sort(br.tepat), l = sort(br.luas);
    return `<div class="stat" style="border-color:${lvl.color}"><b style="color:${lvl.color}">${lvl.label}</b>
        <small>Indeks dari berita: ${(cnt.kejahatan || 0)} kejahatan · ${(cnt.bencana || 0)} bencana · ${(cnt.positif || 0)} positif/promosi</small></div>
      <div class="chips">${chip('semua', 'Semua')}${Object.entries(S.BERITA_GRUP).map(([g, lbl]) => chip(g, lbl)).join('')}</div>
      <div class="chips">${Object.entries(S.BERITA_KAT).filter(([k]) => cnt[k]).map(([k, v]) => chip(k, v.icon + ' ' + v.label, v.color)).join('')}</div>
      ${t.length ? t.map(b => beritaRow(b, false)).join('') : '<p class="hint">Tidak ada berita dengan lokasi tepat di wilayah ini untuk kategori ini.</p>'}
      ${l.length ? `<h3>Berita yang lokasinya hanya disebut di tingkat ${node.level === 'kec' ? 'kota' : 'lebih luas'}</h3>${l.map(b => beritaRow(b, true)).join('')}` : ''}
      <p class="hint">Data dari ${S.BERITA.length} kejadian yang dikumpulkan dari berita media (per ${S.BERITA_UPDATE}). Tidak adanya berita <b>bukan</b> jaminan wilayah aman, karena tidak semua kejadian masuk berita.</p>`;
  }
  let bPopup = null;
  function openBeritaPopup(b) {
    if (!b) return;
    const k = S.BERITA_KAT[b.kat];
    const z = { titik: 16.8, jalan: 16.2, kelurahan: 14.6, kecamatan: 13.2 }[b.presisi] || 15;
    if (bPopup) bPopup.remove();
    M.showPlace({ x: b.x, y: b.y, n: '' });
    M.map.flyTo({ center: [b.x, b.y], zoom: z, pitch: 58, duration: 2000, essential: true, offset: [0, 120] });
    const fin = b.finest;
    const html = `<div class="bp-kat" style="color:${k.color}">${k.icon} ${k.label}</div>
      <div class="bp-title">${esc(b.judul)}</div>
      <div class="bp-meta">📅 ${esc(b.tanggalTeks)}<br>📍 ${esc(b.lokasi)} <span class="prec">ketepatan: ${b.presisi}</span></div>
      <div class="bp-sum">${esc(b.ringkasan)}</div>
      <div class="bp-src-h">Pilih platform berita (${b.sumber.length})</div>
      <div class="bp-srcs">${b.sumber.map(x => { const m = S.media(x.url); return `<a class="bp-src" href="${esc(x.url)}" target="_blank" rel="noopener"><b style="background:${m.color}">${esc(m.nama)}</b><span>${esc(x.judul)}</span></a>`; }).join('')}</div>
      ${fin ? `<div class="row gap" style="margin-top:8px"><button class="btn sm" data-goto="${fin.id}">Buka ${esc(S.LEVEL_NAME[fin.level] + ' ' + fin.name)}</button></div>` : ''}`;
    setTimeout(() => {
      bPopup = new maplibregl.Popup({ className: 'bpop', maxWidth: '360px', offset: 18, focusAfterOpen: false })
        .setLngLat([b.x, b.y]).setHTML(html).addTo(M.map);
    }, 900);
  }

  function scale5(field, scale, r, node) {
    return `<div class="scale5">${scale.map(s => `<button data-scale="${field}:${s.v}" style="--c:${s.color}" class="${r[field] == s.v ? 'active' : ''}" title="${s.label}">${s.v}</button>`).join('')}</div>
      <div class="scale-label">${r[field] != null ? `<span style="color:${scale[r[field] - 1].color}">● ${scale[r[field] - 1].label}</span>` : '<span class="muted">Belum dinilai (1 = terburuk, 5 = terbaik)</span>'}</div>
      ${inheritNote(node, field, v => scale[v - 1].label)}`;
  }
  function wargaTab(node, r) {
    const list = r.warga || [];
    const ws = S.wargaStats(node);
    return `
      <div class="chips">${S.WARGA_STATUS.map(s => `<span class="chip static"><i style="background:${s.color}"></i>${s.label}: ${ws[s.v]}</span>`).join('')}<span class="chip static">Total (incl. sub-wilayah): ${ws.total}</span></div>
      <div class="field"><label>Tambah warga</label>
        <div class="two"><input type="text" id="w-nama" placeholder="Nama warga"><input type="text" id="w-peran" placeholder="Peran (Ketua RT, pemilik warung…)"></div>
        <div class="row gap"><select id="w-status">${S.WARGA_STATUS.map(s => `<option value="${s.v}">${s.label}</option>`).join('')}</select>
          <input type="text" id="w-alamat" placeholder="Alamat / no. rumah"><button class="btn primary sm" data-act="add-warga">＋ Tambah</button></div>
      </div>
      ${list.length ? list.map((w, i) => {
        return `<div class="warga-item"><div class="av" style="background:${hashColor(w.nama)}">${esc(initials(w.nama))}</div>
          <div class="wm"><b>${esc(w.nama)}</b><small>${esc([w.peran, w.alamat].filter(Boolean).join(' · ') || '—')}</small>
          <div class="wst">${S.WARGA_STATUS.map(s => `<button data-wst="${i}:${s.v}" style="--c:${s.color}" class="${w.status === s.v ? 'active' : ''}">${s.label}</button>`).join('')}</div></div>
          <button class="icon-btn" data-delwarga="${i}" title="Hapus">✕</button></div>`;
      }).join('') : '<p class="hint">Belum ada warga dicatat di wilayah ini. Catat warga yang sudah Anda temui, dan tandai apakah mereka sudah hafal dengan Anda.</p>'}`;
  }
  function tempatTab(items) {
    if (!items.length) return '<p class="hint">Belum ada bangunan bernama tercatat di OpenStreetMap untuk wilayah ini. Tambahkan bangunan sendiri lewat tab Alat.</p>';
    const by = {};
    items.forEach(p => (by[p.c] = by[p.c] || []).push(p));
    const cats = Object.keys(by).sort((a, b) => (catOf(b).major - catOf(a).major) || by[b].length - by[a].length);
    return `<div class="chips">${cats.map(c => `<span class="chip static"><i style="background:${catOf(c).color}"></i>${catOf(c).icon} ${catOf(c).label}: ${by[c].length}</span>`).join('')}</div>
      <div class="list">${cats.flatMap(c => by[c].slice(0, 60)).slice(0, 250).map(placeRow).join('')}</div>
      ${items.length > 250 ? `<p class="hint">Menampilkan 250 dari ${items.length}. Gunakan tab Bangunan untuk mencari.</p>` : ''}`;
  }
  function placeRow(p) {
    const c = catOf(p.c);
    const v = S.state.places && S.state.places[p.o];
    return `<div class="li" data-place="${p.i}"><div class="li-ico" style="background:${c.color}33">${c.icon}</div>
      <div class="li-main"><b>${esc(p.n)}</b><small>${c.label}${p.a ? ' · ' + esc(p.a) : ''} · Kel. ${esc(S.byId[p.k]?.name || '')}</small></div>${v && v.visited ? '<span title="Sudah dikunjungi">✅</span>' : ''}</div>`;
  }
  function jalanTab(items) {
    if (!items.length) return '<p class="hint">Tidak ada nama jalan tercatat di wilayah ini.</p>';
    const rank = Object.keys(S.HIGHWAY);
    const sorted = items.slice().sort((a, b) => rank.indexOf(a.h) - rank.indexOf(b.h) || a.n.localeCompare(b.n));
    return `<div class="list">${sorted.slice(0, 300).map(roadRow).join('')}</div>${items.length > 300 ? `<p class="hint">Menampilkan 300 dari ${items.length}.</p>` : ''}`;
  }
  function roadRow(r) {
    return `<div class="li" data-road="${r.i}"><div class="li-ico" style="background:#ffffff14">🛣️</div>
      <div class="li-main"><b>${esc(r.n)}</b><small>${S.HIGHWAY[r.h] || r.h} · Kel. ${esc(S.byId[r.k]?.name || '')}, Kec. ${esc(S.kecOf(S.byId[r.k]).name)}</small></div></div>`;
  }
  function subTab(node) {
    return `<div class="list">${node.children.map(c => {
      const st = statusOf(c), pr = c.level !== 'rt' ? S.progress(c) : null, r = S.region(c.id);
      return `<div class="li" data-goto="${c.id}"><div class="li-ico" style="background:${nodeColor(c)}"></div>
        <div class="li-main"><b>${esc(c.name)}</b><small>${st ? `<span style="color:${st.color}">● ${st.label}</span>` : 'Belum dijelajahi'}${pr ? ` · ${pct(pr.explored)} RT dijelajahi` : ''}${r && r.warga && r.warga.length ? ` · 👥 ${r.warga.length}` : ''}</small></div></div>`;
    }).join('')}</div>`;
  }

  function bindDetail() {
    const body = $('#detail-body');
    body.querySelectorAll('[data-field]').forEach(inp => {
      inp.addEventListener('input', () => {
        if (detailCtx.kind === 'region') S.setRegion(detailCtx.node.id, { [inp.dataset.field]: inp.value || undefined });
      });
    });
    const cp = body.querySelector('[data-colorpick]');
    if (cp) cp.addEventListener('change', () => {
      if (detailCtx.kind === 'region') { S.setRegion(detailCtx.node.id, { color: cp.value }); renderDetail(); }
    });
  }
  let bisnisPick = '';
  function setBisnisType(k) {
    S.state.settings.bisnisType = k; S.save({ type: 'settings' });
    const sel = $('#bisnis-type'); if (sel) sel.value = window.Bisnis.TYPES[k] ? k : '';
    if (S.state.settings.colorMode === 'bisnis') { M.refreshColors(); renderTree(); renderLegend(); } else setColorMode('bisnis');
  }
  function searchBisnis(q) {
    const r = window.Bisnis.resolve(q);
    bisnisPick = r.key; setBisnisType(r.key); renderDetail();
    toast(r.baku ? 'Dianalisa sebagai jenis umum terdekat' : `Dianalisa & dipetakan: "${q}"`, 2200);
  }
  $('#bisnis-type').innerHTML = '<option value="">— pilih jenis umum —</option>' + Object.entries(window.Bisnis.TYPES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.nama}</option>`).join('');
  $('#bisnis-type').value = window.Bisnis.TYPES[S.state.settings.bisnisType] ? S.state.settings.bisnisType : '';
  $('#bisnis-type').onchange = e => { if (e.target.value) setBisnisType(e.target.value); };
  $('#bisnis-search-go').onclick = () => { const q = $('#bisnis-search').value.trim(); if (q) searchBisnis(q); };
  $('#bisnis-search').onkeydown = e => { if (e.key === 'Enter') $('#bisnis-search-go').click(); };
  $('#btn-mode-bisnis').onclick = () => setColorMode(S.state.settings.colorMode === 'bisnis' ? 'wilayah' : 'bisnis');
  $('#detail-body').addEventListener('change', e => {
    if (e.target.matches('[data-bpick]')) { if (e.target.value) { bisnisPick = e.target.value; renderDetail(); } }
  });
  $('#detail-body').addEventListener('click', e => {
    const go = e.target.closest('[data-bgo]');
    if (go) { const inp = e.target.closest('.row').querySelector('[data-bq]'); if (inp && inp.value.trim()) { bisnisPick = window.Bisnis.resolve(inp.value.trim()).key; renderDetail(); } }
  });
  $('#detail-body').addEventListener('keydown', e => {
    if (e.target.matches('[data-bq]') && e.key === 'Enter') { e.preventDefault(); if (e.target.value.trim()) { bisnisPick = window.Bisnis.resolve(e.target.value.trim()).key; renderDetail(); } }
  });
  $('#detail-body').addEventListener('click', e => {
    const bm = e.target.closest('[data-bmap]');
    if (bm) { setBisnisType(bm.dataset.bmap); toast('Peta diwarnai menurut peluang usaha ini', 2000); }
  });
  $('#detail-body').addEventListener('click', e => {
    if (!detailCtx) return;
    if (e.target.closest('a[href]')) return;
    const t = e.target.closest('button, [data-place], [data-road], [data-color], [data-home], [data-delvisit], [data-berita], [data-bf]');
    if (!t) return;
    const d = t.dataset;
    if (d.home !== undefined) { closeDetail(); M.resetView(); return; }
    if (d.place) { const p = S.TEMPAT[+d.place]; openPlace(p); M.flyToPoint(p.x, p.y, 17.2, p.n); return; }
    if (d.road) { const r = S.JALAN[+d.road]; M.flyToPoint(r.x, r.y, 17, r.n); toast(`🛣️ ${esc(r.n)} — ${S.HIGHWAY[r.h] || ''}`); return; }
    if (d.dtab) { detailTab = d.dtab; renderDetail(); return; }
    if (d.bf != null) { beritaFilter = d.bf; renderDetail(); return; }
    if (d.berita != null) { openBeritaPopup(S.BERITA[+d.berita]); return; }
    if (detailCtx.kind !== 'region') return;
    const node = detailCtx.node, id = node.id;
    const r = S.region(id) || {};
    if (d.status != null) { S.setRegion(id, { status: r.status == d.status ? undefined : +d.status }); renderDetail(); }
    else if (d.scale) { const [f, v] = d.scale.split(':'); S.setRegion(id, { [f]: r[f] == v ? undefined : +v }); renderDetail(); }
    else if (d.akrab != null) { S.setRegion(id, { akrab: r.akrab == d.akrab ? undefined : +d.akrab }); renderDetail(); }
    else if (d.color != null) { S.setRegion(id, { color: d.color || undefined }); renderDetail(); }
    else if (d.act === 'fly') M.flyToNode(node);
    else if (d.act === 'fly3d') { M.flyToNode(node, { pitch: 68, bearing: M.map.getBearing() + 60, duration: 3000 }); M.startRotate(); }
    else if (d.act === 'tour-sub') M.startTour(node.children);
    else if (d.act === 'add-visit') {
      const tgl = $('#visit-date').value, catatan = $('#visit-note').value.trim();
      if (!catatan) { toast('Tulis catatan kunjungan dulu'); return; }
      S.setRegion(id, { kunjungan: [...(r.kunjungan || []), { tgl, catatan }], tanggal: tgl > (r.tanggal || '') ? tgl : r.tanggal, status: r.status ?? 2 });
      renderDetail(); toast('Kunjungan dicatat ✓');
    } else if (d.delvisit != null) { const k = (r.kunjungan || []).slice(); k.splice(+d.delvisit, 1); S.setRegion(id, { kunjungan: k }); renderDetail(); }
    else if (d.act === 'add-warga') {
      const nama = $('#w-nama').value.trim();
      if (!nama) { toast('Isi nama warga'); return; }
      const w = { id: S.uid(), nama, peran: $('#w-peran').value.trim(), alamat: $('#w-alamat').value.trim(), status: $('#w-status').value, dibuat: new Date().toISOString() };
      S.setRegion(id, { warga: [...(r.warga || []), w] }); renderDetail(); toast(`👥 ${esc(nama)} ditambahkan`);
      setTimeout(() => $('#w-nama') && $('#w-nama').focus(), 30);
    } else if (d.wst) {
      const [i, v] = d.wst.split(':'); const ws = (r.warga || []).slice(); ws[+i] = { ...ws[+i], status: v }; S.setRegion(id, { warga: ws }); renderDetail();
    } else if (d.delwarga != null) { const ws = (r.warga || []).slice(); ws.splice(+d.delwarga, 1); S.setRegion(id, { warga: ws }); renderDetail(); }
    else if (d.act === 'cascade') {
      confirmBox('Terapkan ke sub-wilayah?', `Status, keakraban &amp; warna <b>${esc(S.fullName(node))}</b> akan disalin ke ${S.descendants(node).length} sub-wilayah (menimpa isian mereka).`, 'Terapkan', () => {
        S.applyToChildren(id, ['status', 'akrab', 'color', 'keamanan', 'ekonomi', 'sosial', 'rawanWaktu']); renderDetail(); toast('Diterapkan ke semua sub-wilayah ✓');
      });
    } else if (d.act === 'clear') { confirmBox('Hapus data?', `Semua catatan, warga &amp; kunjungan di <b>${esc(S.fullName(node))}</b> akan dihapus.`, 'Hapus', () => { S.clearRegion(id, false); renderDetail(); }); }
    else if (d.act === 'clear-all') { confirmBox('Hapus data termasuk sub-wilayah?', `Data <b>${esc(S.fullName(node))}</b> dan seluruh ${S.descendants(node).length} sub-wilayahnya akan dihapus.`, 'Hapus semua', () => { S.clearRegion(id, true); renderDetail(); }); }
  });
  $('#detail-body').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.target.id === 'w-nama' || e.target.id === 'w-peran' || e.target.id === 'w-alamat')) $('[data-act="add-warga"]').click();
    if (e.key === 'Enter' && e.target.id === 'visit-note') $('[data-act="add-visit"]').click();
  });

  // ---------- panel detail: tempat ----------
  function openPlace(p) { detailCtx = { kind: 'place', p }; M.showPlace(p); M.clearBuildingSel(); renderDetail(); }
  function renderPlace({ p }) {
    const c = catOf(p.c);
    S.state.places = S.state.places || {};
    const v = S.state.places[p.o] || {};
    const osmUrl = `https://www.openstreetmap.org/${{ n: 'node', w: 'way', r: 'relation' }[p.o[0]]}/${p.o.split('/')[1]}`;
    const rows = [
      ['Kategori', `${c.icon} ${c.label} <span class="muted">(${esc(p.s)})</span>`], p.a && ['Alamat', esc(p.a)], ['Wilayah', crumbLinks(p.x, p.y)],
      p.l && ['Jumlah lantai', esc(p.l)], p.op && ['Pengelola', esc(p.op)], p.h && ['Jam buka', esc(p.h)], p.p && ['Telepon', esc(p.p)],
      p.w && ['Situs', `<a href="${esc(p.w)}" target="_blank" rel="noopener">${esc(p.w)}</a>`], p.en && ['Nama Inggris', esc(p.en)],
      ['Koordinat', `${p.y.toFixed(6)}, ${p.x.toFixed(6)}`], ['Sumber', `<a href="${osmUrl}" target="_blank" rel="noopener">OpenStreetMap ${esc(p.o)}</a>`],
    ].filter(Boolean);
    return `<div class="d-head" style="--c:${c.color}"><span class="d-badge">${c.icon} ${c.label}</span><div class="d-title">${esc(p.n)}</div><div class="crumbs">${crumbLinks(p.x, p.y)}</div></div>
      <div class="d-body">
        <div class="row gap"><button class="btn sm" data-act="pfly">🎯 Terbang ke sini</button>
        <a class="btn sm" href="https://www.google.com/maps/search/?api=1&query=${p.y},${p.x}" target="_blank" rel="noopener">🧭 Navigasi</a></div>
        <dl class="kv">${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}</dl>
        <hr class="sep">
        <label class="switch"><input type="checkbox" id="p-visited" ${v.visited ? 'checked' : ''}><span></span>Sudah saya kunjungi</label>
        <div class="field"><label>Catatan saya</label><textarea id="p-note" placeholder="Catatan tentang tempat ini…">${esc(v.note)}</textarea></div>
      </div>`;
  }
  document.addEventListener('change', e => {
    if (!detailCtx || detailCtx.kind !== 'place') return;
    if (e.target.id === 'p-visited' || e.target.id === 'p-note') {
      const p = detailCtx.p; S.state.places = S.state.places || {};
      const v = S.state.places[p.o] = { ...(S.state.places[p.o] || {}), visited: $('#p-visited').checked, note: $('#p-note').value };
      if (!v.visited && !v.note) delete S.state.places[p.o];
      S.save({ type: 'place' }); toast('Tersimpan ✓', 1200);
    }
  });
  $('#detail-body').addEventListener('click', e => {
    const b = e.target.closest('[data-act="pfly"]');
    if (b && detailCtx && detailCtx.kind === 'place') M.flyToPoint(detailCtx.p.x, detailCtx.p.y, 17.5, detailCtx.p.n);
  });

  // ---------- panel detail: bangunan ----------
  function openBuilding(info) { detailCtx = { kind: 'building', info }; M.clearPulse(); renderDetail(); }
  function renderBuilding({ info }) {
    if (info.custom) {
      const b = info.custom;
      return `<div class="d-head" style="--c:${b.color}"><span class="d-badge">⭐ Bangunan saya</span><div class="d-title">${esc(b.name)}</div><div class="crumbs">${crumbLinks(b.lng, b.lat)}</div></div>
        <div class="d-body"><dl class="kv"><dt>Jenis</dt><dd>${esc(b.type || '-')}</dd><dt>Tinggi</dt><dd>${b.height || 12} m (±${Math.max(1, Math.round((b.height || 12) / 3.2))} lantai)</dd>
        <dt>Status</dt><dd>${b.visited ? '✅ Sudah dikunjungi' : 'Belum dikunjungi'}</dd><dt>Catatan</dt><dd>${esc(b.note || '-')}</dd>
        <dt>Koordinat</dt><dd>${b.lat.toFixed(6)}, ${b.lng.toFixed(6)}</dd></dl>
        <div class="row gap"><button class="btn primary sm" data-bact="edit">✎ Ubah</button><button class="btn sm" data-bact="fly">🎯 Fokus</button><button class="btn danger sm" data-bact="del">🗑 Hapus</button></div></div>`;
    }
    const o = info.osm, saved = info.saved;
    const title = saved?.name || info.tempat?.n || info.names[0] || 'Bangunan tanpa nama';
    const loc = info.loc;
    return `<div class="d-head" style="--c:${saved?.color || '#ff006e'}"><span class="d-badge">🏢 Bangunan 3D</span><div class="d-title">${esc(title)}</div>
        <div class="crumbs">${crumbLinks(o.center[0], o.center[1])}</div></div>
      <div class="d-body">
        <dl class="kv">
          <dt>Tinggi</dt><dd>±${nf.format(o.height)} m${o.base ? ` (mulai ${o.base} m)` : ''}</dd>
          <dt>Perkiraan lantai</dt><dd>${o.levels}</dd>
          ${info.tempat ? `<dt>Data OSM</dt><dd><a data-place="${info.tempat.i}" style="cursor:pointer;color:#93c5fd">${catOf(info.tempat.c).icon} ${esc(info.tempat.n)}</a></dd>` : ''}
          ${info.names.length ? `<dt>Nama di sekitar</dt><dd>${info.names.slice(0, 5).map(esc).join(', ')}</dd>` : ''}
          ${info.road ? `<dt>Jalan terdekat</dt><dd>${esc(info.road.n)} <span class="muted">(perkiraan)</span></dd>` : ''}
          <dt>Lokasi</dt><dd>${esc(loc.kec ? locText(o.center[0], o.center[1]) : '-')}</dd>
          <dt>ID OSM</dt><dd>${o.id ?? '-'}</dd>
        </dl>
        ${saved ? `<div class="hint">Disimpan sebagai "${esc(saved.name)}" · ${esc(saved.type || '')} ${saved.visited ? '· ✅ dikunjungi' : ''}</div>` : ''}
        <div class="row gap wrap"><button class="btn primary sm" data-bact="name">✎ ${saved ? 'Ubah nama & warna' : 'Beri nama & warna bangunan ini'}</button>
          ${saved ? '<button class="btn danger sm" data-bact="unsave">Hapus tanda</button>' : ''}
          ${loc.rt ? `<button class="btn sm" data-goto="${loc.rt.id}">Buka ${esc(loc.rt.name)}</button>` : ''}</div>
      </div>`;
  }
  $('#detail-body').addEventListener('click', e => {
    const b = e.target.closest('[data-bact]');
    if (!b || !detailCtx || detailCtx.kind !== 'building') return;
    const info = detailCtx.info, act = b.dataset.bact;
    if (info.custom) {
      if (act === 'edit') buildingForm(info.custom);
      if (act === 'fly') M.flyToPoint(info.custom.lng, info.custom.lat, 18);
      if (act === 'del') confirmBox('Hapus bangunan?', esc(info.custom.name), 'Hapus', () => { S.state.buildings = S.state.buildings.filter(x => x.id !== info.custom.id); S.save({ type: 'building' }); M.refreshCustom(); closeDetail(); renderAlat(); });
      return;
    }
    const o = info.osm;
    if (act === 'name') buildingForm(info.saved || null, { lng: o.center[0], lat: o.center[1], footprint: o.footprint, fid: o.id, height: o.height, name: info.tempat?.n || info.names[0] || '' });
    if (act === 'unsave') { S.state.buildings = S.state.buildings.filter(x => x !== info.saved); S.save({ type: 'building' }); M.refreshCustom(); info.saved = null; renderDetail(); renderAlat(); }
  });

  function buildingForm(b, seed = {}) {
    const isNew = !b;
    b = b || { id: S.uid(), name: seed.name || '', type: 'Rumah warga', color: '#ff006e', height: seed.height ? Math.round(seed.height) : 8, size: 14, note: '', lng: seed.lng, lat: seed.lat, footprint: seed.footprint, fid: seed.fid };
    modal(`<h2>${isNew ? 'Tambah' : 'Ubah'} bangunan</h2><p class="muted small">${esc(locText(b.lng, b.lat))}</p>
      <div class="field"><label>Nama bangunan</label><input type="text" id="b-name" value="${esc(b.name)}" placeholder="mis. Rumah Pak RT 03, Warung Bu Siti"></div>
      <div class="field"><label>Jenis</label><select id="b-type">${BTYPES.map(t => `<option ${t === b.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="two"><div class="field"><label>Tinggi (meter)</label><input type="number" id="b-h" min="2" max="300" value="${b.height}"></div>
      ${b.footprint ? '' : `<div class="field"><label>Lebar denah (meter)</label><input type="number" id="b-size" min="4" max="200" value="${b.size || 14}"></div>`}</div>
      <div class="field"><label>Warna</label><div class="swatches" id="b-sw">${SWATCH.map(c => `<span class="sw ${c === b.color ? 'active' : ''}" data-c="${c}" style="background:${c}"></span>`).join('')}<input type="color" id="b-color" value="${b.color}"></div></div>
      <label class="switch"><input type="checkbox" id="b-visited" ${b.visited ? 'checked' : ''}><span></span>Sudah dikunjungi</label>
      <div class="field"><label>Catatan</label><textarea id="b-note">${esc(b.note)}</textarea></div>
      <div class="modal-actions"><button class="btn" data-x>Batal</button><button class="btn primary" data-ok>Simpan</button></div>`, c => {
      c.querySelector('#b-sw').onclick = e => { const s = e.target.closest('[data-c]'); if (s) { c.querySelector('#b-color').value = s.dataset.c; c.querySelectorAll('.sw').forEach(x => x.classList.toggle('active', x === s)); } };
      c.querySelector('[data-x]').onclick = closeModal;
      c.querySelector('#b-name').focus();
      c.querySelector('[data-ok]').onclick = () => {
        const name = c.querySelector('#b-name').value.trim();
        if (!name) { toast('Isi nama bangunan'); return; }
        Object.assign(b, { name, type: c.querySelector('#b-type').value, height: +c.querySelector('#b-h').value || 8, color: c.querySelector('#b-color').value,
          note: c.querySelector('#b-note').value, visited: c.querySelector('#b-visited').checked, kel: S.locate(b.lng, b.lat).kel?.id });
        if (c.querySelector('#b-size')) b.size = +c.querySelector('#b-size').value || 14;
        if (isNew) S.state.buildings.push(b);
        S.save({ type: 'building' }); M.refreshCustom(); M.clearBuildingSel(); closeModal(); renderAlat();
        openBuilding({ custom: b }); toast(`⭐ ${esc(name)} disimpan`);
      };
    });
  }

  // ---------- area gambar ----------
  function drawingForm(d, coords) {
    const isNew = !d;
    d = d || { id: S.uid(), name: '', color: '#ff006e', note: '', coords };
    modal(`<h2>${isNew ? 'Simpan' : 'Ubah'} area</h2>
      <div class="field"><label>Nama area</label><input type="text" id="d-name" value="${esc(d.name)}" placeholder="mis. Zona survei minggu 1"></div>
      <div class="field"><label>Warna</label><div class="swatches" id="d-sw">${SWATCH.map(c => `<span class="sw ${c === d.color ? 'active' : ''}" data-c="${c}" style="background:${c}"></span>`).join('')}<input type="color" id="d-color" value="${d.color}"></div></div>
      <div class="field"><label>Catatan</label><textarea id="d-note">${esc(d.note)}</textarea></div>
      <div class="modal-actions"><button class="btn" data-x>Batal</button><button class="btn primary" data-ok>Simpan</button></div>`, c => {
      c.querySelector('#d-sw').onclick = e => { const s = e.target.closest('[data-c]'); if (s) { c.querySelector('#d-color').value = s.dataset.c; c.querySelectorAll('.sw').forEach(x => x.classList.toggle('active', x === s)); } };
      c.querySelector('[data-x]').onclick = closeModal;
      c.querySelector('#d-name').focus();
      c.querySelector('[data-ok]').onclick = () => {
        Object.assign(d, { name: c.querySelector('#d-name').value.trim() || 'Area tanpa nama', color: c.querySelector('#d-color').value, note: c.querySelector('#d-note').value });
        if (isNew) S.state.drawings.push(d);
        S.save({ type: 'drawing' }); M.refreshCustom(); closeModal(); renderAlat(); openDrawing(d);
      };
    });
  }
  function openDrawing(d) { detailCtx = { kind: 'drawing', d }; renderDetail(); }
  function renderDrawing({ d }) {
    const geom = { type: 'Polygon', coordinates: [[...d.coords, d.coords[0]]] };
    const c = S.centroid(geom);
    return `<div class="d-head" style="--c:${d.color}"><span class="d-badge">✏️ Area saya</span><div class="d-title">${esc(d.name)}</div><div class="crumbs">${crumbLinks(c[0], c[1])}</div></div>
      <div class="d-body"><dl class="kv"><dt>Luas</dt><dd>${nf.format(geomArea(geom) * 100)} ha</dd><dt>Titik</dt><dd>${d.coords.length}</dd><dt>Catatan</dt><dd>${esc(d.note || '-')}</dd></dl>
      <div class="row gap"><button class="btn primary sm" data-dact="edit">✎ Ubah</button><button class="btn sm" data-dact="fly">🎯 Fokus</button><button class="btn danger sm" data-dact="del">🗑 Hapus</button></div></div>`;
  }
  $('#detail-body').addEventListener('click', e => {
    const b = e.target.closest('[data-dact]');
    if (!b || !detailCtx || detailCtx.kind !== 'drawing') return;
    const d = detailCtx.d;
    if (b.dataset.dact === 'edit') drawingForm(d);
    if (b.dataset.dact === 'fly') flyToDrawing(d);
    if (b.dataset.dact === 'del') confirmBox('Hapus area?', esc(d.name), 'Hapus', () => { S.state.drawings = S.state.drawings.filter(x => x.id !== d.id); S.save({ type: 'drawing' }); M.refreshCustom(); closeDetail(); renderAlat(); });
  });
  function flyToDrawing(d) {
    const xs = d.coords.map(c => c[0]), ys = d.coords.map(c => c[1]);
    M.map.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 120, pitch: 50, duration: 1800 });
  }

  // ---------- mode UI ----------
  function setModeUI(m) {
    const bar = $('#modebar');
    $('#btn-draw-undo').disabled = $('#btn-draw-done').disabled = m !== 'draw';
    $('#sb-mode').textContent = m === 'draw' ? '✏️ Mode gambar area' : m === 'addBuilding' ? '🏠 Mode tambah bangunan' : '';
    if (m === 'select') { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    bar.innerHTML = m === 'draw'
      ? `✏️ Klik peta untuk menambah titik area <button class="btn sm" data-m="undo">↶</button><button class="btn sm" data-m="done">✔ Selesai</button><button class="btn sm" data-m="cancel">✕</button>`
      : m === 'addReport' ? `📍 Klik lokasi yang ingin ditandai <button class="btn sm" data-m="cancel">✕ Batal</button>`
      : `🏠 Klik lokasi di peta untuk menaruh bangunan <button class="btn sm" data-m="cancel">✕ Batal</button>`;
  }
  $('#modebar').addEventListener('click', e => {
    const b = e.target.closest('[data-m]'); if (!b) return;
    if (b.dataset.m === 'undo') M.undoDrawPoint();
    if (b.dataset.m === 'done') M.finishDraw();
    if (b.dataset.m === 'cancel') M.setMode('select');
  });
  $('#btn-draw').onclick = () => { M.setMode('draw'); toast('Klik di peta untuk mulai menggambar'); };
  $('#btn-draw-undo').onclick = () => M.undoDrawPoint();
  $('#btn-draw-done').onclick = () => M.finishDraw();
  $('#btn-add-building').onclick = $('#btn-add-building2').onclick = () => { M.setMode('addBuilding'); if (M.map.getZoom() < 15) toast('Tips: perbesar peta agar penempatan lebih tepat'); };

  // ---------- tab Bangunan/Tempat ----------
  const katOff = S.state.settings.kategori;
  function renderKategoriChips() {
    const counts = {};
    S.TEMPAT.forEach(p => counts[p.c] = (counts[p.c] || 0) + 1);
    $('#kategori').innerHTML = Object.entries(S.KATEGORI).filter(([k]) => counts[k]).map(([k, v]) =>
      `<span class="chip ${katOff[k] === false ? 'off' : ''}" data-kat="${k}" title="Klik untuk tampil/sembunyi di peta"><i style="background:${v.color}"></i>${v.icon} ${v.label} <span class="muted">${counts[k]}</span></span>`).join('')
      + `<span class="chip" data-kat="__all">Semua</span><span class="chip" data-kat="__none">Kosongkan</span>`;
  }
  $('#kategori').addEventListener('click', e => {
    const c = e.target.closest('[data-kat]'); if (!c) return;
    const k = c.dataset.kat;
    if (k === '__all') Object.keys(S.KATEGORI).forEach(x => delete katOff[x]);
    else if (k === '__none') Object.keys(S.KATEGORI).forEach(x => katOff[x] = false);
    else if (katOff[k] === false) delete katOff[k]; else katOff[k] = false;
    S.save({ type: 'settings' }); M.refreshTempat(); renderKategoriChips(); renderTempat();
  });
  let tempatLimit = 150;
  ['#tempat-filter', '#tempat-kec'].forEach(s => $(s).addEventListener('input', () => { tempatLimit = 150; renderTempat(); }));
  function renderTempat() {
    const q = $('#tempat-filter').value.trim().toLowerCase(), kec = $('#tempat-kec').value;
    let items = S.TEMPAT.filter(p => katOff[p.c] !== false && (!q || p.n.toLowerCase().includes(q) || (p.a || '').toLowerCase().includes(q)) && (!kec || p.k.startsWith(kec + '-')));
    items.sort((a, b) => (catOf(b.c).major - catOf(a.c).major) || a.n.localeCompare(b.n));
    $('#tempat-summary').textContent = `${items.length.toLocaleString('id-ID')} bangunan/tempat bernama ditemukan`;
    $('#tempat-list').innerHTML = items.slice(0, tempatLimit).map(placeRow).join('') + (items.length > tempatLimit ? `<div class="more"><button class="btn sm" id="tempat-more">Tampilkan lebih banyak</button></div>` : '');
  }
  $('#tempat-list').addEventListener('click', e => {
    if (e.target.id === 'tempat-more') { tempatLimit += 300; renderTempat(); return; }
    const li = e.target.closest('[data-place]'); if (!li) return;
    const p = S.TEMPAT[+li.dataset.place]; openPlace(p); M.flyToPoint(p.x, p.y, 17.2, p.n);
  });

  // ---------- tab Jalan ----------
  const tipeSel = $('#jalan-tipe');
  Object.entries(S.HIGHWAY).forEach(([k, v]) => tipeSel.insertAdjacentHTML('beforeend', `<option value="${k}">${v}</option>`));
  S.list.kec.forEach(k => ['#tempat-kec', '#jalan-kec'].forEach(s => $(s).insertAdjacentHTML('beforeend', `<option value="${k.id}">Kec. ${esc(k.name)}</option>`)));
  let jalanLimit = 150;
  ['#jalan-filter', '#jalan-kec', '#jalan-tipe'].forEach(s => $(s).addEventListener('input', () => { jalanLimit = 150; renderJalan(); }));
  function renderJalan() {
    const q = $('#jalan-filter').value.trim().toLowerCase(), kec = $('#jalan-kec').value, tp = $('#jalan-tipe').value;
    const rank = Object.keys(S.HIGHWAY);
    const items = S.JALAN.filter(r => (!q || r.n.toLowerCase().includes(q)) && (!kec || r.k.startsWith(kec + '-')) && (!tp || r.h === tp))
      .sort((a, b) => rank.indexOf(a.h) - rank.indexOf(b.h) || a.n.localeCompare(b.n));
    const uniq = new Set(items.map(r => r.n)).size;
    $('#jalan-summary').textContent = `${uniq.toLocaleString('id-ID')} nama jalan (${items.length.toLocaleString('id-ID')} ruas per kelurahan)`;
    $('#jalan-list').innerHTML = items.slice(0, jalanLimit).map(roadRow).join('') + (items.length > jalanLimit ? `<div class="more"><button class="btn sm" id="jalan-more">Tampilkan lebih banyak</button></div>` : '');
  }
  $('#jalan-list').addEventListener('click', e => {
    if (e.target.id === 'jalan-more') { jalanLimit += 300; renderJalan(); return; }
    const li = e.target.closest('[data-road]'); if (!li) return;
    const r = S.JALAN[+li.dataset.road]; M.flyToPoint(r.x, r.y, 17, r.n);
    const loc = S.byId[r.k]; toast(`🛣️ <b>${esc(r.n)}</b> · ${S.HIGHWAY[r.h] || ''} · Kel. ${esc(loc.name)}`);
  });

  // ---------- tab Progres ----------
  function ring(v, color) {
    const R = 46, C = 2 * Math.PI * R;
    return `<svg class="ring" viewBox="0 0 110 110"><circle cx="55" cy="55" r="${R}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="11"/>
      <circle cx="55" cy="55" r="${R}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${C * v} ${C}" transform="rotate(-90 55 55)" style="transition:stroke-dasharray .8s"/>
      <text x="55" y="61" text-anchor="middle" fill="#fff" font-size="20" font-weight="700">${pct(v)}</text></svg>`;
  }
  function renderStats() {
    const pr = S.progress(null), ws = S.wargaStats(null);
    const regs = Object.entries(S.state.regions);
    const visits = regs.reduce((a, [, r]) => a + (r.kunjungan ? r.kunjungan.length : 0), 0);
    const placesVisited = Object.values(S.state.places || {}).filter(v => v.visited).length;
    const byLevel = { kec: 0, kel: 0, rw: 0, rt: 0 };
    regs.forEach(([id, r]) => { if (r.status != null && S.byId[id]) byLevel[S.byId[id].level]++; });
    const recent = regs.filter(([id, r]) => r.updated && S.byId[id]).sort((a, b) => b[1].updated.localeCompare(a[1].updated)).slice(0, 12);
    $('#stats').innerHTML = `
      <h3>Progres jelajah Kota Semarang</h3>
      <div class="ring-wrap">${ring(pr.explored, '#2ec4a6')}<div class="ring-txt"><b>${(pr.counts[3] + pr.counts[4]).toLocaleString('id-ID')} / ${pr.total.toLocaleString('id-ID')}</b>RT sudah dijelajahi<br>
        <span class="muted small">${pct(pr.touched)} tersentuh · ${pct(pr.mapped)} dipetakan lengkap</span></div></div>
      ${progressBar(pr)}
      <div class="stat-grid">
        <div class="stat"><b>${ws.total}</b><small>Warga dicatat</small></div>
        <div class="stat"><b style="color:#10b981">${ws.hafal}</b><small>Hafal dengan kita</small></div>
        <div class="stat"><b style="color:#fbbf24">${ws.kenal}</b><small>Kenal</small></div>
        <div class="stat"><b>${visits}</b><small>Kunjungan</small></div>
        <div class="stat"><b>${S.state.buildings.length}</b><small>Bangunan saya</small></div>
        <div class="stat"><b>${placesVisited}</b><small>Tempat dikunjungi</small></div>
      </div>
      <div class="muted small">Ditandai langsung: ${byLevel.kec} kecamatan · ${byLevel.kel} kelurahan · ${byLevel.rw} RW · ${byLevel.rt} RT · Rata-rata keakraban: <b>${pr.akrabCoverage ? S.AKRAB[Math.round(pr.akrab)].label : '—'}</b></div>
      <h3>Per kecamatan</h3>
      ${S.list.kec.map(k => { const p = S.progress(k); return `<div class="kec-bar" data-goto="${k.id}"><span class="dot" style="background:${k.props.color}"></span><span>${esc(k.name)}</span>
        <div class="bar">${S.STATUS.slice(1).reverse().map(s => `<span style="width:${p.counts[s.v] / p.total * 100}%;background:${s.color}"></span>`).join('')}</div><em>${pct(p.explored)}</em></div>`; }).join('')}
      <h3>Aktivitas terbaru</h3>
      ${recent.length ? `<div class="list">${recent.map(([id, r]) => { const n = S.byId[id], st = r.status != null ? S.STATUS[r.status] : null; return `<div class="li" data-goto="${id}"><div class="li-ico" style="background:${st ? st.color : '#ffffff14'}">${st ? '' : '📝'}</div>
        <div class="li-main"><b>${esc(S.fullName(n))}</b><small>${st ? st.label : 'Catatan'} · ${new Date(r.updated).toLocaleString('id-ID')}${r.warga && r.warga.length ? ` · 👥 ${r.warga.length}` : ''}</small></div></div>`; }).join('')}</div>` : '<p class="hint">Belum ada aktivitas. Klik wilayah di peta, lalu tandai status jelajah & keakraban warganya.</p>'}`;
  }

  // ---------- tab Alat ----------
  function renderAlat() {
    $('#drawing-list').innerHTML = S.state.drawings.map(d => `<div class="li" data-draw="${d.id}"><div class="li-ico" style="background:${d.color}"></div><div class="li-main"><b>${esc(d.name)}</b><small>${esc(d.note || d.coords.length + ' titik')}</small></div></div>`).join('') || '<p class="hint">Belum ada area.</p>';
    $('#building-list').innerHTML = S.state.buildings.map(b => `<div class="li" data-bld="${b.id}"><div class="li-ico" style="background:${b.color}">⭐</div><div class="li-main"><b>${esc(b.name)}</b><small>${esc(b.type || '')} · ${esc(locText(b.lng, b.lat))}</small></div>${b.visited ? '✅' : ''}</div>`).join('') || '<p class="hint">Belum ada bangunan.</p>';
  }
  $('#drawing-list').addEventListener('click', e => { const li = e.target.closest('[data-draw]'); if (!li) return; const d = S.state.drawings.find(x => x.id === li.dataset.draw); openDrawing(d); flyToDrawing(d); });
  $('#building-list').addEventListener('click', e => { const li = e.target.closest('[data-bld]'); if (!li) return; const b = S.state.buildings.find(x => x.id === li.dataset.bld); openBuilding({ custom: b }); M.flyToPoint(b.lng, b.lat, 18); });

  $('#btn-export').onclick = () => { download(`peta-semarang-jelajah-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(S.state, null, 2), 'application/json'); toast('File JSON diunduh ✓'); };
  $('#file-import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (!obj || typeof obj !== 'object' || !obj.regions) throw new Error('format tidak dikenal');
      S.setState(obj); applySettingsUI(); M.refreshCustom(); M.refreshTempat(); M.refreshLaporan(); M.setSafety(S.state.settings.safety); refreshAll(); toast('Data berhasil diimpor ✓');
    } catch (err) { toast('Gagal impor: ' + esc(err.message)); }
    e.target.value = '';
  };
  $('#btn-csv').onclick = () => {
    const head = ['id', 'level', 'nama', 'rw', 'kelurahan', 'kecamatan', 'status', 'keakraban', 'warna', 'ketua', 'kontak', 'tanggal_kunjungan', 'jumlah_warga', 'warga_hafal', 'jumlah_kunjungan', 'keamanan', 'ekonomi', 'sosial', 'waktu_rawan', 'catatan'];
    const rows = Object.entries(S.state.regions).filter(([id]) => S.byId[id]).map(([id, r]) => {
      const n = S.byId[id], a = S.ancestors(n);
      const get = lv => (a.find(x => x.level === lv) || {}).name || '';
      return [id, S.LEVEL_NAME[n.level], n.name, get('rw'), get('kel'), get('kec'), r.status != null ? S.STATUS[r.status].label : '', r.akrab != null ? S.AKRAB[r.akrab].label : '',
        r.color || '', r.ketua || '', r.kontak || '', r.tanggal || '', (r.warga || []).length, (r.warga || []).filter(w => w.status === 'hafal').length, (r.kunjungan || []).length,
        r.keamanan != null ? S.KEAMANAN[r.keamanan - 1].label : '', r.ekonomi != null ? S.EKONOMI[r.ekonomi - 1].label : '', r.sosial != null ? S.SOSIAL[r.sosial - 1].label : '', r.rawanWaktu || '', (r.note || '').replace(/\n/g, ' ')];
    });
    const csv = [head, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    download(`peta-semarang-jelajah-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + csv, 'text/csv'); toast('File CSV diunduh ✓');
  };
  $('#btn-reset').onclick = () => confirmBox('Hapus semua data saya?', 'Semua status jelajah, warga, kunjungan, warna, bangunan &amp; area buatan Anda akan dihapus dari browser ini. Ekspor JSON dulu jika ingin cadangan.', 'Hapus semua', () => {
    S.reset(); applySettingsUI(); M.refreshCustom(); M.refreshTempat(); M.refreshLaporan(); M.setSafety(false); refreshAll(); closeDetail(); toast('Semua data dihapus');
  });

  // ---------- tab Setelan ----------
  $('#style-list').innerHTML = Object.entries(M.STYLES).map(([k, v]) => `<label><input type="radio" name="style" value="${k}"> ${v.label}</label>`).join('');
  $('#style-list').addEventListener('change', e => { M.setBaseStyle(e.target.value); toast('Mengganti peta dasar…', 1500); });
  $('#set-buildings').onchange = e => M.setBuildings(e.target.checked);
  $('#set-lite').onchange = e => { M.setLite(e.target.checked); syncButtons(); toast(e.target.checked ? '⚡ Mode ringan aktif' : 'Mode penuh aktif — muat ulang halaman untuk antialias'); };
  $('#set-terrain').onchange = e => { M.setTerrain(e.target.checked); syncButtons(); };
  $('#set-extrude').onchange = e => { M.setExtrude(e.target.checked); syncButtons(); };
  $('#set-extrude-by').onchange = e => { S.state.settings.extrudeBy = e.target.value; S.save({ type: 'settings' }); M.refreshColors(); if (!S.state.settings.extrude) { M.setExtrude(true); syncButtons(); } };
  $('#set-rotate').onchange = e => { e.target.checked ? M.startRotate() : M.stopRotate(); S.state.settings.autoRotate = e.target.checked; S.save({ type: 'settings' }); syncButtons(); };
  $('#set-opacity').oninput = e => M.setFillOpacity(+e.target.value);
  $$('[data-label]').forEach(i => i.onchange = () => M.setLabel(i.dataset.label, i.checked));
  $$('[data-line]').forEach(i => i.onchange = () => M.setLine(i.dataset.line, i.checked));
  function applySettingsUI() {
    const st = S.state.settings;
    const radio = $(`#style-list input[value="${st.style}"]`); if (radio) radio.checked = true;
    $('#set-buildings').checked = st.buildings3d; $('#set-lite').checked = st.lite; $('#set-extrude-by').value = st.extrudeBy; $('#set-opacity').value = st.fillOpacity;
    $$('[data-label]').forEach(i => i.checked = st.labels[i.dataset.label]);
    $$('[data-line]').forEach(i => i.checked = st.lines[i.dataset.line]);
    $$('#colormode button').forEach(b => b.classList.toggle('active', b.dataset.mode === st.colorMode));
    syncButtons();
  }

  // ---------- pencarian global ----------
  const sInput = $('#search'), sRes = $('#search-results');
  let sItems = [], sIdx = 0;
  sInput.addEventListener('input', doSearch);
  sInput.addEventListener('focus', () => sInput.value && doSearch());
  sInput.addEventListener('keydown', e => {
    if (sRes.classList.contains('hidden')) return;
    if (e.key === 'ArrowDown') { sIdx = Math.min(sItems.length - 1, sIdx + 1); markActive(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sIdx = Math.max(0, sIdx - 1); markActive(); e.preventDefault(); }
    if (e.key === 'Enter' && sItems[sIdx]) { pick(sItems[sIdx]); }
    if (e.key === 'Escape') sRes.classList.add('hidden');
  });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) sRes.classList.add('hidden'); });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); sInput.focus(); } });
  function markActive() { $$('.dd-item', sRes).forEach((x, i) => x.classList.toggle('active', i === sIdx)); const a = $('.dd-item.active', sRes); a && a.scrollIntoView({ block: 'nearest' }); }
  function doSearch() {
    const raw = sInput.value.trim().toLowerCase();
    if (raw.length < 2) { sRes.classList.add('hidden'); return; }
    const groups = [];
    // pola "rt 3 rw 2 nama"
    const mRt = raw.match(/\brt\.?\s*0*(\d+)/), mRw = raw.match(/\brw\.?\s*0*(\d+)/);
    const rest = raw.replace(/\b(rt|rw)\.?\s*\d+/g, '').replace(/\b(kel(urahan)?|kec(amatan)?)\.?\b/g, '').trim();
    const nameMatch = n => !rest || n.toLowerCase().includes(rest);
    const g1 = S.list.kec.filter(n => nameMatch(n.name) && !mRt && !mRw).slice(0, 5).map(n => ({ type: 'node', n, ico: '🧭', t: 'Kec. ' + n.name, s: `${n.props.nkel} kelurahan · ${n.props.nrt} RT` }));
    const g2 = S.list.kel.filter(n => nameMatch(n.name) && !mRt && !mRw).slice(0, 8).map(n => ({ type: 'node', n, ico: '🏘️', t: 'Kel. ' + n.name, s: 'Kec. ' + n.parent.name }));
    let g3 = [];
    if (mRt || mRw) {
      const kels = S.list.kel.filter(k => nameMatch(k.name) || (rest && nameMatch(k.parent.name)));
      for (const k of kels) for (const rw of k.children) {
        if (mRw && +rw.name.slice(3) !== +mRw[1]) continue;
        if (mRt) { for (const rt of rw.children) if (+rt.name.slice(3) === +mRt[1]) g3.push({ type: 'node', n: rt, ico: '🏠', t: `${rt.name} / ${rw.name}`, s: `Kel. ${k.name}, Kec. ${k.parent.name}` }); }
        else g3.push({ type: 'node', n: rw, ico: '🏡', t: rw.name, s: `Kel. ${k.name}, Kec. ${k.parent.name}` });
        if (g3.length >= 12) break;
      }
      g3 = g3.slice(0, 12);
    }
    const g4 = S.TEMPAT.filter(p => p.n.toLowerCase().includes(raw)).sort((a, b) => (catOf(b.c).major - catOf(a.c).major) || a.n.length - b.n.length).slice(0, 8)
      .map(p => ({ type: 'place', p, ico: catOf(p.c).icon, t: p.n, s: `${catOf(p.c).label} · Kel. ${S.byId[p.k].name}` }));
    const seen = new Set();
    const g5 = S.JALAN.filter(r => r.n.toLowerCase().includes(raw) && !seen.has(r.n + r.k) && seen.add(r.n + r.k)).sort((a, b) => a.n.length - b.n.length).slice(0, 8)
      .map(r => ({ type: 'road', r, ico: '🛣️', t: r.n, s: `${S.HIGHWAY[r.h] || ''} · Kel. ${S.byId[r.k].name}` }));
    const own = S.state.buildings.filter(b => b.name.toLowerCase().includes(raw)).slice(0, 5).map(b => ({ type: 'bld', b, ico: '⭐', t: b.name, s: 'Bangunan saya · ' + (b.type || '') }));
    const wargaHits = [];
    for (const [id, r] of Object.entries(S.state.regions)) for (const w of r.warga || []) if (w.nama.toLowerCase().includes(raw) && S.byId[id]) wargaHits.push({ type: 'warga', n: S.byId[id], ico: '👤', t: w.nama, s: `${w.peran || 'Warga'} · ${S.fullName(S.byId[id])}` });
    [['Kecamatan', g1], ['Kelurahan', g2], ['RW / RT', g3], ['Warga saya', wargaHits.slice(0, 6)], ['Bangunan saya', own], ['Bangunan & tempat', g4], ['Jalan', g5]].forEach(([t, g]) => g.length && groups.push([t, g]));
    sItems = groups.flatMap(g => g[1]); sIdx = 0;
    if (!sItems.length) { sRes.innerHTML = '<div class="dd-group">Tidak ditemukan</div>'; sRes.classList.remove('hidden'); return; }
    let k = 0;
    sRes.innerHTML = groups.map(([t, g]) => `<div class="dd-group">${t}</div>` + g.map(it => `<div class="dd-item" data-k="${k++}"><span class="dd-ico">${it.ico}</span><div>${esc(it.t)}<small>${esc(it.s)}</small></div></div>`).join('')).join('');
    sRes.classList.remove('hidden'); markActive();
  }
  sRes.addEventListener('click', e => { const it = e.target.closest('[data-k]'); if (it) pick(sItems[+it.dataset.k]); });
  function pick(it) {
    sRes.classList.add('hidden'); sInput.blur();
    if (it.type === 'node') M.select(it.n, true);
    else if (it.type === 'warga') { M.select(it.n, true); detailTab = 'warga'; renderDetail(); }
    else if (it.type === 'place') { openPlace(it.p); M.flyToPoint(it.p.x, it.p.y, 17.2, it.p.n); }
    else if (it.type === 'road') { M.flyToPoint(it.r.x, it.r.y, 17, it.r.n); toast(`🛣️ <b>${esc(it.r.n)}</b> · Kel. ${esc(S.byId[it.r.k].name)}`); }
    else if (it.type === 'bld') { openBuilding({ custom: it.b }); M.flyToPoint(it.b.lng, it.b.lat, 18); }
  }

  // ---------- tab Keamanan ----------
  const lapOff = S.state.settings.laporanOff || (S.state.settings.laporanOff = {});
  $('#safety-on').onchange = e => { M.setSafety(e.target.checked); if (e.target.checked && !S.state.laporan.length) toast('Lapisan aktif. Tandai lokasi rawan lewat tombol 📍'); };
  $('#safety-heat').onchange = e => M.setSafety(S.state.settings.safety, { safetyHeat: e.target.checked });
  $('#safety-police').onchange = e => M.setSafety(S.state.settings.safety, { safetyPolice: e.target.checked });
  $$('#safetymode button').forEach(b => b.onclick = () => {
    const m = S.state.settings.colorMode === b.dataset.mode ? 'wilayah' : b.dataset.mode;
    setColorMode(m);
    if (m !== 'wilayah' && !Object.values(S.state.regions).some(r => r[m] != null)) toast('Belum ada penilaian. Klik wilayah → tab Jelajah → isi skala 1–5.', 4000);
  });
  $('#btn-add-report').onclick = () => { if (!S.state.settings.safety) { M.setSafety(true); $('#safety-on').checked = true; } M.setMode('addReport'); };
  $('#laporan-kat').addEventListener('click', e => {
    const c = e.target.closest('[data-lk]'); if (!c) return;
    lapOff[c.dataset.lk] ? delete lapOff[c.dataset.lk] : (lapOff[c.dataset.lk] = true);
    S.save({ type: 'settings' }); M.refreshLaporan(); renderAman();
  });
  const beritaOff = S.state.settings.beritaOff || (S.state.settings.beritaOff = {});
  $('#berita-on').onchange = e => M.setBerita(e.target.checked);
  $('#berita-tahun').onchange = e => { S.state.settings.beritaTahun = e.target.value; S.save({ type: 'settings' }); M.refreshBerita(); renderAman(); };
  $('#btn-mode-berita').onclick = () => setColorMode(S.state.settings.colorMode === 'berita' ? 'wilayah' : 'berita');
  $('#berita-kat').addEventListener('click', e => {
    const c = e.target.closest('[data-bk]'); if (!c) return;
    beritaOff[c.dataset.bk] ? delete beritaOff[c.dataset.bk] : (beritaOff[c.dataset.bk] = true);
    S.save({ type: 'settings' }); M.refreshBerita(); renderAman();
  });
  $('#berita-list').addEventListener('click', e => { if (e.target.closest('a[href]')) return; const r = e.target.closest('[data-berita]'); if (r) openBeritaPopup(S.BERITA[+r.dataset.berita]); });
  const LIVE = [['🚨 Begal/jambret', 'begal OR jambret Semarang'], ['💊 Narkoba', 'narkoba Semarang'], ['💥 Tawuran', 'tawuran Semarang'], ['⚠️ Preman', 'preman Semarang'],
    ['🎲 Judi', 'judi Semarang'], ['🚫 Prostitusi', 'prostitusi Semarang'], ['🌊 Banjir/rob', 'banjir rob Semarang'], ['🎉 Event', 'event festival Semarang'], ['💰 UMKM', 'UMKM Semarang']];
  $('#berita-live').innerHTML = LIVE.map(([l, q]) => `<a class="chip" target="_blank" rel="noopener" href="https://news.google.com/search?q=${encodeURIComponent(q + ' when:30d')}&hl=id&gl=ID&ceid=ID:id">${l}</a>`).join('');
  $('#berita-rekap').innerHTML = S.BERITA_REKAP.map(r => { const m = S.media(r.url); return `<a class="li" href="${esc(r.url)}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit"><div class="li-ico" style="background:${m.color}">📊</div><div class="li-main"><b>${esc(r.judul)}</b><small>${esc(m.nama)} · ${esc(r.tanggal)}</small></div></a>`; }).join('');
  function renderAman() {
    const st = S.state.settings;
    $('#berita-on').checked = st.berita; $('#berita-tahun').value = st.beritaTahun || '';
    const bc = {}; S.BERITA.forEach(b => bc[b.kat] = (bc[b.kat] || 0) + 1);
    $('#berita-kat').innerHTML = Object.entries(S.BERITA_KAT).filter(([k]) => bc[k]).map(([k, v]) => `<span class="chip ${beritaOff[k] ? 'off' : ''}" data-bk="${k}"><i style="background:${v.color}"></i>${v.icon} ${v.label} <b>${bc[k]}</b></span>`).join('');
    const shown = S.BERITA.filter(b => !beritaOff[b.kat] && (!st.beritaTahun || b.tanggal.startsWith(st.beritaTahun))).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    $('#berita-summary').textContent = `${shown.length} kejadian · ${shown.reduce((a, b) => a + b.sumber.length, 0)} artikel dari ${new Set(shown.flatMap(b => b.sumber.map(x => S.media(x.url).nama))).size} media · dikumpulkan ${S.BERITA_UPDATE}`;
    $('#berita-list').innerHTML = shown.map(b => beritaRow(b, false)).join('');
    $('#safety-on').checked = st.safety; $('#safety-heat').checked = st.safetyHeat; $('#safety-police').checked = st.safetyPolice;
    $$('#safetymode button').forEach(b => b.classList.toggle('active', b.dataset.mode === st.colorMode));
    const L = S.state.laporan || [];
    const cnt = {}; L.forEach(l => cnt[l.kat] = (cnt[l.kat] || 0) + 1);
    $('#laporan-kat').innerHTML = Object.entries(S.LAPORAN).map(([k, v]) => `<span class="chip ${lapOff[k] ? 'off' : ''}" data-lk="${k}"><i style="background:${v.color}"></i>${v.icon} ${v.label}${cnt[k] ? ` <b>${cnt[k]}</b>` : ''}</span>`).join('');
    $('#laporan-summary').textContent = `${L.length} penanda · ${S.TEMPAT.filter(p => p.s === 'police').length} kantor/pos polisi dari OSM`;
    $('#laporan-list').innerHTML = L.slice().sort((a, b) => (b.tingkat - a.tingkat) || (b.tanggal || '').localeCompare(a.tanggal || '')).map(l => {
      const k = S.LAPORAN[l.kat] || S.LAPORAN.lainnya;
      return `<div class="li" data-lap="${l.id}"><div class="li-ico" style="background:${k.color}">${k.icon}</div><div class="li-main"><b>${esc(l.judul || k.label)}</b>
        <small>${k.label} · ${S.TINGKAT[l.tingkat]} · ${esc(locText(l.lng, l.lat))}</small></div></div>`;
    }).join('') || '<p class="hint">Belum ada penanda.</p>';
    const rawan = Object.entries(S.state.regions).filter(([id, r]) => r.keamanan != null && r.keamanan <= 2 && S.byId[id]).sort((a, b) => a[1].keamanan - b[1].keamanan);
    $('#rawan-list').innerHTML = rawan.map(([id, r]) => { const s = S.KEAMANAN[r.keamanan - 1]; return `<div class="li" data-goto="${id}"><div class="li-ico" style="background:${s.color}">⚠️</div>
      <div class="li-main"><b>${esc(S.fullName(S.byId[id]))}</b><small>${s.label}${r.rawanWaktu ? ' · ' + esc(r.rawanWaktu) : ''}</small></div></div>`; }).join('') || '<p class="hint">Belum ada wilayah yang dinilai rawan (skala 1–2).</p>';
  }
  $('#laporan-list').addEventListener('click', e => { const li = e.target.closest('[data-lap]'); if (!li) return; const l = S.state.laporan.find(x => x.id === li.dataset.lap); openLaporan(l); M.flyToPoint(l.lng, l.lat, 17); });

  function laporanForm(l, seed = {}) {
    const isNew = !l;
    l = l || { id: S.uid(), kat: 'kriminal', tingkat: 2, judul: '', catatan: '', waktu: '', sumber: '', radius: 150, tanggal: new Date().toISOString().slice(0, 10), lng: seed.lng, lat: seed.lat };
    modal(`<h2>${isNew ? 'Tandai' : 'Ubah'} lokasi</h2><p class="muted small">${esc(locText(l.lng, l.lat))}</p>
      <div class="field"><label>Kategori</label><select id="l-kat">${Object.entries(S.LAPORAN).map(([k, v]) => `<option value="${k}" ${k === l.kat ? 'selected' : ''}>${v.icon} ${v.label}</option>`).join('')}</select></div>
      <div class="field"><label>Judul singkat</label><input type="text" id="l-judul" value="${esc(l.judul)}" placeholder="mis. Jalan sepi tanpa lampu, sering jambret"></div>
      <div class="field"><label>Tingkat kerawanan</label><div class="tingkat" id="l-tk">${[1, 2, 3].map(t => `<button class="btn sm ${t === l.tingkat ? 'primary' : ''}" data-t="${t}">${S.TINGKAT[t]}</button>`).join('')}</div></div>
      <div class="two"><div class="field"><label>Radius area (meter)</label><input type="number" id="l-rad" min="20" max="2000" step="10" value="${l.radius}"></div>
      <div class="field"><label>Tanggal</label><input type="date" id="l-tgl" value="${esc(l.tanggal)}"></div></div>
      <div class="field"><label>Waktu rawan</label><input type="text" id="l-waktu" value="${esc(l.waktu)}" placeholder="mis. malam hari, 22.00–03.00"></div>
      <div class="field"><label>Sumber informasi</label><input type="text" id="l-sumber" value="${esc(l.sumber)}" placeholder="Pengamatan sendiri / cerita warga / link berita"></div>
      <div class="field"><label>Catatan</label><textarea id="l-cat" placeholder="Tulis kondisi tempatnya. Jangan tulis nama orang tanpa bukti.">${esc(l.catatan)}</textarea></div>
      <div class="modal-actions"><button class="btn" data-x>Batal</button><button class="btn primary" data-ok>Simpan</button></div>`, c => {
      let tk = l.tingkat;
      c.querySelector('#l-tk').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; tk = +b.dataset.t; c.querySelectorAll('#l-tk button').forEach(x => x.classList.toggle('primary', x === b)); };
      c.querySelector('[data-x]').onclick = closeModal;
      c.querySelector('[data-ok]').onclick = () => {
        Object.assign(l, { kat: c.querySelector('#l-kat').value, judul: c.querySelector('#l-judul').value.trim(), tingkat: tk, radius: +c.querySelector('#l-rad').value || 150,
          tanggal: c.querySelector('#l-tgl').value, waktu: c.querySelector('#l-waktu').value.trim(), sumber: c.querySelector('#l-sumber').value.trim(), catatan: c.querySelector('#l-cat').value, diubah: new Date().toISOString() });
        if (isNew) S.state.laporan.push(l);
        S.save({ type: 'laporan' }); M.refreshLaporan(); closeModal(); renderAman(); openLaporan(l); toast('Penanda disimpan ✓');
      };
    });
  }
  function openLaporan(l) { detailCtx = { kind: 'laporan', l }; M.showPlace({ x: l.lng, y: l.lat, n: l.judul || '' }); renderDetail(); }
  function renderLaporan({ l }) {
    const k = S.LAPORAN[l.kat] || S.LAPORAN.lainnya;
    return `<div class="d-head" style="--c:${k.color}"><span class="d-badge">${k.icon} ${k.label}</span><div class="d-title">${esc(l.judul || k.label)}</div><div class="crumbs">${crumbLinks(l.lng, l.lat)}</div></div>
      <div class="d-body"><dl class="kv"><dt>Tingkat</dt><dd>${S.TINGKAT[l.tingkat]}</dd><dt>Radius</dt><dd>${l.radius} m</dd>
      <dt>Waktu rawan</dt><dd>${esc(l.waktu || '-')}</dd><dt>Sumber</dt><dd>${esc(l.sumber || '-')}</dd><dt>Tanggal</dt><dd>${esc(l.tanggal || '-')}</dd>
      <dt>Catatan</dt><dd>${esc(l.catatan || '-')}</dd><dt>Koordinat</dt><dd>${l.lat.toFixed(6)}, ${l.lng.toFixed(6)}</dd></dl>
      <div class="row gap"><button class="btn primary sm" data-lact="edit">✎ Ubah</button><button class="btn sm" data-lact="fly">🎯 Fokus</button><button class="btn danger sm" data-lact="del">🗑 Hapus</button></div></div>`;
  }
  $('#detail-body').addEventListener('click', e => {
    const b = e.target.closest('[data-lact]');
    if (!b || !detailCtx || detailCtx.kind !== 'laporan') return;
    const l = detailCtx.l;
    if (b.dataset.lact === 'edit') laporanForm(l);
    if (b.dataset.lact === 'fly') M.flyToPoint(l.lng, l.lat, 17);
    if (b.dataset.lact === 'del') confirmBox('Hapus penanda?', esc(l.judul || ''), 'Hapus', () => { S.state.laporan = S.state.laporan.filter(x => x.id !== l.id); S.save({ type: 'laporan' }); M.refreshLaporan(); closeDetail(); renderAman(); });
  });

  // ---------- sinkronisasi ----------
  function refreshAll() {
    M.refreshColors(); renderTree(); renderLegend();
    if ($('#pane-jelajah').classList.contains('active')) renderStats();
    if ($('#pane-aman').classList.contains('active')) renderAman();
  }
  let chTimer = null;
  S.onChange(reason => {
    if (reason && reason.type === 'settings') return;
    clearTimeout(chTimer); chTimer = setTimeout(refreshAll, 120);
  });

  applySettingsUI();
  renderKategoriChips();
  renderTree();
  renderLegend();
  renderAlat();
  // jaga-jaga bila peta dasar gagal dimuat (offline)
  setTimeout(() => { if (!$('#loader').classList.contains('done')) { $('#loader-msg').textContent = 'Peta dasar lambat dimuat — periksa koneksi internet…'; } }, 9000);
  setTimeout(() => $('#loader').classList.add('done'), 20000);
})();
