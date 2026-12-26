# Portugal Assembly of the Republic map

The `PORTUGAL` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Assembly of the Republic (Assembleia da República)** as of **26 December 2026**: **230 deputies elected in 22 multi-member constituencies** — the 18 mainland administrative districts, the Azores, Madeira, Europe and Rest of World (official Portuguese: *Europa* and *Fora da Europa*). Each constituency allocates its apportioned seats by the **D’Hondt highest-averages method** with **no legal threshold**; **116 seats** form a strict majority.

## Law and current apportionment

- **Electoral law:** Lei n.º 14/79, de 16 de maio (*Lei Eleitoral da Assembleia da República*), arts. 12–16, as amended. Article 12 defines the 22 constituencies (mainland districts matching administrative districts, one each for Azores and Madeira, and two emigration constituencies: Europe and the rest of the world including Macao). Article 13 fixes **230 deputies**: **226 domestic seats** distributed among the 20 domestic constituencies proportionally to registered electors by D’Hondt, plus **2 deputies each** for Europe and Rest of World. Article 16 applies D’Hondt per constituency with no vote threshold.
- **Latest amendment checked:** Lei Orgânica n.º 2/2026, de 23 de julho, only extended local-radio election airtime; it did not change constituencies, seats or the seat formula. Bills to introduce a national compensation circle or reduce the number of constituencies (for example PL 33/XVII/1.ª and PL 19/XVII/1.ª) had not been enacted as of 26 December 2026, so the existing 22-constituency system remains in force. Portugal uses a closed-list party/coalition model; the game simulates parties rather than candidate lists or preference votes.
- **Official apportionment:** **CNE Mapa Oficial n.º 1/2025** (*Diário da República*, 1.ª série, n.º 58, 24 March 2025), for the 18 May 2025 election, based on the electoral roll of **20 March 2025** supplied by the Ministry of Internal Administration. No Assembly election occurred in 2026; the next regular election is due by October 2029. This is the latest official apportionment in force. Its 20 domestic elector weights reproduce the official 226-seat table **exactly** when D’Hondt is applied to them; the builder and verifier assert this formula.
- **Official results:** **CNE Mapa Oficial n.º 2-A/2025** (*Diário da República*, 1.ª série, n.º 104-A, 31 May 2025, with *Declaração de Retificação* n.º 31/2025/1 of 8 July 2025) supplies the 18 May 2025 valid votes by constituency. In the Azores the AD-backed list was `PPD/PSD.CDS-PP.PPM` (PSD/CDS/PPM); elsewhere it was `PPD/PSD.CDS-PP` (AD – Coligação PSD/CDS). The reference file records them together as `ad`, matching the 91 seats won by the AD-backed lists (88 mainland/islands/abroad `PPD/PSD.CDS-PP` + 3 Azores `PPD/PSD.CDS-PP.PPM`).

## Data and sources

- **Geometry:** geoBoundaries `PRT ADM1` (boundary ID `PRT-ADM1-24955722`, boundary year 2016, source **DG Territory / SNIG**, licence **Open Data Commons Open Database License (ODbL) 1.0**), simplified GeoJSON at `https://www.geoboundaries.org/api/current/gbOpen/PRT/ADM1/`. Cached at `/tmp/opencode/geo/portugal/prt-adm1-simplified.geojson` (not committed). The source has 20 features keyed cleanly by `shapeISO`: `PT-01`–`PT-18` for the mainland districts plus `PT-20` Azores and `PT-30` Madeira. (`shapeName` in this file contains double-encoded UTF-8, so the builder matches by `shapeISO` and uses its own display names.) The map is `mapKind: "admin"` because it uses the administrative district/region layer rather than an official electoral-boundary file; for the mainland districts, Azores and Madeira the legal constituencies coincide with these areas under art. 12.
- **Elector weights:** official registered electors at 20 March 2025 from Mapa Oficial n.º 1/2025, total **10,850,615** (9,266,116 domestic + 947,984 Europe + 636,515 Rest of World). The later election-night “inscritos” table in Mapa Oficial n.º 2-A/2025 has slightly different final roll figures (10,848,816); the apportionment map's 20 March weights are used so weights and seats come from one official table.
- **Reference snapshot:** committed at [`scripts/data/portugal-2025-results.json`](../../scripts/data/portugal-2025-results.json) with the 22 constituencies, official seats, electors, valid votes (VVE), AD/PS/CH/IL votes and sources. Not bundled at runtime.
- **Licences:** geometry ODbL 1.0 (geoBoundaries/DG Territory); apportionment and election results are official Portuguese public acts from the CNE and *Diário da República*.

