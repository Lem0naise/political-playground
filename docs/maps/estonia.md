# Estonia Riigikogu map

The bundled `ESTONIA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **101-seat Riigikogu** elected in **12 multi-member electoral districts** (*valimisringkonnad*) under the Riigikogu Election Act (§§ 6, 7 and 62). The next parliamentary election is on **7 March 2027**; the most recent completed election was on **5 March 2023**. The map is built by [`scripts/build-estonia-district-data.py`](../../scripts/build-estonia-district-data.py) from official EHAK administrative geometry and the committed reference snapshot [`scripts/data/estonia-riigikogu-2027.json`](../../scripts/data/estonia-riigikogu-2027.json), and is checked by [`scripts/verify-estonia-districts.mjs`](../../scripts/verify-estonia-districts.mjs).

## Current law and election calendar (checked 29 December 2026)

- **Chamber and districts:** the Riigikogu has **101 members** elected in **12 multi-member districts** listed in Riigikogu Election Act § 6. The districts are: (1) Tallinn's Haabersti, Põhja-Tallinn and Kristiine city districts; (2) Tallinn's Kesklinn, Lasnamäe and Pirita; (3) Tallinn's Mustamäe and Nõmme; (4) Harju County excluding Tallinn plus Rapla County; (5) Hiiu, Lääne and Saare counties; (6) Lääne-Viru County; (7) Ida-Viru County; (8) Järva and Viljandi counties; (9) Jõgeva County and Tartu County excluding Tartu city; (10) Tartu city; (11) Võru, Valga and Põlva counties; and (12) Pärnu County. A **51-seat** strict majority is required to govern alone.
- **Apportionment:** before each election the National Electoral Committee (*Vabariigi Valimiskomisjon*, VVK) divides the total number of voters by 101, divides each district's voter count by that quota, gives each district the integer part, and distributes remaining mandates by the **largest-remainder rule** (§ 7). The voter counts are taken from the population register on the first day of the month in which elections are declared. For the **7 March 2027** election, declared on 30 November 2026, VVK used the **1 November 2026** register: **982,878 voters** in total, comprising **890,887** domestic voters and **91,991** voters abroad assigned to districts. VVK decision nr 109 of **3 December 2026** fixes the 2027 distribution below; the builder reproduces it from the official district voter counts. Compared with 2023, district 8 (Järva and Viljandi) loses one seat (7 → 6) and district 9 (Jõgeva and Tartu excluding Tartu city) gains one (7 → 8); all other districts are unchanged.
- **Voting and candidate seats:** each voter casts one vote for a candidate in their district. A candidate who receives at least the district's **simple quota** (*lihtkvoot*, valid votes in the district divided by the district's seats) is elected with a **personal mandate**, whatever their party's national result. The ballot is open-list: voters choose a person, and candidates are ranked by personal votes for district seats (minimum 10% of the simple quota) and by each party's national list for compensation seats (minimum 5% of the district quota).
- **District mandates (§ 62(3)):** only parties whose candidates receive **at least 5% of the valid votes nationwide** participate. A party's district votes are totalled, and it receives one mandate for each full simple quota in the district. It receives **one additional mandate when the remainder is at least 75% of the simple quota**, including a party whose total district votes are between 75% and 100% of the quota. Personal mandates count towards the party's district total; in the game's party-level model they are included in the party's district-seat entitlement. In 2023, nine personal mandates were won; **75 district/personal mandates** were distributed in the districts.
- **Compensation mandates (§ 62(4)–(5)):** mandates not distributed in the districts are shared nationally among the parties above the 5% threshold by the **modified D’Hondt** method with divisors **1, 2^0.9, 3^0.9, 4^0.9, …**, skipping one leading divisor for each district mandate the party already won. In 2023 this allocated **26 compensation mandates**.
- **Legal sources:** [Riigikogu Election Act § 6–7](https://www.riigiteataja.ee/en/eli/501102024002) (consolidated text in force 1 October 2024); [VVK decision nr 109, 3 December 2026](https://www.riigiteataja.ee/akt/304122026003) and [VVK announcement](https://www.valimised.ee/et/vabariigi-valimiskomisjon-jaotas-riigikogu-valimiste-mandaadid-0); [Valimised.ee explanation of result ascertainment](https://valimised.ee/en/estonian-elections-nutshell/ascertaining-results/ascertaining-election-results-riigikogu-elections); [Ministry of the Interior voter counts by district, 1 November 2026](https://www.siseministeerium.ee/sites/default/files/documents/2026-11/Riigikogu%20valijate%20arv%201.11.2026%20seisuga%20%28maakondades%20Tartu%20ja%20Tallinna%20linnas%20v%C3%A4lisriikides%29_0.pdf). The § 62 text was also cross-checked against the English consolidation of the 2020 Act (RT V, 2020, 2; [Legislator](https://legislator.ch/en/sources/law/ee/514122020002/paragrahv_62/62-ascertaining-of-election-results-riigikogu-election-act)).

### Official 2027 apportionment and weights

| No | ID | District (official English / Estonian) | 2027 seats | 2023 seats | Voters 1 Nov 2026 | 2023 voters in list | 2023 valid votes |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | `tallinn-1` | Tallinn Haabersti, Põhja-Tallinn and Kristiine / Tallinna Haabersti, Põhja-Tallinna ja Kristiine linnaosa | 10 | 10 | 100,325 | 95,660 | 61,610 |
| 2 | `tallinn-2` | Tallinn Kesklinn, Lasnamäe and Pirita / Tallinna Kesklinna, Lasnamäe ja Pirita linnaosa | 13 | 13 | 126,216 | 121,703 | 74,813 |
| 3 | `tallinn-3` | Tallinn Mustamäe and Nõmme / Tallinna Mustamäe ja Nõmme linnaosa | 8 | 8 | 74,618 | 74,270 | 51,084 |
| 4 | `harju-rapla` | Harju and Rapla (excluding Tallinn) / Harju- (v.a Tallinn) ja Raplamaa | 16 | 16 | 159,824 | 151,230 | 105,586 |
| 5 | `hiiu-laane-saare` | Hiiu, Lääne and Saare / Hiiu-, Lääne- ja Saaremaa | 6 | 6 | 54,942 | 54,833 | 35,856 |
| 6 | `laane-viru` | Lääne-Viru / Lääne-Virumaa | 5 | 5 | 46,110 | 46,777 | 28,277 |
| 7 | `ida-viru` | Ida-Viru / Ida-Virumaa | 6 | 6 | 64,135 | 63,897 | 29,542 |
| 8 | `jarva-viljandi` | Järva and Viljandi / Järva- ja Viljandimaa | 6 | 7 | 62,362 | 64,186 | 39,297 |
| 9 | `jogeva-tartu` | Jõgeva and Tartu (excluding Tartu city) / Jõgeva- ja Tartumaa (v.a Tartu linn) | 8 | 7 | 74,914 | 72,900 | 46,891 |
| 10 | `tartu-linn` | Tartu city / Tartu linn | 8 | 8 | 74,702 | 73,456 | 49,068 |
| 11 | `voru-valga-polva` | Võru, Valga and Põlva / Võru-, Valga- ja Põlvamaa | 8 | 8 | 74,165 | 76,214 | 44,403 |
| 12 | `parnu` | Pärnu / Pärnumaa | 7 | 7 | 70,565 | 71,003 | 43,872 |
| **Total** | | | **101** | **101** | **982,878** | **966,129** | **610,299** |

The map's district `weight` is the official **1 November 2026 voter count** by district (982,878 total), the same register used for the 2027 apportionment. The 2023 voter and valid-vote columns are official 2023 figures from the Valimised.ee open-data XML (`VOTING_RESULT_IN_COUNTIES.xml` / `RESULTS.xml`) and are retained in the reference snapshot for provenance and profile derivation.

## The Estonian allocation engine

`countries.ESTONIA` configures the dedicated `estonian` rules block (`totalSeats: 101`, `thresholdPercent: 5`, `districtQuotaRemainderPercent: 75`, `divisorExponent: 0.9`) rather than the generic highest-averages or leveling blocks. [`allocateEstonianDistrictPrSeats`](../../src/lib/electoralSystems.ts) implements the party-level rules in `allocateDistrictSeats`:

1. Parties with at least 5% of all valid votes nationwide qualify (exactly 5.00% is in; 4.99% is out). If every party is below the threshold, positive-vote parties fill the chamber defensively, matching the other engine modes.
2. Each district group uses its apportioned `seats` as the simple-quota divisor: quota = valid district votes / apportioned seats. Each qualifying party wins `floor(party votes / quota)` district seats, plus one if the remainder is at least **75%** of the quota. At party level, personal mandates are included in this district total.
3. The compensation pool is `101 − district seats won`. It is allocated sequentially to qualifying parties by the highest `national votes / divisor` value, where the divisor for a party's next seat is `(district seats + compensation seats + 1)^0.9` (with divisor 1 for the first divisor). Thus parties that already won district seats skip the corresponding leading divisors.
4. The result records `constituencySeatsByParty` (district/personal mandates), `compensationSeatsByParty` (national compensation mandates) and `seatsByParty` (their sum = 101). Groups hold only the district mandates won in each district; compensation mandates are a national list tier, not assigned to district polygons.
5. Ties use deterministic vote-then-party-ID ordering rather than the statutory drawing of lots / list-position tie-break.

The verifier reproduces the **official 5 March 2023 result exactly** — 75 district/personal seats (including the 9 personal mandates) plus 26 compensation seats, every district–party cell and every national party total — using the 2023 apportionment (district 8 and 9 at 7 seats each) and the official 2023 district party votes plus independent votes in the district quota denominator. With the 2027 apportionment, the same 2023 votes still fill a 101-seat chamber. The engine also checks the exact 5% threshold boundary and the exact 75% quota-remainder boundary.

### Official 5 March 2023 result (XV Riigikogu)

Reference: [Valimised.ee open data RK_2023 `RESULTS.xml`](https://opendata.valimised.ee/api/RK_2023/RESULTS.xml) and [`VOTING_RESULT_IN_COUNTIES.xml`](https://opendata.valimised.ee/api/RK_2023/VOTING_RESULT_IN_COUNTIES.xml) (CC BY 4.0). Turnout was 613,801 of 966,129 registered voters (63.5%); 610,299 valid votes were cast. The 2027 reference snapshot stores the nine registered party lists plus independent totals and the official district-level seats.

| Code | Party | Votes 2023 | Share | District + personal seats | Compensation seats | Total seats |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| REF | Reform Party (*Eesti Reformierakond*) | 190,632 | 31.2% | 30 | 7 | **37** |
| EKRE | Conservative People's Party of Estonia (*Eesti Konservatiivne Rahvaerakond*) | 97,966 | 16.1% | 14 | 3 | **17** |
| KESK | Centre Party (*Eesti Keskerakond*) | 93,254 | 15.3% | 11 | 5 | **16** |
| EE200 | Estonia 200 (*Erakond Eesti 200*) | 81,329 | 13.3% | 10 | 4 | **14** |
| SDE | Social Democratic Party (*Sotsiaaldemokraatlik Erakond*) | 56,584 | 9.3% | 7 | 2 | **9** |
| IE | Isamaa (*ISAMAA Erakond*) | 50,118 | 8.2% | 3 | 5 | **8** |
| EÜVP | Estonian United Left Party (*Eestimaa Ühendatud Vasakpartei*) | 14,605 | 2.4% | 0 | 0 | 0 |
| PP | Parempoolsed (*Erakond Parempoolsed*) | 14,037 | 2.3% | 0 | 0 | 0 |
| ROH | Estonian Greens (*Erakond Eestimaa Rohelised*) | 5,886 | 1.0% | 0 | 0 | 0 |
| — | Independent candidates (all districts) | 5,888 | 1.0% | 0 | 0 | 0 |
| **Total** | | **610,299** | **100%** | **75** (incl. 9 personal) | **26** | **101** |

Independent votes matter to the district quota: in Ida-Viru, for example, 4,578 independent votes were part of the 29,542 valid district votes, so the 2023 quota was `29,542 / 6 = 4,923.6667`. The verifier includes an aggregate non-qualifying “independent/other” tally in the 2023 fixture solely so the district denominator reproduces the official result; no independent candidate is a playable party. The reference snapshot's per-district `officialDistrictSeats2023` gives the official party split of the 75 district/personal seats; the 9 personal mandates were won by individual candidates and are folded into their party's district total by the game engine.

## Geometry and provenance

- **Source:** official **EHAK** WFS from the Estonian Land and Space Board (*Maa- ja Ruumiamet*, Estonian Ministry of Climate), base endpoint `https://gsavalik.envir.ee/geoserver/ehak/ows` (service description and daily updates: [EHAK WFS metadata](https://metadata.geoportaal.ee/geonetwork/srv/api/records/1837eeed-febd-4e6d-8721-82eecc168351); download page [Haldus- ja asustusjaotus](https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus-p119.html); licence **Creative Commons Attribution 4.0 International**, attribution “Maa- ja Ruumiamet” with data-status date). The builder requests:
  - `ehak:omavalitsuste_piirid` as GeoJSON EPSG:4326 — the current **78 municipalities**;
  - `ehak:asustusyksuste_piirid` as GeoJSON EPSG:4326 with `CQL_FILTER=omavalitsus='Tallinn'` — Tallinn's **eight official city districts** (*linnaosad*: Haabersti, Põhja-Tallinn, Kristiine, Kesklinn, Lasnamäe, Pirita, Mustamäe, Nõmme), which are EHAK type `linnaosa` features.
  - Downloads are cached under `/tmp/opencode/geo/estonia/` and are not committed.
