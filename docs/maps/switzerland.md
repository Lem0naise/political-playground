# Switzerland: National Council and Council of States map

The bundled `SWITZERLAND` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **26 Swiss cantons** as the common electoral geography for both chambers of the Federal Assembly. The **National Council** is offered as `district-pr` with **200 seats** allocated in **26 canton groups** under the official **2027 apportionment**; a **Council of States** approximation is offered as `district-block` with **46 seats** across the same 26 canton districts (20 full cantons × 2 seats + 6 former half-cantons × 1 seat). The map was rebuilt with [`scripts/build-switzerland-district-data.py`](../../scripts/build-switzerland-district-data.py) and is checked by [`scripts/verify-switzerland-districts.mjs`](../../scripts/verify-switzerland-districts.mjs).

## Current rules and facts (checked 27 December 2026)

- **Chambers.** The Federal Constitution (art. 149) fixes the National Council at **200 members**, elected every four years in the cantons, each canton forming a constituency and guaranteed at least one seat. The next federal election is **Sunday 24 October 2027**; the Council of States has **46 members** (art. 150): two from each of the 20 full cantons and one from each of the six former half-cantons (Obwalden, Nidwalden, Basel-Stadt, Basel-Landschaft, Appenzell Ausserrhoden, Appenzell Innerrhoden). A majority in the National Council is **101**; in the Council of States it is **24**.
- **2027 National Council apportionment.** Article 16 of the Federal Act on Political Rights (BPR, SR 161.1) bases apportionment on permanent resident population recorded in the year after the previous election. On **27 August 2025** the Federal Council adopted the ordinance for the 2027 election (AS 2025 541) using the **31 December 2024** population (total **9,051,029**). Article 17 BPR prescribes a pre-allocation with rising distribution numbers (guaranteeing every canton one seat), a main allocation by the final distribution number, and largest-remainder distribution of the remaining seats. Compared with 2023, **Lucerne gains one seat (9 → 10)** and **Fribourg gains one (7 → 8)**; **Bern loses one (24 → 23)** and **Graubünden loses one (5 → 4)**. The builder and verifier replay the Article 17 procedure from the official population table and reproduce all 26 official seat counts.
- **National Council voting.** In multi-member cantons voters choose fixed party lists with open candidate lists, panachage and apparentments/list connections; seats are allocated inside each canton by the **Hagenbach-Bischoff** system (often described as a D’Hondt/highest-averages variant) with **no legal threshold**. The six single-seat cantons elect by **majority** (plurality). The most recent National Council election was **22 October 2023**: SVP 62, SP 41, The Centre 29, FDP 28, Greens 23, GLP 10, EVP 2, EDU 2, MCG 2, Lega 1 (200 total).
- **Council of States voting.** The cantons legislate their own Senate elections. Official parliamentary sources checked on 27 December 2026 record that **Jura and Neuchâtel use proportional representation**, while the **other 24 cantons use majority voting** (usually with a second round; Appenzell Innerrhoden elects at its Landsgemeinde). Thus the real split is **24 majority cantons (18 full cantons + 6 former half-cantons) and 2 PR cantons (both full cantons), not six PR cantons**; the 20/6 figures refer to full versus former half-cantons. The bundled `district-block` approximation marks Jura and Neuchâtel as `method: "pr"` (two seats by D’Hondt) and models the other 24 cantons as winner-take-all block votes within the canton.
- **Officeholders.** Switzerland has no single head of state; the **Federal Council** is the collective head of state and government and its presidency rotates annually. **Guy Parmelin** was President of the Confederation for 2026. On **9 December 2026** the Federal Assembly elected **Ignazio Cassis** President of the Swiss Confederation for 2027 and **Albert Rösti** Vice-President; it also elected **Marco Chiesa** to the Federal Council from 2027, succeeding Guy Parmelin. The game stores the collective title `"Federal Council"` as `hos` and keeps `"President"` as the short coalition leader title (`headOfGovernmentTitle`).
- **Party leaders (27 December 2026).** SVP: **Marcel Dettling**; SP: **Mattea Meyer and Cédric Wermuth** (co-presidents); FDP.The Liberals: **Susanne Vincenz-Stauffacher and Benjamin Mühlemann** (co-presidents since 18 October 2025, re-elected June 2026, succeeding Thierry Burkart); The Centre: **Philipp Matthias Bregy** (since 28 June 2025, succeeding Gerhard Pfister); Greens: **Lisa Mazzone**; GLP: **Jürg Grossen**; EVP: **Lilian Studer**; EDU: **Daniel Frischknecht**. The eight-party `parties.json` roster uses these leaders and party names (`Social Democratic Party`, `Swiss People's Party`, `FDP.The Liberals`, `The Centre`, `Greens`, `Green Liberal Party`, `Evangelical People's Party`, `Federal Democratic Union`).

