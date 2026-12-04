# Stables ecosystem map: the data file

`ecosystem.html` reads one JSON file, `assets/ecosystem/ecosystem-registry.json`, and draws it. Another file of the
same schema can be read instead by setting `window.STABLES_ECOSYSTEM_DATA_URL` before `ecosystem.js` loads. The page
only reads. Sources for every fact are kept apart, in a private file that is never published.

```
{
  "generatedAt": "ISO-8601",
  "source": "draft" | "confirmed",
  "categories": [ { "id":"contract-script", "label":"Contract script", "shape":"cube (square)" }, ... ],
  "layers":     [ { "ring":0, "label":"Council", "description":"plain words" }, ... ],
  "clusters":   [ { "id":"money", "label":"Money and tokens", "summary":"plain words" }, ... ],
  "map": {
    "grounds": [ { "id":"minima", "label":"Minima network", "x0":-104, "x1":55 }, ... ],
    "areas":   [ { "id":"card", "label":"The card", "x0":-100, "x1":-24 }, ... ],
    "rows":    [ { "label":"Who decides", "z":-60 }, ... ],
    "z0":-70, "z1":60
  },
  "nodes": [ {
      "id":"card-vault", "name":"Card vault (R2T6)", "short":"Card vault",
      "category":"contract-script", "layer":2, "group":"stables" | "bay" | "venues" | "minima" | "outside" | "council",
      "order":1, "cluster":"money", "testOnly":true, "place": { "x":-66, "z":-11 },
      "status":"live" | "test" | "upcoming",
      "network":"minima" | "sepolia" | "ethereum" | "offchain",
      "summary":"plain words: what it does, who runs it",
      "operator":"who runs it, by role only",
      "roles":["plain words", ...],
      "technical": {
        "addresses":[ { "address":"0x...", "label":"...", "network":"minima", "review":true, "reviewNote":"..." } ],
        "tokenId":"0x...", "signatures":"7 of 11 sign each seal", "contract":"...", "notes":"..."
      },
      "code": { "url":"https://github.com/StablesCouncil/..." } | { "published":false } | { "none":"plain words" },
      "review": true
  } ],
  "edges": [ { "from":"approvers", "to":"card-vault", "kind":"governs" | "operates" | "signs-for" | "pays-out" | "feeds"
               | "bridges" | "depends-on" | "holds" | "issues" | "uses", "label":"plain words", "notes":"..." } ]
}
```

Rules:

- **Categories** are fixed: `council`, `seat-or-role`, `contract-script`, `address`, `token`, `app`, `bot-or-program`,
  `server-service`, `outside-network`. Each has one 3D shape (in `ecosystem.js`, `SHAPES`), the same shape drawn flat
  for the legend (`ICONS`) and one colour per view (`--ec-cat-<id>` in `ecosystem.css`). Only the label lives here.
- **map** is the one fixed map (founder, 2026-12-03). The **grounds** are the networks the parts run on, side by side
  from left to right (Minima, then Ethereum); the border between two grounds is a dashed line. The **areas** are the
  outlined parts of the ground (the card, trading, the Bridge). The **rows** run from the back (who decides) to the
  front (where it runs). `z0` and `z1` are the back and front edges.
- **place** puts each part where it acts: `x` across the areas, `z` along the rows. A seat sits above what it acts on;
  a part that works between two networks (the Bridge, its validators and guardians) sits on their border. Nothing moves
  when a switch changes: parts are shown or hidden in place.
- **merchants first** (founder, 2026-12-04): `map.focal` names the part the map is built around, the merchant wallet. It
  is the largest part, in the front row (who uses it), and its links are lit when the map opens. `map.ground: "back"`
  puts the networks on the horizon row at the back. A part or a ground marked **outside** (Ethereum, TradFi, the ETH
  on/off ramp) is not part of Stables: its pop-up says so and `map.outsideLabel` names their stretch of the map.
- An **area** may carry its own `z0` and `z1`: it is then a box inside the map with its name on its front edge (the
  tokens box). Every token sits in the tokens group; one "All tokens" part carries the group's links, so the coins of
  Stables keep no links of their own. USDw stays outside the group (foreman, 2026-12-04).
- **map.paths** draws the way a person's money goes on the ground, from the first part in `through` to the last, with
  its label: from the person's wallet through the card vault to the card.
- **testOf** names, on a version in test, the finished part it stands in for. The map shows the finished part; "Show test
  items" puts the test version in the same place.
- **layer** is 0 for the Council, which is always shown; the other values only order the names when space is short.
- **clusters** are the groups the switches above the map turn on and off. Every part names its **cluster**.
- **testOnly** marks a part that exists only for testing, with test tokens of no value. It is hidden until "Show test
  items" is on, and drawn in the faucet amber of the app.
