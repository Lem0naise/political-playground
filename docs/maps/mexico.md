# Mexico Chamber of Deputies map

The `MEXICO` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Chamber of Deputies (Cámara de Diputados)** under the electoral system in force for the federal midterm election on **6 June 2027**, checked against official and credible sources on **26 December 2026** (electoral law) and **27 December 2026** (country data, officeholders and party roster):

- **500 seats total:** 300 deputies elected by first past the post in single-member federal electoral districts (*distritos electorales uninominales*, mayoría relativa) plus 200 deputies elected by proportional representation (*representación proporcional*, plurinominales) from closed party lists in **five 40-seat plurinominal circumscriptions** (*circunscripciones plurinominales*). A majority is **251**.
- **One ballot for both tiers:** each voter marks one party emblem. That vote elects the district deputy and is also counted for the party's national proportional-representation vote. There is no separate ticket-splitting ballot.
- **National threshold:** a party needs at least **3% of the valid vote** (*votación válida emitida*, inclusive) to take part in the PR allocation. Real law also requires contesting at least 200 single-member districts; the game does not model candidate nomination requirements.
- **Per-party caps:** no party may hold more than **300 seats** across both tiers, and no party's total seat percentage may exceed its share of the **national emitted vote** (*votación nacional emitida*) by more than **8 percentage points**. The 8-point cap does **not** apply when district wins alone already exceed that percentage; the 300-seat cap still does. Caps are assessed **per party**, not per coalition (INE/CG745/2026, confirmed by the TEPJF on 16 December 2026).
- **Allocation method:** the 200 PR seats are apportioned nationally by **natural quota and largest remainder** (Hare quota) over the national emitted vote (valid votes excluding below-threshold parties; independent candidates and null ballots are not modelled because the game only has party candidates). Excess PR seats removed by a cap are re-apportioned among the non-capped eligible parties by a new natural quota over their effective votes. Each party's final PR seats are then distributed across the five circumscriptions by party votes in each circumscription; capped parties use their own distribution quotient and largest vote remainders, while the remaining parties use per-circumscription effective quotas and remainder seats in descending national-vote order so every circumscription has exactly 40 seats.

## Country data, officeholders and party roster (checked 27 December 2026)

