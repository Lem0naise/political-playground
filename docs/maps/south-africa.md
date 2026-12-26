# South Africa map: National Assembly two-tier compensatory list PR

The `SOUTH AFRICA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **400-seat National Assembly** elected under Schedule 1A of the Electoral Act 73 of 1998 (as substituted by the Electoral Amendment Act 1 of 2023): **200 regional list seats** in the nine provinces plus **200 compensatory national list seats**. The map contains the nine real South African provinces from geoBoundaries `ZAF/ADM1`, projected north-up into the shared `1000 × 700` SVG space.

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.SOUTH AFRICA` in `src/data/districts.json` |
| Built by | [`scripts/build-south-africa-district-data.py`](../../scripts/build-south-africa-district-data.py) |
| Districts | 9 provinces (official ADM1 geometry, `mapKind: "admin"`) |
| Seat groups | 9 one-province regional groups, `allocation: "droop-largest-remainder"`, seats total 200 |
| Chamber config | `compensatoryPr: { totalSeats: 400, nationalListSeats: 200, maxRemainderSeats: 5 }` |
| Election modes offered | `compensatory-pr` (**National Assembly**) and `national-pr` |
| Majority | 201 of 400 seats (strictly more than 50%) |
| Regional seat determination | Eastern Cape 25, Free State 10, Gauteng 47, KwaZulu-Natal 41, Limpopo 20, Mpumalanga 15, North West 13, Northern Cape 5, Western Cape 24 |
| Weight total | 27,591,081 registered voters (2024 Gazette 50179) |
| Path data | ~38 KB of `M…L…Z` paths in the `1000 × 700` viewBox |
| Specific verifier | [`scripts/verify-south-africa-districts.mjs`](../../scripts/verify-south-africa-districts.mjs) |
| Official 2024 fixture | [`scripts/data/south-africa-2024.json`](../../scripts/data/south-africa-2024.json) |

## Real electoral system — law checked 26 December 2026

### Current law in force

- **Electoral Act 73 of 1998, Schedule 1A**, as substituted by the **Electoral Amendment Act 1 of 2023** (signed 17 April 2023), is the seat-allocation law. The **Electoral Matters Amendment Act 14 of 2024** amended consequential party-funding and related matters; it did not replace the 400 = 200 regional + 200 national structure. (The 2024 amendment allowing independents is the Electoral Amendment Act 1 of 2023, not a 2024 Electoral Amendment Act.)
- **No later amendment was in force on 26 December 2026.** The Electoral Laws Amendment Bill [B24-2026] was tabled on 3 September 2026 and remained in the parliamentary process at the end of 2026; it had not been enacted into law. This implementation therefore follows Schedule 1A as in force.
- **Chamber and tiers:** 400 seats — **200 regional list seats** contested by parties (and, since 2023, independent candidates) in the nine provinces, and **200 national list seats** contested only by parties. Lists are closed and fixed-order; voters do not cast preference votes for individual list candidates. A majority is **201 seats**.
- **Regional seat determination:** before each election the IEC fixes the 200 regional seats among the provinces from the voters' roll using `registered voters in province / quota` with quota `floor(total registered voters / (200 + 1)) + 1`. The latest final determination is **Notice 2336 of 2024 (Government Gazette 50179, 23 February 2024)**: Eastern Cape 25, Free State 10, Gauteng 47, KwaZulu-Natal 41, Limpopo 20, Mpumalanga 15, North West 13, Northern Cape 5, Western Cape 24. The IEC must make a fresh determination before the next general election; this map uses the 2024 determination and registered-voter weights.

### Allocation formula (Schedule 1A items 5–6, simplified for zero independents)

1. **Regional seats in each province (item 5):**
   - quota `Q_r = floor(V_r / (S_r + 1)) + 1`, where `V_r` is the valid regional-ballot vote in province `r` and `S_r` is that province's reserved seats;
   - each list's first allocation is `floor(votes / Q_r)`;
   - unallocated seats go one by one in sequence of the **highest surplus of votes** (largest remainder, `votes − awarded × Q_r`).
2. **Overall national entitlement (item 6):**
   - pool each party's votes on **both the regional and national ballots**;
   - quota `Q_n = floor(V_both / (total seats + 1 − independent seats)) + 1`; with no independents in the game this is `floor(V_both / 401) + 1`;
   - first allocation `floor(party votes / Q_n)`;
   - the next **up to five** unallocated seats go by highest surplus/remainder;
   - any seats still remaining go in sequence to the party with the **highest average number of votes per seat already awarded** (the literal Schedule 1A wording: `party votes / seats already awarded`, not D'Hondt's `seats + 1` divisor).
3. **National list seats (item 6(d)):** each party's national list seats = its overall entitlement minus the regional seats it won. In a normal result the regional seats total 200 and national list seats total 200, giving 400 seats in total.

