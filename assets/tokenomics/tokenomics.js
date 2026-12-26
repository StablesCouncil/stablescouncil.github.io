/* Minima Tokenomics Map: the page script.
 *
 * Reads ONE JSON file (schema: assets/tokenomics/SCHEMA.md) and draws it: a 3D map of the
 * addresses that hold Minima, each on the ring equal to its distance from the origin, and a
 * wrap-up panel. The mockup reads tokenomics-sample.json (simulated). Real data is the same
 * schema in another file: set window.STABLES_TOKENOMICS_DATA_URL before this script, nothing
 * else changes. The page only reads. It never builds, signs or posts a transaction.
 */
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/OrbitControls.js';

const BASE_URL = (typeof window.STABLES_TOKENOMICS_DATA_URL === 'string' && window.STABLES_TOKENOMICS_DATA_URL)
  || 'assets/tokenomics/tokenomics-sample.json';
/* A smaller minimum than the everyday file carries, down to every address ("?min=100", "?min=all"): a second,
   larger file with the same schema, read only when a reader asks for it in the "Min. held" setting. */
const LOW_STEPS = ['0', '1', '10', '100'];
const ASKED = (() => {
  try { const v = new URLSearchParams(location.search).get('min'); return v === 'all' ? '0' : (v !== null && LOW_STEPS.includes(v) ? v : null); } catch (e) { return null; }
})();
const LARGER_VIEW = false;   // held back until it is proven: "Min. held" offers no smaller sizes and "?min=" opens the everyday view
const ALL_URL = LARGER_VIEW && /tokenomics-live\.json$/.test(BASE_URL) ? BASE_URL.replace(/live\.json$/, 'live-all.json') : null;
let DATA_URL = ASKED !== null && ALL_URL ? ALL_URL : BASE_URL;
/* the explorer's search page for an address: it lists the address's transactions too */
const EXPLORER = 'https://explorer.minima.global/search?q=';
const RING_COUNT = 22;            // 0..20 and the "20+" bucket (index 21)
const CUT_STEPS = ['0'];
for (let e = -2; e <= 6; e++) for (const m of [1, 2, 5]) CUT_STEPS.push(e < 0 ? (m / Math.pow(10, -e)).toFixed(-e) : String(m * Math.pow(10, e)));

const $ = (id) => document.getElementById(id);
const root = $('tk-root');
const stage = $('tk-stage');

