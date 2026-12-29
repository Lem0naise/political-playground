# UK FPTP district map

This guide documents how the bundled United Kingdom Westminster constituency map in [src/data/districts.json](../../src/data/districts.json) (`countries.UK`) is built, calibrated, verified, and wired into the game engine. For the runtime contract and UI checklist, see [docs/uk-districts.md](../uk-districts.md).

## Sources and attribution

The UK map combines two external datasets with the game's own voter-bloc simulation model. They are kept strictly separate:

| Artifact | Kind | Source / generator | Licence | Notes |
| --- | --- | --- | --- | --- |
| ONS boundary GeoJSON (cached at `/tmp/opencode/Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC.geojson`) | External | [ONS Open Geography Portal](https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC/FeatureServer/0) — *Westminster Parliamentary Constituencies July 2024 Boundaries UK BGC* (Generalised Clipped; served feature layer `PCON_MAY_2024_UK_BGC`) | Open Government Licence v3.0 | Downloaded via ArcGIS FeatureServer query (`outSR=4326`, `f=geojson`, `resultRecordCount=650`). Cached outside the repo; 21,092,840 bytes, 650 features (`Polygon`/`MultiPolygon`). |
| [scripts/data/uk-2024-results.json](../../scripts/data/uk-2024-results.json) | External reference | [Wikipedia: Results of the 2024 United Kingdom general election](https://en.wikipedia.org/wiki/Results_of_the_2024_United_Kingdom_general_election) (accessed `2026-12-25`) | CC BY-SA 4.0 | 650 constituency records (nation, region code, winner code, turnout, total votes cast, party vote shares). |
| House of Commons Library briefing CBP-10009 | External cross-reference | [General election 2024: results and analysis (CBP-10009)](https://commonslibrary.parliament.uk/research-briefings/cbp-10009/) | Open Parliament Licence v3.0 | Cited in `uk-2024-results.json` metadata as cross-reference for constituency results, vote shares, and seat totals. No `accessed` date is recorded in metadata. |
| [scripts/data/uk-2024-matrix.json](../../scripts/data/uk-2024-matrix.json) | Internal model output | Engine support-matrix probe (not committed; scratch example in `/tmp/opencode/uk_matrix_probe.ts`) | Repo internal | Per-nation bloc-by-party support matrix `M[nation][bloc][party]` produced by running `conductPoll(..., isMock=true)` against the game's UK voter-bloc model and party roster. Not an external election source. |
| [public/data/countries.json](../../public/data/countries.json) (`UK`) & [public/data/parties.json](../../public/data/parties.json) (`UK`) | Internal game model | Hand-authored & tuned for the simulation | Repo internal | 17 UK voter blocs (`pop: 70029`, `scale: 1000`) and 13 scoped parties. Not modified by the map builder. Roster leader labels refreshed 27 December 2026 (Kemi Badenoch, Andy Burnham, Zack Polanski, Jon Burrows, Claire Hanna and others; see [country data hygiene](../data-hygiene.md)). |

> **What was *not* used:** The local dataset at `/data/Elections/Ostrakon` is a separate research dataset. None of `build-uk-district-data.py`, `calibrate-uk-districts.py`, or `verify-uk-districts.mjs` reference it, and it was not used to build the UK map geometry or 2024 constituency results.

## Pipeline overview

```mermaid
flowchart LR
  ONS["ONS BGC GeoJSON\n(650 features, WGS84)"] --> B["build-uk-district-data.py"]
  RES["uk-2024-results.json\n(650 results)"] --> C["calibrate-uk-districts.py"]
  RES --> B
  MAT["uk-2024-matrix.json\n(engine bloc matrix)"] --> C
  MOD["public/data/countries.json\n(UK bloc weights fallback)"] --> C
  C -->|"650 bloc profiles\n+ fit report"| B
  B -->|"merge ONLY countries.UK"| OUT["src/data/districts.json"]
  OUT --> V["validate-data.mjs &\nverify-uk-districts.mjs"]
```

## End-to-end build steps

### 1. Load or download ONS boundaries

[scripts/build-uk-district-data.py](../../scripts/build-uk-district-data.py) loads `--geojson` (default `/tmp/opencode/Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC.geojson`). If missing or `--refresh` is passed, it fetches the FeatureServer query URL:

```text
.../Westminster_Parliamentary_Constituencies_July_2024_Boundaries_UK_BGC/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson&resultRecordCount=650
```

It validates a non-empty GeoJSON `FeatureCollection` and warns if the feature count is not 650.

### 2. Match and normalise constituency names

Both scripts match ONS `PCON24NM` strings to `constituency` in [scripts/data/uk-2024-results.json](../../scripts/data/uk-2024-results.json) using `normalize_name`:

1. Replace `Glyndŵr` with `Glyndwr` (the only raw spelling difference between ONS and the results file: `Montgomeryshire and Glyndwr` vs `Montgomeryshire and Glyndŵr`).
2. Apply NFKD Unicode decomposition and strip combining marks.
3. Lowercase, replace `&` with ` and `, collapse non-alphanumerics to single spaces, and strip.

Every ONS feature must match a unique result record and vice versa. Slugs (`id`) are generated with `re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")` from the ONS spelling (and in `calibrate-uk-districts.py`, `Glyndŵr` is replaced first for parity). Districts are sorted by `id` for deterministic output independent of GeoJSON feature order.

### 3. Restrict shares to nation-allowed parties

In [scripts/calibrate-uk-districts.py](../../scripts/calibrate-uk-districts.py), `CONFIG["party_aliases"]` maps `Conservative` → `Conservatives` and `Sinn Fein` → `Sinn Féin`. Observed vote shares are filtered to `CONFIG["allowed_parties"][nation]` and renormalised to sum to 1:

- **England (543 seats):** Conservatives, Liberal Democrats, Labour, Green Party, Reform UK
- **Scotland (57 seats):** GB 5 + SNP
- **Wales (32 seats):** GB 5 + Plaid Cymru
- **Northern Ireland (18 seats):** Sinn Féin, DUP, Alliance, UUP, SDLP, TUV

`Other` and `Independent` vote shares remain in `uk-2024-results.json` for reference fidelity but are excluded from calibration.

### 4. Calibrate district bloc profiles

For each nation, the script reads `M[nation][bloc][party]` from [scripts/data/uk-2024-matrix.json](../../scripts/data/uk-2024-matrix.json) over `CONFIG["allowed_blocs"][nation]` (9 GB blocs for England, + `scottish_nationalists` for Scotland, + `welsh_nationalists` for Wales, and 6 Northern Ireland blocs; 17 total). From each row:

```text
C[b]  = M[b] / sum_p M[b, p]       # conditional vote distribution of bloc b
T[b]  = sum_p M[b, p] / 100        # relative turnout propensity of bloc b
qW[b] ∝ prior_weight[b] * T[b]     # vote-share prior, normalised to sum to 1
```

For each constituency with renormalised target shares `t`, `scipy.optimize.minimize(..., method="SLSQP")` (`maxiter=200`, `ftol=1e-10`) solves for the bloc vote mix `q` on the simplex (`q >= 0`, `sum(q) = 1`):

```text
minimise   || C^T q - t ||^2 + lambda * || q - qW ||^2      (default lambda = 0.001)
```

The vote mix is converted back to electorate bloc shares via `s[b] ∝ q[b] / T[b]`, renormalised, and rounded with `round_simplex` (4 decimals, dropping components below `0.00005` and folding the rounding residual into the largest bloc so every profile sums to exactly `1.0`). The report's `countryBlocWeights` is the electorate-weighted mean of those rounded district profiles across all 650 constituencies.

### 5. Nation, region, and electorate weights

`nation` and `region` come directly from `uk-2024-results.json`. English region codes (`SE`, `LND`, `NW`, `E`, `SW`, `WM`, `YTH`, `EM`, `NE`) expand to full names (`South East`, `London`, etc.); Scotland, Wales, and Northern Ireland use their nation name as their region. Approximate electorate weight is:

```python
max(1000, int(round(total / (turnout / 100.0))))
```

where `total` is votes cast and `turnout` is turnout percentage.

### 6. Project, simplify, and encode SVG geometry

[scripts/build-uk-district-data.py](../../scripts/build-uk-district-data.py) transforms WGS84 coordinates into SVG map units:

- **Equirectangular projection:** `x = lon * cos(mid_lat)`, `y = -lat`, where `mid_lat = (min_lat + max_lat) / 2`. Fitted uniformly to `1000 × 700` with `12.0` SVG-unit padding, centred, and rounded to 2 decimal places (`--coord-precision 2`, 0.01 SVG units) so 30× zoom does not expose coordinate stair-stepping.
- **Ring filtering:** Polygon/MultiPolygon rings with fewer than 4 points or projected shoelace area `< 0.04` (`--min-ring-area`) are dropped. If every ring of a feature would be dropped, its first ring is kept as a fallback.
- **Simplification:** Iterative Douglas-Peucker in projected SVG units with tolerance `0.12` (`--simplify-tolerance`). The 29 Dec 2026 rebuild switched from the ultra-generalised ONS BUC layer to ONS BGC and lowered tolerance from 0.6 to 0.12; median constituency vertices rose from 13 to 58, and London from ~6 to ~23.
- **Path encoding:** Each retained ring is concatenated as `M<x1> <y1>L<x2> <y2>...Z` (no spaces around `M`, `L`, `Z`).
- **Label anchor:** Arithmetic mean `[x, y]` of the vertices of the largest retained ring, rounded to 1 decimal place.

### 7. Build region groups and merge into `districts.json`

Districts are grouped into the 12 canonical regions (`REGION_ORDER`). Group `seats` are allocated across regions by largest-remainder proportional to summed electorate `weight`, totalling **100** (this is metadata for a possible future `district-pr` mode; FPTP ignores `group.seats` and always uses `districts.length = 650`).

Finally, `merge_countries` reads `--existing` (default [src/data/districts.json](../../src/data/districts.json)), replaces **only** `countries.UK` with `{ mapKind: "official", modes: ["national-pr", "district-fptp"], source, districts, groups }`, preserves all other countries (`BELGIUM`, `ISRAEL`, `SINGAPORE`) and top-level fields, and writes atomically via a `.tmp` file. It does **not** touch `public/data/countries.json` or `public/data/parties.json`.

## Current data summary

Figures measured directly from [src/data/districts.json](../../src/data/districts.json) (`10,930,187` bytes total including all countries) and [public/data/countries.json](../../public/data/countries.json):

- **Districts:** 650 single-member constituencies (`England` 543, `Scotland` 57, `Wales` 32, `Northern Ireland` 18), `mapKind: "official"`, `modes: ["national-pr", "district-fptp"]`.
- **Groups:** 12 regional groups covering all 650 districts; `group.seats` sum to 100 (metadata only).
- **Blocs:** 17 distinct bloc keys across UK districts, all matching `public/data/countries.json` `UK.blocs` (weights sum to `1.0000`). Every district's `blocs` sum to `1.0`.
- **Electorate weights:** sum `48,241,562` (min `21,237`, max `85,247`). Separate from the simulated electorate size `UK.pop = 70,029` (`scale = 1000`).
- **SVG paths:** `938,710` path bytes across `1,153` rings (`80` multi-ring districts), `68,061` vertices total, median `58` vertices per constituency (`8` minimum, `2,792` maximum) and London mean `23.2` vertices. Smallest: `Bethnal Green and Stepney` (`112` bytes, `8` vertices); largest: `Argyll, Bute and South Lochaber` (`38,611` bytes).

| Region group | Districts | Metadata PR seats |
| --- | ---: | ---: |
| South East | 91 | 14 |
| London | 75 | 12 |
| North West | 73 | 11 |
| East of England | 61 | 10 |
| South West | 58 | 9 |
| West Midlands | 57 | 9 |
| Scotland | 57 | 8 |
| Yorkshire and the Humber | 54 | 8 |
| East Midlands | 47 | 7 |
| Wales | 32 | 5 |
| North East | 27 | 4 |
| Northern Ireland | 18 | 3 |
| **Total** | **650** | **100** |

## Runtime integration

- [src/lib/gameEngine.ts](../../src/lib/gameEngine.ts): `assignVoterDistricts` assigns simulated voters to districts conditioned on bloc and district weight (`district.weight * localShare / max(0.01, nationalBlocWeight)`). During `conductPoll`, voters vote under a per-district allowed-candidate mask from `districtAllowsParty` ([src/lib/districts.ts](../../src/lib/districts.ts)), grouped by exact scope signature, and district votes are projected as `sum_b local_share[b] * group_votes[b][party] / group_members[b]`, scaled by `district.weight`.
- [src/lib/electoralSystems.ts](../../src/lib/electoralSystems.ts): `allocateDistrictSeats('district-fptp', ...)` applies tactical squeeze (`TACTICAL_GAP_FLOOR = 5`, `TACTICAL_GAP_SCALE = 15`, `TACTICAL_LOSS_RATE = 0.15`) transferring support from third-and-lower parties to the top two, awards 1 seat to the highest candidate per district, and returns `totalSeats = 650`.

## Calibration quality evidence

Two distinct measurements exist in `/tmp/opencode` artifacts—do not conflate them:

1. **Direct SLSQP matrix fit** (`/tmp/opencode/uk-calibration-fixed.json`, whose 650 district profiles match `src/data/districts.json` **650/650** and whose `countryBlocWeights` match `public/data/countries.json` `UK.blocs` exactly):
   - Mean absolute per-district share error: **0.222 pp** (median `0.038 pp`, p95 `1.220 pp`, max `3.342 pp`).
   - Nation mean abs errors: England `0.151 pp`, Wales `0.261 pp`, Scotland `0.561 pp`, Northern Ireland `1.229 pp`.
   - Winner agreement among modelled-party seats: **643 / 643 (100%)**.
   - The 7 unmodelled seats (`Ind.` 6, `Spkr` 1: Birmingham Perry Barr, Blackburn, Chorley, Dewsbury and Batley, Islington North, Leicester South, North Down) are awarded to modelled parties after share renormalisation: Labour `411 → 416`, Green Party `4 → 5`, Alliance `1 → 2`.

2. **Simulated engine FPTP runs** (recorded in `/tmp/opencode/agent_tuner_report.md` against the tuned model snapshot, 70,029 voters, with tactical squeeze active):
   - 10-run seat means track the 650-seat modelled baseline closely (e.g. Labour `416.3` [409–420] vs baseline `416`, Conservatives `122.1` [117–130] vs `121`, Liberal Democrats `71.4` [70–72] vs `72`, SNP `8.4` vs `9`, Sinn Féin `7.1` vs `7`, DUP `5.3` vs `5`, Reform UK `4.9` vs `5`, Green `5.0` vs `5`, Plaid Cymru `3.9` vs `4`, SDLP `2.0` vs `2`, Alliance `2.0` vs `2`, UUP `1.0` vs `1`, TUV `0.6` vs `1`).
   - Note that engine runs are stochastic and reflect the separate simulated electorate and tactical squeeze, so individual runs fluctuate on tight real 2024 margins.

## Reproducing and verifying

Run from `playground/` (Python 3.10+ stdlib for building; `numpy` + `scipy` required for calibration; Node + local `esbuild` for verification):

```bash
# 1. Calibrate profiles only (writes JSON report; default lambda=0.001)
python3 scripts/calibrate-uk-districts.py --output /tmp/opencode/uk-calibration.json

# 2. Build into a scratch file without touching bundled data
python3 scripts/build-uk-district-data.py \
  --calibration /tmp/opencode/uk-calibration.json \
  --output /tmp/opencode/districts-uk.json

# 3. Rebuild bundled src/data/districts.json UK entry in place (re-runs calibration)
python3 scripts/build-uk-district-data.py

#    Optional flags: --refresh (re-download ONS GeoJSON), --geojson PATH,
#    --calibration-out PATH, --matrix PATH, --model PATH, --lambda FLOAT,
#    --width 1000, --height 700, --padding 12, --simplify-tolerance 0.12,
#    --min-ring-area 0.04, --coord-precision 2, --pretty

# 4. Validate schemas, bloc references, scopes, and group coverage
npm run validate:data

# 5. Run standalone UK FPTP engine simulation check (default --runs 3, max 25)
node scripts/verify-uk-districts.mjs --runs 5
```

## Limitations and maintenance notes

- **Ecological bloc model:** District results derive from local bloc mixtures times nation/scope-group bloc vote intentions, not individual candidates, local campaigning, incumbency, or by-elections. Tactical squeeze further shifts close multi-party seats.
- **Unmodelled winners (7 seats):** Six Independents and the Speaker are excluded from the game roster, causing renormalised baseline shifts of Labour +5, Green +1, and Alliance +1.
- **Do not hand-edit generated entries:** Change the model, support matrix, or results reference, rerun the scripts, and re-verify.
- **Upstream GeoJSON drift:** Passing `--refresh` re-queries the live ONS FeatureServer; upstream revisions could alter ring counts, coordinates, or field values relative to the cached copy.
- **Matrix generator not committed:** Rebuilding `scripts/data/uk-2024-matrix.json` after changing party platforms or bloc definitions currently relies on an uncommitted probe script (see `/tmp/opencode/uk_matrix_probe.ts` for reference).
- **Simplified game geometry:** Paths are projected and Douglas-Peucker-simplified outlines of the ONS Generalised Clipped (BGC) boundaries for display, not legal GIS boundary data; `verify-uk-districts.mjs` guards minimum vertex/median/London detail and path bytes so the map cannot silently collapse back to ultra-generalised boxes.
- **Observed doc/code discrepancies:**
  - `docs/uk-districts.md` states the calibrator pulls toward the country model's prior, whereas `calibrate-uk-districts.py` uses an explicit hardcoded `CONFIG["prior_weights"]` dictionary (which differs from the checked-in `public/data/countries.json` `UK.blocs` weights—e.g. `middle_britons` prior `0.20` vs `0.0973` in `countries.json`, `labour_heartlands` prior `0.184` vs `0.2553`). `countries.json` (`--model`) is only consulted as a fallback when a bloc is missing from `prior_weights`.
  - `merge_countries` serialises with `ensure_ascii=False`, so regenerating directly over `src/data/districts.json` unescapes non-ASCII characters in unrelated countries (e.g. Belgium's `Li\u00e8ge` → `Liège`). That accounts for the 15-byte raw-file difference between `/tmp/opencode/uk-districts-fixed.json` and the current `src/data/districts.json`.
  - `/tmp/opencode/uk-calibration-final.json` (mean abs error `0.215 pp`) does *not* match the checked-in district profiles (only `29/650` exact matches); `/tmp/opencode/uk-calibration-fixed.json` (`0.222 pp`) is the artifact that matches all `650/650` profiles and `countries.json` `UK.blocs`.
  - Group `seats` sum to 100 as unused metadata; do not add `"district-pr"` to `countries.UK.modes` without recalibrating group seats.