- **Head of state and government:** `countries.json` sets `MEXICO.hos` to **Claudia Sheinbaum Pardo** (President of Mexico, 1 October 2024–30 September 2030), replacing the outdated Andrés Manuel López Obrador entry. The Presidency's official site and December 2026 reporting confirm she was President on 27 December 2026. [Presidencia de la República, 24 December 2026](https://www.gob.mx/presidencia/prensa/presidenta-claudia-sheinbaum-desea-feliz-navidad-a-todas-y-todos-los-mexicanos-443958); [AP News, 16 December 2026](https://apnews.com/article/068a3213cbbf67e131cac4195c55a33e).
- **Registered national parties:** the INE lists **eight** national parties with current registration: MORENA, PAN, PRI, PVEM, PT, Movimiento Ciudadano (**Citizens' Movement**), **SOMOS** and **PAZ**. The bundled `parties.json` roster was replaced with those eight parties and their leaders as of 27 December 2026. The 2024 **Broad Front for Mexico** (*Fuerza y Corazón por México*) is not a party and was removed from the roster. The **PRD** lost its national registration on 19 September 2024 (INE/CG2235/2024) after taking 2.53% of the 2024 valid federal vote, below the 3% threshold; it survives only as a local party in 13 states and cannot contest 2027 federal Chamber elections, so it is not on the federal roster (its 2024 results remain in the historical district-vote mapping below). [INE, Partidos Políticos Nacionales](https://ine.mx/actores-politicos/partidos-politicos-nacionales/) (checked 27 December 2026); [INE Central Electoral, 19 September 2024](https://centralelectoral.ine.mx/2024/09/19/declara-ine-perdida-de-registro-del-prd); [Expansión, 23 November 2026](https://politica.expansion.mx/mexico/2026/11/23/que-paso-con-el-prd-y-por-que-busca-aliarse-con-morena-rumbo-a-2027).

| Game party | Leader in `parties.json` | Current role / note (checked 27 Dec 2026) | Colour | Curated platform summary |
| --- | --- | --- | --- | --- |
| MORENA | Ariadna Montiel Reyes | National president of the CEN since 3 May 2026, succeeding Luisa María Alcalde Luján | `#9e5353` | Left-populist, state-led economy, sovereigntist, social programmes |
| PAN | Jorge Romero Herrera | National president since November 2024 | `#2563eb` | Centre-right/Christian-democratic, pro-market, socially conservative |
| PRI | Alejandro Moreno Cárdenas | National president since 2019; re-elected 11 August 2024 for 2024–2028 | `#0d9488` | Centrist/pragmatic, pro-market with state capacity, secular |
| PVEM | Karen Castrejón Trujillo | National leader since November 2020 (INE lists Pilar Guerrero Rubio as executive secretary) | `#16a34a` | Ecologist but socially conservative, allied with MORENA |
| PT | Alberto Anaya Gutiérrez | Member of the collective national coordinating commission; long-time leader since 1990 | `#dc2626` | Left-wing labour/socialist, allied with MORENA |
| Citizens' Movement | Jorge Álvarez Máynez | National coordinator since 5 December 2024 | `#ea580c` | Social-democratic/urban-progressive, civil-liberties and green emphasis |
| SOMOS | Guadalupe Acosta Naranjo | National president; party registered 25 June 2026, effective 1 July 2026 (INE/CG347/2026) | `#06b6d4` | Social-liberal, pro-democracy opposition rooted in the 2024 Marea Rosa |
| PAZ | Hugo Eric Flores Cervantes | President of the national directive council since 22 August 2026 (INE organ sheet updated 18 November 2026); registered 25 June 2026, effective 1 July 2026 (INE/CG344/2026) | `#9333ea` | Socially conservative/evangelical, pro-family, economically heterodox and friendly to the 4T |

- **Platform and colour notes:** the seven-axis values and six-digit hex colours in `parties.json` are curated game choices reflecting each party's broad current identity, not official manifesto scores. Party leaders who are also serving officials (for example Morena's leader and President Sheinbaum) are kept distinct: the game roster uses each party's organisational leader.
- **Leader names:** `MEXICO.leaderNameWeights` now uses existing pools only: `hispanic` 0.95, `arabic` 0.025, `chinese_diaspora` 0.015 and `japanese` 0.01. This favours the Spanish-speaking majority while acknowledging Mexico's long-standing Lebanese/Middle Eastern, Chinese and Japanese communities; the weights are design choices, not census shares. No separate Mexican-indigenous name pool exists in the shared `leaderNames.json`, which is noted as a limitation rather than inventing one.
- **Curated places:** the seven `places.json` entries are Mérida (the Yucatan Peninsula; housing; `catholic_conservatives`), Tijuana (Baja California; border, industry; `informal_working_poor`, `urban_progressives`), Ciudad Juárez (the borderlands; border, industry; `informal_working_poor`, `institutional_pragmatists`), Veracruz (the Gulf Coast; port, industry; `informal_working_poor`, `morena_populists`), Mexico City (the Central Plateau; housing, industry; `urban_progressives`, `morena_populists`), Monterrey (the Sierra Madre; industry, housing; `institutional_pragmatists`, `catholic_conservatives`) and Querétaro (the Central Plateau; industry, housing; `institutional_pragmatists`, `catholic_conservatives`). The missing Veracruz region was fixed with "the Gulf Coast", added to the `MEXICO` region bank in `event_variables.json`; all seven places use the shared region/city banks and valid country bloc IDs, covering all five blocs. Region and bloc links are curated scenario tags, not official statistics.

### Party and officeholder sources (checked 27 December 2026)