/* ---------- money: whole units in BigInt, never floats ---------- */
let DEC = 6, SCALE = 1000000n, SUPPLY = 1n;
function units(s) {
  const [w, f = ''] = String(s).trim().split('.');
  return BigInt((w || '0') + f.slice(0, DEC).padEnd(DEC, '0'));
}
function commas(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function fmt(u, places) {
  const whole = u / SCALE, frac = (u % SCALE).toString().padStart(DEC, '0');
  if (places == null) places = whole === 0n && u > 0n ? Math.min(DEC, 6) : 2;
  let out = commas(whole.toString());
  if (places > 0) {
    let f = frac.slice(0, places);
    if (whole === 0n && u > 0n) f = f.replace(/0+$/, '') || '0';
    out += '.' + f.padEnd(Math.min(2, places), '0');
  }
  return out;
}
function share(u) { const p = Number((u * 100000000n) / SUPPLY) / 1000000; return p === 0 && u > 0n ? 0.00000001 : p; }
function fmtPct(p) {
  if (p === 0) return '0%';
  if (p < 0.0001) return 'under 0.0001%';
  return (p >= 10 ? p.toFixed(1) : p >= 0.1 ? p.toFixed(2) : p.toFixed(4)) + '%';
}
function shortAddr(a) { return a.length > 20 ? a.slice(0, 10) + '…' + a.slice(-8) : a; }
function ringName(i) { return i === 0 ? 'Origin' : i === 21 ? 'Ring 20+' : 'Ring ' + i; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ---------- state ---------- */
const S = {
  data: null, nodes: [], way: [], byAddr: new Map(), names: new Map(), nameEls: [], community: [],
  cutIdx: 0, cut: 0n, proposedIdx: 0,
  focus: -1, selected: -1, showWay: false, showKnown: true,
  theme: 'dark', three: null,
};

/* ---------- small seeded random, so the layout is the same on every visit ---------- */
let seed = 7;
function rnd() { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function gauss() { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }

function ringRadius(i) { return i === 0 ? 0 : 16 + i * 9 + (i === 21 ? 5 : 0); }

function prepare(data) {
  DEC = Math.max(0, Math.min(44, Number(data.token.decimals) || 0));
  SCALE = 10n ** BigInt(DEC);
  SUPPLY = units(data.token.totalSupply);
  const everything = [];
  data.nodes.forEach((n) => everything.push({ ...n, waypoint: false, u: units(n.balance) }));
  (data.waypoints || []).forEach((n) => everything.push({ ...n, waypoint: true, u: 0n }));
  const inFile = everything.slice();   // links point at this order: nodes, then waypoints
  S.inFile = inFile;
  everything.forEach((n) => {
    n.ringIdx = n.ring === '20+' ? 21 : Number(n.ring);
    n.hops = n.hops != null ? Number(n.hops) : n.ringIdx;
    n.isOrigin = n.ringIdx === 0;
    S.byAddr.set(n.address.toLowerCase(), n);
  });
  // the first step is always drawn: when no address one step away holds Minima now, the ones that passed
  // it on become bodies of the smallest size (founder, 2026-12-03)
  if (!everything.some((n) => !n.waypoint && n.hops === 1)) everything.forEach((n) => { if (n.waypoint && n.hops === 1) { n.waypoint = false; n.always = true; } });
  everything.sort((a, b) => a.hops - b.hops);
  // On the real chain everything descends from one line of addresses. Until a ring is crowded enough to
  // spread by itself, its addresses are placed all the way round, so the map does not bunch into one arc.
  const perHop = new Map();
  everything.forEach((n) => { if (!n.waypoint) perHop.set(n.hops, (perHop.get(n.hops) || 0) + 1); });
  let spreadTo = 1;
  for (let h = 1; h <= 21 && (perHop.get(h) || 0) < 400; h++) spreadTo = h + 1;
  const maxU = everything.reduce((m, n) => (n.u > m && !n.isOrigin ? n.u : m), 1n);
  const maxF = Number(maxU / SCALE) || 1;
  everything.forEach((n) => {
    n.parent = n.parentAddress ? S.byAddr.get(n.parentAddress.toLowerCase()) || null : null;
    n.bal = Number(n.u / SCALE) + Number(n.u % SCALE) / Number(SCALE);
    if (n.isOrigin) { n.angle = 0; n.pos = new THREE.Vector3(0, 0, 0); n.size = n.u > 0n ? 4.2 : 0.24; return; }
    // a child sits near the address that set its ring, so families read as clusters
    if (n.hops <= spreadTo || !n.parent) n.angle = rnd() * Math.PI * 2;
    else n.angle = n.parent.angle + gauss() * (0.42 / Math.sqrt(n.hops)) + (rnd() < 0.08 ? gauss() * 0.9 : 0);
    const r = ringRadius(n.ringIdx) + (n.ringIdx === 21 ? (n.hops - 21) * 1.4 : 0) + gauss() * 1.1;
    n.pos = new THREE.Vector3(Math.cos(n.angle) * r, gauss() * (0.7 + n.ringIdx * 0.14), Math.sin(n.angle) * r);
    n.size = n.waypoint ? 0.16 : 0.24 + 3.9 * Math.pow(n.bal / maxF, 0.36);
  });
  // every link an address has, not only the one that set its ring
  everything.forEach((n) => { n.links = []; });
  (data.links || []).forEach(([a, b]) => { const x = inFile[a], y = inFile[b]; if (x && y && x !== y) { x.links.push(y); y.links.push(x); } });
  everything.forEach((n) => { if (n.parent && !n.links.includes(n.parent)) { n.links.push(n.parent); n.parent.links.push(n); } });
  S.nodes = everything.filter((n) => !n.waypoint).sort((a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : 0));
  S.nodes.forEach((n, i) => { n.i = i; });
  S.way = everything.filter((n) => n.waypoint);
  // rings are drawn, listed and offered only as far as the furthest one that holds an address
  const far = everything.reduce((m, n) => Math.max(m, n.ringIdx || 0), 1);
  S.ringCount = Math.min(RING_COUNT, far + 1);
  S.homeR = Math.min(225, ringRadius(far) + 14);
  HOME_TARGET.z = 34 * S.homeR / 225;
  const want = String(DATA_URL === ALL_URL && ASKED !== null ? ASKED : (data.threshold && data.threshold.minBalance != null ? data.threshold.minBalance : '0'));
  let idx = CUT_STEPS.findIndex((s) => units(s) === units(want));
  if (idx < 0) { CUT_STEPS.push(want); CUT_STEPS.sort((a, b) => (units(a) < units(b) ? -1 : 1)); idx = CUT_STEPS.indexOf(want); }
  S.proposedIdx = S.cutIdx = idx;
  S.cut = units(CUT_STEPS[idx]);
}
/* ---------- what features plug into (assets/tokenomics/features/README.md) ---------- */
const hooks = { filter: [], size: [], color: [], tip: [], body: [], click: [], on: {} };
function emit(name, arg) { (hooks.on[name] || []).forEach((f) => { try { f(arg); } catch (e) { /* a feature never takes the map down */ } }); }
function shown(n) { return n.isOrigin || ((n.always || n.u >= S.cut) && hooks.filter.every((f) => f(n))); }
/* the body that stands for an address on the map: itself, unless a feature draws it inside another (an owner) */
function bodyOf(n) { for (const f of hooks.body) { try { const b = f(n); if (b && b.pos) return b; } catch (e) {} } return n; }

/* ---------- names: from the file, from the community list, and the viewer's own (kept in this browser) ---------- */
const SAVED_KEY = 'stables_minima_holdings_saved_v1';   // the same list Onchain Watch keeps
function loadMine() {
  try { const r = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(r) ? r.filter((x) => x && typeof x.address === 'string') : []; }
  catch (e) { return []; }
}
function saveMine(rows) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(rows)); return true; } catch (e) { return false; } }
function nameOf(n) { const x = S.names.get(n.address.toLowerCase()); return x ? x.label : ''; }
function display(n) { return nameOf(n) || (n.isOrigin ? 'Origin' : shortAddr(n.address)); }
/* An address written the Minima way (Mx...) as the 0x form the map uses. */
function hexAddress(a) {
  const t = String(a).trim();
  if (!/^Mx[0-9A-Za-z]+$/.test(t)) return t;
  const b = t.slice(2).toLowerCase().replace(/w/g, 'i').replace(/y/g, 'l').replace(/z/g, 'o');
  let n = 0n;
  for (const c of b) { const v = parseInt(c, 32); if (Number.isNaN(v)) return t; n = n * 32n + BigInt(v); }
  const h = n.toString(16);                        // 1, two bytes of length, the address, four bytes of check
  return h.length > 14 ? '0x' + h.slice(5, -8) : t;
}
function addNames(list, source) {
  (Array.isArray(list) ? list : []).forEach((x) => { if (x && x.address && x.label) S.names.set(hexAddress(x.address).toLowerCase(), { label: String(x.label).slice(0, 40), source }); });
}
function loadNames() {
  S.names.clear();
  addNames(S.data.names, 'file'); addNames(S.community, 'community'); addNames(loadMine(), 'mine');
  const box = $('tk-name-labels'); box.textContent = ''; S.nameEls = [];
  S.nodes.filter((n) => n.isOrigin).concat(S.nodes.filter((n) => nameOf(n) && !n.isOrigin).slice(0, 40)).forEach((n) => {
    const el = document.createElement('span'); el.className = 'tk-name-label'; el.textContent = display(n);
    box.appendChild(el); S.nameEls.push({ n, el });
  });
  if (S.three) S.three.dirty = true;
}

/* ---------- colours, read from the stylesheet so light and dark stay in one place ---------- */
function css(name) { return getComputedStyle(root).getPropertyValue(name).trim(); }
function palette() {
  return {
    near: new THREE.Color(css('--tk-ring-near')), far: new THREE.Color(css('--tk-ring-far')),
    origin: new THREE.Color(css('--tk-origin')), line: new THREE.Color(css('--tk-orbit')),
    lineHi: new THREE.Color(css('--tk-orbit-hi')), dim: new THREE.Color(css('--tk-dim')),
    path: new THREE.Color(css('--tk-path')), way: new THREE.Color(css('--tk-way')), link: new THREE.Color(css('--tk-link')),
  };
}
function ringColor(p, i) { return i === 0 ? p.origin.clone() : p.near.clone().lerp(p.far, (i - 1) / 20); }

