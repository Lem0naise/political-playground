# Nigeria presidential map (36 states and the Federal Capital Territory)

Nigeria's `NIGERIA` entry in [`src/data/districts.json`](../../src/data/districts.json) is a **presidential-only local projection layer**: the 36 states and the Federal Capital Territory (FCT), Abuja, as **37 state-equivalent map units**. Nigeria's President is elected in a single nationwide contest under section 134 of the 1999 Constitution (as amended), and the state map displays projected local support; it is not an electoral college. Nigeria does not offer a parliamentary district mode in the game, so its `modes` are `["national-pr"]` and it has no seat groups (`groups: []`).

## Current law and sources (checked 27 December 2026)

- **Constitution of the Federal Republic of Nigeria, 1999 (as amended), section 134:**
  - **Two candidates — s. 134(1):** a candidate is duly elected with a **majority of votes cast** and **not less than one-quarter (25%) of the votes cast in each of at least two-thirds of all the States in the Federation and the Federal Capital Territory, Abuja**.
  - **More than two candidates — s. 134(2):** a candidate is duly elected with the **highest number of votes cast** and the same **25% spread** across at least two-thirds of the states and the FCT.
  - **Second election — s. 134(3)–(4):** if nobody is duly elected under s. 134(2), INEC holds a **second election within 21 days** between only two candidates: (a) the candidate with the highest number of votes at the first election, and (b) among the remaining candidates, the one with **a majority of votes in the highest number of States**. If several remaining candidates tie on state majorities, the one with the **highest total votes** at the first election is selected. In the second election, a candidate is elected only with a **majority of votes cast** and the same **25% spread**.
  - **Third election — s. 134(5):** if no candidate is duly elected under s. 134(4), INEC holds **another election within 21 days between the same two candidates**; a candidate is then elected with a **majority of the votes cast** (a simple majority, with no spread condition).
- **FCT counting — implementation choice:** Nigeria has 36 states plus the FCT. Section 299 of the Constitution applies the Constitution to the FCT as if it were one of the States, and **INEC's 2026 Regulations and Guidelines, regulation 69(iii)**, state that in computing the presidential result the FCT shall be regarded as a State under sections 134 and 299. The **Supreme Court on 26 October 2023** (appeal from the Presidential Election Petition Court in *Obi v. INEC*) upheld that the FCT has no special status and is treated as a state for the 25% computation, so 25% in Abuja is not a separate mandatory condition. Because two-thirds of 37 state-equivalent units is 24.666…, this implementation requires **at least 25 qualifying units** (any 25 among the 36 states and the FCT): a candidate with 25% in 24 states and not the FCT fails; a candidate with 24 states plus the FCT passes; a candidate with 25 states and no FCT passes. This is documented as the game's reading of the Supreme Court/INEC position; some commentary phrases the same threshold as "24 of 36 states plus the FCT" or "25 of 37 units".
- **Timing:** the original 1999 text gave seven days for the second and third elections. The **Constitution (Fourth Alteration, No. 9) Act, 2017** (commenced 7 June 2018) substituted **21 days** in both section 134(4) and (5). INEC's 2026 regulations, regulation 71, likewise describe a run-off within 21 days in line with section 134(2)–(5).
- **INEC 2027 calendar:** INEC's official election calendar lists the **Presidential and National Assembly elections on Saturday 16 January 2027** and the governorship/State Assembly elections on **Saturday 6 February 2027**. INEC's final presidential candidate list (published 12 September 2026) had 18 candidates. The date was moved from 20 February 2027 after the Electoral Act 2026 shortened the timetable.
- **2023 election context:** the last presidential election was held on 25 February 2023. INEC declared Bola Tinubu (APC) elected on 1 March 2023 with **8,794,726** votes (36.61%) against Atiku Abubakar (PDP) **6,984,520** (29.07%) and Peter Obi (LP) **6,101,533** (25.40%); Rabiu Kwankwaso (NNPP) polled 1,496,687 and other candidates 648,474. Valid votes totalled **24,025,940** from **93,469,008** registered voters. Obi carried 11 states plus the FCT, APC carried 12 states, PDP 12 states and NNPP 1 state (Kano). No second election has ever been held under the 1999 Constitution.

### Sources (checked 27 December 2026)