- **Dissolve by law:** all 77 non-Tallinn municipalities (Tallinn is replaced by its eight linnaosad) are assigned to districts using EHAK county codes and the statutory § 6 composition; Tartu city (`0793`) is separated from the rest of Tartu County, and Tallinn's linnaosad are assigned to districts 1–3 individually. The builder asserts that all 78 municipalities and all 8 linnaosad are present exactly once, that the linnaosa union matches the Tallinn municipality polygon (symmetric difference < 1e-5 of area; actual ~3e-11), and that the 12 dissolved district unions partition the country's municipal geometry. The resulting 85 source units dissolve to 12 districts.
- **Projection:** north-up equirectangular at Estonia's mid-latitude (`x = lon × cos(mid_lat)`, `y = −lat`), fitted into a 1000 × 700 SVG viewBox with 20-unit padding, simplified at 0.45 SVG units with topology preserved; polygon rings below 0.35 SVG square units are dropped except the largest part of each district. Labels are placed at the representative point of the largest kept polygon. Total path length is about 82k characters; Hiiumaa/Saaremaa/Lääne islands account for most of the detail. Estonia's islands are all retained in the main panel (no inset).
- **Honest `mapKind: "admin"`:** the district composition is the exact legal § 6 composition, but the polygons are official EHAK administrative/statistical geometry dissolved into districts, **not** an official VVK electoral-boundary geometry file. Coastal detail and small islands are simplified, so `mapKind` is `"admin"` and the source note / Atlas caption say boundaries are simplified administrative geometry.