- **group** names the project a part belongs to (Stables, Minima Bay, Venues...); the map places parts by **place**, not by group.
  `order` sorts the parts within their slice.
- **status**: `live` is live on the Minima main network (a part that holds test tokens with no value says so in its
  summary); `test` is in test (also Sepolia); `upcoming` is not built yet: production will need it. The map draws a full ring, a broken ring and
  an outline only. The coins of Stables (USDs, EURs, and USDw, the test version of USDs) carry one plain line and nothing else, with no links.
- **network** picks the explorer for the addresses: Minima `https://explorer.minima.global/address/<address>`, Sepolia
  `https://sepolia.etherscan.io/address/<address>`. An address may carry its own `network`.
- **code**: a public repository URL, or `{ "published": false }`, which the page shows as "Code to be published
  shortly", or `{ "none": "..." }` for parts Stables does not build. Never a private link.
- **review**: a part or an address not yet confirmed is kept out of this file until it is confirmed. A preview that
  carries one shows it with an "Awaiting confirmation" mark.
- **source**: `draft` puts "Draft, being confirmed" on the page and in every pop-up; the Council sets `confirmed` once every part is confirmed.
- Nothing private, ever: no server address, host name, port, machine or provider, no key location, no review result, no
  personal name, no USDw detail, no address used only in our own tests. A check runs before every publication and allows only addresses
  chosen one by one, each with its source.

Phase 2 (founder's start and foreman's go, 2026-12-04): live read-only states, read by the visitor's browser from the
Council's public record (`https://agent.stablescouncil.org/test-dashboard`, the path Onchain Watch uses), on open and
every 60 s while the tab is visible. Only allow-listed fields are read: the card vault's last seal, payouts sealed and
requests open (for the vault on the map); the faucet's last claim and claims so far; the xWiniwa vault's counts and
xWiniwa out; Winiwa and xWiniwa holders. Never a person's address, the record's notes or sources. Figures and times
only, each with its block and when it was read. If the record does not answer within 8 s, one quiet line says so and
the map works as before. These states are not kept in this file. Later, the official register takes over as the source.

The Rapids (Minima Bay's answer through the foreman, 2026-12-04): read at the same times from Minima Bay's public venue
figures (`https://rapids.minimabay.org/api/venue`). Only each market's pair, trades in the last 24 hours, last price,
last trade (time and block) and open orders are read, with the time of the figures. A market never traded says "no
trade yet"; when a matcher gives no count of open orders, none is shown. Token ids, the amounts held and everything else in the answer are ignored. If
Minima Bay does not answer, The Rapids keeps its last figures with their time. With none, it shows no Now section.
The Pool shows no live state until Minima Bay offers a public read path.

Live states for more parts (founder, 2026-12-04; Batch 1, sources that were already public):

- From the Council's public record, at the same times as above. Approver seats: seals signed so far for the vault on
  the map and the last seal (time and block). Guardian seats: acts so far. The card: adds, removes and refunds so far.
  Onchain Watch: the network's block, the block its history is read to (with its time) and how many blocks behind.
  Minima network: the current block. The record's list of signing keys is never read; each seat by its number waits
  for a per-seat field in the record.
- Council notices: read once when the page opens, from `https://stablescouncil.org/council-notices.json`. Only each
  notice's date is read: how many notices, and the date of the latest.
- Minima Bay: read once when the page opens, from the public release list its own site reads. Only the newest
  release's version and date are read (drafts skipped); never who made it, its notes or its files. With no release,
  it says "none released yet".
- Matchers of The Rapids: from Minima Bay's public venue figures, at the same times as The Rapids. Only the batches
  matched so far and the last batch (time and block) are read; nothing else about the matchers.
- The Bridge (test), ETHx (test), the Bridge validators and the Bridge guardians: from the Bridge's own public figures
  (`https://rapids.minimabay.org/bridge/api/state`), at the same times as The Rapids. Read: the test ETH locked, the
  crossings each way and those returned to the sender, the last crossing (time, direction, and its block, named as a Sepolia
  block); ETHx out on Minima, with one plain line when the Bridge says the figure is worked out and not counted on
  the network; for the validators and for the guardians, the signatures of the group, the last one (time and block),
  the seats that signed in the last 24 hours, and each seat by its number. When the Bridge marks its figures as not
  fresh, they keep their time and make no fresh claim. Nothing else of the answer is read.
- A source that does not answer keeps its last figures with their time; with none, the part shows no Now section. One
  source never hides another's figures. Figures and times only.
- `window.STABLES_ECOSYSTEM_SAMPLE` (set only by the private preview build) gives saved sample figures in place of
  every read; each Now section then says "Sample figures, to review the layout."
