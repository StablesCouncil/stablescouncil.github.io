/* Tokenomics map feature: group addresses by owner.
 *
 * An owner is a name carried by two or more addresses (the names are the core's: the file, the
 * community list, the viewer's own). With the switch on, each owner is drawn as one body where its
 * largest address sits, sized by what its addresses hold together; the pop-up lists the owner's
 * addresses; the wrap-up gets a "Largest owners" list. Sums are whole units (BigInt), never floats.
 */
export default function (api) {
  const S = api.S, esc = api.esc;
  const meta = api.slot('meta');
  if (!meta || !S || !S.nodes || !S.nodes.length) return;

  /* ---- the core's size law, from a combined balance (see prepare() in tokenomics.js) ---- */
  const SCALE = api.money().SCALE;
  let maxU = 1n;
  (S.inFile || S.nodes).forEach((n) => { if (!n.isOrigin && n.u > maxU) maxU = n.u; });
  const maxF = Number(maxU / SCALE) || 1;
  const sizeFor = (u) => 0.24 + 3.9 * Math.pow((Number(u / SCALE) + Number(u % SCALE) / Number(SCALE)) / maxF, 0.36);
  const bigFirst = (a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : 0);
  const count = (k, one, many) => api.commas(String(k)) + ' ' + (k === 1 ? one : many);

  /* ---- who belongs to whom. Redone at the start of every paint, because the cutoff and the other
     features' filters decide which addresses of an owner are drawn. ---- */
  let on = false, stale = true, possible = false;
  let groups = [], memberOf = new Map();
  function compute() {
    const byLabel = new Map();
    S.names.forEach((x, addr) => {
      const n = S.byAddr.get(addr);
      if (!n || n.waypoint || n.isOrigin || !x || !x.label) return;
      let list = byLabel.get(x.label);
      if (!list) byLabel.set(x.label, list = []);
      list.push(n);
    });
    groups = []; memberOf = new Map(); possible = false;
    byLabel.forEach((all, label) => {
      if (all.length < 2) return;
      possible = true;
      const members = all.filter((n) => api.shown(n)).sort(bigFirst);
      if (!members.length) return;
      const g = { label, all, members, lead: members[0], u: members.reduce((a, n) => a + n.u, 0n), size: 0 };
      g.size = sizeFor(g.u);
      all.forEach((n) => memberOf.set(n, g));
      groups.push(g);
    });
    groups.sort(bigFirst);
  }

  api.sizeOf((n, s) => {
    if (!on) return s;
    if (stale) { compute(); stale = false; }
    const g = memberOf.get(n);
    if (!g) return s;
    return n === g.lead ? (s > 0 ? g.size : s) : 0;
  });
  api.on('paint', () => { stale = true; });
  // a grouped address is drawn inside its owner's body: the mark, the links and the hover tip follow
  if (api.standIn) api.standIn((n) => { const g = on ? memberOf.get(n) : null; return g && g.lead.drawSize ? g.lead : null; });
  if (api.tipOf) api.tipOf((n, t) => {
    const g = on ? memberOf.get(n) : null; if (!g) return;
    t.title = g.label; t.u = g.u; t.note = count(g.members.length, 'address', 'addresses') + ' of one owner';
  });

  /* ---- style ---- */
  if (!document.getElementById('tk-owners-style')) {
    const st = document.createElement('style');
    st.id = 'tk-owners-style';
    st.textContent = [
      '.tk-root .tk-own-card { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--tk-hair); }',
      '.tk-root .tk-own-card p { margin: 0 0 8px; font-size: 14px; line-height: 1.45; color: var(--tk-ink-2); }',
      '.tk-root .tk-own-card dl { margin-bottom: 8px; }',
      '.tk-root .tk-own-card .tk-card-links { margin-bottom: 0; }',
      '.tk-root .tk-own-here { color: var(--tk-ink); font-weight: 700; }',
      '.tk-root .tk-own-top p { margin: 0 0 8px; }',
      '.tk-root .tk-own-labels { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }',
      '.tk-root .tk-own-labels > * { pointer-events: none; }',
      '@media (max-width: 700px) { .tk-root .tk-own-card { margin-top: 10px; padding-top: 10px; } }',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* ---- the switch ---- */
  const wrap = document.createElement('label');
  wrap.className = 'tk-check'; wrap.id = 'tk-owners-switch-wrap'; wrap.hidden = true;
  const input = document.createElement('input');
  input.type = 'checkbox'; input.id = 'tk-owners-switch';
  wrap.appendChild(input);
  wrap.appendChild(document.createTextNode(' Group addresses by owner'));
  meta.appendChild(wrap);

  /* ---- the pop-up: the owner of the address that is picked ---- */
  const cardSlot = api.slot('card');
  let cardBox = null;
  if (cardSlot) {
    cardBox = document.createElement('div');
    cardBox.className = 'tk-own-card'; cardBox.id = 'tk-owners-card'; cardBox.hidden = true;
    cardSlot.appendChild(cardBox);
    cardBox.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-own-i]'); if (!b) return;
      const n = S.nodes[Number(b.dataset.ownI)];
      if (n) api.select(n, true);
    });
  }
  function renderCard() {
    if (!cardBox) return;
    const n = S.selected >= 0 ? S.nodes[S.selected] : null;
    const g = on && n ? memberOf.get(n) : null;
    if (!g) { cardBox.hidden = true; cardBox.textContent = ''; return; }
    const out = g.all.length - g.members.length;
    cardBox.innerHTML = '<h4>Owner: ' + esc(g.label) + '</h4>'
      + '<dl><dt>Addresses</dt><dd>' + api.commas(String(g.members.length)) + '</dd>'
      + '<dt>Combined balance</dt><dd>' + api.fmt(g.u) + ' MINIMA</dd>'
      + '<dt>Share of supply</dt><dd>' + api.fmtPct(api.share(g.u)) + '</dd></dl>'
      + (n !== g.lead ? '<p>While grouped, this address has no body of its own. The owner is drawn where its largest address sits.</p>' : '')
      + (out > 0 ? '<p>' + count(out, 'more address', 'more addresses') + ' of this owner left out as small holdings.</p>' : '')
      + '<h4>Its addresses, largest first</h4>'
      + '<ul class="tk-card-links" id="tk-owners-members">' + g.members.map((o) =>
        '<li><button type="button" class="tk-link-btn" data-own-i="' + o.i + '"' + (o === n ? ' aria-current="true"' : '') + '>'
        + '<span class="tk-top-addr' + (o === n ? ' tk-own-here' : '') + '">' + esc(api.shortAddr(o.address)) + '</span>'
        + '<span class="tk-top-ring">' + (o === n ? 'This one' : esc(api.ringName(o.ringIdx))) + '</span>'
        + '<span class="tk-top-bal">' + api.fmt(o.u, 0) + '</span></button></li>').join('') + '</ul>';
    cardBox.hidden = false;
  }

  /* ---- the wrap-up: owners and unnamed addresses ranked together ---- */
  const analysis = api.slot('analysis');
  let topBox = null;
  if (analysis) {
    topBox = document.createElement('div');
    topBox.className = 'tk-own-top'; topBox.id = 'tk-owners-top'; topBox.hidden = true;
    topBox.innerHTML = '<h3>Largest owners</h3><p id="tk-owners-sum"></p><ol class="tk-top" id="tk-owners-list"></ol>';
    analysis.appendChild(topBox);
    topBox.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-own-i]'); if (!b) return;
      const n = S.nodes[Number(b.dataset.ownI)];
      if (!n) return;
      api.select(n, true);
      if (api.stage && api.stage.scrollIntoView) api.stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
  function renderList() {
    if (!topBox) return;
    if (!on) { topBox.hidden = true; return; }
    const rows = groups.map((g) => ({ u: g.u, g }));
    let singles = 0, byAddress = 0n, seen = 0;
    for (const n of S.nodes) {            // largest first
      if (!api.shown(n)) continue;
      if (seen < 10) { byAddress += n.u; seen++; }
      if (!memberOf.has(n) && singles < 10) { rows.push({ u: n.u, n }); singles++; }
      if (seen >= 10 && singles >= 10) break;
    }
    rows.sort(bigFirst);
    const top = rows.slice(0, 10);
    const byOwner = top.reduce((a, r) => a + r.u, 0n);
    const sum = api.$('tk-owners-sum'), list = api.$('tk-owners-list');
    if (sum) sum.textContent = 'Counted by owner, the 10 largest hold ' + api.fmtPct(api.share(byOwner)) + ' of the supply. Counted address by address, the 10 largest hold '
      + api.fmtPct(api.share(byAddress)) + '. An owner is a name that several addresses carry.';
    if (list) list.innerHTML = top.map((r, i) => {
      const who = r.g ? r.g.lead : r.n;
      return '<li><button type="button" class="tk-top-btn" data-own-i="' + who.i + '"><span class="tk-top-rank">' + (i + 1) + '</span>'
        + '<span class="tk-top-addr">' + esc(r.g ? r.g.label : api.display(r.n)) + '</span>'
        + '<span class="tk-top-ring">' + (r.g ? count(r.g.members.length, 'address', 'addresses') : esc(api.ringName(r.n.ringIdx))) + '</span>'
        + '<span class="tk-top-bal">' + api.fmt(r.u, 0) + '</span><span class="tk-top-pct">' + api.fmtPct(api.share(r.u)) + '</span></button></li>';
    }).join('');
    topBox.hidden = false;
  }

  /* ---- labels: one per owner, on its body. The core labels the largest named addresses; here the
     labels of the hidden members are put away, and an owner the core did not label gets one. ---- */
  const stageSlot = api.slot('stage');
  let labelBox = null;
  const ownLabels = new Map();   // owner name -> element
  if (stageSlot) {
    labelBox = document.createElement('div');
    labelBox.className = 'tk-own-labels'; labelBox.id = 'tk-owners-labels'; labelBox.hidden = true;
    stageSlot.appendChild(labelBox);
  }
  api.on('frame', () => {
    if (!on || !S.three) { if (labelBox) labelBox.hidden = true; return; }
    const have = new Set();
    (Array.isArray(S.nameEls) ? S.nameEls : []).forEach((x) => {
      const g = x && x.n ? memberOf.get(x.n) : null;
      if (!g) return;
      if (x.n === g.lead) have.add(g.label); else if (x.el) x.el.hidden = true;
    });
    if (!labelBox) return;
    labelBox.hidden = false;
    const used = new Set();
    const w = api.stage.clientWidth, h = api.stage.clientHeight;
    groups.forEach((g) => {
      if (have.has(g.label) || !g.lead.drawSize) return;
      let el = ownLabels.get(g.label);
      if (!el) {
        el = document.createElement('span'); el.className = 'tk-name-label'; el.textContent = g.label;
        labelBox.appendChild(el); ownLabels.set(g.label, el);
      }
      used.add(g.label);
      const s = api.project(g.lead.pos);
      const off = s.z > 1 || s.x < 0 || s.y < 0 || s.x > w || s.y > h || (S.focus >= 0 && g.lead.ringIdx !== S.focus);
      el.hidden = off;
      if (!off) el.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y - api.pxSize(g.lead) - 5) + 'px) translate(-50%,-100%)';
    });
    ownLabels.forEach((el, label) => { if (!used.has(label)) el.hidden = true; });
  });

  /* ---- keeping it all in step ---- */
  function refresh() { compute(); stale = false; renderList(); renderCard(); }
  input.addEventListener('change', () => {
    on = input.checked;
    compute(); stale = false;
    api.paint();
    refresh();
  });
  api.on('select', () => { compute(); renderCard(); });
  api.on('panel', () => {               // names, the cutoff or a filter may have changed
    compute();
    wrap.hidden = !possible;
    if (!possible && on) { on = false; input.checked = false; api.paint(); }
    renderList(); renderCard();
  });
  compute();
  wrap.hidden = !possible;
}
