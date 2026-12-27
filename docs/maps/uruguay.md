# Uruguay — presidential election map (19 departments)

Uruguay's standalone **Presidential election** campaign uses a **19-department** map as a local projection, results-map and Declaration Night layer. The election itself is a **single nationwide two-round vote**: the President and Vice-President are elected jointly and directly for a five-year term, and the 19 departments are **not** an electoral college. Uruguay is a presidential republic and this branch offers no district parliamentary mode; the map entry exists for the presidential campaign (`modes: ["national-pr"]` plus the separate presidential campaign type).

## Current law and sources (checked 27 December 2026)

- **Constitution of the Republic (1967, reinstated 1985, amended 2004), Article 151:** the President and Vice-President are elected **jointly and directly by the Cuerpo Electoral by an absolute majority of voters** (*mayoría absoluta de votantes*). Each party may present only one candidacy for President and Vice-President. If no candidacy obtains the required majority on the date set by Article 77 numeral 9 (the last Sunday of October every five years), a **second election is held on the last Sunday of November of the same year between the two most-voted candidacies**. Candidates must be natural citizens in full exercise of their rights and at least 35 years old. Official text: <https://www.impo.com.uy/bases/constitucion/1967-1967/151>; see also Article 152 (five-year term; a former President may not be elected again until five years have elapsed) <https://www.impo.com.uy/bases/constitucion/1967-1967/152> and Article 77 numeral 9 (last Sunday of October every five years; party primaries) <https://www.impo.com.uy/bases/constitucion/1967-1967/77>.
- **Corte Electoral Circular N.º 11906 (31 July 2024), Reglamento de la Elección Nacional, Article 67:** for the first election, the President and Vice-President are elected by absolute majority of voters; to determine whether a candidacy has obtained that majority, **blank and null votes are counted** (*se computarán los votos anulados y los votos en blanco*). This means the statutory denominator is all votes cast (including blank and null ballots), not only valid votes for candidacies. Article 42 keeps the same reception commissions for the Article 151 second election, and Article 68 sets the second-election ballot date as 24 November 2024. Text: <https://impo.com.uy/bases/circulares-corte-electoral/11906-2024>.
- **2024 election and next regular election:** the first round was held on **27 October 2024**. The Corte Electoral/INE official figures give Frente Amplio (Yamandú Orsi) 1,071,826 votes (46.12% of the 2,324,147 valid lema votes), Partido Nacional (Álvaro Delgado) 655,426 (28.20%), Partido Colorado (Andrés Ojeda) 392,592 (16.89%), Identidad Soberana (Gustavo Salle) 65,796 (2.83%), Cabildo Abierto (Guido Manini Ríos) 60,549 (2.61%) and Partido Independiente (Pablo Mieres) 41,618 (1.79%), with the remaining minor lists sharing the rest. No candidacy reached the required majority, so the second election was held on **24 November 2024**: Orsi–Cosse received 1,212,833 votes and Delgado–Ripoll 1,119,537 (52.00%–48.00% of their combined valid votes), and Yamandú Orsi was elected President for the 2025–2030 term. The next regular national election is due on the **last Sunday of October 2029 (28 October 2029)**, with a second election on **25 November 2029** if required, subject to any constitutional change. Sources: Corte Electoral 2024 results site <https://eleccionesnacionales2024.corteelectoral.gub.uy/> and <https://www.gub.uy/corte-electoral/elecciones-nacionales-2024>; INE, *Anuario Estadístico Nacional 2024, Volumen N° 101*, tables 3.8.1 (registered voters) and 3.8.2 (valid votes by lema and department) <https://www.gub.uy/instituto-nacional-estadistica/comunicacion/publicaciones/anuario-estadistico-nacional-2024-volumen-n-101/38-eleccion-autoridades> and <https://www.gub.uy/instituto-nacional-estadistica/comunicacion/publicaciones/anuario-estadistico-nacional-2024-volumen-n-101/38-eleccion-0>; Corte Electoral open data, *Balotaje 2024* <https://catalogodatos.gub.uy/dataset/corte-electoral-balotaje_2024>.
- **No reform affecting the two-round rule was identified as of 27 December 2026.** The 2024 election was held under the Art. 151 text above; no enacted change to the two-round majority or the five-year term was found in the official sources checked.

## How the game models Uruguay

