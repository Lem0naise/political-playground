# Chile: 28-district Chamber of Deputies map and 16-region presidential layer

Chile is available in the game with two bundled map layers in [`src/data/districts.json`](../../src/data/districts.json):

- **Chamber of Deputies (`district-pr` mode layer):** **155 seats across 28 multi-member electoral districts**, elected by open-list proportional representation with the D’Hondt highest-averages method per district and no legal vote threshold. The game config uses the current **SERVEL Resolution O-129 (16 April 2026, Diario Oficial 18 April 2026)** apportionment from the 2024 Census, first applicable to the November 2029 election; the 2025 election used the earlier 2017 transitional apportionment, which is recorded in the reference snapshot.
- **Presidential / `national-pr` base layer:** **16 real administrative regions** from geoBoundaries `CHL ADM1`, retained unchanged as the presidential projection, Campaign Desk map, results and Declaration Night layer and as the base geometry for the shared national vote-share parliamentary mode. The President is elected by the **national popular vote** (Constitution arts. 25–26; Ley 18.700); the regions are reporting/analytical units, **not constituencies and not an electoral college**.

The Chamber layer is a `modeLayers["district-pr"]` overlay, so the existing 16-region base layer is not replaced or distorted. `getCountryDistricts("CHILE")` continues to return the 16-region base; `getCountryDistrictsForMode("CHILE", "district-pr")` returns the 28 Chamber districts, 28 seat groups, district unit words and district source metadata.

## Current Chamber of Deputies law (checked 29 December 2026)

- **Chamber size and districts.** The Cámara de Diputadas y Diputados has **155 members** elected in **28 electoral districts** (Ley 18.700 arts. 178–179, as replaced by **Ley 20.840**, published 5 May 2015, which ended the binominal system from the 2017 election). Each district is a group of whole communes within one region and elects between **3 and 8** deputies; 78 seats form a majority.
- **Apportionment.** Ley 18.700 art. 189 requires SERVEL to update the 155-seat allocation at least every ten years after the official Census using the art. 121 D’Hondt formula, with a floor of 3 and ceiling of 8 seats per district. **SERVEL Resolution O-129 of 16 April 2026**, published in the **Diario Oficial N° 44.428 of 18 April 2026 (CVE 2799067)**, set the current allocation from the 2024 Census, first applicable at the **November 2029 parliamentary election**. The 2025 election was held under the original transitional Ley 20.840 allocation; both are shown in the table below.
- **Voting and seat allocation.** Voters choose an individual candidate on an open list. Votes are summed by electoral list/pact; **D’Hondt highest averages** allocate each district’s seats among lists (Ley 18.700 art. 121), and seats within a list go to its candidates with the most personal votes. There is **no legal vote threshold** for Chamber seats as of 29 December 2026: a 5% national threshold reform has been discussed in Congress but is not law. The exclusion percentage is purely arithmetical (D’Hondt’s 1/(M+1) property).
- **Gender rules.** Ley 20.840 art. 3 bis (Ley 18.700) sets a temporary **candidate quota**: no party may declare more than **60%** of its parliamentary candidacies of one sex (at least 40% women), in force for the 2017, 2021, 2025 and 2029 elections. It is a quota on candidacies, not a Chamber parity-of-results correction; a 2026 bill to move to 50/50 alternation remains pending. The game has one candidate per party and does not model candidate gender or party nomination lists.
- **Game approximation.** Each of the 28 districts is a `district-pr` group with `seats` equal to the 2026 Resolution O-129 allocation and `allocation: "d-hondt"`, with no threshold. The game allocates seats among the party candidates standing in that district. It does **not** model pact/subpact vote pooling, multiple candidates per party, open-list preference ranking within lists, independent lists or the candidate gender quota. The 2025 election reference snapshot is a verification/geography source, not a forced replay: a live campaign uses the game’s party roster and synthetic electorate.
- **2025 election context (reference only).** SERVEL’s preliminary 20 November 2025 Chamber workbooks (28 districts, in-Chile, 99.99% of tables) total **10,721,354 valid votes**, 961,887 blank and 1,724,206 null votes. The affected party/pact totals are committed in [`scripts/data/chile-2025-parliamentary.json`](../../scripts/data/chile-2025-parliamentary.json). Pact-level D’Hondt on those totals reproduces the 155 elected-by-source seats in all 28 districts under the 2017 allocation. Final official totals may differ slightly.