/* ---------- the scene ---------- */
function initScene() {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' }); }
  catch (e) { return false; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = 'tk-canvas';
  renderer.domElement.setAttribute('aria-label', 'Map of Minima holders by distance from the origin');
  renderer.domElement.setAttribute('role', 'img');
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 8000);
  camera.position.set(0, 250, 300);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.minDistance = 6; controls.maxDistance = 2400;
  // a drag turns the map around its center and never tips it: the tilt is fixed (founder, 2026-12-03)
  controls.minPolarAngle = controls.maxPolarAngle = TILT;
  controls.zoomToCursor = true;
  scene.add(new THREE.AmbientLight(0xffffff, 1.5));
  const sun = new THREE.PointLight(0xffffff, 2.4, 0, 0);
  scene.add(sun);
  // the origin wears Minima's mark (the shape published at minima.global/logos), always facing the viewer
  const mark = originMark();
  if (mark) scene.add(mark);
  const top = new THREE.DirectionalLight(0xffffff, 0.9); top.position.set(0.3, 1, 0.4); scene.add(top);

  const BIG = Math.min(260, S.nodes.length);
  const mat = () => new THREE.MeshLambertMaterial();
  const big = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 4), mat(), BIG);
  const small = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat(), Math.max(1, S.nodes.length - BIG));
  big.frustumCulled = small.frustumCulled = false;
  scene.add(big, small);

  const orbits = [];
  for (let i = 1; i < S.ringCount; i++) {
    const pts = [];
    for (let a = 0; a <= 160; a++) pts.push(new THREE.Vector3(Math.cos((a / 160) * Math.PI * 2) * ringRadius(i), 0, Math.sin((a / 160) * Math.PI * 2) * ringRadius(i)));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ transparent: true }));
    orbits.push(line); scene.add(line);
  }
  const wayGeo = new THREE.BufferGeometry().setFromPoints(S.way.map((n) => n.pos));
  const wayPts = new THREE.Points(wayGeo, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.55 }));
  wayPts.visible = false; scene.add(wayPts);
  const path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95 }));
  path.visible = false; path.frustumCulled = false; scene.add(path);
  const links = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.75 }));
  links.visible = false; links.frustumCulled = false; scene.add(links);

  S.three = { renderer, scene, camera, controls, big, small, BIG, orbits, wayPts, path, links, dirty: true, anim: null };
  controls.addEventListener('change', () => { S.three.dirty = true; });
  new ResizeObserver(resize).observe(stage);
  controls.addEventListener('start', () => { S.three.moved = true; });
  resize(); paint(); wirePointer();
  (function loop() {
    requestAnimationFrame(loop);
    const T = S.three;
    if (T.anim) stepAnim(); else controls.update();
    if (T.dirty) { T.dirty = false; renderer.render(scene, camera); placeOverlays(); }
  })();
  return true;
}
function resize() {
  const T = S.three, w = stage.clientWidth, h = stage.clientHeight;
  if (!T || !w || !h) return;
  T.renderer.setSize(w, h, false);
  T.camera.aspect = w / h;
  // on a narrow screen the pop-up sits over the lower half, so the map moves up while it is open
  if (w <= 700 && S.selected >= 0) T.camera.setViewOffset(w, h, 0, Math.round(h * 0.25), w, h); else T.camera.clearViewOffset();
  T.camera.updateProjectionMatrix();
  if (!T.moved && !T.anim && S.selected < 0 && S.focus < 0) { T.camera.position.copy(homePos()); T.controls.target.copy(HOME_TARGET); }
  T.dirty = true;
}
/* Sizes, colours and what is drawn: called when the cutoff, the focus or the theme changes. */
function paint() {
  const T = S.three; if (!T) return;
  const p = palette(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
  const sel = S.selected >= 0 ? S.nodes[S.selected] : null, near = sel ? new Set(sel.links) : null;
  S.nodes.forEach((n, i) => {
    const mesh = i < T.BIG ? T.big : T.small, k = i < T.BIG ? i : i - T.BIG;
    let s = shown(n) ? n.size : 0;
    for (const f of hooks.size) s = f(n, s);
    n.drawSize = s;
    m.compose(n.pos, q, v.set(s, s, s)); mesh.setMatrixAt(k, m);
    const c = ringColor(p, n.ringIdx);
    if (S.focus >= 0 && n.ringIdx !== S.focus && !n.isOrigin) c.lerp(p.dim, 0.86);
    else if (near && n !== sel && !near.has(n) && !n.isOrigin) c.lerp(p.dim, 0.7);   // the chosen address and its links stand out
    for (const f of hooks.color) f(n, c);
    mesh.setColorAt(k, c);
  });
  [T.big, T.small].forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
  T.orbits.forEach((line, j) => {
    const hi = S.focus === j + 1;
    line.material.color.copy(hi ? p.lineHi : p.line);
    line.material.opacity = hi ? 1 : S.focus >= 0 ? 0.3 : 0.75;
  });
  T.wayPts.material.color.copy(p.way); T.wayPts.visible = S.showWay;
  T.path.material.color.copy(p.path);
  const ends = [];
  if (sel) { const from = bodyOf(sel); sel.links.forEach((o) => { if (!(o.waypoint ? S.showWay : shown(o))) return; const to = o.waypoint ? o : bodyOf(o); if (to !== from) ends.push(from.pos, to.pos); }); }
  T.links.geometry.dispose(); T.links.geometry = new THREE.BufferGeometry().setFromPoints(ends);
  T.links.material.color.copy(p.link); T.links.visible = ends.length > 0;
  emit('paint', p);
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
  let k = Math.min(1, (performance.now() - a.t0) / 650); const e = 1 - Math.pow(1 - k, 3);
  T.camera.position.lerpVectors(a.p0, a.p1, e); T.controls.target.lerpVectors(a.q0, a.q1, e);
  T.camera.lookAt(T.controls.target);
  T.dirty = true; if (k >= 1) T.anim = null;
}
/* far enough to hold the last ring, whatever the shape of the screen; aimed a little toward the
   viewer, because the near half of the disc is the half that looks bigger */
const HOME_TARGET = new THREE.Vector3(0, 0, 34);
const TILT = Math.atan2(0.77, 0.64);   // the one viewing angle, measured from straight above
function homePos() {
  const T = S.three, t = Math.tan((T.camera.fov * Math.PI) / 360);
  const R = S.homeR || 225;
  const d = Math.max(R / (t * T.camera.aspect), R / 1.5 / t) * 1.04;
  return new THREE.Vector3(0, 0.64, 0.77).multiplyScalar(d * 1.08).add(HOME_TARGET);
}
function viewAll() { S.three.moved = false; glide(homePos(), HOME_TARGET.clone()); }
function viewRing(i) {
  const r = Math.max(26, ringRadius(i) * 1.25), T = S.three; if (!T) return;
  const d = r / Math.tan((T.camera.fov * Math.PI) / 360) / Math.min(1, T.camera.aspect);
  T.moved = true;
  glide(new THREE.Vector3(0, d * 0.64, d * 0.77), new THREE.Vector3(0, 0, 0));
}
function viewNode(n) {
  const T = S.three; if (!T) return;
  T.moved = true;
  const d = Math.max(14, n.size * 9), dir = n.isOrigin ? new THREE.Vector3(0, 0, 1) : n.pos.clone().setY(0).normalize();
  glide(n.pos.clone().add(dir.multiplyScalar(d * 0.77)).add(new THREE.Vector3(0, d * 0.64, 0)), n.pos.clone());
}

/* ---------- finding the body under the pointer (screen space, so small bodies stay tappable) ---------- */
const tmp = new THREE.Vector3();
function project(pos) {
  const T = S.three; tmp.copy(pos).project(T.camera);
  return { x: (tmp.x + 1) / 2 * stage.clientWidth, y: (1 - tmp.y) / 2 * stage.clientHeight, z: tmp.z };
}
const ORIGIN_MARK = 13;  // width of the origin's mark, in the map's own units
function originMark() {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fillStyle = '#0a1826'; g.fill();
    g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.stroke();
    const P = [227.23, 68.46, 214.71, 123.8, 198.71, 56.93, 142.58, 34.18, 127.38, 101.14, 113.96, 22.65, 57.83, 0, 0, 255.64, 61.3, 255.64, 79.09, 177.15, 92.4, 255.64, 153.8, 255.64, 168.91, 188.68, 184.9, 255.64, 246.21, 255.64, 283.46, 91.11];
    const k = 150 / 283.46, ox = 128 - (283.46 * k) / 2, oy = 128 - (255.64 * k) / 2;
    g.beginPath();
    for (let i = 0; i < P.length; i += 2) { const x = ox + P[i] * k, y = oy + P[i + 1] * k; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fillStyle = '#ffffff'; g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.scale.set(ORIGIN_MARK, ORIGIN_MARK, 1); sp.position.set(0, 0, 0); sp.renderOrder = 2;
    S.originMark = sp;
    return sp;
  } catch (e) { return null; }   // without it the origin stays the small body it was
}
function pxSize(n) {
  const T = S.three, d = T.camera.position.distanceTo(n.pos) || 1;
  const size = n.isOrigin && S.originMark ? Math.max(ORIGIN_MARK / 2, n.size) : (n.drawSize != null ? n.drawSize : n.size);   // the origin is as wide as its mark
  return size * (stage.clientHeight / 2) / (Math.tan((T.camera.fov * Math.PI) / 360) * d);
}
function pick(x, y, reach) {
  let best = null, bestScore = Infinity;
  for (const n of S.nodes) {
    if (!shown(n) || n.drawSize === 0) continue;
    if (S.focus >= 0 && n.ringIdx !== S.focus && !n.isOrigin) continue;
    const s = project(n.pos); if (s.z > 1 || s.z < -1) continue;
    // the origin is as wide as its mark
    const r = n.isOrigin && S.originMark ? Math.max(pxSize(n), (ORIGIN_MARK / 2) * (stage.clientHeight / 2) / (Math.tan((S.three.camera.fov * Math.PI) / 360) * (S.three.camera.position.distanceTo(n.pos) || 1))) : pxSize(n), d = Math.hypot(s.x - x, s.y - y);
    if (d > Math.max(r, reach)) continue;
    const score = d - r;                       // inside a big body beats near a small one
    if (score < bestScore) { bestScore = score; best = n; }
  }
  return best;
}
function wirePointer() {
  const el = S.three.renderer.domElement, tip = $('tk-tip');
  let down = null, raf = 0, lastTap = null;
  el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; tip.hidden = true; });
  el.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) { down = null; return; }
    down = null;
    // a double click or double tap brings the whole map back
    const now = e.timeStamp;   // when the tap happened, not when a busy page got to it
    if (lastTap && now - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { lastTap = null; select(null); setFocus(-1, true); return; }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    const b = el.getBoundingClientRect();
    const n = pick(e.clientX - b.left, e.clientY - b.top, e.pointerType === 'mouse' ? 8 : 18);
    if (n) { select(n, false); return; }
    // no body under the tap: a feature may take it (a line, for its transactions) before the selection is dropped
    const reach = e.pointerType === 'mouse' ? 8 : 18;
    for (const f of hooks.click) { try { if (f(e.clientX - b.left, e.clientY - b.top, reach)) return; } catch (err) { /* a feature never takes the map down */ } }
    select(null);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const b = el.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      const n = pick(x, y, 8);
      el.style.cursor = n ? 'pointer' : 'grab';
      if (!n) { tip.hidden = true; return; }
      const t = { title: display(n), u: n.u, note: ringName(n.ringIdx) };
      for (const f of hooks.tip) { try { f(n, t); } catch (err) { /* a feature never takes the map down */ } }
      tip.innerHTML = '<strong>' + esc(t.title) + '</strong><span>' + fmt(t.u) + ' MINIMA · ' + esc(t.note) + '</span>';
      tip.hidden = false;
      tip.style.left = Math.min(x + 14, stage.clientWidth - tip.offsetWidth - 6) + 'px';
      tip.style.top = Math.max(6, y - tip.offsetHeight - 10) + 'px';
    });
  });
  el.addEventListener('pointerleave', () => { tip.hidden = true; });
}

