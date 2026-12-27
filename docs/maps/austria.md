# Austria Bundesländer presidential map

Austria offers the standalone **Presidential election** campaign type (`PRESIDENTIAL_COUNTRIES` includes `AUSTRIA`, system `two-round`). This page records the law checked on **27 December 2026**, the official election data used for weights and local bloc heuristics, the geometry provenance, and everything the game deliberately does not model.

Austria has no separate parliamentary district mode in the game. `countries.AUSTRIA` in [`src/data/districts.json`](../../src/data/districts.json) offers only the generic `national-pr` parliamentary mode; its nine Bundesländer map layer exists for the presidential campaign's projection, results map, highlights and Declaration Night. The nine states are also real legal units of presidential election administration: under **Bundespräsidentenwahlgesetz 1971 (BPräsWG) § 3(1)**, the federal territory is divided into nine *Landeswahlkreise*, each Bundesland forming one. The share projections are still game-model projections from local bloc composition, not official presidential returns or polling.

## Current law and sources (checked 27 December 2026)

- **Direct election and suffrage.** **Bundes-Verfassungsgesetz (B-VG) Art. 60(1)**: the Federal President (*Bundespräsident*) is elected by the federal people (*Bundesvolk*) on the basis of **equal, direct, personal, free and secret suffrage** of the men and women entitled to vote for the National Council; Art. 26(5)–(7) apply mutatis mutandis. If only one candidate stands, the election is held as a referendum. Active voting age for the National Council (and therefore the presidential election, BPräsWG § 4) is 16.
- **First-round majority and second ballot.** **B-VG Art. 60(2)**: elected is the candidate who receives **more than half of all valid votes**. If no candidate has such a majority, a **second ballot** (*zweiter Wahlgang*) is held at which valid votes may be cast only for the two candidates who received the most votes in the first ballot. **BPräsWG § 17** repeats the >50% rule for the first ballot (and the yes/no majority for a sole candidate), and **§ 18** sets the second ballot for the **fourth Sunday after the first ballot** (or the fifth Sunday if the first ballot was not held on a Sunday), between the two top candidates (*engere Wahl*).
- **Term and re-election limit.** **B-VG Art. 60(5)**: the office lasts **six years**; re-election for the immediately following term is permitted **only once**, i.e. at most two consecutive six-year terms. **BPräsWG § 6(2)** states the same one-immediate-re-election rule. Art. 60(6) allows removal by referendum under the stated conditions.
- **Eligibility and nomination.** **B-VG Art. 60(3)** and **BPräsWG § 6(1)**: a candidate must be eligible for the National Council and have completed age **35** on election day. **BPräsWG § 7(1)** requires a nomination to be filed with the federal electoral authority by 17:00 on the **37th day before election day**, accompanied by **6,000 support declarations** (*Unterstützungserklärungen*, including the special forms for voters abroad); § 7(2)–(6) sets identity, personal appearance and confirmation rules. Independents may be nominated by voters; there is no party-only nomination or separate running mate on the ballot.
- **Administration and result.** **BPräsWG § 1** requires the Federal Government to issue the election writ setting a Sunday or public holiday as election day; **§ 3(1)** creates the nine Landeswahlkreise; **§§ 15 and 19–22** cover state and federal result proclamation, the ordering of a narrower second ballot and legal challenge. A tied first-round top-two boundary is decided by lot (**§ 18**); a tied second ballot is repeated until a majority emerges (**§ 20(3)**).
- **2022 precedent and next election.** The most recent presidential election was **9 October 2022**. Alexander Van der Bellen was re-elected in the first round with **2,299,590 votes (56.7% of 4,056,729 valid votes)**; Walter Rosenkranz (FPÖ-backed) came second with 717,097 (17.7%), followed by Dominik Wlazny 337,010 (8.3%), Tassilo Wallentin 327,214 (8.1%), Gerald Grosz 225,942 (5.6%), Michael Brunner 85,465 (2.1%) and Heinrich Staudinger 64,411 (1.6%). There were 6,363,336 registered voters and turnout was 65.2% (BMI final result). Van der Bellen's second term began on **26 January 2023** and runs until **26 January 2029**; he cannot stand for an immediate third term. The next regular presidential election is therefore expected in **2028**; the exact election day is set by federal government ordinance and had not been fixed in the sources checked on 27 December 2026.
- **Sources:** RIS consolidated B-VG, Fassung vom 27.12.2026 (`https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000138`, Art. 60); RIS consolidated BPräsWG 1971, Fassung vom 27.12.2026 (`https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000494`, §§ 1, 3, 4, 6, 7, 17–22); BMI *Bundespräsidentenwahlen* (`https://www.bmi.gv.at/412/Bundespraesidentenwahlen/start.html`) and BMI *Bundespräsidentenwahl 2022* final result table (`https://www.bmi.gv.at/412/Bundespraesidentenwahlen/Bundespraesidentenwahl_2022`); BMI/OTS final declaration of 17 October 2022 (`https://www.ots.at/presseaussendung/OTS_20221017_OTS0132/bundespraesidentenwahl-2022-endgueltiges-ergebnis`).

