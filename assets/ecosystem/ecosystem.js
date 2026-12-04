/* Stables ecosystem map: the page script.
 *
 * Reads ONE JSON file (schema: assets/ecosystem/SCHEMA.md) and draws it as one fixed map (founder, 2026-12-03):
 * every part sits where it acts. Left to right run the areas (the card, trading, the Bridge) over the grounds of
 * the networks (Minima, then Ethereum: the Bridge sits on their border). Back to front run the rows: who decides,
 * who runs it, what runs, where it runs. Each seat sits right above what it acts on.
 * The group switches and "Show test items" show or hide parts in place: nothing moves. Test items are drawn in the
 * faucet amber. Dragging moves the map; links stay faint until you point at or tap a part.
 * It shares the Tokenomics Map's Three.js and stylesheet, so the two Council tools read as one family.
 * The page only reads. It never builds, signs or posts a transaction.
 */
import * as THREE from '../tokenomics/vendor/three.module.min.js';
import { OrbitControls } from '../tokenomics/vendor/OrbitControls.js';

const DATA_URL = (typeof window.STABLES_ECOSYSTEM_DATA_URL === 'string' && window.STABLES_ECOSYSTEM_DATA_URL)
  || 'assets/ecosystem/ecosystem-registry.json';
const EXPLORERS = {
  minima: 'https://explorer.minima.global/address/',
  sepolia: 'https://sepolia.etherscan.io/address/',
  ethereum: 'https://etherscan.io/address/',
};
/* Anything marked "review" is not yet confirmed: the page leaves it out, unless a preview sets
   STABLES_ECOSYSTEM_REVIEW, which shows it with an "Awaiting confirmation" mark. */
const REVIEW_MODE = window.STABLES_ECOSYSTEM_REVIEW === true;
const NETWORK_NAMES = { minima: 'Minima network', sepolia: 'Sepolia (Ethereum test network)', ethereum: 'Ethereum', offchain: 'Off chain' };
const STATUS = {
  live: { label: 'Live on mainnet', short: 'Live' },
  test: { label: 'In test', short: 'In test' },
  upcoming: { label: 'Upcoming', short: 'Upcoming' },
};
const KIND_NAMES = {
  'governs': 'Governs', 'operates': 'Operates', 'signs-for': 'Signs for', 'pays-out': 'Pays out',
  'feeds': 'Feeds', 'bridges': 'Bridges', 'depends-on': 'Depends on', 'holds': 'Holds', 'issues': 'Issues', 'uses': 'Uses',
};
/* Each category has one shape. The legend draws the same shape in 2D (ICONS). */
const SHAPES = {
  'council': () => new THREE.DodecahedronGeometry(1, 0),
  'seat-or-role': () => new THREE.ConeGeometry(0.9, 1.7, 4).rotateY(Math.PI / 4),
  'contract-script': () => new THREE.BoxGeometry(1.45, 1.45, 1.45),
  'address': () => new THREE.OctahedronGeometry(1.05, 0),
  'token': () => new THREE.CylinderGeometry(1, 1, 0.34, 32).rotateX(Math.PI / 2),
  'app': () => new THREE.CapsuleGeometry(0.6, 1.0, 6, 16),
  'bot-or-program': () => new THREE.CylinderGeometry(0.95, 0.95, 0.9, 6),
  'server-service': () => new THREE.CylinderGeometry(0.8, 0.8, 1.6, 24),
  'outside-network': () => new THREE.TorusGeometry(0.9, 0.34, 12, 36).rotateX(Math.PI / 2),
};
const ICONS = {
  'council': '<path d="M12 2.5l9 6.6-3.4 10.6H6.4L3 9.1z"/>',
  'seat-or-role': '<path d="M12 3l9 17H3z"/>',
  'contract-script': '<rect x="4" y="4" width="16" height="16" rx="1.5"/>',
  'address': '<path d="M12 2.5l8 9.5-8 9.5-8-9.5z"/>',
  'token': '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5" fill="none" stroke="var(--ec-icon-cut)" stroke-width="2"/>',
  'app': '<rect x="7" y="2.5" width="10" height="19" rx="5"/>',
  'bot-or-program': '<path d="M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5z"/>',
  'server-service': '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v13c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-13c0 1.7-3.4 3-7.5 3s-7.5-1.3-7.5-3z"/>',
  'outside-network': '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="4"/>',
};
const LIFT = 2;                                                 // bodies float a little above the ground
const VIEW_DIR = new THREE.Vector3(0, 0.8, 0.6).normalize();   // the map is seen from the front, tilted, never turned

const $ = (id) => document.getElementById(id);
const root = $('tk-root');
const stage = $('tk-stage');
const panel = stage.closest('.tk-scene-panel');
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function icon(cat, extra) { return '<svg class="ec-icon' + (extra ? ' ' + extra : '') + '" viewBox="0 0 24 24" aria-hidden="true" style="color:var(--ec-cat-' + cat + ')" fill="currentColor">' + (ICONS[cat] || ICONS['address']) + '</svg>'; }
function testIcon() { return '<i class="ec-test-dot" aria-hidden="true"></i>'; }

/* ---------- state ---------- */
const S = {
  data: null, map: null, nodes: [], byId: new Map(), edges: [], cats: new Map(), clusters: [], clusterById: new Map(),
  hiddenCats: new Set(), hiddenStatus: new Set(), hiddenGroups: new Set(), showTest: false,
  selected: null, selectedEdge: null, hover: null, theme: 'dark', three: null, labelEls: [], bounds: null,
};
/* shown: allowed by the test toggle, the group switches and the filters. The Council always shows. */
/* The map shows each part as it will be once finished. "Show test items" swaps in the version in test today, in the same
   place, and adds the parts that exist only for testing. */
function inMode(n) { return S.showTest ? !n.testVersion : !n.testOnly; }
function shown(n) {
  if (n.layer === 0) return true;
  return inMode(n) && !S.hiddenGroups.has(n.cluster) && !S.hiddenCats.has(n.category) && !S.hiddenStatus.has(n.status);
}
function edgeOn(e) { return shown(e.a) && shown(e.b); }
/* A line saying a part runs on the Minima network crosses the whole map: it is drawn only when one of its ends is pointed at or chosen. */
function quiet(e) { return (e.a.ground || e.b.ground) && (e.kind === 'depends-on' || e.kind === 'uses' || e.a.id === 'minima-network' || e.b.id === 'minima-network'); }

function prepare(data) {
  (data.categories || []).forEach((c) => S.cats.set(c.id, c));
  S.map = data.map || { grounds: [], areas: [], rows: [], z0: -70, z1: 60 };
  S.nodes = (data.nodes || []).filter((n) => REVIEW_MODE || !n.review).map((n, i) => {
    const technical = { ...(n.technical || {}) };
    technical.addresses = (technical.addresses || []).filter((a) => REVIEW_MODE || !a.review);
    return { ...n, technical, i, layer: Number(n.layer) || 0, links: [] };
  });
  S.nodes.forEach((n) => S.byId.set(n.id, n));
  S.nodes.forEach((n) => { const f = n.testOf && S.byId.get(n.testOf); if (f) { n.finalVersion = f; f.testVersion = n; } });
  S.nodes.forEach((n) => {
    const p = n.place || { x: 0, z: 0 };
    n.pos = new THREE.Vector3(p.x, LIFT, p.z);
    // the networks sit on one row (where it runs): at the back of the map, or at the front for an older file
    const R = S.map.rows; n.ground = R.length > 0 && (S.map.ground === 'back' ? p.z <= R[0].z : p.z >= R[R.length - 1].z);
    n.focal = n.id === S.map.focal;
    n.size = n.focal ? 3.4 : n.layer === 0 ? 2.6 : n.category === 'outside-network' ? 2.8 : 2.0;
  });
  S.focal = S.nodes.find((n) => n.focal) || null;
  S.edges = (data.edges || []).map((e, i) => ({ ...e, i, a: S.byId.get(e.from), b: S.byId.get(e.to) })).filter((e) => e.a && e.b && e.a !== e.b);
  S.edges.forEach((e) => { e.a.links.push(e); e.b.links.push(e); });
  S.clusters = (data.clusters || []).filter((c) => c.id !== 'council');
  S.clusters.forEach((c) => S.clusterById.set(c.id, c));
  const xs = [...S.map.grounds.flatMap((g) => [g.x0, g.x1]), ...S.nodes.map((n) => n.pos.x)];
  S.bounds = { x0: Math.min(...xs), x1: Math.max(...xs), z0: S.map.z0, z1: S.map.z1 };
}

/* ---------- colours, read from the stylesheet so light and dark stay in one place ---------- */
function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
function catColor(c) { return new THREE.Color(css('--ec-cat-' + c) || '#ffffff'); }
function nodeColor(n) { return n.testOnly ? new THREE.Color(css('--ec-testonly') || '#fbbf24') : catColor(n.category); }

