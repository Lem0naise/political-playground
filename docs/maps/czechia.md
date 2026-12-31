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

`countries.CZECHIA` in `src/data/districts.json` offers **`district-pr`** and **`national-pr`** only (no FPTP or block modes), with `mapKind: "admin"`, 14 districts, 14 one-region seat groups, **200 seats** and a **101-seat** strict majority. The separate standalone **Presidential election** campaign type is also supported over the same 14 region paths (see [Presidential election mode](#presidential-election-mode)).

- **Allocation approximation:** each group uses `allocation: "d-hondt"` with the official 2025 regional seat entitlement. **D'Hondt is not the current Czech law** — since 2021 the real system is the two-scrutiny Imperiali quota described above, and D'Hondt was abolished by Pl. ÚS 44/17. The game's existing `district-pr` mode has no Imperiali/quota two-scrutiny option, and this branch deliberately keeps engine changes out of scope, so D'Hondt per region is used as the closest available highest-averages approximation (and matches the task's engine constraint). Party seat totals from the game model therefore are not a replay of the 2025 Imperiali result.
- **Thresholds approximation:** config carries `thresholds: { party: 5, coalition: 8 }`. Lists marked `coalition: true` are tested at 8%; unmarked lists at 5%. The real **11%** bar for three-or-more-party coalitions cannot be represented because the game's coalition flag is binary (`coalition?: boolean`), and the statutory threshold **fallback** (4/7/10 then one point lower) and the two-member vs three-member distinction are not modelled. The shipped Czechia roster has no `coalition` flags, so its default lists use the 5% party threshold. In the real 2025 election SPOLU was a three-party coalition and was tested at 11% (it passed with 23.36%); the game roster labels its leader's list as the Civic Democratic Party rather than a coalition.
- **Fixed seat table:** the game fixes the official 2025 regional entitlement in `groups[].seats`. Real law recalculates the regional distribution after each election.
- **Open lists not modelled:** the game allocates seats to parties, not candidates; preferential votes and the 5% personal preference threshold are not simulated.
- **District/bloc projection:** like other district-PR countries, the game projects local votes from each region's bloc profile and current per-bloc support; it does not replay historical results.

## Presidential election mode

Law and administration checked **26 December 2026**. The President of the Czech Republic is elected directly in a **two-round national popular vote** under the Constitution of the Czech Republic (Arts. 54–58) and Act No. 275/2012 Sb. on the Election of the President of the Republic, as amended (consolidated text effective 26 June 2026, including Acts No. 88/2024 Sb., 268/2024 Sb., 269/2024 Sb. and 108/2026 Sb.).

### Current law and sources

- **Direct election, term and eligibility.** Constitution Art. 54(2) provides for direct election in a national popular vote. Art. 55 sets a five-year term beginning on the day the oath of office is administered. Art. 57(1) makes any citizen eligible for election to the Senate eligible to be President (Czech citizenship, age 40 and voting rights under Art. 19(2)); Art. 57(2) limits any person to two consecutive terms. Direct election was introduced by Constitutional Act No. 71/2012 Sb. and first used in January 2013. Voting age is 18 (Art. 56(6); Act No. 275/2012 Sb. § 4), with polling on Friday 14:00–22:00 and Saturday 8:00–14:00, including abroad; correspondence voting from abroad was introduced by Act No. 268/2024 Sb. (election administration §§ 57a–57b).
- **One nationwide electoral district.** Act No. 275/2012 Sb. provides that the territory of the Czech Republic forms a **single electoral district** for the presidential election. The 14 regions are not electoral districts and elect no presidential electors.
- **First round and majority rule.** Under Art. 56(2) and Act No. 275/2012 Sb. § 54, the candidate who receives **more than half of all valid votes cast by eligible voters who voted** is elected in the first round. Blank and invalid ballots are excluded; there is no turnout threshold. A candidate at exactly 50% is not elected, and the **top two** first-round candidates advance to a **second round held 14 days after the start of the first round** (§ 56). If more than one candidate ties for first place, all tied first-place candidates advance; if candidates tie for second place, the first-place candidate and all tied second-place candidates advance (§ 56(2); Constitution Art. 56(2)). If an advancing candidate becomes ineligible or waives the candidature before the second round, the next-highest first-round candidate replaces them, and the second round is held even with only one candidate (§ 56(3); Constitution Art. 56(4)).
- **Second round.** The candidate with the highest number of valid votes in the second round is elected (Constitution Art. 56(3)). If two or more candidates tie for the highest number of valid votes, the President is not elected and a new election is announced within 10 days.
- **Nomination.** Constitution Art. 56(5) and Act No. 275/2012 Sb. § 21(1): a candidate list may be filed by at least **20 Deputies**, at least **10 Senators**, or by a citizen aged at least 18 whose nomination is supported by a **petition signed by at least 50,000 citizens** eligible to vote for President. Candidate lists are filed with the Ministry of Interior; registration disputes and election validity are reviewed by the Supreme Administrative Court. Act No. 269/2024 Sb. provides for electronic petitions (effective 1 January 2026), while the electronic petition tool and candidate-list registry introduced by Act No. 108/2026 Sb. first apply to elections held after 31 December 2027, so they will first apply to the 2028 presidential election.
- **Timing and next election.** Constitution Art. 56(7): the election is held within the last 60 days of the incumbent President's term, but no later than 30 days before the term ends (or within 90 days if the office becomes vacant). Art. 56(8): the President of the Senate announces the election at least 90 days before polling (the President of the Chamber of Deputies if the Senate presidency is vacant). Petr Pavel took the oath on 9 March 2023, so his term ends in March 2028. With Friday–Saturday voting and a second round 14 days after the start of the first, the constitutional windows allow a first round on **14–15 January 2028** (runoff 28–29 January) or **21–22 January 2028** (runoff 4–5 February), to be announced by the Senate President by 16 or 23 October 2027. As of 26 December 2026 the exact date had not been officially announced.
- **Result reporting units.** The Czech Statistical Office receives results from all polling districts, including special districts and polling abroad, and compiles the nationwide result under Act No. 275/2012 Sb. § 53. Official open-data results are published nationwide and as territorial breakdowns by the **14 kraje** (NUTS 3 regions), okresy, municipalities and abroad/continents/states. Those regional figures report how the single nationwide vote was cast locally; they do not aggregate into a separate college or decide the result.
- **Sources:** Constitution of the Czech Republic, Arts. 54–61 (Prague Castle official English text: <https://www.hrad.cz/en/president-of-the-cr/current-president-of-the-cr/presidential-powers>; e-Sbírka Czech text: <https://e-sbirka.gov.cz/sb/1993/1?zalozka=text>); Act No. 275/2012 Sb. current consolidated text effective 26 June 2026, especially §§ 4, 21, 53–56 (<https://e-sbirka.gov.cz/sb/2012/275?zalozka=text>); Act No. 88/2024 Sb. on election administration (<https://e-sbirka.gov.cz/sb/2024/88?zalozka=text>); Ministry of Interior, *Volba prezidenta republiky* (<https://mv.gov.cz/volby-referenda/volba-prezidenta-republiky-2>); Czech Statistical Office, *Legislativa a metody přepočtu – Volba prezidenta republiky* (<https://csu.gov.cz/legislativa-a-metody-prepoctu-volba-prezidenta-republiky>); ČSÚ 2023 presidential open data and results (<https://volby.gov.cz/opendata/prez2023/prez2023odata.htm>, <https://volby.gov.cz/pls/prez2023/pe2?xjazyk=CZ>); ODIHR Election Expert Team Final Report, Czech Republic Presidential Election 13–14 and 27–28 January 2023 (<https://odihr.osce.org/sites/default/files/f/documents/2/0/545815.pdf>). The two candidate weekends above are computed from the constitutional/statutory deadlines and summarised by České volby, *Kdy budou prezidentské volby* (18 October 2026, <https://www.ceske-volby.cz/2026/10/18/prezidentske-volby-termin>) and *Jak funguje přímá volba prezidenta* (2 October 2026, <https://www.ceske-volby.cz/2026/10/02/volba-prezidenta>); they are not an official announcement.

### How the game models it

1. **Setup:** choose Czechia → **Presidential election** → choose a party. Each party’s leader stands as the presidential candidate; the bundled Czechia roster was expanded to eight parties on 31 December 2026: ODS (leader Martin Kupka), ANO 2011, Pirate Party (Zdeněk Hřib), STAN, SPD, Motoristé sobě, KDU-ČSL and TOP 09. Setup summary copy reads **Two-round national vote**. The country explainer states that all voters across Czechia choose one candidate in a **single nationwide electoral district**, that more than **50% of valid votes** wins in round one, that otherwise the top two advance to a second round **14 days later**, and that the **14 regions** on the map show regional projections only and do not elect the President.
2. **First round:** at the final poll, a candidate with strictly more than 50% of the vote wins immediately (`system: "two-round"`, `runoff: false`, no second round). Exactly 50% is not enough and advances to a runoff.
3. **Runoff:** if no candidate exceeds 50%, the top two advance to a contained runoff simulated directly from the actual electorate’s preferences between the two finalists using the same voting model and data. There is no separate second-round campaign week. The runoff records `runoff: true`, `finalistIds`, a second-round candidate table, a 14-region breakdown and, when available, first-round-to-runoff voter transfer flows.
4. **Campaign Desk and results:** the stage shows the national first-round vote-share bar with the 50% threshold, first place, your candidate, estimated turnout, the top-two runoff pairing and a live **Regional projection** map/list over the 14 regions. The dedicated two-round results screen shows the winner, candidate tables, turnout, advancement status, a 14-region results map/selector and candidate region highlights. Declaration Night hides the winner/totals until the reveal settles and declares all 14 regions from widest lead to closest; selecting the **Second round** tab starts the runoff reveal, with live runoff vote bars growing from 0% as regions report. Skip/Esc, Replay, round tabs and reduced-motion behaviour follow the shared framework.
5. **Withdrawals and saves:** the shared presidential withdrawal framework applies (AI pressure/withdrawal below 5%, optional endorsement, player withdrawal from the Party tab, at least two candidates remain). Presidential saves force the national ballot (`national-pr`), clear parliamentary district results, preserve the 14-region breakdowns, withdrawals/endorsements and `system: "two-round"`; legacy Czechia presidential saves without a system default to `two-round`.

### Map and projection units

`countries.CZECHIA` in [`src/data/districts.json`](../../src/data/districts.json) sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "region", many: "regions" }`. The 14 districts are already the 13 *kraje* plus Prague (`praha`, `stredocesky`, …, `moravskoslezsky`), so no new geometry is added: each region path is its own presidential unit and each unit label is the official region name.

- `presidentialRegionWeights('CZECHIA')` weights the 14 regions by their share of the **8,253,316 official 2025 registered voters** already stored on the district records. These weights are the game’s existing regional population proxy, not a separate presidential electorate.
- Regional projection uses each region’s local voter-bloc profile (derived from 2025 Chamber party votes) and the poll’s per-bloc support. Every region’s shares sum to 100%, and the population-weighted regional average is anchored to the national vote shares that actually elect the President.
- `presidentialMapUnits(config, breakdown)` returns all 14 regions, the results map/selector exposes them, and `buildPresidentialRevealPlan(config, breakdown)` produces a 14-step Declaration Night reveal over the same paths. `scripts/build-czechia-district-data.py` emits and asserts `presidentialUnit`/`presidentialUnitLabels`, so rebuilding the country map preserves the presidential configuration.

### Limitations

- **Party leaders stand as candidates.** The game models each party as one leader; it does not model the statutory candidate eligibility rules (Czech citizenship, age 40, Senate eligibility), the nomination routes (20 Deputies, 10 Senators or 50,000 citizen signatures), petition verification, electronic petitions, registration review by the Ministry of Interior/Supreme Administrative Court, or the two-consecutive-term limit. There is no separate President/Vice-President ticket (the Czech President has no Vice-President in office).
- **No replay of 2023.** The game does not reproduce the January 2023 result or its candidates (Petr Pavel, Andrej Babiš, Danuše Nerudová and others); it uses its existing five Czechia parties/blocs. The regional profiles are a documented 2025 Chamber party-vote heuristic, not presidential polling or official 2023 regional results.
- **Tie and replacement rules not modelled.** The game’s ordinary first-round >50% and top-two runoff rule is implemented, but statutory tie cases (multiple tied first-place or second-place candidates advancing; a tied second round causing a new election within 10 days), replacement of a finalist who becomes ineligible or withdraws after the first round, and a second round held with only one candidate are not simulated. Deterministic sorting uses votes, then candidate ID. Withdrawals are only the shared first-round campaign framework.
- **Valid ballots only.** All simulated votes count as valid votes; blank/invalid ballots, the 18-year voting-age boundary between rounds, polling-hour/outside-country mechanics and the correspondence-voting procedure are not modelled. The runoff is resolved at the final first-round result with no separate second-round campaign, polling weeks, events or policy announcements.
- **Regions are a reporting layer not an electoral college.** The 14-region map/projection/Declaration Night reveal is a local analytical projection built from existing district bloc profiles and 2025 registered-voter weights; it neither mirrors official 2023 regional results nor creates regional electors or constituencies. Foreign/abroad votes included in the ČSÚ weights and official reporting are not modelled separately.
- **Standalone campaign.** Presidential campaigns do not chain into a parliamentary term, and parliamentary coalition, snap-election, merger/split and caretaker mechanics remain disabled. Geometry is the 2021 geoBoundaries CZE ADM1 administrative region layer (`mapKind: "admin"`), not a separate electoral-boundary file.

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

- **Verifier:** `scripts/verify-czechia-districts.mjs` (esbuild-bundled TypeScript harness, run directly) checks 14 districts/14 groups, the official 2025 seat table and total 200, weights/blocs/labels/paths, source licence and approximation notes, north-up/west-left orientation (Prague central-west vs Moravia east, north-west vs south), the official 2025 two-scrutiny Imperiali reference, D'Hondt fixtures per region against an independent reference, inclusive 5%/8% boundaries, 4.9%/7.9% exclusions, coalition metadata, national-not-regional threshold behaviour, the zero-vote guard, mandate helpers/majority boundary, Atlas model (14 units, 200 seats, 101 majority), save round-trip/corruption handling, and the presidential two-round mode over the 14 regions (14-region weights/projection, >50% first-round win, exact-50% runoff, seeded runoff/transfers, 14-step Declaration Night reveal and presidential save round-trip/legacy default). Run with:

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