/* ---------- labels and the selection mark, placed over the canvas after each draw ---------- */
function placeOverlays() {
  const T = S.three, box = $('tk-ring-labels');
  if (!box.childElementCount) {
    for (let i = 1; i < S.ringCount; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tk-ring-label'; b.textContent = i === 21 ? '20+' : String(i);
      b.setAttribute('aria-label', 'Focus ' + ringName(i).toLowerCase());
      b.addEventListener('click', () => setFocus(S.focus === i ? -1 : i, true));
      box.appendChild(b);
    }
  }
  // labels sit on the side of each ring that faces the viewer
  const az = Math.atan2(T.camera.position.x - T.controls.target.x, T.camera.position.z - T.controls.target.z) + 0.5;
  const a1 = project(new THREE.Vector3(Math.sin(az) * ringRadius(1), 0, Math.cos(az) * ringRadius(1)));
  const a2 = project(new THREE.Vector3(Math.sin(az) * ringRadius(2), 0, Math.cos(az) * ringRadius(2)));
  const gap = Math.hypot(a1.x - a2.x, a1.y - a2.y);
  const ringRects = [];   // where the ring numbers sit, so that no name is put over one
  [...box.children].forEach((b, j) => {
    const i = j + 1, s = project(new THREE.Vector3(Math.sin(az) * ringRadius(i), 0, Math.cos(az) * ringRadius(i)));
    const sparse = gap < 26 && !(i === 1 || i % 5 === 0 || i === 21) && S.focus !== i;
    const off = s.z > 1 || s.x < 8 || s.y < 8 || s.x > stage.clientWidth - 8 || s.y > stage.clientHeight - 8;
    b.hidden = sparse || off || gap < 9 && i !== 21 && i % 10 !== 0 && S.focus !== i;
    b.classList.toggle('is-on', S.focus === i);
    b.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y) + 'px) translate(-50%,-50%)';
    if (!b.hidden) ringRects.push({ l: s.x - 18, r: s.x + 18, t: s.y - 14, b: s.y + 14 });
  });
  // the origin first, then the largest holders: a label that would cover one already placed gives way
  const taken = ringRects;
  S.nameEls.forEach((x) => {
    const o = x.n, el = x.el, s = project(o.pos);
    let off = !shown(o) || o.drawSize === 0 || s.z > 1 || s.x < 0 || s.y < 0 || s.x > stage.clientWidth || s.y > stage.clientHeight || (S.focus >= 0 && o.ringIdx !== S.focus && !o.isOrigin) || (!o.isOrigin && !S.showKnown);
    if (!off) {
      if (!x.w) { el.hidden = false; x.w = el.offsetWidth || 120; x.h = el.offsetHeight || 22; }
      const y1 = s.y - pxSize(o) - 5, r = { l: s.x - x.w / 2 - 3, r: s.x + x.w / 2 + 3, t: y1 - x.h - 2, b: y1 + 2 };
      const hits = (b) => taken.some((q) => b.l < q.r && b.r > q.l && b.t < q.b && b.b > q.t);
      // above the body; where another name is already there, under it; where both are taken, it gives way
      const y2 = s.y + pxSize(o) + 5, under = { l: r.l, r: r.r, t: y2 - 2, b: y2 + x.h + 2 };
      const put = !hits(r) ? r : !hits(under) ? under : null;
      off = !put;
      if (put) { taken.push(put); el.style.transform = put === r ? 'translate(' + Math.round(s.x) + 'px,' + Math.round(y1) + 'px) translate(-50%,-100%)' : 'translate(' + Math.round(s.x) + 'px,' + Math.round(y2) + 'px) translate(-50%,0)'; }
    }
    el.hidden = off;
  });
  const mark = $('tk-mark'), n = S.selected >= 0 ? S.nodes[S.selected] : null;
  if (!n || !shown(n)) { mark.hidden = true; emit('frame'); return; }
  const b = bodyOf(n), s = project(b.pos), r = Math.max(9, pxSize(b) + 5);
  mark.hidden = s.z > 1;
  mark.style.width = mark.style.height = r * 2 + 'px';
  mark.style.transform = 'translate(' + (s.x - r) + 'px,' + (s.y - r) + 'px)';
  emit('frame');
}

