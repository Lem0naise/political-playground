# Czechia Chamber of Deputies map

Czechia elects all **200** members of the Chamber of Deputies (*Poslanecká sněmovna*) in **14 multi-member electoral regions** — the 13 *kraje* (regions) plus the capital city Prague — for a four-year term. This page records the legal system in force on 26 December 2026, the official 2025 data bundled in the game, the geometry and weights used by the map, and the approximations made because the game's engine only offers its existing electoral modes.

## Current law (checked 26 December 2026)

- **Seats and constituencies:** 200 deputies, proportional representation, 14 electoral regions corresponding to the self-governing regions and Prague (Act No. 247/1995 Sb. on elections to the Parliament, § 26 and § 48; Constitution Art. 18). Voters choose one regional party/coalition list and may give up to four preferential votes; a candidate with at least 5% of the list's regional preferential votes moves to the top (§ 50(6)).
- **Thresholds (§ 49):** **5%** for a single party or movement, **8%** for a two-member coalition, **11%** for a coalition of three or more parties/movements, measured nationwide on all valid votes. If fewer than two lists clear those bars, the thresholds drop to **4% / 7% / 10%**; if still fewer than two advance, they drop by one further percentage point once (3% / 6% / 9%). These rules were introduced by Act No. 189/2021 Sb. after Constitutional Court judgment **Pl. ÚS 44/17** (9 February 2021) and remained in force for the 3–4 October 2025 election. The current consolidated text (effective 26 June 2026, including Act No. 108/2026 Sb.) still prints § 49 with the 5% / 8% / 11% thresholds; the ODIHR final report on the 2025 election (1 July 2026) and the European Parliament factsheet also confirm them. No 2025 or 2026 amendment changed the thresholds or the electoral formula.
- **Seat apportionment across regions (§ 48):** seats are **not fixed in advance**; they are calculated after each election from valid votes. The Czech Statistical Office divides total valid votes nationwide by 200 and rounds the result to the nearest whole number (*republikové mandátové číslo*). Each region receives the integer part of `region valid votes / mandate number`; leftover seats go to the regions with the largest remainders (ties by lot).
- **Allocation within regions and nationwide (§§ 50–51) — two scrutinia, Imperiali quota:** this is **not D'Hondt**. The Constitutional Court struck the old regional D'Hondt method and coalition thresholds in Pl. ÚS 44/17; Act No. 189/2021 Sb. (effective 1 July 2021) restored a two-stage system:
  1. **First scrutiny (regional):** for each region, the votes for lists that passed the national threshold are divided by the region's seat entitlement **plus 2** (`Q = V / (S + 2)`), rounded to units. Each list wins `floor(votes / Q)` seats. If more seats were awarded than the region has, excess seats are removed from lists with the smallest remainders (ties by lower votes, then lot).
  2. **Second scrutiny (national):** each list carries forward its regional remainders (or all its votes in a region where it won no seat). The sum of all carried remainders is divided by the number of still-unfilled seats **plus 1**, rounded to units (*republikové volební číslo*). Lists win `floor(carried votes / quota)` seats, then remaining seats go to the largest remainders (ties by carried votes, then total votes, then lot). The 12 seats left after the 2025 first scrutiny were won in the second scrutiny (2 each by the six qualifying lists).

The 2025 official reference reproduced by the verifier from the committed regional data:

| Party / coalition | 2025 national share | First scrutiny | Second scrutiny | Total seats |
| --- | ---: | ---: | ---: | ---: |
| ANO 2011 | 34.51% | 78 | 2 | **80** |
| SPOLU (ODS, KDU-ČSL, TOP 09) | 23.36% | 50 | 2 | **52** |
| STAN (Starostové a nezávislí) | 11.23% | 20 | 2 | **22** |
| Česká pirátská strana | 8.97% | 16 | 2 | **18** |
| SPD | 7.78% | 13 | 2 | **15** |
| Motoristé sobě | 6.77% | 11 | 2 | **13** |
| Stačilo! | 4.30% | — | — | 0 |
| Others | 3.07% | — | — | 0 |
| **Total** | **100%** | **188** | **12** | **200** |

