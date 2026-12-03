/* Feature: a sortable table of the addresses drawn, for people who prefer rows to a map.
   Collapsed until asked, so the page pays nothing for it. At most 100 rows are in the page at a time. */
export default function (api) {
  const S = api.S, slot = api.slot('after');
  if (!slot) return;
  const PAGE = 100;

  if (!document.getElementById('tk-table-style')) {
    const st = document.createElement('style');
    st.id = 'tk-table-style';
    st.textContent = [
      '.tk-root .tk-tbl-bar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 0 0 10px; }',
      '.d028-page .tk-root .tk-tbl-bar input.tk-input { flex: 1 1 220px; font-family: Inter, ui-sans-serif, system-ui, sans-serif; font-size: 14px; }',
      '.tk-root .tk-tbl-count { margin: 0 0 8px !important; font-size: 13px !important; color: var(--tk-ink-2) !important; }',
      '.tk-root .tk-tbl-msg { margin: 0 0 10px !important; }',
      '.tk-root table.tk-tbl { table-layout: auto; }',
      '.tk-root table.tk-tbl td.tk-tbl-addr { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.tk-root table.tk-tbl tbody tr { cursor: pointer; }',
      '.tk-root table.tk-tbl tbody tr:hover { background: var(--tk-track); }',
      '.tk-root table.tk-tbl td, .tk-root table.tk-tbl th { font-size: 14px; }',
      '.tk-root table.tk-tbl th { padding: 2px 4px; }',
      '.d028-page .tk-root button.tk-tbl-sort:not(.agent-fab) {',
      '  display: inline-flex; align-items: center; gap: 4px; box-sizing: border-box; width: auto; height: auto !important; min-height: 36px !important; margin: 0; padding: 0 6px !important;',
      '  border: 0 !important; border-radius: 8px !important; background: transparent !important; color: var(--tk-ink-2) !important;',
      '  font: 700 13px/1.2 Inter, ui-sans-serif, system-ui, sans-serif; white-space: nowrap; cursor: pointer; box-shadow: none !important;',
      '}',
      '.d028-page .tk-root button.tk-tbl-sort:not(.agent-fab):hover { color: var(--tk-ink) !important; background: var(--tk-track) !important; }',
      '.tk-root th[aria-sort="ascending"] button.tk-tbl-sort, .tk-root th[aria-sort="descending"] button.tk-tbl-sort { color: var(--tk-ink) !important; }',
      '.d028-page .tk-root button.tk-tbl-name:not(.agent-fab) {',
      '  display: block; box-sizing: border-box; max-width: 100%; width: auto; height: auto !important; min-height: 32px !important; margin: 0; padding: 0 !important;',
      '  border: 0 !important; border-radius: 0 !important; background: transparent !important; color: var(--tk-ink) !important;',
      '  font: 500 13px/1.3 "JetBrains Mono", ui-monospace, monospace; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; box-shadow: none !important;',
      '}',
      '.tk-root table.tk-tbl td.tk-tbl-rank { color: var(--tk-ink-3); }',
      '@media (max-width: 700px) {',
      '  .tk-root table.tk-tbl .c-steps, .tk-root table.tk-tbl .c-links, .tk-root table.tk-tbl .c-seen { display: none; }',
      '  .tk-root table.tk-tbl td.tk-tbl-addr { max-width: 130px; }',
      '  .tk-root table.tk-tbl td, .tk-root table.tk-tbl th { padding-left: 4px; padding-right: 4px; }',
      '  .d028-page .tk-root button.tk-tbl-sort:not(.agent-fab) { min-height: 44px !important; padding: 0 4px !important; }',
      '  .d028-page .tk-root button.tk-tbl-name:not(.agent-fab) { min-height: 44px !important; }',
      '}',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* columns: key, heading, class, first-click direction (1 smallest first, -1 largest first) */
  const COLS = [
    { k: 'i', h: 'Rank', c: 'c-rank num', d: 1 },
    { k: 'name', h: 'Address or name', c: 'c-name', d: 1 },
    { k: 'ring', h: 'Ring', c: 'c-ring num', d: 1 },
    { k: 'hops', h: 'Steps from the origin', c: 'c-steps num', d: 1 },
    { k: 'u', h: 'Minima held', c: 'c-bal num', d: -1 },
    { k: 'share', h: 'Share of supply', c: 'c-share num', d: -1 },
    { k: 'links', h: 'Links', c: 'c-links num', d: -1 },
    { k: 'seen', h: 'First seen', c: 'c-seen', d: 1 },
  ];

  const sec = document.createElement('section');
  sec.className = 'devtools-panel tk-panel tk-table-panel';
  sec.id = 'tk-table-panel';
  sec.innerHTML =
    '<h2>All the addresses drawn</h2>'
    + '<p>The same addresses as on the map, as rows you can sort. Pick a row to find that address on the map.</p>'
    + '<button type="button" class="tk-btn" id="tk-table-toggle" aria-expanded="false" aria-controls="tk-table-body">Show the table</button>'
    + '<div id="tk-table-body" hidden>'
    + '<div class="tk-tbl-bar">'
    + '<input class="tk-input" id="tk-table-filter" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="Filter by address or name" aria-label="Filter the table by address or name">'
    + '<button type="button" class="tk-btn" id="tk-table-csv">Copy as CSV</button>'
    + '</div>'
    + '<p class="tk-msg tk-tbl-msg" id="tk-table-msg" role="status" hidden></p>'
    + '<p class="tk-tbl-count" id="tk-table-count" aria-live="polite"></p>'
    + '<div class="tk-table-wrap"><table class="tk-table tk-tbl" id="tk-table"><thead><tr id="tk-table-head"></tr></thead><tbody id="tk-table-rows"></tbody></table></div>'
    + '<div class="tk-card-actions" style="margin-top:10px"><button type="button" class="tk-btn" id="tk-table-more" hidden>Show 100 more</button></div>'
    + '</div>';
  slot.appendChild(sec);

  const $ = (id) => document.getElementById(id);
  const toggle = $('tk-table-toggle'), body = $('tk-table-body'), head = $('tk-table-head'), rowsEl = $('tk-table-rows');
  const countEl = $('tk-table-count'), moreBtn = $('tk-table-more'), filterEl = $('tk-table-filter'), msg = $('tk-table-msg');

  let open = false, sortKey = 'u', sortDir = -1, query = '', limit = PAGE, list = [], timer = 0;

  head.innerHTML = COLS.map((c) =>
    '<th scope="col" class="' + c.c + '" data-k="' + c.k + '"><button type="button" class="tk-tbl-sort" data-k="' + c.k + '">' + api.esc(c.h) + '<span aria-hidden="true" class="tk-tbl-arrow"></span></button></th>').join('');

  function markHead() {
    head.querySelectorAll('th').forEach((th) => {
      const on = th.dataset.k === sortKey;
      th.setAttribute('aria-sort', on ? (sortDir > 0 ? 'ascending' : 'descending') : 'none');
      th.querySelector('.tk-tbl-arrow').textContent = on ? (sortDir > 0 ? '▲' : '▼') : '';
    });
  }

  function cmpFor() {
    const dir = sortDir;
    if (sortKey === 'u' || sortKey === 'share') return (a, b) => (a.u < b.u ? -dir : a.u > b.u ? dir : a.i - b.i);
    if (sortKey === 'name') {
      const keys = new Map();
      const key = (n) => { let v = keys.get(n); if (v === undefined) { v = api.display(n).toLowerCase(); keys.set(n, v); } return v; };
      return (a, b) => { const x = key(a), y = key(b); return x < y ? -dir : x > y ? dir : a.i - b.i; };
    }
    if (sortKey === 'seen') return (a, b) => { const x = a.firstSeen || '', y = b.firstSeen || ''; return x < y ? -dir : x > y ? dir : a.i - b.i; };
    const num = sortKey === 'i' ? (n) => n.i : sortKey === 'ring' ? (n) => n.ringIdx : sortKey === 'hops' ? (n) => n.hops : (n) => n.links.length;
    return (a, b) => { const x = num(a), y = num(b); return x < y ? -dir : x > y ? dir : a.i - b.i; };
  }

  function buildList() {
    const q = query.trim().toLowerCase();
    let rows = S.nodes.filter((n) => api.shown(n));
    if (q) rows = rows.filter((n) => n.address.toLowerCase().includes(q) || api.nameOf(n).toLowerCase().includes(q));
    rows.sort(cmpFor());
    list = rows;
  }

  function drawRows() {
    const part = list.slice(0, limit), sel = S.selected;
    rowsEl.innerHTML = part.map((n) => {
      const steps = n.hops, name = api.display(n);
      return '<tr data-i="' + n.i + '"' + (n.i === sel ? ' class="is-on"' : '') + '>'
        + '<td class="num tk-tbl-rank c-rank">' + (n.i + 1) + '</td>'
        + '<td class="tk-tbl-addr c-name"><button type="button" class="tk-tbl-name" title="' + api.esc(n.address) + '">' + api.esc(name) + '</button></td>'
        + '<td class="num c-ring">' + api.esc(api.ringName(n.ringIdx)) + '</td>'
        + '<td class="num c-steps">' + steps + '</td>'
        + '<td class="num c-bal">' + api.fmt(n.u) + '</td>'
        + '<td class="num c-share">' + api.fmtPct(api.share(n.u)) + '</td>'
        + '<td class="num c-links">' + api.commas(String(n.links.length)) + '</td>'
        + '<td class="c-seen">' + api.esc(n.firstSeen || 'Not recorded') + '</td></tr>';
    }).join('');
    const total = list.length;
    countEl.textContent = total === 0
      ? (query.trim() ? 'No address matches. Clear the filter to see them all.' : 'No address is drawn. Lower the cutoff on the map to draw more.')
      : 'Showing ' + api.commas(String(part.length)) + ' of ' + api.commas(String(total)) + ' addresses' + (query.trim() ? ' that match the filter' : ' drawn') + '.';
    moreBtn.hidden = total <= limit;
  }

  function rebuild() { buildList(); markHead(); drawRows(); }

  toggle.addEventListener('click', () => {
    open = !open;
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.textContent = open ? 'Hide the table' : 'Show the table';
    if (open) { limit = PAGE; rebuild(); } else { rowsEl.innerHTML = ''; list = []; }
  });

  head.addEventListener('click', (e) => {
    const b = e.target.closest('button.tk-tbl-sort'); if (!b) return;
    const col = COLS.find((c) => c.k === b.dataset.k); if (!col) return;
    if (sortKey === col.k) sortDir = -sortDir; else { sortKey = col.k; sortDir = col.d; }
    limit = PAGE; rebuild();
  });

  moreBtn.addEventListener('click', () => { limit += PAGE; drawRows(); });

  filterEl.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = filterEl.value; limit = PAGE; rebuild(); }, 200);
  });

  rowsEl.addEventListener('click', (e) => {
    const tr = e.target.closest('tr'); if (!tr) return;
    const n = S.nodes[Number(tr.dataset.i)]; if (!n) return;
    api.select(n, true);
    if (api.stage) api.stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  /* CSV: for the rows drawn (all that match the filter, not only the 100 in view), to the clipboard only */
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;   // a name must never run as a spreadsheet formula
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  $('tk-table-csv').addEventListener('click', async () => {
    msg.hidden = true;
    if (!list.length) { msg.textContent = 'There are no rows to copy. Clear the filter or lower the cutoff on the map first.'; msg.hidden = false; return; }
    const lines = ['address,name,ring,steps,balance,share_percent'];
    for (const n of list) {
      lines.push([n.address, api.nameOf(n), n.ringIdx === 21 ? '20+' : n.ringIdx, n.hops,
        n.balance != null ? n.balance : api.fmt(n.u, api.money().DEC), api.share(n.u).toFixed(8)].map(csvCell).join(','));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      msg.textContent = 'Copied ' + api.commas(String(list.length)) + ' rows. Paste them into a spreadsheet.';
    } catch (e) {
      msg.textContent = 'Your browser did not allow copying. Allow clipboard access for this page, then press "Copy as CSV" again.';
    }
    msg.hidden = false;
  });

  api.on('panel', () => { if (open) rebuild(); });
  api.on('select', () => {
    if (!open) return;
    rowsEl.querySelectorAll('tr.is-on').forEach((tr) => tr.classList.remove('is-on'));
    if (S.selected >= 0) { const tr = rowsEl.querySelector('tr[data-i="' + S.selected + '"]'); if (tr) tr.classList.add('is-on'); }
  });

  markHead();
}