/* ---------- selection and its pop-up ---------- */
function select(n, fly) {
  const card = $('tk-card'), T = S.three;
  if (!n) {
    S.selected = -1; card.hidden = true; resize();
    if (T) T.path.visible = false;
    paint(); emit('select', null);
    return;
  }
  S.selected = n.i;
  if (S.focus >= 0 && n.ringIdx !== S.focus && !n.isOrigin) setFocus(-1, false);
  if (!shown(n)) setCut(CUT_STEPS.reduce((best, s, i) => (units(s) <= n.u ? i : best), 0));
  const steps = n.hops === 1 ? '1 step' : n.hops + ' steps';
  $('tk-card-title').textContent = nameOf(n) || (n.isOrigin ? 'Origin' : 'Address');
  $('tk-card-addr').textContent = n.address;
  $('tk-card-short').textContent = nameOf(n) || n.isOrigin ? '' : shortAddr(n.address);
  $('tk-card-bal').textContent = fmt(n.u) + ' MINIMA';
  $('tk-card-ring').textContent = n.isOrigin ? 'Ring 0, the center of the map' : ringName(n.ringIdx) + ': ' + steps + ' from the origin';
  $('tk-card-pct').textContent = fmtPct(share(n.u));
  $('tk-card-seen').textContent = n.firstSeen || 'Not recorded';
  const par = $('tk-card-parent');
  par.hidden = !n.parent;
  if (n.parent) {
    par.textContent = n.parent.isOrigin ? 'The origin' : shortAddr(n.parent.address) + (n.parent.waypoint ? ' (holds none)' : '');
    par.disabled = !!n.parent.waypoint;
    par.onclick = () => select(n.parent, true);
  }
  $('tk-card-parent-row').hidden = !n.parent;
  $('tk-card-link').href = EXPLORER + encodeURIComponent(n.address);
  $('tk-card-copy').textContent = 'Copy address';
  renderLinks(n); renderNaming(n);
  card.hidden = false; resize(); paint();
  if (T) {
    const pts = []; let c = n, guard = 0;
    while (c && guard++ < 64) { pts.push(c === n ? bodyOf(n).pos : c.pos); c = c.parent; }
    T.path.geometry.dispose(); T.path.geometry = new THREE.BufferGeometry().setFromPoints(pts);
    T.path.visible = pts.length > 1; T.dirty = true;
    if (fly) viewNode(n);
  }
  emit('select', n);
}

function renderLinks(n) {
  const drawn = n.links.filter((o) => !o.waypoint && shown(o));
  const small = n.links.filter((o) => !o.waypoint && !shown(o)).length, pass = n.links.filter((o) => o.waypoint).length;
  const bits = [];
  if (small) bits.push(commas(String(small)) + ' left out as small holdings');
  if (pass) bits.push(commas(String(pass)) + ' pass-through');
  $('tk-card-linkcount').textContent = commas(String(n.links.length)) + (n.links.length === 1 ? ' address' : ' addresses') + (bits.length ? ' (' + bits.join(', ') + ')' : '');
  drawn.sort((a, b) => (a.u < b.u ? 1 : a.u > b.u ? -1 : 0));
  $('tk-card-links').innerHTML = drawn.slice(0, 60).map((o) =>
    '<li><button type="button" class="tk-link-btn" data-i="' + o.i + '"><span class="tk-top-addr">' + esc(display(o)) + '</span>'
    + '<span class="tk-top-ring">' + esc(ringName(o.ringIdx)) + '</span><span class="tk-top-bal">' + fmt(o.u, 0) + '</span></button></li>').join('')
    + (drawn.length > 60 ? '<li class="tk-more">and ' + commas(String(drawn.length - 60)) + ' smaller ones</li>' : '');
  $('tk-card-links-wrap').hidden = drawn.length === 0;
}
function renderNaming(n) {
  const x = S.names.get(n.address.toLowerCase()), mine = !!x && x.source === 'mine';
  $('tk-name-form').hidden = true; $('tk-name-note').hidden = true;
  $('tk-name-open').textContent = mine ? 'Change my name for it' : 'Name this address';
  $('tk-name-remove').hidden = !mine;
  $('tk-card-named').hidden = !x;
  if (x) $('tk-card-named').textContent = mine ? 'Named by you, on this device.' : (x.source === 'community' || S.data.source === 'archive') ? 'Name given by the community. Not confirmed by the owner of the address.' : 'Example name, simulated.';
}
function keepName(n, label) {          // label '' removes the viewer's own name
  const rows = loadMine().filter((r) => String(r.address).toLowerCase() !== n.address.toLowerCase());
  if (label) rows.push({ id: 's' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36), label, address: n.address });
  if (!saveMine(rows)) return false;
  loadNames(); renderPanel(); select(n, false);
  return true;
}

/* ---------- focus, cutoff, theme ---------- */
function setFocus(i, move) {
  S.focus = i;
  $('tk-focus').value = String(i);
  document.querySelectorAll('#tk-rings tbody tr').forEach((tr) => tr.classList.toggle('is-on', Number(tr.dataset.ring) === i));
  paint();
  if (move) { if (i > 0) viewRing(i); else if (i === 0) viewNode(S.nodes.find((n) => n.isOrigin)); else viewAll(); }
}
function setCut(idx) {
  S.cutIdx = idx; S.cut = units(CUT_STEPS[idx]);
  $('tk-cut').value = String(idx);
  paint(); renderPanel();
  if (S.selected >= 0 && !shown(S.nodes[S.selected])) select(null);
  else if (S.selected >= 0) renderLinks(S.nodes[S.selected]);
}
function setTheme(t) {
  S.theme = t; root.dataset.tkTheme = t;
  $('tk-theme').textContent = t === 'dark' ? 'Light view' : 'Dark view';
  try { localStorage.setItem('stables_tokenomics_theme', t); } catch (e) {}
  paint();
}