### Sources checked 27 December 2026

- Federal Constitution of the Swiss Confederation, arts. 149–150 (Fedlex): <https://www.fedlex.admin.ch/eli/cc/1999/404/de> and English edition <https://www.fedlex.admin.ch/eli/cc/1999/404/en>.
- Federal Act on Political Rights (BPR, SR 161.1), arts. 16–17 (Fedlex): <https://www.fedlex.admin.ch/eli/cc/1978/688_688_688/de>; commentary on art. 17: <https://onlinekommentar.ch/de/kommentare/bpr17>.
- Federal Council ordinance of 27 August 2025 on the 2027 National Council seat apportionment, AS 2025 541: <https://www.fedlex.admin.ch/eli/oc/2025/541/de>; Federal Council news release and annex tables: <https://www.news.admin.ch/fr/newnsb/vSue6NEwJdNUFXHNhHUUs>; population 31 December 2024 certified at 9,051,029.
- ch.ch, *Number of seats in Parliament* (2027 election): <https://www.ch.ch/en/elections2027/parliament/number-of-seats-in-parliament>.
- Parliamentary Services, *Council of States elections* (Jura and Neuchâtel proportional, all other cantons majority): <https://www.parlament.ch/de/%C3%BCber-das-parlament/parlamentsportraet/stellung-der-bundesversammlung/die-kantone-und-die-bundesversammlung/staenderatswahlen>.
- Federal Statistical Office election results portal and official 2023 National Council canton/party JSON data (party strengths and seats, used for the bloc heuristic): <https://www.elections.admin.ch/en/ch/> and canton endpoints such as <https://www.elections.admin.ch/data/sd-b-17.02-20231022-CH-parteistaerke.json>. 2023 national seat totals cross-checked against the official newspaper/parliament summaries.
- Federal Council elections of 9 December 2026 (Ignazio Cassis President 2027, Marco Chiesa elected to the Federal Council): <https://www.admin.ch/en/federal-council-elections-9-december-2026>; <https://www.swissinfo.ch/eng/swiss-politics/ignazio-cassis-elected-as-next-swiss-president/92512400>.
- Party leadership: SVP <https://www.svp.ch/partei/organe/parteileitungsausschuss/>; FDP <https://www.fdp.ch/partei/organe/parteivorstand> and <https://www.fdp.ch/aktuell/medienmitteilungen/medienmitteilung-detail/news/gemeinsam-fuer-die-schweiz>; The Centre <https://www.srf.ch/news/schweiz/mitte-delegiertenversammlung-philipp-matthias-bregy-ist-neuer-mitte-praesident>; EVP <https://www.evppev.ch/menschen/parteivorstand>; EDU <https://www.edu-schweiz.ch/partei>; cross-checked with CH Info <https://www.ch-info.swiss/en/direkte-demokratie/parteien-von-links-bis-rechts> and the SRG/Sotomo Wahlbarometer October 2026 <https://sotomo.ch/files/data/projectfile/2026/10/SRG_Wahlbarometer_2026.pdf>.

## Geometry, projection and weights

