/* Tokenomics map feature: time replay.
 * A date slider under the map. Each address is drawn only if it first appeared on or before the chosen
 * date, so a person watches Minima spread outward from the origin. Balances stay today's.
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
  const weekly = span <= 730;
  const steps = [];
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
  const last = steps.length - 1;

  function dateWords(day, withDay) {
    const d = new Date(day * DAY);
    return (withDay ? d.getUTCDate() + ' ' : '') + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }
  function labelFor(i) {
    if (i === last) return 'As of ' + dateWords(maxDay, true) + ' (latest)';
    return 'As of ' + dateWords(steps[i], weekly);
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
    const d = days[n.i];
    return d === undefined || Number.isNaN(d) || d <= cutDay;
  };
  api.addFilter(visible);

  /* ---------- the elements ---------- */
  if (!document.getElementById('tk-replay-style')) {
    const st = document.createElement('style');
    st.id = 'tk-replay-style';
    st.textContent = `
.tk-root .tk-replay { margin: 10px 0 0; padding: 12px 14px; border: 1px solid var(--tk-hair); border-radius: 12px; background: var(--tk-surface); color: var(--tk-ink); }
.tk-root .tk-replay-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 16px; margin: 0 0 10px; }
.tk-root .tk-replay-head strong { font-size: 15px; font-weight: 800; color: var(--tk-ink); }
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
  head.append(dateEl, linkLab, countEl);

  const row = document.createElement('div'); row.className = 'tk-replay-row';
  const playBtn = document.createElement('button');
  playBtn.type = 'button'; playBtn.id = 'tk-replay-play'; playBtn.className = 'tk-btn tk-btn--primary';
  const range = document.createElement('input');
  range.type = 'range'; range.id = 'tk-replay-range'; range.className = 'tk-replay-range';
  range.min = '0'; range.max = String(last); range.step = '1'; range.value = String(last);
  range.setAttribute('aria-label', 'Date of the map');
  const todayBtn = document.createElement('button');
  todayBtn.type = 'button'; todayBtn.id = 'tk-replay-today'; todayBtn.className = 'tk-btn'; todayBtn.textContent = 'Today';
  row.append(playBtn, range, todayBtn);

  const scale = document.createElement('div'); scale.className = 'tk-replay-scale';
  const s1 = document.createElement('span'); s1.textContent = dateWords(minDay, true);
  const s2 = document.createElement('span'); s2.textContent = dateWords(maxDay, true);
  scale.append(s1, s2);

  const note = document.createElement('p');
  note.id = 'tk-replay-note'; note.className = 'tk-replay-note';
  note.textContent = 'This shows when each address first appeared; balances are today’s, not the balances on that date.';

  box.append(head, row, scale, note);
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
  linkBox.addEventListener('change', () => { drawTree(); });
  api.on('paint', drawTree);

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
    const c = countDrawn();
    countEl.textContent = api.commas(String(c)) + (c === 1 ? ' address' : ' addresses') + ' drawn';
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
    idx = Math.max(0, Math.min(last, i));
    cutDay = steps[idx];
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
    from = idx >= last ? 0 : idx;
    setIdx(from);
    flush();   // show the starting date at once
    playing = true; setPlayLabel();
    t0 = performance.now();
    raf = requestAnimationFrame(frame);
  }
  playBtn.addEventListener('click', () => {
    if (reduce()) {   // no animation: one step each press, then start over after the latest
      if (playing) { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
      setIdx(idx >= last ? 0 : idx + Math.max(1, Math.round(last / 12)));
      setPlayLabel(); settle();
      return;
    }
    if (playing) stop(); else start();
  });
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
  range.addEventListener('change', () => { setIdx(Number(range.value)); setPlayLabel(); settle(); });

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