- [INE, Partidos Políticos Nacionales](https://ine.mx/actores-politicos/partidos-politicos-nacionales/) — eight registered national parties and their presidents/coordinators (PAN, PRI, PVEM, PT, Movimiento Ciudadano, MORENA, PAZ, SOMOS).
- [INE, Órganos de Dirección](https://ine.mx/actores-politicos/partidos-politicos-nacionales/organos-direccion) — updated party organ sheets; PAN updated 15 October 2026, PAZ [18 November 2026 organ sheet](https://ine.mx/wp-content/uploads/2026/11/organos-directivos-actual-PAZ.xlsx) recording Hugo Eric Flores Cervantes as presidency of the directive council from 22 August 2026, PVEM 21 December 2026, PT 18 December 2026, MC 18 December 2026, MORENA 24 September 2026, SOMOS 2 December 2026.
- [El Economista, 3 May 2026](https://www.eleconomista.com.mx/politica/ariadna-montiel-asume-dirigencia-nacional-morena-20260503-811601.html) and [La Jornada, 3 May 2026](https://www.jornada.com.mx/noticia/2026/05/03/politica/morena-renueva-su-dirigencia-ariadna-montiel-sucede-a-luisa-alcalde-en-el-cen) — Ariadna Montiel Reyes becomes Morena's national president.
- [PRI, Dirigencias Nacionales](https://pri.org.mx/ElPartidoDeMexico/NuestroPartido/Dirigentes.aspx) and [El País, 4 October 2024](https://elpais.com/mexico/2024-10-04/el-tribunal-electoral-avala-la-reeleccion-de-alejandro-alito-moreno-como-presidente-del-pri.html) — Alejandro Moreno Cárdenas's presidency.
- [PAN, ¿Quiénes somos?](https://pan.org.mx/nosotros/) — Jorge Romero Herrera as national president.
- [PVEM, Dirigente Nacional](https://www.partidoverde.org.mx/representantes/dirigente-nacional-karen) — Karen Castrejón Trujillo as national leader since November 2020.
- [El Financiero, 25 June 2026](https://www.elfinanciero.com.mx/nacional/2026/06/25/paz-y-somos-mexico-alcanzan-registro-del-ine-como-partidos-politicos-ideologia-lideres-y-propuestas) and [El Economista, 26 June 2026](https://www.eleconomista.com.mx/politica/mx-construyendo-sociedades-nuevos-partidos-20260626-820408.html) — registration of SOMOS and PAZ and their leadership.
- [INE Central Electoral, 1 July 2026](https://centralelectoral.ine.mx/2026/07/01/formaliza-ine-el-inicio-de-actividades-de-los-nuevos-partidos-politicos-nacionales) — INE formalises the start of activities of PAZ and Somos México.
- [El País, 27 June 2026](https://elpais.com/mexico/2026-06-27/los-nuevos-partidos-se-posicionan-ante-la-4t-paz-ofrece-cordialidad-somos-oposicion-total.html) and [El Economista, 5 July 2026](https://www.eleconomista.com.mx/politica/partido-paz-pes-version-3-0-vuelve-arena-politica-mexico-20260705-821719.html) — SOMOS/PAZ profiles and PAZ's early leadership; the later 22 August 2026 change is recorded in the INE organ sheet above.

## Current-law status (26 December 2026)

The 500-seat mixed Chamber is still the law for 2027. Several reforms were proposed or reported since the 2024 election; none changed CPEUM articles 52–54 or the 300-district map:

- **2024 "Plan C" proposal:** President Andrés Manuel López Obrador proposed cutting the Chamber to 300 deputies (eliminating the 200 plurinominal seats) and the Senate to 64. The package passed in September 2024 did not include the electoral reform; it was never voted into the Constitution (El País, 24 February 2026 retrospective).
- **Sheinbaum's February–March 2026 constitutional reform:** proposed replacing the 200 plurinominal seats with a different direct-election scheme and cutting the Senate from 128 to 96. The Chamber of Deputies **rejected it on 11 March 2026** with 259 votes in favour, 234 against and 1 abstention — short of the 334 votes (two-thirds) required (Reuters, 11 March 2026; Cámara de Diputados bulletin, 11 March 2026). Articles 52–54 were unchanged.
- **April 2026 "Plan B":** the decree published in the **DOF on 23 April 2026** (in force 24 April 2026) reformed only CPEUM articles **115, 116 and 134** (municipal councils, state legislature budgets, local non-reelection and remuneration rules). It did **not** touch articles 52–54, so the 500-seat Chamber and its PR rules remain (El Nominal, 7 December 2026; Cámara bulletin 3648, 8 April 2026).
- **Other 2025–2026 changes:** the 1 April 2025 constitutional reform bans immediate federal legislative reelection only from the **2030** elections (art. 59 transitory third), so sitting deputies may still seek reelection in 2027; a 2 June 2026 reform moved the federal judicial election to 2028. Neither changes the Chamber's composition or allocation formula.
- **2026–2027 electoral geography:** the INE's **Marco Geográfico Electoral for the 2026–2027 federal and local processes** (Acuerdo **INE/CG526/2026**, approved 3 September 2026, published in the DOF on **5 October 2026**) keeps the **300 single-member districts** and their heads approved by **INE/CG875/2022** (14 December 2022, based on the 2020 Census) and the **five circumscriptions** approved by **INE/CG130/2023** (27 February 2023). Later 2026 cartography updates concerned municipal boundaries and section integration, not the federal district map. The INE installed the 300 district councils on 30 November 2026.
- **PR allocation mechanism:** on 30 November 2026 the INE approved the PR allocation mechanism for 2026–2027 (INE/CG745/2026), retaining the 3% threshold, national Hare quota/largest remainder, per-party 8-point overrepresentation limit with the district-wins exception, and the "effective affiliation" rule for attributing coalition district wins to a party for cap purposes. The TEPJF's Superior Chamber upheld it on 16 December 2026. The game has no coalitions, so each party's district wins are counted directly to that party.

> **Note on the 2024 interpretation dispute:** the INE's original August 2024 allocation interpreted the 8-point limit as a relative 8% increase, which would have cut Morena to 53 PR seats. After TEPJF review (SUP-REC-3505/2024), the final 2024 allocation applied the constitutional **8 percentage points** directly: Morena's 43.596% national vote share plus 8 points gave a ceiling of 257 seats; with 182 district wins counted to it under effective affiliation, its PR entitlement was reduced from 87 to 75. The remaining 125 PR seats were redistributed by the adjusted natural quotient over the other parties' effective votes, producing PAN 40, PRI 26, PVEM 20, PT 13, MC 26 (200 total). The engine's `allocateNationalPrSeats` reproduces this final 2024 allocation as a deterministic fixture.

## 300-district apportionment by state

The 300 districts are the 2023 redistricting used for 2024 and retained for 2027 (INE/CG875/2022; INE/CG526/2026). Each state has at least two districts.

| State | Districts | Circumscription | State | Districts | Circumscription |
| --- | ---: | ---: | --- | ---: | ---: |
| Aguascalientes | 3 | 2 | Mexico City | 22 | 4 |
| Baja California | 9 | 1 | State of Mexico | 40 | 5 |
| Baja California Sur | 2 | 1 | Michoacán | 11 | 5 |
| Campeche | 2 | 3 | Morelos | 5 | 4 |
| Coahuila | 8 | 2 | Nayarit | 3 | 1 |
| Colima | 2 | 5 | Nuevo León | 14 | 2 |
| Chiapas | 13 | 3 | Oaxaca | 10 | 3 |
| Chihuahua | 9 | 1 | Puebla | 16 | 4 |
| Durango | 4 | 1 | Querétaro | 6 | 5 |
| Guanajuato | 15 | 2 | Quintana Roo | 4 | 3 |
| Guerrero | 8 | 4 | San Luis Potosí | 7 | 2 |
| Hidalgo | 7 | 4 | Sinaloa | 7 | 1 |
| Jalisco | 20 | 1 | Sonora | 7 | 1 |
| Tabasco | 6 | 3 | Tlaxcala | 3 | 4 |
| Tamaulipas | 8 | 2 | Veracruz | 19 | 3 |
| Yucatán | 6 | 3 | Zacatecas | 4 | 2 |
| **Total** | **300** | | | | |

## Five plurinominal circumscriptions (40 PR seats each)

Approved by INE/CG130/2023 (27 February 2023) and in force for 2024 and 2027:

| Group | Head city | States | Member districts | PR seats |
| --- | --- | --- | ---: | ---: |
| Circunscripción 1 | Guadalajara, Jalisco | Baja California, Baja California Sur, Chihuahua, Durango, Jalisco, Nayarit, Sinaloa, Sonora | 61 | 40 |
| Circunscripción 2 | Monterrey, Nuevo León | Aguascalientes, Coahuila, Guanajuato, Nuevo León, San Luis Potosí, Tamaulipas, Zacatecas | 59 | 40 |
| Circunscripción 3 | Xalapa-Enríquez, Veracruz | Campeche, Chiapas, Oaxaca, Quintana Roo, Tabasco, Veracruz, Yucatán | 60 | 40 |
| Circunscripción 4 | Mexico City | Mexico City, Guerrero, Hidalgo, Morelos, Puebla, Tlaxcala | 61 | 40 |
| Circunscripción 5 | Toluca de Lerdo, State of Mexico | Colima, State of Mexico, Michoacán, Querétaro | 59 | 40 |
| **Total** | | **32 states** | **300** | **200** |

## Map provenance and geometry

- **Official boundaries:** all 300 district polygons come from the **INE's 300 single-member federal district cartography** for the 2023 redistricting (`disfed2024` shapefile, EPSG:32613 UTM zone 13N), as redistributed in the public [emagar/mxDistritos](https://github.com/emagar/mxDistritos/tree/master/mapasComparados/fed/shp/disfed2024) repository (MIT licence for the repository's compilation; the underlying electoral cartography is public INE data). The shapefile contains all 300 districts used in 2024 and retained for 2027. Because these are the actual electoral district boundaries, `mapKind` is **`official`**.
- **Projection:** reprojected from UTM 13N to WGS84, simplified with topology preservation at 0.018° (~2 km), then projected **north-up** with an equirectangular projection at 23°N (`x = longitude × cos 23°`, `y = −latitude`), uniformly scaled and centred into the shared **1000 × 700** SVG space with a 24-unit padding. Mainland Mexico, Baja California and the Yucatán Peninsula all fit without insets; no schematic tiles are used. Label anchors are representative interior points of each district's largest polygon.
- **District names:** each district is named `"<State> <number> — <cabecera>"` using the official district number and cabecera (head town) from the INE 2024 district data. The `nation` field is the state (32 Atlas aggregates); `region` is the circumscription name (`Circunscripción 1`–`5`), matching the five group names so Atlas aggregates show each circumscription's district winners plus its 40 PR seats.
- **Weights:** the 2024 federal **nominal list** (*lista nominal*) per district, summed from the official INE `DIP_FED_2024.csv` casilla database (total **98,214,289** registered voters). Weights are raw elector counts, not thousands.
- **Reference data:** [`scripts/data/mexico-districts-2023.json`](../../scripts/data/mexico-districts-2023.json) records the 300 district heads, weights and aggregated 2024 official party/coalition votes from the INE Cómputos Distritales 2024 (`DIP_FED_2024.csv`, 8 June 2024 cutoff), together with the circumscription composition. It documents the apportionment and lets the builder regenerate blocs and the verifier check all 300 rows.

## Local voter-bloc profiles

The five local bloc profiles are **curated game constants** derived from the official 2024 district-level federal deputy votes, not census bloc membership, polling or a forecast of 2027. The game's Mexico blocs in `public/data/countries.json` are `morena_populists`, `catholic_conservatives`, `institutional_pragmatists`, `urban_progressives` and `informal_working_poor`.

For each district the builder splits coalition-emblem votes equally among the coalition's member parties (the legal split for PR purposes), then applies this documented party-to-bloc mapping:

| 2024 party | Game bloc weights |
| --- | --- |
| MORENA | 0.78 `morena_populists`, 0.14 `informal_working_poor`, 0.08 `urban_progressives` |
| PT | 0.45 `morena_populists`, 0.40 `informal_working_poor`, 0.15 `urban_progressives` |
| PVEM | 0.60 `morena_populists`, 0.20 `institutional_pragmatists`, 0.10 `catholic_conservatives`, 0.10 `urban_progressives` |
| PAN | 0.80 `catholic_conservatives`, 0.15 `institutional_pragmatists`, 0.05 `urban_progressives` |
| PRI | 0.75 `institutional_pragmatists`, 0.25 `catholic_conservatives` |
| PRD | 0.45 `institutional_pragmatists`, 0.25 `morena_populists`, 0.20 `catholic_conservatives`, 0.10 `urban_progressives` |
| MC | 0.65 `urban_progressives`, 0.25 `institutional_pragmatists`, 0.10 `catholic_conservatives` |

A 0.01 floor is added to each bloc before normalising to four decimals so every district has positive shares summing to 1. The resulting population-weighted national mix is roughly 42% `morena_populists`, 19% `catholic_conservatives`, 17% `institutional_pragmatists`, 14% `urban_progressives` and 8% `informal_working_poor`; individual districts vary from conservative-leaning north/Bajío districts to Morena-leaning southern districts. This is a historical party-vote proxy for geographic colour; the table includes PRD and 2024 coalition emblems because they appear in the 2024 district returns. The game's current eight-party roster (MORENA, PAN, PRI, PVEM, PT, Citizens' Movement, SOMOS, PAZ) does not reproduce the 2024 result or predict 2027.

## Election mechanics in the game

- **Mode:** `MEXICO` offers `parallel-mixed` (label **Chamber of Deputies**) and `national-pr`. The country entry sets `parallelMixed: { nationalPr: true, thresholdPercent: 3, maxTotalSeats: 300, maxOverrepresentationPoints: 8 }`; group metadata records `allocation: "hare-largest-remainder"` for documentation/UI.
- **District tier (300 seats):** `allocateDistrictSeats('parallel-mixed', …)` runs the shared tactical-squeeze FPTP model on 300 districts; each district winner receives one seat. Zero-vote districts award no seat.
- **PR tier (200 seats):** raw district votes are summed nationally. Parties below 3% of all valid votes are excluded. The national Hare quota and largest remainders allocate 200 seats; per-party caps (300 total seats; national vote share + 8 percentage points unless district wins alone exceed that) reduce over-represented parties and redistribute the residual seats among the remaining eligible parties by a new Hare quota over their effective votes. The final PR seats are then distributed across the five circumscriptions by each party's circumscription votes (40 seats each). Group results are attached to the circumscription groups and added to `seatsByParty` with no compensation; `totalSeats` is 500.
- **One-ballot approximation:** the game projects one local vote per district. District winners use the post-tactical-squeeze vote, while the PR tier aggregates the raw, unsqueezed district projection. This keeps tactical voting able to affect district seats without double-counting it in the PR tier, but it is not a separate split-ticket ballot (real Mexico has one ballot) and does not model candidate-level lists, list alternation/parity, coalition agreements, or the effective-affiliation rule for coalition district winners. The cap applies to each party's own district wins.
- **Defensive fallbacks:** if no party clears 3%, positive-vote parties fill the PR seats; if all eligible parties are capped below the 200-seat total (a pathological single-party case), residual seats are distributed by Hare so the tier stays complete. These cases do not occur in ordinary multi-party play and are documented in `allocateNationalPrSeats`.
- **Presidential campaign:** `MEXICO` is in `PRESIDENTIAL_COUNTRIES` with `presidentialSystemForCountry('MEXICO') === 'plurality'`. The standalone **Presidential election** mode uses the same 300-district geometry and sets `presidentialUnit: 'nation'` plus `presidentialUnitLabels: { one: 'state', many: 'states' }`; campaign projection, the results map/selector and Declaration Night therefore expose all **32 states**, while the President is elected by the single-round national popular vote (most votes wins, no 50% threshold or runoff). See [docs/presidential-elections.md](../presidential-elections.md#mexico-single-round-national-plurality) for the current-law sources and the party-leader-as-candidate abstraction.
- **Atlas / units:** unit words are **district / districts**, **circumscription / circumscriptions**, **state / states**; the PR tier is labelled **PR circumscription**. The map has 300 district polygons, 5 circumscription aggregates (each showing its member district winners + 40 PR seats) and 32 state aggregates (district winners only). Declaration Night declares 300 district seat steps then five 40-seat PR circumscription waves (305 steps, 500 seats). In the separate presidential campaign, Declaration Night declares the 32 states in one wave (32 steps).

## Limitations

- Curated place data (`src/data/places.json`) now gives **Veracruz** its missing region, `the Gulf Coast`; `the Gulf Coast` was added to Mexico’s region bank in `event_variables.json` as an accurate coastal region name (see [the country data hygiene audit](../data-hygiene.md)).
- The next federal election is on 6 June 2027 and has not yet occurred; the map uses the 2023 boundaries in force for 2027 and the 2024 election's vote geography for local bloc profiles. If INE, the DOF or the TEPJF change the rules or boundaries before the election, update the builder, reference data and this page.
- Only the Chamber of Deputies is modelled. The Senate (128 seats in 2027 under the current Constitution), the 17 concurrent governorships and local elections are out of scope.
- The model does not reproduce the real 2024 seat result from the game's simulated voters. The 2024 official result is used only as a deterministic allocation fixture in the verifier; the game's parties and voter model are the fictional simulation described in the contributor guide.
- Real coalition mechanics (common candidacies, vote attribution by effective affiliation, 200-district nomination requirement, national list alternation/parity rules, null votes/independent candidates) are not simulated.
- The 2024 casilla CSV has tiny differences versus the official national party totals in the INE allocation agreement (about 0.02% from casilla-level coalition-vote split rounding/updates). That affects only the derived local bloc profiles, not the allocation algorithm; the verifier's 2024 fixture uses the official national totals from the agreement.
- The shapefile is simplified to ~2 km (160 KB of paths across 300 districts) and drops four tiny interior rings; it is intended for the 1000 × 700 game map, not for surveying or legal boundary determination.

## Regenerating and verification

```bash
python3 scripts/build-mexico-district-data.py
node scripts/verify-mexico-districts.mjs
npm run validate:data
npm run verify
npm run typecheck -- --pretty false
npm run build
```

The builder reads `scripts/data/mexico-districts-2023.json` and the cached INE shapefile under `/tmp/opencode/geo/mexico/` (downloading the `disfed2024` shapefile components from emagar/mxDistritos if missing), replaces only `countries.MEXICO` in `src/data/districts.json`, preserves every other country and top-level field, and emits `presidentialUnit: 'nation'` with `presidentialUnitLabels: { one: 'state', many: 'states' }` for future rebuilds. The deterministic verifier checks 300 districts, 32 states, the official state apportionment (3, 9, 2, …, 40 in the State of Mexico), the five circumscription compositions (61/59/60/61/59 districts, 40 PR seats each), official geometry orientation/bounds and head names, weights (98,214,289), bloc positivity/sums, the 3% inclusive threshold, 8-point and 300-seat caps (including the district-wins exception, exact boundary, double-capping and residual redistribution), the exact official 2024 national fixture (Morena 87→75, PAN 40, PRI 26, PVEM 20, PT 13, MC 26), whole-chamber 300-MR/200-PR fixtures, below-threshold and zero-vote cases, save round-trip/rejection, Atlas 5-region/32-state/500-seat totals, mandate helpers and the 305-step Declaration Night reveal plan. It also verifies the Mexico presidential mode: single-round plurality/copy, 32-state routing/units and projected variation/anchoring, a deterministic below-50% winner elected with `runoff: false` and no second round, 32-step presidential Declaration Night reveal and Mexico presidential save round-trip. Current country-data checks cover the President (`Claudia Sheinbaum Pardo`), the eight-party INE roster and leaders (with the 2024 Broad Front coalition and unregistered PRD absent), unique colours and valid seven-axis platforms, multi-pool leader-name weights, and the seven curated places with region, city-bank, tag and bloc links (including Veracruz's Gulf Coast region).

## Sources

- CPEUM arts. 51–54 (current consolidated text, Cámara de Diputados, updated 7 October 2026): 300 majority districts + 200 PR seats in five circumscriptions, 3% threshold, 300-seat and 8-point caps.
- LGIPE arts. 14–20 (Cámara de Diputados, updated 2 June 2026): valid/national emitted vote definitions, natural quotient and largest remainder, cap adjustment and circumscription distribution.
- INE/CG875/2022 (14 December 2022): 300-district demarcation and heads; INE/CG130/2023 (27 February 2023): five 40-seat circumscriptions; INE/CG526/2026 (DOF 5 October 2026): 2026–2027 Marco Geográfico Electoral retaining them.
- INE/CG745/2026 (30 November 2026) and INE Central Electoral bulletin 536: 2027 PR allocation mechanism; TEPJF Superior Chamber ruling of 16 December 2026 upholding per-party caps and effective affiliation.
- INE/CG2129/2024 and TEPJF SUP-REC-3505/2024: 2024 allocation and final 8-point cap application; INE Cómputos Distritales 2024 (`DIP_FED_2024.csv`, 8 June 2024 cutoff, <https://computos2024.ine.mx/>).
- Reuters (11 March 2026), Cámara de Diputados bulletin (11 March 2026), Cámara bulletin 3648 (8 April 2026), DOF decree of 23 April 2026, El País (24 February and 11 March 2026), El Nominal (7 December 2026), and INE election page (<https://ine.mx/elecciones-2027>) for the status of 2024–2026 reform proposals and the 6 June 2027 election.
- Presidential election (checked 26 December 2026): CPEUM arts. 81, 83 and 99 (<https://www.diputados.gob.mx/LeyesBiblio/pdf/CPEUM.pdf>, updated 7 October 2026); LGIPE arts. 12 and 22 (<https://www.diputados.gob.mx/LeyesBiblio/pdf/LGIPE.pdf>, updated 2 June 2026; single-round direct *mayoría relativa* and first Sunday of June every six years, next 2 June 2030); TEPJF final count and declaration of 14 August 2024 (<https://www.te.gob.mx/media/files/DICTAMEN-v2.pdf>); INE Cómputos 2024 (<https://computos2024.ine.mx/>); DOF 7 October 2026 nationality-only reform (<https://dof.gob.mx/nota_detalle.php?codigo=5800617&fecha=07/10/2026>; applies from the 2028 process); DOF 1 April 2025 no-reelection/nepotism decree (applies from 2030) and DOF 2 June 2026 judicial-election decree; Reuters/Cámara bulletin 3455 (11 March 2026) and La Jornada (9 November 2026) on the rejected reform and pending proposals; Gaceta Parlamentaria (3 March 2026) and UNoTV (5 October 2026) on the un-enacted PAN second-round initiative.
- [emagar/mxDistritos](https://github.com/emagar/mxDistritos/tree/master/mapasComparados/fed/shp/disfed2024) for the redistributed INE `disfed2024` shapefile; [Wikipedia: Federal electoral districts of Mexico](https://en.wikipedia.org/wiki/Federal_electoral_districts_of_Mexico) and [Electoral regions of Mexico](https://en.wikipedia.org/wiki/Electoral_regions_of_Mexico) for cross-checking the 2023 apportionment and circumscription composition.
