# Nigeria presidential and National Assembly map

Nigeria's `NIGERIA` entry in [`src/data/districts.json`](../../src/data/districts.json) is a multi-layer map:

- the **base layer** has the **36 states and the Federal Capital Territory (FCT)**, Abuja, as **37 state-equivalent units**. It is preserved for presidential projection and as the fallback `national-pr` mode; it is not an electoral college. The President is elected in a single nationwide contest under section 134 of the 1999 Constitution (as amended).
- the **`district-fptp` mode layer** is the primary parliamentary map: the **360 single-member federal constituencies** of the House of Representatives, elected by first past the post, with **181 seats** forming a majority.
- the **`district-block` mode layer** is the second parliamentary map: the **109 single-member senatorial districts** of the Senate — three per state and one for the FCT — elected by first past the post, with **55 seats** forming a majority. Each district elects exactly one seat by winner-take-all, so the game uses its single-member `district-block` semantics with Senate-specific labels and copy.

Both parliamentary layers are built from open LGA polygons attributed to INEC constituencies, so `mapKind` remains **`admin`**: this is real administrative/constituency-attributed geometry, not fabricated boundaries, but it is not an official INEC ward-level boundary file.

## Current law and sources (checked 29 December 2026)

### Presidency

- **Constitution of the Federal Republic of Nigeria, 1999 (as amended), section 134:**
  - **Two candidates — s. 134(1):** a candidate is duly elected with a **majority of votes cast** and **not less than one-quarter (25%) of the votes cast in each of at least two-thirds of all the States in the Federation and the Federal Capital Territory, Abuja**.
  - **More than two candidates — s. 134(2):** a candidate is duly elected with the **highest number of votes cast** and the same **25% spread** across at least two-thirds of the states and the FCT.
  - **Second election — s. 134(3)–(4):** if nobody is duly elected under s. 134(2), INEC holds a **second election within 21 days** between only two candidates: (a) the candidate with the highest number of votes at the first election, and (b) among the remaining candidates, the one with **a majority of votes in the highest number of States**. If several remaining candidates tie on state majorities, the one with the **highest total votes** at the first election is selected. In the second election, a candidate is elected only with a **majority of votes cast** and the same **25% spread**.
  - **Third election — s. 134(5):** if no candidate is duly elected under s. 134(4), INEC holds **another election within 21 days between the same two candidates**; a candidate is then elected with a **majority of the votes cast** (a simple majority, with no spread condition).
- **FCT counting — implementation choice:** Nigeria has 36 states plus the FCT. Section 299 of the Constitution applies the Constitution to the FCT as if it were one of the States, and **INEC's 2026 Regulations and Guidelines, regulation 69(iii)**, state that in computing the presidential result the FCT shall be regarded as a State under sections 134 and 299. The **Supreme Court on 26 October 2023** (appeal from the Presidential Election Petition Court in *Obi v. INEC*) upheld that the FCT has no special status and is treated as a state for the 25% computation, so 25% in Abuja is not a separate mandatory condition. Because two-thirds of 37 state-equivalent units is 24.666…, this implementation requires **at least 25 qualifying units** (any 25 among the 36 states and the FCT): a candidate with 25% in 24 states and not the FCT fails; a candidate with 24 states plus the FCT passes; a candidate with 25 states and no FCT passes. This is documented as the game's reading of the Supreme Court/INEC position; some commentary phrases the same threshold as "24 of 36 states plus the FCT" or "25 of 37 units".
- **Timing:** the original 1999 text gave seven days for the second and third elections. The **Constitution (Fourth Alteration, No. 9) Act, 2017** (commenced 7 June 2018) substituted **21 days** in both section 134(4) and (5). INEC's 2026 regulations, regulation 71, likewise describe a run-off within 21 days in line with section 134(2)–(5).
- **INEC 2027 calendar:** INEC's official election calendar lists the **Presidential and National Assembly elections on Saturday 16 January 2027** and the governorship/State Assembly elections on **Saturday 6 February 2027**. INEC's 2027 General Elections Update page publishes the official statutory notices and updated final candidate lists for the presidential, senatorial-district and House of Representatives contests. The 2027 date was moved from 20 February 2027 after the Electoral Act 2026 shortened the timetable.
- **2023 election context:** the last presidential election was held on 25 February 2023. INEC declared Bola Tinubu (APC) elected on 1 March 2023 with **8,794,726** votes (36.61%) against Atiku Abubakar (PDP) **6,984,520** (29.07%) and Peter Obi (LP) **6,101,533** (25.40%); Rabiu Kwankwaso (NNPP) polled 1,496,687 and other candidates 648,474. Valid votes totalled **24,025,940** from **93,469,008** registered voters. Obi carried 11 states plus the FCT, APC carried 12 states, PDP 12 states and NNPP 1 state (Kano). No second election has ever been held under the 1999 Constitution.