- **Source:** geoBoundaries `CHE ADM1`, simplified GeoJSON, 26 canton features, boundary year 2022, source **Federal Office of Topography swisstopo**; metadata API <https://www.geoboundaries.org/api/current/gbOpen/CHE/ADM1/>; licence recorded by geoBoundaries as **Federal Office of Topography swisstopo License** (swisstopo OGD terms: <https://www.swisstopo.admin.ch/en/home/meta/conditions/geodata/ogd.html>). The cached download lives at `/tmp/opencode/geo/switzerland/che-adm1.geojson` (not committed).
- **Derivation:** the builder matches all 26 features by their ISO 3166-2 code (`CH-ZH`, `CH-BE`, …), validates invalid geometries with `buffer(0)`, and keeps only `CHE` ADM1. It writes one path per canton and a label at the representative point of the canton's largest polygon part.
- **Projection:** north-up equirectangular at Switzerland's mid-latitude from the layer bounds (~46.8° N): `x = lon × cos(mid_lat)`, `y = −lat`, scaled and centred into the shared `1000 × 700` viewBox with 24-unit padding, simplified with a 0.35 SVG-unit tolerance (topology preserved), coordinates rounded to 0.1. Total path length is about 95k characters. The verifier checks orientation (Schaffhausen north of Zurich, Zurich north of Ticino, Bern north of Valais; Geneva west of Graubünden, Jura west of Zurich, Vaud west of St. Gallen).
- **Weights:** official **31 December 2024 permanent resident population** per canton from the Federal Council's certified population table (total **9,051,029**), the same figures used for the 2027 apportionment. They are display and local-weight figures, not 2023 registered-voter counts.
- **`mapKind: "admin"`:** the cantons are the legal electoral constituencies for both chambers, but the bundled linework is a generalised swisstopo administrative boundary layer rather than a dedicated election-authority boundary file. The source note and Credits page say so.

### Canton table (official 31 Dec 2024 population and 2027 apportionment)

| Canton | Code | Population 2024 | NC seats 2027 | Change vs 2023 | NC seats 2023 | Council seats | Council method |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| Zurich | ZH | 1,620,020 | 36 | 0 | 36 | 2 | majority (block approximation) |
| Bern | BE | 1,071,216 | 23 | −1 | 24 | 2 | majority (block approximation) |
| Lucerne | LU | 437,944 | 10 | +1 | 9 | 2 | majority (block approximation) |
| Uri | UR | 38,275 | 1 | 0 | 1 | 2 | majority (block approximation) |
| Schwyz | SZ | 168,931 | 4 | 0 | 4 | 2 | majority (block approximation) |
| Obwalden | OW | 39,662 | 1 | 0 | 1 | 1 | majority (block approximation) |
| Nidwalden | NW | 45,345 | 1 | 0 | 1 | 1 | majority (block approximation) |
| Glarus | GL | 42,371 | 1 | 0 | 1 | 2 | majority (block approximation) |
| Zug | ZG | 133,739 | 3 | 0 | 3 | 2 | majority (block approximation) |
| Fribourg | FR | 346,674 | 8 | +1 | 7 | 2 | majority (block approximation) |
| Solothurn | SO | 289,792 | 6 | 0 | 6 | 2 | majority (block approximation) |
| Basel-Stadt | BS | 201,384 | 4 | 0 | 4 | 1 | majority (block approximation) |
| Basel-Landschaft | BL | 301,323 | 7 | 0 | 7 | 1 | majority (block approximation) |
| Schaffhausen | SH | 88,667 | 2 | 0 | 2 | 2 | majority (block approximation) |
| Appenzell Ausserrhoden | AR | 56,705 | 1 | 0 | 1 | 1 | majority (block approximation) |
| Appenzell Innerrhoden | AI | 16,733 | 1 | 0 | 1 | 1 | majority (block approximation) |
| St. Gallen | SG | 540,036 | 12 | 0 | 12 | 2 | majority (block approximation) |
| Graubünden | GR | 206,138 | 4 | −1 | 5 | 2 | majority (block approximation) |
| Aargau | AG | 735,808 | 16 | 0 | 16 | 2 | majority (block approximation) |
| Thurgau | TG | 299,509 | 6 | 0 | 6 | 2 | majority (block approximation) |
| Ticino | TI | 358,903 | 8 | 0 | 8 | 2 | majority (block approximation) |
| Vaud | VD | 855,106 | 19 | 0 | 19 | 2 | majority (block approximation) |
| Valais | VS | 371,288 | 8 | 0 | 8 | 2 | majority (block approximation) |
| Neuchâtel | NE | 179,518 | 4 | 0 | 4 | 2 | PR (D’Hondt approximation) |
| Geneva | GE | 531,102 | 12 | 0 | 12 | 2 | majority (block approximation) |
| Jura | JU | 74,840 | 2 | 0 | 2 | 2 | PR (D’Hondt approximation) |
| **Total** | | **9,051,029** | **200** | | **200** | **46** | |

