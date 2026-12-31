# Norway Storting map

The bundled `NORWAY` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Storting** elected on 8 September 2025: **169 seats** — **150 district seats** across **19 valgdistrikter** plus **19 leveling seats** (*utjevningsmandater*), one per valgdistrikt. The map is built by [`scripts/build-norway-district-data.py`](../../scripts/build-norway-district-data.py) and checked by [`scripts/verify-norway-districts.mjs`](../../scripts/verify-norway-districts.mjs).

## Electoral rules in force (checked 26 December 2026)

Sources: the [2023 Election Act (Valgloven, in force 1 May 2024)](https://lovdata.no/dokument/NL/lov/2023-06-16-62), the Constitution article 57–59, [Kommunal- og distriktsdepartementet's 2024 apportionment for the 2025 election](https://www.regjeringen.no/no/aktuelt/fordeling-av-mandatene-for-stortingsvalget-i-2025/id3040582/) (24 May 2024), Valgdirektoratet's [Parliamentary Elections](https://www.valgdirektoratet.no/en/elections2/elections-in-norway/elections-to-the-storting--parliamentary-elections/) overview and its [2025 leveling-seat report](https://www.valg.no/globalassets/dokumenter-2025/utjevningsmandater-2025.pdf).

- **Chamber:** 169 seats = 150 district seats + 19 leveling seats; one leveling seat in every valgdistrikt. A majority is **85**.
- **Constituencies:** 19 valgdistrikter based on the pre-2018 counties (not the 11 or 15 administrative counties of the 2020/2024 reforms). The 2025 apportionment moves Jevnaker from Buskerud to Akershus valgdistrikt; other 2020–2021 municipal transfers are reflected in the SSB correspondence used for the geometry.
- **Apportionment:** before each election the ministry calculates total seats per valgdistrikt from **population at 1 January 2024 + 1.8 × area in km²**, using Sainte-Laguë highest averages, with each valgdistrikt guaranteed at least 4 seats including its leveling seat. The resulting 2025 totals are 9–20 seats per valgdistrikt (19 leveling + 150 district seats = 169). The builder and verifier reproduce the official table from the population/area inputs (total population 5,550,203; area 323,808 km²).
- **District seats:** allocated inside each valgdistrikt by **modified Sainte-Laguë with first divisor 1.4** (then 3, 5, 7, …) with **no threshold**. A party below 4% may still win district seats.
- **Leveling seats:** only parties with at least **4% of the national vote** qualify. The national allocation distributes all 169 seats among qualifying parties with the same 1.4 divisor after setting aside district seats won by non-qualifying parties. If a qualifying party has won more district seats than its national entitlement, it keeps those district seats, is excluded from the leveling calculation, and the remaining national seats are recalculated among the other qualifying parties (Valgloven's repeat calculation).
- **Placement of leveling seats:** one per valgdistrikt. For every valgdistrikt and qualifying party with a leveling entitlement, the **weighted mandate quotient** is `mandate quotient ÷ (district votes / district seats)`, where `mandate quotient = votes / (1 + 2 × district seats won in that district)` for a party with district seats there, and the raw votes where it has none. The highest weighted quotients win the 19 leveling seats, at most one per valgdistrikt and no more than each party's entitlement; ties break by votes then party ID (lot in law).

The engine implements these rules in [`allocateLevelingDistrictPrSeats`](../../src/lib/electoralSystems.ts) through `CountryDistricts.leveling` and `DistrictGroup.firstDivisor`; other countries are unchanged. The verifier reproduces the official 2025 final result **exactly**: all 150 district seats, all 19 leveling seats, and every valgdistrikt's leveling-seat placement. In 2025 Labour (A, 53 district seats) and Progress (FRP, 47) overhung their national shares, Venstre (V, 3.69%) won 3 district seats below the threshold without leveling seats, and Høyre (H), KrF, MDG, Rødt, Sp and SV shared the 19 leveling seats.

## Apportionment, weights and 2025 result

Reference data: [`scripts/data/norway-valgdistrikter-2025.json`](../../scripts/data/norway-valgdistrikter-2025.json) (population/area 1 January 2024, district seats, official 2025 party votes for all lists, official district/final seats and leveling-seat winner per valgdistrikt, and the SSB municipality-to-valgdistrikt mapping).

| Valgdistrikt | Population (1 Jan 2024) | Area km² | District seats | Leveling seat 2025 | Total seats |
| --- | ---: | ---: | ---: | --- | ---: |
| Østfold | 312,152 | 4,004 | 8 | Rødt | 9 |
| Akershus | 728,803 | 5,895 | 19 | KrF | 20 |
| Oslo | 717,710 | 454 | 19 | Rødt | 20 |
| Hedmark | 202,048 | 27,398 | 6 | Høyre | 7 |
| Oppland | 174,256 | 24,675 | 5 | SV | 6 |
| Buskerud | 269,819 | 14,694 | 7 | SV | 8 |
| Vestfold | 256,432 | 2,168 | 6 | MDG | 7 |
| Telemark | 177,093 | 15,298 | 5 | KrF | 6 |
| Aust-Agder | 122,968 | 9,155 | 3 | KrF | 4 |
| Vest-Agder | 196,882 | 7,278 | 5 | SV | 6 |
| Rogaland | 499,417 | 9,377 | 13 | SV | 14 |
| Hordaland | 541,875 | 15,438 | 15 | Sp | 16 |
| Sogn og Fjordane | 109,424 | 18,433 | 3 | MDG | 4 |
| Møre og Romsdal | 270,624 | 14,356 | 7 | KrF | 8 |
| Sør-Trøndelag | 347,516 | 20,258 | 9 | Rødt | 10 |
| Nord-Trøndelag | 135,440 | 21,945 | 4 | MDG | 5 |
| Nordland | 243,081 | 38,155 | 8 | Rødt | 9 |
| Troms Romsa | 169,610 | 26,189 | 5 | Rødt | 6 |
| Finnmark Finnmárku | 75,053 | 48,638 | 3 | MDG | 4 |
| **Total** | **5,550,203** | **323,808** | **150** | **19** | **169** |

The 2025 official final national totals are A 53, FRP 47, H 24, Rødt 9, Sp 9, SV 9, MDG 8, KrF 7 and V 3 (169). District seats total 150 and leveling seats 19.

## Geometry and provenance

- **Source:** geoBoundaries `NOR ADM2` simplified GeoJSON (356 unique 2021 municipality names across 363 multi-part features, based on Kartverket illustration data, **CC0 1.0 Universal**), cached at `/tmp/opencode/geo/norway/nor-adm2.geojson` (not committed). Metadata: `https://www.geoboundaries.org/api/current/gbOpen/NOR/ADM2/`.
- **Dissolve:** municipality features are matched to the 19 valgdistrikter using Statistics Norway classification 543 (Election District) correspondence to municipalities (2022 correspondence for the 2021 municipality names, with **Jevnaker** moved to Akershus valgdistrikt for 2025). Spelling aliases between geoBoundaries and SSB (en-dash vs hyphen and a handful of bilingual names) are recorded in the committed mapping. The 2024 Haram split from Ålesund is not separate in the 2021 geometry; both are in Møre og Romsdal valgdistrikt, so no district boundary changes.
- **Projection:** north-up equirectangular at Norway's mid-latitude (`x = lon × cos(mid_lat)`, `y = −lat`), fitted into 1000 × 700 SVG with 16 unit padding, simplified at 0.38 px. Coastal islands and long fjord coasts produce the largest path set among the bundled maps (~139k path characters).
- **`mapKind: "admin"`:** valgdistrikter are unions of administrative municipalities, not an official Kartverket/Valgdirektoratet electoral boundary file. The source note, mapNote and Atlas caption say so.

## Local bloc profiles (heuristic)

Each valgdistrikt has a five-bloc share map summing to 1, derived from official 8 September 2025 valgdistrikt party votes with this documented mapping (minor parties omitted and mapped shares renormalised per valgdistrikt):

| Official 2025 party | Game bloc weights |
| --- | --- |
| Arbeiderpartiet (A) | `welfare_traditionalists` 1.0 |
| Senterpartiet (SP) | `regional_agrarians` 1.0 |
| Høyre (H) | `moderate_conservatives` 1.0 |
| Venstre (V) | `moderate_conservatives` 1.0 |
| Kristelig Folkeparti (KrF) | `moderate_conservatives` 0.5, `regional_agrarians` 0.3, `welfare_traditionalists` 0.2 |
| Fremskrittspartiet (FRP) | `right_wing_populists` 1.0 |
| SV, MDG, Rødt | `green_socialists` 1.0 |

These are game blocs, not a one-to-one party map: the game roster was expanded to nine parties (Labour, Conservative, Centre, Progress, Socialist Left, Red, Green, Christian Democrats and Liberals) matching the Storting parties on 31 December 2026. The profiles reflect the real 2025 geography (e.g. stronger right-wing populist share in Møre og Romsdal, Rogaland and Østfold; stronger green/socialist share in Oslo, Troms and Finnmark; stronger agrarian share in Sogn og Fjordane, Oppland and Hedmark), but they are not official demographics or a forecast.

## Limitations and approximations

- **Game party roster:** only the nine-party game roster contests the game election; the official 2025 169-seat result is reproduced in the verifier fixture using all 22 lists, not in live gameplay.
- **Closed lists and candidates:** the 2023 Election Act removed preferential voting and uses closed lists; the game models party seat totals only and does not elect individual candidates.
- **Apportionment weights:** population weights are the official 1 January 2024 figures used for the 2025 election; area enters the apportionment formula verified in the builder/verifier but is not stored per district in the game map.
- **Geometry:** Ålesund includes the 2024 Haram area (same valgdistrikt); 2017 county-style valgdistrikter are dissolved from 2021 municipality outlines, simplified, and marked `mapKind: "admin"`. The far-north bilingual names are rendered as `Troms Romsa` and `Finnmark Finnmárku` per Valgdirektoratet's 2025 result labels.
- **Tie-breaking:** deterministic votes-then-party-ID order instead of drawing lots.

## Regeneration and verification

```bash
python3 scripts/build-norway-district-data.py
node scripts/verify-norway-districts.mjs
npm run validate:data
npm run typecheck
npm run build
npm run verify
```

The builder replaces only `countries.NORWAY`, preserves every other country and top-level field, and writes `src/data/districts.json` atomically. Downloads are cached under `/tmp/opencode/geo/norway/` and not committed; `scripts/data/norway-valgdistrikter-2025.json` is the committed reference table. The verifier checks 19 valgdistrikter, 150 district + 19 leveling seats, the 2025 population/area apportionment formula, weights and bloc derivation, map orientation, modified Sainte-Laguë divisor 1.4, 4% threshold inclusion/exclusion, overhang exclusion, every official 2025 district/leveling placement and final seat, zero-vote handling, mandate helpers (majority 85), Atlas model and reveal plan, and save normalization/rejection.
