/* Tokenomics map feature: time replay.
 * A date slider under the map. Each address is drawn only if it first appeared on or before the chosen
 * date, so a person watches Minima spread outward from the origin. Balances stay today's.
 * When the history file sits beside the data file (SCHEMA.md item 17), it is read on the first use of the
 * replay and the steps become month ends: each address is drawn at what it held at that month end, and hidden while it held nothing.
 * A month end is shown only from stored figures: a file with a month repeated or out of order, a figure that cannot be
 * read, figures that do not end at the data file's, or the mark of a made-up file is not used at all, and the replay stays
 * on first-seen dates. A month the archive has no day for is no step; the step after it tells its flows with their true stretch.
 * With that file a second switch, "Flows of the month", draws what moved between the drawn addresses that month.
 * Contract: features/README.md. No import, one export. */
export default function (api) {
  const S = api.S;
  const slot = api.slot('below-stage');
  if (!slot || !S || !Array.isArray(S.nodes) || !S.nodes.length) return;

  const DAY = 86400000;
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const PLAY_MS = 12000;

  /* ---------- each address's date as a number, once ---------- */
  function parseDay(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s == null ? '' : s));
    if (!m) return NaN;
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isFinite(t) ? Math.floor(t / DAY) : NaN;
  }
  const days = new Float64Array(S.nodes.length);   // NaN: no date, always drawn
  let minDay = Infinity, maxSeen = -Infinity;
  S.nodes.forEach((n, i) => {
    const d = parseDay(n.firstSeen);
    days[i] = d;
    if (!Number.isNaN(d)) { if (d < minDay) minDay = d; if (d > maxSeen) maxSeen = d; }
  });
  if (!Number.isFinite(minDay)) return;   // no dates in the data: nothing to replay
  let genDay = parseDay(S.data && S.data.generatedAt);
  if (Number.isNaN(genDay)) genDay = maxSeen;
  const maxDay = Math.max(genDay, maxSeen);
  if (maxDay <= minDay) return;

  /* ---------- the steps: weeks for a short span, months for a long one ---------- */
  const span = maxDay - minDay;
  let weekly = span <= 730;
  let steps = [];
  if (weekly) {
    for (let d = minDay; d < maxDay; d += 7) steps.push(d);
  } else {
    const first = new Date(minDay * DAY);
    let y = first.getUTCFullYear(), m = first.getUTCMonth();
    for (;;) {
      const end = Math.floor(Date.UTC(y, m + 1, 0) / DAY);   // last day of that month
      if (end >= maxDay) break;
      steps.push(end);
      m++; if (m > 11) { m = 0; y++; }
    }
  }
  steps.push(maxDay);
  if (steps.length < 2) return;
  let first = 0;   // the earliest step: with the history file, the first month end with a stored figure
  let last = steps.length - 1;
  let lastDay = maxDay;

  function dateWords(day, withDay) {
    const d = new Date(day * DAY);
    return (withDay ? d.getUTCDate() + ' ' : '') + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function labelFor(i) {
    if (i === last) return 'As of ' + dateWords(lastDay, true) + ' (latest)';
    if (H) { const w = monthEndWords(i); return w.charAt(0).toUpperCase() + w.slice(1); }
    return 'First seen by ' + dateWords(steps[i], weekly);   // today's balances, so never "as of" that date
  }
  // "end of March 2024"; with the day when the stored figures stop before the month's last day
  function monthEndWords(i) {
    const whole = new Date((steps[i] + 1) * DAY).getUTCDate() === 1;
    return whole ? 'end of ' + dateWords(steps[i], false) : 'end of ' + dateWords(steps[i], true);
  }
  function monthName(label) { return MONTHS[Number(label.slice(5)) - 1] + ' ' + label.slice(0, 4); }

  /* ---------- the history file: month-end balances, read once, only when the replay is used ---------- */
  let H = null;          // what readHistory returns, or null: no month end is shown
  let heldNow = null;    // Map(node -> units) at the chosen month end, or null at the latest step
  let asked = false;
  const { SCALE } = api.money();
  const maxF = (() => {
    let m = 1n;
    for (const n of S.nodes) if (!n.isOrigin && n.u > m) m = n.u;
    return Number(m / SCALE) || 1;
  })();
  function historyUrl() {
    const u = String(api.DATA_URL || '');
    const cut = u.lastIndexOf('/') + 1;
    const name = u.slice(cut);
    return /live/.test(name) ? u.slice(0, cut) + name.replace('live', 'history') : null;
  }
  // the whole file or nothing: one fault means its other figures cannot be trusted either (SCHEMA.md item 17)
  function readHistory(h) {
    if (!h || typeof h !== 'object' || h.madeUp) return null;   // a made-up file is for trying the page, never for showing
    for (const k of ['months', 'monthEndBlock', 'monthEndDay', 'extra', 'balances', 'flows']) if (!Array.isArray(h[k])) return null;
    const count = h.months.length, end = count - 1;
    if (count < 2 || h.monthEndBlock.length !== count || h.monthEndDay.length !== count) return null;
    const block = Number(h.asOfBlock);
    if (!S.data || S.data.asOfBlock == null || h.asOfBlock == null || block !== Number(S.data.asOfBlock)) return null;   // made for other figures

    // the months: in order, none repeated, each with its own last block and day
    const ends = [], gap = [];   // gap[i]: the archive has no day in the month or months just before month i
    let monthBefore = 0;
    for (let i = 0; i < count; i++) {
      const label = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(h.months[i]));
      if (!label) return null;
      const month = Number(label[1]) * 12 + Number(label[2]) - 1;
      if (i && month <= monthBefore) return null;   // repeated or out of order
      // A month with no day in the archive has no month end and is no step. What moved in it is stored with
      // the next month that has one, so that step's flows are told with their true stretch of days.
      gap.push(i > 0 && month !== monthBefore + 1);
      monthBefore = month;
      const b = h.monthEndBlock[i];
      if (!Number.isSafeInteger(b) || b <= (i ? h.monthEndBlock[i - 1] : 0)) return null;
      const day = parseDay(h.monthEndDay[i]);
      if (Number.isNaN(day) || new Date(day * DAY).toISOString().slice(0, 10) !== h.monthEndDay[i]) return null;
      const d = new Date(day * DAY), late = d.getUTCFullYear() * 12 + d.getUTCMonth() - month;
      // the last day is the day of the read, which can fall just after the last month with blocks
      if (late !== 0 && !(i === end && late === 1)) return null;
      ends.push(day);
    }
    if (h.monthEndBlock[end] !== block || ends[end] !== parseDay(h.generatedAt)) return null;

    // the balances: each row an address of the two files, its months in order, its figures plain numbers
    const placed = S.inFile || [], places = placed.length + h.extra.length;
    const isPlace = (p) => Number.isInteger(p) && p >= 0 && p < places;
    const isMonth = (m, before) => Number.isInteger(m) && m > before && m < count;
    const isFigure = (f) => typeof f === 'string' && /^\d+(\.\d+)?$/.test(f);
    const held = new Map(), extra = [], seen = new Set();
    let start = count;   // the first month end with a stored figure
    for (const row of h.balances) {
      if (!Array.isArray(row) || row.length < 3 || row.length % 2 !== 1 || !isPlace(row[0]) || seen.has(row[0])) return null;
      seen.add(row[0]);
      const pts = [];
      for (let k = 1, before = -1; k < row.length; k += 2) {
        if (!isMonth(row[k], before) || !isFigure(row[k + 1])) return null;
        before = row[k];
        const u = api.units(row[k + 1]);
        pts.push([row[k], u]);
        if (u > 0n && row[k] < start) start = row[k];
      }
      const n = placed[row[0]];
      if (!n) extra.push(pts);
      else if (!n.waypoint) held.set(n, pts);
    }
    if (start >= end) return null;   // no past month end to show
    // the last month end is today: every holder's row must end at the balance the map shows (the file keeps 2 decimals)
    for (const n of placed) {
      if (n.waypoint || n.always) continue;   // pass-through addresses carry no balance in the data file
      const pts = held.get(n), u = pts ? pts[pts.length - 1][1] : 0n;
      if ((u > n.u ? u - n.u : n.u - u) * 100n >= SCALE) return null;
    }

    // the flows: two different addresses, the months in order, and no more one way than moved in all
    for (const row of h.flows) {
      if (!Array.isArray(row) || row.length < 5 || row.length % 3 !== 2 || !isPlace(row[0]) || !isPlace(row[1]) || row[0] >= row[1]) return null;
      for (let k = 2, before = -1; k < row.length; k += 3) {
        if (!isMonth(row[k], before) || !isFigure(row[k + 1]) || !isFigure(row[k + 2]) || api.units(row[k + 2]) > api.units(row[k + 1])) return null;
        before = row[k];
      }
    }
    if (!isFigure(h.minBalance)) return null;
    return { held, extra, ends, gap, start, least: api.units(h.minBalance),months: h.months, placed, flows: h.flows, byMonth: null };
  }
  // the flows of one month: [[node or null, node or null, "moved", "of which first to second"], ...];
  // sorted into months once, when the switch is first used. null: an address that has no place on the map.
  function flowsOf(m) {
    if (!H.byMonth) {
      H.byMonth = H.months.map(() => []);
      const who = (place) => H.placed[Number(place)] || null;
      for (const row of H.flows) {
        const a = who(row[0]), b = who(row[1]);
        for (let k = 2; k < row.length; k += 3) H.byMonth[row[k]].push([a, b, row[k + 1], row[k + 2]]);
      }
    }
    return H.byMonth[m] || [];
  }
  function at(pts, m) {   // the balance of the last entry at or before month m; 0 before the first
    let u = 0n;
    for (const p of pts) { if (p[0] > m) break; u = p[1]; }
    return u;
  }
  function monthState(i) {
    if (!H || i === last) { heldNow = null; return; }
    heldNow = new Map();
    for (const [n, pts] of H.held) { const u = at(pts, i); if (u > 0n) heldNow.set(n, u); }
  }
  // addresses that held at least the file's minimum at the chosen month end and are below the map's minimum today
  function notDrawn() {
    if (!heldNow) return 0;
    let c = 0;
    for (const pts of H.extra) if (at(pts, idx) >= H.least) c++;
    for (const [n, u] of heldNow) if (u >= H.least && n.u < S.cut && !n.isOrigin && !n.always) c++;
    return c;
  }
  function useHistory(h) {
    const r = readHistory(h);
    if (!r) return false;
    H = r;
    steps = r.ends.slice();
    first = r.start;
    last = steps.length - 1;
    lastDay = steps[last];
    weekly = false;
    range.max = String(last);
    range.min = String(first);
    s1.textContent = dateWords(steps[first], false);
    s2.textContent = dateWords(lastDay, true);
    note.textContent = 'Each address is drawn at what it held at the end of the chosen month. Addresses that held at least ' + api.fmt(H.least, 0) + ' Minima then but are below the minimum on ' + dateWords(lastDay, true) + ' are counted, not drawn.';
    flowLab.hidden = H.flows.length === 0;
    return true;
  }
  // the first use of the replay asks for the file once; without it the replay works on first-seen dates
  function askHistory(then) {
    if (asked) { then(); return; }
    asked = true;
    const url = historyUrl();
    if (!url) { then(); return; }
    const wasLatest = idx === last;
    fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((h) => {
        if (h && useHistory(h)) {
          if (wasLatest) setIdx(last);
          else { let j = first; while (j < last && steps[j] < cutDay) j++; setIdx(j); }   // the nearest month end
        }
        then();
      });
  }

  /* ---------- state and the filter ---------- */
  let idx = last;
  let cutDay = maxDay;
  let playing = false, raf = 0, paintRaf = 0;
  let from = 0, t0 = 0;
  const reduce = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // at the latest position nothing is hidden, whatever the dates say
  const visible = (n) => {
    if (idx === last) return true;
    if (heldNow) return n.isOrigin || n.always || heldNow.has(n);
    const d = days[n.i];
    return d === undefined || Number.isNaN(d) || d <= cutDay;
  };
  api.addFilter(visible);
  // with the history file, a body's size follows what it held at that month end (the core's own formula)
  api.sizeOf((n, s) => {
    if (!heldNow || !s || n.isOrigin || n.waypoint) return s;
    const u = heldNow.get(n);
    if (u === undefined) return s;
    const bal = Number(u / SCALE) + Number(u % SCALE) / Number(SCALE);
    return 0.24 + 3.9 * Math.pow(bal / maxF, 0.36);
  });
  api.tipOf((n, tip) => {
    if (!heldNow || n.isOrigin) return;
    const u = heldNow.get(n);
    if (u === undefined) return;
    tip.u = u;
    tip.note = 'Held at the ' + monthEndWords(idx) + '.' + (n.always ? '' : ' On ' + dateWords(lastDay, true) + ': ' + api.fmt(n.u, 2) + ' Minima.');
  });

  /* ---------- the elements ---------- */
  if (!document.getElementById('tk-replay-style')) {
    const st = document.createElement('style');
    st.id = 'tk-replay-style';
    st.textContent = `
.tk-root .tk-replay { margin: 10px 0 0; padding: 12px 14px; border: 1px solid var(--tk-hair); border-radius: 12px; background: var(--tk-surface); color: var(--tk-ink); }
.tk-root .tk-replay-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; margin: 0 0 10px; }
.tk-root .tk-replay-head strong { font-size: 1rem; font-weight: 800; color: var(--tk-ink); }
.tk-root .tk-replay-count { font-size: 14px; font-weight: 600; color: var(--tk-ink); font-variant-numeric: tabular-nums; }
.tk-root .tk-replay-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
.d028-page .tk-root .tk-replay input.tk-replay-range {
    flex: 1 1 220px; min-width: 0; width: auto; height: 44px !important; min-height: 44px !important; margin: 0; padding: 0 !important;
    border: 0 !important; background: transparent !important; accent-color: var(--tk-accent); cursor: pointer;
}
.d028-page .tk-root .tk-replay button.tk-btn:not(.agent-fab) { min-width: 84px; }
.tk-root .tk-replay-scale { display: flex; justify-content: space-between; gap: 12px; margin: 6px 0 0; font-size: 13px; color: var(--tk-ink-3); }
.tk-root .tk-replay p.tk-replay-note { margin: 10px 0 0; font-size: 13px; line-height: 1.45; color: var(--tk-ink-2); }
@media (max-width: 700px) {
    .tk-root .tk-replay { padding: 10px 12px; }
    .tk-root .tk-replay-row { gap: 6px 8px; }
    .d028-page .tk-root .tk-replay input.tk-replay-range { flex: 1 1 100%; order: 3; height: 44px !important; min-height: 44px !important; }
    .d028-page .tk-root .tk-replay button.tk-btn:not(.agent-fab) { flex: 1 1 0; height: 44px !important; min-height: 44px !important; }
}`;
    document.head.appendChild(st);
  }

  const box = document.createElement('div');
  box.className = 'tk-replay';
  box.id = 'tk-replay';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Time replay');

  const head = document.createElement('div'); head.className = 'tk-replay-head';
  const dateEl = document.createElement('strong'); dateEl.id = 'tk-replay-date';
  const countEl = document.createElement('span'); countEl.id = 'tk-replay-count'; countEl.className = 'tk-replay-count';
  // an option: while the map fills, also draw each address's connection to the address it descends from
  const linkLab = document.createElement('label'); linkLab.className = 'tk-check';
  const linkBox = document.createElement('input'); linkBox.type = 'checkbox'; linkBox.id = 'tk-replay-links'; linkBox.setAttribute('role', 'switch');
  linkLab.append(linkBox, document.createTextNode(' Show connections'));
  // an option that comes with the history file: what moved between the drawn addresses in the chosen month
  const flowLab = document.createElement('label'); flowLab.className = 'tk-check'; flowLab.hidden = true;
  const flowBox = document.createElement('input'); flowBox.type = 'checkbox'; flowBox.id = 'tk-replay-flows'; flowBox.setAttribute('role', 'switch');
  flowLab.append(flowBox, document.createTextNode(' Flows of the month'));
  head.append(dateEl, linkLab, flowLab, countEl);

  const row = document.createElement('div'); row.className = 'tk-replay-row';
  const playBtn = document.createElement('button');
  playBtn.type = 'button'; playBtn.id = 'tk-replay-play'; playBtn.className = 'tk-btn tk-btn--primary';
  const range = document.createElement('input');
  range.type = 'range'; range.id = 'tk-replay-range'; range.className = 'tk-replay-range';
  range.min = '0'; range.max = String(last); range.step = '1'; range.value = String(last);
  range.setAttribute('aria-label', 'Date of the map');
  const todayBtn = document.createElement('button');
  todayBtn.type = 'button'; todayBtn.id = 'tk-replay-today'; todayBtn.className = 'tk-btn'; todayBtn.textContent = 'Latest';
  row.append(playBtn, range, todayBtn);

  const scale = document.createElement('div'); scale.className = 'tk-replay-scale';
  const s1 = document.createElement('span'); s1.textContent = dateWords(minDay, true);
  const s2 = document.createElement('span'); s2.textContent = dateWords(maxDay, true);
  scale.append(s1, s2);

  const note = document.createElement('p');
  note.id = 'tk-replay-note'; note.className = 'tk-replay-note';
  note.textContent = 'This shows when each address first appeared; balances are those of ' + dateWords(maxDay, true) + ', not the balances on the chosen date.';

  const flowNote = document.createElement('p');
  flowNote.id = 'tk-replay-flownote'; flowNote.className = 'tk-replay-note'; flowNote.hidden = true;

  box.append(head, row, scale, flowNote, note);
  slot.appendChild(box);

  /* ---------- the connections: one thin line from each address drawn to the nearest drawn address it descends from ---------- */
  let tree = null;
  function drawTree() {
    const T = S.three, THREE = api.THREE; if (!T || !THREE) return;
    if (!linkBox.checked) { if (tree && tree.visible) { tree.visible = false; api.dirty(); } return; }
    const pts = [];
    for (const n of S.nodes) {
      if (n.isOrigin || !api.shown(n) || n.drawSize === 0) continue;
      let p = n.parent;
      while (p && !p.isOrigin && (p.waypoint ? !S.showWay : !api.shown(p))) p = p.parent;   // past what is not drawn
      if (!p) continue;
      const a = api.bodyOf(n).pos, b = api.bodyOf(p).pos;
      if (a && b && a !== b) pts.push(a, b);
    }
    if (!tree) {
      tree = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.3, depthWrite: false }));
      tree.frustumCulled = false; T.scene.add(tree);
    }
    tree.geometry.dispose(); tree.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    tree.material.color.copy(api.palette().link);
    tree.visible = pts.length > 0;
    api.dirty();
  }
  api.on('paint', drawTree);

  /* ---------- the flows of the month: one line per pair of drawn addresses that moved Minima between them.
     The more moved, the stronger the line; it is strongest at the address that received. With an address
     chosen on the map, only its own flows. ---------- */
  let flowLines = null;
  function drawFlows() {
    const on = !!H && flowBox.checked;
    flowNote.hidden = !on;
    const T = S.three, THREE = api.THREE;
    if (!on) { if (flowLines && flowLines.visible) { flowLines.visible = false; api.dirty(); } return; }
    const sel = S.selected >= 0 ? S.nodes[S.selected] : null;
    const onMap = (n) => !!n && !!n.pos && (n.waypoint ? S.showWay : api.shown(n) && n.drawSize !== 0);
    const list = [];
    let sum = 0n, offCount = 0, offSum = 0n, top = 0;
    for (const f of flowsOf(idx)) {
      const a = f[0], b = f[1];
      if (sel && a !== sel && b !== sel) continue;
      const u = api.units(f[2]);
      if (!onMap(a) || !onMap(b)) { offCount++; offSum += u; continue; }
      const v = Number(f[2]) || 0;
      sum += u; if (v > top) top = v;
      list.push([api.bodyOf(a).pos, api.bodyOf(b).pos, v, v > 0 ? Math.max(0, Math.min(1, Number(f[3]) / v)) : 0.5]);
    }
    const pairs = (c) => api.commas(String(c)) + (c === 1 ? ' pair' : ' pairs');
    // a month whose stored figures stop before its last day (the last month stops at the day of the read) says that day;
    // after months without a day in the archive, the true stretch
    const early = new Date((steps[idx] + 1) * DAY).getUTCDate() !== 1;
    // the same when the month before stopped early: this step's flows then start the day after that stop
    // and when the day of the read falls just after the last month with blocks
    const late = idx > 0 && (H.gap[idx] || new Date((steps[idx - 1] + 1) * DAY).getUTCDate() !== 1
      || new Date(steps[idx] * DAY).toISOString().slice(0, 7) !== H.months[idx]);
    const when = late ? 'From ' + dateWords(steps[idx - 1] + 1, true) + ' to ' + dateWords(steps[idx], true)
      : 'In ' + monthName(H.months[idx]) + (early ? ' up to ' + dateWords(steps[idx], true) : '');
    const amount = (u) => api.fmt(u, u > 0n && u < SCALE ? undefined : 0);   // under 1 Minima, its decimals
    flowNote.textContent = when + ', about ' + amount(sum) + ' Minima moved between ' + pairs(list.length) + ' of drawn addresses'
      + (sel ? ' that include the chosen one' : '') + '.'
      + (offCount ? ' Another ' + amount(offSum) + ' moved between ' + pairs(offCount) + ' where at least one address is not drawn.' : '')
      + ' A stronger line means more Minima, and each line is strongest at the address that received. Addresses outside this map’s data are not counted.';
    if (!T || !THREE) return;
    const pos = [], col = [], c = api.palette().path;
    for (const [p, q, v, share] of list) {
      if (p === q) continue;   // two addresses drawn as one body
      const k = 0.15 + 0.8 * (top > 0 ? Math.log1p(v) / Math.log1p(top) : 0);
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      col.push(c.r, c.g, c.b, k * (0.25 + 0.75 * (1 - share)), c.r, c.g, c.b, k * (0.25 + 0.75 * share));
    }
    if (!flowLines) {
      flowLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
      flowLines.frustumCulled = false; T.scene.add(flowLines);
    }
    flowLines.geometry.dispose(); flowLines.geometry = new THREE.BufferGeometry();
    flowLines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    flowLines.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));   // the fourth is the strength
    flowLines.visible = pos.length > 0;
    api.dirty();
  }
  api.on('paint', drawFlows);
  // one kind of line at a time, so each can be read
  linkBox.addEventListener('change', () => { if (linkBox.checked) flowBox.checked = false; drawTree(); drawFlows(); });
  flowBox.addEventListener('change', () => { if (flowBox.checked) linkBox.checked = false; drawTree(); drawFlows(); });

  /* ---------- updating ---------- */
  function countDrawn() {
    let c = 0;
    for (const n of S.nodes) if (api.shown(n)) c++;
    return c;
  }
  function showText() {
    const words = labelFor(idx);
    dateEl.textContent = words;
    range.setAttribute('aria-valuetext', words);
    range.value = String(idx);
    const c = countDrawn(), more = notDrawn();
    countEl.textContent = api.commas(String(c)) + (c === 1 ? ' address' : ' addresses') + ' drawn'
      + (more ? ', ' + api.commas(String(more)) + ' more not drawn' : '');
    if (!S.three) drawFlows();   // no 3D view, so no paint event: the figures still follow the month
  }
  // the one place that draws: sizes and colours, never more than once per frame
  function flush() {
    if (paintRaf) { cancelAnimationFrame(paintRaf); paintRaf = 0; }
    const sel = S.selected >= 0 ? S.nodes[S.selected] : null;
    if (sel && !api.shown(sel)) api.select(null);   // the core repaints on its own
    else api.paint();
    showText();
  }
  function schedule() {
    if (paintRaf) return;
    paintRaf = requestAnimationFrame(() => { paintRaf = 0; flush(); });
  }
  function setIdx(i) {
    idx = Math.max(first, Math.min(last, i));
    cutDay = steps[idx];
    monthState(idx);
    range.value = String(idx);
    dateEl.textContent = labelFor(idx);
    range.setAttribute('aria-valuetext', labelFor(idx));
    todayBtn.disabled = idx === last && !playing;
  }
  function settle() {   // the wrap-up is heavier: only when a drag or a play ends
    flush();
    api.renderPanel();
  }

  /* ---------- play ---------- */
  function setPlayLabel() {
    if (reduce()) { playBtn.textContent = idx === last ? 'Start over' : 'Next step'; return; }
    playBtn.textContent = playing ? 'Pause' : idx === last ? 'Play again' : 'Play';
  }
  function stop() {
    if (!playing) return;
    playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    setIdx(idx); setPlayLabel();
    settle();
  }
  function frame(now) {
    if (!playing) return;
    const pos = from + (now - t0) * (last / PLAY_MS);
    if (pos >= last) { setIdx(last); stop(); return; }   // the last step is today: show it before stopping
    const i = Math.floor(pos);
    if (i !== idx) { setIdx(i); flush(); }
    raf = requestAnimationFrame(frame);
  }
  function start() {
    from = idx >= last ? first : idx;
    setIdx(from);
    flush();   // show the starting date at once
    playing = true; setPlayLabel();
    t0 = performance.now();
    raf = requestAnimationFrame(frame);
  }
  playBtn.addEventListener('click', () => {
    if (!asked) { playBtn.disabled = true; askHistory(() => { playBtn.disabled = false; press(); }); return; }
    press();
  });
  function press() {
    if (reduce()) {   // no animation: one step each press, then start over after the latest
      if (playing) { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
      setIdx(idx >= last ? first : idx + Math.max(1, Math.round((last - first) / 12)));
      setPlayLabel(); settle();
      return;
    }
    if (playing) stop(); else start();
  }
  todayBtn.addEventListener('click', () => {
    playing = false; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    setIdx(last); setPlayLabel(); settle();
  });

  /* ---------- the slider ---------- */
  range.addEventListener('input', () => {
    if (playing) { playing = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    setIdx(Number(range.value));
    setPlayLabel();
    schedule();
  });
  range.addEventListener('change', () => {
    setIdx(Number(range.value)); setPlayLabel(); settle();
    if (!asked) askHistory(() => { setPlayLabel(); settle(); });   // the month ends replace the first-seen steps
  });

  /* ---------- an address chosen from elsewhere that the date hides: go to today so it shows ---------- */
  api.on('select', (n) => {
    if (!n || visible(n)) return;
    playing = false; if (raf) { cancelAnimationFrame(raf); raf = 0; }
    setIdx(last); setPlayLabel(); settle();
  });

  setIdx(last);
  setPlayLabel();
  showText();
}