- 1999 Constitution, s. 134 (consolidated amended text, including 21-day wording): <https://www.lawglobalhub.com/section-134-of-the-1999-constitution-of-nigeria-updated> (reproducing the Policy and Legal Advocacy Centre text); cross-checked at <https://repo.podus.ai/laws/constitution-of-the-federal-republic-of-nigeria/section/134> and the Constitution Project's *Nigeria 1999 (rev. 2023)* PDF: <https://www.constituteproject.org/constitution/Nigeria_2023.pdf>.
- Constitution (Fourth Alteration, No. 9) Act, 2017 (seven → twenty-one days in ss. 134(4)–(5)): <https://placng.org/i/wp-content/uploads/2021/05/Political-Parties-and-Electoral-Matters-Fourth-Alteration-No.-9-Act.pdf>.
- INEC, *Regulations and Guidelines for the Conduct of Elections, 2026* (regs 69–71; FCT regarded as a State; 21-day run-off): <https://placng.org/i/wp-content/uploads/2026/12/Electoral-Act-2026-Including-INEC-Regulations-and-Guidelines-for-the-Conduct-of-Elections-2026.pdf>.
- INEC official election calendar (Presidential/National Assembly 16 January 2027): <https://www.inecnigeria.org/elections/calendar>; INEC revised timetable reported/republished: <https://thenigerialawyer.com/wp-content/uploads/2026/02/inec3.pdf>.
- Supreme Court, 26 October 2023, FCT equal to a state for the 25% spread (no separate Abuja requirement): <https://thenigerialawyer.com/supreme-court-affirms-tinubus-victory-says-fct-has-no-special-status/>; report of the judgment: <https://www.yusufali.net/reports/obi_v_inec_2023_no1_19_NWLR_pt1834.pdf>.
- INEC, *Registered Voters & PVCs Collected for the 2023 General Election* (state table, total **93,469,008**): <https://inecnigeria.org/documents/PVCs-Collected-Registered-Voters.pdf>.
- 2023 presidential results by state for the four major parties (APC, PDP, LP, NNPP), reconciling exactly to INEC's declared national totals of 8,794,726 / 6,984,520 / 6,101,533 / 1,496,687: <https://openpolls.africa/elections/2023/president>, cross-checked against <https://en.wikipedia.org/wiki/2023_Nigerian_presidential_election>.
- Geometry: **geoBoundaries NGA ADM1** (boundary ID `NGA-ADM1-27671186`, boundary year 2022, source **GRID3**, licence **Creative Commons Attribution 4.0 International**, 37 features): <https://www.geoboundaries.org/api/current/gbOpen/NGA/ADM1/>; source dataset <https://data.grid3.org/datasets/grid3-nigeria-state-boundaries/explore>.

## Map geometry, projection and weights