## Map geometry and provenance

- **Source:** geoBoundaries **AUT ADM1** (9 features), metadata `boundaryName` Austria, `boundaryCanonical` Bundesländer, `boundaryYear` 2017, `boundarySource` geoBoundaries / Federal Office for Metrology and Survey (*Bundesamt für Eich- und Vermessungswesen*, BEV), `boundaryLicense` **Creative Commons Attribution-ShareAlike 2.0**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM1/>. The builder uses the snapshot's simplified GeoJSON and caches it under `/tmp/opencode/geo/austria/aut-adm1.geojson` (not committed).
- **Features and display names:** the nine states keep their official German names: Burgenland, Kärnten, Niederösterreich, Oberösterreich, Salzburg, Steiermark, Tirol, Vorarlberg, Wien. Stable ASCII district IDs are `burgenland`, `kaernten`, `niederoesterreich`, `oberoesterreich`, `salzburg`, `steiermark`, `tirol`, `vorarlberg`, `wien`, in the official Landeswahlkreis order (1–9).
- **Projection and simplification:** north-up equirectangular at **47.7°N** (`x = lon × cos(47.7°)`, `y = −lat`), fitted to the shared **1000 × 700** SVG viewBox with 24 units padding; Shapely simplification tolerance **0.35** with topology preservation; exterior rings only (no holes), polygons below 0.15 SVG square units dropped unless none remain; each label is the representative point of the largest kept polygon. Total path length is about **55k characters**. The verifier checks north-up/west-left orientation and that all coordinates and label anchors stay inside 1000 × 700.
- **`mapKind: "admin"`:** the source is the administrative Bundesländer boundary layer rather than a dedicated electoral-boundary file. The same nine areas are the legal presidential Landeswahlkreise, but no separate presidential constituency polygons exist. Do not hand-edit the generated paths: change the builder/constants and rebuild.

## Weights: 2024 National Council registered voters

`weight` on each state is the official final **registered-voter count** by Bundesland from the **29 September 2024 National Council election** (BMI / Bundeswahlbehörde final result, declared 16 October 2024), total **6,346,059**. These are the latest official federal-election electorate figures used as the local population proxy; they are not the 2022 presidential electorate (6,363,336) or a future 2028 register.

| State (district ID) | Registered voters 2024 | Valid votes 2024 | National Council state seats |
| --- | ---: | ---: | ---: |
| Burgenland (`burgenland`) | 233,738 | 190,099 | 7 |
| Kärnten (`kaernten`) | 432,330 | 328,828 | 12 |
| Niederösterreich (`niederoesterreich`) | 1,296,084 | 1,050,964 | 37 |
| Oberösterreich (`oberoesterreich`) | 1,097,771 | 868,253 | 32 |
| Salzburg (`salzburg`) | 391,220 | 303,439 | 11 |
| Steiermark (`steiermark`) | 951,115 | 740,246 | 27 |
| Tirol (`tirol`) | 539,833 | 398,754 | 16 |
| Vorarlberg (`vorarlberg`) | 276,039 | 197,268 | 8 |
| Wien (`wien`) | 1,127,929 | 805,037 | 33 |
| **Total** | **6,346,059** | **4,882,888** | **183** |

The state seat contingents come from **BGBl. II Nr. 180/2023** (the 2021-census allocation of National Council seats to the nine Landeswahlkreise). They are stored in `groups[]` only to satisfy the shared district schema (`modes` is `["national-pr"]`; the game does not offer an Austrian district election mode). No party-level National Council district PR mode is claimed or played.

## Local bloc profiles (curated heuristic)

The game's five Austria blocs in `public/data/countries.json` are `sovereigntist_blue_collar` (36%), `urban_progressive_liberals` (22%), `catholic_conservative_farmers` (18%), `secular_socialist_workers` (16%) and `neutrality_loyalists` (8%). Each state's local `blocs` profile is derived by mapping the official 2024 National Council state party vote totals onto those five blocs with the fixed matrix below, then normalising to four decimals so each state's shares sum to 1. The matrix is a **documented game heuristic**, not survey data, official bloc membership or a claim that parties equal blocs.