### District seats: 2025 election vs current 2026 apportionment

| District | Region | 2024 Census population | Seats 2025 (2017 allocation) | Seats 2026 (Resolution O-129) |
| ---: | --- | ---: | ---: | ---: |
| 1 | Arica y Parinacota | 244,569 | 3 | 3 |
| 2 | Tarapacá | 369,806 | 3 | 3 |
| 3 | Antofagasta | 635,416 | 5 | 6 |
| 4 | Atacama | 299,180 | 5 | 3 |
| 5 | Coquimbo | 832,864 | 7 | 8 |
| 6 | Valparaíso | 1,006,523 | 8 | 8 |
| 7 | Valparaíso | 889,530 | 8 | 8 |
| 8 | Metropolitana de Santiago | 1,541,364 | 8 | 8 |
| 9 | Metropolitana de Santiago | 986,466 | 7 | 8 |
| 10 | Metropolitana de Santiago | 1,155,721 | 8 | 8 |
| 11 | Metropolitana de Santiago | 821,522 | 6 | 8 |
| 12 | Metropolitana de Santiago | 1,164,844 | 7 | 8 |
| 13 | Metropolitana de Santiago | 668,602 | 5 | 6 |
| 14 | Metropolitana de Santiago | 1,062,222 | 6 | 8 |
| 15 | Libertador General Bernardo O’Higgins | 581,589 | 5 | 5 |
| 16 | Libertador General Bernardo O’Higgins | 405,639 | 4 | 3 |
| 17 | Maule | 754,360 | 7 | 7 |
| 18 | Maule | 368,648 | 4 | 3 |
| 19 | Ñuble | 512,289 | 5 | 4 |
| 20 | Biobío | 985,468 | 8 | 8 |
| 21 | Biobío | 627,591 | 5 | 6 |
| 22 | La Araucanía | 307,101 | 4 | 3 |
| 23 | La Araucanía | 703,322 | 7 | 6 |
| 24 | Los Ríos | 398,230 | 5 | 3 |
| 25 | Los Lagos | 362,173 | 4 | 3 |
| 26 | Los Lagos | 528,111 | 5 | 5 |
| 27 | Aysén del General Carlos Ibáñez del Campo | 100,745 | 3 | 3 |
| 28 | Magallanes y de la Antártica Chilena | 166,537 | 3 | 3 |
| **Total** | | **18,480,432** | **155** | **155** |

## Game configuration and wiring

`countries.CHILE` in [`src/data/districts.json`](../../src/data/districts.json) has:

- `mapKind: "admin"`, `modes: ["district-pr", "national-pr"]`, `presidentialUnit: "region"` and `presidentialUnitLabels: { one: "region", many: "regions" }`.
- `modeInfo["district-pr"]` label **Chamber of Deputies**, summary **155 seats · 28 districts · D’Hondt · no legal threshold · 78 majority**, and a description covering the 28-district open-list D’Hondt system, the 2026 apportionment and the party-level/gender-quota approximations. `modeInfo["national-pr"]` describes the shared national vote-share campaign and points to the separate Chamber mode.
- **Base 16 regions / 16 groups:** preserved from the previous presidential build. Each district has `nation: "Chile"`, `region: <official region name>`, 2024 Census population weight, five positive local blocs and geometry. The 16 one-region groups remain schema placeholders for the base layer (not a Chamber seat allocation).
- **`modeLayers["district-pr"]`:** 28 districts (`distrito-1` … `distrito-28`) with names `Distrito N — <region>`, `nation: "Chile"`, `region` equal to the official region name, 2024 Census district population weights, 2025 Chamber-heuristic five-bloc profiles and geometry; 28 one-district groups with `seats` from the 2026 Resolution O-129 allocation and `allocation: "d-hondt"`; `unitWords` overrides district/districts and region/regions; and a district-specific `source` block (the base entry carries the presidential geoBoundaries source).
- At runtime `availableElectionModes("CHILE")` returns `["district-pr", "national-pr"]`; `district-pr` has `districtSeatCount` 155, 28 district groups and Atlas levels `district, region` (28 districts grouped into 16 regions). `national-pr` and presidential campaigns keep the base 16-region layer untouched.

## Geometry and provenance

### Base 16-region layer (preserved)

