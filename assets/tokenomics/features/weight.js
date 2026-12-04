/* Tokenomics map feature: thicker lines where more Minima moved.
 *
 * When the data carries an amount on its links ([a, b, "12345.678"]), the links of the address that is
 * picked are drawn as thin rods, one InstancedMesh, in place of the core's one-pixel lines. A rod's
 * width on screen follows the square root of the amount, between MIN_PX and MAX_PX, whatever the zoom.
 * When a link also says how much went each way ([a, b, total, "sent by a to b"]), a rod takes the colour
 * of its main direction (coming in to the picked address, or going out of it) and the pop-up lists the
 * largest senders and the largest receivers. With no amounts in the data, this feature does nothing and
 * the core's lines stay.
 */
export default function (api) {
  const S = api.S, THREE = api.THREE, esc = api.esc;
  const raw = S && S.data && Array.isArray(S.data.links) ? S.data.links : [];
  if (!S.inFile || !raw.some((l) => Array.isArray(l) && l.length > 2 && l[2] != null)) return;

  const MIN_PX = 1.25, MAX_PX = 8;
  const SCALE = api.money().SCALE;
  const toFloat = (u) => Number(u / SCALE) + Number(u % SCALE) / Number(SCALE);

  /* ---- the amount on each link, keyed by the two indexes of the file (nodes, then waypoints) ---- */
  const N = S.inFile.length;
  const idxOf = new Map();
  S.inFile.forEach((n, i) => idxOf.set(n, i));
  const amounts = new Map();
  let fileMax = 0;
  raw.forEach((l) => {
    if (!Array.isArray(l) || l[2] == null) return;
    const a = Number(l[0]), b = Number(l[1]);
    if (!(a >= 0 && b >= 0 && a < N && b < N) || a === b) return;
    // kept as [total, sent by the lower index to the higher one, or null when the file does not say]
    amounts.set(Math.min(a, b) * N + Math.max(a, b), [String(l[2]), l[3] == null ? null : (a < b ? String(l[3]) : null), l[3] == null ? null : (a < b ? null : String(l[3]))]);
    const f = parseFloat(l[2]);
    if (f > fileMax) fileMax = f;
  });
  /* ---- the last days: when the data says what moved on each recent day, the lines can be kept to a stretch ---- */
  const rec = S.data.recent && Array.isArray(S.data.recent.links) && Number(S.data.recent.days) > 0 ? S.data.recent : null;
  const recentOf = new Map();            // the link's key -> [day, moved, of which lower index to higher, ...]
  if (rec) rec.links.forEach((x) => {
    const l = raw[x[0]]; if (!Array.isArray(l) || !Array.isArray(x[1])) return;
    const a = Number(l[0]), b = Number(l[1]);
    if (a >= 0 && b >= 0 && a < N && b < N && a !== b) recentOf.set(Math.min(a, b) * N + Math.max(a, b), { flat: x[1], firstIsLow: a < b });
  });
  let win = 0;                           // 0: all time; otherwise the number of last days counted
  const winCache = new Map();
  function inWindow(key) {               // [moved, lower to higher] over the stretch, or null when nothing moved in it
    const r = recentOf.get(key); if (!r) return null;
    const ck = key + ':' + win; if (winCache.has(ck)) return winCache.get(ck);
    let u = 0n, d = 0n;
    try {
      for (let i = 0; i + 2 < r.flat.length; i += 3) if (Number(r.flat[i]) < win) { const t = api.units(String(r.flat[i + 1])), f = api.units(String(r.flat[i + 2])); u += t; d += r.firstIsLow ? f : t - f; }
    } catch (e) { u = 0n; d = 0n; }
    const out = u > 0n ? [u, d] : null;
    winCache.set(ck, out); return out;
  }
  function amountOf(x, y) {              // whole units (BigInt), or null when the link has no amount
    const a = idxOf.get(x), b = idxOf.get(y);
    if (a == null || b == null) return null;
    const key = Math.min(a, b) * N + Math.max(a, b);
    if (win) { const w = inWindow(key); return w ? w[0] : null; }
    const s = amounts.get(key);
    if (s == null) return null;
    try { return api.units(s[0]); } catch (e) { return null; }
  }
  /* what x sent to y and what x received from y (whole units), or null when the file has no directions */
  function flows(x, y) {
    const a = idxOf.get(x), b = idxOf.get(y);
    if (a == null || b == null) return null;
    const key = Math.min(a, b) * N + Math.max(a, b);
    if (win) { const w = inWindow(key); if (!w) return null; const sent = a < b ? w[1] : w[0] - w[1]; return { sent, received: w[0] - sent }; }
    const s = amounts.get(key);
    if (s == null || (s[1] == null && s[2] == null)) return null;
    try {
      const total = api.units(s[0]);
      const loToHi = s[1] != null ? api.units(s[1]) : total - api.units(s[2]);
      const sent = a < b ? loToHi : total - loToHi;
      return { sent, received: total - sent };
    } catch (e) { return null; }
  }
  const stretch = () => (win === 1 ? 'the last 24 hours' : 'the last ' + win + ' days');
  const IN = new THREE.Color('#4ade80'), OUT = new THREE.Color('#fbbf24');   // coming in, going out
  const hasWays = raw.some((l) => Array.isArray(l) && l[3] != null);
  const show = { in: true, out: true };   // the two switches: lines coming in, lines going out

  /* ---- the rods ---- */
  let geo = null, mat = null, mesh = null, capacity = 0, segs = [], from = null;
  const UP = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(), mid = new THREE.Vector3(), scl = new THREE.Vector3();
  const quat = new THREE.Quaternion(), mtx = new THREE.Matrix4();
  const lastCam = new THREE.Vector3(); let lastH = 0;

  function ensure(T, need) {
    if (!geo) geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    if (!mat) mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
    if (mesh && need <= capacity) return;
    if (mesh) { T.scene.remove(mesh); if (typeof mesh.dispose === 'function') mesh.dispose(); }
    capacity = Math.max(64, Math.ceil(need * 1.5));
    mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.frustumCulled = false; mesh.visible = false;
    T.scene.add(mesh);
  }
  /* Width is set in pixels, so each rod's radius follows its distance from the camera. */
  function layout() {
    const T = S.three;
    if (!T || !mesh || !mesh.visible || !from) return;
    const h = api.stage.clientHeight || 1;
    const k = Math.tan((T.camera.fov * Math.PI) / 360) / (h / 2);
    segs.forEach((s, i) => {
      dir.subVectors(s.o.pos, from.pos);
      const len = dir.length();
      mid.addVectors(from.pos, s.o.pos).multiplyScalar(0.5);
      if (len < 1e-6) { scl.set(0, 0, 0); quat.identity(); }
      else {
        const r = (s.px / 2) * k * (T.camera.position.distanceTo(mid) || 1);
        quat.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
        scl.set(r, len, r);
      }
      mtx.compose(mid, quat, scl);
      mesh.setMatrixAt(i, mtx);
    });
    mesh.instanceMatrix.needsUpdate = true;
    lastCam.copy(T.camera.position); lastH = h;
  }
  function draw(p) {
    const T = S.three; if (!T) return;
    const sel = S.selected >= 0 ? S.nodes[S.selected] : null;
    segs = []; from = sel; let cut = 0;
    if (sel) sel.links.forEach((o) => {
      if (!o || !o.pos) return;
      if (!(o.waypoint ? S.showWay : (api.shown(o) && o.drawSize !== 0))) return;   // only an end that is drawn
      const u = amountOf(sel, o);
      const fl = flows(sel, o);
      if (win && !fl) { cut += 1; return; }   // nothing moved on this link in the stretch chosen
      if (!fl) { segs.push({ o, f: u == null ? 0 : toFloat(u), px: MIN_PX, way: 0 }); return; }
      // a line is drawn for each direction that is switched on; where both are, it takes the larger
      const rin = show.in ? fl.received : 0n, rout = show.out ? fl.sent : 0n;
      if (rin <= 0n && rout <= 0n) { cut += 1; return; }
      segs.push({ o, f: toFloat(rin >= rout ? rin : rout), px: MIN_PX, way: rin >= rout ? 1 : 2 });
    });
    if (!segs.length) {
      if (mesh) mesh.visible = false;
      if (cut && T.links) { T.links.visible = false; api.dirty(); }   // switched off: no line at all, the core's included
      return;                                                          // otherwise nothing of ours: the core's lines stay
    }
    // the widest rod is the largest amount of this address, unless all its amounts are small for this map
    const ref = Math.max(segs.reduce((m, s) => Math.max(m, s.f), 0), fileMax / 10000) || 1;
    segs.forEach((s) => { s.px = MIN_PX + (MAX_PX - MIN_PX) * Math.sqrt(Math.min(1, s.f / ref)); });
    ensure(T, segs.length);
    mesh.count = segs.length;
    const base = (p && p.link) || api.palette().link;
    mat.color.set(0xffffff);
    segs.forEach((s, i) => mesh.setColorAt(i, s.way === 1 ? IN : s.way === 2 ? OUT : base));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.visible = true;
    layout();
    if (T.links) T.links.visible = false;
    api.dirty();
  }
  api.on('paint', (p) => draw(p));
  api.on('frame', () => {
    const T = S.three;
    if (!T || !mesh || !mesh.visible) return;
    const h = api.stage.clientHeight || 1;
    if (h === lastH && T.camera.position.distanceToSquared(lastCam) < 1e-8) return;
    layout(); api.dirty();               // the camera moved: one more draw with the widths right, then still
  });

  /* ---- the pop-up ---- */
  if (!document.getElementById('tk-weight-style')) {
    const st = document.createElement('style');
    st.id = 'tk-weight-style';
    st.textContent = [
      '.tk-root .tk-wt-card { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--tk-hair); }',
      '.tk-root .tk-wt-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 8px; }',
      '.tk-root .tk-wt-card h4 + ul { margin-bottom: 12px !important; }',
      '.tk-root .tk-wt-card p { margin: 0 0 8px; font-size: 14px; line-height: 1.45; color: var(--tk-ink-2); }',
      '.tk-root .tk-wt-card .tk-card-links { margin-bottom: 0; max-height: none; }',
      '.d028-page .tk-root button.tk-link-btn:not(.agent-fab):disabled { color: var(--tk-ink-2) !important; cursor: default; }',
      '.tk-root label.tk-flow-win { gap: 8px; } .tk-root label.tk-flow-win select { min-height: 36px; padding-top: 4px; padding-bottom: 4px; }',
      '@media (max-width: 700px) { .tk-root .tk-wt-card { margin-top: 10px; padding-top: 10px; } }',
    ].join('\n');
    document.head.appendChild(st);
  }
  /* the two switches, beside the other display switches */
  const metaSlot = hasWays ? api.slot('meta') : null;
  if (metaSlot && !document.getElementById('tk-show-in')) {
    [['in', 'Incoming lines', '#4ade80'], ['out', 'Outgoing lines', '#fbbf24']].forEach((x) => {
      const lab = document.createElement('label'); lab.className = 'tk-check';
      const inp = document.createElement('input'); inp.type = 'checkbox'; inp.id = 'tk-show-' + x[0]; inp.checked = true; inp.setAttribute('role', 'switch');
      const dot = document.createElement('i'); dot.className = 'tk-sw-dot'; dot.style.background = x[2]; dot.setAttribute('aria-hidden', 'true');
      lab.append(inp, dot, document.createTextNode(x[1]));
      inp.addEventListener('change', () => { show[x[0]] = inp.checked; api.paint(); });
      metaSlot.appendChild(lab);
    });
  }
  /* the stretch of time the lines cover */
  if (metaSlot && rec && !document.getElementById('tk-flow-win')) {
    const lab = document.createElement('label'); lab.className = 'tk-check tk-flow-win';
    const sel = document.createElement('select'); sel.className = 'tk-select'; sel.id = 'tk-flow-win';
    const max = Math.floor(Number(rec.days));
    sel.innerHTML = '<option value="0">all time</option>' + [1, 2, 3, 5, 7, 14, 30, 60, 90].filter((d) => d <= max)
      .map((d) => '<option value="' + d + '">' + (d === 1 ? 'last 24 hours' : 'last ' + d + ' days') + '</option>').join('');
    lab.append(document.createTextNode('Lines'), sel);
    sel.addEventListener('change', () => { win = Number(sel.value) || 0; api.paint(); renderCard(S.selected >= 0 ? S.nodes[S.selected] : null); });
    metaSlot.appendChild(lab);
  }
  const cardSlot = api.slot('card');
  let box = null;
  if (cardSlot) {
    box = document.createElement('div');
    box.className = 'tk-wt-card'; box.id = 'tk-weight-card'; box.hidden = true;
    cardSlot.appendChild(box);
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-wt-i]'); if (!b || b.disabled) return;
      const n = S.nodes[Number(b.dataset.wtI)];
      if (n) api.select(n, true);
    });
  }
  function listOf(rows, key) {
    return '<ul class="tk-card-links">' + rows.slice(0, 5).map((r) =>
      '<li><button type="button" class="tk-link-btn"' + (r.o.waypoint ? ' disabled' : ' data-wt-i="' + r.o.i + '"') + '>'
      + '<span class="tk-top-addr">' + esc(api.display(r.o)) + '</span>'
      + '<span class="tk-top-ring">' + (r.o.waypoint ? 'Holds none now' : esc(api.ringName(r.o.ringIdx))) + '</span>'
      + '<span class="tk-top-bal">' + api.fmt(r[key], r[key] >= SCALE ? 0 : undefined) + '</span></button></li>').join('') + '</ul>';
  }
  function renderCard(n) {
    if (!box) return;
    const rows = [];
    let directed = false, tin = 0n, tout = 0n;
    if (n && n.links) n.links.forEach((o) => {
      const u = amountOf(n, o); if (u == null) return;
      const fl = flows(n, o);
      if (fl) { directed = true; tin += fl.received; tout += fl.sent; }
      rows.push({ o, u, received: fl ? fl.received : 0n, sent: fl ? fl.sent : 0n });
    });
    const over = win ? ' in ' + stretch() : '';
    const until = win && rec && rec.until ? ' Counted up to ' + new Date(rec.until).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC.' : '';
    if (!rows.length && win && n) { box.innerHTML = '<p>Nothing moved between this address and the addresses on the map in ' + stretch() + '.' + until + '</p>'; box.hidden = false; return; }
    if (!rows.length) { box.hidden = true; box.textContent = ''; return; }
    const by = (k) => rows.filter((r) => r[k] > 0n).sort((a, b) => (a[k] < b[k] ? 1 : a[k] > b[k] ? -1 : 0));
    if (directed) {
      const ins = by('received'), outs = by('sent');
      box.innerHTML = '<h4><i class="tk-wt-dot" style="background:#4ade80"></i>Received from ' + ins.length + (ins.length === 1 ? ' address' : ' addresses') + over + ': ' + api.fmt(tin, 0) + '</h4>'
        + (ins.length ? listOf(ins, 'received') : '<p>Nothing received from an address on the map.</p>')
        + '<h4 id="tk-weight-out"><i class="tk-wt-dot" style="background:#fbbf24"></i>Sent to ' + outs.length + (outs.length === 1 ? ' address' : ' addresses') + over + ': ' + api.fmt(tout, 0) + '</h4>'
        + (outs.length ? listOf(outs, 'sent') : '<p>Nothing sent to an address on the map.</p>')
        + '<p>MINIMA moved with the addresses on the map, the five largest each way. A green line comes in to this address, an amber line goes out of it; where both happened the line takes the larger. A thicker line means more moved.' + until + '</p>';
    } else {
      rows.sort((a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : 0));
      box.innerHTML = '<h4>Most Minima moved with:</h4>' + listOf(rows, 'u').replace('<ul class="tk-card-links">', '<ul class="tk-card-links" id="tk-weight-list">')
        + '<p>Minima moved between the two addresses, in either direction. A thicker line on the map means more moved.</p>';
    }
    box.hidden = false;
  }
  api.on('select', (n) => { draw(); renderCard(n || null); });
}
