# Finland Eduskunta electoral districts

Finland elects its 200-seat Parliament (Eduskunta) in **13 multi-member electoral districts** (*vaalipiirit*): 12 mainland districts and Åland. Each district allocates its apportioned seats by the **D’Hondt highest-averages method** with **no national or district vote threshold**; 101 seats form a majority. The next parliamentary election is scheduled for **18 April 2027**. This page records the law in force as of **26 December 2026**, the bundled geometry, weights, bloc-profile heuristic and regeneration steps.

## System and apportionment in force for 2027

- **Legal basis:** Vaalilaki (Election Act, 714/1998) section 5 divides the country into 13 electoral districts on the basis of the regions (*maakunnat*), with the exact municipality composition listed by Vaalit.fi (`Kuntien sijoittuminen vaalipiireihin 2027`, situation 1 January 2027). District boundaries did not change between 2022 and 2027; the last municipality moves were in 2021 (Heinävesi and Joroinen to Savo-Karjala, Iitti to Häme, Kuhmoinen to Pirkanmaa).
- **Apportionment:** For the 2027 election the Government confirmed the seat distribution by **Valtioneuvoston asetus 968/2026** (given 5 November 2026, in force 6 November 2026 – 30 April 2027; Ministry of Justice announcement 2 November 2026). The 199 mainland seats are divided among the 12 mainland districts in proportion to Finnish citizens residing there, while **Åland always elects one representative** (200 seats in total). The 2027 calculation uses the population situation on 31 October 2026. Compared with 2023, **Varsinais-Suomi gains one seat (17 → 18) and Häme loses one (14 → 13)**; all other districts are unchanged. The official table is embedded in the builder/verifier and in `scripts/data/finland-vaalipiirit-2027.json`.
- **Allocation method:** D’Hondt highest averages inside each district independently (Finland does not pool seats nationally). There is no legal threshold; even small parties can win a district seat where the district magnitude allows it. Åland’s single seat is allocated by the same highest-averages rule to the top list in Åland (with only one seat, the plurality list wins). The game models Åland as a single-seat `d-hondt` district group.
- **Why no 2027 results:** the election has not yet taken place (as of December 2026). Official 2023 district results are the most recent completed parliamentary results and are used only for the local bloc-profile heuristic.

### Official 2027 apportionment and weights

Weights are the official **2023 Eduskuntavaalit eligible-voter counts by electoral district** from the Ministry of Justice result service (`aoik_kokomaa.html`), total **4,540,437**. They are display/electorate weights, not the 31 October 2026 citizen counts used to compute the 2027 seat allocation; the seat counts themselves are fixed from decree 968/2026.

| Code | District | Official name | Seats 2027 | Seats 2023 | 2023 electors | Municipalities |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 01 | Helsinki | Helsingin vaalipiiri | 23 | 23 | 546,375 | 1 |
| 02 | Uusimaa | Uudenmaan vaalipiiri | 37 | 37 | 801,205 | 25 |
| 03 | Varsinais-Suomi | Varsinais-Suomen vaalipiiri | 18 | 17 | 398,903 | 27 |
| 04 | Satakunta | Satakunnan vaalipiiri | 8 | 8 | 176,653 | 16 |
| 05 | Åland | Ahvenanmaan maakunnan vaalipiiri | 1 | 1 | 28,236 | 16 |
| 06 | Häme | Hämeen vaalipiiri | 13 | 14 | 310,047 | 21 |
| 07 | Pirkanmaa | Pirkanmaan vaalipiiri | 20 | 20 | 437,155 | 23 |
| 08 | Southeast Finland | Kaakkois-Suomen vaalipiiri | 15 | 15 | 353,468 | 26 |
| 09 | Savo-Karelia | Savo-Karjalan vaalipiiri | 15 | 15 | 343,887 | 32 |
| 10 | Vaasa | Vaasan vaalipiiri | 16 | 16 | 365,027 | 40 |
| 11 | Central Finland | Keski-Suomen vaalipiiri | 10 | 10 | 226,335 | 22 |
| 12 | Oulu | Oulun vaalipiiri | 18 | 18 | 393,643 | 38 |
| 13 | Lapland | Lapin vaalipiiri | 6 | 6 | 159,503 | 21 |
| **Total** | | | **200** | **200** | **4,540,437** | **308** |

District geography follows the region structure except for two legal details: Helsinki is a separate district from the rest of Uusimaa, and three mainland electoral districts combine multiple regions: Häme = Kanta-Häme + Päijät-Häme; Southeast Finland = Kymenlaakso + South Karelia + South Savo; Savo-Karelia = North Savo + North Karelia. Vaasa combines Ostrobothnia, South Ostrobothnia and Central Ostrobothnia; Oulu combines North Ostrobothnia and Kainuu. The reference JSON lists all 308 municipalities by official code in each district.

