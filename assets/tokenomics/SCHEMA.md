# Tokenomics map: the data file

`tokenomics.html` reads one JSON file and draws it. The preview reads `tokenomics-sample.json`
(simulated, every address and balance invented). Real data is the same schema
in `tokenomics-live.json`; the page switches by setting `window.STABLES_TOKENOMICS_DATA_URL` before
`tokenomics.js` loads. Nothing else changes.

```
{
  "token":   { "name":"Minima", "symbol":"MINIMA", "tokenid":"0x00", "decimals":N, "totalSupply":"..." },
  "origin":  { "address":"0x...", "label":"Origin (ring 0)" },
  "source":  "simulated" | "archive",
  "generatedAt": "ISO-8601",
  "threshold": { "minBalance":"...", "unit":"MINIMA", "method":"...", "excludedCount":N, "excludedBalanceTotal":"..." },
  "rings":   [ { "ring":0, "addressCount":1, "totalBalance":"...", "pctSupply":... }, ..., { "ring":"20+", ... } ],
  "nodes":   [ { "address":"0x...", "ring":3, "hops":3, "balance":"...", "pctSupply":..., "parentAddress":"0x...", "firstSeen":"YYYY-MM-DD" }, ... ],
  "waypoints": [ { "address":"0x...", "ring":2, "hops":2, "parentAddress":"0x..." }, ... ],
  "links":   [ [0, 17], [3, 5120], ... ],
  "names":   [ { "address":"0x...", "label":"..." }, ... ],
  "summary": { "withinHops":{ "1":..., "3":..., "5":..., "10":... }, "topHolders":[...], "concentration":{...} }
}
```

Rules:

- Balances and the supply are decimal strings. The page turns them into whole units (BigInt) using
  `token.decimals`; it never adds balances as floats. `pctSupply` values are for reading only.
- `ring` is 0 to 20, or the string `"20+"` for anything deeper. `hops` is the true distance (21, 22, ...),
  used to place the deep addresses inside the last ring.
- `parentAddress` is the nearest counterparty that set the ring. It may be a waypoint.
- The origin is one of the `nodes` (ring 0, `parentAddress` null) and is always drawn.

Points worth knowing (settled 2026-12-03):

1. **`nodes` carries every address with a balance, not only those above the cutoff.** `threshold.minBalance`
   is the proposed cutoff the page starts on. This lets the cutoff control on the page move both ways and show
   "left out: N addresses holding M MINIMA" live. `rings`, `threshold.excludedCount` and
   `threshold.excludedBalanceTotal` describe the file at the proposed cutoff; the page recomputes them when
   the control moves.
2. **`waypoints`** (new): addresses that moved Minima and hold none now. They set distances and are drawn only
   behind the "Show pass-through addresses" switch.
3. **`hops`** on each node and waypoint (new), see above.
4. `summary.withinHops` and `summary.concentration` count every address with a balance (no cutoff).

5. **`links`** (new): every pair of addresses that Minima has moved between, once per pair, as two indexes
   into `nodes` followed by `waypoints` (index `nodes.length` is the first waypoint). A link never joins rings
   more than one apart. The page draws the links of the address that is picked. If `links` is absent the page
   falls back to `parentAddress` alone.
   **`recent`** (optional): `{ "days": 90, "until": "<time of the newest row read>", "links": [[i, [day, moved,
   firstToSecond, ...]], ...] }`. For each link that moved in the last `days` days, `i` is its place in `links`
   and the list holds, per day (0 = the 24 hours ending at `until`), the Minima moved and the part sent by the
   link's first address to its second. The page uses it for the "Lines over" selector.
6. **`names`** (optional): names carried by the file. The sample uses it for a few invented examples. On real
   data the names come from the community list (`/github/community-addresses.json`, the one Onchain Watch
   uses) and from the viewer's own saved names (browser storage, shared with Onchain Watch); addresses are
   matched as written, so the list and the file must use the same address form.
7. **Amount on a link** (optional): a third element, the decimal string of Minima moved between the two
   addresses over all time: `[a, b, "12345.678"]`. Used to draw thicker lines for bigger flows.
8. **`prevBalance`** on a node and **`previousGeneratedAt`** at the top level (optional): the address's balance
   in the previous data file ("0" if it was not there) and that file's date. Used to show who grew and who
   shrank. Absent on a first run.
9. **Owners** need no field: when several addresses carry exactly the same name, the page can draw them as
   one owner.

10. **A capped file.** With several hundred thousand holders the file cannot carry every address. It then
    carries the origin and the largest holders (30,000 by default), plus any smaller holder that one of
    their paths to the origin passes through. `threshold.floorBalance` is the smallest balance among those
    largest holders; `threshold.belowFloorCount` and `threshold.belowFloorBalanceTotal` count every holder the
    file does not carry, and `threshold.belowFloor` gives the same per ring
    (`[ { "ring":1, "addressCount":N, "totalBalance":"..." }, ... ]`). The page adds them to "left out" and
    never draws them. `rings` and `summary` still describe every holder. `waypoints` and `links` are only
    those the carried addresses need.
11. **`prevBalance` may be `null`**: the previous file was capped and did not carry the address, so its
    earlier balance is unknown.
12. **`asOfBlock`**, **`unreached`** (`{ "addressCount":N, "totalBalance":"..." }`: holders with no proven
    path to the origin, left off the map and stated on the page) and **`quality`** (the pipeline's own
    checks) on real data.
13. **The origin and the first step are always drawn.** When they hold nothing now they are the smallest
    dot. If no address one step from the origin holds Minima, the pass-through addresses of that step are
    drawn as bodies.

14. A link may carry a fourth element: of the Minima moved between the two addresses (the third element), the part sent by the first address to the second. The rest went the other way. `note`, when present at the top of the file, is a plain sentence shown under the method. `names` entries may give the address in its 0x or its Mx form.

15. **Transactions file** (optional, beside the data file, same name with `live` replaced by `tx`): `{ "asOfBlock", "generatedAt", "days", "until", "transactions": [[i, time, moved, direction, id, block], ...] }`. `i` is the place of the link in `links`, `time` the time of the block in seconds (UTC), `moved` the Minima moved as text, `direction` 1 when the first address of the link sent, `id` the transaction id as the explorer names it (null when the archive lacks it), `block` its block. It holds the single transactions of the last `days` days between addresses of the data file. `recent.transactions` in the data file gives `{ "count", "unresolved" }`; the page offers the lists only when it is present.