1. **Registration:** `URUGUAY` is in `PRESIDENTIAL_COUNTRIES` with `PRESIDENTIAL_SYSTEMS.URUGUAY = "two-round"` in [`src/lib/presidentialElection.ts`](../../src/lib/presidentialElection.ts). Setup offers the standalone **Presidential election** campaign; the parliamentary setup still offers only the generic `national-pr` mode.
2. **First round and runoff:** the game uses the generic two-round framework: **strictly more than 50% of valid candidate votes** wins round one (exactly 50% advances to a runoff), otherwise the top two advance to a contained simulated runoff decided from the actual electorate's preferences using the same voting model and data. There is no separate second-round campaign.
3. **Threshold nuance:** Article 151 says absolute majority of *voters*, and Circular 11906 art. 67 counts blank and null ballots in that determination. The game has no blank or null ballot rows: poll percentages are shares of votes for candidates (valid candidate votes), so the game's `>50%` is measured on a narrower denominator and is therefore slightly easier to clear than the real first-round bar when blank/null ballots are cast. This is stated in the Uruguay setup card, campaign explainer and candidate explainer. In the 2024 first round, for example, Frente Amplio's 46.12% of valid lema votes was 43.86% of the 2,443,801 votes cast including blank and null ballots; no candidacy cleared either bar.
4. **Copy:** country-specific card/explainer/candidate-explainer text covers Article 151, the joint direct election for five years, the absolute-majority-of-voters rule and blank/null nuance, the last Sunday of October first round and last Sunday of November second election, the 19-department projection layer (not an electoral college), and the modelling limits below.
5. **Map and projection:** `countries.URUGUAY` in [`src/data/districts.json`](../../src/data/districts.json) sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "department", many: "departments" }`. The 19 department paths are the projection, results-map and 19-step Declaration Night reveal units. `projectPresidentialRegions` derives each department's raw shares from its local bloc mix and the poll's per-bloc support, then applies a uniform per-candidate correction so the registered-voter-weighted average of the 19 departments matches the national poll shares that actually decide the presidency; each department's shares sum to 100%. The map does not invent department-only polling data.
6. **Results, withdrawals and saves:** the shared presidential results screen shows the 19-department map and selector, first/second-round tables, swing, runoff transfers, candidate highlights (best department, departments won, closest win/miss, closest/most one-sided department), withdrawals and analytics. Generic presidential withdrawals (5% threshold, 10/15-poll pressure/exit, two-round factor 0.25, optional endorsement, protected player) apply. Continuation starts another Uruguayan presidential election with the same roster and the winner as incumbent president. Save normalization forces `national-pr`, clears district/parliament artifacts, preserves the two-round system, both 19-department breakdowns, transfers and withdrawals, and defaults legacy Uruguay presidential saves without `system` to `two-round`.

## Map provenance and derivation

- **Geometry:** 19 department polygons from **geoBoundaries `URY ADM1`** (boundary ID `URY-ADM1-27058087`, boundary year 2017, source **OpenStreetMap / Wambacher**, licence **Open Data Commons Open Database License (ODbL) 1.0**), simplified GeoJSON at <https://www.geoboundaries.org/api/current/gbOpen/URY/ADM1/>. Cached at `/tmp/opencode/geo/uruguay/ury-adm1-simplified.geojson` (not committed). The source has exactly 19 features keyed by `shapeISO` (`UY-AR`, `UY-CA`, `UY-CL`, `UY-CO`, `UY-DU`, `UY-FS`, `UY-FD`, `UY-LA`, `UY-MA`, `UY-MO`, `UY-PA`, `UY-RN`, `UY-RV`, `UY-RO`, `UY-SA`, `UY-SJ`, `UY-SO`, `UY-TA`, `UY-TT`); the builder matches on `shapeISO` and uses display names with accents.
- **Kind:** `mapKind: "admin"`. These are the administrative department boundaries, not a dedicated Corte Electoral boundary file; the departments are Uruguay's standard administrative and electoral departmental divisions, and the map is a local analytical layer for a nationwide presidential vote.
- **Projection and layout:** north-up equirectangular projection at the geometry's mean latitude, `x = lon · cos(mid_lat)`, `y = −lat` (SVG y grows downward), fitted into the shared **1000 × 700** viewBox with 24 px padding. Shapely simplification tolerance 0.35 preserves topology; paths are `M…L…Z` and labels are representative points of each department's largest retained polygon part. No insets are used; Montevideo remains a distinct clickable polygon on the southern coast. The verifier asserts orientation (Artigas north of Montevideo, Rocha east of Colonia, Montevideo south of Rivera).
- **Builder:** [`scripts/build-uruguay-district-data.py`](../../scripts/build-uruguay-district-data.py) reads the committed reference [`scripts/data/uruguay-2024-presidential.json`](../../scripts/data/uruguay-2024-presidential.json), validates all totals, fetches/caches the geoBoundaries layer if missing, replaces **only** `countries.URUGUAY` in `src/data/districts.json`, preserves every other country and top-level field, and writes atomically via a temporary file. Paths total about 70 KB.
- **Groups/modes schema:** `modes` is `["national-pr"]`; no district parliamentary mode is offered. The shared validator requires a non-empty seat-group list covering every district, so the entry carries one dormant `uruguay` metadata group with all 19 department IDs and `seats: 99` (the constitutional size of the Chamber of Deputies). It is not used by the presidential campaign and does not enable a district mode; this is documented in the source note.

## Weights and local bloc profiles

### Registered-voter weights

Weights are the **27 October 2024 registered voters (*habilitados*)** by department from Corte Electoral data reproduced in INE, *Anuario Estadístico Nacional 2024, Volumen N° 101*, table 3.8.1. The total is **2,727,120**. (The 2024 census population is context only and is not used as the projection weight.)

| Department | ISO | Registered voters (27 Oct 2024) | 2024 first round FA | PN | PC |
| --- | --- | ---: | ---: | ---: | ---: |
| Montevideo | UY-MO | 1,025,544 | 54.3% | 21.5% | 13.8% |
| Artigas | UY-AR | 63,203 | 32.8% | 40.3% | 18.2% |
| Canelones | UY-CA | 432,046 | 52.1% | 24.7% | 15.3% |
| Cerro Largo | UY-CL | 74,217 | 33.9% | 46.0% | 13.0% |
| Colonia | UY-CO | 107,895 | 40.0% | 35.9% | 17.4% |
| Durazno | UY-DU | 51,378 | 36.6% | 35.3% | 21.4% |
| Flores | UY-FS | 22,692 | 28.4% | 44.6% | 21.7% |
| Florida | UY-FD | 58,174 | 38.9% | 36.0% | 18.6% |
| Lavalleja | UY-LA | 50,761 | 32.5% | 34.2% | 25.4% |
| Maldonado | UY-MA | 153,520 | 35.0% | 37.5% | 18.0% |
| Paysandú | UY-PA | 96,631 | 41.7% | 36.7% | 14.9% |
| Río Negro | UY-RN | 46,493 | 43.5% | 28.4% | 21.2% |
| Rivera | UY-RV | 89,320 | 27.2% | 26.8% | 36.4% |
| Rocha | UY-RO | 66,139 | 41.5% | 32.2% | 18.1% |
| Salto | UY-SA | 104,873 | 43.7% | 27.1% | 20.8% |
| San José | UY-SJ | 86,461 | 45.0% | 31.2% | 17.0% |
| Soriano | UY-SO | 75,577 | 40.5% | 33.4% | 18.3% |
| Tacuarembó | UY-TA | 79,612 | 35.5% | 32.1% | 24.9% |
| Treinta y Tres | UY-TT | 42,584 | 34.3% | 42.9% | 15.9% |
| **Total** | | **2,727,120** | **46.12%** | **28.20%** | **16.89%** |

The FA/PN/PC columns show the three largest 2024 first-round lemas for context; the full 11-lema counts by department are in [`scripts/data/uruguay-2024-presidential.json`](../../scripts/data/uruguay-2024-presidential.json). The 2,324,147 total valid lema votes excludes ballots containing only "Sí" papeletas for the two simultaneous constitutional plebiscites (INE table 3.8.2 note), which explains why it is lower than the 2,425,473 "valid votes" row in table 3.8.1.

### New five-bloc model in `countries.json`

Uruguay previously had **no blocs** in `public/data/countries.json`. This branch adds five blocs whose weights sum to 1 and whose centers are aligned with the five-party Uruguay roster and a coherent national profile. The country `vals` are set to the rounded weight-weighted mean of the bloc centers (previous fallback values were a single national distribution and are superseded):

| Bloc id | Weight | Description | Center (prog/glob/env/soc/pac/auth/rel) |
| --- | ---: | --- | --- |
| `broad_front_progressives` | 0.34 | Frente Amplio's left/progressive, pro-welfare, secular base | −65 / 20 / −45 / −60 / −40 / 25 / 90 |
| `national_party_traditionalists` | 0.26 | National Party's centre-right rural/traditionalist base | 45 / 5 / 35 / 55 / 20 / −20 / 45 |
| `colorado_liberals` | 0.17 | Colorado Party's secular, liberal, pro-market base | 15 / 45 / 45 / 65 / 10 / 15 / 80 |
| `cabildo_open_nationalists` | 0.13 | Cabildo Abierto's right-wing nationalist/populist, security-first base | 80 / −70 / 10 / 0 / 75 / −55 / −10 |
| `independent_social_liberals` | 0.10 | Partido Independiente and small social-liberal/reformist space | −20 / 60 / −5 / 20 / −20 / 35 / 80 |

The resulting weighted mean is `prog_cons 1, nat_glob 13, env_eco 2, soc_cap 7, pac_mil 1, auth_ana 2, rel_sec 63`, which is the new `countries.URUGUAY.vals`. `countries.URUGUAY.hos` is also updated from Luis Lacalle Pou to **Yamandú Orsi**, President since 1 March 2025. The national bloc weights are a **balanced gameplay model**, not the 2024 vote shares; they give every roster party a plausible base while keeping the five weights meaningful.

### Department bloc heuristic (2024 first-round returns)

Each department's five bloc shares are computed from the official 27 October 2024 presidential first-round votes by lema (Corte Electoral via INE table 3.8.2) using this documented **party-family heuristic**, then normalized to sum to 1 and rounded to four decimals (last bloc absorbs rounding):

| 2024 lema | Game bloc |
| --- | --- |
| Partido Frente Amplio, Partido Asamblea Popular | `broad_front_progressives` |
| Partido Nacional, Partido Por Los Cambios Necesarios | `national_party_traditionalists` |
| Partido Colorado | `colorado_liberals` |
| Partido Cabildo Abierto, Partido Identidad Soberana | `cabildo_open_nationalists` |
| Partido Independiente, Partido Ecologista Radical Intransigente, Partido Constitucional Ambientalista, Partido Avanzar Republicano | `independent_social_liberals` |

All five blocs receive positive mapped votes in all 19 departments, so no artificial floor is needed. Examples of the resulting local profiles: Montevideo is 54.9% `broad_front_progressives` / 21.6% `national_party_traditionalists` / 13.8% `colorado_liberals` / 5.6% `cabildo_open_nationalists` / 4.2% `independent_social_liberals`; Rivera is 27.4% / 27.0% / 36.4% / 8.1% / 1.1% (the only department where `colorado_liberals` is the largest mapped bloc); Flores is 28.6% / 44.9% / 21.7% / 3.4% / 1.5%. The registered-voter-weighted average of the department profiles is not equal to the national gameplay bloc weights (it reflects the real 2024 first-round vote mix), following the same pattern as other countries whose district profiles come from real elections; runtime projection calibration handles the difference.

## Limitations and honest approximations

- **Not official results, bloc data or polling.** The department profiles are curated heuristic aggregations of real 2024 first-round presidential votes into five game abstractions. They are not a replay of 2024, a forecast, or separate department polling. The game's five-party roster (Broad Front, National Party, Open Cabildo, Colorado Party, Independent Party) is not the 2024 eleven-lema field, and the game's synthetic voters do not reproduce the real 2024 result.
- **Threshold denominator.** Real law requires an absolute majority of voters, and Corte Electoral Circular 11906 art. 67 counts blank and null ballots in determining that majority; the game has no blank/null ballot row and applies >50% to valid candidate votes. Exactly 50% triggers a runoff in the game. The game also does not model the 2024 first-round and runoff dates as campaign-week lengths.
- **Ticket, primaries and double simultaneous vote.** Each party's leader stands directly as its presidential candidate. The real joint President–Vice-President ticket, the double simultaneous vote (where a single party ballot elects the presidential candidate, senators and representatives together), party primaries, coalition/party alliances in the runoff and the statutory 35-year/natural-citizen eligibility rules are not modelled. The five-year no-immediate-re-election rule (Art. 152) is not enforced by the campaign or continuation mechanics.
- **Administrative geometry and local-only map.** geoBoundaries `URY ADM1` is an administrative department layer under ODbL 1.0, not a certified Corte Electoral boundary file. The 19 departments are a local analytical layer for a single nationwide presidential constituency; they carry no electoral votes and do not elect the President. Overseas voting is not modelled separately.
- **No parliamentary district mode.** Uruguay's real Chamber of Deputies (99 seats, at least two per department) and Senate are outside this branch's scope. The dormant 99-seat metadata group is schema metadata only; no district-PR mode is offered and the presidential campaign uses no parliamentary seats.
- **Tie-breaking and contained runoff.** Runoff ties and exact first-round ties use the game's deterministic candidate-ID ordering rather than Uruguayan statutory tie rules; the runoff is simulated at the final first-round result with no separate second-round campaign, events or polling weeks.

## Regeneration and verification

```bash
python3 scripts/build-uruguay-district-data.py
node scripts/verify-uruguay-presidential.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`scripts/verify-uruguay-presidential.mjs` (esbuild-bundled TypeScript harness, wired into `verify:districts` / `npm run verify`) asserts: the five blocs and weights/values; 19 departments, registered-voter total 2,727,120, 2024 lema totals 2,324,147 and independent re-derivation of every department bloc profile; geometry/paths/labels/orientation, modes/groups/units and source/licence; presidential registration, two-round system and Article 151/copy details; 19-department weights, fixture projection variation and weighted national anchoring; over-50% and exact-50% boundary finalize behaviour; seeded campaign polls, runoff transfers and highlights; 19-step Declaration Night ordering/timing/live-share convergence and reveal keys; withdrawal framework; continuation; and presidential save normalization/round-trip/legacy defaults.
