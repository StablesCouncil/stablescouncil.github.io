/* Feature: the one table of the addresses drawn, largest first: sortable, searchable, saved as CSV.
   It scrolls inside its own box. 100 rows are in the page at first, 100 more at each "Show 100 more". */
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
      '.tk-root .tk-tbl-scroll { max-height: 520px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--tk-ink-3) transparent; }',
      '.tk-root .tk-tbl-scroll table.tk-tbl thead th { position: sticky; top: 0; z-index: 1; background: var(--tk-surface); }',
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
      '.tk-root table.tk-tbl th.c-steps, .tk-root table.tk-tbl td.c-steps { text-align: center; }',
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
    '<h2>The addresses</h2>'
    + '<div id="tk-table-body">'
    + '<div class="tk-tbl-bar">'
    + '<input class="tk-input" id="tk-table-filter" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="Search by address or name" aria-label="Search the table by address or name">'
    + '<button type="button" class="tk-btn" id="tk-table-csv">Save as CSV</button>'
    + '</div>'
    + '<p class="tk-msg tk-tbl-msg" id="tk-table-msg" role="status" hidden></p>'
    + '<p class="tk-tbl-count" id="tk-table-count" aria-live="polite"></p>'
    + '<div class="tk-table-wrap tk-tbl-scroll" id="tk-table-scroll" tabindex="0" aria-label="The addresses, scroll for more"><table class="tk-table tk-tbl" id="tk-table"><thead><tr id="tk-table-head"></tr></thead><tbody id="tk-table-rows"></tbody></table></div>'
    + '<div class="tk-card-actions" style="margin-top:10px"><button type="button" class="tk-btn" id="tk-table-more" hidden>Show 100 more</button></div>'
    + '</div>';
  slot.appendChild(sec);

  const $ = (id) => document.getElementById(id);
  const head = $('tk-table-head'), rowsEl = $('tk-table-rows');
  const countEl = $('tk-table-count'), moreBtn = $('tk-table-more'), filterEl = $('tk-table-filter'), msg = $('tk-table-msg');

  let open = true, sortKey = 'u', sortDir = -1, query = '', limit = PAGE, list = [], timer = 0;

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
      ? (query.trim() ? 'No address matches. Clear the search to see them all.' : 'No address is drawn. Choose a smaller holding in the settings above the map to draw more.')
      : 'Showing ' + api.commas(String(part.length)) + ' of ' + api.commas(String(total)) + ' addresses' + (query.trim() ? ' that match the search' : ' drawn') + '.';
    moreBtn.hidden = total <= limit;
  }

  function rebuild() { buildList(); markHead(); drawRows(); }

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

  /* CSV: every row of the table as it stands (the search and the sort applied, not only the rows in view), saved as a file */
  const NL = String.fromCharCode(10), CR = String.fromCharCode(13), TAB = String.fromCharCode(9);
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if ('=+-@'.includes(s.charAt(0)) && s !== '' || s.charAt(0) === TAB || s.charAt(0) === CR) s = "'" + s;   // a name must never run as a spreadsheet formula
    return s.includes('"') || s.includes(',') || s.includes(NL) || s.includes(CR) ? '"' + s.split('"').join('""') + '"' : s;
  }
  $('tk-table-csv').addEventListener('click', () => {
    msg.hidden = true;
    if (!list.length) { msg.textContent = 'There are no rows to save. Clear the search or choose a smaller holding in the settings above the map first.'; msg.hidden = false; return; }
    const lines = ['rank,address,name,ring,steps,balance,share_percent,links,first_seen'];
    for (const n of list) {
      lines.push([n.i + 1, n.address, api.nameOf(n), n.ringIdx === 21 ? '20+' : n.ringIdx, n.hops,
        n.balance != null ? n.balance : api.fmt(n.u, api.money().DEC), api.share(n.u).toFixed(8), n.links.length, n.firstSeen || ''].map(csvCell).join(','));
    }
    try {
      const url = URL.createObjectURL(new Blob([lines.join(CR + NL) + CR + NL], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'minima-addresses-block-' + (S.data && S.data.asOfBlock != null ? S.data.asOfBlock : 'map') + '.csv';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msg.textContent = 'Saved ' + api.commas(String(list.length)) + ' rows as ' + a.download + '. Look in your downloads.';
    } catch (e) {
      msg.textContent = 'Your browser did not save the file. Try again, or open the page in another browser.';
    }
    msg.hidden = false;
  });

  api.on('panel', () => { if (open) rebuild(); });
  api.on('select', () => {
    if (!open) return;
    rowsEl.querySelectorAll('tr.is-on').forEach((tr) => tr.classList.remove('is-on'));
    if (S.selected >= 0) { const tr = rowsEl.querySelector('tr[data-i="' + S.selected + '"]'); if (tr) tr.classList.add('is-on'); }
  });

  rebuild();
}