## Game modes and approximations

### National Council (`district-pr`)

- `modes: ["district-pr", "district-block", "national-pr"]`, so the first/default district mode is the **National Council — canton PR (2027 apportionment)**.
- One group per canton (26 groups), `allocation: "d-hondt"`, no threshold, seats fixed to the official 2027 table. Weights are law-prescribed by canton and do not vary between campaigns; the engine does **not** re-apportion seats from simulated poll results.
- **Approximation:** the game uses D’Hondt highest averages per canton as the closest existing-engine model of the Swiss Hagenbach-Bischoff procedure. List connections/apparents (*Listenverbindungen*), sub-list and sub-apportionment rules, panachage, open-list candidate ranking and the real two-round/candidate details are not modelled. The six single-seat cantons are consistent with reality: with one seat, highest averages awards the seat to the local plurality list, matching majority voting in those cantons. The legend and mode description state the approximation and the unmodelled rules.
- **Bloc profiles:** official 2023 BFS canton party strengths (including FDP/LPS, Centre/CSP, SVP, SP, Greens, GLP, EVP, EDU, PdA, FGA, SD, Lega, MCR and residual Others) are mapped into the six existing Switzerland game blocs (`sovereigntist_farmers`, `urban_social_liberals`, `liberal_business_elite`, `alpine_centrist_traditionalists`, `neutrality_hardliners`, `eco_pragmatists`) with a fixed documented matrix in the builder. Every party maps across all six blocs with small positive weights so every canton has a positive six-bloc profile; the dominant weights follow each party's social base (SVP → sovereigntist/neutrality, SP/Greens → urban/eco, FDP → liberal, Centre/EVP → alpine-centrist, GLP → eco/liberal, EDU → neutrality/sovereigntist, Lega/MCR → neutrality/sovereigntist/alpine). The profiles preserve known geography (e.g. Appenzell Innerrhoden strongly alpine-centrist, Zurich/Geneva/Basel/Neuchâtel urban-social-liberal, Obwalden liberal) but are a game heuristic, not survey data or a forecast/replay of the 2023 result. A pure party-level D’Hondt replay of the 2023 canton strengths gives a somewhat different 2023 seat pattern (e.g. SVP 63, Centre 31, Green losses) because the real result involved list connections and sub-apportionments; the verifier therefore does not claim exact reproduction of the historical 2023 allocation.
- **Party-level simulation:** the game models party support and candidate leaders, not candidate-level open lists or panachage.

### Council of States (`district-block`)

- `modes` includes `district-block`; the same 26 canton polygons are 26 districts, each with `seats: 2` for a full canton or `seats: 1` for a former half-canton (total **46**). A majority is **24**.
- **Small engine extension:** `DistrictDefinition.method` gains `"pr"`, valid only in `district-block` (validated in `scripts/validate-data.mjs`). A district-block district with `method: "pr"` allocates its `seats` by D’Hondt inside the district instead of winner-take-all; `district-block` results keep `seats`, `winners` and `winnerSeatCounts`, so Atlas, Declaration Night, mandate helpers and save normalization expose the split. Jura and Neuchâtel are the only two `"pr"` districts. All other districts inherit the existing block-vote path (the local vote leader takes all seats in the canton, 2 or 1).
- **Approximation:** the 24 majority cantons are approximated by a winner-take-all block vote in the canton; real majority Senate elections in two-seat cantons allow each voter two votes, panachage and ticket-splitting (which often yields a 1–1 split), and many use a second round. The model also does not reproduce candidate-level personal votes, Appenzell Innerrhoden's Landsgemeinde or the exact cantonal PR formulas. Jura and Neuchâtel are modelled accurately only at party level by two-seat D’Hondt (a common 50/30/20 split gives 1–1; an 80/15/5 split gives 2–0). The mode label, description and summary explicitly call it a **cantonal approximation** with 24 majority + 2 PR.
- **Elective affinity / tactical vote:** winning a majority Senate seat in the game inherits the existing block-vote tactical squeeze and 2-point local incumbent advantage; the PR districts skip both. This is a gameplay approximation, not a claim about cantonal election law.