| 2024 list | sovereigntist | urban progressive | catholic conservative | secular socialist | neutrality |
| --- | ---: | ---: | ---: | ---: | ---: |
| ÖVP | 0.17 | 0.12 | 0.59 | 0.04 | 0.08 |
| SPÖ | 0.12 | 0.14 | 0.04 | 0.61 | 0.09 |
| FPÖ | 0.90 | 0.00 | 0.02 | 0.02 | 0.06 |
| GRÜNE | 0.00 | 0.86 | 0.00 | 0.10 | 0.04 |
| NEOS | 0.02 | 0.80 | 0.10 | 0.03 | 0.05 |
| BIER | 0.18 | 0.48 | 0.05 | 0.14 | 0.15 |
| MFG | 0.60 | 0.05 | 0.10 | 0.05 | 0.20 |
| BGE | 0.20 | 0.30 | 0.10 | 0.30 | 0.10 |
| LMP | 0.15 | 0.35 | 0.05 | 0.35 | 0.10 |
| GAZA | 0.35 | 0.25 | 0.05 | 0.25 | 0.10 |
| KPÖ | 0.04 | 0.20 | 0.00 | 0.58 | 0.18 |
| KEINE | 0.20 | 0.25 | 0.10 | 0.25 | 0.20 |

The raw committed data in `scripts/data/austria-2024-nationalrat.json` include all 12 lists' exact state vote totals (the table below shows the five National Council parties; the builder validates that every list sums to the official valid-vote total). The 29 September 2024 National Council result had 4,882,888 valid votes and 6,346,059 registered voters:

| State | ÖVP | SPÖ | FPÖ | GRÜNE | NEOS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burgenland | 54,287 (28.6%) | 51,374 (27.0%) | 54,718 (28.8%) | 8,926 (4.7%) | 12,300 (6.5%) |
| Kärnten | 68,404 (20.8%) | 76,034 (23.1%) | 126,219 (38.4%) | 15,511 (4.7%) | 25,785 (7.8%) |
| Niederösterreich | 314,587 (29.9%) | 212,564 (20.2%) | 306,506 (29.2%) | 69,912 (6.7%) | 89,256 (8.5%) |
| Oberösterreich | 228,759 (26.3%) | 176,003 (20.3%) | 264,515 (30.5%) | 71,700 (8.3%) | 72,630 (8.4%) |
| Salzburg | 95,736 (31.6%) | 50,955 (16.8%) | 83,981 (27.7%) | 25,883 (8.5%) | 27,376 (9.0%) |
| Steiermark | 199,697 (27.0%) | 137,646 (18.6%) | 238,267 (32.2%) | 55,994 (7.6%) | 60,429 (8.2%) |
| Tirol | 123,612 (31.0%) | 61,270 (15.4%) | 114,510 (28.7%) | 32,414 (8.1%) | 42,284 (10.6%) |
| Vorarlberg | 57,435 (29.1%) | 25,828 (13.1%) | 53,508 (27.1%) | 22,415 (11.4%) | 24,931 (12.6%) |
| Wien | 140,217 (17.4%) | 240,559 (29.9%) | 166,288 (20.7%) | 99,354 (12.3%) | 91,388 (11.4%) |

The resulting curated state profiles are:

| State | sovereigntist | urban progressive | catholic conservative | secular socialist | neutrality |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burgenland | 34.79% | 17.99% | 19.34% | 20.23% | 7.65% |
| Kärnten | 41.70% | 17.83% | 14.96% | 18.05% | 7.46% |
| Niederösterreich | 34.90% | 20.71% | 20.15% | 16.71% | 7.53% |
| Oberösterreich | 35.74% | 21.59% | 18.09% | 17.03% | 7.55% |
| Salzburg | 33.33% | 22.45% | 20.95% | 15.69% | 7.58% |
| Steiermark | 36.87% | 20.76% | 18.34% | 16.48% | 7.55% |
| Tirol | 34.27% | 23.25% | 20.80% | 14.25% | 7.43% |
| Vorarlberg | 32.55% | 27.31% | 19.82% | 13.07% | 7.25% |
| Wien | 26.60% | 28.38% | 13.28% | 24.06% | 7.68% |

The registered-voter-weighted national mix (sovereigntist 34.1%, urban progressive 22.6%, catholic conservative 18.0%, secular socialist 17.8%, neutrality 7.6%) stays close to the country's 36/22/18/16/8 calibration. The geography tracks the election: Kärnten is the most sovereigntist and Wien the least; Wien is the most urban-progressive and secular-socialist; Salzburg/Tirol lean catholic-conservative; Vorarlberg has the strongest urban-progressive/NEOS-Grüne profile outside Wien.