- **Source:** geoBoundaries **CHL ADM1** (`boundaryID` `CHL-ADM1-47653553`, boundary year 2020, source **Biblioteca del Congreso Nacional de Chile (BCN) / OCHA ROLAC**), licence **Creative Commons Attribution 3.0 IGO (CC BY 3.0 IGO)**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/>. Simplified GeoJSON cached at `/tmp/opencode/geo/chile/chl-adm1-simplified.geojson` (not committed).
- **Features/projection:** 16 region polygons, mojibake shape names repaired and explicitly matched to IDs; north-up equirectangular at the filtered mid-latitude, fitted uniformly into the shared **1000 × 700** viewBox with 22 units padding; Shapely simplification tolerance `0.35`, exterior rings only. Remote Pacific islands of Valparaíso (Easter Island, Juan Fernández, Desventuradas, Sala y Gómez) are omitted for legibility. Base paths total ≈ **86.8k characters**. The builder reproduces the base districts and groups byte-for-byte from the previous presidential map.

### 28-district Chamber layer

- **Source:** **Biblioteca del Congreso Nacional de Chile (BCN)**, *Mapa Electoral MIL1* ArcGIS MapServer, layer 8 **“Distritos Electorales”** (<https://arcgiswebad.bcn.cl/arcgis/rest/services/Mapa_Electoral_MIL1/MapServer/8>), retrieved **29 December 2026**. The layer supplies **30 province-part polygons** tagged with `dis_elec` 1–28 (District 7 has three province parts: Isla de Pascua, Valparaíso and San Antonio); the builder dissolves them into 28 districts and validates that all 28 are present.
- **Licence/provenance honesty:** BCN is the official Chilean Congressional Library public map service. Its service metadata declares **no explicit licence field** (`copyrightText` is blank), so the game records attribution to BCN and does not claim an open licence grant. It is public official reference geometry, **not** a SERVEL legal boundary download; the SERVEL 2025 district commune lists are used to validate the 28-district composition.
- **Projection:** north-up equirectangular fitted uniformly into **1000 × 700** with 22 units padding, Shapely simplification tolerance `0.15` for the district layer (finer than the base to preserve small urban RM districts), exterior rings only. Remote Pacific islands west of longitude −76° (district 7’s Easter Island/Juan Fernández etc.) are omitted for legibility; the Chilean Antarctic claim is not drawn (the 60 residents of the Antártica commune remain in District 28’s Census weight). District paths total ≈ **224k characters**. `mapKind: "admin"`.

## Weights: official 2024 Census population

Weights are the official **2024 Population and Housing Census** population (INE, *Censo 2024*, published 27 March 2025; total **18,480,432**). For the Chamber layer, the communal populations from Cuadro 2 are summed over each SERVEL 2025 district’s commune composition. Every district population in the table above is that exact sum; together they equal the 16 regional totals used by the presidential layer (Metropolitana 7,400,741; Valparaíso 1,896,053; etc.), so the 16-region presidential projection weights are unchanged. The census workbook URL is <https://censo2024.ine.gob.cl/wp-content/uploads/2025/03/D1_Poblacion-censada-por-sexo-y-edad-en-grupos-quinquenales.xlsx>; results page <https://censo2024.ine.gob.cl/resultados/>. Two commune spelling variants were matched: Llay-Llay (SERVEL) = Llaillay (Census) and Marchigüe = Marchihue.

## Local Chamber bloc profiles (2025 SERVEL parliamentary heuristic)

Each Chamber district’s five `blocs` are derived from its official **SERVEL preliminary 2025 Chamber of Deputies party votes** (28 district workbooks in `PRELIMINARES_DIPUTADOS.zip`, 20 November 2025; in-Chile, excluding overseas voting) through the fixed party-to-bloc mapping below. For each district, party votes are multiplied by their affinity row, summed, normalized to shares summing to 1, rounded to four decimals with the residual on the last bloc. All five blocs remain positive in all 28 districts (minimum ≈ 0.099 radical in District 18, 0.110 centre-left in District 12, 0.130 traditional right in Distrito 3, 0.171 hardline in District 3, 0.103 disenchanted in District 11). No national prior is blended in. This is a **documented vote-to-bloc heuristic, not polling, census ideology, official party-bloc membership or an election forecast**.

| 2025 party (SERVEL workbook) | radical_student_left | center_left_concertacion | traditional_right_elite | hardline_nationalist_right | disenchanted_working_class |
| --- | ---: | ---: | ---: | ---: | ---: |
| PARTIDO REPUBLICANO DE CHILE | 0.00 | 0.00 | 0.10 | 0.85 | 0.05 |
| PARTIDO DE LA GENTE | 0.00 | 0.00 | 0.10 | 0.15 | 0.75 |
| UNION DEMOCRATA INDEPENDIENTE | 0.00 | 0.05 | 0.55 | 0.35 | 0.05 |
| RENOVACION NACIONAL | 0.00 | 0.15 | 0.60 | 0.20 | 0.05 |
| FRENTE AMPLIO | 0.80 | 0.15 | 0.00 | 0.00 | 0.05 |
| PARTIDO NACIONAL LIBERTARIO | 0.00 | 0.00 | 0.10 | 0.85 | 0.05 |
| PARTIDO SOCIALISTA DE CHILE | 0.20 | 0.70 | 0.00 | 0.00 | 0.10 |
| PARTIDO COMUNISTA DE CHILE | 0.85 | 0.10 | 0.00 | 0.00 | 0.05 |
| FEDERACION REGIONALISTA VERDE SOCIAL | 0.35 | 0.35 | 0.15 | 0.00 | 0.15 |
| PARTIDO DEMOCRATA CRISTIANO | 0.10 | 0.65 | 0.15 | 0.00 | 0.10 |
| PARTIDO POR LA DEMOCRACIA | 0.15 | 0.70 | 0.00 | 0.00 | 0.15 |
| PARTIDO SOCIAL CRISTIANO | 0.00 | 0.05 | 0.35 | 0.50 | 0.10 |
| PARTIDO ACCIÓN HUMANISTA | 0.75 | 0.15 | 0.00 | 0.00 | 0.10 |
| EVOLUCION POLITICA | 0.00 | 0.15 | 0.60 | 0.15 | 0.10 |
| PARTIDO LIBERAL DE CHILE | 0.25 | 0.60 | 0.00 | 0.00 | 0.15 |
| PARTIDO RADICAL DE CHILE | 0.20 | 0.65 | 0.00 | 0.00 | 0.15 |
| PARTIDO DEMOCRATAS CHILE | 0.00 | 0.20 | 0.55 | 0.15 | 0.10 |
| PARTIDO HUMANISTA | 0.70 | 0.15 | 0.00 | 0.00 | 0.15 |
| PARTIDO ECOLOGISTA VERDE | 0.50 | 0.25 | 0.00 | 0.00 | 0.25 |
| MOVIMIENTO AMARILLOS POR CHILE | 0.05 | 0.30 | 0.30 | 0.10 | 0.25 |
| IGUALDAD | 0.70 | 0.15 | 0.00 | 0.00 | 0.15 |
| INDEPENDIENTES | 0.15 | 0.25 | 0.25 | 0.10 | 0.25 |
| PARTIDO ALIANZA VERDE POPULAR | 0.15 | 0.15 | 0.10 | 0.20 | 0.40 |
| PARTIDO DE TRABAJADORES REVOLUCIONARIOS | 0.85 | 0.05 | 0.00 | 0.00 | 0.10 |
| POPULAR | 0.20 | 0.15 | 0.10 | 0.20 | 0.35 |

Population-weighted national mix of the 28 district profiles: `radical_student_left` **20.3%**, `center_left_concertacion` **19.3%**, `traditional_right_elite` **18.0%**, `hardline_nationalist_right` **25.6%**, `disenchanted_working_class` **16.9%**. That reflects the right’s 2025 parliamentary plurality without claiming an official bloc breakdown. Visible district patterns survive: eastern Santiago (District 11) is the most traditional-right/hardline; central Santiago (District 10) is the most radical-left; Maule’s District 18 is the most hardline-right; Antofagasta and Atacama have the strongest disenchanted-working-class shares; Los Lagos/Aysén are comparatively centre-left.

| District (ID) | 2024 Census pop. | Seats 2026 | radical_student_left | center_left_concertacion | traditional_right_elite | hardline_nationalist_right | disenchanted_working_class |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 Arica y Parinacota (`distrito-1`) | 244,569 | 3 | 0.1538 | 0.2947 | 0.1331 | 0.2472 | 0.1712 |
| 2 Tarapacá (`distrito-2`) | 369,806 | 3 | 0.1640 | 0.2096 | 0.1966 | 0.2579 | 0.1719 |
| 3 Antofagasta (`distrito-3`) | 635,416 | 6 | 0.2077 | 0.2537 | 0.1296 | 0.1713 | 0.2377 |
| 4 Atacama (`distrito-4`) | 299,180 | 3 | 0.1791 | 0.2655 | 0.1547 | 0.1932 | 0.2075 |
| 5 Coquimbo (`distrito-5`) | 832,864 | 8 | 0.1788 | 0.2566 | 0.1677 | 0.2054 | 0.1915 |
| 6 Valparaíso (`distrito-6`) | 1,006,523 | 8 | 0.1951 | 0.2068 | 0.1618 | 0.2600 | 0.1763 |
| 7 Valparaíso (`distrito-7`) | 889,530 | 8 | 0.2332 | 0.1623 | 0.1838 | 0.2701 | 0.1506 |
| 8 Metropolitana de Santiago (`distrito-8`) | 1,541,364 | 8 | 0.2860 | 0.1318 | 0.1456 | 0.2678 | 0.1688 |
| 9 Metropolitana de Santiago (`distrito-9`) | 986,466 | 8 | 0.2277 | 0.1939 | 0.1351 | 0.2640 | 0.1793 |
| 10 Metropolitana de Santiago (`distrito-10`) | 1,155,721 | 8 | 0.3217 | 0.1373 | 0.1770 | 0.2508 | 0.1132 |
| 11 Metropolitana de Santiago (`distrito-11`) | 821,522 | 8 | 0.1601 | 0.1222 | 0.2597 | 0.3555 | 0.1025 |
| 12 Metropolitana de Santiago (`distrito-12`) | 1,164,844 | 8 | 0.2767 | 0.1096 | 0.1368 | 0.2585 | 0.2184 |
| 13 Metropolitana de Santiago (`distrito-13`) | 668,602 | 6 | 0.2953 | 0.1731 | 0.1330 | 0.2428 | 0.1558 |
| 14 Metropolitana de Santiago (`distrito-14`) | 1,062,222 | 8 | 0.2229 | 0.1933 | 0.1489 | 0.2724 | 0.1625 |
| 15 Libertador General Bernardo O’Higgins (`distrito-15`) | 581,589 | 5 | 0.1803 | 0.2560 | 0.1709 | 0.2248 | 0.1680 |
| 16 Libertador General Bernardo O’Higgins (`distrito-16`) | 405,639 | 3 | 0.1558 | 0.2413 | 0.2138 | 0.2303 | 0.1588 |
| 17 Maule (`distrito-17`) | 754,360 | 7 | 0.1531 | 0.2390 | 0.1999 | 0.2555 | 0.1525 |
| 18 Maule (`distrito-18`) | 368,648 | 3 | 0.0991 | 0.2186 | 0.2023 | 0.3320 | 0.1480 |
| 19 Ñuble (`distrito-19`) | 512,289 | 4 | 0.1237 | 0.2217 | 0.2669 | 0.2368 | 0.1509 |
| 20 Biobío (`distrito-20`) | 985,468 | 8 | 0.1766 | 0.1887 | 0.1939 | 0.2490 | 0.1918 |
| 21 Biobío (`distrito-21`) | 627,591 | 6 | 0.1442 | 0.1781 | 0.2422 | 0.2611 | 0.1744 |
| 22 La Araucanía (`distrito-22`) | 307,101 | 3 | 0.1039 | 0.1858 | 0.2794 | 0.2800 | 0.1509 |
| 23 La Araucanía (`distrito-23`) | 703,322 | 6 | 0.1339 | 0.2137 | 0.2190 | 0.2569 | 0.1765 |
| 24 Los Ríos (`distrito-24`) | 398,230 | 3 | 0.1518 | 0.2422 | 0.2051 | 0.2429 | 0.1580 |
| 25 Los Lagos (`distrito-25`) | 362,173 | 3 | 0.1044 | 0.2751 | 0.1873 | 0.2792 | 0.1540 |
| 26 Los Lagos (`distrito-26`) | 528,111 | 5 | 0.1193 | 0.2273 | 0.2048 | 0.2501 | 0.1985 |
| 27 Aysén del General Carlos Ibáñez del Campo (`distrito-27`) | 100,745 | 3 | 0.1612 | 0.3178 | 0.2092 | 0.1859 | 0.1259 |
| 28 Magallanes y de la Antártica Chilena (`distrito-28`) | 166,537 | 3 | 0.1817 | 0.2006 | 0.1809 | 0.2693 | 0.1675 |

## Base 16-region presidential layer (preserved)

Each base region keeps its official 2024 Census population and its existing 2025 presidential first-round candidate-to-bloc heuristic (Jeannette Jara 45% radical / 55% centre-left; Kast 10% traditional / 90% hardline; Parisi 75% disenchanted / 15% hardline / 10% traditional; Kaiser 75% hardline / 20% traditional / 5% disenchanted; Matthei 90% traditional / 10% hardline; Mayne-Nicholls 45% centre-left / 35% traditional / 20% disenchanted; Enríquez-Ominami 55% radical / 35% centre-left / 10% disenchanted; Artés 90% radical / 10% disenchanted). Its population-weighted mix is radical **13.3%**, centre-left **15.8%**, traditional right **18.8%**, hardline **36.1%** and disenchanted **16.0%**, reflecting the 2025 presidential first round rather than the Chamber election. It is used only by the presidential projection/reveal and the `national-pr` base map; see [docs/presidential-chile.md](../presidential-chile.md). Sources and raw data are in [`scripts/data/chile-regions-2025.json`](../../scripts/data/chile-regions-2025.json).

## Presidential projection, reveal and saves

- `presidentialRegionWeights("CHILE")` still divides the 16 regional 2024 Census populations by 18,480,432 and sums to 1; `projectPresidentialRegions` anchors the 16 population-weighted regional shares to the national poll shares. `buildPresidentialRevealPlan` produces a **16-step Declaration Night** order; map/selector, live declared-share bars, runoff round, unit highlights and save round-trip continue to use the same 16 region keys on the base geometry.
- The 28-district layer does not interfere with presidential campaigns: presidential mode uses `getCountryDistricts("CHILE")` (the 16-region base), and presidential saves still normalize to `electoralSystem: { mode: "national-pr" }`, clear district artifacts and preserve the 16-region first/second-round breakdowns.
- Parliamentary `district-pr` saves normalize against the 28-district layer and preserve 28 districts/groups and the 155-seat total; unoffered modes such as `district-fptp` fall back to `national-pr`.

## Reference snapshots, builder and verifiers

- **Snapshots:** [`scripts/data/chile-regions-2025.json`](../../scripts/data/chile-regions-2025.json) holds the 16-region presidential data; [`scripts/data/chile-2025-parliamentary.json`](../../scripts/data/chile-2025-parliamentary.json) holds the 28 districts, commune composition, 2024 Census district populations, 2025 SERVEL district party/pact votes and elected deputies, the 2017 vs 2026 seat allocations, `partyToBlocs` heuristic, source metadata and national totals. Neither is bundled at runtime.
- **Builder:** `python3 scripts/build-chile-district-data.py` fetches/caches geoBoundaries CHL ADM1 and the BCN layer 8 GeoJSON, builds both the preserved 16-region base and the 28-district `modeLayers["district-pr"]` layer, validates population/seat/vote/bloc constraints and replaces **only** `countries.CHILE` in `src/data/districts.json` atomically.
- **Verifiers:** `node scripts/verify-chile-presidential.mjs` checks the preserved 16-region presidential layer, two-round framework, projection, reveal, withdrawals and saves plus the updated dual-mode schema; `node scripts/verify-chile-districts.mjs` checks the 28-district Chamber layer, 155 seats/78 majority, Resolution O-129 seats, 2025 SERVEL reference and pact-level D'Hondt reproduction, district weights/geometry/labels, party-to-bloc profiles, no-threshold D'Hondt fixtures, saves, Atlas and Declaration Night.

```bash
python3 scripts/build-chile-district-data.py
node scripts/verify-chile-presidential.mjs
node scripts/verify-chile-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

## Limitations

- **Party-level approximation.** The game has one candidate per party; it does not model Chile’s pact/subpact list pooling, multiple candidacies per party, open-list preference votes within lists, independent lists, or the temporary 40%–60% candidate gender quota. Party-level D’Hondt uses the configured district magnitudes and no threshold.
- **Current law vs 2025 election.** The game config uses the **2026 Resolution O-129** apportionment (effective 2029), not the 2017 transitional allocation used in the 2025 election. The 2025 snapshot is preliminary (20 November 2025, 99.99% of tables, in-Chile) and may differ slightly from final Tricel totals; it is used for relative local geography and verification, not as a claim of final official counts or a prediction for 2029.
- **Heuristic local profiles.** Both layers’ five-bloc profiles are fixed vote-to-bloc mappings of real election results; they are not surveys, official bloc membership, census microdata or polling, and the game’s synthetic electorate and 3-party roster do not replay the 2025 eight-candidate presidential field or the 2025 25-party Chamber results.
- **Weights are population, not the roll.** 2024 Census population is a documented population proxy; the 2025/2029 electoral roll differs. District weights include the 60 Antártica residents but the map does not draw the Antarctic claim; overseas voters are excluded from the in-Chile result snapshot and there is no overseas district.
- **Geometry provenance.** The district layer is simplified BCN public map-service reference geometry (province polygons dissolved by `dis_elec`), not a certified SERVEL legal boundary file; BCN’s service declares no explicit open licence, so attribution is recorded without claiming a licence grant. Remote Pacific islands (Easter Island, Juan Fernández, Desventuradas, Sala y Gómez) are omitted from both maps for legibility; boundaries are approximate for display.
- **Presidential layer is not an electoral college.** The 16 base regions remain reporting/projection units only; the President is elected by the national popular vote. The `national-pr` parliamentary mode is the shared national vote-share campaign and does not itself allocate the 155 Chamber seats unless the player selects `district-pr`.

## Sources and licences

- **Chamber law:** Ley 18.700 (BCN LeyChile <https://www.bcn.cl/leychile/navegar?idNorma=30082>), arts. 121, 178–179 and 189; Ley 20.840 (BCN LeyChile <https://www.bcn.cl/leychile/navegar?idNorma=1077039>; BCN Ley Fácil <https://www.bcn.cl/portal/leyfacil/recurso/nuevo-sistema-electoral-para-elecciones-parlamentarias-fin-del-sistema-binominal>); BCN *Elecciones parlamentarias* guide <https://www.bcn.cl/api-leyfacil/servicio/ObtenerGuiaPublicadaHTML?uri=elecciones-parlamentarias>.
- **Seat apportionment:** SERVEL Resolution O-129, 16 April 2026, Diario Oficial N° 44.428, 18 April 2026, CVE 2799067: <https://servel.cl/wp-content/uploads/2026/04/Diario-Oficial-18-04-2026-RO-129-2026-actualiza-asignacion-escanos-diputados.pdf>; Diario Oficial URL <https://www.diariooficial.interior.gob.cl/publicaciones/2026/04/18/44428/01/2799067.pdf>; BCN record <https://www.bcn.cl/leychile/navegar?idNorma=1223315&idVersion=2026-04-18>.
- **2025 Chamber results:** SERVEL preliminary results page <https://www.servel.cl/resultados-preliminares-eleccion-presidencial-y-parlamentarias-2025/>; 28 district workbooks zip <https://www.servel.cl/wp-content/uploads/2025/11/PRELIMINARES_DIPUTADOS.zip>; SERVEL 2025 elections page <https://www.servel.cl/elecciones-2025/>.
- **District geometry:** BCN *Mapa Electoral MIL1*, layer 8 “Distritos Electorales”: <https://arcgiswebad.bcn.cl/arcgis/rest/services/Mapa_Electoral_MIL1/MapServer/8> (public map service; no explicit licence field; attribution BCN; not a SERVEL legal boundary download). Province-part polygons dissolved by `dis_elec`; retrieved 29 December 2026.
- **Population:** INE Censo 2024, Cuadro 2 communal population workbook: <https://censo2024.ine.gob.cl/wp-content/uploads/2025/03/D1_Poblacion-censada-por-sexo-y-edad-en-grupos-quinquenales.xlsx>; results page <https://censo2024.ine.gob.cl/resultados/>.
- **Presidential base geometry and data:** geoBoundaries CHL ADM1 (BCN / OCHA ROLAC, CC BY 3.0 IGO): <https://www.geoboundaries.org/api/current/gbOpen/CHL/ADM1/>; SERVEL preliminary 2025 presidential workbook <https://www.servel.cl/wp-content/uploads/2025/11/PRELIMINARES_PRESIDENTE_DE_LA_REPUBLICA.zip>; Tricel first-round declaration <https://tribunalcalificador.cl/resultados-oficiales-presidentes-primera-vuelta-2025/>.