### Independent candidates — deliberately not modelled

The Electoral Amendment Act 1 of 2023 lets independent candidates contest the **200 regional seats** only, on a separate regional ballot. An independent who meets the regional quota is elected for **one seat only** (any extra quota seats are forfeited), may contest several provinces but can hold at most one seat, and cannot appear on a national list. Their votes and seats are subtracted when recalculating the national quota; a vacancy for an independent triggers a recalculation rather than a replacement from a list.

The game engine represents parties with multi-candidate closed lists, not individual independent candidacies, and this country map keeps the existing six-party roster. The implementation therefore assumes **zero independent seats** (`I = 0`) and allocates all 400 seats to parties; the one-seat independent cap, third ballot, independent forfeiture/vacancy recalculation and individual candidate nomination are **not simulated**. This is documented in `source.note` and is the main departure from the 2023 amended Schedule 1A. The roster's "independent" candidate option in the setup editor is still a party-like game roster entry with its own list and is not treated as a statutory independent.

### Tie-break and overhang

- **Ties:** Schedule 1A does not prescribe a detailed game tie-break; the engine uses a deterministic rule (higher votes, then lower candidate ID) instead of an IEC draw.
- **Overhang:** Schedule 1A assumes a party's overall entitlement is at least its regional seats. In 2024 this held for every party. For robustness, if regional seats ever exceed a party's overall entitlement, the engine keeps that party's regional seats, gives it no national list seats, and scales the other parties' national seats by largest remainder to fit the fixed 200-seat national pool so the chamber stays at 400. This guard is a game safeguard, not a statutory procedure.

## Official 2024 fixture and verification

The 2024 election (29 May 2024) is stored in `scripts/data/south-africa-2024.json`: exact national-ballot and regional-ballot votes by province for all contesting parties, the nine provincial seat determinations, and official regional/national/total seats. The verifier reconstructs the election from those votes using the engine:

- **Regional seats:** all 200 regional seats across all nine provinces match the IEC's official regional results (for example Eastern Cape 16 ANC / 4 DA / 3 EFF / 1 UDM / 1 PA; Gauteng 17 ANC / 13 DA / 6 EFF / 5 MK / 2 ActionSA / 1 FF+ / 1 PA; Western Cape 14 DA / 5 ANC / 2 PA / 1 EFF / 1 NCC / 1 FF+).
- **Overall and national seats:** all 400 official seats match, including the 200 national list seats. The fixture leaves 16 seats after the first allocation, so it exercises the **five-seat remainder cap** and the **third allocation** (11 seats by highest average votes per seat already awarded). Representative official totals:

| Party | Regional | National list | Total |
| --- | ---: | ---: | ---: |
| African National Congress | 86 | 73 | 159 |
| Democratic Alliance | 45 | 42 | 87 |
| uMkhonto weSizwe | 27 | 31 | 58 |
| Economic Freedom Fighters | 22 | 17 | 39 |
| Inkatha Freedom Party | 9 | 8 | 17 |
| Patriotic Alliance | 4 | 5 | 9 |
| Freedom Front Plus | 2 | 4 | 6 |
| ActionSA | 2 | 4 | 6 |

All 18 parties that won seats and all other contesting lists are checked against the official figures; the engine also reproduces the 18-party 400-seat distribution without thresholds (South Africa has **no legal seat threshold**). Using `votes / (seats + 1)` for the third stage does **not** reproduce the official result, which is why the verifier pins the literal Schedule 1A highest-average rule.

## What the game implements

- **New generic `compensatory-pr` mode:** added to `ElectionMode`, with optional `CountryDistricts.compensatoryPr: { totalSeats, nationalListSeats, maxRemainderSeats }` and `SeatAllocationMethod` value `"droop-largest-remainder"`. The mode is plumbed through `electoralSystems.ts`, `districts.ts`, `saveManager.ts`, `validate-data.mjs`, `resultsAtlas.ts`, `atlasReveal.ts`, setup/results copy and the Atlas UI.
- **Gameplay allocation:** district votes are the game's one projected preference per district, used as both the regional and national ballot (see approximation below). Regional seats are allocated per province by Droop quota/largest remainder; overall party entitlement pools both ballots; national list seats = overall − regional. `seatsByParty` totals 400 and `nationalListSeatsByParty` totals 200; each group result holds its province's regional seats. The engine also accepts optional `secondTallies` for separate national-ballot votes; the 2024 fixture uses this to match official national-ballot totals, while normal gameplay omits it and uses the same projection for both ballots.
- **Modes:** `modes: ["compensatory-pr", "national-pr"]`. `district-pr` and `district-fptp` are **not** offered because they would misrepresent the two-tier system and provincial/national split. `national-pr` remains available as the game's generic national vote-share option.
- **Atlas / UI:** map polygons are **provinces**, coloured in winner mode by the **regional list leader** (unit words *province/provinces*). The Results summary shows 400 seats / 201 majority and states the 200 regional + 200 national structure; the seat-allocation disclosure has a province table for the 200 regional seats plus a separate national compensatory list table. Province detail cards show regional list seats and national list seats separately. Declaration Night reveals nine provincial regional-list waves (200 seats) and a final national-list wave (200 seats); the reveal bar totals 400 seats.
- **Saves:** `normalizeDistrictResults` accepts `compensatory-pr` only with the configured 400 total, nine matching groups whose seats sum to 200, a `nationalListSeatsByParty` map summing to 200, and `seatsByParty` equal to regional + national per party; malformed, missing-group or wrong-total saves are rejected. `previousElection`, `sittingParliament` and `electoralSystem` preserve the mode; a South Africa save in an unoffered mode falls back to `national-pr`.

