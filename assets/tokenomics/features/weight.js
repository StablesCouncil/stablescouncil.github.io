/* Tokenomics map feature: thicker lines where more Minima moved, each with an arrowhead pointing the way most of it went.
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
  const recentOf = new Map();            // the link's key -> [day, moved, of which sent by the link's first address to its second, ...]; firstIsLow turns it lower to higher
  if (rec) rec.links.forEach((x) => {
    const l = raw[x[0]]; if (!Array.isArray(l) || !Array.isArray(x[1])) return;
    const a = Number(l[0]), b = Number(l[1]);
    if (a >= 0 && b >= 0 && a < N && b < N && a !== b) recentOf.set(Math.min(a, b) * N + Math.max(a, b), { flat: x[1], firstIsLow: a < b });
  });
  let win = 0;                           // 0: all time; otherwise the number of last days counted
  let mode = 'tx';                       // what the map shows over the period: 'tx' the transaction lines, 'chg' the changes in holdings, 'both'
  const linesOn = () => mode !== 'chg';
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
  // the stretches are counted back from the day the figures were read, so they name that day, never "the last"
  const readDay = rec && rec.until && !Number.isNaN(Date.parse(rec.until)) ? new Date(rec.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'the day the figures were read';
  const spanWords = (d) => (d === 1 ? 'the 24 hours up to ' : 'the ' + d + ' days up to ') + readDay;
  const stretch = () => spanWords(win);

  /* ---- the single transactions of the last days: their own file, read at the first list asked for ---- */
  const hasTx = !!(rec && rec.transactions && Number(rec.transactions.count) > 0);
  const TX_PAGE = 'https://explorer.minima.global/transactions/';
  const linkPlace = new Map();           // the link's key -> its place in links (what the transaction file points at)
  if (hasTx) raw.forEach((l, i) => { if (Array.isArray(l)) { const a = Number(l[0]), b = Number(l[1]); if (a >= 0 && b >= 0 && a < N && b < N && a !== b) linkPlace.set(Math.min(a, b) * N + Math.max(a, b), { i, firstIsLow: a < b }); } });
  let txLoad = null;                     // one fetch for the page's life: Map place -> rows
  function loadTx() {
    if (txLoad) return txLoad;
    const url = String(api.DATA_URL || '').replace(/live([^/]*)$/, 'tx$1');
    txLoad = fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => {
      if (!d || Number(d.asOfBlock) !== Number(S.data.asOfBlock) || !Array.isArray(d.transactions)) throw new Error('not the list of these figures');
      const by = new Map();
      d.transactions.forEach((t) => { if (!by.has(t[0])) by.set(t[0], []); by.get(t[0]).push(t); });
      return { by, days: Number(d.days) || Number(rec.days) };
    });
    txLoad.catch(() => { txLoad = null; });   // a failed read can be tried again
    return txLoad;
  }
  let txWith = null;                     // the other address whose transactions are listed in the box, or null
  const IN = new THREE.Color('#4ade80'), OUT = new THREE.Color('#fbbf24');   // coming in, going out
  const hasWays = raw.some((l) => Array.isArray(l) && l[3] != null);
  const show = { in: true, out: true };   // the two switches: lines coming in, lines going out

  /* ---- the rods ---- */
  let geo = null, mat = null, mesh = null, capacity = 0, segs = [], from = null;
  // the arrowheads: one cone a rod, pointing the way most of the Minima went on it (s.dir: 1 start to end, -1 end to start, 0 unknown)
  let coneGeo = null, coneMat = null, cones = null;
  const UP = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3(), mid = new THREE.Vector3(), scl = new THREE.Vector3();
  const quat = new THREE.Quaternion(), mtx = new THREE.Matrix4();
  const lastCam = new THREE.Vector3(); let lastH = 0;

  function ensure(T, need) {
    if (!geo) geo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    if (!mat) mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
    if (!coneGeo) coneGeo = new THREE.ConeGeometry(1, 1, 10);
    if (!coneMat) coneMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false });
    if (mesh && need <= capacity) return;
    if (mesh) { T.scene.remove(mesh); if (typeof mesh.dispose === 'function') mesh.dispose(); }
    if (cones) { T.scene.remove(cones); if (typeof cones.dispose === 'function') cones.dispose(); }
    capacity = Math.max(64, Math.ceil(need * 1.5));
    mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.frustumCulled = false; mesh.visible = false;
    T.scene.add(mesh);
    cones = new THREE.InstancedMesh(coneGeo, coneMat, capacity);
    cones.frustumCulled = false; cones.visible = false;
    T.scene.add(cones);
  }
  function hideRods() { if (mesh) mesh.visible = false; if (cones) cones.visible = false; }
  /* Width is set in pixels, so each rod's radius follows its distance from the camera. */
  function layout() {
    const T = S.three;
    if (!T || !mesh || !mesh.visible || !segs.length) return;
    const h = api.stage.clientHeight || 1;
    const k = Math.tan((T.camera.fov * Math.PI) / 360) / (h / 2);
    let c = 0;
    segs.forEach((s, i) => {
      const start = (s.a || from).pos;   // a line of the whole map carries its own start; otherwise the picked address
      dir.subVectors(s.o.pos, start);
      const len = dir.length();
      mid.addVectors(start, s.o.pos).multiplyScalar(0.5);
      if (len < 1e-6) { scl.set(0, 0, 0); quat.identity(); }
      else {
        const r = (s.px / 2) * k * (T.camera.position.distanceTo(mid) || 1);
        quat.setFromUnitVectors(UP, dir.multiplyScalar(1 / len));
        scl.set(r, len, r);
      }
      mtx.compose(mid, quat, scl);
      mesh.setMatrixAt(i, mtx);
      if (!cones || !s.dir || len < 1e-6) return;
      // the arrowhead sits a little past the middle, on the side of the receiver, its tip toward the receiver
      dir.subVectors(s.o.pos, start).multiplyScalar(s.dir / len);
      mid.copy(s.dir > 0 ? start : s.o.pos).addScaledVector(dir, len * 0.6);
      const w = k * (T.camera.position.distanceTo(mid) || 1);
      const L = Math.min(Math.max(16, s.px * 3) * w, len * 0.35);
      const R = Math.min(Math.max(6, s.px * 1.6) * w, L * 0.5);
      quat.setFromUnitVectors(UP, dir);
      scl.set(R, L, R);
      mtx.compose(mid, quat, scl);
      cones.setMatrixAt(c, mtx);
      cones.setColorAt(c, s.way === 1 ? IN : s.way === 2 ? OUT : (s.color || IN));
      c += 1;
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (cones) {
      cones.count = c; cones.visible = c > 0;
      cones.instanceMatrix.needsUpdate = true;
      if (cones.instanceColor) cones.instanceColor.needsUpdate = true;
    }
    lastCam.copy(T.camera.position); lastH = h;
  }
  const drawnEnd = (o) => !!(o && o.pos && (o.waypoint ? S.showWay : (api.shown(o) && o.drawSize !== 0)));
  function draw(p) {
    const T = S.three; if (!T) return;
    const sel = S.selected >= 0 ? S.nodes[S.selected] : null;
    segs = []; from = sel; let cut = 0;
    // only the changes in holdings: no line at all, the core's included
    if (!linesOn()) { hideRods(); if (T.links) T.links.visible = false; api.dirty(); return; }
    // nothing picked and a period chosen: every link of the whole map that moved Minima in the period
    if (!sel && win) {
      recentOf.forEach((r, key) => {
        const w = inWindow(key); if (!w) return;
        const a = S.inFile[Math.floor(key / N)], b = S.inFile[key % N];
        if (!drawnEnd(a) || !drawnEnd(b)) return;
        // a is the lower place of the file; w[1] went from it to b: the arrow follows the larger way
        segs.push({ a, o: b, f: toFloat(w[0]), px: MIN_PX, way: 0, dir: w[1] * 2n >= w[0] ? 1 : -1 });
      });
    }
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
      // coming in points to the picked address (end to start), going out points away from it
      segs.push({ o, f: toFloat(rin >= rout ? rin : rout), px: MIN_PX, way: rin >= rout ? 1 : 2, dir: rin >= rout ? -1 : 1 });
    });
    if (!segs.length) {
      hideRods();
      if ((cut || (!sel && win)) && T.links) { T.links.visible = false; api.dirty(); }   // switched off or nothing moved: no line at all, the core's included
      return;                                                          // otherwise nothing of ours: the core's lines stay
    }
    // the widest rod is the largest amount drawn (of this address, or of the whole map), unless all are small for this map
    const ref = Math.max(segs.reduce((m, s) => Math.max(m, s.f), 0), fileMax / 10000) || 1;
    segs.forEach((s) => { s.px = MIN_PX + (MAX_PX - MIN_PX) * Math.sqrt(Math.min(1, s.f / ref)); });
    ensure(T, segs.length);
    mesh.count = segs.length;
    const base = (p && p.link) || api.palette().link;
    mat.color.set(0xffffff);
    if (coneMat) coneMat.color.set(0xffffff);
    // the arrow of a line without a side stands out from its line: lighter in the dark view, darker in the light one
    const baseColor = new THREE.Color(base).lerp(new THREE.Color(S.theme === 'light' ? 0x0b1220 : 0xffffff), 0.6);
    segs.forEach((s, i) => { s.color = baseColor; mesh.setColorAt(i, s.way === 1 ? IN : s.way === 2 ? OUT : base); });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.visible = true;
    layout();
    if (T.links) T.links.visible = false;
    api.dirty();
  }
  api.on('paint', (p) => draw(p));
  /* a tap on a line opens the list of its transactions */
  if (hasTx && typeof api.onClick === 'function') api.onClick((x, y, reach) => {
    if (!mesh || !mesh.visible || !segs.length) return false;
    let best = null, bestD = Infinity;
    segs.forEach((s) => {
      const a = api.project((s.a || from).pos); if (a.z > 1 || a.z < -1) return;
      const b = api.project(s.o.pos); if (b.z > 1 || b.z < -1) return;
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
      const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)) - s.px / 2;
      if (d < bestD) { bestD = d; best = s; }
    });
    if (!best || bestD > reach) return false;
    if (best.a) {
      // a line of the whole map: the end that holds more is picked, and the list of the two opens in its pop-up
      const x1 = best.a.waypoint ? null : best.a, x2 = best.o.waypoint ? null : best.o;
      const pick = !x1 ? x2 : !x2 ? x1 : (x2.u > x1.u ? x2 : x1);
      if (!pick) return false;
      api.select(pick, false);
      showTx(pick, pick === best.a ? best.o : best.a);
      return true;
    }
    showTx(from, best.o);
    return true;
  });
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
      '.tk-root .tk-wt-card li.tk-wt-row { display: flex; align-items: stretch; border-bottom: 1px solid var(--tk-hair); }',
      '.tk-root .tk-wt-card li.tk-wt-row > button.tk-link-btn { flex: 1 1 auto; min-width: 0; border-bottom: 0 !important; }',
      '.d028-page .tk-root button.tk-tx-btn:not(.agent-fab) { flex: 0 0 auto; min-height: 44px !important; height: auto !important; padding: 0 10px !important; margin: 0; border: 0 !important; border-left: 1px solid var(--tk-hair) !important; border-radius: 0 !important; background: transparent !important; color: var(--tk-accent) !important; font: 600 13px/1.2 Inter, ui-sans-serif, system-ui, sans-serif; cursor: pointer; box-shadow: none !important; }',
      '.d028-page .tk-root button.tk-tx-btn:not(.agent-fab):hover { background: var(--tk-track) !important; }',
      '.tk-root .tk-tx-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 0 0 8px; }',
      '.tk-root .tk-tx-head h4 { margin: 0; }',
      '.tk-root .tk-tx-list { list-style: none; margin: 0 0 10px; padding: 0; max-height: 264px; overflow-y: auto; border-top: 1px solid var(--tk-hair); }',
      '.tk-root .tk-tx-list li { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 2px 10px; align-items: center; min-height: 44px; padding: 6px 4px; border-bottom: 1px solid var(--tk-hair); font: 500 14px/1.3 Inter, ui-sans-serif, system-ui, sans-serif; color: var(--tk-ink); font-variant-numeric: tabular-nums; }',
      '.tk-root .tk-tx-list .tk-tx-amt { text-align: right; font-weight: 700; }',
      '.tk-root .tk-tx-list .tk-tx-id { grid-column: 1 / -1; font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.tk-root .tk-tx-list a { color: var(--tk-accent); text-decoration: underline; }',
      '.tk-root .tk-latest { margin: 16px 0 0; padding: 14px 16px; border: 1px solid var(--tk-hair); border-radius: 12px; }',
      '.tk-root .tk-latest h3 { margin: 0 0 6px; font-size: 1.2rem; font-weight: 800; color: var(--tk-ink); }',
      '.tk-root .tk-latest p { margin: 0 0 10px; font-size: 14px; line-height: 1.45; color: var(--tk-ink-2); }',
      '.tk-root .tk-latest .tk-check { margin: 0 0 10px; }',
      '.tk-root .tk-lt-list { list-style: none; margin: 0 0 10px; padding: 0; max-height: 440px; overflow-y: auto; border-top: 1px solid var(--tk-hair); }',
      '.d028-page .tk-root button.tk-lt-row:not(.agent-fab) { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 12px; align-items: center; width: 100%;'
        + ' height: auto !important; min-height: 44px !important; padding: 6px 8px !important; margin: 0;'
        + ' border: 0 !important; border-bottom: 1px solid var(--tk-hair) !important; border-radius: 0 !important; background: transparent !important;'
        + ' color: var(--tk-ink) !important; font: 500 14px/1.3 Inter, ui-sans-serif, system-ui, sans-serif; text-align: left; cursor: pointer; box-shadow: none !important; font-variant-numeric: tabular-nums; }',
      '.d028-page .tk-root button.tk-lt-row:not(.agent-fab):hover { background: var(--tk-track) !important; }',
      '.tk-root .tk-lt-amt { text-align: right; font-weight: 700; white-space: nowrap; }',
      '.tk-root .tk-lt-who { grid-column: 1 / -1; font-size: 13px; color: var(--tk-ink-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '@media (max-width: 700px) { .tk-root .tk-wt-card { margin-top: 10px; padding-top: 10px; } .tk-root .tk-latest { padding: 12px; } }',
    ].join('\n');
    document.head.appendChild(st);
  }
  /* the two switches, beside the other display switches */
  const metaSlot = hasWays ? api.slot('meta') : null;
  if (metaSlot && !document.getElementById('tk-show-in')) {
    [['in', 'Incoming', '#4ade80'], ['out', 'Outgoing', '#fbbf24']].forEach((x) => {
      const lab = document.createElement('label'); lab.className = 'tk-check';
      const inp = document.createElement('input'); inp.type = 'checkbox'; inp.id = 'tk-show-' + x[0]; inp.checked = true; inp.setAttribute('role', 'switch');
      const dot = document.createElement('i'); dot.className = 'tk-sw-dot'; dot.style.background = x[2]; dot.setAttribute('aria-hidden', 'true');
      lab.append(inp, dot, document.createTextNode(x[1]));
      inp.addEventListener('change', () => { show[x[0]] = inp.checked; api.paint(); });
      metaSlot.appendChild(lab);
    });
  }
  /* the period, and what the map shows over it: the transaction lines, the changes in holdings (features/changes.js), or both */
  const canChange = !!(S.data.pastBalances || S.data.previousGeneratedAt);
  S.period = { days: 0, mode };
  function periodChanged() {
    S.period = { days: win, mode };
    if (typeof api.emit === 'function') api.emit('period', S.period);
    api.paint();
    const cur = S.selected >= 0 ? S.nodes[S.selected] : null;
    if (txWith && cur) showTx(cur, txWith); else renderCard(cur);
    renderLatest();
  }
  if (metaSlot && rec && !document.getElementById('tk-flow-win')) {
    const lab = document.createElement('label'); lab.className = 'tk-check tk-flow-win';
    const sel = document.createElement('select'); sel.className = 'tk-select'; sel.id = 'tk-flow-win';
    const max = Math.floor(Number(rec.days));
    sel.innerHTML = '<option value="0">all time</option>' + [1, 2, 3, 5, 7, 14, 30, 60, 90].filter((d) => d <= max)
      .map((d) => '<option value="' + d + '">' + (d === 1 ? '24 hours' : d + ' days') + '</option>').join('');
    lab.title = 'The stretch of time shown, counted back from the newest figures'; lab.append(document.createTextNode('Period'), sel);
    sel.addEventListener('change', () => { win = Number(sel.value) || 0; periodChanged(); });
    metaSlot.appendChild(lab);
  }
  // "Show" needs no recent days: with only earlier figures it still turns the changes on (all time)
  if (canChange && api.slot('meta') && !document.getElementById('tk-show-mode')) {
    {
      const lab2 = document.createElement('label'); lab2.className = 'tk-check tk-flow-win';
      const sel2 = document.createElement('select'); sel2.className = 'tk-select'; sel2.id = 'tk-show-mode';
      sel2.innerHTML = '<option value="tx">Transactions</option><option value="chg">Changes in holdings</option><option value="both">Both</option>';
      lab2.title = 'What the map shows over the period: the lines of the transactions, who grew and who shrank, or both';
      lab2.append(document.createTextNode('Show'), sel2);
      sel2.addEventListener('change', () => { mode = sel2.value === 'chg' || sel2.value === 'both' ? sel2.value : 'tx'; periodChanged(); });
      api.slot('meta').appendChild(lab2);
    }
  }

  /* ---- the latest transactions of the whole map, under the map ---- */
  const belowSlot = hasTx ? api.slot('below-stage') : null;
  let latest = null, latestOpen = false, latestSmall = false, latestShown = 50, keepScroll = 0;
  if (belowSlot && !document.getElementById('tk-latest')) {
    latest = document.createElement('section');
    latest.className = 'tk-latest'; latest.id = 'tk-latest';
    latest.setAttribute('aria-labelledby', 'tk-latest-title');
    belowSlot.appendChild(latest);
    latest.addEventListener('click', (e) => {
      if (e.target.closest('#tk-latest-open')) { latestOpen = true; latestShown = 50; renderLatest(); return; }
      if (e.target.closest('#tk-latest-more')) {
        // the reader stays where they were in the list: its scroll is kept across the redraw
        const ul = document.getElementById('tk-latest-list'), top = ul ? ul.scrollTop : 0;
        latestShown += 50; keepScroll = top; renderLatest(); return;
      }
      const r = e.target.closest('button[data-lt-place]');
      if (r) {
        const l = raw[Number(r.dataset.ltPlace)]; if (!Array.isArray(l)) return;
        const x = S.inFile[Number(l[0])], y = S.inFile[Number(l[1])];
        const x1 = x && !x.waypoint ? x : null, y1 = y && !y.waypoint ? y : null;
        const pick = !x1 ? y1 : !y1 ? x1 : (y1.u > x1.u ? y1 : x1);
        if (!pick) return;
        api.select(pick, true);
        showTx(pick, pick === x ? y : x);
        if (api.stage && api.stage.scrollIntoView) api.stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
    latest.addEventListener('change', (e) => { if (e.target.id === 'tk-latest-small') { latestSmall = e.target.checked; latestShown = 50; renderLatest(); } });
  }
  const ONE = SCALE;   // 1 MINIMA in units
  function renderLatest() {
    if (!latest) return;
    latest.hidden = !linesOn();
    if (latest.hidden) return;
    const span = spanWords(win && win < Number(rec.days) ? win : Number(rec.days));
    const head = '<h3 id="tk-latest-title">Latest transactions</h3>';
    if (!latestOpen) {
      latest.innerHTML = head + '<p>Every transaction between two addresses on the map in ' + esc(span) + ', newest first.</p>'
        + '<button type="button" class="tk-btn" id="tk-latest-open">Show the list</button>';
      return;
    }
    latest.innerHTML = head + '<p id="tk-latest-state">Reading the list…</p>';
    loadTx().then((tx) => {
      if (!latestOpen || latest.hidden) return;
      const days = win && win < tx.days ? win : tx.days, start = Date.parse(rec.until) / 1000 - days * 86400;
      const all = [];
      tx.by.forEach((rows) => rows.forEach((t) => { if (t[1] == null || t[1] > start) all.push(t); }));
      all.sort((p, q) => (Number(q[1]) || 0) - (Number(p[1]) || 0) || Number(q[5]) - Number(p[5]));
      let small = 0;
      const list = [];
      for (const t of all) {
        let u; try { u = api.units(String(t[2])); } catch (e) { continue; }
        if (u < ONE && !latestSmall) { small++; continue; }
        list.push([t, u]);
      }
      const sp = spanWords(days);
      const sum = api.commas(String(list.length)) + (list.length === 1 ? ' transaction' : ' transactions') + ' in ' + sp + ', newest first. Times are UTC.'
        + (small ? ' ' + api.commas(String(small)) + (small === 1 ? ' transaction' : ' transactions') + ' under 1 MINIMA are hidden.' : '');
      const rows = list.slice(0, latestShown).map(([t, u]) => {
        const l = raw[t[0]]; if (!Array.isArray(l)) return '';
        // t[3] is 1 when the link's first address (l[0]) sent, as showTx reads it
        const sender = S.inFile[t[3] === 1 ? Number(l[0]) : Number(l[1])], receiver = S.inFile[t[3] === 1 ? Number(l[1]) : Number(l[0])];
        if (!sender || !receiver) return '';
        const when = t[1] == null ? 'Block ' + api.commas(String(t[5])) : new Date(t[1] * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
        return '<li><button type="button" class="tk-lt-row" data-lt-place="' + t[0] + '">'
          + '<span class="tk-lt-when">' + esc(when) + '</span>'
          + '<span class="tk-lt-amt">' + api.fmt(u, u >= ONE ? 2 : undefined) + ' MINIMA</span>'
          + '<span class="tk-lt-who">From ' + esc(api.display(sender)) + ' to ' + esc(api.display(receiver)) + '</span></button></li>';
      }).join('');
      latest.innerHTML = head + '<p id="tk-latest-state">' + esc(sum) + '</p>'
        + '<label class="tk-check"><input type="checkbox" id="tk-latest-small" role="switch"' + (latestSmall ? ' checked' : '') + '> Show amounts under 1 MINIMA</label>'
        + (rows ? '<ul class="tk-lt-list" id="tk-latest-list">' + rows + '</ul>' : '<p>No transaction of 1 MINIMA or more between addresses on the map in this period.</p>')
        + (list.length > latestShown ? '<button type="button" class="tk-btn" id="tk-latest-more">Show 50 more</button>' : '')
        + '<p>Press a line to see the two addresses on the map and all their transactions.</p>';
      if (keepScroll) { const ul = document.getElementById('tk-latest-list'); if (ul) ul.scrollTop = keepScroll; keepScroll = 0; }
    }).catch(() => {
      if (latestOpen) latest.innerHTML = head + '<p id="tk-latest-state">The list did not load. Check your connection, then try again.</p><button type="button" class="tk-btn" id="tk-latest-open">Show the list</button>';
    });
  }
  renderLatest();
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
    box.addEventListener('click', (e) => {
      const t = e.target.closest('button[data-tx-file]');
      if (t) { const sel = S.selected >= 0 ? S.nodes[S.selected] : null, o = S.inFile[Number(t.dataset.txFile)]; if (sel && o) showTx(sel, o); return; }
      if (e.target.closest('#tk-tx-back')) { txWith = null; renderCard(S.selected >= 0 ? S.nodes[S.selected] : null); }
    });
  }
  function listOf(rows, key) {
    return '<ul class="tk-card-links">' + rows.slice(0, 5).map((r) =>
      '<li class="tk-wt-row"><button type="button" class="tk-link-btn"' + (r.o.waypoint ? ' disabled' : ' data-wt-i="' + r.o.i + '"') + '>'
      + '<span class="tk-top-addr">' + esc(api.display(r.o)) + '</span>'
      + '<span class="tk-top-ring">' + (r.o.waypoint ? 'Holds none' : esc(api.ringName(r.o.ringIdx))) + '</span>'
      + '<span class="tk-top-bal">' + api.fmt(r[key], r[key] >= SCALE ? 0 : undefined) + '</span></button>'
      + (hasTx && r.recent ? '<button type="button" class="tk-tx-btn" data-tx-file="' + idxOf.get(r.o) + '" aria-label="List the transactions with ' + esc(api.display(r.o)) + '">List</button>' : '')
      + '</li>').join('') + '</ul>';
  }
  /* the list of single transactions between the picked address and one other */
  function showTx(n, o) {
    if (!box || !n || !o) return;
    txWith = o;
    const a = idxOf.get(n), b = idxOf.get(o), lp = a == null || b == null ? null : linkPlace.get(Math.min(a, b) * N + Math.max(a, b));
    const head = '<div class="tk-tx-head"><h4>Transactions with ' + esc(api.display(o)) + '</h4><button type="button" class="tk-btn" id="tk-tx-back">Back</button></div>';
    box.innerHTML = head + '<p id="tk-tx-state">Reading the list…</p>';
    box.hidden = false;
    const card = document.getElementById('tk-card'); if (card && card.classList.contains('is-min')) { const m = document.getElementById('tk-card-min'); if (m) m.click(); }
    box.scrollIntoView({ block: 'nearest' });
    loadTx().then((tx) => {
      if (txWith !== o || (S.selected >= 0 ? S.nodes[S.selected] : null) !== n) return;   // the reader moved on meanwhile
      const days = win && win < tx.days ? win : tx.days, from = Date.parse(rec.until) / 1000 - days * 86400;
      const rows = (lp ? tx.by.get(lp.i) || [] : []).filter((t) => t[1] == null || t[1] > from);
      const span = spanWords(days);
      if (!rows.length) { box.innerHTML = head + '<p id="tk-tx-state">No transaction between these two addresses in ' + span + '. The list reaches back ' + tx.days + ' days.</p>'; return; }
      const nIsFirst = lp.firstIsLow ? a < b : a > b;   // is the picked address the link's first address
      box.innerHTML = head + '<p id="tk-tx-state">' + rows.length + (rows.length === 1 ? ' transaction' : ' transactions') + ' in ' + span + ', newest first. Times are UTC.</p><ul class="tk-tx-list" id="tk-tx-list">'
        + rows.map((t) => {
          const sent = (t[3] === 1) === nIsFirst;
          const when = t[1] == null ? 'Block ' + api.commas(String(t[5])) : new Date(t[1] * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
          let amt; try { const u = api.units(String(t[2])); amt = api.fmt(u, u >= SCALE ? 2 : undefined); } catch (e) { amt = esc(String(t[2])); }
          return '<li><span>' + esc(when) + '</span><span class="tk-tx-amt"><i class="tk-wt-dot" style="background:' + (sent ? '#fbbf24' : '#4ade80') + '"></i>' + (sent ? 'Sent ' : 'Received ') + amt + '</span>'
            + '<span class="tk-tx-id">' + (t[4] ? '<a href="' + TX_PAGE + encodeURIComponent(t[4]) + '" target="_blank" rel="noopener">' + esc(t[4]) + '</a>' : 'Hash not found in the archive') + '</span></li>';
        }).join('') + '</ul><p>Each line is one transaction: its date, the MINIMA that moved between the two addresses, and its hash, which opens it in the explorer.</p>';
    }).catch(() => {
      if (txWith === o) box.innerHTML = head + '<p id="tk-tx-state">The list did not load. Check your connection, then press List again.</p>';
    });
  }
  function renderCard(n) {
    if (!box) return;
    const rows = [];
    let directed = false, tin = 0n, tout = 0n;
    if (n && n.links) n.links.forEach((o) => {
      const u = amountOf(n, o); if (u == null) return;
      const fl = flows(n, o);
      if (fl) { directed = true; tin += fl.received; tout += fl.sent; }
      const ka = idxOf.get(n), kb = idxOf.get(o);
      rows.push({ o, u, received: fl ? fl.received : 0n, sent: fl ? fl.sent : 0n, recent: ka != null && kb != null && recentOf.has(Math.min(ka, kb) * N + Math.max(ka, kb)) });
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
        + (until ? '<p>' + until.trim() + '</p>' : '');
    } else {
      rows.sort((a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : 0));
      box.innerHTML = '<h4>Most Minima moved with:</h4>' + listOf(rows, 'u').replace('<ul class="tk-card-links">', '<ul class="tk-card-links" id="tk-weight-list">')
        + '<p>Minima moved between the two addresses, in either direction. A thicker line on the map means more moved.</p>';
    }
    box.hidden = false;
  }
  api.on('select', (n) => { txWith = null; draw(); renderCard(n || null); });
}