**2022 presidential geography check (not mixed into the profiles).** The committed snapshot also stores the official 9 October 2022 first-round state results for all seven candidates. They are not used in the matrix because those candidates did not run under uniform party labels, but they corroborate the geography: Van der Bellen's best state was Wien (65.4%) and weakest Kärnten (46.8%), while FPÖ-backed Rosenkranz's strongest state was Kärnten (23.9%) and weakest Wien (10.4%).

| State | Valid votes 2022 | Van der Bellen | Rosenkranz |
| --- | ---: | ---: | ---: |
| Burgenland | 159,110 | 84,279 (53.0%) | 27,395 (17.2%) |
| Kärnten | 271,847 | 127,191 (46.8%) | 64,851 (23.9%) |
| Niederösterreich | 914,101 | 494,206 (54.1%) | 169,769 (18.6%) |
| Oberösterreich | 731,530 | 404,829 (55.3%) | 148,552 (20.3%) |
| Salzburg | 254,102 | 152,200 (59.9%) | 42,855 (16.9%) |
| Steiermark | 602,620 | 319,228 (53.0%) | 117,772 (19.5%) |
| Tirol | 301,613 | 185,037 (61.3%) | 50,824 (16.9%) |
| Vorarlberg | 152,561 | 94,776 (62.1%) | 25,201 (16.5%) |
| Wien | 669,245 | 437,844 (65.4%) | 69,878 (10.4%) |

## Presidential mode implementation

1. **Setup and copy.** Choose Austria → **Presidential election** → choose a party. The setup summary reads *Two-round national vote · 6-year term*. The country explainer describes equal, direct, personal, free and secret suffrage, the >50% of all valid votes first-round rule, the second ballot on the fourth Sunday after the first ballot (fifth if the first is not a Sunday), the six-year term with at most one immediate re-election, the nine Bundesländer as presidential Landeswahlkreise/reporting units that do not elect the president, and the unmodelled 6,000-signature nomination rule, independents, age-35 eligibility, running mates and term limits. The party leader stands as the candidate.
2. **Map/projection config.** `countries.AUSTRIA` sets `presidentialUnit: "district"` and `presidentialUnitLabels: { "one": "state", "many": "states" }`. Each of the 9 state paths is its own presidential unit keyed by district ID and labelled with the state name. `presidentialRegionWeights('AUSTRIA')` uses the 2024 registered-voter weights (total 6,346,059). Projection derives each state's shares from its local bloc profile and the poll's per-bloc party support, sums each state to 100%, and anchors the voter-weighted average to the national shares that actually elect the President.
3. **First round and runoff.** At the final poll, a candidate with **strictly more than 50%** of valid votes wins immediately (`system: "two-round"`, `runoff: false`, no second round). Exactly 50% is not a majority; the top two advance to a contained runoff simulated directly from the actual electorate's preferences between them, recording `runoff: true`, `finalistIds`, second-round 9-state shares and first-round-to-runoff transfers when available. There is no separate second-round campaign.
4. **Campaign and results UI.** The Campaign Desk shows the national first-round race, 50% marker, top-two pairing and a live **State projection** map/list over 9 states. Results show person-first standings/tables, the 9-state map/selector, highlights, breakdowns, withdrawals, a 9-step Declaration Night reveal (widest lead to closest) and live declared-share bars converging on the national result. Skip/Esc, Replay, round tabs and reduced-motion behaviour use the shared presidential framework.
5. **Withdrawals, continuation and saves.** The shared presidential withdrawal framework applies (AI pressure/withdrawal below 5%, optional endorsement, player withdrawal from the Party tab, at least two candidates remain). Presidential saves force `national-pr`, clear district results, preserve `system: "two-round"` and the 9-state breakdowns/withdrawals, and legacy saves without a system default to `two-round`. A finished result can **Continue** into another same-country presidential election with the same roster and player candidate, clearing withdrawals and recording the winner as incumbent president.

## Limitations and approximations