/* ---------- the wrap-up panel ---------- */
function renderPanel() {
  const rings = Array.from({ length: S.ringCount }, () => ({ count: 0, total: 0n }));
  let outCount = 0, outTotal = 0n, drawnCount = 0, drawnTotal = 0n;
  const within = (h) => S.nodes.reduce((a, n) => (shown(n) && n.hops <= h ? a + n.u : a), 0n);
  for (const n of S.nodes) {
    if (!shown(n)) { outCount++; outTotal += n.u; continue; }
    rings[n.ringIdx].count++; rings[n.ringIdx].total += n.u; drawnCount++; drawnTotal += n.u;
  }
  // a capped file: the smallest holders are counted by the data, not carried, so they are never drawn
  const th = S.data.threshold || {}, lowCount = Number(th.belowFloorCount) || 0;
  const lowTotal = lowCount ? units(th.belowFloorBalanceTotal || '0') : 0n;
  outCount += lowCount; outTotal += lowTotal;
  const held = S.nodes.reduce((a, n) => (n.u > 0n ? a + 1 : a), 0) + lowCount;
  // the larger file is refreshed less often than the everyday one: its own block and day are said where the size is picked
  const allLead = DATA_URL === ALL_URL && S.data.asOfBlock != null
    ? 'Every address, as read at block ' + commas(String(S.data.asOfBlock)) + ' on ' + new Date(S.data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) + '; the map with the usual minimum may be more recent. '
    : '';
  $('tk-cut-out').textContent = allLead + (outCount === 0
    ? 'Left out: no address.'
    : 'Left out: ' + commas(String(outCount)) + ' addresses holding ' + fmt(outTotal) + ' MINIMA in all (' + fmtPct(share(outTotal)) + ' of the supply).'
      + (lowCount ? ' Of these, ' + commas(String(lowCount)) + ' hold less than ' + fmt(units(th.floorBalance || '0')) + ' MINIMA each: the map counts them and never draws them, whatever the cutoff.' : ''));
  $('tk-stat-shown').textContent = commas(String(drawnCount));
  $('tk-stat-shown-sub').textContent = 'of ' + commas(String(held)) + ' addresses with a balance';
  $('tk-stat-5').textContent = fmtPct(share(within(5)));
  let top = 0n, c = 0; for (const n of S.nodes) { if (c++ >= 10) break; top += n.u; }
  $('tk-stat-top').textContent = fmtPct(share(top));

  const maxShare = Math.max(...rings.map((r) => share(r.total)), 0.0001);
  $('tk-rings').querySelector('tbody').innerHTML = rings.map((r, i) => {
    const p = share(r.total);
    return '<tr data-ring="' + i + '"' + (S.focus === i ? ' class="is-on"' : '') + '>'
      + '<th scope="row"><button type="button" class="tk-ring-btn" data-ring="' + i + '">' + (i === 0 ? 'Origin' : i === 21 ? '20+' : i) + '</button></th>'
      + '<td class="num">' + commas(String(r.count)) + '</td>'
      + '<td class="num">' + fmt(r.total, 0) + '</td>'
      + '<td class="bar"><span class="tk-bar"><span style="width:' + (r.total > 0n ? Math.max(0.6, (p / maxShare) * 100) : 0).toFixed(2) + '%"></span></span></td>'
      + '<td class="num">' + fmtPct(p) + '</td></tr>';
  }).join('');
  $('tk-rings').querySelector('tfoot').innerHTML = '<tr><th scope="row">All drawn</th><td class="num">' + commas(String(drawnCount))
    + '</td><td class="num">' + fmt(drawnTotal, 0) + '</td><td class="bar"></td><td class="num">' + fmtPct(share(drawnTotal)) + '</td></tr>'
    + (outCount ? '<tr><th scope="row">Left out</th><td class="num">' + commas(String(outCount)) + '</td><td class="num">' + fmt(outTotal, 0) + '</td><td class="bar"></td><td class="num">' + fmtPct(share(outTotal)) + '</td></tr>' : '');

  emit('panel');
}
/* ---------- controls ---------- */
function wire() {
  const focus = $('tk-focus');
  focus.innerHTML = '<option value="-1">All rings</option>' + Array.from({ length: S.ringCount }, (_, i) => '<option value="' + i + '">' + ringName(i) + '</option>').join('');
  focus.addEventListener('change', () => setFocus(Number(focus.value), true));
  const cut = $('tk-cut');
  // one setting among the others: the smallest holding drawn. Sizes under what the file carries would change nothing.
  const floorU = units(String((S.data.threshold && S.data.threshold.floorBalance) || '0'));
  // The everyday file offers its own sizes, and the smaller ones (down to "All") as a request for the larger file.
  // The larger file offers the smaller sizes and the everyday ones; the sizes in between would crowd the list.
  const all = DATA_URL === ALL_URL, more = !all && !!ALL_URL && S.data.source === 'archive';
  const everydayU = units(String((S.data.threshold && S.data.threshold.everydayMinBalance) || '1000'));
  const label = (v) => (units(v) === 0n ? 'All' : fmt(units(v), units(v) < SCALE ? undefined : 0));
  cut.innerHTML = CUT_STEPS.map((v, i) => {
    const low = LOW_STEPS.includes(v);
    if (all ? (low || i === S.proposedIdx || units(v) >= everydayU) : (i === S.proposedIdx || units(v) >= floorU)) return '<option value="' + i + '">' + label(v) + '</option>';
    return more && low ? '<option value="' + i + '" data-more="1">' + label(v) + '</option>' : '';
  }).join('');
  cut.value = String(S.cutIdx);
  const onCut = () => {
    const i = Number(cut.value), opt = cut.options[cut.selectedIndex];
    if (!(i >= 0 && i < CUT_STEPS.length)) return;
    const u = units(CUT_STEPS[i]), ask = u === 0n ? 'all' : CUT_STEPS[i];
    if (opt && opt.dataset.more) {   // not in this file: the page opens again on the larger one, at this size
      if (cut.disabled) return;
      cut.disabled = true;
      $('tk-cut-out').textContent = 'Loading every address. This is a larger file and can take a moment.';
      try { const to = new URL(location.href); to.searchParams.set('min', ask); location.assign(to.toString()); } catch (e) { cut.disabled = false; }
      return;
    }
    if (i !== S.cutIdx) setCut(i);
    if (all) {   // the address bar keeps the size, so a reload or a shared link opens the same view
      try { const to = new URL(location.href); if (u < everydayU) to.searchParams.set('min', ask); else to.searchParams.delete('min'); history.replaceState(null, '', to.toString()); } catch (e) {}
    }
  };
  cut.addEventListener('change', onCut); cut.addEventListener('input', onCut);
  $('tk-reset').addEventListener('click', () => { select(null); setFocus(-1, true); });
  $('tk-theme').addEventListener('click', () => setTheme(S.theme === 'dark' ? 'light' : 'dark'));
  /* "How to read this map": behind the ? button, over the map (inside the map panel, so it also shows in full screen) */
  const how = $('tk-how'), howOpen = $('tk-how-open');
  const showHow = (on) => { how.hidden = !on; howOpen.setAttribute('aria-expanded', on ? 'true' : 'false'); if (on) how.firstElementChild.focus(); else howOpen.focus(); };
  howOpen.addEventListener('click', () => showHow(how.hidden));
  $('tk-how-close').addEventListener('click', () => showHow(false));
  how.addEventListener('click', (e) => { if (e.target === how) showHow(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !how.hidden) showHow(false); });
  $('tk-way').addEventListener('change', (e) => { S.showWay = e.target.checked; paint(); });
  $('tk-known').addEventListener('change', (e) => { S.showKnown = e.target.checked; paint(); });   // the names beside the known addresses, on or off
  /* the box can be reduced to its title: the picked address and its lines stay on the map */
  $('tk-card-min').addEventListener('click', () => {
    const card = $('tk-card'), min = !card.classList.contains('is-min'), b = $('tk-card-min');
    card.classList.toggle('is-min', min); b.textContent = min ? '+' : '−'; b.setAttribute('aria-expanded', min ? 'false' : 'true');
    const t = min ? 'Show the details again' : 'Reduce this box, keep the lines'; b.title = t; b.setAttribute('aria-label', t);
    resize();
  });
  $('tk-zoom-in').addEventListener('click', () => zoom(0.7));
  /* Full screen: the browser's own where it has one for an element; otherwise the map fills the window. */
  /* The search, the rings and the display switches come along, so the whole map panel goes full screen. */
  const fullBtn = $('tk-full'), fullBox = stage.closest('.tk-scene-panel') || stage;
  const setFull = (on) => {
    stage.classList.toggle('is-full', on); fullBox.classList.toggle('is-full-panel', on); document.documentElement.classList.toggle('tk-has-full', on);
    fullBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); fullBtn.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); fullBtn.title = on ? 'Leave full screen' : 'Full screen';
    resize(); setTimeout(resize, 120);
  };
  const leaveFull = () => { if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* the class is removed below */ } } setFull(false); };
  fullBtn.addEventListener('click', () => {
    if (stage.classList.contains('is-full')) { leaveFull(); return; }
    setFull(true);
    if (fullBox.requestFullscreen) { try { const p = fullBox.requestFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* the window-filling view stays */ } }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && stage.classList.contains('is-full')) setFull(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stage.classList.contains('is-full') && !document.fullscreenElement && S.selected < 0) leaveFull(); });
  $('tk-zoom-out').addEventListener('click', () => zoom(1.4));
  /* Move: with the arrows button on, a drag (one finger on a phone) slides the map in place of turning it.
     A right drag, or two fingers, slides it at any time. "Whole map" brings it back to the center. */
  $('tk-move').addEventListener('click', () => {
    const T = S.three; if (!T) return;
    const b = $('tk-move'), on = b.getAttribute('aria-pressed') !== 'true';
    T.controls.enablePan = true; T.controls.screenSpacePanning = true;
    T.controls.mouseButtons.LEFT = on ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    T.controls.touches.ONE = on ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('is-on', on);
    const t = on ? 'Drag turns the map again' : 'Drag to move the map'; b.title = t; b.setAttribute('aria-label', t);
    stage.classList.toggle('is-moving', on);
  });
  $('tk-card-close').addEventListener('click', () => select(null));
  $('tk-card-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('tk-card-addr').textContent); $('tk-card-copy').textContent = 'Copied'; }
    catch (e) { $('tk-card-copy').textContent = 'Select the address and copy it'; }
  });
  $('tk-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('tk-search-input').value.trim().toLowerCase(), msg = $('tk-search-msg');
    msg.hidden = true;
    if (!q) return;
    let hit = S.byAddr.get(q);
    if (!hit && q.length >= 2) hit = S.nodes.find((n) => nameOf(n).toLowerCase().includes(q));
    if (!hit && q.length >= 4) { const all = S.nodes.filter((n) => n.address.toLowerCase().includes(q)); if (all.length) hit = all[0]; }
    if (hit && hit.waypoint) { msg.textContent = 'That address moved Minima but holds none, so it has no body on the map. Turn on "Pass-through" to see where it sits.'; msg.hidden = false; return; }
    if (!hit) { msg.textContent = q.length < 4 ? 'Type at least 4 characters of the address, then search again.' : 'No holder on this map matches. Check the address or the name, or paste the address whole (it starts with 0x or Mx).'; msg.hidden = false; return; }
    select(hit, true);
    stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('tk-rings').addEventListener('click', (e) => {
    const b = e.target.closest('.tk-ring-btn'); if (!b) return;
    const i = Number(b.dataset.ring); setFocus(S.focus === i ? -1 : i, true);
    stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('tk-card-links').addEventListener('click', (e) => { const b = e.target.closest('.tk-link-btn'); if (b) select(S.nodes[Number(b.dataset.i)], true); });
  const nameNote = (text) => { const el = $('tk-name-note'); el.textContent = text; el.hidden = false; };
  const NO_STORE = 'This browser would not keep the name: its storage for this page is off or full. Allow site data for this page, then save again.';
  $('tk-name-open').addEventListener('click', () => {
    const n = S.nodes[S.selected], f = $('tk-name-form'); if (!n) return;
    const x = S.names.get(n.address.toLowerCase());
    f.hidden = !f.hidden; $('tk-name-note').hidden = true;
    $('tk-name-input').value = x && x.source === 'mine' ? x.label : '';
    if (!f.hidden) $('tk-name-input').focus();
  });
  $('tk-name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = S.nodes[S.selected], label = $('tk-name-input').value.trim().slice(0, 40); if (!n) return;
    if (!label) { nameNote('Type a short name first, for example the exchange or service the address belongs to.'); return; }
    if (keepName(n, label)) nameNote('Saved on this device. Onchain Watch shows the same name.'); else nameNote(NO_STORE);
  });
  $('tk-name-remove').addEventListener('click', () => { const n = S.nodes[S.selected]; if (n && !keepName(n, '')) nameNote(NO_STORE); });
  $('tk-name-suggest').addEventListener('click', () => {
    const n = S.nodes[S.selected], label = $('tk-name-input').value.trim().slice(0, 40); if (!n) return;
    // on simulated data nothing leaves the page
    if (S.data.source !== 'archive') { nameNote('Suggestions to the community open with the real map. Until then, use "Save for me": the name stays on this device.'); return; }
    if (!label) { nameNote('Type a short name first, then suggest it.'); return; }
    const entry = JSON.stringify({ label, address: n.address, contributor: '', notes: '', added: new Date().toISOString().slice(0, 10) }, null, 2);
    const body = '### Community address submission\n\nSubmit this form for Council review. Do not add secrets or private identity details.\n\n```json\n' + entry + '\n```\n\n_Submitted from the [Tokenomics map](https://stablescouncil.org/tokenomics.html)._';
    window.open('https://github.com/StablesCouncil/stablescouncil.github.io/issues/new?title=' + encodeURIComponent('Community address: ' + label) + '&body=' + encodeURIComponent(body), '_blank', 'noopener,noreferrer');
    nameNote('A GitHub page opened with your suggestion. Send it there; the Council reviews it before the name shows for everyone.');
  });
  const note = $('tk-sim-note');
  $('tk-sim-mark').addEventListener('click', (e) => { e.stopPropagation(); note.hidden = !note.hidden; });
  document.addEventListener('click', (e) => { if (!note.hidden && !note.contains(e.target)) note.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!note.hidden) note.hidden = true; else select(null); } });
}
function zoom(f) {
  const T = S.three; if (!T) return;
  const off = T.camera.position.clone().sub(T.controls.target);
  off.setLength(Math.max(T.controls.minDistance, Math.min(T.controls.maxDistance, off.length() * f)));
  glide(T.controls.target.clone().add(off), T.controls.target.clone());
}
function fail(text, withReload) {
  const box = $('tk-problem');
  $('tk-problem-text').textContent = text;
  $('tk-problem-reload').hidden = !withReload;
  box.hidden = false;
}