## Map derivation and provenance

| Layer | Source / derivation | Licence and caveats |
| --- | --- | --- |
| Geometry | geoBoundaries `ZAF` `ADM1` simplified GeoJSON: `https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/ZAF/ADM1/geoBoundaries-ZAF-ADM1_simplified.geojson`, cached at `/tmp/opencode/geo/south-africa/zaf-adm1-simplified.geojson` (not committed). Metadata: source OCHA ROSEA and the South African Municipal Demarcation Board; boundary year 2020. | **CC BY 3.0 IGO**. These are administrative province polygons, not official IEC regional-ballot boundaries or voting-district maps; `mapKind: "admin"` is intentional. The source's `Nothern Cape` spelling is mapped to **Northern Cape**. |
| Projection | Builder projects each province with a north-up mid-latitude equirectangular projection (`x = lon × cos(mid_lat)`, `y = −lat`), fits all nine into `1000 × 700` with 24-unit padding, simplifies at 0.55 px, drops tiny coastal island parts below 4 px² and emits the largest retained ring as `M…L…Z`; label anchors are representative points of each province. | No inset needed; Western Cape's mainland plus islands are handled by keeping large parts. All province labels and coordinates lie inside the shared canvas; north (Limpopo) is above south (Western Cape) and west (Northern Cape/Western Cape) is left of east (KwaZulu-Natal/Limpopo). |
| Display names and weights | Builder table from the 2024 IEC determination (Gazette 50179, Notice 2336): exact province names and registered-voter counts (total 27,591,081). | Weights drive game voter assignment and district vote scale; the country `pop` in `countries.json` is the game's synthetic electorate, not the real roll. A future IEC determination may change the provincial seat counts before the next election. |
| Local bloc profiles | Derived by the builder from the official 29 May 2024 **regional ballot** votes in each province for the six roster parties, mapped one-to-one to the existing country blocs and renormalised (sum = 1): ANC → `anc_loyalists`, DA → `liberal_modernizers`, MK → `zuma_populists`, EFF → `radical_socialists`, IFP → `traditionalist_conservatives`, PA → `minority_protectionists`. Other parties are omitted before renormalising. | Not synthetic polling and not a forecast. The game's national simulation and six-party roster will not reproduce the exact 2024 18-party result; the real 2024 shares only provide the local geography of the six existing blocs. |
| Seat groups and copy | `modes`, `modeInfo["compensatory-pr"]`, `compensatoryPr`, `source` and nine groups are written by the builder. Each group has `seats` from the 2024 determination and `allocation: "droop-largest-remainder"`. | Only `countries.SOUTH AFRICA` is replaced; all other countries and top-level fields in `districts.json` are preserved. |

## Approximations and limitations

- **No independent candidates or third ballot.** As above, independents are excluded (`I = 0`), no independent seats or vacancy recalculations occur, and only parties contest. The setup editor's standalone "Independent" preset behaves like a party list in this engine.
- **One game preference for two real ballots.** Real voters cast separate regional and national ballots. The campaign model has one party preference per voter, so gameplay uses the same district projection for both ballots (the national entitlement is mathematically insensitive to scaling both ballots by the same factor, apart from rounding through the two-ballot total). The allocation engine supports separate `secondTallies`, which is how the verifier reproduces official 2024 totals exactly.
- **Next-election seat determination.** The map uses the 2024 seat counts and roll weights. The IEC must determine the regional seat distribution afresh before the next general election; a future determination could shift seats between provinces (as happened between 2019 and 2024 in Free State, Gauteng, Limpopo and Western Cape).
- **Administrative map, not electoral geography.** South Africa's regional ballot provinces are the nine provinces, so the units are legally meaningful, but the geometry is a generalised administrative ADM1 layer rather than an official IEC boundary product. Lists are closed and there are no preference-vote/constituency-level candidate effects.
- **No threshold, no bonus, no provincial legislatures.** South Africa's National Assembly has no legal vote threshold and no majority bonus; the game models only the National Assembly, not the nine provincial legislatures or the National Council of Provinces (which is elected by provincial legislatures). Coalition formation in the game uses the shared seat-share mandate helpers on the 400-seat allocation.
- **Overhang guard is non-statutory** (see above); it is not triggered by realistic data or the 2024 fixture.
- **Coalition/roster edits.** Party mergers, splits and custom rosters work as in other district modes; the allocation rules depend only on the tallies and configured province seats, so changing party names or adding custom parties does not change the 400/200/200 structure.

