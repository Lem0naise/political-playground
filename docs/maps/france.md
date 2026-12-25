# France FPTP district map

This guide documents how the bundled France Assemblée nationale constituency map in [src/data/districts.json](../../src/data/districts.json) (`countries.FRANCE`) is built, calibrated, verified, and wired into the game engine. For the general runtime contract and district UI notes, see [docs/district-elections.md](../district-elections.md) and [docs/uk-districts.md](../uk-districts.md) (the shared district engine is the same).

## Sources and attribution

The France map combines official public election and boundary data with the game's voter-bloc simulation model. They are kept separate:

| Artifact | Kind | Source / generator | Licence | Notes |
| --- | --- | --- | --- | --- |
| Contours des circonscriptions législatives (`p10` GeoJSON, cached at `/tmp/opencode/france/circonscriptions-legislatives-p10.geojson`) | External boundaries | [data.gouv.fr: Contours géographiques des circonscriptions législatives](https://www.data.gouv.fr/fr/datasets/contours-geographiques-des-circonscriptions-legislatives/), resource [circonscriptions-legislatives-p10.geojson](https://static.data.gouv.fr/resources/contours-geographiques-des-circonscriptions-legislatives/20240613-191520/circonscriptions-legislatives-p10.geojson) | Licence Ouverte v2.0 (Etalab) | Accessed `2026-12-25`. 5,447,430 bytes, 559 features (`Polygon` 526 / `MultiPolygon` 33), WGS84. 539 metropolitan constituencies + 20 real overseas constituency polygons. |
| [scripts/data/france-2024-results.json](../../scripts/data/france-2024-results.json) | External reference | Ministère de l'Intérieur via data.gouv.fr: [Résultats définitifs du 1er tour](https://www.data.gouv.fr/datasets/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-1er-tour) ([CSV](https://static.data.gouv.fr/resources/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-1er-tour/20240710-171413/resultats-definitifs-par-circonscriptions-legislatives.csv)) and [Résultats définitifs du 2nd tour](https://www.data.gouv.fr/datasets/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-2nd-tour) ([CSV](https://static.data.gouv.fr/resources/elections-legislatives-des-30-juin-et-7-juillet-2024-resultats-definitifs-du-2nd-tour/20240710-170728/resultats-definitifs-par-circonscription.csv)) | Licence Ouverte v2.0 (Etalab) | Accessed `2026-12-25`. 577 first-round constituency records (76 elected in round 1) and 501 second-round runoff records. Registered voters, votes cast, valid votes, candidate votes and official nuance. |
| Ministère de l'Intérieur: [Rattachement des candidats aux élections législatives](https://www.data.gouv.fr/datasets/rattachement-des-candidats-aux-elections-legislatives) ([XLSX](https://static.data.gouv.fr/resources/rattachement-des-candidats-aux-elections-legislatives/20260417-044707/rattachement-candidats-leg-2024.xlsx)) | External reference | Ministry of the Interior data published on data.gouv.fr (obtained under CADA opinion) | License not specified on data.gouv.fr | Accessed `2026-12-25`. 4,009 candidate rows covering all 577 constituencies; candidate party affiliation and votes, totals reconcile with official first-round valid votes. Used to split unified NFP/Ensemble/right labels into game parties and to match elected candidates. |
| [scripts/data/france-2024-matrix.json](../../scripts/data/france-2024-matrix.json) | Internal model output | [scripts/generate-france-matrix.mjs](../../scripts/generate-france-matrix.mjs) | Repo internal | Per-bloc party support matrix `M[bloc][party]` produced by running `conductPoll(..., isMock=true)` against the game's France voter-bloc model and party roster (30 runs; bloc sampling weights equalised for Monte Carlo stability). Not an external election source. |
| [public/data/countries.json](../../public/data/countries.json) (`FRANCE`) and [public/data/parties.json](../../public/data/parties.json) (`FRANCE`) | Internal game model | Edited for this map (see below) | Repo internal | 9 France voter blocs and 9 France parties (the original 7 parties plus The Ecologists and Regionalists). |
| [src/data/districts.json](../../src/data/districts.json) (`countries.FRANCE`) | Internal map output | `scripts/build-france-district-data.py` | Repo internal | 577 districts, 24 region groups, `mapKind: "official"`, `modes: ["national-pr", "district-fptp"]`. |

> **What was *not* used:** The Ostrakon archive at `/data/Elections/Ostrakon` was inspected but has no 2024 French legislative results or 2024 constituency polygon layer (its France folder stops at older elections and regional/department maps). It is not an input to the France geometry, results, calibration or verification. No Wikipedia values are used by the scripts; the reference data come from the Ministry of the Interior files above.

## Mapping real 2024 results to the game model

### Party roster extension

The existing France roster had 7 parties (`Renaissance`, `National Rally`, `La France Insoumise`, `The Republicans`, `Socialist Party`, `Communist Party`, `Reconquête`). The 2024 election also has a distinct green party and a substantial regionalist/overseas-localist group, so two parties were appended in `public/data/parties.json` (`FRANCE`):

| Party | Leader name | Colour | Notes |
| --- | --- | --- | --- |
| The Ecologists | Marine Tondelier | `#16a34a` | Europe Écologie Les Verts; splits green/left votes separately from PS, PCF and LFI using candidate affiliations. |
| Regionalists | Gilles Simeoni | `#14b8a6` | Aggregates Régions et Peuples Solidaires, Corsican and overseas/Caledonian/Polynesian local lists. |

No party has a `scope`; all 9 parties contest every France constituency (the game's district projection therefore uses one national allowed-party group).

### Result label mapping

First-round candidate votes from the official CSV are matched to `france-2024-results.json` rows via the rattachement file (surname + first name within constituency, surname fallback). The party label is mapped as follows:

- **Renaissance:** `Ensemble ! (Majorité Présidentielle)`, `Horizons`, `Alliance centriste`, `Volt France`.
- **National Rally:** `RASSEMBLEMENT NATIONAL`, `UDR - Union des droites pour la République` (Ciotti list), `Debout la France`, and the `EXD` / `DSV` official fallback.
- **The Republicans:** `Les Républicains`, `DU COURAGE`, `Libres !`, `UDECI` (centre-right UDI/DVD-affiliated lists), `Le Rassemblement - Les Républicains`.
- **La France Insoumise:** `La France insoumise (LFI)` (and official `UG` fallback for non-rattached left candidates).
- **Socialist Party:** `Parti Socialiste` / `Parti socialiste` (and official `DVG`/`SOC` fallback).
- **The Ecologists:** `Les Écologistes- EELV` (and official `ECO`/`VEC` fallback).
- **Communist Party:** `Parti communiste français`.
- **Reconquête:** `Reconquête!`.
- **Regionalists:** `Régions et Peuples Solidaires` and all overseas local lists (GUSR, Péyi-A, Pour La Réunion, Rézistan's Égalité 974, Tavini Huiraatira, Heiura Les Verts, Ambition Réunion, Vivre La Réunion, L'Éveil Océanien, Alyans Nasyonal Gwadloup, PPDG, Parti du Mouvement Populaire Franciscain, Parti Progressiste Martiniquais, PALIMA, Martinique-Écologie, MDES, Groupement France Réunion, Progrès 974, Le Peuple aux Commandes du Territoire, Archipel Demain, Tapura Huiraatira, A Here Ia Porinetia, Amuitahira o te Nuna'a Maohi, Générations.NC, Mouvement des citoyens français de Nouvelle-Calédonie).
- **Other:** `NON RATTACHÉ` candidates without a modelled nuance fallback, Lutte ouvrière / far-left (`EXG`) and `DIV`. The `Other` bucket is retained in the results file (about 1.6% of votes nationally) but excluded from calibration, matching the UK treatment of Independents/Others.

Official nuance is used as a fallback only when a candidate has no mapped affiliation: `ENS/REN/MDM/HOR/DVC -> Renaissance`, `LR/DVD/UDI -> The Republicans`, `RN/UXD/EXD/DSV -> National Rally`, `REC -> Reconquête`, `UG/FI -> La France Insoumise`, `SOC/RDG/DVG -> Socialist Party`, `VEC/ECO -> The Ecologists`, `COM -> Communist Party`, `REG -> Regionalists`, `EXG/DIV -> Other`.

### Constituency ids, seats and nations

Every constituency gets a stable lowercase id combining the department and circonscription number, e.g. `0101` (Ain 1st), `2a01` (Corse-du-Sud 1st), `97101` (Guadeloupe 1st), `zz01` (1st constituency of Français établis hors de France). Display names are `Department - Nème circonscription` from the official ministry labels.

The 577 elected candidates map to the game parties (one `Other` seat — Nord 13, official `DIV` — is outside the roster):

| Game party | 2024 mapped seats | Calibrated baseline predicted seats | Simulated FPTP mean (3 runs) |
| --- | ---: | ---: | ---: |
| Renaissance | 161 | 164 | 164.0 (164) |
| National Rally | 143 | 145 | 144.3 (143–145) |
| La France Insoumise | 73 | 71 | 71.3 (71–72) |
| Socialist Party | 69 | 64 | 64.3 (64–65) |
| The Republicans | 62 | 64 | 64.0 (64) |
| The Ecologists | 30 | 30 | 30.0 (30) |
| Regionalists | 24 | 25 | 25.0 (25) |
| Communist Party | 14 | 14 | 14.0 (14) |
| Reconquête | 0 | 0 | 0.0 (0) |
| Other (unmodelled) | 1 | — | — |
| **Total** | **577** | **577** | **577** |

### Two-round effective results

France uses a two-round system with left/centre/right alliances and withdrawals, while the game's FPTP mode is a single-round district contest with tactical squeeze. To calibrate local profiles to the real election without hard-coding winners, each results record stores:

- `shares`: mapped first-round vote shares by game party plus `Other` (from all 4,009 official first-round candidates).
- `secondRound`: for the 501 runoff constituencies, the official second-round candidates, their mapped parties, votes, shares and winner.
- `winner`: mapped party of the elected candidate (round-one winner or round-two winner) and the official nuance.
- `effectiveShares`: the default calibration target. For a runoff constituency, each eliminated candidate keeps their first-round share; the two (or occasional three-way) second-round finalists' own combined first-round share keeps its size but is split in proportion to the official second-round result. For a constituency won in round one, `effectiveShares` equals `shares`.

This captures the final-round consolidation for the game's single-round baseline while retaining eliminated parties in the local profile for later campaign dynamics. `effectiveShares` is still derived from official votes, not from the winner field. Fifteen constituencies still have a different leading game party in `effectiveShares` than the elected candidate because the game merges several allied lists into one party (for example RN plus Ciotti's UDR, Ensemble plus DVC, or a withdrawn first-round ally remaining in the same game party as a runoff finalist); the calibration's 561/576 winner agreement reflects this limit. In four three-way runoffs and a handful of close races, party aggregation shifts the aggregate leader.

### Voter blocs and the support matrix

`public/data/countries.json` `FRANCE.blocs` now has 9 low-variance baseline blocs, one aligned with each party's ideological space (keeping the original five ids so existing references such as Marseille in `places.json` remain valid):

| Bloc | Core party support in probe | Calibrated country bloc weight (electorate-weighted map mean) |
| --- | --- | ---: |
| `metropolitan_centrists` | Renaissance ~100% | 0.2387 |
| `sovereigntist_populists` | National Rally ~97% (Reconquête ~2.5%) | 0.3035 |
| `radical_left_youth` | La France Insoumise ~97.5% (PCF ~2.5%) | 0.1274 |
| `provincial_conservatives` | The Republicans ~100% | 0.1094 |
| `ecological_secularists` | The Ecologists ~99.8% | 0.0508 |
| `socialist_heartlands` | Socialist Party ~99% | 0.0989 |
| `communist_workers` | Communist Party ~98% | 0.0296 |
| `far_right_identitarians` | Reconquête ~99% | 0.0033 |
| `peripheral_regionalists` | Regionalists ~99.9% | 0.0384 |

The blocs use variance 5 (the original blocks used variance 38–45) and centres placed in each party's ideological neighbourhood. Why: with 9 parties and only the original 5 blocs, the engine's conditional support matrix had too few basis distributions and SLSQP fit errors were around 4–5 percentage points; making the 9 blocs distinct party-aligned social bases gives a well-conditioned 9×9 basis and reduces the mean absolute share error to 0.187 pp, while the engine still applies normal national polling, candidate utility, events, dynamics and tactical squeeze. The calibrated country bloc weights in `countries.json` match the calibration report's `countryBlocWeights` exactly; `calibrate-france-districts.py` keeps an explicit fixed `CONFIG["prior_weights"]` copy for deterministic reruns.

The support matrix is regenerated with `node scripts/generate-france-matrix.mjs --runs=30`. The probe equalises bloc weights while sampling (conditional bloc support does not depend on bloc population weight) and averages `conductPoll(..., isMock=true)` bloc percentages. Each row's sum is the bloc's turnout propensity × 100; in this model every bloc party is close enough that mock turnout is ~100%.

## Pipeline overview

```mermaid
flowchart LR
  CTR["data.gouv.fr p10 contours\n559 features, WGS84"] --> B["build-france-district-data.py"]
  RES["france-2024-results.json\n577 results + effectiveShares"] --> C["calibrate-france-districts.py"]
  RES --> B
  MAT["france-2024-matrix.json\nengine bloc matrix"] --> C
  MOD["public/data/countries.json\nFRANCE 9 blocs"] --> C
  C -->|"577 bloc profiles\n+ fit report"| B
  B -->|"merge ONLY countries.FRANCE"| OUT["src/data/districts.json"]
  OUT --> V["validate-data.mjs &\nverify-france-districts.mjs"]
```

## End-to-end build steps

### 1. Boundaries and coverage

`scripts/build-france-district-data.py` loads `--geojson` (default `/tmp/opencode/france/circonscriptions-legislatives-p10.geojson`). If missing or `--refresh`, it downloads the data.gouv.fr `p10` GeoJSON URL above. The contour file has **559** features:

- 539 metropolitan France constituencies (including Corsica) → **real polygons** in the main map panel.
- 20 overseas constituencies (Guadeloupe 4, Martinique 4, Guyane 2, La Réunion 7, Mayotte 2, Saint-Pierre-et-Miquelon 1) → **real polygons** in six territory inset cells.

It is missing 18 constituencies, which are drawn as **schematic inset tiles** (rectangles, not legal boundaries):

- 7 overseas constituencies in four small collectivities absent from the contour file: Saint-Barthélemy et Saint-Martin (1), Wallis-et-Futuna (1), Polynésie française (3), Nouvelle-Calédonie (2).
- 11 Français établis hors de France constituencies (`zz01`–`zz11`), which have no single territorial polygon in France.

So coverage is **all 577 playable constituencies**: 559 real simplified boundary polygons and 18 schematic tiles, clearly identified in `source.note` and in the geometry itself. The p10 contour file uses legacy overseas department codes `ZA`→971 Guadeloupe, `ZB`→972 Martinique, `ZC`→973 Guyane, `ZD`→974 La Réunion, `ZM`→976 Mayotte, `ZS`→975 Saint-Pierre-et-Miquelon; the builder maps these plus `codeCirconscription` to the results id (e.g. `ZA01` → `97101`). Every feature must match a result and vice versa; any unexpected missing region or mixed real/schematic region raises an error.

### 2. Project, simplify and encode SVG geometry

The builder uses a `1000 × 700` viewBox with outer padding 8 and gap 6:

- **Main metropolitan panel:** `(8, 8, 638, 622)`; 539 metropolitan features projected together with an equirectangular projection at the mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`), uniformly scaled and centred with padding 8.
- **Right inset panel:** `(652, 8, 340, 622)`; 2 columns × 5 rows of cells for the ten overseas territories in this order: Guadeloupe, Martinique, Guyane, La Réunion, Mayotte, Saint-Pierre-et-Miquelon (real shapes); Saint-Barthélemy et Saint-Martin, Wallis-et-Futuna, Polynésie française, Nouvelle-Calédonie (schematic tiles). Each real territory's features are projected together into its cell; each schematic territory gets a grid of rectangular tiles (one per constituency).
- **Bottom strip:** `(8, 636, 984, 56)`; 11 schematic tiles across for Français établis hors de France.
- **Simplification:** iterative Douglas–Peucker; default tolerances `0.45` map units for the metropolitan panel and `~0.22` for overseas insets. Rings smaller than `0.4` (metro) / `0.12` (insets) projected area are dropped unless every ring would be dropped (then the first ring is kept).
- **Paths and labels:** rings are emitted as compact `M<x> <y>L<x> <y>...Z`; label anchors are the vertex mean of the largest retained ring for real polygons, or the tile centre for schematic tiles. All coordinates rounded to 0.1.

The output paths are simplified game-map outlines, not legal GIS boundaries; the schematic tiles are intentionally labelled as tiles, not boundaries.

### 3. Weights, regions and groups

District `weight` is the official first-round registered electorate (`Inscrits`) from the ministry results, clamped to at least 1000; the total is `49,332,709`. `nation` is one of `Metropolitan France` (539), `Overseas France` (27), or `French abroad` (11). `region` is the 2016 metropolitan region, overseas region/collectivity, or `Français établis hors de France` (24 regions). The builder creates 24 `groups`, each listing its region's sorted district ids; `group.seats` metadata equals the number of constituencies in that region and sums to 577. FPTP ignores `group.seats` and always uses `districts.length = 577`; `district-pr` is not offered for France.

| Region group | Districts / metadata seats |
| --- | ---: |
| Auvergne-Rhône-Alpes | 64 |
| Bourgogne-Franche-Comté | 27 |
| Bretagne | 27 |
| Centre-Val de Loire | 23 |
| Corse | 4 |
| Grand Est | 49 |
| Hauts-de-France | 50 |
| Île-de-France | 97 |
| Normandie | 28 |
| Nouvelle-Aquitaine | 49 |
| Occitanie | 49 |
| Pays de la Loire | 30 |
| Provence-Alpes-Côte d'Azur | 42 |
| Guadeloupe | 4 |
| Martinique | 4 |
| Guyane | 2 |
| La Réunion | 7 |
| Mayotte | 2 |
| Saint-Pierre-et-Miquelon | 1 |
| Saint-Barthélemy et Saint-Martin | 1 |
| Wallis-et-Futuna | 1 |
| Polynésie française | 3 |
| Nouvelle-Calédonie | 2 |
| Français établis hors de France | 11 |
| **Total** | **577** |

### 4. Calibrate district bloc profiles

`scripts/calibrate-france-districts.py` (Python 3.10+, numpy/scipy) mirrors the UK calibrator:

1. Read `M[France][bloc][party]` from `scripts/data/france-2024-matrix.json`. For each bloc:

   ```text
   C[b]  = M[b] / sum_p M[b, p]       # conditional vote distribution
   T[b]  = sum_p M[b, p] / 100        # relative turnout propensity
   qW[b] ∝ prior_weight[b] * T[b]     # vote-share prior, normalised to 1
   ```

2. For each constituency, take the target field (`effectiveShares` by default; `--target shares` fits first-round shares instead), keep the 9 modelled parties, renormalise to sum 1, and solve with SLSQP (`maxiter=200`, `ftol=1e-10`):

   ```text
   minimise || C^T q - t ||^2 + lambda * || q - qW ||^2
   subject to q >= 0, sum_b q_b = 1        (default lambda = 0.001)
   ```

3. Convert the vote mix back to electorate bloc shares `s[b] ∝ q[b] / T[b]`, renormalise, round to 4 decimals with `round_simplex` (components below `0.00005` dropped, residual folded into the largest bloc so every district sums to exactly 1.0).
4. Report fit metrics, per-nation summaries and seat counts; `countryBlocWeights` is the electorate-weighted mean of the rounded district profiles. The checked-in `countries.json` FRANCE bloc weights match those values exactly.

### 5. Merge into districts.json

`merge_countries` reads the existing `src/data/districts.json`, replaces **only** `countries.FRANCE` with `{ mapKind: "official", modes: ["national-pr", "district-fptp"], source, districts, groups }`, preserves every other country and top-level field, and writes atomically via a `.tmp` file. It does not touch `countries.json` or `parties.json`.

## Current data summary

Measured from `src/data/districts.json` (`countries.FRANCE`) and `public/data/countries.json`:

- **Districts:** 577 (`Metropolitan France` 539, `Overseas France` 27, `French abroad` 11); `mapKind: "official"`, `modes: ["national-pr", "district-fptp"]`.
- **Geometry:** 559 real boundary polygons + 18 schematic inset tiles; **388,533 path bytes**; shortest path 45 bytes (`zz01` tile), longest 3,770 bytes (Martinique 4th).
- **Groups:** 24 regional groups covering all 577 districts; metadata seats sum to 577.
- **Blocs:** 9 distinct bloc keys, all in `FRANCE.blocs`; every district's bloc shares sum to 1.0.
- **Electorate weights:** sum `49,332,709` (min `5,069`, max `265,932`); separate from the simulated electorate size `FRANCE.pop = 67,212` (`scale = 1000`).
- **Calibration fit (effectiveShares, lambda 0.001):** mean absolute per-district share error **0.187 pp** (median `0.171 pp`, p95 `0.406 pp`, max `0.560 pp`). Per nation: Metropolitan France `0.194 pp` (winner agreement `527/538 = 97.96%`), Overseas France `0.078 pp` (`23/27 = 85.19%`), French abroad `0.079 pp` (`11/11 = 100%`).
- **Winner agreement:** **561 / 576 (97.4%)** among modelled-party winners; the remaining 15 are party-aggregation/alliance mismatches described above, and one elected DIV is `Other` (not comparable).
- **Seats:** actual mapped `161/143/73/69/62/30/24/14/0` + 1 Other vs calibrated predicted `164/145/71/64/64/30/25/14/0` (Renaissance / RN / LFI / PS / Republicans / Ecologists / Regionalists / PCF / Reconquête), total 577. Simulated engine FPTP runs track the calibrated baseline closely; in a 3-run default verification sample the means were Renaissance 164.0, RN 144.3 [143–145], LFI 71.3 [71–72], PS 64.3 [64–65], Republicans 64.0, Ecologists 30.0, Regionalists 25.0, PCF 14.0, Reconquête 0.0 (run-to-run variation comes from the engine's stochastic voting on tight margins).

## Runtime integration

No shared engine semantics were changed for France:

- [src/lib/gameEngine.ts](../../src/lib/gameEngine.ts): `assignVoterDistricts` uses district weight × local bloc share / national bloc weight; `conductPoll` projects each district from local bloc shares times group per-bloc party support and scales by `district.weight`; `districtAllowsParty` is a no-op because all French parties are national.
- [src/lib/electoralSystems.ts](../../src/lib/electoralSystems.ts): `allocateDistrictSeats('district-fptp', ...)` applies the shared tactical squeeze and awards one seat per district; `totalSeats = 577`.
- [src/lib/districts.ts](../../src/lib/districts.ts): unchanged; reads `FRANCE` from bundled `districts.json` and offers `national-pr` and `district-fptp`.
- [src/lib/resultsAtlas.ts](../../src/lib/resultsAtlas.ts): `ATLAS_UNIT_LABELS.FRANCE` uses `constituency/constituencies`, `region/regions`, `nation/nations` so the Results Atlas labels France correctly.
- Setup uses the existing France country entry with updated 9-bloc model and 9-party roster; all parties remain selectable in both national vote share and FPTP modes.

## Reproducing and verifying

Run from `playground/` (Python 3.10+ stdlib for building; numpy/scipy for calibration; Node + local `esbuild` for the matrix probe and verifier):

```bash
# 0. Regenerate the committed bloc support matrix from the game model (optional; committed copy is checked in)
node scripts/generate-france-matrix.mjs --runs=30

# 1. Calibrate profiles only (writes JSON report; default lambda=0.001, target=effectiveShares)
python3 scripts/calibrate-france-districts.py --output /tmp/opencode/france-calibration.json

# 2. Build into a scratch file without touching bundled data
python3 scripts/build-france-district-data.py \
  --calibration /tmp/opencode/france-calibration.json \
  --output /tmp/opencode/districts-france.json

# 3. Rebuild bundled src/data/districts.json FRANCE entry in place (runs calibration if no --calibration)
python3 scripts/build-france-district-data.py

#    Optional builder flags: --refresh, --geojson PATH, --calibration-out PATH,
#    --matrix PATH, --model PATH, --lambda FLOAT, --width 1000, --height 700,
#    --padding 8, --simplify-tolerance 0.45, --min-ring-area 0.4, --pretty
#    Calibrator option: --target shares (fit first-round shares instead of effectiveShares)

# 4. Validate schemas, bloc references, scopes, and group coverage
npm run validate:data

# 5. Run standalone France FPTP engine simulation check (default --runs 3, max 25)
node scripts/verify-france-districts.mjs --runs 5

# 6. Confirm the UK map still verifies after shared data/model edits
node scripts/verify-uk-districts.mjs --runs 1

# 7. Typecheck and production build
npm run typecheck
npm run build
```

## Limitations and maintenance notes

- **Two-round system vs game FPTP:** the calibration fits a single-round FPTP baseline to the two-round effective result and then the game's tactical squeeze runs on top. It does not dynamically model between-round withdrawals, alliance agreements, or candidate-level incumbency. This is why 15 modelled-party seats have a different leading party in the calibrated target than the actual elected party, and why the simulated seat totals differ slightly from the 2024 actuals (largest gaps: PS −5, Renaissance +3, Republicans +2, RN about +1, LFI about −2).
- **Unmodelled candidates:** 1 elected `DIV` (Nord 13) and ~1.6% of first-round votes are in `Other` and excluded from calibration after renormalisation; far-left Lutte ouvrière/NPA and miscellaneous independents are not separate parties.
- **Schematic geometry:** 18 of 577 districts are drawn as rectangular inset tiles (7 small overseas collectivity constituencies absent from the data.gouv.fr p10 contour file + 11 Français établis hors de France). The other 559 are simplified/projected official contour polygons, not legal boundary GIS data. Overseas / abroad labels are small tiles in the right panel and bottom strip by design.
- **Low-variance, party-aligned blocs:** the 9 France blocs were reshaped from 5 broad blocs to 9 party-neighbourhood blocs with variance 5 to make the support matrix well-conditioned. This is a game-model design change (not an external fact) and affects national France polling as well as districts; national baseline shares from a 10-run mock poll are approximately Renaissance 23.9%, RN 29.6%, LFI 12.5%, LR 10.9%, PS 9.8%, Ecologists 5.2%, Regionalists 3.9%, PCF 3.2%, Reconquête 1.1%. `places.json` (`marseille`) still references `metropolitan_centrists`, which exists.
- **Fixed prior weights:** `CONFIG["prior_weights"]` in the calibrator is hardcoded and currently equals the calibrated electorate-weighted bloc weights; changing `countries.json` weights alone will not change the prior, matching the UK calibrator's documented design. Rerun calibration after changing the support matrix, parties or blocs, then rebuild.
- **Support matrix Monte Carlo:** `france-2024-matrix.json` is a 30-run engine probe with equalised bloc sampling weights; rerunning `generate-france-matrix.mjs` can change the last few decimals and slightly perturb fitted profiles. The committed matrix is the source of truth for the checked-in calibration.
- **Data licences:** boundary contours and election results are Licence Ouverte v2.0 (Etalab); the rattachement XLSX has no explicit data.gouv licence (Ministry data released under CADA opinion) and is cited transparently. Keep attribution if redistributing.
- **Group seats are metadata only:** 24 groups have seats equal to their district counts (577 total); `district-pr` is not offered and must not be enabled without a proper regional allocation review.