/* ---------- where the network, the archive and the map each stand ----------
   The same reading Onchain Watch shows. The map's own block comes from its data file; the other two
   from the Council's archive service, read again every minute. If that service does not answer, the
   line is not shown. The block of the map's own figures is written beside their day (set at the start). */
const BLOCKS_URL = (typeof window.STABLES_MINIMA_HOLDINGS_API === 'string' && window.STABLES_MINIMA_HOLDINGS_API.trim()
  ? window.STABLES_MINIMA_HOLDINGS_API.replace(/\/$/, '') : 'https://agent.stablescouncil.org') + '/api/devtools/archive-meta';
function watchBlocks(mapBlock) {
  // the same line as Onchain Watch: the network's block, the database's block, and how far behind it is
  $('tk-updated-wrap').title = 'Figures as of block ' + commas(String(mapBlock));
  const read = async () => {
    if (document.hidden) return;
    try {
      const r = await fetch(BLOCKS_URL, { headers: { Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      const db = d.block_db != null ? Number(d.block_db) : d.latest_block != null ? Number(d.latest_block) : NaN;
      const live = d.block_live != null ? Number(d.block_live) : db;
      if (!(db > 0)) throw new Error('no block');
      $('tk-block-live').textContent = commas(String(live));
      $('tk-block-db').textContent = commas(String(db));
      const behind = d.block_behind != null && !isNaN(Number(d.block_behind)) ? Number(d.block_behind) : live - db, el = $('tk-block-behind');
      el.hidden = false; el.textContent = (behind > 0 ? '-' : behind < 0 ? '+' : '') + Math.abs(behind).toLocaleString('en-GB');
      $('tk-blocks').hidden = false;
      S.blocks = { live, db, map: mapBlock };
    } catch (e) { /* the line stays as it was; the next reading tries again */ }
  };
  read(); setInterval(read, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) read(); });
}

/* ---------- start ---------- */
(async function start() {
  try { const t = localStorage.getItem('stables_tokenomics_theme'); if (t === 'light' || t === 'dark') { S.theme = t; root.dataset.tkTheme = t; } } catch (e) {}
  $('tk-theme').textContent = S.theme === 'dark' ? 'Light view' : 'Dark view';
  $('tk-problem-reload').addEventListener('click', () => location.reload());
  let data;
  try {
    const get = async (url) => {
      const r = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' });   // always the newest figures published
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    };
    try { data = await get(DATA_URL); }
    catch (e) { if (DATA_URL === BASE_URL) throw e; DATA_URL = BASE_URL; data = await get(BASE_URL); }   // the larger file did not come: the everyday one
  } catch (e) {
    stage.classList.add('is-empty');
    fail(location.protocol === 'file:'
      ? 'The map cannot read its data from a file opened on this device. Open it at stablescouncil.org/tokenomics.html instead.'
      : 'The map\'s data did not load. Check your connection, then reload the page.', location.protocol !== 'file:');
    return;
  }
  S.data = data;
  prepare(data);
  const sim = data.source !== 'archive';
  $('tk-sim-mark').hidden = !sim;
  $('tk-source').parentElement.hidden = true;   // once loaded, the line is left to the settings; the source is named in the method text below
  $('tk-source').textContent = '';
  $('tk-updated').textContent = new Date(data.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });   // the same day as the replay line, wherever the reader is
  if (data.asOfBlock != null) { $('tk-read-block').textContent = commas(String(data.asOfBlock)); $('tk-read-block-wrap').hidden = false; }   // the block the figures were read at, in plain sight
  if (!sim && data.asOfBlock != null) watchBlocks(Number(data.asOfBlock));
  const lost = data.unreached && Number(data.unreached.addressCount) > 0 ? data.unreached : null;
  $('tk-method').textContent = ((data.threshold && data.threshold.method) || '')
    + (data.note ? ' ' + data.note : '')
    + (lost ? ' ' + commas(String(lost.addressCount)) + ' addresses holding ' + fmt(units(lost.totalBalance || '0')) + ' MINIMA have no proven path to the origin and are not on the map.' : '');
  loadNames(); wire(); renderPanel();
  if (!sim) {   // names the community has agreed on; only for the real map
    fetch('/github/community-addresses.json', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : []))
      .then((list) => { S.community = Array.isArray(list) ? list : []; loadNames(); renderPanel(); if (S.selected >= 0) select(S.nodes[S.selected], false); }).catch(() => {});
  }
  if (!initScene()) {
    stage.classList.add('is-empty');
    fail('This browser could not start the 3D view. Turn on hardware acceleration in the browser settings, or open the page in another browser. The figures below are complete without it.', false);
  }
  root.classList.add('is-ready');
  /* Features: each is one file in features/, one default function that takes this object. The
     standalone preview carries them in the page (window.__tkFeatures) instead of loading files. */
  const api = {
    THREE, S, $, root, stage, EXPLORER, DATA_URL,
    onClick: (f) => { hooks.click.push(f); },
    units, fmt, fmtPct, share, commas, esc, shortAddr, ringName, ringRadius, nameOf, display, shown,
    select, setFocus, setCut, setTheme, paint, renderPanel, viewNode, viewRing, viewAll, glide, project, pxSize, palette, css,
    money: () => ({ DEC, SCALE, SUPPLY }),
    addFilter: (f) => { hooks.filter.push(f); },
    sizeOf: (f) => { hooks.size.push(f); },
    colorOf: (f) => { hooks.color.push(f); },
    tipOf: (f) => { hooks.tip.push(f); },
    standIn: (f) => { hooks.body.push(f); },
    bodyOf,
    on: (name, f) => { (hooks.on[name] = hooks.on[name] || []).push(f); },
    emit: (name, arg) => emit(name, arg),   // one feature tells the others (the period and what is shown: 'period')
    slot: (name) => $('tk-slot-' + name),
    dirty: () => { if (S.three) S.three.dirty = true; },
  };
  window.__tokenomics = api;
  const inline = window.__tkFeatures || null;
  for (const name of ['replay', 'share', 'table', 'owners', 'weight', 'changes']) {
    try {
      const f = inline ? inline[name] : (await import('./features/' + name + '.js')).default;
      if (typeof f === 'function') await f(api);
    } catch (e) { /* absent or failing: the map carries on without it */ }
  }
  paint(); renderPanel();
})();