## Local bloc profiles (documented heuristic)

The game's Estonia roster has **five parties** (Reform Party, EKRE, Centre Party, Social Democrats, Isamaa) and `public/data/countries.json` defines **five voter blocs**. Local `blocs` in `districts.json` are a **calibration heuristic**, not official demographics or a forecast. They are derived from the official 2023 district party votes of the **six parties that crossed the 5% threshold** (Reform, EKRE, Centre, Estonia 200, Social Democrats, Isamaa); the three sub-threshold parties (EÜVP, Parempoolsed, Greens) and independent votes are omitted and the mapped votes renormalised to 100% in each district. All five blocs remain positive in every district. The raw 2023 party votes for all nine lists, official district seats and the mapping matrix are stored in [`scripts/data/estonia-riigikogu-2027.json`](../../scripts/data/estonia-riigikogu-2027.json).

| 2023 list | `urban_liberals` | `national_conservatives` | `minority_integrationists` | `nordic_social_democrats` | `rural_traditionalists` |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reform Party (REF) | 0.80 | — | — | 0.20 | — |
| Estonia 200 (EE200) | 0.75 | — | — | 0.25 | — |
| Centre Party (KESK) | — | — | 0.55 | 0.20 | 0.25 |
| EKRE | — | 0.80 | — | — | 0.20 |
| Social Democrats (SDE) | 0.25 | — | — | 0.75 | — |
| Isamaa (IE) | 0.20 | 0.35 | — | — | 0.45 |