- **Geometry:** the 37 administrative state/FCT polygons from geoBoundaries `NGA ADM1` simplified GeoJSON, cached at `/tmp/opencode/geo/nigeria/nga-adm1-simplified.geojson` (not committed). The source's `Abuja Federal Capital Territory` feature is mapped to the `federal-capital-territory` unit; all other `shapeName` values are the 36 state names. `mapKind` is **`admin`**: these are administrative state boundaries, not a dedicated INEC ward/polling-unit or presidential-election boundary layer.
- **Projection:** north-up equirectangular at the layer's mid-latitude (~9.5°N), `x = lon × cos(mid_lat)`, `y = −lat` (SVG y grows down), fitted into the shared **1000 × 700** viewBox with 22 px padding. Shapely simplification tolerance 0.18 preserves topology and keeps small states (Lagos, Imo, FCT, Anambra, Ekiti) as distinct clickable polygons. Labels are representative points of each polygon's largest retained part; paths total ~125,000 characters. No insets are needed: all 36 states and the FCT are on one continuous map.
- **Weights:** official **INEC 2023 general-election registered voters by state** (total **93,469,008**), not the 2006 census (Nigeria's latest official census). These are stored in [`scripts/data/nigeria-2023.json`](../../scripts/data/nigeria-2023.json) with each state's 2023 major-party votes and sources.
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

### Registered-voter weights and 2023 winner context

| State / FCT | Geopolitical zone | Registered voters (2023) | 2023 state winner |
| --- | --- | ---: | --- |
| Abia | South East | 2,120,808 | LP |
| Adamawa | North East | 2,196,566 | PDP |
| Akwa Ibom | South South | 2,357,418 | PDP |
| Anambra | South East | 2,656,437 | LP |
| Bauchi | North East | 2,749,268 | PDP |
| Bayelsa | South South | 1,056,862 | PDP |
| Benue | North Central | 2,777,727 | APC |
| Borno | North East | 2,513,281 | APC |
| Cross River | South South | 1,766,466 | LP |
| Delta | South South | 3,221,697 | LP |
| Ebonyi | South East | 1,597,646 | LP |
| Edo | South South | 2,501,081 | LP |
| Ekiti | South West | 987,647 | APC |
| Enugu | South East | 2,112,793 | LP |
| Federal Capital Territory | North Central | 1,570,307 | LP |
| Gombe | North East | 1,575,794 | PDP |
| Imo | South East | 2,419,922 | LP |
| Jigawa | North West | 2,351,298 | APC |
| Kaduna | North West | 4,335,208 | PDP |
| Kano | North West | 5,921,370 | NNPP |
| Katsina | North West | 3,516,719 | PDP |
| Kebbi | North West | 2,032,041 | PDP |
| Kogi | North Central | 1,932,654 | APC |
| Kwara | North Central | 1,695,927 | APC |
| Lagos | South West | 7,060,195 | LP |
| Nasarawa | North Central | 1,899,244 | LP |
| Niger | North Central | 2,698,344 | APC |
| Ogun | South West | 2,688,305 | APC |
| Ondo | South West | 1,991,344 | APC |
| Osun | South West | 1,954,800 | PDP |
| Oyo | South West | 3,276,675 | APC |
| Plateau | North Central | 2,789,528 | LP |
| Rivers | South South | 3,537,190 | APC |
| Sokoto | North West | 2,172,056 | PDP |
| Taraba | North East | 2,022,374 | PDP |
| Yobe | North East | 1,485,146 | PDP |
| Zamfara | North West | 1,926,870 | APC |
| **Total** | | **93,469,008** | |

## Local bloc model and heuristic

`public/data/countries.json` now defines five Nigeria blocs, balanced across the national values and weighted to match the registered-voter-weighted average of the state profiles derived below:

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

Rows sum to 1, so each state profile sums to 1 (4-decimal rounding, last bloc adjusted). Minor-party votes (648,474, about 2.7% of valid votes) are not itemised by state in the reference and are excluded before the four-party normalisation. Weighted by 2023 registered voters, the resulting national bloc shares are **northern traditionalists 28.48%, middle belt 17.55%, south-west urban 23.77%, south-east traders 17.37%, Niger Delta 12.83%**. State profiles vary with local 2023 voting (for example, Kano has ~54.7% `northern_traditionalists`, Enugu ~42.2% `southeast_igbo_traders`, Lagos ~28.0% `southwest_yoruba_urban`).

## Game implementation and limitations

- **Presidential system:** `PRESIDENTIAL_COUNTRIES` includes `NIGERIA`; `presidentialSystemForCountry('NIGERIA')` is **`plurality-spread`** (label **Qualified plurality · 25% spread**; summary **Qualified plurality · 25% in 25 of 37 state/FCT units**). The first election gives the presidency to the national vote leader with at least 25% in at least 25 of 37 units (or, with exactly two candidates, a strict majority plus the spread). If nobody qualifies, the engine selects the second-election challenger by **strict state majorities** (`> 50%`, not state plurality), breaks ties by total votes, and simulates the second election from the electorate's preferences between the two candidates; a majority plus spread elects in that second election. If neither qualifies, a third election between the same two resolves by simple majority. The result snapshot stores `firstRound`, optional `secondRound`, optional `thirdRound`, `finalistIds` and `runoff`; saves normalise `system: "plurality-spread"`, preserve all three stages and default legacy Nigeria saves to `plurality-spread`.
- **Map/projection/reveal:** `projectPresidentialRegions` projects the national race onto the 37 units from each state's five-bloc profile and the poll's per-bloc party support; weighted state shares sum to 100% and the registered-voter-weighted average is anchored to the national vote shares. Declaration Night reveals all 37 units from widest lead to closest. The state map never elects the President.
- **Withdrawals:** because the first ballot is a nationwide single-round plurality, Nigeria uses the single-round withdrawal framework (`singleRound`, 10% threshold and 1.5× pressure/withdrawal chances). Withdrawing candidates and endorsements are preserved in saves.
- **No parliamentary mode:** `modes: ["national-pr"]` only; there is no bundled House of Representatives or Senate district allocation. The empty `groups` array is a map-only configuration validated by `scripts/validate-data.mjs`; the generic `national-pr` mode remains available as the game's parliamentary fallback.
- **Candidate and ticket abstraction:** the bundled Nigeria roster has APC, PDP and LP; each party leader is the presidential candidate. The real 2023/2027 ballots had many more parties (18 presidential candidates in 2027), vice-presidential running mates on joint tickets, party primaries and INEC nomination/eligibility rules; none of those are modelled.
- **Tie-breaks and INEC rule 70:** INEC regulation 70 would order a fresh election if two or more candidates tie for the highest votes. The game instead uses deterministic votes-then-candidate-ID ordering for exact first-place and third-election ties (documented simplification). State-majority ties in s. 134(3)(b) follow the Constitution's total-votes tie-break, with lower candidate ID as a final fallback.
- **Contained second and third elections:** the game has no separate polling weeks or events between elections; both are simulated at the final result from the same electorate. The constitutional 21-day intervals are recorded in copy but not campaign-week timing. Opinion polling and the map are local projections, not official results or forecasts.

## Regeneration and verification

```bash
python3 scripts/build-nigeria-district-data.py   # fetches/caches NGA ADM1, replaces only countries.NIGERIA
node scripts/verify-nigeria-districts.mjs        # rule/copy/geometry/weights/blocs/projection/reveal/fixtures/saves
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder reads [`scripts/data/nigeria-2023.json`](../../scripts/data/nigeria-2023.json) and preserves all other countries in `src/data/districts.json`. The verifier checks the 37 state/FCT geometry and bounds, north-up/west-left orientation, INEC weights, five-bloc reproduction of the reference heuristic, national bloc-weight anchoring, real-map projection/reveal, the 25-of-37 spread boundary, inclusive 25% state threshold, two-candidate majority rule, second-election selection tie-breaks, a second-election pass fixture, the section 134(5) third-election fallback, withdrawal wiring, save round-trips and continuation.