### Data files

- `countries.json`: six existing Switzerland blocs unchanged, `hos: "Federal Council"`, `headOfGovernmentTitle: "President"`, `leaderNameWeights: { swiss_german: 0.62, french: 0.28, italian: 0.10 }` (new `swiss_german` pool plus existing French and Italian pools in `src/data/leaderNames.json`).
- `parties.json`: eight parties with current leaders and distinct colours/seven-axis platforms (ids 0–7).
- `event_variables.json`: all 13 generic variable banks populated for Switzerland (newspaper, foreign_country, organisation, social_media_platform, company, region, city, religious_group, industry, historical_figure, minority_group, activist_group, infrastructure) with the city/region names matching `places.json`.
- `places.json`: seven curated places (Lausanne, Lugano, Basel, Zurich, Geneva, Bern, Lucerne) with tags and bloc links.
- `party_names.json`: Switzerland lexicon expanded (modifiers/nouns/themes; schema version 1).
- `scripts/data/switzerland-2023-national-council.json`: committed reference snapshot of official BFS 2023 canton party strengths/seats, 31 Dec 2024 population, 2023 and 2027 National Council seat tables, and Council of States seats/methods.

## Limitations and maintenance notes

- **No 2027 result/replay:** the 24 October 2027 election has not been held; the 2027 data is the official apportionment only. The 2023 BFS data is used solely for local bloc profiles and reference checks, not as a live historical mode.
- **Seat apportionment vs poll:** unlike countries where poll results decide seats, Swiss National Council canton seats are fixed by the 2027 ordinance; the game does not re-run the population apportionment based on simulated demographics.
- **Approximations:** National Council D’Hondt per canton approximates Hagenbach-Bischoff with list connections/apparentments/sub-lists/panachage unmodelled; Council of States block-vote per canton approximates 24 cantonal majority systems, with only Jura and Neuchâtel modelled as PR; two-round runoffs and candidate-level voting are not simulated. Council of States and National Council use the same district projection/bloc profile, even though real Senate elections are candidate-centred and cantonal.
- **Party roster and names:** eight playable parties represent the main national forces; small lists (MCG, Lega, PdA, FGA, etc.) are not in the default roster, though they are included in the 2023 bloc-profile heuristic. Co-presidencies are stored as a combined leader string (e.g. `Mattea Meyer & Cédric Wermuth`), because the game normally gives each party one leader/candidate.
- **Map geometry:** generalised swisstopo administrative boundaries from geoBoundaries; small lakes/exclaves and minor islands may be simplified; labels are automatic representative points. `mapKind` remains `admin`.
- **Changing country data:** if bloc IDs in `countries.json` or the parties/event banks change, update the builder matrix/reference, rebuild `districts.json`, and update the verifier and this page.

## Regeneration and verification

From the repository root:

```bash
python3 scripts/build-switzerland-district-data.py   # rebuilds countries.SWITZERLAND only, atomically
node scripts/verify-switzerland-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder downloads/caches the geoBoundaries `CHE ADM1` simplified file under `/tmp/opencode/geo/switzerland/`, verifies the official Article 17 BPR 2027 apportionment from the reference population table, checks the 26-canton coverage and all six bloc profiles, and replaces only `countries.SWITZERLAND` while preserving every other country in `src/data/districts.json`. The deterministic verifier checks the 26-canton map and orientation, the 2027 and 2023 seat tables, the six half-canton Council seats and Jura/Neuchâtel PR flags, mode labels/summaries/provenance, bloc anchors, D’Hondt National Council fixtures (including single-seat plurality cantons), Council of States 46-seat majority/PR fixtures and zero-vote guards, mandate/majority helpers, Atlas models and reveal plans for both modes, save round-trips/rejections, and the eight-party roster, event-variable banks, places, lexicon and Swiss leader-name pool.