Turnout in 2025 was 68.95% (5,621,717 valid votes of 5,690,635 envelopes; 8,253,316 registered voters), with 28,109 as the § 48 national mandate number.

### Official 2025 regional apportionment (§ 48)

The bundled map uses the official apportionment from the 3–4 October 2025 election (`volby.gov.cz` `rozdel_mand.json`). Because real seats are recalculated from valid votes each election, the next election's apportionment will differ slightly with turnout and vote totals.

| Region (district ID) | Official 2025 seats | 2025 valid votes | 2025 registered voters (weight) |
| --- | ---: | ---: | ---: |
| Hlavní město Praha (`praha`) | 23 | 636,042 | 903,298 |
| Středočeský kraj (`stredocesky`) | 27 | 754,016 | 1,071,115 |
| Jihočeský kraj (`jihocesky`) | 12 | 348,347 | 507,836 |
| Plzeňský kraj (`plzensky`) | 11 | 302,986 | 448,999 |
| Karlovarský kraj (`karlovarsky`) | 5 | 135,439 | 225,900 |
| Ústecký kraj (`ustecky`) | 14 | 387,602 | 632,844 |
| Liberecký kraj (`liberecky`) | 8 | 230,132 | 342,507 |
| Královéhradecký kraj (`kralovehradecky`) | 11 | 301,924 | 432,748 |
| Pardubický kraj (`pardubicky`) | 10 | 285,378 | 404,088 |
| Kraj Vysočina (`vysocina`) | 10 | 287,922 | 400,975 |
| Jihomoravský kraj (`jihomoravsky`) | 24 | 667,622 | 963,958 |
| Olomoucký kraj (`olomoucky`) | 12 | 340,059 | 501,178 |
| Zlínský kraj (`zlinsky`) | 11 | 317,779 | 460,382 |
| Moravskoslezský kraj (`moravskoslezsky`) | 22 | 626,469 | 957,488 |
| **Total** | **200** | **5,621,717** | **8,253,316** |

The builder asserts that the § 48 formula (mandate number `round(5,621,717 / 200) = 28,109`, integer parts plus seven remainder seats) reproduces this table exactly. Foreign votes are included in the regional totals exactly as published by the Czech Statistical Office (postal/special polling stations abroad are assigned to four regions).

## What the game implements (and what it approximates)

`countries.CZECHIA` in `src/data/districts.json` offers **`district-pr`** and **`national-pr`** only (no FPTP or block modes), with `mapKind: "admin"`, 14 districts, 14 one-region seat groups, **200 seats** and a **101-seat** strict majority.

