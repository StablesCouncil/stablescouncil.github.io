/* Feature: a link that opens the map on one address.
   The page address carries the address as #a-<address> (only letters, digits and hyphens survive on the
   hosting). Opening such a link selects the address and flies to it. */
export default function (api) {
  const S = api.S, root = api.root, cardSlot = api.slot('card'), stageSlot = api.slot('stage');
  const PREFIX = '#a-';

  if (!document.getElementById('tk-share-style')) {
    const st = document.createElement('style');
    st.id = 'tk-share-style';
    st.textContent = [
      '.tk-root .tk-share-wrap { margin-top: 10px; }',
      '.tk-root .tk-share-wrap .tk-btn { width: 100%; }',
      '.tk-root .tk-share-link { margin: 8px 0 0; font: 500 13px/1.5 "JetBrains Mono", ui-monospace, monospace; word-break: break-all; color: var(--tk-ink); user-select: all; }',
      '.tk-root .tk-share-note p { margin: 0 0 10px; font-size: 14px; color: var(--tk-ink); }',
    ].join('\n');
    document.head.appendChild(st);
  }

  /* the copy button, in the pop-up */
  let btn = null, linkText = null;
  const LABEL = 'Copy link to this address', DONE = 'Link copied';
  if (cardSlot) {
    const wrap = document.createElement('div');
    wrap.className = 'tk-share-wrap';
    wrap.id = 'tk-share-wrap';
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'tk-btn'; btn.id = 'tk-share-copy'; btn.textContent = LABEL;
    linkText = document.createElement('p');
    linkText.className = 'tk-share-link'; linkText.id = 'tk-share-link'; linkText.hidden = true;
    wrap.appendChild(btn); wrap.appendChild(linkText);
    cardSlot.appendChild(wrap);
    btn.addEventListener('click', async () => {
      const url = linkFor(selectedNode());
      if (!url) return;
      linkText.hidden = true;
      try {
        await navigator.clipboard.writeText(url);
        btn.textContent = DONE;
      } catch (e) {
        // no clipboard here: show the link itself so it can be selected and copied by hand
        linkText.textContent = url; linkText.hidden = false;
        try { const r = document.createRange(); r.selectNodeContents(linkText); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); } catch (e2) { /* the text is still there to select */ }
        btn.textContent = LABEL;
      }
    });
  }

  /* the message for an address that is not on the map, where the pop-up would be */
  let note = null, noteText = null;
  if (stageSlot) {
    note = document.createElement('div');
    note.className = 'tk-card tk-share-note'; note.id = 'tk-share-note'; note.setAttribute('role', 'status'); note.hidden = true;
    const head = document.createElement('div'); head.className = 'tk-card-head';
    const h = document.createElement('h3'); h.textContent = 'Address not on this map';
    const x = document.createElement('button'); x.type = 'button'; x.className = 'tk-btn tk-card-close'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
    x.addEventListener('click', () => { note.hidden = true; });
    head.appendChild(h); head.appendChild(x);
    noteText = document.createElement('p'); noteText.id = 'tk-share-note-text';
    note.appendChild(head); note.appendChild(noteText);
    stageSlot.appendChild(note);
  }
  function showNote(text) { if (note) { noteText.textContent = text; note.hidden = false; } }
  function hideNote() { if (note) note.hidden = true; }

  function selectedNode() { return S.selected >= 0 ? S.nodes[S.selected] : null; }
  function baseUrl() { return location.href.split('#')[0]; }
  function linkFor(n) { return n ? baseUrl() + PREFIX + n.address : ''; }

  /* the page address follows the selection, without adding history entries */
  let writing = false;
  function setHash(h) {
    const want = h || '';
    if ((location.hash || '') === want) return;
    writing = true;
    try { history.replaceState(null, '', location.pathname + location.search + want); }
    catch (e) { try { location.hash = want; } catch (e2) { /* nothing more to do */ } }
    // a hash set by location.hash fires hashchange after this call; let it pass as ours
    setTimeout(() => { writing = false; }, 0);
  }

  function addressFromHash() {
    const m = /^#a-([0-9A-Za-z]+)$/.exec(location.hash || '');
    return m ? m[1] : null;
  }
  function openFromHash() {
    const a = addressFromHash();
    if (!a) return;
    const n = S.byAddr.get(a.toLowerCase());
    if (!n) { showNote('That address is not on this map. Check the link for a missing or changed character, or paste the address into the search box above.'); return; }
    if (n.waypoint) { showNote('That address moved Minima but holds none now, so it has no body on the map. Check the link, or search for another address in the search box above.'); return; }
    hideNote();
    if (S.selected === n.i) return;
    api.select(n, true);
  }

  api.on('select', (n) => {
    if (btn) { btn.textContent = LABEL; linkText.hidden = true; }
    if (n) { hideNote(); setHash(PREFIX + n.address); }
    else if (addressFromHash() || location.hash === '#') { hideNote(); setHash(''); }
    else hideNote();
  });

  window.addEventListener('hashchange', () => {
    if (writing) return;
    if (!addressFromHash()) { hideNote(); return; }
    openFromHash();
  });

  openFromHash();
}