## Sources checked (26 December 2026)

- Electoral Commission of South Africa, *Seat calculation for the National Assembly and Provincial Legislatures*: <https://www.elections.org.za/content/Elections/2024-National-and-provincial-elections/NPE-Seat-calculation-process/> and the IEC/SANEF simplified PDF: <https://elections.sanef.org.za/wp-content/uploads/2024/05/NPESeatCalculationGraphic.pdf>.
- Electoral Act 73 of 1998, Schedule 1A (substituted by Electoral Amendment Act 1 of 2023), text as published in the Electoral Amendment Bill B1-2022 working document: <https://www.gov.za/sites/default/files/gcis_document/202302/electoralamendmentbillb1d2022-final.pdf>; consolidated Act listing: <https://www.elections.org.za/content/Documents/Laws-and-regulations/Elections/Electoral-Act-73-of-1998-as-Amended/>.
- IEC, *Determination of seats reserved for each region for elections of the National Assembly*, Notice 2336 of 2024, Government Gazette 50179, 23 February 2024: <https://www.gov.za/sites/default/files/gcis_document/202402/50179gen2336.pdf>.
- IEC, *What's new in the 2024 elections: Electoral Amendment Act* (independent candidates, three ballots, regional-only independent seats): <https://www.elections.org.za/pw/elections/whats-new-in-the-2024-elections-electoral-amendment-act>.
- EISA, *How the Quota and Distribution of Seats is Calculated for the 2024 National and Provincial Elections* (23 May 2024): <https://www.eisa.org/how-the-quota-and-distribution-of-seats-is-calculated-for-the-2024-national-and-provincial-elections/>.
- Electoral Matters Amendment Act 14 of 2024: <https://www.gov.za/documents/acts/electoral-matters-amendment-act-14-2024-english-sesotho-07-may-2024>.
- Parliament of South Africa, Electoral Laws Amendment Bill [B24-2026] (tabled 3 September 2026; still in process at year-end): <https://www.parliament.gov.za/bill/2333897>.
- Official 2024 results fixture: Wikipedia, *Results of the 2024 South African general election* (national ballot and regional ballot tables by province), cross-checked against the IEC official results portal <https://results.elections.org.za>; fixture stored in `scripts/data/south-africa-2024.json`.
- Geometry: geoBoundaries `ZAF ADM1` API metadata: <https://www.geoboundaries.org/api/current/gbOpen/ZAF/ADM1/> (OCHA ROSEA / South African Municipal Demarcation Board; CC BY 3.0 IGO).

## Regenerating and verifying

```bash
python3 scripts/build-south-africa-district-data.py   # needs Python 3 + shapely; replaces only countries.SOUTH AFRICA
node scripts/verify-south-africa-districts.mjs
npm run validate:data
npm run verify
npm run typecheck -- --pretty false
npm run build
```

The builder reads the existing `src/data/districts.json`, replaces only `countries.SOUTH AFRICA`, and preserves every other country/top-level field. The verifier is esbuild-bundled like the other country verifiers and asserts:

- 9 provinces, 9 groups, 200 regional + 200 national = 400 seats, registered-voter weights, bloc coverage/sums, mode copy and unit words;
- province names, removal of the source's "Nothern Cape" typo, path/label canvas bounds, north-up/west-left orientation, and `admin` provenance;
- pure Droop quota/largest-remainder boundary, tie-break, tiny-electorate and zero-vote fixtures;
- **exact reproduction of all 200 official regional seats and all 200 official national list seats from the 2024 IEC votes**, including the five-seat remainder cap and third allocation;
- a small fixture for the remainder cap/third stage, an overhang guard fixture, gameplay projection using one preference for both ballots, zero-vote/missing-config guards;
- save normalization round-trip (including previous election and sitting parliament), malformed-save rejection and legacy/fallback mode handling;
- Atlas model (400 seats, 201 majority, 9 provinces, regional + national separate totals, 200+200) and Declaration Night reveal (9 province waves + final 200-seat national list wave).