## Seat and elector table (CNE Mapa Oficial n.º 1/2025)

| Constituency | Region | Registered electors (20 Mar 2025) | Deputies |
| --- | --- | ---: | ---: |
| Lisbon (*Lisboa*) | Mainland | 1,913,096 | 48 |
| Porto | Mainland | 1,591,445 | 40 |
| Braga | Mainland | 782,401 | 19 |
| Setúbal | Mainland | 754,775 | 19 |
| Aveiro | Mainland | 642,080 | 16 |
| Leiria | Mainland | 412,030 | 10 |
| Faro | Mainland | 383,980 | 9 |
| Santarém | Mainland | 377,452 | 9 |
| Coimbra | Mainland | 370,800 | 9 |
| Viseu | Mainland | 334,060 | 8 |
| Madeira | Madeira | 255,796 | 6 |
| Viana do Castelo | Mainland | 232,603 | 5 |
| Azores (*Açores*) | Azores | 230,305 | 5 |
| Vila Real | Mainland | 206,902 | 5 |
| Castelo Branco | Mainland | 162,590 | 4 |
| Guarda | Mainland | 139,520 | 3 |
| Bragança | Mainland | 132,779 | 3 |
| Évora | Mainland | 132,631 | 3 |
| Beja | Mainland | 118,328 | 3 |
| Portalegre | Mainland | 92,543 | 2 |
| Europe (*Europa*) | Europe | 947,984 | 2 |
| Rest of World (*Fora da Europa*) | Rest of World | 636,515 | 2 |
| **Total** | | **10,850,615** | **230** |

The 226 domestic seats are the D’Hondt outcome of the 20 domestic elector weights above; Europe and Rest of World elect 2 deputies each by statute.

## Map layout and derivation