- **Allocation approximation:** each group uses `allocation: "d-hondt"` with the official 2025 regional seat entitlement. **D'Hondt is not the current Czech law** — since 2021 the real system is the two-scrutiny Imperiali quota described above, and D'Hondt was abolished by Pl. ÚS 44/17. The game's existing `district-pr` mode has no Imperiali/quota two-scrutiny option, and this branch deliberately keeps engine changes out of scope, so D'Hondt per region is used as the closest available highest-averages approximation (and matches the task's engine constraint). Party seat totals from the game model therefore are not a replay of the 2025 Imperiali result.
- **Thresholds approximation:** config carries `thresholds: { party: 5, coalition: 8 }`. Lists marked `coalition: true` are tested at 8%; unmarked lists at 5%. The real **11%** bar for three-or-more-party coalitions cannot be represented because the game's coalition flag is binary (`coalition?: boolean`), and the statutory threshold **fallback** (4/7/10 then one point lower) and the two-member vs three-member distinction are not modelled. The shipped Czechia roster has no `coalition` flags, so its default lists use the 5% party threshold. In the real 2025 election SPOLU was a three-party coalition and was tested at 11% (it passed with 23.36%); the game roster labels its leader's list as the Civic Democratic Party rather than a coalition.
- **Fixed seat table:** the game fixes the official 2025 regional entitlement in `groups[].seats`. Real law recalculates the regional distribution after each election.
- **Open lists not modelled:** the game allocates seats to parties, not candidates; preferential votes and the 5% personal preference threshold are not simulated.
- **District/bloc projection:** like other district-PR countries, the game projects local votes from each region's bloc profile and current per-bloc support; it does not replay historical results.

## Geometry and provenance

- **Source:** geoBoundaries **CZE ADM1** (`boundaryYear` 2021), from the Czech Office for Surveying, Cadastre and Land Registry (ČÚZK), **CC BY 4.0**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/CZE/ADM1/>; simplified geometry cached at `/tmp/opencode/geo/czechia/cze-adm1.geojson` (not committed).
- **Features:** 14 region polygons, matched by their ISO 3166-2 codes (`CZ-10`, `CZ-20`, … `CZ-80`, normalised to the snapshot's `CZ010` … `CZ080`). Display names are the official Czech region names (`Hlavní město Praha`, `Středočeský kraj`, …, `Moravskoslezský kraj`).
- **Projection:** equirectangular at 49.8°N, `x = lon × cos(49.8°)`, `y = -lat` (north-up in SVG), fitted to the shared 1000 × 700 viewBox with 24 units padding, Shapely simplification tolerance 0.35, exterior rings only. Labels are representative points of the largest kept polygon; all 14 region paths total ~103k characters.
- **`mapKind: "admin"`:** the geometry is the ČÚZK administrative region layer (via geoBoundaries), not a separate official electoral-boundary file, even though Czech law uses these 14 regions as the electoral constituencies.

## Weights and local bloc profiles

- **Weights:** official **registered voters** per region from the 2025 Chamber election XML (`vysledky.xml`, `KRAJ/UCAST/@ZAPSANI_VOLICI`), total **8,253,316**. Figures include registered voters abroad assigned to the four regions used for special polling stations, exactly as published.
- **Local blocs:** derived deterministically from the official 2025 regional party votes (`partyVotes` in `scripts/data/czechia-2025-chamber.json`) with this documented party-to-bloc heuristic over the five Czechia game blocs in `public/data/countries.json`:

| 2025 list (official KSTRANA code) | Game bloc |
| --- | --- |
| ANO 2011 (`22`) | `industrial_loyalists` |
| SPOLU — ODS, KDU-ČSL, TOP 09 (`11`) | `market_conservatives` |
| STAN (`23`) + Piráti (`16`) | `liberal_modernizers` |
| Motoristé sobě (`20`) | `pragmatic_motorists` |
| SPD (`6`) + Stačilo! (`25`) + PŘÍSAHA (`8`) + all other minor lists | `nationalist_sovereigntists` |

  Shares are normalised per region and rounded to four decimals so each region's five blocs sum to 1. The electorate-weighted national mix (industrial 34.5%, liberal 20.2%, market 23.4%, nationalist 15.1%, pragmatic 6.8%) closely mirrors the country's bloc weights (34 / 22 / 23 / 14 / 7), which were evidently calibrated to the 2025 result; the per-region profiles preserve real geography (e.g. Prague is strongly `liberal_modernizers`/`market_conservatives`, while Ústecký, Karlovarský and Moravskoslezský lean `industrial_loyalists`). This is a historical party-vote-to-bloc abstraction, **not** survey data, census demographics or a prediction, and the game model does not claim to reproduce the 2025 result.

## Reference snapshot, builder and verifier

- **Committed snapshot:** `scripts/data/czechia-2025-chamber.json` (~12.5 KB) records the ČSÚ/volby.gov.cz source URLs, national totals, all 14 regions with 2025 `seats`, `validVotes`, `registeredVoters`, full `partyVotes` by official code, party names, and the official 2025 first/second-scrutiny party totals.
- **Builder:** `scripts/build-czechia-district-data.py` fetches/caches the geoBoundaries CZE ADM1 layer, validates the 14-region / 200-seat table and § 48 apportionment from the snapshot, computes the bloc profiles, projects/simplifies geometry, and replaces **only** `countries.CZECHIA` in `src/data/districts.json` atomically (preserving all other countries and top-level fields). Re-run with:

  ```bash
  python3 scripts/build-czechia-district-data.py
  ```

- **Verifier:** `scripts/verify-czechia-districts.mjs` (esbuild-bundled TypeScript harness, run directly) checks 14 districts/14 groups, the official 2025 seat table and total 200, weights/blocs/labels/paths, source licence and approximation notes, north-up/west-left orientation (Prague central-west vs Moravia east, north-west vs south), the official 2025 two-scrutiny Imperiali reference, D'Hondt fixtures per region against an independent reference, inclusive 5%/8% boundaries, 4.9%/7.9% exclusions, coalition metadata, national-not-regional threshold behaviour, the zero-vote guard, mandate helpers/majority boundary, Atlas model (14 units, 200 seats, 101 majority) and save round-trip/corruption handling. Run with:

  ```bash
  node scripts/verify-czechia-districts.mjs
  npm run validate:data
  npm run typecheck
  npm run build
  ```

  Wiring the verifier into `package.json`/`npm run verify` and the shared docs is left to the lead per branch convention.

## Limitations

- D'Hondt per region is an engine approximation, not the constitutional two-scrutiny Imperiali quota in force; party results from the game are not official-result reconstructions.
- The 11% three-or-more-party coalition threshold, the 8%/11% distinction by coalition size, and the threshold fallback reduction are not modelled; `thresholds.coalition` is a single 8% value for lists flagged `coalition: true`.
- The bundled seat entitlement is the official 2025 § 48 apportionment and is fixed in game data; real law recalculates it from valid votes at each election.
- Open lists, preferential votes, the 5% preference threshold, candidate-level rules, postal-voting mechanics and coalition composition enforcement are not simulated.
- The geometry is the 2021 simplified ČÚZK administrative region layer via geoBoundaries (`mapKind: "admin"`), not an official ČSÚ/electoral boundary download; local blocs are a documented 2025 party-vote heuristic anchored to the game's five blocs.

## Sources and licences

- Act No. 247/1995 Sb. on elections to the Parliament, as amended (current consolidated text effective 26 June 2026, including Act No. 108/2026 Sb.), §§ 26, 48–51 (thresholds, § 48 regional apportionment, first and second scrutiny): <https://www.zakonyprolidi.cz/cs/1995-247> and <https://e-sbirka.gov.cz/sb/1995/247>.
- Constitutional Court judgment Pl. ÚS 44/17 of 9 February 2021 (striking D'Hondt and coalition thresholds; summary in English): <https://www.usoud.cz/en/decisions/judgment-case-no-pl-us-44-17-of-9-february-2021-constitutionality-of-the-electoral-act-equality-of-votes-equality-of-the-right-to-vote-and-equal-opportunities-for-parties-and-coalitions-standing-in-elections-legal-summary>.
- Czech Statistical Office / volby.gov.cz, 2025 Chamber of Deputies election (3–4 October 2025): results XML <https://volby.gov.cz/appdata/ps2025/odata/vysledky.xml>, seat apportionment and scrutiny data <https://volby.gov.cz/appdata/ps2025/vysled/rozdel_mand.json>, region list <https://volby.gov.cz/appdata/ps2025/navig/kraje.json>, results portal <https://volby.gov.cz/app/ps2025/cs/home>, methodology note <https://volby.gov.cz/opendata/ps2025/PS2025data20251005_json.zip> / <https://csu.gov.cz/legislativa-a-metody-prepoctu-volby-do-poslanecke-snemovny>. ČSÚ statistical data terms: <https://csu.gov.cz/podminky_pro_vyuzivani_a_dalsi_zverejnovani_statistickych_udaju_csu>.
- OSCE/ODIHR, *Czech Republic — Early Parliamentary Elections, 3–4 October 2025: Final Report* (1 July 2026), section V (electoral system): <https://odihr.osce.org/sites/default/files/documents/official_documents/2026/07/CZE%202025%20parliamentary_final%20report_01.07.2026.pdf>.
- geoBoundaries CZE ADM1 (Czech Office for Surveying, ČÚZK; CC BY 4.0), boundary year 2021: <https://www.geoboundaries.org/api/current/gbOpen/CZE/ADM1/>.
