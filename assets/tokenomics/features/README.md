# Tokenomics map: features

The map's core is `../tokenomics.js`. Everything added on top is a feature: one file here, loaded by the
core after the map is ready. A feature that is missing or throws never takes the map down.

## The contract

- One file per feature, named in the core's list: `replay.js`, `share.js`, `table.js`, `owners.js`,
  `weight.js`, `changes.js`.
- The file has **no import** and exactly one export: `export default function (api) { ... }`. Everything the
  feature needs lives inside that function (the standalone preview inlines the file, so nothing outside it
  survives). Three.js is `api.THREE`.
- A feature never edits `tokenomics.html`, `tokenomics.css` or `tokenomics.js`. It builds its own elements
  into a slot and adds its own `<style>` element (one, with an id, scoped under `.tk-root`).
- It only reads. No network call except, where the feature's brief says so, a relative fetch of a data file
  that sits beside the page.

## `api`

| Member | What it is |
|---|---|
| `S` | The live state: `S.data` (the JSON file as read), `S.nodes` (holders, largest first; each has `address`, `u` BigInt units, `bal` Number, `ringIdx` 0..21, `hops`, `firstSeen`, `pos` Vector3, `size`, `drawSize`, `links` array of nodes, `parent`, `isOrigin`, `always` (holds nothing but is drawn: the first step when it is empty now), `i` index), `S.way` (pass-through addresses, `waypoint: true`), `S.inFile` (nodes then waypoints, in file order: the order `links` indexes use), `S.byAddr` (lower-case address to node), `S.names`, `S.nameEls` (the name labels over the map: `{ n, el }` pairs, placed by the core before `'frame'`; a feature may hide one there), `S.cut` (cutoff, BigInt), `S.focus` (ring index or -1), `S.selected` (index in `S.nodes` or -1), `S.showWay`, `S.theme`, `S.three` (`scene`, `camera`, `controls`, `renderer`, `big`, `small`, `links`, `path`; null when the 3D view could not start) |
| `addFilter(fn)` | `fn(node)` returning false hides the body and takes it out of the wrap-up sums. The origin is always shown. After changing what a filter answers, call `paint()` and `renderPanel()`. |
| `sizeOf(fn)` | `fn(node, size)` returns the size to draw (0 hides the body without removing it from the sums). |
| `colorOf(fn)` | `fn(node, color)` may change the THREE.Color in place. |
| `tipOf(fn)` | `fn(node, tip)` may change the hover tip in place: `tip.title`, `tip.u` (BigInt units), `tip.note`. |
| `standIn(fn)`, `bodyOf(node)` | `fn(node)` returns the node whose body stands for this one (an owner's lead address), or nothing. The selection mark, the links and the path start there. `bodyOf` gives the answer. |
| `on(name, fn)` | `'select'` (node or null), `'paint'` (the palette, after sizes and colours are set), `'panel'` (after the wrap-up is rendered), `'frame'` (after each draw: place your overlays here). |
| `slot(name)` | An element to build into: `toolbar` (beside the buttons), `meta` (the line under them), `above-stage`, `below-stage`, `stage` (over the canvas, absolutely positioned children), `card` (end of the address pop-up), `analysis` (end of the wrap-up panel), `after` (a place for a new panel after the wrap-up). |
| `select(node, fly)`, `setFocus(ring, move)`, `setCut(index)`, `setTheme(name)` | The core's own actions. |
| `paint()`, `renderPanel()`, `dirty()` | Redo sizes and colours; redo the wrap-up; ask for a redraw. |
| `viewNode`, `viewRing`, `viewAll`, `glide(pos, target)` | Camera moves (one glide, then still; the tilt is fixed). |
| `project(pos)`, `pxSize(node)` | Screen position `{x, y, z}` inside the stage, and a body's radius in pixels. |
| `shown(node)`, `nameOf`, `display`, `shortAddr`, `ringName`, `ringRadius` | What the core uses to decide and to label. |
| `units(str)`, `fmt(units, places)`, `fmtPct(n)`, `share(units)`, `commas(str)`, `money()` | Money. Balances are BigInt units; never add balances as floats. `money()` gives `{ DEC, SCALE, SUPPLY }`. |
| `palette()`, `css(name)` | The scene colours and any `--tk-*` variable, for the current view. |
| `esc(str)`, `$`, `root`, `stage`, `EXPLORER`, `THREE` | Helpers. Escape anything from the data before it goes into HTML. |

## House rules

- Words: plain ones. "address", "holdings", "steps from the origin", "links", "pass-through addresses".
  Sentence case. No em dash. Nothing that reads as final before it is.
- A warning says what to do about it, in the same message.
- Text is never under 13px. Controls are at least 44px tall on a phone (700px and under is the phone layout).
- Colours come from the `--tk-*` variables so the dark and the light view both work. Text wears the ink
  variables, never a series colour.
- Buttons, inputs and selects reuse `tk-btn`, `tk-btn--primary`, `tk-input`, `tk-select`, `tk-check`. The site
  restyles bare buttons, so a new button class needs the selector shape
  `.d028-page .tk-root button.my-class:not(.agent-fab) { ... !important }` for height, padding, border,
  radius, background and colour.
- An animation plays once, then holds still. No `setInterval`; use `requestAnimationFrame` and stop.
- Viewer conveniences may use `localStorage` inside try/catch; the feature must work without it.
- Only a plain `#name` survives in the page address (letters, digits, hyphens).