### National Assembly

- **Senate — Constitution s. 48:** the Senate consists of **109 senators**: three from each of the 36 states and one from the Federal Capital Territory, each elected for a single-member senatorial district by first past the post. **55 seats** form a majority.
- **House of Representatives — Constitution s. 49:** the House consists of **360 members**, one elected for each federal constituency by first past the post, with constituencies drawn to have nearly equal population as far as practicable. **181 seats** form a majority.
- **Current apportionment and 2027 status:** no new delimitation or change to the 360 House seats or 109 Senate seats was in force as of **29 December 2026**. INEC's 2027 timetable schedules all **109 Senate and 360 House seats** for **Saturday 16 January 2027**, and its 2027 General Elections Update publishes final candidate lists for the 109 senatorial districts and 360 federal constituencies (updated 31 October 2026). The last National Assembly election was held on 25 February 2023. The game's local profiles use 2023 presidential votes, not 2023 House/Senate results, and do not forecast the 2027 contests.

### Sources (checked 29 December 2026)

- 1999 Constitution, s. 134 (consolidated amended text, including 21-day wording): <https://www.lawglobalhub.com/section-134-of-the-1999-constitution-of-nigeria-updated> (reproducing the Policy and Legal Advocacy Centre text); cross-checked at <https://repo.podus.ai/laws/constitution-of-the-federal-republic-of-nigeria/section/134> and the Constitution Project's *Nigeria 1999 (rev. 2023)* PDF: <https://www.constituteproject.org/constitution/Nigeria_2023.pdf>.
- Constitution (Fourth Alteration, No. 9) Act, 2017 (seven → twenty-one days in ss. 134(4)–(5)): <https://placng.org/i/wp-content/uploads/2021/05/Political-Parties-and-Electoral-Matters-Fourth-Alteration-No.-9-Act.pdf>.
- INEC, *Regulations and Guidelines for the Conduct of Elections, 2026* (regs 69–71; FCT regarded as a State; 21-day run-off): <https://placng.org/i/wp-content/uploads/2026/12/Electoral-Act-2026-Including-INEC-Regulations-and-Guidelines-for-the-Conduct-of-Elections-2026.pdf>.
- INEC official election calendar (Presidential/National Assembly 16 January 2027): <https://www.inecnigeria.org/elections/calendar>; INEC revised timetable reported/republished: <https://thenigerialawyer.com/wp-content/uploads/2026/02/inec3.pdf>.
- INEC 2027 General Elections Update (official statutory notices and updated final lists for the Presidential, Senatorial District, House of Representatives, Governorship and State Houses of Assembly elections): <https://www.inecnigeria.org/elections/2027-general-elections-update>.
- DICE Election Data, *2027 Elections* (109 senators, three per state and one for the FCT; 360 House members for federal constituencies; 16 January 2027): <https://diceng.org/2027>.
- Supreme Court, 26 October 2023, FCT equal to a state for the 25% spread (no separate Abuja requirement): <https://thenigerialawyer.com/supreme-court-affirms-tinubus-victory-says-fct-has-no-special-status/>; report of the judgment: <https://www.yusufali.net/reports/obi_v_inec_2023_no1_19_NWLR_pt1834.pdf>.
- INEC, *Registered Voters & PVCs Collected for the 2023 General Election* (state table, total **93,469,008**): <https://inecnigeria.org/documents/PVCs-Collected-Registered-Voters.pdf>.
- 2023 presidential results by state for the four major parties (APC, PDP, LP, NNPP), reconciling exactly to INEC's declared national totals of 8,794,726 / 6,984,520 / 6,101,533 / 1,496,687: <https://openpolls.africa/elections/2023/president>, cross-checked against <https://en.wikipedia.org/wiki/2023_Nigerian_presidential_election>.
- State/FCT geometry: **geoBoundaries NGA ADM1** (boundary ID `NGA-ADM1-27671186`, boundary year 2022, source **GRID3**, licence **Creative Commons Attribution 4.0 International**, 37 features): <https://www.geoboundaries.org/api/current/gbOpen/NGA/ADM1/>; source dataset <https://data.grid3.org/datasets/grid3-nigeria-state-boundaries/explore>.
- Parliamentary LGA/constituency geometry: **EzyMaps Nigerian administrative boundaries 2026.3** (GeoJSON, 779 LGA features covering all 774 LGAs with INEC state, senatorial-district and federal-constituency attribution; boundaries from GRID3/INEC; licence **Creative Commons Attribution-ShareAlike 4.0 International**): <https://ezymaps.com/datasets/nga-lga/>; download <https://api.ezymaps.com/api/public/datasets/files/3/download/>.
- 2023 registered-voter totals for all 360 federal constituencies and 109 senatorial districts (from INEC constituency totals, both summing to **93,469,008**), and 2023 presidential results by LGA: **DICE Election Data** (Development Initiative for Citizens Enlightenment), <https://diceng.org/constituencies> (`https://diceng.org/data/ec.json`) and <https://diceng.org/results> (`https://diceng.org/data/er23-1.json`, `https://diceng.org/data/er23-2.json`). DICE notes that all 350 whole-LGA federal constituencies and 107 of 109 senatorial districts add up exactly; the five split LGAs (Lagos Island, Mushin, Oshodi/Isolo, Surulere and Port Harcourt) are shown on both of their federal constituencies because INEC/GRID3 LGA geometry is not split.
- Reference snapshots: [`scripts/data/nigeria-2023.json`](../../scripts/data/nigeria-2023.json) (37 states/FCT) and [`scripts/data/nigeria-constituencies-2023.json`](../../scripts/data/nigeria-constituencies-2023.json) (360 federal constituencies, 109 senatorial districts, LGA membership, 2023 registered voters and derived local votes).

