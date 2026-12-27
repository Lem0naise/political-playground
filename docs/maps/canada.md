# Canada House of Commons map and first-past-the-post ridings

The `CANADA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **House of Commons of Canada**: 343 single-member electoral districts (usually called **ridings**) elected by first past the post (FPTP), with **172 seats** needed for a majority. The map bundles real, official **generalised** land boundaries for all 343 districts across the 10 provinces and 3 territories.

## System and current law (checked 26 December 2026)

- **Chamber:** House of Commons, 343 seats, one member per electoral district. A majority is 172 of 343 (strictly more than 50%).
- **Voting rule:** plurality / first past the post in each riding. The candidate with the most valid votes in the riding wins the seat. There is no second ballot, no nationwide threshold and no proportional seat pool. The Senate (105 appointed seats) is not elected and is out of scope.
- **Seat allocation:** 343 seats under the **2023 Representation Order** (proclaimed 22 September 2023; SI/2023-57), based on the 2021 Census and the constitutional representation formula. Elections Canada's published 2022–2032 allocation sets the electoral quotient at 121,891 and applies the senatorial and grandfather clauses; Quebec is 78 (the June 2022 amendment to the grandfather clause moved it from 77 to 78). The new boundaries first applied at the **45th general election on 28 April 2025**.
- **No 2026 seat-count or boundary redistribution:** the latest redistribution ended in September 2023; the next decennial redistribution follows the 2031 Census. The **2026 Census boundary files** released 18 November 2026 are census geography products that still use the **2023 Representation Order** (343 districts); they are not a new representation order.
- **Bill C-25 district renames (16 September 2026):** *An Act to change the names of certain electoral districts, 2026* (S.C. 2026, c. 20) renamed 17 districts. It did not change boundaries or seat counts. The game uses the post-Bill C-25 names:

  | Former name | Current name (from 16 Sep 2026) |
  | --- | --- |
  | Cape Spear | Cape Spear—Mount Pearl—Paradise |
  | Central Newfoundland | Coast of Bays—Central—Notre Dame |
  | Terra Nova—The Peninsulas | The Eastern Peninsulas |
  | Halifax West | Halifax West—Peggy's Cove |
  | Saint John—St. Croix | New Brunswick Southwest |
  | Argenteuil—La Petite-Nation | Argenteuil—Papineau—Des Collines |
  | Beauharnois—Salaberry—Soulanges—Huntingdon | Vallée-du-Haut-Saint-Laurent |
  | Jonquière | Jonquière—Hébertville—Pays-des-Bleuets |
  | Longueuil—Charles-LeMoyne | Longueuil—Charles-LeMoyne—Greenfield Park |
  | Portneuf—Jacques-Cartier | Saint-Augustin—Portneuf—Jacques-Cartier |
  | Richmond—Arthabaska | Richmond—Arthabaska—des-Sources |
  | Rimouski—La Matapédia | Rimouski-Neigette—Mitis—Matapédia—Les Basques |
  | Brantford—Brant South—Six Nations | Brantford—Brant South |
  | New Tecumseth—Gwillimbury | York—South Simcoe |
  | York Centre | North York |
  | Saskatoon—University | Saskatoon East |
  | Cariboo—Prince George | Cariboo—Prince George—Omineca |


### Provincial and territorial seat allocation

| Province / territory | Ridings (seats) | 2025 electors |
| --- | ---: | ---: |
| Newfoundland and Labrador | 7 | 427,592 |
| Prince Edward Island | 4 | 124,729 |
| Nova Scotia | 11 | 805,073 |
| New Brunswick | 10 | 644,344 |
| Quebec | 78 | 6,680,684 |
| Ontario | 122 | 11,048,632 |
| Manitoba | 14 | 961,292 |
| Saskatchewan | 14 | 833,386 |
| Alberta | 37 | 3,277,657 |
| British Columbia | 43 | 3,844,085 |
| Yukon | 1 | 31,392 |
| Northwest Territories | 1 | 30,497 |
| Nunavut | 1 | 21,912 |
| **Total** | **343** | **28,731,275** |

## Mode configuration and UI

- `modes`: `["district-fptp", "national-pr"]` (House of Commons ridings is the first/default mode; national vote share remains available as the game's baseline mode).
- `modeInfo["district-fptp"]`: label **House of Commons first past the post**, summary `343 ridings · 10 provinces & 3 territories · 172 for a majority`, and a description explaining the 343 single-member ridings, plurality winner per riding, 172-seat majority and the Bloc Québécois Quebec-only scope.
- `groups[]`: 13 province/territory metadata groups (`Newfoundland and Labrador` … `Nunavut`) whose `seats` equal their riding counts (sum 343) and whose `districtIds` cover each riding once. The shared schema requires group coverage; `district-pr` is **not** offered for Canada, and in `district-fptp` no PR group results are produced (results have `groups: []`).
- **Party scope:** `public/data/parties.json` gives **Bloc Québécois** `scope: ["Quebec"]`, matching the `region` string on all 78 Quebec ridings. The other four Canada roster parties (Liberal, Conservative, New Democratic, Green) are unscoped and contest all 343 ridings. The existing Canada country definition and five-party roster are otherwise unchanged.
- **Atlas / unit words:** `ATLAS_UNIT_LABELS.CANADA` uses **riding / ridings** at district level and **province or territory / provinces and territories** at region level. Every riding has `nation: "Canada"` and `region` set to its province/territory, producing two Atlas levels: 343 ridings and 13 province/territory aggregates. There is no separate nation level above Canada (only one `nation` value). The 343-seat chamber and 172-seat majority are computed from the result; Declaration Night declares all 343 ridings as one-seat steps.
- **Setup preview:** the map shows all 343 ridings with riding copy, the Bloc's Quebec-only scope, and source attribution; no mode or map-country list is hard-coded for Canada.

## Sources, licence and derivation

### Geometry (official generalised cartographic boundaries)

- **Source:** Statistics Canada, *2026 Census – Generalized cartographic boundary files*, Federal Electoral Districts (2023 Representation Order), layer `lfed000c26s_e` (released 18 November 2026). Index: <https://www12.statcan.gc.ca/census-recensement/2026/geo/sip-pis/boundary-limites/index2026-eng.cfm?year=26>. ESRI REST service: <https://geo.statcan.gc.ca/geo_wa/rest/services/2026/Generalized_cartographic_boundary_files/MapServer/3>.
- **Licence:** Open Government Licence – Canada (<https://open.canada.ca/en/open-government-licence-canada>). Attribution is recorded in `source` in `districts.json` and shown in the Atlas fine print.
- **Why the cartographic file:** Elections Canada's legal digital boundary files (SHP/GDB/KMZ) portray the full extent of electoral districts including coastal water areas; in the 2023 file this includes large offshore wedges extending to 90°N for Nunavut and the Northwest Territories, which makes a single-panel riding map unreadable. Statistics Canada's *cartographic* files portray only the major land mass and coastal islands. The *generalised* cartographic layer is the official simplified version prepared for small-scale mapping and keeps every one of the 343 districts. `mapKind` is **`official`**: the polygons are official federal electoral district boundaries from Statistics Canada, generalised for display, not an administrative approximation.
- **Caching / download:** the builder queries the REST layer with `where=1=1&outFields=*&outSR=4326&f=geojson` and caches the result at `/tmp/opencode/geo/canada/statcan-fed-generalized-2026.geojson` (not committed). The `FEDUID` field is the five-digit Elections Canada electoral district code (`10001` … `62001`).

### Names, seat allocation and weights

- **Names:** Elections Canada, [Canada's Federal Electoral Districts](https://www.elections.ca/content.aspx?section=res&dir=cir/red/343list&document=index&lang=en) (343 list, current names including the Bill C-25 changes effective 16 September 2026), cached at `/tmp/opencode/geo/canada/343list.html`. The builder parses all 343 codes/names and uses them as the authoritative display names.
- **Weights:** Elections Canada, *45th General Election: Official Voting Results (raw data)*, [Table 11: Voting results by electoral district](https://www.elections.ca/res/rep/off/ovrGE45/62/data_donnees/table_tableau11.csv), cached at `/tmp/opencode/geo/canada/table11.csv`. Each riding's `weight` is its official **2025 general-election elector count** (total **28,731,275**; the same table's population column sums to 36,991,981, the 2021 Census population).
- **Seat allocation reference:** [Elections Canada, House of Commons Seat Allocation by Province, 2022–2032](https://www.elections.ca/content.aspx?section=res&dir=cir/red/allo&document=index&lang=en). The builder asserts the expected riding count for every province and territory. `scripts/data/canada-ridings-2026.json` is a committed reference snapshot of all 343 codes, current names, regions and elector weights used by the deterministic verifier.

### Derivation

1. The 343 Statistics Canada features are keyed by `FEDUID` and joined to the Elections Canada 343 list and table 11 by electoral district code, never by loosely-normalised name. All three sources must contain the same 343 codes.
2. **Explicit name/alias mapping:** the builder checks every source `FEDNAME` against the current Elections Canada name (or its pre-Bill C-25 rename key). Statistics Canada's bilingual `English / French` labels and minor characters (curly apostrophe vs straight apostrophe, `œ` vs `oe`, duplicate DBF text fragments in the Election Canada SHP) are normalised through an explicit alias check; the bundled `name` is always the current Elections Canada English name, including accents, em dashes and hyphens (for example `Mont-Saint-Bruno—L'Acadie`, `Ville-Marie—Le Sud-Ouest—Île-des-Sœurs`, `Gaspésie—Les Îles-de-la-Madeleine—Listuguj`, `Mégantic—L'Érable—Lotbinière`).
3. **Projection:** reproject from NAD83 lon/lat to Canada Lambert conformal conic (`lat_1=49`, `lat_2=77`, `lat_0=49`, `lon_0=-96`, NAD83), then fit uniformly into the shared 1000 × 700 SVG canvas with 16-unit padding and negate y so **north is up**. The path bounds are x 106.6–893.5, y 16.0–684.0 (scale about 0.1469 SVG units per km).
4. **Simplification:** per-riding adaptive Shapely Douglas–Peucker (`preserve_topology=False`) in SVG units with tolerance `max(0.06, min(0.30, sqrt(area) × 0.05))`; polygon parts below 0.004 squared SVG units are dropped, always keeping at least the largest part; only exterior rings are emitted as compact `M…L…Z` paths. The result is about **352,000 path characters** for all 343 ridings (still under the 500k verifier cap) and preserves every small urban riding.
5. **Labels:** the anchor is a representative point inside the largest kept polygon part. All labels lie inside the 1000 × 700 canvas.
6. **Local bloc profiles:** see below. All five existing Canada blocs from `public/data/countries.json` are used (`urban_progressives`, `working_class_squeezed`, `suburban_moderates`, `western_populists`, `quebec_sovereigntists`).

### Local voter-bloc profiles (curated, not results)

Each riding's five-bloc profile is a **documented deterministic game heuristic**, not a historical election result and not survey data. It uses:

- **Province/territory** — e.g. `quebec_sovereigntists` appears only in Quebec ridings and is always positive there; `western_populists` appears in Alberta, Saskatchewan, Manitoba and British Columbia (strongest in low-density rural ridings); Atlantic provinces lean more suburban-moderate.
- **Population density** — official 2025 electors divided by Statistics Canada land area (`LANDAREA` km²). Dense urban cores (e.g. Toronto Centre, Vancouver Centre, Montreal urban ridings) lean heavily `urban_progressives`; suburbs, mid-density cities and most Atlantic ridings lean `suburban_moderates`; low-density rural ridings lean `working_class_squeezed` and/or `western_populists` in the west. Within non-special ridings, shares interpolate linearly over `log(1 + density)` between documented anchors, so local profiles vary continuously (251 distinct profiles across 343 ridings at the time of writing).
- **A small set of explicit name tokens** for regionally distinctive cases: Greater Montreal West Island and South Shore suburbs, Outaouais (Hull/Gatineau/Pontiac/Argenteuil), Quebec City/central Quebec, BC coastal and Vancouver Island ridings, northern remote Manitoba/Saskatchewan ridings (Churchill, Desnethé–Missinippi–Churchill River) and St. John's/Labrador.

All shares are positive where present, sum to 1 (rounded and adjusted to 4 decimals), and never use `quebec_sovereigntists` outside Quebec. They are **deliberately not calibrated to the 2025 election** and the game's existing fictional five-party Canada roster/ideology calibration does not reproduce the 2025 seat result. The real 2025 elector counts are used only for map weights and density; no real 2025 party votes are bundled.

## Approximations and limitations

- **Land-only cartographic geometry.** The displayed boundaries follow Statistics Canada's cartographic land mass and coastal islands. Offshore waters, territorial sea wedges and some coastal water boundaries in the legal description are not shown; Great Lakes and coastal gaps appear as empty canvas. This is intentional for legibility and is not a survey-grade legal boundary layer. The `mapKind: "official"` refers to the source layer's legal FED identity; simplify tolerance (~0.3 SVG units ≈ 2 km at this scale) is a display generalisation on top of Statistics Canada's own generalised file.
- **No city insets.** Unlike many printed Canadian election wall maps, this is a single north-up 1000 × 700 panel without Toronto/Montreal/Vancouver insets. Urban ridings are very small at full-Canada zoom; the Atlas supports zoom/pan, arrow-key navigation, search and the Places list. The three territories and northern ridings are geographically enormous but carry small elector weights, as in reality.
- **FPTP tactical squeeze is a game mechanic.** `applyTacticalSqueeze` moves third-place support toward the top two in each riding. Real Canadian plurality elections have no mechanical tactical transfer; the game applies the same existing FPTP mechanic used by the UK and France maps.
- **Party scope simplification.** Bloc Québécois is restricted to Quebec ridings (exact `region: "Quebec"`). In reality the Bloc contests only Quebec; the other four roster parties contest nationwide. Independent candidates, party nominations, spending limits, by-elections, recounts and Elections Canada's official candidate-level registration are not modelled.
- **Curated local blocs, not results.** Local profiles are province/density heuristics. They are not calibrated to census language/immigration/income data or 2025 riding results, so they intentionally do not reproduce the 45th general election. The default Canada roster’s leader names were refreshed on **27 December 2026** (checked: Mark Carney for the Liberals, Pierre Poilievre for the Conservatives, Avi Lewis for the NDP after his 29 March 2026 election, Yves-François Blanchet for the Bloc Québécois and Mike Morrice for the Greens after his 14 November 2026 election) while party IDs, structures, platforms and ideologies are unchanged; see [the country data hygiene audit](../data-hygiene.md) for sources.
- **Act timing.** Bill C-25 names are as of 16 September 2026. If Elections Canada changes names again or a future redistribution (next after the 2031 Census) changes boundaries/seats, regenerate the data, refresh `scripts/data/canada-ridings-2026.json`, and update the verifier and docs.

## Regeneration and verification

```bash
python3 scripts/build-canada-district-data.py
node scripts/verify-canada-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

- Builder: [`scripts/build-canada-district-data.py`](../../scripts/build-canada-district-data.py) — reads cached Statistics Canada/Elections Canada sources (downloads them under `/tmp/opencode/geo/canada/` if missing), replaces **only** `countries.CANADA` in `src/data/districts.json` atomically, and asserts the other 12 countries and top-level fields are untouched.
- Verifier: [`scripts/verify-canada-districts.mjs`](../../scripts/verify-canada-districts.mjs) — esbuild-bundled deterministic TypeScript harness. It asserts 343 ridings, exact reference names/regions/official 2025 elector weights, 13 province/territory groups and seat allocation, 2023 Representation Order + Bill C-25 metadata, blocs and Bloc Quebec scope, north-up/west-left/official geometry bounds, FPTP tie/three-way tie/zero-vote/tactical-squeeze/uniform-343 and empty-ballot guards, seat-based mandate helpers and the 172 majority boundary, 343/172 Atlas totals with 13 regions and 343 one-seat reveal steps, and save round-trip plus corruption rejection.
- Reference snapshot: [`scripts/data/canada-ridings-2026.json`](../../scripts/data/canada-ridings-2026.json).
- `package.json` verification wiring is intentionally left to the integrating lead (running the verifier directly requires no package edit).