- The 18 mainland districts are projected equirectangularly at 39.5°N with `x = lon × cos(39.5°)` and **`y = −lat`** (north up; west left), fitted into the left panel (box 30,20–510,680, 24 px padding), simplified with Shapely at 0.38 SVG units, and drawn as `M…L…Z` paths with representative-point labels. Tiny detached slivers under 0.0005 deg² are dropped.
- **Azores and Madeira** use their real geoBoundaries polygons in enlarged north-up insets on the right: Azores in `540,32–970,222`, Madeira in `540,238–800,488`. Both use the same equirectangular projection fitted to their own boxes at tolerance 0.16; tiny rocks below 0.00025 deg² are dropped (this removes Madeira's far-south Selvagens rocks so the main island fills its inset).
- **Europe and Rest of World** are **clearly labelled schematic, non-geographic inset tiles** (rectangles at `540,528–965,598` and `540,612–965,682`), following the overseas-tile precedent for Italy/France. They carry no false geography; the source note says so.
- Mainland map orientation is asserted in the verifier (e.g. Viana do Castelo above Faro, Lisbon left of Bragança). Inset geography is not asserted for orientation.
- `district.region` groups the districts into five Atlas aggregates: **Mainland** (18 districts, 215 seats), **Azores** (5), **Madeira** (6), **Europe** (2) and **Rest of World** (2); `district.nation` is `Portugal`. Seat groups are 22 one-constituency `allocation: "d-hondt"` groups with no threshold, totalling 230 seats. The game offers `district-pr` as **Assembly of the Republic (D’Hondt)** alongside `national-pr`; no FPTP mode is offered.

## Local bloc heuristic (official votes, approximate mapping)

Each district's five `blocs` shares are computed from the official 18 May 2025 valid constituency votes and the exact five bloc IDs in `public/data/countries.json`:

| 2025 official list | Game bloc |
| --- | --- |
| PS (Socialist Party) | `urban_socialists` |
| AD (`PPD/PSD.CDS-PP`, or `PPD/PSD.CDS-PP.PPM` in Azores) | `conservative_traditionalists` |
| CH (Chega) | `anti_establishment_nationalists` |
| IL (Liberal Initiative) | `liberal_reformists` |
| All remaining lists (BE, CDU/PCP-PEV, LIVRE, PAN, JPP, ADN and minor lists) | `radical_progressives` (residual) |

The five mapped shares are renormalised to sum to 1 and rounded to four decimals (last bloc absorbs rounding). National 2025 valid votes used: AD-backed lists 2,008,488; PS 1,442,546; CH 1,438,554; IL 338,974; residual other 830,759; total valid 6,059,321. This is a party-vote-to-bloc aggregation, **not** census/survey data, candidate-level geography, or a forecast. Folding all other lists into one residual bloc is a simplification: the game has a five-party roster (PSD, PS, Chega, IL, Left Bloc), whereas the real ballot had 21 lists. For illustration, applying D’Hondt per constituency to those five pooled blocs in the verifier yields PS 57 / AD bloc 84 / Chega bloc 55 / IL 8 / residual 26; the real 2025 multiparty result was AD-backed lists 91 / PS 58 / Chega 60 / IL 9 / other parties 12. The game therefore has plausible district geography but does not reproduce the official 2025 multiparty seat totals.

## Limitations and approximations

- **Administrative geometry:** real district/region polygons from geoBoundaries, not a certified electoral-boundary file; `mapKind: "admin"`. Azores and Madeira are enlarged insets; the two emigration constituencies are schematic tiles with no geographic boundary.
- **Party-level model:** closed lists, candidate order, preference votes, coalitions beyond the game roster, and the real AD/PSD/CDS-PPM coalition structure are not modelled; the game's five parties contest each constituency.
- **Apportionment date:** uses the latest official CNE apportionment (2025 election map). The CNE publishes a fresh map 55–60 days before each election; a future election after demographic/roll changes could shift a seat, and any enacted national-compensation-circle reform would need a new engine mode/config. Re-check CNE before updating.
- **Real 2025 results vs game blocs:** minor parties are pooled into the residual bloc and the game's generic party support drives live results, not the 2025 result. Overseas elector weight is large relative to its fixed 4 seats (the 2025 apportionment map itself assigns 2+2 seats regardless of the 14.6% overseas electorate share); no reform proposal is simulated.
- **No threshold:** Portugal has no legal threshold; small constituencies produce a high effective threshold naturally through D’Hondt district magnitude (2–48 seats). The game implements D’Hondt with no additional group or national threshold.

## Regeneration and verification

```bash
python3 scripts/build-portugal-district-data.py
node scripts/verify-portugal-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

- `scripts/build-portugal-district-data.py` (Python 3.10+, `shapely`) fetches/caches the geoBoundaries PRT ADM1 simplified file under `/tmp/opencode/geo/portugal/`, validates the reference totals and statutory D’Hondt apportionment, replaces **only** `countries.PORTUGAL` in `src/data/districts.json`, preserves every other country/top-level field, and writes atomically via a temp file. Change names, boxes, tolerances or copy in the builder rather than editing generated geometry by hand.
- `scripts/verify-portugal-districts.mjs` (esbuild-bundled TypeScript harness, run directly) asserts 22 constituencies / 22 single-district groups, 230 seats and majority 116, the official 2025 apportionment (including D’Hondt on the 20 domestic elector weights), official elector weights, five valid blocs derived from the 2025 results, SVG paths/labels, north-up/west-left mainland orientation, D’Hondt fixtures for all 22 groups against an independent reference, D’Hondt vs Sainte-Laguë, zero-vote guards, mandate helpers, 5-region Atlas totals (Mainland 215, Azores 5, Madeira 6, Europe 2, Rest of World 2), and save normalization round-trip/corruption rejection. Wiring the verifier into `package.json` `verify:districts` is left to the integration lead.
