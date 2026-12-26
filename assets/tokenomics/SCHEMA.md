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
   shrank. Absent on a first run. The page uses them for the period "all time".
8b. **`pastBalances`** at the top level and **`past`** on a node (optional, written by `build-live.mjs` when it
   is given `--history`): `pastBalances` is `{ "days": [1, 2, 3, 5, 7, 14, 30, 60, 90], "blocks": [...],
   "until": "<time of the newest block read>" }`, where `blocks[i]` is the last block at or before `days[i]`
   days before `until` (null when the read cannot start there). `past` on a node is the decimal string of what
   the address held at each of those blocks, in the same order (null where unknown); it is written only when
   one of them differs from the balance today, so a node without `past` held the same at every point. Used for
   the changes in holdings over a period. Only the addresses the file draws carry it.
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

16. **The larger file** (optional, beside the data file, same name with `live.json` replaced by `live-all.json`, and its own transactions file `tx-all.json`): the same schema with every address that holds Minima, no minimum. The page reads it only when a reader picks a size under the everyday minimum in "Min. held" (All, 1, 10, 100); the address then carries `?min=all`, `?min=1`, `?min=10` or `?min=100`. Its `threshold.everydayMinBalance` gives the minimum of the everyday file it stands beside. When it is absent the page reads the everyday file.

17. **The history file** (optional, beside the data file, same name with `live` replaced by `history`, written
    by `build-live.mjs --history <file>`): what each address held at each month end and what moved between
    addresses each month. The page reads it only when the replay is used. When it is absent or
    refused (see "When the page refuses it"), the replay works on first-seen dates with today's balances, and
    its steps read "First seen by ...", never as the figures of a month.

    ```
    {
      "asOfBlock": 2454876, "generatedAt": "...", "minBalance": "1000",
      "months":        ["2023-01", "2023-02", ...],            // one per month end, oldest first
      "monthEndBlock": [ 123456, 234567, ..., 2454876 ],        // last block of the month; the last entry is asOfBlock
      "monthEndDay":   ["2023-01-31", ..., "2026-12-05"],       // its day; the last entry is the day of generatedAt
      "extra":   [ { "address", "ring", "hops", "parentAddress", "pathOnly"? }, ... ],
      "balances": [ [place, month, "balance", month, "balance", ...], ... ],
      "flows":    [ [first, second, month, "moved", "of which first to second", ...], ... ]
    }
    ```

    - **Places.** An address is named by a number: `0` to `nodes.length - 1` are the data file's `nodes`, then
      its `waypoints`, then `extra` in order. `extra` holds the addresses that held at least `minBalance` at a
      month end and are not in the data file (they hold less today), plus, marked `pathOnly: 1`, the addresses
      their paths to the origin pass through. `ring`, `hops` and `parentAddress` are as in `nodes`, on today's
      full graph. `month` is a place in `months`, from 0.
    - **Balances.** Change points only: an address holds the balance of its last entry at or before a month,
      and 0 before its first entry. A month appears only when the shown figure changes. Figures are for
      reading: whole MINIMA with up to 2 decimals, or 3 significant figures under 0.01. An address with no
      row held nothing at any month end.
    - **Flows.** One row per pair of placed addresses that moved Minima between them, `first < second`, then
      for each month that moved: the month, the Minima moved in both directions, and the part sent by the
      first address to the second. Same rounding as balances. Split between several senders and receivers as
      for `links` (item 14). The page draws them behind the "Flows of the month" switch, between the addresses
      it draws, and counts the others in words.
    - **Exactness.** The builder counts in exact units and writes the file only when two checks hold: at every
      month end, everything held by all addresses equals 1,000,000,000 less what left Minima up to that month
      (the hard check, month by month); and the last month end equals today's balance for every address.
      A coin created and spent in the same month is in no month end.
    - **When the page refuses it.** The page shows a month end only from stored figures, and takes the whole file
      or nothing. It refuses a file marked `madeUp`; one whose `asOfBlock` is missing or differs from the data
      file's; one with a month repeated or out of order, or whose block or day does not fit its month;
      one with a figure, a month or a place that cannot be read; and one in which a holder's last figure is not
      today's balance. The first step is the first month end at which any address has a figure above 0. A month
      whose stored figures stop before its last day is named with that day.
    - **Months without a day in the archive.** The builder makes a month only from the archive's days. The
      archive has no day between 27 January 2023 and March 2023, so `months` has no `2023-02`. Such a month
      is no step on the page. What moved in it is stored with the next month that has a day, and the page
      tells that step's flows with their true stretch ("From 28 January 2023 to 31 March 2023").