/* ---------- the scene ---------- */
function initScene() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); }
  catch (e) { return false; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = 'tk-canvas';
  renderer.domElement.setAttribute('aria-label', 'Map of the parts of the Stables ecosystem: who decides at the back, who runs each part, what runs, and the networks in front');
  renderer.domElement.setAttribute('role', 'img');
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.14;
  controls.enableRotate = false;                         // a drag moves the map; it never turns it (founder)
  controls.screenSpacePanning = false;                   // move over the ground, like a paper map
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.minDistance = 38; controls.maxDistance = 600;   // never so close that one body fills the map
  controls.zoomToCursor = true;
  scene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const top = new THREE.DirectionalLight(0xffffff, 1.6); top.position.set(0.3, 1, 0.6); scene.add(top);
  const side = new THREE.DirectionalLight(0xffffff, 0.6); side.position.set(-0.8, 0.2, -0.4); scene.add(side);

  // the grounds of the networks, and the outlines of the areas
  const M = S.map, depth = M.z1 - M.z0, zMid = (M.z0 + M.z1) / 2;
  const grounds = M.grounds.map((g) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(g.x1 - g.x0, depth).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    mesh.position.set((g.x0 + g.x1) / 2, 0, zMid); mesh.userData.id = g.id; scene.add(mesh); return mesh;
  });
  const rect = (x0, x1, z0, z1) => new THREE.BufferGeometry().setFromPoints([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => new THREE.Vector3(x, 0.08, z)));
  const areas = M.areas.map((a) => { const l = new THREE.Line(rect(a.x0, a.x1, a.z0 ?? M.z0 + 14, a.z1 ?? M.z1 - 4), new THREE.LineBasicMaterial({ transparent: true })); scene.add(l); return l; });
  // a path on the ground: the way a person's money goes, from one part through others to the last (founder, 2026-12-04)
  const paths = (M.paths || []).map((P) => {
    const ends = P.through.map((id) => S.byId.get(id)).filter(Boolean), grp = new THREE.Group(), W = 6;
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
    ends.forEach((n, k) => {
      const dot = new THREE.Mesh(new THREE.CircleGeometry(W / 2, 28).rotateX(-Math.PI / 2), mat); dot.position.set(n.pos.x, 0.05, n.pos.z); grp.add(dot);
      const m = ends[k + 1]; if (!m) return;
      const dx = m.pos.x - n.pos.x, dz = m.pos.z - n.pos.z, len = Math.hypot(dx, dz);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, W).rotateX(-Math.PI / 2), mat);
      strip.rotation.y = -Math.atan2(dz, dx); strip.position.set((n.pos.x + m.pos.x) / 2, 0.05, (n.pos.z + m.pos.z) / 2);
      grp.add(strip);
    });
    scene.add(grp);
    return { P, ends, grp, mat };
  });
  const borders = M.grounds.slice(1).map((g) => {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(g.x0, 0.1, M.z0), new THREE.Vector3(g.x0, 0.1, M.z1)]), new THREE.LineDashedMaterial({ dashSize: 2.2, gapSize: 1.6, transparent: true }));
    l.computeLineDistances(); scene.add(l); return l;
  });

  const geos = {};
  Object.keys(SHAPES).forEach((k) => { geos[k] = SHAPES[k](); });
  const haloLive = new THREE.TorusGeometry(1.55, 0.09, 8, 64).rotateX(Math.PI / 2);
  const haloTest = (() => {           // a broken ring: six arcs
    const parts = [];
    for (let k = 0; k < 6; k++) parts.push(new THREE.TorusGeometry(1.55, 0.09, 6, 10, Math.PI / 4.2).rotateZ(k * Math.PI / 3).rotateX(Math.PI / 2));
    return mergeGeos(parts);
  })();
  S.nodes.forEach((n) => {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(geos[n.category] || geos['address'], new THREE.MeshLambertMaterial({ transparent: true }));
    grp.add(body);
    const halo = new THREE.Mesh(n.status === 'test' ? haloTest : haloLive, new THREE.MeshBasicMaterial({ transparent: true }));
    grp.add(halo);
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(geos[n.category] || geos['address']), new THREE.LineBasicMaterial({ transparent: true }));
    grp.add(wire);
    grp.position.copy(n.pos); grp.scale.setScalar(n.size);
    scene.add(grp);
    n.obj = { grp, body, halo, wire };
  });
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 }));
  lines.frustumCulled = false; scene.add(lines);

  S.three = { renderer, scene, camera, controls, lines, grounds, areas, borders, paths, dirty: true, anim: null };
  controls.addEventListener('change', () => { keepInBounds(); S.three.dirty = true; });
  controls.addEventListener('start', () => { S.three.moved = true; });
  new ResizeObserver(resize).observe(stage);
  resize(); paint(); wirePointer();
  (function loop() {
    requestAnimationFrame(loop);
    const T = S.three;
    if (T.anim) stepAnim(); else controls.update();
    if (T.dirty) { T.dirty = false; renderer.render(scene, camera); placeOverlays(); }
  })();
  return true;
}
function mergeGeos(list) {
  const pos = [], idx = []; let base = 0;
  list.forEach((g) => {
    const p = g.attributes.position.array; for (let k = 0; k < p.length; k++) pos.push(p[k]);
    const ix = g.index ? g.index.array : [...Array(p.length / 3).keys()];
    for (let k = 0; k < ix.length; k++) idx.push(ix[k] + base);
    base += p.length / 3;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setIndex(idx); out.computeVertexNormals();
  return out;
}
/* Dragging never loses the map: the point the camera looks at stays over the map. */
function keepInBounds() {
  const T = S.three, B = S.bounds; if (!T || !B) return;
  const t = T.controls.target, x = Math.max(B.x0, Math.min(B.x1, t.x)), z = Math.max(B.z0, Math.min(B.z1, t.z));
  if (x !== t.x || z !== t.z || t.y !== 0) {
    const dx = x - t.x, dz = z - t.z, dy = -t.y;
    t.set(x, 0, z); T.camera.position.x += dx; T.camera.position.z += dz; T.camera.position.y += dy;
  }
}

// The pop-up is pinned to the screen (CSS), so the map's size and scroll never cut it (founder, 2026-12-03).
// On a wide screen it sits at the top of the map while that is in view and stays below the header once you scroll past.
function placeCard() {
  const card = $('tk-card');
  if (card.hidden || window.innerWidth <= 700) { card.style.left = card.style.top = card.style.maxHeight = ''; return; }
  const r = stage.getBoundingClientRect(), head = document.querySelector('.secondary-chrome-header');
  const full = panel.classList.contains('ec-full');
  const floor = (head && !full ? Math.max(0, head.getBoundingClientRect().bottom) : 0) + 12;
  const top = Math.round(Math.min(Math.max(r.top + 12, floor), window.innerHeight - 160));
  card.style.left = Math.max(12, Math.round(r.left) + 12) + 'px';
  card.style.top = top + 'px';
  card.style.maxHeight = (window.innerHeight - top - 12) + 'px';
}

function resize() {
  placeCard();
  const T = S.three, w = stage.clientWidth, h = stage.clientHeight;
  if (!T || !w || !h) return;
  T.renderer.setSize(w, h, false);
  T.camera.aspect = w / h;
  const cardOpen = !$('tk-card').hidden;
  if (w <= 700 && cardOpen) T.camera.setViewOffset(w, h, 0, Math.round(h * 0.25), w, h);
  else if (cardOpen) T.camera.setViewOffset(w, h, -Math.round(Math.min($('tk-card').offsetWidth + 24, w * 0.4) / 2), 0, w, h);
  else T.camera.clearViewOffset();
  T.camera.updateProjectionMatrix();
  T.controls.maxDistance = Math.max(200, home().d * 1.8);
  if (!T.moved && !T.anim) { const H = home(); T.camera.position.copy(H.pos); T.controls.target.copy(H.target); }
  T.dirty = true;
}

/* What is drawn and how bright: called when a switch, the selection, the pointer or the theme changes.
   Links stay faint until a part is pointed at or chosen; then its own links light up. */
function paint() {
  const T = S.three; if (!T) return;
  const dim = new THREE.Color(css('--tk-dim')), live = new THREE.Color(css('--ec-live')), test = new THREE.Color(css('--ec-test'));
  const focus = S.selected || S.hover, near = focus ? new Set(focus.links.flatMap((e) => [e.a, e.b])) : null;
  const se = S.selectedEdge;
  S.nodes.forEach((n) => {
    const { grp, body, halo, wire } = n.obj;
    const on = shown(n);
    grp.visible = on;
    if (!on) return;
    const lit = !focus && !se ? true : focus ? near.has(n) || n === focus : n === se.a || n === se.b;
    const c = nodeColor(n);
    body.material.color.copy(c).lerp(dim, lit ? 0 : 0.55);
    // upcoming parts are drawn as an outline with a faint fill, so they read as "not built yet"
    body.material.opacity = n.status === 'upcoming' ? 0.22 : 1;
    body.material.depthWrite = n.status !== 'upcoming';
    wire.visible = n.status === 'upcoming';
    wire.material.color.copy(c).lerp(dim, lit ? 0 : 0.5);
    halo.visible = n.status !== 'upcoming';
    halo.material.color.copy(n.status === 'live' ? live : test).lerp(dim, lit ? 0 : 0.6);
  });
  T.grounds.forEach((m) => { m.material.color.set(css('--ec-ground-' + m.userData.id) || '#1e3a5f'); m.material.opacity = 1; });
  T.areas.forEach((l) => { l.material.color.set(css('--ec-area')); l.material.opacity = 0.9; });
  T.borders.forEach((l) => { l.material.color.set(css('--ec-border')); l.material.opacity = 1; });
  // a path shows while every part on it is shown (a test version standing in for its finished part counts)
  const onMap = (n) => shown(n) || (n.testVersion && shown(n.testVersion));
  T.paths.forEach((q) => { q.grp.visible = q.ends.every(onMap); q.mat.color.set(css('--ec-path')); q.mat.opacity = 0.32; });
  const pts = [], cols = [], faint = new THREE.Color(css('--ec-line')).lerp(new THREE.Color(css('--tk-dim')), 0.45), hiC = new THREE.Color(css('--tk-link'));
  S.edges.forEach((e) => {
    if (!edgeOn(e)) return;
    const f = focus || (!se && S.focal), hi = se ? e === se : f ? e.a === f || e.b === f : false;
    if (quiet(e) && !hi) return;
    const c = hi ? hiC : faint;
    pts.push(e.a.pos, e.b.pos); cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
  });
  T.lines.geometry.dispose();
  T.lines.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  T.lines.geometry.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  T.dirty = true;
}

/* ---------- camera moves: one short glide, then still ---------- */
function glide(toPos, toTarget) {
  const T = S.three; if (!T) return;
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { T.camera.position.copy(toPos); T.controls.target.copy(toTarget); T.dirty = true; return; }
  T.anim = { t0: performance.now(), p0: T.camera.position.clone(), q0: T.controls.target.clone(), p1: toPos, q1: toTarget };
}
function stepAnim() {
  const T = S.three, a = T.anim;
  const k = Math.min(1, (performance.now() - a.t0) / 650), e = 1 - Math.pow(1 - k, 3);
  T.camera.position.lerpVectors(a.p0, a.p1, e); T.controls.target.lerpVectors(a.q0, a.q1, e);
  T.camera.lookAt(T.controls.target);
  T.dirty = true; if (k >= 1) T.anim = null;
}
/* The whole map in view. A phone shows the full depth and starts on the card; you drag to the rest. */
function distFor(halfW, halfD) {
  const T = S.three, t = Math.tan((T.camera.fov * Math.PI) / 360);
  return Math.max(halfW / (t * T.camera.aspect), (halfD * VIEW_DIR.z) / t) * 1.04;
}
function home() {
  const B = S.bounds, narrow = stage.clientWidth <= 700;
  // on a phone the map opens on the merchant wallet and what stands behind it
  const F = narrow && S.focal ? S.focal.pos : null;
  const halfW = narrow ? 40 : (B.x1 - B.x0) / 2 + 6, halfD = F ? 50 : (B.z1 - B.z0) / 2;
  const target = new THREE.Vector3(F ? F.x : (B.x0 + B.x1) / 2, 0, F ? F.z - 36 : (B.z0 + B.z1) / 2 + 2);
  let d = distFor(halfW, halfD);
  if (!narrow) {
    // the front edge is nearer the camera and looks wider: back away until all four corners of the map are in view
    const cam = S.three.camera.clone(), xs = [B.x0, B.x1], zs = [B.z0, B.z1];
    for (let k = 0; k < 24; k++) {
      cam.position.copy(target).add(VIEW_DIR.clone().multiplyScalar(d)); cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      const out = xs.some((x) => zs.some((z) => { const v = new THREE.Vector3(x, 0, z).project(cam); return Math.abs(v.x) > 0.97 || Math.abs(v.y) > 0.97; }));
      if (!out) break;
      d *= 1.05;
    }
  }
  return { target, d, pos: target.clone().add(VIEW_DIR.clone().multiplyScalar(d)) };
}
function viewAll() { const H = home(); S.three.moved = false; glide(H.pos, H.target); }
function viewAround(center, R) {
  const T = S.three; if (!T) return;
  T.moved = true;
  const target = new THREE.Vector3(center.x, 0, center.z);
  const d = Math.max(T.controls.minDistance, Math.min(T.camera.position.distanceTo(T.controls.target), distFor(R, R)));
  glide(target.clone().add(VIEW_DIR.clone().multiplyScalar(d)), target);
}
function viewNode(n) { viewAround(n.pos, 34); }

/* ---------- what is under the pointer (screen space, so small bodies and thin lines stay tappable) ---------- */
const tmp = new THREE.Vector3();
function project(pos) {
  const T = S.three; tmp.copy(pos).project(T.camera);
  return { x: (tmp.x + 1) / 2 * stage.clientWidth, y: (1 - tmp.y) / 2 * stage.clientHeight, z: tmp.z };
}
function pxSize(n) {
  const T = S.three, d = T.camera.position.distanceTo(n.pos) || 1;
  return 1.5 * n.size * (stage.clientHeight / 2) / (Math.tan((T.camera.fov * Math.PI) / 360) * d);
}
function pickNode(x, y, reach) {
  let best = null, bestScore = Infinity;
  for (const n of S.nodes) {
    if (!shown(n)) continue;
    const s = project(n.pos); if (s.z > 1 || s.z < -1) continue;
    const r = pxSize(n), d = Math.hypot(s.x - x, s.y - y);
    if (d > Math.max(r, reach)) continue;
    if (d - r < bestScore) { bestScore = d - r; best = n; }
  }
  return best;
}
function pickEdge(x, y, reach) {
  let best = null, bestD = reach;
  for (const e of S.edges) {
    if (!edgeOn(e) || (quiet(e) && e !== S.selectedEdge && !(S.selected && (e.a === S.selected || e.b === S.selected)))) continue;
    const p = project(e.a.pos), q = project(e.b.pos);
    if (p.z > 1 || q.z > 1) continue;
    const dx = q.x - p.x, dy = q.y - p.y, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / L));
    const d = Math.hypot(p.x + t * dx - x, p.y + t * dy - y);
    if (d < bestD) { bestD = d; best = e; }
  }
  return best;
}
function tapAt(x, y, touch) {
  const n = pickNode(x, y, touch ? 18 : 8);
  if (n) { select(n, false); return; }
  const ed = pickEdge(x, y, touch ? 14 : 7);
  if (ed) selectEdge(ed); else select(null);
}
function wirePointer() {
  const el = S.three.renderer.domElement, tip = $('tk-tip');
  let down = null, raf = 0, lastTap = null;
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; tip.hidden = true; });
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null;
    const now = performance.now();
    if (lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { lastTap = null; select(null); viewAll(); return; }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    const b = el.getBoundingClientRect();
    tapAt(e.clientX - b.left, e.clientY - b.top, e.pointerType !== 'mouse');
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      const n = pickNode(x, y, 8), ed = n ? null : pickEdge(x, y, 7);
      el.style.cursor = n || ed ? 'pointer' : 'grab';
      if (n !== S.hover) { S.hover = n; paint(); }
      if (!n && !ed) { tip.hidden = true; return; }
      tip.innerHTML = n
        ? '<strong class="ec-tip-name">' + esc(n.name) + '</strong><span>' + esc(catLabel(n.category)) + ' · ' + esc(n.testOnly ? 'Test item' : STATUS[n.status].short) + '</span>'
        : '<strong class="ec-tip-name">' + esc(kindName(ed.kind)) + '</strong><span>' + esc(ed.a.name) + ' to ' + esc(ed.b.name) + '</span>';
      tip.hidden = false;
      tip.style.left = Math.max(6, Math.min(x + 14, stage.clientWidth - tip.offsetWidth - 6)) + 'px';
      tip.style.top = Math.max(6, y - tip.offsetHeight - 10) + 'px';
    });
  });
  el.addEventListener('pointerleave', () => { tip.hidden = true; if (S.hover) { S.hover = null; paint(); } });
}
function catLabel(c) { const x = S.cats.get(c); return x ? x.label : c; }
function kindName(k) { return KIND_NAMES[k] || 'Linked'; }

