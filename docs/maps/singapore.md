# Singapore electoral division map: sources and build pipeline

The Singapore entry in [`src/data/districts.json`](../../src/data/districts.json) is now the **official GE2025 electoral division map**: 33 electoral divisions made up of 15 Single Member Constituencies (SMCs) and 18 Group Representation Constituencies (GRCs), electing 97 Members of Parliament. The geometry comes from the Elections Department's official 2025 Electoral Boundary GeoJSON via data.gov.sg. The game's local voter-bloc profiles remain curated game constants, aggregated from the previous 55 planning-area profiles onto the new divisions.

For the source-calibrated UK map, see [UK FPTP map](uk-fptp.md). For Belgium, see [Belgium district map](belgium.md).

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.SINGAPORE` in `src/data/districts.json` |
| Built by | [`scripts/build-singapore-district-data.py`](../../scripts/build-singapore-district-data.py) |
| Districts | 33 GE2025 electoral divisions: 15 SMCs, 8 four-member GRCs, 10 five-member GRCs |
| Seats | 97 elected seats: 15 SMC + 32 four-member GRC + 50 five-member GRC |
| PR groups | Not offered. `groups[]` holds one dormant single-division metadata entry per division; `district-pr` is not an offered mode |
| Election modes offered | `district-block` (**SMC & GRC block vote**) and `national-pr` (**National vote share**) |
| Path data | ~47 KB, 78 `M` subpaths across the 33 divisions |
| Weight total | 2,753,226 registered electors (EBRC 2025 Annex B, as at 1 February 2025) |
| `mapKind` | `official` |
| Source licence | Singapore Open Data Licence (Elections Department via data.gov.sg) |

## Sources

| Layer | Where it came from | Licence / notes |
| --- | --- | --- |
| Electoral division geometry | Elections Department (ELD), *Electoral Boundary 2025 (GEOJSON)*, dataset `d_7ddf956dfc1c59080bf95bba1c58a5d2` on [data.gov.sg](https://data.gov.sg/datasets/d_7ddf956dfc1c59080bf95bba1c58a5d2/view). The builder resolves the dataset's `poll-download` API link and caches the GeoJSON at `/tmp/opencode/geo/SGP-ED2025.geojson` (not committed). The file contains 33 features with `Name`, `ED_DESC_FU` (`… GRC`/`… SMC`) and `NEW_ED` attributes. | Singapore Open Data Licence. Dataset created/updated March 2025; ELD electoral division page: <https://www.eld.gov.sg/elections_map_electoral.html>. |
| Division list, seat counts and elector weights | Report of the Electoral Boundaries Review Committee 2025, Cmd 34 of 2025, presented 11 March 2025, as accepted by the Government: [White Paper PDF](https://www.eld.gov.sg/pdf/White_Paper_on_the_Report_of_the_Electoral_Boundaries_Review_Committee_2025.pdf). The 33 divisions, 4-MP/5-MP GRC classification and Annex B elector counts (as at 1 February 2025) are encoded in `SGP_DIVISIONS` in the builder. | Official government publication. The 97 seats are the elected Parliamentary seats; the real Parliament also includes Non-Constituency MPs and Nominated MPs, which are not modelled here. |
| Planning-area geometry for profile aggregation | geoBoundaries `SGP` `ADM2` via `https://www.geoboundaries.org/api/current/gbOpen/SGP/ADM2/` (Simplified Geometry GeoJSON, cached at `/tmp/opencode/geo/SGP-ADM2.geojson`). Used only to overlap the old 55 planning areas with the new electoral divisions when deriving local bloc profiles. | geoBoundaries metadata: Singapore Open Data Licence Version 1.0; source Urban Redevelopment Authority (Master Plan 2014 subzone boundary). Not used for the displayed boundaries. |
| Previous planning-area bloc profiles | [`scripts/data/singapore-planning-area-blocs.json`](../../scripts/data/singapore-planning-area-blocs.json), a snapshot of the 55 planning-area weights and curated bloc distributions formerly stored directly in `districts.json`. | Game constants. They were hand-curated/algorithmically shifted in the earlier `build-district-data.py` and were never fitted to election results. |
| Local bloc profiles for the 33 divisions | Each division's profile is a weighted average of the old planning-area profiles, where each old area's contribution is `old weight × intersection area / old area` (a land-area overlap approximation). | Game-curated constants, not fitted to GE2025 results. Every division receives a distinct profile; the aggregation leans opposition more in areas such as Aljunied and Hougang, but it is not an election-result dataset. |

