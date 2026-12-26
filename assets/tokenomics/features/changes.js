/* Tokenomics map feature: who grew and who shrank over the period chosen.
 *
 * Needs "pastBalances" (periods of days) or "previousGeneratedAt" with "prevBalance" (all time: since the
 * figures read before); with neither, this feature shows nothing. "Period" and "Show" in weight.js drive it
 * (the 'period' event). With the changes shown, bodies that hold more or less than at the period's start
 * take one of two colours that are not the ring colours, the others are dimmed; the pop-up says what
 * changed for the address that is picked; the wrap-up lists who grew and who shrank the most.
 * The words always say "grew" or "shrank": the colour is never the only sign. Exact BigInt arithmetic.
 */
export default function (api) {
  const S = api.S, esc = api.esc, THREE = api.THREE;
  const meta = api.slot('meta');
  const prevAt = S && S.data ? S.data.previousGeneratedAt : null;
  const PB = S && S.data && S.data.pastBalances && Array.isArray(S.data.pastBalances.days) ? S.data.pastBalances : null;
  if (!meta || (!prevAt && !PB) || !S.nodes) return;

  /* ---- what each address held at the start of the period chosen (features/weight.js: "Period" and "Show") ----
   * A period of days takes the balances the data carries for that many days back ("past" on a node, only where one
   * differs from today; data.pastBalances names the days). "all time" has no start: it shows the changes since the
   * figures read before these ones ("prevBalance"), as the page always did. */
  const cache = new Map();
  function deltaFor(days) {
    if (cache.has(days)) return cache.get(days);
    let out = null;
    if (!days && prevAt) {
      out = new Map();
      S.nodes.forEach((n) => {
        if (n.prevBalance == null) return;
        try { const prev = api.units(n.prevBalance); out.set(n, { prev, d: n.u - prev }); } catch (e) { /* unreadable: not recorded */ }
      });
    } else if (days && PB) {
      const k = PB.days.indexOf(days);
      if (k >= 0 && PB.blocks && PB.blocks[k] != null) {
        out = new Map();
        S.nodes.forEach((n) => {
          if (Array.isArray(n.past)) {
            if (n.past[k] == null) return;   // not known for this address at that point
            try { const prev = api.units(String(n.past[k])); out.set(n, { prev, d: n.u - prev }); } catch (e) { /* unreadable */ }
          } else out.set(n, { prev: n.u, d: 0n });   // the same then as now
        });
      }
    }
    cache.set(days, out);
    return out;
  }
  let days = S.period ? Number(S.period.days) || 0 : 0;
  let delta = deltaFor(days);

  const date = new Date(prevAt);
  const when = !prevAt || isNaN(date.getTime()) ? 'the figures read before' :date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const untilIso = (PB && PB.until) || (S.data.recent && S.data.recent.until) || null;
  const readDay = untilIso && !isNaN(Date.parse(untilIso)) ? new Date(untilIso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : 'the day the figures were read';
  // the period in words: "since 25 December 2026" (the figures read before) or "in the 7 days up to 26 December 2026"
  const periodWords = () => (!days ? 'since ' + when : 'in the ' + (days === 1 ? '24 hours' : days + ' days') + ' up to ' + readDay);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const abs = (x) => (x < 0n ? -x : x);
  const count = (k, one, many) => api.commas(String(k)) + ' ' + (k === 1 ? one : many);
  function phrase(x) {       // the change in words, with the amount
    if (!x) return 'not recorded';
    if (x.d === 0n) return 'no change';
    if (x.d > 0n && x.prev === 0n) return 'new address, +' + api.fmt(x.d) + ' MINIMA';
    return x.d > 0n ? 'grew, +' + api.fmt(x.d) + ' MINIMA' : 'shrank, -' + api.fmt(-x.d) + ' MINIMA';
  }

  /* ---- style: a warm pole for less, a cool one for more, in both views ---- */
  if (!document.getElementById('tk-changes-style')) {
    const st = document.createElement('style');
    st.id = 'tk-changes-style';
    st.textContent = [
      '.tk-root { --tk-chg-up: #b79bff; --tk-chg-down: #ff9440; }',
      '.tk-root[data-tk-theme="light"] { --tk-chg-up: #6d28d9; --tk-chg-down: #c2410c; }',
      '.tk-root .tk-chg-legend { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; font-size: 13px; color: var(--tk-ink-2); }',
      '.tk-root .tk-chg-legend span { display: inline-flex; align-items: center; gap: 6px; }',
      '.tk-root .tk-chg-dot { display: inline-block; flex: 0 0 auto; width: 12px; height: 12px; border-radius: 50%; background: var(--tk-dim); border: 1px solid var(--tk-control-line); box-sizing: border-box; }',
      '.tk-root .tk-chg-dot--up { background: var(--tk-chg-up); border-color: var(--tk-chg-up); }',
      '.tk-root .tk-chg-dot--down { background: var(--tk-chg-down); border-color: var(--tk-chg-down); border-radius: 2px; }',
      '.tk-root .tk-chg-card { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--tk-hair); }',
      '.tk-root .tk-chg-card p { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin: 0; font-size: 14px; line-height: 1.45; color: var(--tk-ink-2); }',
      '.tk-root .tk-chg-card p strong { color: var(--tk-ink); font-weight: 700; font-variant-numeric: tabular-nums; }',
      '.tk-root .tk-chg-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 24px; }',
      '.tk-root .tk-chg-cols h4 { margin: 8px 0 4px; font-size: 1rem; font-weight: 800; color: var(--tk-ink); }',
      '.tk-root .tk-chg-list { list-style: none; margin: 0; padding: 0; }',
      '.tk-root .tk-chg-list .tk-chg-none { padding: 10px 8px; font-size: 14px; color: var(--tk-ink-2); }',
      '.d028-page .tk-root button.tk-chg-btn:not(.agent-fab) { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 8px; align-items: center; width: 100%;'
        + ' height: auto !important; min-height: 44px !important; padding: 4px 8px !important; margin: 0;'
        + ' border: 0 !important; border-bottom: 1px solid var(--tk-hair) !important; border-radius: 0 !important; background: transparent !important;'
        + ' color: var(--tk-ink) !important; font: 500 14px/1.3 Inter, ui-sans-serif, system-ui, sans-serif; text-align: left; cursor: pointer; box-shadow: none !important;'
        + ' font-variant-numeric: tabular-nums; }',
      '.d028-page .tk-root button.tk-chg-btn:not(.agent-fab):hover { background: var(--tk-track) !important; }',
      '.tk-root .tk-chg-rank { color: var(--tk-ink-3); }',
      '.tk-root .tk-chg-name { font-family: "JetBrains Mono", ui-monospace, monospace; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.tk-root .tk-chg-amt { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; white-space: nowrap; }',
      '@media (max-width: 700px) {',
      '  .tk-root .tk-chg-cols { grid-template-columns: minmax(0, 1fr); }',
      '  .tk-root .tk-chg-card { margin-top: 10px; padding-top: 10px; }',
      '}',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---- the legend (shown with the changes; "Show" in features/weight.js turns them on) ---- */
  let on = !!(S.period && S.period.mode && S.period.mode !== 'tx');
  const legend = document.createElement('span');
  legend.className = 'tk-chg-legend'; legend.id = 'tk-changes-legend'; legend.hidden = true;
  legend.innerHTML = '<span><i class="tk-chg-dot tk-chg-dot--up" aria-hidden="true"></i>Grew</span>'
    + '<span><i class="tk-chg-dot tk-chg-dot--down" aria-hidden="true"></i>Shrank</span>'
    + '<span><i class="tk-chg-dot" aria-hidden="true"></i>No change, dimmed</span>';
  meta.appendChild(legend);

  /* ---- the bodies ---- */
  const up = new THREE.Color(), down = new THREE.Color(), dim = new THREE.Color();
  let stale = true;
  function readColours() {
    try { up.set(api.css('--tk-chg-up') || '#b79bff'); } catch (e) { up.set('#b79bff'); }
    try { down.set(api.css('--tk-chg-down') || '#ff9440'); } catch (e) { down.set('#ff9440'); }
    try { dim.set(api.css('--tk-dim') || '#1b3e5e'); } catch (e) { dim.set('#1b3e5e'); }
  }
  api.colorOf((n, c) => {
    if (!on || !delta) return;
    if (stale) { readColours(); stale = false; }
    if (S.focus >= 0 && n.ringIdx !== S.focus && !n.isOrigin) return;   // outside the ring in focus: stays dimmed
    const x = delta.get(n);
    if (x && x.d > 0n) c.copy(up);
    else if (x && x.d < 0n) c.copy(down);
    else if (!n.isOrigin) c.lerp(dim, 0.8);
  });
  api.on('paint', () => { stale = true; });   // the view may change before the next paint

  /* ---- the pop-up ---- */
  const cardSlot = api.slot('card');
  let cardBox = null;
  if (cardSlot) {
    cardBox = document.createElement('div');
    cardBox.className = 'tk-chg-card'; cardBox.id = 'tk-changes-card'; cardBox.hidden = true;
    cardSlot.appendChild(cardBox);
  }
  function dot(x) { return '<i class="tk-chg-dot' + (x && x.d > 0n ? ' tk-chg-dot--up' : x && x.d < 0n ? ' tk-chg-dot--down' : '') + '" aria-hidden="true"></i>'; }
  function renderCard() {
    if (!cardBox) return;
    const n = on && S.selected >= 0 ? S.nodes[S.selected] : null;
    if (!n || !delta) { cardBox.hidden = true; cardBox.textContent = ''; return; }
    const x = delta.get(n);
    cardBox.innerHTML = '<p id="tk-changes-line">' + dot(x) + '<span>' + esc(cap(periodWords())) + ':</span> <strong>' + esc(phrase(x)) + '</strong></p>';
    cardBox.hidden = false;
  }

  /* ---- the wrap-up ---- */
  const analysis = api.slot('analysis');
  let panel = null;
  if (analysis) {
    panel = document.createElement('div');
    panel.className = 'tk-chg-panel'; panel.id = 'tk-changes-panel'; panel.hidden = true;
    panel.innerHTML = '<h3 id="tk-changes-title">Changes</h3><p id="tk-changes-sum"></p>'
      + '<div class="tk-chg-cols"><div><h4>Grew the most</h4><ol class="tk-chg-list" id="tk-changes-grew"></ol></div>'
      + '<div><h4>Shrank the most</h4><ol class="tk-chg-list" id="tk-changes-shrank"></ol></div></div>';
    analysis.appendChild(panel);
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-chg-i]'); if (!b) return;
      const n = S.nodes[Number(b.dataset.chgI)];
      if (!n) return;
      api.select(n, true);
      if (api.stage && api.stage.scrollIntoView) api.stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
  function rowsHtml(list, none) {
    if (!list.length) return '<li class="tk-chg-none">' + none + '</li>';
    return list.map((r, i) => {
      const isNew = r.x.d > 0n && r.x.prev === 0n;
      const words = r.x.d > 0n ? (isNew ? 'new, grew by ' : 'grew by ') : 'shrank by ';
      return '<li><button type="button" class="tk-chg-btn" data-chg-i="' + r.n.i + '"><span class="tk-chg-rank">' + (i + 1) + '</span>'
        + '<span class="tk-chg-name">' + esc(api.display(r.n)) + '</span>'
        + '<span class="tk-chg-amt">' + dot(r.x) + words + api.fmt(abs(r.x.d)) + '</span></button></li>';
    }).join('');
  }
  function renderLists() {
    if (!panel) return;
    if (!on) { panel.hidden = true; return; }
    const title = api.$('tk-changes-title');
    if (title) title.textContent = 'Changes ' + periodWords();
    if (!delta) {
      const sum0 = api.$('tk-changes-sum'), g0 = api.$('tk-changes-grew'), s0 = api.$('tk-changes-shrank');
      if (sum0) sum0.textContent = !days
        ? 'There are no earlier figures to compare with. Choose a period of days to see who grew and who shrank in it.'
        : 'These figures do not carry the balances of that period. Choose another period' + (prevAt ? ', or all time for the changes since the figures read before.' : '.');
      if (g0) g0.innerHTML = ''; if (s0) s0.innerHTML = '';
      panel.hidden = false; return;
    }
    const grew = [], shrank = [];
    let grewSum = 0n, shrankSum = 0n, fresh = 0;
    for (const n of S.nodes) {
      const x = delta.get(n);
      if (!x || x.d === 0n || !api.shown(n)) continue;
      if (x.d > 0n) { grew.push({ n, x }); grewSum += x.d; if (x.prev === 0n) fresh++; }
      else { shrank.push({ n, x }); shrankSum -= x.d; }
    }
    const most = (a, b) => { const p = abs(a.x.d), q = abs(b.x.d); return p < q ? 1 : p > q ? -1 : 0; };
    grew.sort(most); shrank.sort(most);
    const sum = api.$('tk-changes-sum'), g = api.$('tk-changes-grew'), s = api.$('tk-changes-shrank');
    if (sum) {
      sum.textContent = !grew.length && !shrank.length
        ? 'No address drawn on the map changed its balance ' + periodWords() + '.'
        : cap(periodWords()) + ', among the addresses drawn, ' + count(grew.length, 'address', 'addresses') + ' grew by ' + api.fmt(grewSum) + ' MINIMA in all and '
          + count(shrank.length, 'address', 'addresses') + ' shrank by ' + api.fmt(shrankSum) + ' MINIMA in all.'
          + (fresh ? ' Of those that grew, ' + count(fresh, 'is a new address.', 'are new addresses.') : '');
      // the map draws only the addresses that hold enough when the figures are read: one that fell below is not listed
      const minHeld = S.data.threshold && S.data.threshold.minBalance;
      if (Number(minHeld) > 0) sum.textContent += ' The map draws only addresses holding at least ' + api.commas(String(minHeld)) + ' MINIMA when the figures were read, so an address that fell below that is not listed here.';
    }
    if (g) g.innerHTML = rowsHtml(grew.slice(0, 5), 'No address grew.');
    if (s) s.innerHTML = rowsHtml(shrank.slice(0, 5), 'No address shrank.');
    panel.hidden = false;
  }

  /* ---- keeping it in step ---- */
  api.on('period', (p) => {
    days = p ? Number(p.days) || 0 : 0;
    on = !!(p && p.mode && p.mode !== 'tx');
    delta = deltaFor(days); stale = true;
    legend.hidden = !on || !delta;
    api.paint();
    renderLists(); renderCard();
  });
  api.on('select', () => renderCard());
  api.on('panel', () => renderLists());
}