## Map geometry, projection and weights

### Base 37-state/FCT layer (preserved)

- **Geometry:** the 37 administrative state/FCT polygons from geoBoundaries `NGA ADM1` simplified GeoJSON, cached at `/tmp/opencode/geo/nigeria/nga-adm1-simplified.geojson` (not committed). The source's `Abuja Federal Capital Territory` feature is mapped to the `federal-capital-territory` unit; all other `shapeName` values are the 36 state names. `mapKind` is **`admin`**. The base paths are unchanged from the original presidential map (125,247 path characters); only `region` now stores the state/FCT name rather than the geopolitical zone so state-level party scopes work consistently across layers (the geopolitical zone remains in the reference snapshot and table below).
- **Projection:** north-up equirectangular at the layer's mid-latitude (~9.3°N), `x = lon × cos(mid_lat)`, `y = −lat` (SVG y grows down), fitted into the shared **1000 × 700** viewBox with 22 px padding. Shapely simplification tolerance 0.18 preserves topology and keeps small states (Lagos, Imo, FCT, Anambra, Ekiti) as distinct clickable polygons. Labels are representative points of each polygon's largest retained part; all labels are unique across base and mode layers.
- **Weights:** official **INEC 2023 general-election registered voters by state** (total **93,469,008**), not the 2006 census (Nigeria's latest official census). Stored in [`scripts/data/nigeria-2023.json`](../../scripts/data/nigeria-2023.json).
- **Presidential units:** `presidentialUnit: "district"` (the 37 polygon IDs are the unit keys), `presidentialUnitLabels: { one: "state", many: "states" }`. Every state and the FCT is one unit; the FCT is the `federal-capital-territory` unit named **Federal Capital Territory**. `presidentialRegionWeights('NIGERIA')` normalises the 37 registered-voter weights to sum to 1; the FCT's weight is 1,570,307 / 93,469,008.
- **Spread configuration:**
  ```json
  "presidentialSpread": {
    "thresholdPercent": 25,
    "minRegions": 25,
    "nationalRule": "highest",
    "scopeLabel": "state and FCT units"
  }
  ```
  `nationalRule: "highest"` distinguishes Nigeria's qualified plurality from Indonesia's two-round `more than 50%` national condition; `scopeLabel` supplies the 37-unit FCT wording in spread copy.

### House and Senate mode layers

- **Source geometry:** EzyMaps Nigerian administrative boundaries 2026.3 (GRID3/INEC LGA boundaries, CC BY-SA 4.0) has 779 LGA features covering all 774 LGAs, attributed to 360 federal-constituency codes and 109 senatorial-district codes. The five split LGAs appear under both of their federal constituencies: Lagos Island, Mushin, Oshodi/Isolo and Surulere (Lagos) and Port Harcourt (Rivers). This is **LGA-derived administrative geometry** (`mapKind: "admin"`), documented honestly rather than fabricated ward-level boundaries.
- **Dissolution and projection:** the builder dissolves LGA polygons by INEC federal-constituency code for the 360-seat House layer and by senatorial-district code for the 109-seat Senate layer. The same north-up equirectangular transform and fitted **1000 × 700** frame from the base state layer are used so the layers align; both mode layers are simplified at 0.25 px tolerance, yielding **487,713** path characters for the House layer and **318,594** for the Senate layer. Each polygon's label is an interior representative point; the ten split-LGA constituencies share coextensive polygons but receive distinct interior labels.
- **Borno source-code correction:** EzyMaps labels Borno's `FC/074/BO` and `FC/075/BO` features with each other's DICE/INEC code relative to the LGA geometry they contain (EzyMaps `FC/074/BO` contains Maiduguri; DICE `FC074BO` is Jere). The builder maps geometry features to canonical DICE/INEC codes: **FC074BO = Jere**, **FC075BO = Maiduguri (Metropolitan)**. Names, weights and votes follow the canonical DICE/INEC code and the geometry they actually cover.
- **Known split-LGA limitation:** the open EzyMaps layer does not subdivide the five split LGAs, so the ten affected federal constituencies — Lagos Island I/II, Mushin I/II, Oshodi/Isolo I/II, Surulere I/II and Port Harcourt I/II — share identical LGA polygons and therefore identical local bloc profiles. No boundary was invented to separate them. The Senate layer has no duplicate polygons or profiles. Ten federal constituencies (in Borno, Cross River, Kano, Kebbi, Kwara, Yobe and Zamfara) also cross the LGA groupings of two senatorial districts in the source; the Senate layer dissolves LGA polygons independently by senatorial-district code.
- **Weights:** official **INEC 2023 registered-voter totals** for each federal constituency and senatorial district, as compiled by DICE from INEC constituency totals. Both layers sum to **93,469,008**; each state's House and Senate weights reconcile to its state total. Stored in [`scripts/data/nigeria-constituencies-2023.json`](../../scripts/data/nigeria-constituencies-2023.json).
- **Local profiles (curated heuristic):** DICE/INEC 2023 presidential results by LGA are aggregated to each LGA-based constituency/district. DICE's LGA totals differ from the state reference only in Kano (APC +10,929 votes / valid votes), so each state's LGA votes are scaled to the existing state totals in `nigeria-2023.json`. Split-LGA votes are allocated to the two sibling federal constituencies in proportion to their official 2023 registered-voter totals. Each area's four-party vote shares (APC, PDP, LP, NNPP) are then mapped through the same documented party-to-bloc matrix as the state layer. These are **curated game constants**, not 2023 House/Senate results, survey data, census figures or forecasts. Because the split-LGA siblings receive the same vote shares, those five House pairs have identical profiles; all other House profiles and all 109 Senate profiles are distinct.

### Registered-voter weights and apportionment

| State / FCT | Geopolitical zone | Registered voters (2023) | House seats | Senate seats | 2023 state winner |
| --- | --- | ---: | ---: | ---: | --- |
| Abia | South East | 2,120,808 | 8 | 3 | LP |
| Adamawa | North East | 2,196,566 | 8 | 3 | PDP |
| Akwa Ibom | South South | 2,357,418 | 10 | 3 | PDP |
| Anambra | South East | 2,656,437 | 11 | 3 | LP |
| Bauchi | North East | 2,749,268 | 12 | 3 | PDP |
| Bayelsa | South South | 1,056,862 | 5 | 3 | PDP |
| Benue | North Central | 2,777,727 | 11 | 3 | APC |
| Borno | North East | 2,513,281 | 10 | 3 | APC |
| Cross River | South South | 1,766,466 | 8 | 3 | LP |
| Delta | South South | 3,221,697 | 10 | 3 | LP |
| Ebonyi | South East | 1,597,646 | 6 | 3 | LP |
| Edo | South South | 2,501,081 | 9 | 3 | LP |
| Ekiti | South West | 987,647 | 6 | 3 | APC |
| Enugu | South East | 2,112,793 | 8 | 3 | LP |
| Federal Capital Territory | North Central | 1,570,307 | 2 | 1 | LP |
| Gombe | North East | 1,575,794 | 6 | 3 | PDP |
| Imo | South East | 2,419,922 | 10 | 3 | LP |
| Jigawa | North West | 2,351,298 | 11 | 3 | APC |
| Kaduna | North West | 4,335,208 | 16 | 3 | PDP |
| Kano | North West | 5,921,370 | 24 | 3 | NNPP |
| Katsina | North West | 3,516,719 | 15 | 3 | PDP |
| Kebbi | North West | 2,032,041 | 8 | 3 | PDP |
| Kogi | North Central | 1,932,654 | 9 | 3 | APC |
| Kwara | North Central | 1,695,927 | 6 | 3 | APC |
| Lagos | South West | 7,060,195 | 24 | 3 | LP |
| Nasarawa | North Central | 1,899,244 | 5 | 3 | LP |
| Niger | North Central | 2,698,344 | 10 | 3 | APC |
| Ogun | South West | 2,688,305 | 9 | 3 | APC |
| Ondo | South West | 1,991,344 | 9 | 3 | APC |
| Osun | South West | 1,954,800 | 9 | 3 | PDP |
| Oyo | South West | 3,276,675 | 14 | 3 | APC |
| Plateau | North Central | 2,789,528 | 8 | 3 | LP |
| Rivers | South South | 3,537,190 | 13 | 3 | APC |
| Sokoto | North West | 2,172,056 | 11 | 3 | PDP |
| Taraba | North East | 2,022,374 | 6 | 3 | PDP |
| Yobe | North East | 1,485,146 | 6 | 3 | PDP |
| Zamfara | North West | 1,926,870 | 7 | 3 | APC |
| **Total** | | **93,469,008** | **360** | **109** | |

## Local bloc model and heuristic

`public/data/countries.json` defines five Nigeria blocs, balanced across the national values and weighted to match the registered-voter-weighted average of the state profiles:

| Bloc ID | Weight | Broad profile (curated) |
| --- | ---: | --- |
| `northern_traditionalists` | 0.2848 | Northern conservative/religious communities; traditional authority and rural economy |
| `middle_belt_communities` | 0.1755 | North-Central agrarian/plural communities; environment and federal balance |
| `southwest_yoruba_urban` | 0.2377 | South-West urban/commercial belt; trade, education and civic institutions |
| `southeast_igbo_traders` | 0.1737 | South-East commercial/enterprising communities; trade, self-help and reform |
| `niger_delta_communities` | 0.1283 | South-South oil-producing and riverine communities; resource/environmental justice |

Each state's `blocs` shares are a **curated game heuristic**, not survey, census or official demographic data. The builder takes the state's 2023 presidential votes for the four major parties (APC, PDP, LP, NNPP; total 23,377,466, which reconciles to the declared national totals) and maps each party's share through this documented party-to-bloc matrix:

| 2023 party | northern | middle belt | southwest | southeast | Niger Delta |
| --- | ---: | ---: | ---: | ---: | ---: |
| APC | 0.32 | 0.13 | 0.43 | 0.04 | 0.08 |
| PDP | 0.36 | 0.26 | 0.09 | 0.10 | 0.19 |
| LP | 0.09 | 0.16 | 0.16 | 0.44 | 0.15 |
| NNPP | 0.70 | 0.14 | 0.10 | 0.03 | 0.03 |

Rows sum to 1, so each state profile sums to 1 (4-decimal rounding, last bloc adjusted). Minor-party votes (648,474, about 2.7% of valid votes) are not itemised by state in the reference and are excluded before the four-party normalisation. Weighted by 2023 registered voters, the resulting national state-layer bloc shares are **northern traditionalists 28.48%, middle belt 17.55%, south-west urban 23.77%, south-east traders 17.37%, Niger Delta 12.83%**. The 360 House and 109 Senate profiles apply the same matrix to the DICE/INEC 2023 LGA-level presidential votes aggregated to each constituency or district (scaled to the state reference totals and, for split LGAs, allocated by registered-voter share); they are local geographic heuristics, not official results.

## Game implementation and limitations

- **Presidential system:** `PRESIDENTIAL_COUNTRIES` includes `NIGERIA`; `presidentialSystemForCountry('NIGERIA')` is **`plurality-spread`** (label **Qualified plurality · 25% spread**; summary **Qualified plurality · 25% in 25 of 37 state/FCT units**). The first election gives the presidency to the national vote leader with at least 25% in at least 25 of 37 units (or, with exactly two candidates, a strict majority plus the spread). If nobody qualifies, the engine selects the second-election challenger by **strict state majorities** (`> 50%`, not state plurality), breaks ties by total votes, and simulates the second election from the electorate's preferences between the two candidates; a majority plus spread elects in that second election. If neither qualifies, a third election between the same two resolves by simple majority. The result snapshot stores `firstRound`, optional `secondRound`, optional `thirdRound`, `finalistIds` and `runoff`.
- **Map/projection/reveal:** `projectPresidentialRegions` projects the national race onto the 37 units from each state's five-bloc profile and the poll's per-bloc party support; weighted state shares sum to 100% and the registered-voter-weighted average is anchored to the national vote shares. Declaration Night reveals all 37 units from widest lead to closest. The state map never elects the President.
- **Withdrawals:** because the first ballot is a nationwide single-round plurality, Nigeria uses the single-round withdrawal framework (`singleRound`, 10% threshold and 1.5× pressure/withdrawal chances). Withdrawing candidates and endorsements are preserved in saves.
- **House of Representatives (`district-fptp`, primary parliamentary mode):** `modes[0]` and the first offered parliamentary mode is `district-fptp` labelled **House of Representatives — First Past the Post**, using the 360-district mode layer and 37 state metadata groups (summing to 360 House seats). Each district is winner-take-all FPTP; 181 seats form a majority. Tactical squeeze and local incumbent advantage apply as in other FPTP modes.
- **Senate (`district-block`):** the second mode uses a 109-district mode layer labelled **Senate — First Past the Post**, with one single-member seat per senatorial district (three per state, one for the FCT) and 37 state metadata groups (summing to 109). Because the game has no second FPTP mode key, `district-block` supplies the winner-take-all semantics for one-seat districts; modeInfo and source notes document this explicitly. 55 seats form a majority.
- **State scopes and layers:** the base 37-state layer, House layer and Senate layer all set `nation: "Nigeria"` and `region` to the canonical state/FCT name, so state-level party scopes match consistently. The base layer holds 37 metadata groups carrying the House apportionment per state; both mode layers replace geometry and groups through `modeLayers`. The generic `national-pr` mode remains available as the third mode/fallback.
- **Candidate and ticket abstraction:** the bundled Nigeria roster has APC, PDP and LP; each party leader is the presidential candidate or parliamentary standard-bearer. The real 2023/2027 ballots had many more parties (18 presidential candidates in 2027), independent candidates, party primaries and INEC nomination/eligibility rules; none of those are modelled. No 2027 election had been held as of 29 December 2026.
- **Tie-breaks and INEC rule 70:** INEC regulation 70 would order a fresh election if two or more candidates tie for the highest votes. The game instead uses deterministic votes-then-candidate-ID ordering for exact first-place, constituency and third-election ties (documented simplification). State-majority ties in s. 134(3)(b) follow the Constitution's total-votes tie-break, with lower candidate ID as a final fallback.
- **Contained second and third elections:** the game has no separate polling weeks or events between elections; both are simulated at the final result from the same electorate. The constitutional 21-day intervals are recorded in copy but not campaign-week timing. Opinion polling and the maps are local projections, not official results or forecasts.
- **Geometry limitations:** both parliamentary layers are LGA-derived display geometry (`mapKind: "admin"`), not official ward-level INEC boundary lines. The five split LGAs are not subdivided in the open EzyMaps layer, so their ten federal constituencies overlap and share local profiles; ten federal constituencies cross the LGA groupings of two senatorial districts in the source; the Borno `FC074`/`FC075` EzyMaps label swap is corrected in the builder. The two layers are dissolved independently from the same LGA source; no ward-level or polling-unit geometry is used.

## Regeneration and verification

```bash
python3 scripts/build-nigeria-district-data.py   # fetches/caches NGA ADM1 + EzyMaps LGA GeoJSON, replaces only countries.NIGERIA
node scripts/verify-nigeria-districts.mjs        # presidential rules + 37 units + House/Senate layers, weights, profiles, scopes, allocations, saves
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder reads [`scripts/data/nigeria-2023.json`](../../scripts/data/nigeria-2023.json) and [`scripts/data/nigeria-constituencies-2023.json`](../../scripts/data/nigeria-constituencies-2023.json), fetches/caches the geoBoundaries and EzyMaps GeoJSON under `/tmp/opencode/geo/nigeria/` (not committed), and preserves all other countries in `src/data/districts.json`. The verifier checks the 37 state/FCT geometry and bounds, north-up/west-left orientation, INEC weights, five-bloc reproduction of the state and constituency heuristics, national bloc-weight anchoring, real-map projection/reveal, the 25-of-37 spread boundary, inclusive 25% state threshold, two-candidate majority rule, second-election selection tie-breaks, a second-election pass fixture, the section 134(5) third-election fallback, withdrawal wiring, save round-trips and continuation, plus the 360-seat House and 109-seat Senate mode layers: reference/weight/vote reconciliation, 37 state groups, 5 split-LGA coextensive pairs, unique Senate profiles, state-level scopes, 181/55 majority allocation fixtures and parliamentary save round-trips.
