# Chile presidential region map

Chile is available in the game as a standalone **Presidential election** campaign alongside its national-vote (`national-pr`) parliamentary mode. This page records the **16 real administrative regions** bundled in [`src/data/districts.json`](../../src/data/districts.json) as a presidential projection/map layer, the official population weights and the curated local bloc heuristic. **Chile does not offer a parliamentary district election mode**: the entry uses `modes: ["national-pr"]` and the 16 one-region groups are schema-only metadata placeholders, not a parliamentary seat allocation.

The President is elected by the **national popular vote** (Constitution arts. 25–26; Ley 18.700), checked **27 December 2026**. The 16 regions are reporting/analytical units, **not constituencies and not an electoral college**, and they do not elect the President. Full legal rules and sources are in [docs/presidential-chile.md](../presidential-chile.md).

## Legal and reporting context (checked 27 December 2026)

- **Direct election, four-year term, no immediate re-election:** Constitution art. 25 (Chilean nationality under art. 10(1) or 10(2), minimum age 35, four-year term, no re-election for the following term). Sources: Contraloría General de la República consolidated text through Ley 21.810 (16 April 2026), <https://www.contraloria.cl/documents/451102/1887680/CPR+21.810+WEB.pdf/15666df0-6ad3-8e64-30e1-6271381def2a>; BCN LeyChile Decreto 100 version 16 April 2026, <https://www.bcn.cl/leychile/navegar?idNorma=242302&idParte&idVersion=2026-04-16>.
- **First round and runoff:** Constitution art. 26 elects the President by an **absolute majority of validly cast votes** (strictly more than 50%), with blank and null ballots counted as not cast. If no candidate reaches that majority, the top two contest a runoff on the **fourth Sunday after the first vote** (28 days later), where the candidate with the most votes wins. A 2025 first round was held on 16 November 2025 and the runoff on 14 December 2025.
- **Nomination / registration context:** Ley 18.700 (BCN LeyChile <https://www.bcn.cl/leychile/Navegar?idNorma=30082>); BCN Ley Fácil, *Elecciones presidenciales* (updated 8 September 2026) <https://www.bcn.cl/api-leyfacil/servicio/ObtenerGuiaPublicadaHTML?uri=elecciones-presidenciales>; SERVEL, *Qué se vota: Segunda Votación Presidencial 2025* <https://www.servel.cl/que-se-vota-segunda-votacion-presidencial-2025>.
- **Official 2025 national totals (context only):** Tricel's first-round declaration of 1 December 2025 recorded 12,975,034 validly cast votes, 361,403 null votes and 141,989 blank votes (13,478,426 total votes), and declared that no candidate reached the art. 26 majority. Tricel page: <https://tribunalcalificador.cl/resultados-oficiales-presidentes-primera-vuelta-2025/>; act PDF: <https://tribunalcalificador.cl/wp-content/uploads/2025/12/2166-2025-ACTA-DECLARACION.pdf>; BCN record of the first-round agreement: <https://www.bcn.cl/leychile/navegar?idNorma=1219231&idVersion=2025-12-02>.
- **16 regions are reporting units:** SERVEL and Tricel publish national totals with regional breakdowns. Chile's first-level administrative divisions are 16 regions (Arica y Parinacota through Magallanes y de la Antártica Chilena); the 2024 Census population and the 2025 SERVEL regional results below match that 16-region structure. Regions do not choose presidential electors.

## Game configuration and wiring

`countries.CHILE` in [`src/data/districts.json`](../../src/data/districts.json) has:

- `mapKind: "admin"`, `modes: ["national-pr"]` and a custom `modeInfo["national-pr"]` description explaining that no parliamentary district election mode is offered. `availableElectionModes("CHILE")` returns only `["national-pr"]`.
- `presidentialUnit: "region"` and `presidentialUnitLabels: { one: "region", many: "regions" }`. Each of the 16 districts carries `region` equal to its official region name and `nation: "Chile"`; the president map keys are therefore the 16 region names.
- 16 districts and 16 one-region groups with `seats: 1`. The groups exist only because the shared `CountryDistricts` schema requires non-empty groups covering every district; because `district-pr` is not in `modes`, they are never used for a parliamentary election.
- A `source` block recording geoBoundaries CHL ADM1, the 2024 INE Census weights, the 2025 SERVEL preliminary results and the island-omission/heuristic limitations. The setup preview renders the same 16-region geometry for Chile even though its parliamentary mode is national-only, and the presidential Campaign Desk, results map, Declaration Night reveal and save round-trip all use this entry.

## Geometry and provenance

- **Source:** geoBoundaries **CHL ADM1** (`boundaryID` `CHL-ADM1-47653553`, boundary year 2020, source **Biblioteca del Congreso Nacional de Chile (BCN) / OCHA ROLAC**), licence **Creative Commons Attribution 3.0 IGO (CC BY 3.0 IGO)**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/>. Simplified GeoJSON cached at `/tmp/opencode/geo/chile/chl-adm1-simplified.geojson` (not committed).
- **Features:** 16 region polygons. The source `shapeName` strings are Latin-1/UTF-8 mojibake (`RegiÃ³n de ...`); the builder repairs the encoding and matches all 16 features explicitly to stable IDs and official INE region names.
- **Projection:** north-up equirectangular at the filtered geometry's mid-latitude (~−36.7°), `x = lon × cos(mid-lat)`, `y = −lat` (SVG y grows downward), fitted uniformly into the shared **1000 × 700** viewBox with 22 units padding; Shapely simplification tolerance `0.35` preserving topology; exterior rings only. Every region label is the representative point of its largest kept polygon. Chile's long north–south shape occupies a narrow vertical strip centred in the shared canvas; no aspect ratio distortion is applied.
- **Island handling:** polygons east of longitude −76° with area at least 0.01 square degrees before projection are kept (so the mainland and major coastal islands such as Chiloé and Tierra del Fuego remain). The remote Pacific islands belonging to Valparaíso — **Easter Island, Juan Fernández, Desventuradas and Sala y Gómez** — are omitted for legibility; drawing them at true scale would stretch the map to the Pacific and shrink continental Chile to a sliver. They are not separate presidential regions. The `source.note` and verifier record this limitation.
- **`mapKind: "admin"`:** the polygons are the administrative region layer (via geoBoundaries), not an official SERVEL electoral-boundary download; Chile has no separate presidential-constituency boundaries because the presidential election is national.
- **Paths:** total SVG path length ≈ 86.8k characters across the 16 regions.

## Weights: official 2024 Census population

Weights are the official **2024 Population and Housing Census** population by region from INE, *Censo 2024*, Cuadro 1 (`D1_Poblacion-censada-por-sexo-y-edad-en-grupos-quinquenales.xlsx`, published **27 March 2025**), total **18,480,432**. They are population weights used to anchor regional projections to the national poll shares, not a 2025 electoral register (the national 2025 padrón was 15,779,102) and not a claim about the 2029 electorate.

Sources: INE results page <https://censo2024.ine.gob.cl/resultados/>; workbook <https://censo2024.ine.gob.cl/wp-content/uploads/2025/03/D1_Poblacion-censada-por-sexo-y-edad-en-grupos-quinquenales.xlsx>; INE press release 27 March 2025 <https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2025/03/27/primeros-resultados-del-censo-2024-18.480.432-personas-fueron-censadas-en-chile-manteni%C3%A9ndose-la-tendencia-de-envejecimiento-de-la-poblaci%C3%B3n>.

## Local bloc profiles (curated 2025 electoral-geography heuristic)

Each region's five `blocs` are derived from the official **SERVEL preliminary 2025 presidential first-round regional candidate votes** in `PRELIMINARES_PRESIDENTE_DE_LA_REPUBLICA_En_Chile.xlsx` (SERVEL, published 20 November 2025, 99.99% of tables, in-Chile workbook excluding the overseas vote; zip <https://www.servel.cl/wp-content/uploads/2025/11/PRELIMINARES_PRESIDENTE_DE_LA_REPUBLICA.zip>, page <https://www.servel.cl/resultados-preliminares-eleccion-presidencial-y-parlamentarias-2025/>). The raw regional candidate totals and 2024 Census populations are committed in [`scripts/data/chile-regions-2025.json`](../../scripts/data/chile-regions-2025.json). Preliminary national valid votes in that workbook total 12,903,711; the final Tricel national total is 12,975,034, so the snapshot is used only to encode regional relative geography, not as a claim of final official regional counts or of the game's result.

The regional candidate votes are mapped through this fixed heuristic onto the five existing Chile game blocs in `public/data/countries.json`:

| 2025 presidential candidate (party / coalition) | radical_student_left | center_left_concertacion | traditional_right_elite | hardline_nationalist_right | disenchanted_working_class |
| --- | ---: | ---: | ---: | ---: | ---: |
| Jeannette Jara (PCCh / Unidad por Chile) | 0.45 | 0.55 | — | — | — |
| José Antonio Kast (Partido Republicano / Cambio por Chile) | — | — | 0.10 | 0.90 | — |
| Franco Parisi (Partido de la Gente) | — | — | 0.10 | 0.15 | 0.75 |
| Johannes Kaiser (Partido Nacional Libertario) | — | — | 0.20 | 0.75 | 0.05 |
| Evelyn Matthei (UDI / Chile Vamos) | — | — | 0.90 | 0.10 | — |
| Harold Mayne-Nicholls (independent) | — | 0.45 | 0.35 | — | 0.20 |
| Marco Enríquez-Ominami (independent / IEPAH) | 0.55 | 0.35 | — | — | 0.10 |
| Eduardo Artés (independent / PC-AP) | 0.90 | — | — | — | 0.10 |

Each candidate row sums to 1. For each region the mapped votes are summed and normalised to shares summing to 1, rounded to four decimals with the residual placed on the last bloc. All five blocs remain positive in every region (no floor is needed). This is a **documented party-vote-to-bloc heuristic, not survey data, official bloc membership, polling or an election replay**.

| Region (district ID) | 2024 Census population | Weight | radical_student_left | center_left_concertacion | traditional_right_elite | hardline_nationalist_right | disenchanted_working_class |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arica y Parinacota (`arica-y-parinacota`) | 244,569 | 1.32% | 0.1140 | 0.1336 | 0.1495 | 0.3813 | 0.2216 |
| Tarapacá (`tarapaca`) | 369,806 | 2.00% | 0.1098 | 0.1298 | 0.1494 | 0.3663 | 0.2447 |
| Antofagasta (`antofagasta`) | 635,416 | 3.44% | 0.1162 | 0.1387 | 0.1513 | 0.3203 | 0.2735 |
| Atacama (`atacama`) | 299,180 | 1.62% | 0.1303 | 0.1541 | 0.1378 | 0.3229 | 0.2549 |
| Coquimbo (`coquimbo`) | 832,864 | 4.51% | 0.1355 | 0.1604 | 0.1680 | 0.3248 | 0.2113 |
| Valparaíso (`valparaiso`) | 1,896,053 | 10.26% | 0.1466 | 0.1735 | 0.1824 | 0.3388 | 0.1587 |
| Metropolitana de Santiago (`metropolitana-de-santiago`) | 7,400,741 | 40.05% | 0.1540 | 0.1823 | 0.2148 | 0.3306 | 0.1183 |
| Libertador General Bernardo O'Higgins (`ohiggins`) | 987,228 | 5.34% | 0.1218 | 0.1441 | 0.1812 | 0.3776 | 0.1753 |
| Maule (`maule`) | 1,123,008 | 6.08% | 0.1073 | 0.1268 | 0.1697 | 0.4197 | 0.1765 |
| Ñuble (`nuble`) | 512,289 | 2.77% | 0.0960 | 0.1121 | 0.1744 | 0.4410 | 0.1765 |
| Biobío (`biobio`) | 1,613,059 | 8.73% | 0.1110 | 0.1300 | 0.1697 | 0.3905 | 0.1988 |
| La Araucanía (`la-araucania`) | 1,010,423 | 5.47% | 0.0998 | 0.1161 | 0.1700 | 0.4485 | 0.1656 |
| Los Ríos (`los-rios`) | 398,230 | 2.15% | 0.1218 | 0.1433 | 0.1715 | 0.3996 | 0.1638 |
| Los Lagos (`los-lagos`) | 890,284 | 4.82% | 0.1109 | 0.1304 | 0.1752 | 0.4078 | 0.1757 |
| Aysén del General Carlos Ibáñez del Campo (`aysen`) | 100,745 | 0.55% | 0.1347 | 0.1583 | 0.1743 | 0.3943 | 0.1384 |
| Magallanes y de la Antártica Chilena (`magallanes`) | 166,537 | 0.90% | 0.1457 | 0.1723 | 0.1704 | 0.3741 | 0.1375 |
| **Total** | **18,480,432** | **100%** | | | | | |

The population-weighted national mix of these profiles is radical_student_left **13.3%**, center_left_concertacion **15.8%**, traditional_right_elite **18.8%**, hardline_nationalist_right **36.1%** and disenchanted_working_class **16.0%**. That reflects the right-wing first-round result of 2025 rather than the generic game starting weights in `public/data/countries.json` (20/22/20/18/20); the map profiles are intentionally historical geography, while live support comes from the game's synthetic voters and `blocStats`.

Recognisable real patterns survive the abstraction: Parisi led in the northern regions (Arica y Parinacota 27.8%, Tarapacá 31.1%, Antofagasta 35.0%, Atacama 32.6%); Jara led Metropolitana (31.1%), Valparaíso (29.6%), Magallanes (28.9%) and Aysén (27.2%); Kast led La Araucanía (32.6%), Ñuble (31.5%), Maule (25.5%) and O'Higgins (25.5%). The game does not replay these results.

## Presidential projection, reveal and saves

- `presidentialRegionWeights("CHILE")` divides the 16 population weights by the national total, sums to 1, and lets `projectPresidentialRegions` anchor the population-weighted regional shares to the national poll shares that actually decide the presidency. Each region's candidate shares sum to 100%; the projection uses only each region's local bloc profile and the poll's per-bloc support, plus a uniform national correction.
- `buildPresidentialRevealPlan` produces a **16-step Declaration Night** order from widest regional lead to closest. The map/selector, live declared-share bars, runoff round, unit highlights and save round-trip all use the same 16 region keys. Setup preview (`DistrictMap`) renders the same 16 paths with `region/regions` wording.
- Presidential saves normalise to `electoralSystem: { mode: "national-pr" }`, clear district artifacts and preserve the 16-region first/second-round breakdowns, system `two-round`, transfers and withdrawals. Older national-only Chile saves without regions still load without invented regions.

## Limitations

- **Analytical layer, not an electoral college.** Regions are real administrative/reporting geographies but do not elect the President or form presidential constituencies; the national popular vote alone decides the election. There are no regional electors, regional tallies deciding the result, or regional-only polling data.
- **Curated heuristic.** The five-bloc regional profiles come from a fixed candidate-to-bloc mapping of SERVEL's preliminary 2025 first-round votes; they are not official survey or census ideology data, not final Tricel regional totals, and not a prediction for 2029 or any future election. The game's three-party roster is not the 2025 eight-candidate field.
- **Weights are population, not the roll.** Official 2024 Census population is a documented population proxy; the 2025 electoral roll and future 2029 electorate differ. Overseas voters are excluded from the regional snapshot/map (the preliminary workbook used is in-Chile only) and the game has no overseas region.
- **Administrative simplified geometry.** Game polygons are simplified geoBoundaries CHL ADM1 administrative boundaries (`mapKind: "admin"`), not official SERVEL boundary files. Remote Pacific islands of Valparaíso (Easter Island, Juan Fernández, Desventuradas, Sala y Gómez) are omitted for legibility; coastal islands are simplified/area-filtered. The true-aspect map is a narrow vertical strip in the shared 1000 × 700 canvas.
- **No parliamentary district mode.** Chile's 28 Chamber of Deputies districts, the 155-seat Chamber apportionment and parliamentary district elections are not modelled; the 16 groups are schema placeholders only. Parliamentary politics remains the existing national-PR campaign.
- **Presidential law limits.** Party leaders stand as candidates; no vice-president on the ballot (the President appoints ministers), running mate, primary, nomination/sponsorship mechanics (0.5% of the previous Chamber electorate; 35,361 for 2025), eligibility/term-limit enforcement, death/substitution, blank/null ballot modelling, campaign finance or two-round campaign weeks; the runoff is resolved at the first-round result from the simulated electorate. See [docs/presidential-chile.md](../presidential-chile.md).

## Reference snapshot, builder and verifier

- **Snapshot:** [`scripts/data/chile-regions-2025.json`](../../scripts/data/chile-regions-2025.json) records the 16 regions, official 2024 Census populations, SERVEL preliminary 2025 candidate votes, blank/null counts, source URLs and final Tricel national context. Not bundled at runtime.
- **Builder:** `python3 scripts/build-chile-district-data.py` fetches/caches geoBoundaries CHL ADM1, validates the 16-region / 18,480,432 population totals and candidate-vote sums, repairs region names, filters/keeps coastal polygons (omitting remote Pacific islands), projects north-up, simplifies, computes the curated bloc profiles, and replaces **only** `countries.CHILE` in `src/data/districts.json` atomically while preserving all other countries and top-level fields. It writes and asserts `modes`, `presidentialUnit`, labels, groups and source metadata.
- **Verifier:** `node scripts/verify-chile-presidential.mjs` (wired into `npm run verify:presidential` / `npm run verify`) bundles a deterministic TypeScript harness and checks registration, updated law/setup copy, `modes: ["national-pr"]` (no district election mode), 16 real region names/IDs/geometry bounds/orientation, official 2024 Census weights (total 18,480,432), all five positive blocs and their population-weighted heuristic mix, 16 regional weights, projection sums/anchoring/variation, 16 map units, 16-step Declaration Night reveal order and timing, declared-share convergence, unit highlights, first-round >50% win, exact-50% boundary runoff, seeded realistic runoff/transfers, withdrawals, and full 16-region save round-trip plus legacy defaults.

```bash
python3 scripts/build-chile-district-data.py
node scripts/verify-chile-presidential.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

## Sources and licences

- **Constitution of the Republic of Chile**, arts. 25–26 (Contraloría consolidated text through Ley 21.810, 16 April 2026): <https://www.contraloria.cl/documents/451102/1887680/CPR+21.810+WEB.pdf/15666df0-6ad3-8e64-30e1-6271381def2a>; BCN LeyChile: <https://www.bcn.cl/leychile/navegar?idNorma=242302&idParte&idVersion=2026-04-16>.
- **Ley 18.700** (Votaciones Populares y Escrutinios): BCN LeyChile <https://www.bcn.cl/leychile/Navegar?idNorma=30082>; BCN Ley Fácil *Elecciones presidenciales* (8 September 2026): <https://www.bcn.cl/api-leyfacil/servicio/ObtenerGuiaPublicadaHTML?uri=elecciones-presidenciales>.
- **SERVEL** 2025 election pages and preliminary results: <https://www.servel.cl/elecciones-2025/>, <https://www.servel.cl/resultados-preliminares-eleccion-presidencial-y-parlamentarias-2025/>, workbook zip <https://www.servel.cl/wp-content/uploads/2025/11/PRELIMINARES_PRESIDENTE_DE_LA_REPUBLICA.zip>; *Qué se vota: Segunda Votación Presidencial 2025*: <https://www.servel.cl/que-se-vota-segunda-votacion-presidencial-2025>.
- **Tricel** first-round official results declaration (1 December 2025): <https://tribunalcalificador.cl/resultados-oficiales-presidentes-primera-vuelta-2025/>; act PDF <https://tribunalcalificador.cl/wp-content/uploads/2025/12/2166-2025-ACTA-DECLARACION.pdf>; BCN record <https://www.bcn.cl/leychile/navegar?idNorma=1219231&idVersion=2025-12-02>.
- **INE Censo 2024** first results (27 March 2025), Cuadro 1 regional population workbook: <https://censo2024.ine.gob.cl/wp-content/uploads/2025/03/D1_Poblacion-censada-por-sexo-y-edad-en-grupos-quinquenales.xlsx>; results page <https://censo2024.ine.gob.cl/resultados/>; press release <https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2025/03/27/primeros-resultados-del-censo-2024-18.480.432-personas-fueron-censadas-en-chile-manteni%C3%A9ndose-la-tendencia-de-envejecimiento-de-la-poblaci%C3%B3n>.
- **geoBoundaries CHL ADM1** (BCN / OCHA ROLAC, boundary year 2020, CC BY 3.0 IGO): <https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/>.