For each district, the profile is `normalise(Σ partyVotes2023 × weights)`, rounded to four decimals with the residual placed on the last bloc so the shares sum exactly to 1. The resulting geography reflects the 2023 map: `urban_liberals` peaks in Tartu city (49.4%) and Harju–Rapla (48.7%); `minority_integrationists` is highest in Ida-Viru (20.8%) and Tallinn's Kesklinn/Lasnamäe/Pirita district (17.3%); `national_conservatives` is strongest in Pärnu (25.2%) and Võru–Valga–Põlva (25.1%); `nordic_social_democrats` peaks in Tallinn's Haabersti/Põhja-Tallinn/Kristiine district (23.5%); and `rural_traditionalists` is highest in Ida-Viru (14.5%) and Lääne-Viru (14.4%). These are game-blocs averaged across real 2023 party votes, not official bloc membership. The existing `countries.ESTONIA` five-bloc weights, leader-name weights, roster, places, names and events are preserved unchanged; the game roster does not add Eesti 200 (which won 14 seats in 2023) or the minor lists as separate playable parties.

## District election mode

`countries.ESTONIA` in `src/data/districts.json` has:

- `modes: ["district-pr", "national-pr"]` — no FPTP mode.
- One group per district (12 groups), each with one `districtIds` entry, `seats` from the official 2027 apportionment, and no group `allocation`/`threshold` override (the `estonian` block owns the quota + modified D'Hondt rules).
- `estonian: { totalSeats: 101, thresholdPercent: 5, districtQuotaRemainderPercent: 75, divisorExponent: 0.9, tierLabels: { first: "District", second: "Compensation" } }`.
- `modeInfo["district-pr"]` label **Riigikogu — quota districts + modified D’Hondt compensation**, description explaining the 12 valimisringkonnad, 5% threshold, simple quota + 75% remainder rule, modified D'Hondt compensation and 51-seat majority, and summary `101 seats · 12 valimisringkonnad · 5% threshold · simple quota + 75% rule · modified D’Hondt compensation`.
- `unitWords.district` = **valimisringkond / valimisringkonnad / Valimisringkonnad** for the Atlas and search UI.
- Atlas tier breakdown labels **District / Compensation**; the seat-allocation table shows each district's apportioned seats and district mandates won plus a national compensation-mandates row. Declaration Night reveals the 12 district waves and then a final national compensation wave so all 101 seats are declared. Saves round-trip the result and reject inconsistent chamber, group, district or compensation totals.

## Limitations and approximations

- **Party-level simulation, not candidate-level open lists.** Estonia's ballot is personal: voters choose a candidate, personal mandates go to candidates reaching the district quota, district mandates go to the party's most-voted candidates (10% quota floor), and compensation mandates follow each party's national list (5% quota floor). The game assigns seats to parties using aggregated party votes, folds personal mandates into the party's district-seat entitlement, and does not model candidate rankings, national-list order, list capacity, candidate thresholds, or the statutory list-position tie-break. This reproduces party seat totals (including the official 2023 result) but not which individual candidates are elected.
- **Below-threshold personal mandates and independents.** In law a candidate can win a personal mandate even if their party is below 5% or they are independent; the game has no candidate-level tier and no playable independents, so sub-threshold lists/independents are excluded from seats while (in the 2023 verifier fixture) their votes still count in the district quota denominator. The game's actual party tallies include all vote-getting candidates because every candidate stands for a party.
- **Theoretical district over-allocation edge case.** The 75% remainder rule and floors can in unusual multi-party configurations allocate more district mandates in a district than its apportioned seat count; the engine follows the § 62 formula literally and reduces the national compensation pool, keeping the chamber at 101 as long as total district seats do not exceed 101. Normal Estonian five-party game campaigns stay well inside that bound; no separate overhang cap is imposed.
- **2027 apportionment, 2023 results.** Seats use VVK decision nr 109 for 7 March 2027; weights use the official 1 November 2026 voter register from the 2027 apportionment; local profiles use the official 5 March 2023 election (the latest completed Riigikogu election as of December 2026). No 2027 result exists yet and none is claimed.
- **Map geometry is administrative, not an official VVK boundary layer.** The 12 districts are exact legal unions of EHAK municipalities and Tallinn linnaosad, but the polygons come from the official EHAK administrative layer and are simplified for display. Small islands and coastal detail are omitted or generalized, so polygons are visual/display geometry.
- **Municipal and electoral changes.** EHAK updates daily; a municipality merger or a statutory boundary change would require re-checking the composition mapping in the builder and refreshing the reference snapshot. A future election or legal amendment (including any change to the 5% threshold, 75% rule, divisors or district apportionment) would require regenerating the builder/reference/verifier.
- **Roster preserved.** The existing five-party game roster, country bloc weights, head of state/prime minister titles, names, places and events are unchanged; the local profiles use six real 2023 parties mapped onto the existing five game blocs, and the roster does not add Eesti 200 as a playable party.

## Regeneration and verification

```bash
python3 scripts/build-estonia-district-data.py
node scripts/verify-estonia-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The builder replaces only `countries.ESTONIA`, preserves every other country and top-level field, and writes `src/data/districts.json` atomically. Downloads are cached under `/tmp/opencode/geo/estonia/` and not committed; `scripts/data/estonia-riigikogu-2027.json` is the committed reference snapshot. The deterministic verifier checks the 12 districts/12 one-district groups, the official 2027 apportionment (voters and seats, reproduced by largest remainder), the 2027 changes at districts 8 and 9, weights, the 2023 seat and vote data, the bloc-profile derivation and geography patterns, map orientation/bounds/paths, the mode labels/summary/unit words, the official 2023 result district-by-district and party-by-party (75 district/personal incl. 9 personal + 26 compensation = 101), the exact 5% threshold and 75% quota boundaries, 2027-conversion determinism, zero-vote handling, mandate helpers/majority 51, save normalization round-trip/corruption rejection, the Atlas model/12 district level/tier breakdown/summary, and the Declaration Night plan (12 district waves + national compensation wave). The lead wires `verify-estonia-districts.mjs` into `npm run verify` and updates global map/verifier counters and the changelog after integration.