- **Party leaders as candidates; no nomination or eligibility machinery.** Each game party's leader stands directly as a presidential candidate. The game does not model Austria's 6,000 support-declaration requirement (BPräsWG § 7), independent candidacies, the 37-day nomination deadline, age-35 eligibility (Art. 60(3), § 6(1)), active voting age 16, the sole-candidate referendum rule, the two-consecutive-term limit (Art. 60(5), § 6(2)) or any enforcement of it, candidate registration/disqualification disputes, or campaign-finance and media rules. There is no running mate or vice-president on the ballot; the Federal Chancellor leads the government separately, and no presidential powers or cohabitation mechanics are simulated.
- **No 2022 replay and no invented polling.** The game uses its existing five-party Austria roster (ÖVP, FPÖ, SPÖ, NEOS, The Greens) and its existing five blocs, not the seven-candidate 2022 field. Local bloc profiles are a documented heuristic from official 2024 National Council state party votes; they are not official election results, survey data, or state-level polls, and the 2022 presidential table is only a geographic sanity check. State projections are game-model shares from those profiles.
- **Administrative geometry.** The SVG paths come from geoBoundaries AUT ADM1 administrative state boundaries, simplified and projected into the game canvas; they are not official BEV electoral boundary downloads, and holes/enclaves are not preserved. The nine states coincide with the legal presidential Landeswahlkreise, but `mapKind` remains `"admin"`.
- **Nine states are a reporting/projection layer, not an electoral college.** The national popular vote alone elects the President. State shares sum to 100% and are anchored to the national vote; states award no electoral votes and do not independently decide the presidency.
- **Contained runoff and deterministic ties.** The runoff is resolved at the final first-round result from the actual simulated electorate; the statutory four-week gap exists only in the copy, not as playable weeks. Statutory tie procedures (lot for tied top-two qualification in § 18; repeated second ballot on a tied result in § 20(3)) are not modelled; the shared deterministic ordering breaks ties by votes then candidate ID. Blank/invalid ballots, postal/abroad voting mechanics and the separate second-ballot ballot paper rules are not modelled; shares are shares of valid votes for candidates, consistent with the >50% of all valid votes rule.
- **Timing.** The 2028 election day is set by federal government ordinance under BPräsWG § 1 and was not fixed in the sources checked on 27 December 2026; the game does not enforce the 2029 term end or schedule the next election automatically.

## Reference snapshot, builder and verifier

- **Committed snapshot:** `scripts/data/austria-2024-nationalrat.json` (~12 KB) records the source URLs, all nine states' 2024 National Council registered voters, valid votes, 12-list party votes and BGBl. II Nr. 180/2023 state seat contingents, plus the 2022 presidential state candidate votes and national totals.
- **Builder:** `scripts/build-austria-district-data.py` validates the snapshot totals and 2022 geography checks, recomputes the bloc profiles with the matrix above, downloads/caches geoBoundaries AUT ADM1, projects and simplifies the 9 state polygons, and replaces **only** `countries.AUSTRIA` in `src/data/districts.json` atomically (preserving all other countries and top-level fields). Run with:

  ```bash
  python3 scripts/build-austria-district-data.py
  ```

- **Verifier:** `scripts/verify-austria-presidential.mjs`, wired into `npm run verify:presidential`, checks registration/system/copy, the 9-state map geometry/weights/bloc derivation/orientation/unit words, projection variation and weighted national anchoring, exact-50% runoff versus >50% first-round win, 9-state Declaration Night reveal plans and declared-share convergence, withdrawal fixtures, continuation, and save round-trip/legacy defaults. The reference snapshot also preserves the 2022 sanity-check data.

## Sources and licences summary

- **Law:** RIS consolidated B-VG (Fassung 27.12.2026) Art. 60 and BPräsWG 1971 (Fassung 27.12.2026), <https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000138> and <https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000494>.
- **Elections:** BMI 2024 National Council final result (<https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/start.html>, final workbook <https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/endgueltiges_ergebnis_beschluss_bundeswahlbehoerde_16102024.xlsx>) and BGBl. II Nr. 180/2023 (<https://ris.bka.gv.at/Dokumente/BgblAuth/BGBLA_2023_II_180/BGBLA_2023_II_180.pdfsig>); BMI 2022 presidential final result (<https://www.bmi.gv.at/412/Bundespraesidentenwahlen/Bundespraesidentenwahl_2022>, OTS declaration <https://www.ots.at/presseaussendung/OTS_20221017_OTS0132/bundespraesidentenwahl-2022-endgueltiges-ergebnis>) and BMI presidential elections overview (<https://www.bmi.gv.at/412/Bundespraesidentenwahlen/start.html>). Official public data with attribution.
- **Geometry:** geoBoundaries AUT ADM1 (Federal Office for Metrology and Survey, Austria; boundaryYear 2017), metadata <https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM1/>, licence **Creative Commons Attribution-ShareAlike 2.0**.