## Map geometry and provenance

- **Source:** Statistics Finland open WFS `tilastointialueet` service, layers `tilastointialueet:kunta4500k_2026` (308 municipalities) and `tilastointialueet:vaalipiiri4500k_2026` (13 electoral districts), downloaded as GeoJSON in EPSG:3067 (ETRS-TM35FIN). These are Statistics Finland municipality-based statistical-unit boundaries generalized at 1:4,500,000 (CC BY 4.0). Exact WFS URL: `https://geo.stat.fi/geoserver/tilastointialueet/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=tilastointialueet:kunta4500k_2026&outputFormat=application/json` (and the same with `vaalipiiri4500k_2026`). Downloads are cached under `/tmp/opencode/geo/finland/` and are not committed.
- **Derivation:** [scripts/build-finland-district-data.py](../../scripts/build-finland-district-data.py) checks the 13-district / 200-seat apportionment, verifies that the official municipality composition covers all 308 municipalities exactly once, builds each district by dissolving its municipality polygons with `shapely.ops.unary_union`, and asserts that each dissolved union is identical (symmetric-difference area < 1e-6 of district area) to the corresponding Statistics Finland `vaalipiiri4500k_2026` feature. It then projects the EPSG:3067 metres north-up into the 1000 × 700 SVG viewBox (`x → x`, northing → `-y`, fit with 20-unit padding), simplifies geometry at 0.55 SVG units while preserving topology, keeps polygons at least 0.16 SVG square units (falling back to the largest part), and places each label at the representative point of the largest polygon. Åland is drawn at its true southwest location, not in an inset.
- **Honest map kind:** `mapKind: "admin"`. The district composition is legal, but the bundled polygons are Statistics Finland generalized municipality/statistical-area geometry rather than an official election-authority boundary file. No coastline/lake holes are preserved in the SVG paths, matching the other country maps. Total path length is about 20.8k characters.
- **Licence:** Creative Commons Attribution 4.0 International (Statistics Finland, https://stat.fi/fi/tietoa-meista/tutustu-tilastokeskukseen/lainsaadanto/kayttoehdot); official legal tables from Finlex and Vaalit.fi. Statistics Finland attribution: *Tilastokeskus / Statistics Finland*.

## District election mode

The `countries.FINLAND` entry in `src/data/districts.json` has:

- `modes: ["district-pr", "national-pr"]` — no FPTP mode.
- One group per district (13 groups), each with its own `districtIds` entry, `seats` from the 2027 table, and `allocation: "d-hondt"`. No per-group or national `threshold` is configured.
- `modeInfo["district-pr"]` label **Eduskunta — district D’Hondt**, description explaining the 13 vaalipiirit, 199 mainland seats + Åland’s 1, D’Hondt, no threshold and 101-seat majority, and summary `200 seats · 13 vaalipiirit · D’Hondt · no threshold · 2027 apportionment`.
- `ATLAS_UNIT_LABELS.FINLAND` in `src/lib/resultsAtlas.ts` uses **vaalipiiri / vaalipiirit** for the district unit.

## Local bloc profiles (documented approximation)

The game’s Finland roster has four parties (National Coalition, Social Democratic Party, Finns Party, We Are Left Alliance) but `public/data/countries.json` defines five voter blocs. The local `blocs` in `districts.json` are therefore a **calibration heuristic**, not official survey or election data. They use the **official 2023 Eduskuntavaalit party votes by electoral district** from the Ministry of Justice result service (`tulospalvelu.vaalit.fi/EKV-2023/fi/vptulos_01.html` … `vptulos_13.html`), covering the nine parties that won seats nationally in 2023 plus Åland’s four local lists. Minor lists (Liberaalipuolue, Vapauden liitto, Piraattipuolue, etc.) are omitted and the mapped votes renormalised to 100% in each district; all five blocs remain positive in every district. The raw 2023 party votes and all 308 municipalities are stored in [scripts/data/finland-vaalipiirit-2027.json](../../scripts/data/finland-vaalipiirit-2027.json).

The fixed party-to-bloc weight matrix is:

| 2023 list | helsinki_progressives | security_first_conservatives | welfare_loyalists | rural_traditionalists | nordic_industrial_workers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kokoomus (National Coalition) | 0.15 | 0.85 | — | — | — |
| SDP | — | — | 0.80 | — | 0.20 |
| Perussuomalaiset (Finns Party) | — | 0.50 | — | 0.50 | — |
| Keskusta (Centre) | — | — | 0.15 | 0.85 | — |
| Vihreät (Greens) | 0.80 | — | 0.20 | — | — |
| Vasemmistoliitto (Left Alliance) | 0.30 | — | 0.35 | — | 0.35 |
| RKP (Swedish People’s Party) | 0.25 | 0.35 | 0.15 | 0.25 | — |
| KD (Christian Democrats) | — | 0.55 | — | 0.45 | — |
| Liike Nyt (Movement Now) | 0.15 | 0.60 | — | 0.10 | 0.15 |
| Åland: För Åland | 0.12 | 0.20 | 0.10 | 0.50 | 0.08 |
| Åland: Hållbart Initiativ | 0.70 | 0.05 | 0.15 | 0.05 | 0.05 |
| Åland: Obunden Samling | 0.05 | 0.55 | 0.05 | 0.30 | 0.05 |
| Åland: Välfärd och jämlikhet | 0.10 | 0.05 | 0.60 | 0.05 | 0.20 |

Each mainland district’s starting profile is `normalise(Σ party_votes × weights)`. Åland’s starting profile is built from its four local lists with the documented broad-orientation mapping above. That raw party-vote mapping produces an electorate-weighted national mix of roughly **12.7% `helsinki_progressives`, 33.9% `security_first_conservatives`, 22.8% `welfare_loyalists`, 23.6% `rural_traditionalists` and 7.0% `nordic_industrial_workers`**, which is far from the FINLAND country model’s shipped bloc weights (**22 / 25 / 20 / 18 / 15**). Because district projection multiplies each district’s local bloc share by the live per-bloc party support and the electorate is assigned to districts conditioned on these same profiles, such a mismatch systematically skews district map support away from the national poll (for example overstating `security_first_conservatives`- and `rural_traditionalists`-linked parties and understating `nordic_industrial_workers`-linked parties).

The builder therefore applies **iterative proportional fitting (IPF)** to the five bloc columns — the same national-mix calibration approach used for Taiwan — multiplying each bloc by a common factor and renormalising each district to sum to 1 until the 2023-elector-weighted national average matches the FINLAND country bloc weights exactly (to four-decimal rounding). This preserves each district’s relative local tendencies (for example Helsinki has the largest `helsinki_progressives` share and Åland the largest `rural_traditionalists` share) while keeping district projections nationally consistent. The final profiles are rounded to four decimals with the residual placed on the last bloc so the shares sum to 1. They remain a documented heuristic abstraction and do not reproduce the 2023 election result or predict 2027.

### Limitations

- **Not a historical replay or poll:** the party-to-bloc matrix is a game abstraction; the four-party game roster and game ideology axes do not match Finland’s nine parliamentary parties, Åland’s local party system is collapsed into the same five blocs, and the IPF calibration targets the game’s shipped country bloc weights rather than observed voter demographics.
- **2027 apportionment, 2023 weights/results:** seats follow decree 968/2026 for 18 April 2027, while weights are official 2023 electorate counts and local profiles use 2023 votes. No 2027 election result exists yet and none is claimed.
- **Simplified geometry:** generalized 1:4.5M Statistics Finland statistical boundaries, not official election-authority boundary lines; small islands and lake holes are omitted, so polygons are visual/display geometry only.
- **Party-level simulation:** like other district-PR countries, Finland uses the game’s projected district votes (bloc-derived support) and party lists; ballot-level candidate preference voting, electoral alliances (*vaaliliitot*), and Åland’s distinct party-list system are not modelled. There is no national threshold, as under Finnish law.
- **Municipal mergers:** boundaries and the 2027 composition are pinned to the 1 January 2027 municipality list (308 municipalities). Future mergers or a redistricting law would require updating the reference JSON and rebuilding. The 2027 election remains scheduled for 18 April 2027 as of December 2026; check Finlex/vaalit.fi for any later amendments.

## Regeneration and verification

From the repository root:

```bash
python3 scripts/build-finland-district-data.py
node scripts/verify-finland-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The builder replaces only `countries.FINLAND` in `src/data/districts.json` and writes atomically (temporary file then rename), preserving every other country and top-level field. The deterministic verifier checks 13 districts/13 single-district D’Hondt groups, the official 2027 seat table (total 200, majority 101), official 2023 elector weights, bloc IDs/sums, electorate-weighted national bloc mix against `public/data/countries.json`, geography patterns, mode labels/copy and unit words, source/licence attribution, north-up/west-left orientation, D’Hondt per-district allocation against an independent reference, the no-threshold 2.9% fixture, Åland’s single-seat group, zero-vote guards, mandate helpers, Atlas output and save normalization round-trip/corruption rejection. The lead wires `verify-finland-districts.mjs` into `npm run verify` alongside the shared documentation indexes.