/* ---------- labels: the map's own words first (areas, networks, rows), then the parts' names, never on top of each other ---------- */
function placeOverlays() {
  const box = $('tk-ring-labels'), M = S.map;
  if (!box.childElementCount) {
    const add = (text, cls, x, z) => { const b = document.createElement('span'); b.className = 'tk-ring-label ec-ring-label ' + cls; b.textContent = text; b.dataset.x = x; b.dataset.z = z; box.appendChild(b); };
    // an area with its own depth (the tokens box) carries its name on its own front edge
    M.areas.forEach((a) => add(a.label, 'ec-area-label' + (a.z1 != null ? ' ec-box-label' : ''), (a.x0 + a.x1) / 2, a.z1 ?? M.z1 - 4));
    // the first network's name ends at the border and the next one's starts there: "Minima network | Ethereum"
    // the networks' names sit just behind the back edge, above the parts on the horizon row
    M.grounds.forEach((g, k) => g.label && add(g.label, 'ec-ground-label' + (k === 0 && M.grounds.length > 1 ? ' ec-ground-label--end' : '') + (g.outside ? ' ec-ground-label--outside' : ''), k === 0 && M.grounds.length > 1 ? g.x1 - 2 : g.x0 + 2, M.z0 - 3));
    M.rows.forEach((r) => add(r.label, 'ec-row-label', S.bounds.x0 + 2, r.z));
    (M.paths || []).forEach((P) => { const a = S.byId.get(P.through[0]), b = S.byId.get(P.through[P.through.length - 1]); if (a && b) add(P.label, 'ec-area-label ec-path-label', (a.pos.x + b.pos.x) / 2, Math.max(a.pos.z, b.pos.z) + 8); });
    if (M.outsideLabel) add(M.outsideLabel.label, 'ec-area-label ec-ground-label--outside ec-outside-note', (M.outsideLabel.x0 + M.outsideLabel.x1) / 2, M.z0 - 10);
  }
  const sr = stage.getBoundingClientRect(), taken = [];
  [...box.children].forEach((b) => {
    const s = project(new THREE.Vector3(Number(b.dataset.x), 0, Number(b.dataset.z)));
    const end = b.classList.contains('ec-ground-label--end'), left = !end && (b.classList.contains('ec-ground-label') || b.classList.contains('ec-row-label'));
    b.hidden = s.z > 1 || s.y < 0 || s.y > stage.clientHeight || s.x > stage.clientWidth - 20 || (!left && s.x < 20);
    b.style.transform = 'translate(' + Math.round(Math.max(4, s.x)) + 'px,' + Math.round(s.y) + 'px) translate(' + (left ? '0' : end ? '-100%' : '-50%') + ',-50%)';
  });
  const hold = (el) => { const r = el.getBoundingClientRect(); if (r.width) taken.push({ x: r.left - sr.left - 2, y: r.top - sr.top - 2, w: r.width + 4, h: r.height + 4 }); };
  // the row names (who decides, who runs it...) give way to the parts: they are placed last
  [...box.children].forEach((b) => { if (!b.hidden && !b.classList.contains('ec-row-label')) hold(b); });
  const zoomBox = stage.querySelector('.tk-zoom'); if (zoomBox) hold(zoomBox);
  const hint = $('tk-hint'); if (hint && hint.offsetParent) hold(hint);
  const lbox = $('tk-name-labels');
  if (!S.labelEls.length) {
    S.nodes.forEach((n) => { const el = document.createElement('span'); el.className = 'tk-name-label ec-name-label' + (n.testOnly ? ' ec-test-label' : '') + (n.focal ? ' ec-focal-label' : '') + (n.outside ? ' ec-outside-label' : ''); el.textContent = n.short || n.name; lbox.appendChild(el); S.labelEls.push({ n, el }); });
  }
  const order = S.labelEls.slice().sort((p, q) => rank(q.n) - rank(p.n));
  order.forEach(({ n, el }) => {
    const s = project(n.pos);
    let off = !shown(n) || s.z > 1 || s.x < 0 || s.y < 0 || s.x > stage.clientWidth || s.y > stage.clientHeight;
    if (!off) {
      el.hidden = false;   // a hidden label measures 0 wide: show it before measuring (set again below)
      const w = el.offsetWidth || 80, h = el.offsetHeight || 20, pr = pxSize(n);
      const cx = Math.max(2, Math.min(s.x - w / 2, stage.clientWidth - w - 2));
      // above the part, then below it, then to its right or left when both are taken
      const spots = [[cx, s.y - pr - 4 - h], [cx, s.y + pr + 4], [s.x + pr + 5, s.y - h / 2], [s.x - pr - 5 - w, s.y - h / 2]]
        .filter(([x, y]) => x >= 2 && x + w <= stage.clientWidth - 2 && y >= 0 && y + h <= stage.clientHeight);
      const clash = ([x, y]) => taken.some((t) => x < t.x + t.w + 2 && x + w + 2 > t.x && y < t.y + t.h && y + h > t.y);
      const spot = n === S.selected ? spots[0] ?? [cx, s.y - pr - 4 - h] : spots.find((v) => !clash(v));
      if (spot === undefined) off = true;
      else { const [x, y] = spot; taken.push({ x, y, w, h }); el.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)'; }
    }
    el.hidden = off;
    el.classList.toggle('is-on', n === S.selected);
  });
  const bodies = S.nodes.filter(shown).map((n) => { const s = project(n.pos); return { x: s.x, y: s.y, r: pxSize(n) + 3 }; });
  [...box.querySelectorAll('.ec-row-label')].forEach((b) => {
    if (b.hidden) return;
    const r = b.getBoundingClientRect(), x = r.left - sr.left, y = r.top - sr.top;
    const hit = taken.some((t) => x < t.x + t.w && x + r.width > t.x && y < t.y + t.h && y + r.height > t.y)
      || bodies.some((c) => c.x + c.r > x && c.x - c.r < x + r.width && c.y + c.r > y && c.y - c.r < y + r.height);
    if (hit) b.hidden = true; else hold(b);
  });
  const mark = $('tk-mark'), n = S.selected;
  if (!n || !shown(n)) { mark.hidden = true; return; }
  const s = project(n.pos), r = Math.max(12, pxSize(n) + 6);
  mark.hidden = s.z > 1;
  mark.style.width = mark.style.height = r * 2 + 'px';
  mark.style.transform = 'translate(' + (s.x - r) + 'px,' + (s.y - r) + 'px)';
}
function rank(n) {
  if (n === S.selected) return 1000;
  let r = n.focal ? 800 : n.layer === 0 ? 600 : 100;
  const f = S.selected || S.hover || S.focal;
  if (f && f.links.some((e) => e.a === n || e.b === n)) r += 300;
  if (S.selectedEdge && (S.selectedEdge.a === n || S.selectedEdge.b === n)) r += 300;
  if (n.testOnly) r -= 20;
  return r;
}