### The GE2025 divisions encoded in the map

- **5-member GRCs (10):** Aljunied, Ang Mo Kio, East Coast, Jurong East-Bukit Batok, Marine Parade-Braddell Heights, Nee Soon, Sembawang, Tampines, Tanjong Pagar, West Coast-Jurong West.
- **4-member GRCs (8):** Bishan-Toa Payoh, Chua Chu Kang, Holland-Bukit Timah, Jalan Besar, Marsiling-Yew Tee, Pasir Ris-Changi, Punggol, Sengkang.
- **SMCs (15):** Bukit Gombak, Bukit Panjang, Hougang, Jalan Kayu, Jurong Central, Kebun Baru, Marymount, Mountbatten, Pioneer, Potong Pasir, Queenstown, Radin Mas, Sembawang West, Tampines Changkat, Yio Chu Kang.

## Pipeline

The builder is a one-time contributor script; it is not part of `npm run build`. It uses Python 3, `shapely` and the standard library.

1. **Fetch official boundaries.** `fetch_ed_geojson()` uses the data.gov.sg `poll-download` API for dataset `d_7ddf956dfc1c59080bf95bba1c58a5d2` and reuses the cached `/tmp/opencode/geo/SGP-ED2025.geojson` when present.
2. **Read seat table and electors.** `SGP_DIVISIONS` maps each official division name to its winner-take-all seat count (1, 4 or 5), its kind label (`SMC`, `4-member GRC`, `5-member GRC`) and its Annex B elector count. The script checks that the GeoJSON has exactly the same 33 names.
3. **Aggregate local blocs.** The old planning-area geometries from geoBoundaries `ADM2` are intersected with each new division. Each old area's snapshot weight and bloc vector are distributed across divisions by overlap area, then normalised to four decimals. If a division had no overlap the script would fall back to the national weighted profile (no current division does).
4. **Project into SVG map space.** `make_transform()` computes one shared mid-latitude equirectangular transform (`x = lon × cos(mid_lat)`, `y = −lat`, so north is up) and fits all 33 boundary features into the `1000 × 700` viewBox with 14 units of padding.
5. **Simplify and emit paths.** Each feature is simplified with `shapely.simplify(0.00025, preserve_topology=True)` (~28 m tolerance), tiny sliver polygons below `1e-6 deg²` (~0.012 km²) are dropped, and exterior/interior rings are written as compact `M…L…Z` paths. Holes are given winding opposite to their exterior so SVG fills render them correctly. Labels use the representative point of the largest surviving polygon, which stays inside the division even with holes.
6. **Attach mode metadata and write.** The builder emits `mapKind: "official"`, `modes: ["district-block", "national-pr"]`, `modeInfo` copy for the SMC/GRC block vote, the ELD source block and one dormant `groups[]` entry per division (`districtIds: [id]`, `seats` equal to the division's seats). It reads the existing `src/data/districts.json`, replaces only `countries.SINGAPORE`, preserves every other country and top-level field, and writes atomically.

> **Regeneration behaviour:** [`scripts/build-district-data.py`](../../scripts/build-district-data.py) now regenerates only Belgium and Israel and preserves Singapore. Use `python3 scripts/build-singapore-district-data.py` for Singapore.

## How the game uses the data

- **SMC & GRC block vote (`district-block`):** the 33 electoral divisions are the map districts. Each district has `seats` (1 for SMC, 4 or 5 for GRC). In `allocateDistrictSeats`, the highest-polling party in each division after the shared tactical-squeeze step wins every seat in that division: one seat in an SMC and all four or five seats in a GRC. This is winner-take-all block voting, not proportional representation. Total seats are 97 and a majority is 49 (strictly more than 50%). `district-pr` is deliberately not offered for Singapore, so there is no separate PR allocation into GRCs.
- **SMC behaviour equals FPTP:** in `district-block`, a single-seat SMC awards one seat to the top party, applies the same tactical-squeeze step as `district-fptp`, and awards no seat in a zero-vote division. The deterministic verifier asserts that block and FPTP allocations match on all SMC fixtures.
- **Local vote projection:** as with the other district maps, district vote shares are projected from each division's stored local bloc mixture and simulated bloc-conditioned party support; `weight` (registered electors) scales projected votes for proportional tallies and voter assignment, but not FPTP/block winner order. See [`docs/district-elections.md`](../district-elections.md) and [`src/lib/gameEngine.ts`](../../src/lib/gameEngine.ts).
- **National vote share (`national-pr`):** the existing nationwide vote-share campaign remains available and uses no districts.
- **Dormant groups:** `groups[]` has one entry per division so the shared group schema still validates. In `district-block` no group allocation is run and no `groups` results are stored; in Atlas, Singapore has a single district level and no region/nation aggregates. The UI unit word is **constituency / constituencies**, and division `kind` labels show SMC / 4-member GRC / 5-member GRC.
- **Saves:** block-mode results normalise with 33 district entries, no group entries, and `totalSeats` equal to the 97 seat total; malformed saves with the old 33-seat total or a partial GRC seat award are discarded. Older saves using the former `district-fptp`/`district-pr` modes for Singapore fall back to `national-pr` during save normalisation because those modes are no longer offered for Singapore.

## Regenerating and verifying

Run from `playground/`:

```bash
python3 scripts/build-singapore-district-data.py
npm run validate:data
node scripts/verify-singapore-districts.mjs
npm run verify
npm run typecheck
npm run build
```

The deterministic verifier [`scripts/verify-singapore-districts.mjs`](../../scripts/verify-singapore-districts.mjs) checks the 15/8/10 division split, the 97-seat total, official source metadata, upright map labels and path bounds, all-seat GRC awards (5-seat and 4-seat fixtures), SMC equivalence to FPTP plus tactical squeeze and zero-vote guard, absence of district-PR groups/mode, Atlas 97-seat/49-seat-majority and reveal-step behaviour, and block-save round-tripping/rejection rules.

## Limitations and maintenance notes

- **Boundaries are official but simplified.** The displayed paths are the ELD 2025 GeoJSON simplified to ~28 m and with tiny slivers dropped, not the legal gazette survey polygons. The licence and dataset URL are stored in the data file and shown in the map fine print.
- **Bloc profiles are not election results.** The 33 local profiles are derived from the old game-curated planning-area profiles by area overlap. They are not calibrated to the 2025 general election result or to polling-district results, and the old snapshot (`scripts/data/singapore-planning-area-blocs.json`) exists so the build is reproducible.
- **Party/team level, not candidate teams.** Real GRCs are contested by multi-member party teams with at least one minority-race candidate, and voters choose a team. The game models parties/candidates at the party level: the winning party takes all GRC seats, with no individual MP team roster or minority-candidate rule.
- **Tactical squeeze is shared with FPTP.** The game's tactical-squeeze step runs in every division, including GRCs. That is a simulation convenience, not a claim about real constituency-level tactical voting in GRCs.
- **Elected seats only.** The 97 seats are the elected Parliament seats; Non-Constituency MPs and Nominated MPs are outside the model. The 2,753,226 elector weights are the EBRC Annex B figures as at 1 February 2025.
- **Single map level.** No planning regions, nations or regional PR layers are emitted. The old 55-planning-area/5-region/93-seat map and its `district-pr` mode are retired for Singapore; `scripts/build-district-data.py` no longer overwrites Singapore.
- All district `blocs` use only the blocs defined for Singapore in `public/data/countries.json` (`pap_establishment`, `pragmatic_opposition`, `heartland_conservatives`, `liberal_intelligentsia`, `nationalist_populists`). Adding or renaming a bloc requires updating both files.
- Do not hand-edit the generated JSON; change `scripts/build-singapore-district-data.py` and regenerate, then revalidate.