/* Reach a part from the list or the search: switch on what hides it, then choose it. */
function reveal(n) {
  if (!inMode(n)) setShowTest(!S.showTest);
  let changed = false;
  if (S.hiddenGroups.delete(n.cluster)) changed = true;
  if (S.hiddenCats.delete(n.category)) changed = true;
  if (S.hiddenStatus.delete(n.status)) changed = true;
  if (changed) syncFilters();
}

/* ---------- the pop-up: a plain summary first, then the technical details ---------- */
function chip(cls, html) { return '<span class="ec-chip ' + cls + '">' + html + '</span>'; }
function statusChip(st) { return chip('ec-chip--' + st, '<i class="ec-status-dot ec-status-dot--' + st + '" aria-hidden="true"></i>' + esc(STATUS[st].label)); }
function testChip() { return chip('ec-chip--testonly', testIcon() + 'Test item'); }
function openCard() { const card = $('tk-card'); card.hidden = false; card.scrollTop = 0; resize(); paint(); syncList(); }
function areaOf(n) { const a = S.map.areas.find((x) => n.pos.x >= x.x0 && n.pos.x <= x.x1); return a ? a.label : ''; }
function select(n, fly) {
  const card = $('tk-card'), T = S.three;
  S.selectedEdge = null;
  if (!n) { S.selected = null; card.hidden = true; resize(); paint(); syncList(); return; }
  if (!shown(n)) reveal(n);
  S.selected = n;
  $('tk-card-title').textContent = n.name;
  const tech = n.technical || {};
  const others = n.links.filter((e) => shown(e.a) && shown(e.b)).map((e) => ({ e, o: e.a === n ? e.b : e.a }));
  const group = S.clusterById.get(n.cluster), area = areaOf(n);
  let h = '<div class="ec-chips">' + chip('ec-chip--cat', icon(n.category) + esc(catLabel(n.category))) + statusChip(n.status) + (n.testOnly ? testChip() : '') + (n.outside ? chip('ec-chip--outside', 'Not part of Stables') : '') + '</div>';
  if (n.review) h += '<p class="ec-draft-line ec-review-line">Awaiting confirmation: not shown on the public page yet.</p>';
  else if (S.data.source !== 'confirmed') h += '<p class="ec-draft-line">Draft, being confirmed.</p>';
  if (n.finalVersion) h += '<p class="ec-draft-line ec-test-line">The version in test today of ' + esc(n.finalVersion.name) + ', with test tokens that have no value. Hide test items to see the finished version.</p>';
  else if (n.testOnly) h += '<p class="ec-draft-line ec-test-line">This part exists only for testing, with test tokens that have no value.</p>';
  if (n.testVersion) h += '<p class="ec-draft-line">In test today as ' + esc(n.testVersion.name) + ': turn on "Show test items" to see it in its place.</p>';
  h += '<p class="ec-summary">' + esc(n.summary) + '</p>';
  h += liveHtml(n);
  h += '<dl>';
  if (n.operator) h += '<dt>Run by</dt><dd>' + esc(n.operator) + '</dd>';
  h += '<dt>Network</dt><dd>' + esc(NETWORK_NAMES[n.network] || n.network) + '</dd>';
  if (group || area) h += '<dt>Where</dt><dd>' + esc([group && group.label, area].filter(Boolean).join(' · ')) + '</dd>';
  if (n.roles && n.roles.length) h += '<dt>What it does</dt><dd><ul class="ec-roles">' + n.roles.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul></dd>';
  h += '</dl>';
  if (others.length) {
    h += '<h4>Works with</h4><ul class="tk-card-links ec-links">' + others.map(({ e, o }) =>
      '<li><button type="button" class="tk-link-btn ec-link-btn" data-edge="' + e.i + '">' + icon(o.category) + '<span class="ec-link-name">' + esc(o.name) + '</span><span class="ec-link-kind">' + esc(e.label || kindName(e.kind)) + '</span></button></li>').join('') + '</ul>';
  }
  h += '<details class="ec-tech"><summary>Technical details</summary><div class="ec-tech-body">';
  const addrs = tech.addresses || [];
  if (addrs.length) {
    h += addrs.map((a) => {
      const val = typeof a === 'string' ? a : a.address, lab = typeof a === 'string' ? '' : a.label || '', net = (typeof a === 'string' ? '' : a.network) || n.network;
      const url = EXPLORERS[net];
      const rv = typeof a !== 'string' && a.review ? '<span class="ec-review-line">Awaiting confirmation, not on the public page</span>' : '';
      return '<div class="ec-addr">' + rv + (lab ? '<span class="ec-addr-label">' + esc(lab) + '</span>' : '') + '<code>' + esc(val) + '</code><span class="ec-addr-actions">'
        + (url ? '<a class="tk-btn" href="' + esc(url + encodeURIComponent(val)) + '" target="_blank" rel="noopener noreferrer">Open in explorer ↗</a>' : '')
        + '<button type="button" class="tk-btn ec-copy" data-copy="' + esc(val) + '">Copy</button></span></div>';
    }).join('');
  }
  h += '<dl>';
  if (tech.tokenId) h += '<dt>Token id</dt><dd><code>' + esc(tech.tokenId) + '</code></dd>';
  if (tech.signatures) h += '<dt>Signatures</dt><dd>' + esc(tech.signatures) + '</dd>';
  if (tech.contract) h += '<dt>Contract</dt><dd>' + esc(tech.contract) + '</dd>';
  if (tech.notes) h += '<dt>Notes</dt><dd>' + esc(tech.notes) + '</dd>';
  if (tech.links && tech.links.length) h += '<dt>Records</dt><dd>' + tech.links.map((l) => '<a class="ec-code-link" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>').join('<br>') + '</dd>';
  h += '<dt>Code</dt><dd>' + (n.code && n.code.url
    ? '<a class="ec-code-link" href="' + esc(n.code.url) + '" target="_blank" rel="noopener noreferrer">' + esc(n.code.url.replace(/^https:\/\//, '')) + ' ↗</a>'
    : n.code && n.code.none ? esc(n.code.none) : 'Code to be published shortly') + '</dd>';
  h += '</dl>';
  if (!addrs.length && !tech.signatures && !tech.contract && !tech.notes && !tech.tokenId) h += '<p class="ec-none">No on-chain address for this part.</p>';
  h += '</div></details>';
  $('tk-card-body').innerHTML = h;
  openCard();
  if (T && fly) viewNode(n);
}
function selectEdge(e) {
  S.selected = null; S.selectedEdge = e;
  $('tk-card-title').textContent = kindName(e.kind);
  let h = '<div class="ec-chips">' + chip('ec-chip--cat', '<i class="ec-line-ico" aria-hidden="true"></i>A link between two parts') + '</div>';
  h += '<p class="ec-summary">' + esc(e.label || kindName(e.kind)) + '</p>';
  h += '<div class="ec-edge-ends">'
    + '<button type="button" class="tk-link-btn ec-link-btn" data-node="' + esc(e.a.id) + '">' + icon(e.a.category) + '<span class="ec-link-name">' + esc(e.a.name) + '</span><span class="ec-link-kind">From</span></button>'
    + '<button type="button" class="tk-link-btn ec-link-btn" data-node="' + esc(e.b.id) + '">' + icon(e.b.category) + '<span class="ec-link-name">' + esc(e.b.name) + '</span><span class="ec-link-kind">To</span></button></div>';
  if (e.notes) h += '<p class="ec-none">' + esc(e.notes) + '</p>';
  $('tk-card-body').innerHTML = h;
  openCard();
}

/* ---------- switches, filters, theme, full screen ---------- */
function setShowTest(on) {
  S.showTest = on;
  const b = $('ec-test-toggle');
  b.setAttribute('aria-pressed', String(on));
  b.lastChild.textContent = on ? 'Hide test items' : 'Show test items';
  if (S.selected && !shown(S.selected)) select(null);
  if (S.selectedEdge && !edgeOn(S.selectedEdge)) select(null);
  syncCount(); paint(); syncList();
}
function setGroup(id, on) {
  on ? S.hiddenGroups.delete(id) : S.hiddenGroups.add(id);
  syncFilters();
}
function setTheme(t) {
  S.theme = t; root.dataset.tkTheme = t;
  $('tk-theme').textContent = t === 'dark' ? 'Light view' : 'Dark view';
  try { localStorage.setItem('stables_tokenomics_theme', t); } catch (e) {}   // one choice for both Council maps
  paint();
}
function setFull(on) {
  panel.classList.toggle('ec-full', on);
  document.documentElement.classList.toggle('ec-noscroll', on);
  const b = $('ec-full');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen');
  b.title = on ? 'Leave full screen' : 'Full screen';
  requestAnimationFrame(() => { resize(); placeCard(); });
}
function syncCount() {
  const parts = S.nodes.filter((n) => n.layer === 0 || inMode(n));
  const links = S.edges.filter((e) => parts.includes(e.a) && parts.includes(e.b));
  const tests = S.nodes.filter((n) => n.testOnly).length;
  $('ec-count').textContent = parts.length + ' parts, ' + links.length + ' links · ' + (S.showTest ? 'showing what is in test today' : tests + ' test items hidden');
}
function syncFilters() {
  document.querySelectorAll('[data-filter-cat]').forEach((b) => b.setAttribute('aria-pressed', String(!S.hiddenCats.has(b.dataset.filterCat))));
  document.querySelectorAll('[data-filter-status]').forEach((b) => b.setAttribute('aria-pressed', String(!S.hiddenStatus.has(b.dataset.filterStatus))));
  document.querySelectorAll('[data-group]').forEach((b) => b.setAttribute('aria-pressed', String(!S.hiddenGroups.has(b.dataset.group))));
  const n = S.nodes.filter((x) => x.layer !== 0 && shown(x)).length;
  const msg = $('ec-filter-msg');
  if (n === 0) { msg.textContent = 'Every part is switched off. Turn a group, a kind or a status back on, or show everything.'; msg.hidden = false; }
  else msg.hidden = true;
  const any = S.hiddenCats.size + S.hiddenStatus.size;
  $('ec-filter-reset').hidden = !any && !S.hiddenGroups.size;
  $('ec-filters-toggle').textContent = any ? 'Filters (' + any + ' off)' : 'Filters';
  if (S.selected && !shown(S.selected)) select(null);
  if (S.selectedEdge && !edgeOn(S.selectedEdge)) select(null);
  paint(); syncList();
}
function buildFilters() {
  $('ec-group-switches').innerHTML = S.clusters.map((c) =>
    '<button type="button" class="ec-filter ec-group" data-group="' + esc(c.id) + '" aria-pressed="true" title="' + esc(c.summary || '') + '"><i class="ec-cluster-dot" style="background:var(--ec-cl-' + esc(c.id) + ')" aria-hidden="true"></i><span>' + esc(c.label) + '</span></button>').join('');
  const used = new Set(S.nodes.map((n) => n.category));
  $('ec-cat-filters').innerHTML = [...S.cats.values()].filter((c) => used.has(c.id)).map((c) =>
    '<button type="button" class="ec-filter" data-filter-cat="' + esc(c.id) + '" aria-pressed="true">' + icon(c.id) + '<span>' + esc(c.label) + '</span></button>').join('');
  const usedS = new Set(S.nodes.map((n) => n.status));
  $('ec-status-filters').innerHTML = ['live', 'test', 'upcoming'].filter((s) => usedS.has(s)).map((s) =>
    '<button type="button" class="ec-filter" data-filter-status="' + s + '" aria-pressed="true"><i class="ec-status-dot ec-status-dot--' + s + '" aria-hidden="true"></i><span>' + esc(STATUS[s].label) + '</span></button>').join('');
}

/* ---------- the list of every part, below the map (also the way in without 3D) ---------- */
function buildList() {
  const council = (S.data.clusters || []).find((c) => c.id === 'council') || { id: 'council', label: 'Council', summary: '' };
  $('ec-list').innerHTML = [council, ...S.clusters].map((g) => {
    const list = S.nodes.filter((n) => (g.id === 'council' ? n.layer === 0 : n.cluster === g.id && n.layer !== 0))
      .sort((a, b) => a.pos.z - b.pos.z || a.pos.x - b.pos.x);
    if (!list.length) return '';
    return '<h3>' + esc(g.label) + '</h3>' + (g.summary ? '<p>' + esc(g.summary) + '</p>' : '') + '<ul class="ec-part-list">' + list.map((n) =>
      '<li data-mode="' + esc(n.id) + '"><button type="button" class="ec-part' + (n.testOnly ? ' ec-part--test' : '') + '" data-node="' + esc(n.id) + '">' + icon(n.category) + '<span class="ec-part-name">' + esc(n.name) + '</span>'
      + '<span class="ec-part-cat">' + esc(catLabel(n.category)) + '</span>' + (n.testOnly ? testChip() : statusChip(n.status)) + '</button></li>').join('') + '</ul>';
  }).join('');
}
function syncList() {
  document.querySelectorAll('#ec-list li[data-mode]').forEach((li) => { const n = S.byId.get(li.dataset.mode); li.hidden = n.layer !== 0 && !inMode(n); });
  document.querySelectorAll('#ec-list .ec-part').forEach((b) => {
    const n = S.byId.get(b.dataset.node);
    b.classList.toggle('is-on', n === S.selected);
    b.classList.toggle('is-off', !shown(n));
  });
}

function wire() {
  panel.appendChild($('tk-card'));   // out of the map, so the map's size and scroll never cut it (and it follows the map to full screen)
  window.addEventListener('resize', placeCard);
  window.addEventListener('scroll', placeCard, { passive: true });
  $('tk-reset').addEventListener('click', () => { select(null); viewAll(); });
  $('ec-test-toggle').addEventListener('click', () => setShowTest(!S.showTest));
  $('ec-group-switches').addEventListener('click', (e) => { const b = e.target.closest('[data-group]'); if (b) setGroup(b.dataset.group, S.hiddenGroups.has(b.dataset.group)); });
  $('ec-filters-toggle').addEventListener('click', () => {
    const f = $('ec-filters'), open = f.hidden;
    f.hidden = !open; $('ec-filters-toggle').setAttribute('aria-expanded', String(open));
  });
  $('ec-full').addEventListener('click', () => setFull(!panel.classList.contains('ec-full')));
  $('tk-theme').addEventListener('click', () => setTheme(S.theme === 'dark' ? 'light' : 'dark'));
  $('tk-zoom-in').addEventListener('click', () => zoom(0.7));
  $('tk-zoom-out').addEventListener('click', () => zoom(1.4));
  $('tk-card-close').addEventListener('click', () => select(null));
  $('tk-card-body').addEventListener('click', async (e) => {
    const lb = e.target.closest('[data-edge]'); if (lb) { const ed = S.edges[Number(lb.dataset.edge)]; const o = ed.a === S.selected ? ed.b : ed.a; select(o, true); return; }
    const nb = e.target.closest('[data-node]'); if (nb) { select(S.byId.get(nb.dataset.node), true); return; }
    const cb = e.target.closest('.ec-copy');
    if (cb) { try { await navigator.clipboard.writeText(cb.dataset.copy); cb.textContent = 'Copied'; } catch (err) { cb.textContent = 'Select it and copy'; } }
  });
  $('ec-filters').addEventListener('click', (e) => {
    const c = e.target.closest('[data-filter-cat]'), s = e.target.closest('[data-filter-status]');
    if (c) { const k = c.dataset.filterCat; S.hiddenCats.has(k) ? S.hiddenCats.delete(k) : S.hiddenCats.add(k); syncFilters(); }
    if (s) { const k = s.dataset.filterStatus; S.hiddenStatus.has(k) ? S.hiddenStatus.delete(k) : S.hiddenStatus.add(k); syncFilters(); }
  });
  $('ec-filter-reset').addEventListener('click', () => { S.hiddenCats.clear(); S.hiddenStatus.clear(); S.hiddenGroups.clear(); syncFilters(); });
  $('ec-list').addEventListener('click', (e) => {
    const b = e.target.closest('.ec-part'); if (!b) return;
    select(S.byId.get(b.dataset.node), true);
    stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('tk-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('tk-search-input').value.trim().toLowerCase(), msg = $('tk-search-msg');
    msg.hidden = true; if (!q) return;
    const hay = (n) => [n.name, n.short, n.summary, catLabel(n.category), ...((n.technical && n.technical.addresses) || []).map((a) => typeof a === 'string' ? a : a.address)].join(' ').toLowerCase();
    const hit = S.nodes.find((n) => n.name.toLowerCase() === q) || S.nodes.find((n) => n.name.toLowerCase().includes(q)) || S.nodes.find((n) => hay(n).includes(q));
    if (!hit) { msg.textContent = 'No part of the map matches. Try a shorter word, for example "vault", "card" or "bridge", or paste a whole address.'; msg.hidden = false; return; }
    select(hit, true);
    stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  const note = $('tk-sim-note');
  $('tk-sim-mark').addEventListener('click', (e) => { e.stopPropagation(); note.hidden = !note.hidden; });
  document.addEventListener('click', (e) => { if (!note.hidden && !note.contains(e.target)) note.hidden = true; });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!note.hidden) note.hidden = true;
    else if (!$('tk-card').hidden) select(null);
    else if (panel.classList.contains('ec-full')) setFull(false);
  });
}
function zoom(f) {
  const T = S.three; if (!T) return;
  const off = T.camera.position.clone().sub(T.controls.target);
  off.setLength(Math.max(T.controls.minDistance, Math.min(T.controls.maxDistance, off.length() * f)));
  T.moved = true;
  glide(T.controls.target.clone().add(off), T.controls.target.clone());
}
function fail(text, withReload) {
  $('tk-problem-text').textContent = text;
  $('tk-problem-reload').hidden = !withReload;
  $('tk-problem').hidden = false;
}

/* ---------- start ---------- */
/* ---------- Phase 2: live read-only states (founder and foreman, 2026-12-04) ----------
   Read from the Council's public record, the same path Onchain Watch uses: one GET, no key, never a write.
   Only the fields below are read; everything else in the answer (people's addresses, notes) is ignored.
   Figures and times only: nothing here judges whether a part is safe. */
const LIVE = { url: 'https://agent.stablescouncil.org/test-dashboard', every: 60000, wait: 8000 };
// The Rapids (Minima Bay's public venue figures, the Bay's answer through the foreman, 2026-12-04): only each market's
// pair, trades in 24 hours, last price, last trade (time and block) and open orders, and the time of the figures.
// Token ids and the rest of the answer are ignored.
const RAPIDS = { url: 'https://rapids.minimabay.org/api/venue' };
// Read once when the page opens (they change rarely): the Council's notices file on the site (only each notice's date)
// and Minima Bay's public release list (only the newest release's version and date, never who made it or its files).
const NOTICES = { url: 'https://stablescouncil.org/council-notices.json' };
const BAY = { url: 'https://api.github.com/repos/minima-bay/the-bay/releases?per_page=10' };
// The private preview cannot reach any outside read: it carries saved sample figures, and every Now section says so.
const SAMPLE = window.STABLES_ECOSYSTEM_SAMPLE || null;
const SAMPLE_NOTE = SAMPLE ? ' Sample figures, to review the layout.' : '';
async function getJson(url, key) {
  if (SAMPLE) { if (SAMPLE[key] == null) throw new Error('no sample'); return SAMPLE[key]; }
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(LIVE.wait) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
// The Bridge (its own public figures, through the foreman, 2026-12-04; same host as The Rapids): the test ETH locked,
// crossings each way, the last crossing, ETHx out on Minima, and for its validators and guardians the signatures of
// the group and of each seat by its number. Nothing else of the answer is read.
const BRIDGE = { url: 'https://rapids.minimabay.org/bridge/api/state' };
const BRIDGE_IDS = ['bridge', 'ethx', 'bridge-validators', 'bridge-guardians'];
const EXPLORER_TX = 'https://explorer.minima.global/search?q=';
const DAY = /^\d{4}-\d{2}-\d{2}/;
const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
  if (!Number.isFinite(m)) return '';
  if (m < 1) return 'just now';
  if (m < 60) return m + (m === 1 ? ' minute ago' : ' minutes ago');
  const h = Math.round(m / 60); if (h < 48) return h + (h === 1 ? ' hour ago' : ' hours ago');
  return Math.round(h / 24) + ' days ago';
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const fmt = (v) => num(v) == null ? null : v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
const isTx = (x) => typeof x === 'string' && /^0x[0-9A-F]{16,}$/i.test(x);
function readLive(j) {
  const out = new Map();
  if (!j || typeof j !== 'object') return out;
  const at = (ev) => ev && ev.t && Number.isFinite(new Date(ev.t).getTime()) ? ev : null;
  const evRow = (label, ev) => ({ label, text: ago(ev.t) + (num(ev.block) != null ? ' · block ' + fmt(ev.block) : ''), tx: isTx(ev.txpowid) ? ev.txpowid : null });
  const cg = j.card && j.card.current_generation;
  // the card vault's figures count only when they are for the vault on the map (R2T6)
  const vault = S.byId.get('card-vault');
  if (cg && vault && typeof cg.generation === 'string' && vault.name.includes(cg.generation)) {
    const rows = [];
    const seal = at(cg.last_seal); if (seal) rows.push(evRow('Last seal', seal));
    if (num(cg.payouts_sealed) != null) rows.push({ label: 'Payouts sealed', text: fmt(cg.payouts_sealed) });
    if (num(cg.requests_open) != null) rows.push({ label: 'Requests open', text: fmt(cg.requests_open) });
    if (rows.length) out.set('card-vault', rows);
    // approver and guardian seats: what the network already shows to anyone, for the group. Each seat by its number
    // waits for a per-seat field in the record; the record's list of signing keys is never read.
    const gen = /^R2T\d{1,3}$/.test(cg.generation) ? ' (' + cg.generation + ')' : '';
    const aa = j.card.approver_activity, ar = [];
    if (aa && aa.generation === cg.generation && num(aa.seals) != null) ar.push({ label: 'Seals signed so far' + gen, text: fmt(aa.seals) });
    if (seal) ar.push(evRow('Last seal signed', seal));
    if (ar.length) out.set('approvers', ar);
    if (num(cg.guardian_acts) != null) out.set('guardians', [{ label: 'Acts so far' + gen, text: fmt(cg.guardian_acts) }]);
  }
  const cc = j.card && j.card.counts, cr = [];
  if (cc && num(cc.adds) != null) cr.push({ label: 'Adds so far', text: fmt(cc.adds) });
  if (cc && num(cc.removes) != null) cr.push({ label: 'Removes so far', text: fmt(cc.removes) });
  if (cc && num(cc.refunds) != null) cr.push({ label: 'Refunds so far', text: fmt(cc.refunds) });
  if (cr.length) out.set('card', cr);
  if (num(j.block) != null) out.set('minima-network', [{ label: 'Current block', text: fmt(j.block) }]);
  const wr = [];
  if (num(j.block) != null) wr.push({ label: 'Network block', text: fmt(j.block) });
  if (num(j.archive_block) != null) wr.push({ label: 'History read to', text: 'block ' + fmt(j.archive_block) + (at({ t: j.archive_time }) ? ' · ' + ago(j.archive_time) : '') });
  if (num(j.archive_behind) != null) wr.push({ label: 'Behind the network', text: fmt(j.archive_behind) + (j.archive_behind === 1 ? ' block' : ' blocks') });
  if (wr.length) out.set('onchain-watch', wr);
  const claims = (Array.isArray(j.activity) ? j.activity : []).filter((e) => e && e.type === 'faucet' && at(e)).sort((a, b) => new Date(b.t) - new Date(a.t));
  const fr = [];
  if (claims[0]) fr.push(evRow('Last claim', claims[0]));
  if (j.breakdown && num(j.breakdown.faucet) != null) fr.push({ label: 'Claims so far', text: fmt(j.breakdown.faucet) });
  if (fr.length) out.set('faucet', fr);
  const pr = [];
  if (j.breakdown && num(j.breakdown.mint_xwiniwa) != null) pr.push({ label: 'xWiniwa made', text: fmt(j.breakdown.mint_xwiniwa) + ' times' });
  if (j.breakdown && num(j.breakdown.burn_xwiniwa) != null) pr.push({ label: 'xWiniwa returned', text: fmt(j.breakdown.burn_xwiniwa) + ' times' });
  if (num(j.xwiniwa_circulating) != null) pr.push({ label: 'xWiniwa out', text: fmt(j.xwiniwa_circulating) });
  if (pr.length) out.set('par-vault', pr);
  if (j.holders && num(j.holders.winiwa) != null) out.set('winiwa', [{ label: 'Holders', text: fmt(j.holders.winiwa) }]);
  if (j.holders && num(j.holders.xwiniwa) != null) out.set('xwiniwa', [{ label: 'Holders', text: fmt(j.holders.xwiniwa) }]);
  return out;
}
const price = (v) => num(v) == null ? null : v.toLocaleString('en-GB', { maximumSignificantDigits: 6 });
const PAIR = /^[A-Za-z0-9]{1,16}\/[A-Za-z0-9]{1,16}$/;
function readRapids(j) {
  const out = new Map();
  if (!j || typeof j !== 'object') return out;
  // the matchers: batches matched so far and the last batch (time and block). Nothing else about them is read.
  const mt = j.matchers && typeof j.matchers === 'object' ? j.matchers : null;
  if (mt && num(mt.batches_matched) != null) {
    const mr = [{ label: 'Batches matched so far', text: fmt(mt.batches_matched) }], mb = num(mt.last_batch_block);
    const la = num(mt.last_batch_at) != null && Number.isFinite(new Date(mt.last_batch_at).getTime()) ? new Date(mt.last_batch_at).toISOString() : null;
    if (la) mr.push({ label: 'Last batch', text: ago(la) + (mb != null ? ' · block ' + fmt(mb) : '') });
    out.set('matchers', mr);
  }
  if (!Array.isArray(j.markets)) return out;
  const ms = j.markets.filter((m) => m && typeof m.pair === 'string' && PAIR.test(m.pair)).slice(0, 12);
  if (!ms.length) return out;
  const rows = [{ label: 'Markets', text: ms.map((m) => m.pair).join(', ') }];
  ms.forEach((m) => {
    const t = num(m.trades_24h), p = price(m.last_price), o = num(m.open_orders), b = num(m.last_trade_block);
    const lt = num(m.last_trade_at) != null && Number.isFinite(new Date(m.last_trade_at).getTime()) ? new Date(m.last_trade_at).toISOString() : null;
    const bits = [];
    if (t != null) bits.push(fmt(t) + (t === 1 ? ' trade' : ' trades') + ' in the last 24 hours');
    if (lt) bits.push('last trade ' + ago(lt) + (b != null ? ' · block ' + fmt(b) : ''));
    if (p != null) bits.push('last price ' + p);
    else bits.push(lt ? 'no trade price yet' : 'no trade yet');
    if (o != null) bits.push(fmt(o) + (o === 1 ? ' open order' : ' open orders'));     // left out when the matcher gives no count
    rows.push({ label: m.pair, text: bits.join(' · ') });
  });
  out.set('the-rapids', rows);
  return out;
}
const AMOUNT = /^\d{1,15}(\.\d{1,18})?$/;
const amount = (v) => typeof v === 'string' && AMOUNT.test(v) ? v : num(v) != null && v >= 0 ? String(v) : null;
const iso = (t) => (typeof t === 'string' || num(t) != null) && Number.isFinite(new Date(t).getTime()) ? new Date(t).toISOString() : null;
const count = (n, one, many) => fmt(n) + ' ' + (n === 1 ? one : many);
function readSeats(g, withSeals) {
  if (!g || typeof g !== 'object') return null;
  const rows = [];
  if (withSeals && num(g.seals) != null) rows.push({ label: 'Seals so far', text: fmt(g.seals) });
  if (num(g.signatures) != null) rows.push({ label: 'Signatures so far', text: fmt(g.signatures) });
  const la = g.last && iso(g.last.at);
  if (la) rows.push({ label: 'Last signature', text: ago(la) + (num(g.last.block) != null ? ' · block ' + fmt(g.last.block) : '') });
  if (num(g.seats_last_24h) != null) rows.push({ label: 'Seats that signed in the last 24 hours', text: fmt(g.seats_last_24h) });
  (Array.isArray(g.seats) ? g.seats : []).filter((s) => s && Number.isInteger(s.seat) && s.seat >= 0 && s.seat <= 99 && num(s.signatures) != null).slice(0, 24).forEach((s) => {
    const at = iso(s.last_at);
    rows.push({ label: 'Seat ' + s.seat, text: count(s.signatures, 'signature', 'signatures') + (at ? ' · last ' + ago(at) + (num(s.last_block) != null ? ' · block ' + fmt(s.last_block) : '') : '') });
  });
  return rows.length ? rows : null;
}
const WAY = { to_minima: 'to Minima', to_sepolia: 'to Sepolia' };
function readBridge(j) {
  const out = new Map();
  if (!j || typeof j !== 'object') return out;
  const b = j.bridge && typeof j.bridge === 'object' ? j.bridge : null, br = [];
  if (b) {
    if (amount(b.test_eth_locked) != null) br.push({ label: 'Test ETH locked', text: amount(b.test_eth_locked) });
    const c = b.crossings && typeof b.crossings === 'object' ? b.crossings : null, bits = [];
    if (c && num(c.to_minima) != null) bits.push(fmt(c.to_minima) + ' to Minima');
    if (c && num(c.to_sepolia) != null) bits.push(fmt(c.to_sepolia) + ' to Sepolia');
    if (c && num(c.refunds) != null) bits.push(fmt(c.refunds) + ' returned to the sender');
    if (bits.length) br.push({ label: 'Crossings so far', text: bits.join(' · ') });
    const lc = b.last_crossing && iso(b.last_crossing.at);
    // the block of a crossing is a block of Sepolia: it is named so, never mixed with a block of the Minima network
    if (lc) br.push({ label: 'Last crossing', text: ago(lc) + (WAY[b.last_crossing.direction] ? ' · ' + WAY[b.last_crossing.direction] : '') + (num(b.last_crossing.block) != null ? ' · Sepolia block ' + fmt(b.last_crossing.block) : '') });
  }
  if (br.length) out.set('bridge', br);
  const x = j.ethx && typeof j.ethx === 'object' ? j.ethx : null;
  if (x && amount(x.out_on_minima) != null) {
    const xr = [{ label: 'ETHx out on Minima', text: amount(x.out_on_minima) }];
    if (x.method === 'derived') xr.push({ label: 'How it is worked out', text: 'From the test ETH locked, less what was returned and what is queued to be paid back out; it is not counted on the network.' });
    out.set('ethx', xr);
  }
  const v = readSeats(j.validators, true), g = readSeats(j.guardians, false);
  if (v) out.set('bridge-validators', v);
  if (g) out.set('bridge-guardians', g);
  return out;
}
function readNotices(j) {
  if (!Array.isArray(j)) return null;
  const days = j.map((x) => x && typeof x.date === 'string' && DAY.test(x.date) && Number.isFinite(new Date(x.date.slice(0, 10)).getTime()) ? x.date.slice(0, 10) : null).filter(Boolean).sort();
  const rows = [{ label: 'Notices so far', text: fmt(j.length) }];
  if (days.length) rows.push({ label: 'Latest notice', text: day(days[days.length - 1]) });
  return rows;
}
const VERSION = /^v?\d[0-9A-Za-z.-]{0,23}$/;
function readBay(j) {
  if (!Array.isArray(j)) return null;
  const r = j.find((x) => x && x.draft === false && x.prerelease === false && typeof x.tag_name === 'string' && VERSION.test(x.tag_name));
  if (!r) return [{ label: 'Latest released version', text: 'none released yet' }];
  const rows = [{ label: 'Latest released version', text: r.tag_name.replace(/^v/, '') }];
  if (typeof r.published_at === 'string' && Number.isFinite(new Date(r.published_at).getTime())) rows.push({ label: 'Released', text: day(r.published_at) + ' · ' + ago(r.published_at) });
  return rows;
}
function nowHtml(rows, src) {
  return '<div class="ec-now"><h4>Now</h4><dl>' + rows.map((r) => '<dt>' + esc(r.label) + '</dt><dd>' + esc(r.text)
    + (r.tx ? ' <a href="' + EXPLORER_TX + esc(r.tx) + '" target="_blank" rel="noopener noreferrer">see it in the explorer</a>' : '') + '</dd>').join('')
    + '</dl><p class="ec-now-src">' + esc(src + '.' + SAMPLE_NOTE) + '</p></div>';
}
function liveHtml(n) {
  if (n.id === 'the-rapids' || n.id === 'matchers') {
    const rows = S.rapids && S.rapids.states.get(n.id);
    return rows ? nowHtml(rows, "From Minima Bay's public figures for The Rapids" + (S.rapids.at ? ', as of ' + ago(S.rapids.at) : '')) : '';
  }
  if (BRIDGE_IDS.includes(n.id)) {
    const rows = S.bridge && S.bridge.states.get(n.id);
    if (!rows) return '';
    // figures the Bridge marks as not fresh keep their time and make no fresh claim
    const when = S.bridge.at ? (S.bridge.stale ? ', last updated ' + ago(S.bridge.at) + ' and not since' : ', as of ' + ago(S.bridge.at)) : '';
    return nowHtml(rows, "From the Bridge's public figures" + when + (!S.bridge.stale && S.bridge.block != null ? ', network block ' + fmt(S.bridge.block) : ''));
  }
  if (n.id === 'council-notices') return S.notices ? nowHtml(S.notices.rows, "From the Council's notices file, read " + ago(S.notices.readAt)) : '';
  if (n.id === 'minima-bay') return S.bay ? nowHtml(S.bay.rows, "From Minima Bay's public release list, read " + ago(S.bay.readAt)) : '';
  const rows = S.live && S.live.states.get(n.id);
  return rows ? nowHtml(rows, "From the Council's public record" + (S.live.block != null ? ', block ' + fmt(S.live.block) : '') + ', read ' + ago(S.live.readAt)) : '';
}
function syncLive() {
  const el = $('ec-live'); if (!el) return;
  el.hidden = false;
  el.textContent = S.live ? (SAMPLE ? 'Sample figures, to review the layout: read ' : 'Live states read ') + ago(S.live.readAt) + (S.live.block != null ? ' at block ' + fmt(S.live.block) : '') : S.liveFailed ? 'Live states are not available right now.' : '';
  el.hidden = !el.textContent;
}
async function loadRapids() {
  try {
    const j = await getJson(RAPIDS.url, 'rapids');
    const t = num(j.indexed_at) != null ? j.indexed_at : num(j.at);
    S.rapids = { states: readRapids(j), at: t != null && Number.isFinite(new Date(t).getTime()) ? new Date(t).toISOString() : null };
  } catch (e) {
    // a failure keeps the last good figures, which show their own time; with none, The Rapids shows no Now section
  }
}
async function loadBridge() {
  try {
    const j = await getJson(BRIDGE.url, 'bridge');
    const a = j.as_of && typeof j.as_of === 'object' ? j.as_of : {};
    S.bridge = { states: readBridge(j), at: iso(a.at), block: num(a.minima_block), stale: j.stale !== false };
  } catch (e) {
    // a failure keeps the last good figures, which show their own time; with none, the Bridge parts show no Now section
  }
}
async function loadLive() {
  const bay = Promise.all([loadRapids(), loadBridge()]);
  try {
    const j = await getJson(LIVE.url, 'live');
    S.live = { states: readLive(j), block: num(j.block), readAt: new Date().toISOString() };
    S.liveFailed = false;
  } catch (e) {
    if (!S.live) S.liveFailed = true;      // a later failure keeps the last good read, which shows its own time
  }
  await bay;
  syncLive();
  if (S.selected && !$('tk-card').hidden) select(S.selected, false);
}
// read once on open: one source that does not answer never hides another's figures, and keeps its own last ones
async function loadOnce() {
  const one = async (key, src, read) => {
    try { const rows = read(await getJson(src.url, key)); if (rows) S[key] = { rows, readAt: new Date().toISOString() }; } catch (e) {}
  };
  await Promise.all([one('notices', NOTICES, readNotices), one('bay', BAY, readBay)]);
  if (S.selected && !$('tk-card').hidden && (S.selected.id === 'council-notices' || S.selected.id === 'minima-bay')) select(S.selected, false);
}
function startLive() {
  loadLive(); loadOnce();
  setInterval(() => { if (document.visibilityState === 'visible') loadLive(); else syncLive(); }, LIVE.every);
}

(async function start() {
  try { const t = localStorage.getItem('stables_tokenomics_theme'); if (t === 'light' || t === 'dark') { S.theme = t; root.dataset.tkTheme = t; } } catch (e) {}
  $('tk-theme').textContent = S.theme === 'dark' ? 'Light view' : 'Dark view';
  $('tk-problem-reload').addEventListener('click', () => location.reload());
  let data;
  try {
    const r = await fetch(DATA_URL, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    data = await r.json();
  } catch (e) {
    stage.classList.add('is-empty');
    fail(location.protocol === 'file:'
      ? 'The map cannot read its data from a file opened on this device. Open it at stablescouncil.org/ecosystem.html instead.'
      : 'The map\'s data did not load. Check your connection, then reload the page.', location.protocol !== 'file:');
    return;
  }
  S.data = data;
  prepare(data);
  const draft = data.source !== 'confirmed';
  $('tk-sim-mark').hidden = !draft;
  $('tk-updated').textContent = new Date(data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  syncCount();
  buildFilters(); buildList(); wire(); syncFilters();
  if (!initScene()) {
    stage.classList.add('is-empty');
    fail('This browser could not start the 3D view. Turn on hardware acceleration in the browser settings, or open the page in another browser. Every part is listed below the map without it.', false);
  }
  root.classList.add('is-ready');
  startLive();
  window.__ecosystem = { loadLive, loadOnce, S, select, selectEdge, setTheme, syncFilters, setShowTest, setGroup, setFull, viewAll, tapAt, project, home };   // for checks from the console
})();
