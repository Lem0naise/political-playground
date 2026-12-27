# Ireland county map and presidential approximation

The `IRELAND` entry in [`src/data/districts.json`](../../src/data/districts.json) adds a real-geography layer of **26 administrative counties** for the standalone **Presidential election** campaign. The map is **not** a parliamentary district system: Ireland's `modes` array is `["national-pr"]`, so the existing parliamentary campaign remains the generic **National vote share** mode. The map exists to project, display and reveal the presidential vote across counties.

> **Explicit approximation warning.** In law the President of Ireland is directly elected using **proportional representation by means of the single transferable vote in a single-seat contest (PR-STV)** — effectively **instant-runoff voting (IRV)**. The game registers Ireland with `PresidentialSystem: "two-round"` and counts a synthetic two-round runoff because the engine only supports two-round, Electoral College and plurality presidential systems. **That is not the real Irish counting rule and is an explicitly inaccurate approximation.** Every relevant setup summary, card, explainer, candidate explainer, campaign/results notice, this page and the changelog says so. The real rule is described below.

## Current law and 2025 election (checked 27 December 2026)

- **Direct election and voting system.** Article 12.2 of the Constitution of Ireland (Bunreacht na hÉireann) provides that the President is elected by direct vote of the people, by secret ballot, on the system of proportional representation by means of the single transferable vote. For a single-seat election this is instant-runoff voting: voters rank candidates in order of preference; first preferences are counted; a candidate who reaches the quota is elected; otherwise the lowest candidate is excluded and their ballots transfer to the next available preference, repeating until a candidate reaches the quota or is the last remaining. The statutory count is governed by the Presidential Elections Act 1993.
- **Quota.** The Electoral Commission explains that the presidential quota is **50% of the total valid poll plus one vote** (for a single seat, `floor(valid / (1 + 1)) + 1`). A candidate can also be elected without reaching the quota if all other candidates have been eliminated. In a three-candidate race a candidate above 50% of first preferences is elected on the first count without any transfers.
- **Term and re-election.** Article 12.3 provides a **seven-year term**; a person who holds or has held office may be re-elected **once, but only once** (maximum two terms). Article 12.3.3 requires a presidential election within the 60 days before the term expires (or within 60 days after a death, resignation, removal or permanent incapacity).
- **Eligibility and nomination.** Article 12.4: every citizen who has reached age 35 is eligible; a candidate (other than a former or retiring President, who may nominate themselves) must be nominated by at least **20 members of either House of the Oireachtas** or by the councils of at least **four administrative counties** (including county boroughs/city councils). Each subscriber may nominate only one candidate. Where only one candidate is nominated, **no ballot is necessary**: the candidate is declared elected. The last walkover was Mary McAleese in November 2004.
- **Role.** The President is Ireland's head of state; the office is largely ceremonial and the Government is led by the **Taoiseach**. Presidential elections are standalone and do not elect parliamentary seats.
- **2025 presidential election.** Polling was held on **Friday 24 October 2025**. The official result was: electorate **3,614,450**; total poll **1,656,436** (turnout **45.83%**); valid poll **1,442,698**; spoiled votes **213,738** (12.90%, a record driven in part by a spoil-the-vote campaign); quota **721,350**. **Catherine Connolly** (Independent, nominated by Oireachtas members from Sinn Féin, Labour, the Social Democrats, People Before Profit–Solidarity, the Green Party and others) was elected on the **first count** with **914,143** first-preference votes (**63.36%**). Heather Humphreys (Fine Gael) received **424,987** (**29.46%**) and Jim Gavin (Fianna Fáil) **103,568** (**7.18%**); Gavin discontinued his campaign on 5 October 2025 but remained on the ballot because nominations had already closed. Connolly was inaugurated on **11 November 2025**; her seven-year term runs to November 2032, with the next election required within the 60 days before the term expires (the exact 2032 polling date had not been announced as of 27 December 2026).
- **2026 status.** No amendment to Article 12's direct-election/PR-STV/term rules or to the Presidential Elections Act 1993's counting rule was identified as of **27 December 2026**. The `countries.json` head-of-state string was updated to **Catherine Connolly**.

### Primary legal and official sources

- Constitution of Ireland, Articles 12–14, enrolled text at the Irish Statute Book (Office of the Attorney General; January 2020 edition, checked 27 December 2026): <https://www.irishstatutebook.ie/eli/cons/en/html>.
- Presidential Elections Act 1993 (Irish Statute Book, checked 27 December 2026): <https://www.irishstatutebook.ie/eli/1993/act/28/enacted/en/html>.
- Electoral Commission, *Presidential election* (checked 27 December 2026): <https://www.electoralcommission.ie/presidential-elections/>; *Ireland's voting system* (PR-STV, quota, transfers): <https://www.electoralcommission.ie/irelands-voting-system/>; *Easy-to-Read Presidential Election* (50% + 1 quota): <https://www.electoralcommission.ie/app/uploads/2025/08/ETR-Presidential_Election_EN-V2_tagged.pdf>.
- Citizens Information, *Presidential elections in Ireland* (page edited 3 November 2025; checked 27 December 2026): <https://www.citizensinformation.ie/en/government-in-ireland/elections-and-referenda/types-of-elections-and-referendums/presidential-election/>; *Proportional representation*: <https://www.citizensinformation.ie/en/government-in-ireland/elections-and-referenda/voting/proportional-representation/>.
- Official 2025 result, Presidential Returning Officer: <https://www.presidentialelection.ie/2025-presidential-election/index.html> and result press release (25 October 2025): <https://www.presidentialelection.ie/wp-content/uploads/2025/10/Presidential-Election-2025-result-press-release-1.pdf>.
- ODIHR, *Ireland — Presidential Election 24 October 2025: Election Assessment Mission Final Report* (27 July 2026), including the final results annex: <https://odihr.osce.org/sites/default/files/documents/official_documents/2026/07/IRL%20Presidential%202025_EAM%20final%20report_27.07.2026.pdf>.
- Consolidated context: Wikipedia, *2025 Irish presidential election* (accessed 27 December 2026): <https://en.wikipedia.org/wiki/2025_Irish_presidential_election>.

## How the game models the presidential campaign

- **Registration.** `PRESIDENTIAL_COUNTRIES` includes `IRELAND`, and `PRESIDENTIAL_SYSTEMS.IRELAND` is `"two-round"`. `presidentialSystemForCountry('IRELAND')` and legacy presidential results without a stored system resolve to `"two-round"` for engine compatibility only.
- **Explicit, visible approximation.** The setup summary reads **“Approx. two-round only · real system: STV/IRV”**; the system label reads **“Approx. two-round (real: STV/IRV)”**; the setup card states in terms that the two-round runoff is **not accurate** and explains PR-STV/IRV, the quota, elimination/transfers, the seven-year/two-term rule and the single-nomination walkover; the campaign explainer adds Article 12, eligibility/nominations, the largely ceremonial role, the 2025 result and the 26-county projection-only caveat; the candidate explainer flags the inaccurate approximation and the candidate abstraction. The Campaign Desk and results screen also show a short approximation notice.
- **Engine behaviour (the approximation).** At the final poll, a candidate with strictly more than 50% wins round one (`system: "two-round"`, `runoff: false`); exactly 50% triggers a runoff between the top two. If a runoff is needed, it is simulated directly from the actual synthetic electorate's preferences between the two finalists using the same voting model, with first-round-to-runoff transfer flows; there is no separate second-round campaign. This differs from real IRV whenever three or more candidates matter and transfers/eliminations decide the result: real voters rank candidates and no separate "runoff" round occurs. In 2025 the real election was decided on the first count because Connolly exceeded 50%, which happens to resemble the game's first-round path, but that is coincidence, not accuracy.
- **Counties as a reporting/projection layer.** `countries.IRELAND` sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "county", many: "counties" }`. All 26 county polygons are one unit each. Campaign projection uses each county's local voter-bloc mix and the poll's per-bloc party support, normalises every county to 100%, and anchors the population-weighted average to the national poll shares. Results store the 26-county breakdown; `buildPresidentialRevealPlan` produces a **26-step Declaration Night reveal** ordered from widest lead to closest; `summarizePresidentialUnits` produces per-candidate best county/units won/closest win or miss and overall closest/most one-sided county; `presidentialMapUnits` returns the 26 named counties. Counties are **not** an electoral college and do not elect the President: the contest is a single nationwide vote. The 2025 official result was declared by 43 Dáil constituencies, not counties; the county layer is an analytical display over administrative geography.
- **Withdrawals, continuation and saves.** The shared presidential withdrawal framework applies (5% threshold, pressure/withdrawal polls, optional endorsement, protected player, minimum field). The generic Continue action starts the next presidential election with the same roster and records the winner as incumbent president. Save normalization forces `national-pr`, clears parliamentary district artifacts/scopes, preserves the two-round system and 26-county breakdowns/transfers/withdrawals; legacy Ireland presidential saves without a system default to `two-round`.

### Limitations of the presidential mode

- **The counting rule is wrong on purpose for now.** Two-round majority/runoff is used only because the engine has no ranked-choice/STV count. Ranked ballots, preference transfers, surpluses, elimination order, the 50% + 1 quota, non-transferable ballots and the walkover rule for a single nomination are **not simulated**. The game also keeps at least two candidates and removing a withdrawn candidate differs from real law (in 2025 Jim Gavin remained on the ballot after discontinuing his campaign).
- **Party leaders stand as candidates.** Each bundled party's leader is treated as the presidential candidate (Sinn Féin, Fine Gael, Fianna Fáil, Labour in the default roster). Independents, the 2025 candidate field, party/council nomination procedures (20 Oireachtas members, four local authorities, self-nomination by a former/retiring President), age-35/citizenship eligibility, the two-term limit, campaign finance, free airtime, postal/special voters and the largely ceremonial role of the President are not modelled.
- **Independent/third-party and non-party votes in the local profiles are heuristic**, and the county layer is not official presidential geography. See the limitations below.

## Geometry and provenance

- **Source:** geoBoundaries **IRL ADM1** (`boundaryYearRepresented` 2024), source **Ordnance Survey Ireland (OSI)**, licence **Creative Commons Attribution 4.0 (CC BY 4.0)**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/IRL/ADM1/>; source dataset: <https://data-osi.opendata.arcgis.com/datasets/osi::counties-national-statutory-boundaries-ungeneralised-2024/explore>. Simplified geometry is fetched to `/tmp/opencode/geo/ireland/irl-adm1.geojson` (not committed).
- **Features:** 26 county polygons, matched from `shapeName` (`Carlow`, `Cavan`, …, `Wicklow`) to stable lowercase IDs. The layer covers the 26 counties of the Republic of Ireland and excludes Northern Ireland; no synthetic or overseas tiles are needed.
- **Projection and simplification:** equirectangular at the mid-latitude of the layer, `x = lon × cos(midLat)`, `y = −lat` (north-up in SVG), fitted into the shared `1000 × 700` viewBox with 24 units padding; Shapely simplification tolerance 0.35 with topology preserved; exterior rings only; detached parts under 0.15 projected square units dropped; labels are representative points of each county's largest kept polygon. All 26 paths total about 126.5k characters.
- **`mapKind: "admin"`:** the geometry is the official administrative county layer, not a presidential electoral-boundary dataset (the presidential election is a single nationwide contest). No boundary geometry was invented.

## Weights

Map weights are **CSO Census 2022 county populations** (Census of Population, 3 April 2022, table **F1004A** / **F1001**, both sexes, persons present on census night; <https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/F1004A/CSV/1.0/en>, CC BY 4.0, checked 27 December 2026). The 26 counties total **5,149,139**, matching the official State total. Census 2022 populations are used as the game's population proxy for anchoring county projections and Declaration Night live shares; they are not the 2025 presidential electorate (3,614,450 registered voters), whose county breakdown is not used here.

| County (ID) | 2022 population | County (ID) | 2022 population |
| --- | ---: | --- | ---: |
| Carlow (`carlow`) | 61,968 | Longford (`longford`) | 46,751 |
| Cavan (`cavan`) | 81,704 | Louth (`louth`) | 139,703 |
| Clare (`clare`) | 127,938 | Mayo (`mayo`) | 137,970 |
| Cork (`cork`) | 584,156 | Meath (`meath`) | 220,826 |
| Donegal (`donegal`) | 167,084 | Monaghan (`monaghan`) | 65,288 |
| Dublin (`dublin`) | 1,458,154 | Offaly (`offaly`) | 83,150 |
| Galway (`galway`) | 277,737 | Roscommon (`roscommon`) | 70,259 |
| Kerry (`kerry`) | 156,458 | Sligo (`sligo`) | 70,198 |
| Kildare (`kildare`) | 247,774 | Tipperary (`tipperary`) | 167,895 |
| Kilkenny (`kilkenny`) | 104,160 | Waterford (`waterford`) | 127,363 |
| Laois (`laois`) | 91,877 | Westmeath (`westmeath`) | 96,221 |
| Leitrim (`leitrim`) | 35,199 | Wexford (`wexford`) | 163,919 |
| Limerick (`limerick`) | 209,536 | Wicklow (`wicklow`) | 155,851 |
| | | **Total** | **5,149,139** |

## Local bloc approximation (curated heuristic)

The five county `blocs` are a **curated historical heuristic**, not survey data, polling, census demographics or official presidential results. They are derived from the **29 November 2024 Dáil general election** first-preference shares by the 43 Dáil constituencies (174 seats; 2,202,454 valid ballots), committed in [`scripts/data/ireland-2024-general.json`](../../scripts/data/ireland-2024-general.json). The 2024 general election is used rather than the 2025 presidential result because it provides party-level geography across all 43 constituencies, whereas the 2025 presidential election had only three candidates and was decided on the first count. The 2025 result is retained in the snapshot and cited in the copy as context and as the source of the current head of state.

- **Official source:** Department of Housing, Local Government and Heritage (DHLGH) Open Data, *34th Dáil General Election Results 29 November 2024* (`2024-dail-general-election-results.xlsx`, CC BY-SA 4.0, checked 27 December 2026): <https://opendata.housing.gov.ie/en_GB/dataset/34th-dail-general-election-29-november-2024-election-results>. Constituency names/areas are checked against the Electoral (Amendment) Act 2023 Schedule: <https://www.irishstatutebook.ie/eli/2023/act/40/schedule/enacted/en/html>. The consolidated constituency table at <https://en.wikipedia.org/wiki/2024_Irish_general_election> (accessed 27 December 2026) was used for transcription and cross-check; the constituency valid-ballot rows sum to 2,202,453 against the official 2,202,454 total (a one-ballot source-rounding difference retained in the snapshot rather than altered).

### County crosswalk

Each constituency's valid ballots and party shares are prorated to counties. Single-county constituencies go 100% to that county. Cross-county constituencies use the following documented allocations:

- **Carlow–Kilkenny:** Carlow 0.3730 / Kilkenny 0.6270 (2022 county populations).
- **Cavan–Monaghan:** Cavan 0.5558 / Monaghan 0.4442 (2022 populations).
- **Longford–Westmeath:** Longford 0.3270 / Westmeath 0.6730 (2022 populations).
- **Roscommon–Galway:** Roscommon 0.8292 / Galway 0.1708 (Electoral Commission 2023 review populations: all County Roscommon 70,259 plus 14,468 people in east Galway, total 84,727).
- **Sligo–Leitrim:** Sligo 0.6116 / Leitrim 0.3067 / Donegal 0.0817 (Electoral Commission 2023 review: Sligo 70,198 + Leitrim 35,199 + nine south Donegal EDs 9,384, total 114,781).
- **Wicklow–Wexford:** Wicklow 0.4179 / Wexford 0.5821 (Electoral Commission 2023 review transfers: 35,708 Wicklow + 49,743 Wexford, total 85,451).

Tiny boundary transfers are folded into the constituency's named county (for example the small Kilkenny EDs in Tipperary North and the one Meath ED in Louth). Because they share one 2024 constituency, Carlow/Kilkenny, Cavan/Monaghan, Longford/Westmeath and Sligo/Leitrim have identical county profiles; the remaining counties differ, giving 22 distinct profiles across 26 counties.

### Party-to-bloc heuristic

2024 first-preference shares (national: Fianna Fáil 21.86%, Sinn Féin 19.01%, Fine Gael 20.80%, Social Democrats 4.81%, Labour 4.65%, Independent Ireland 3.55%, People Before Profit–Solidarity 2.84%, Aontú 3.91%, Green Party 3.04%, Other 2.31%, Independents 13.20%) are mapped to Ireland's five game blocs:

| 2024 party/group | Game bloc |
| --- | --- |
| Fianna Fáil (FF) + Fine Gael (FG) | `civil_war_centrists` |
| Sinn Féin (SF) + Aontú (Aon) | `sovereigntist_republicans` |
| Social Democrats (SD) + Labour (Lab) + People Before Profit–Solidarity (PBP–S) + Green Party (GP) | `metropolitan_liberals` |
| Two-thirds of (Independent Ireland + Independents + Other) | `rural_agri_populists` |
| One-third of (Independent Ireland + Independents + Other) | `neutrality_hardliners` |

The split of the independent/other pool into `rural_agri_populists` and `neutrality_hardliners` is a modelling heuristic because no 2024 party corresponds directly to the game's neutrality bloc; it reflects the rural-independent and neutralist/anti-establishment strands in Irish politics. Each county's five shares are normalised and rounded to four decimals (the last absorbs rounding), and the builder applies a 0.2% floor if a bloc would be zero. The resulting population-weighted national mix is approximately **civil-war centrists 42.4%, sovereigntist republicans 22.9%, metropolitan liberals 16.1%, rural agri-populists 12.4%, neutrality hardliners 6.2%**, compared with the existing generic country weights 35 / 26 / 18 / 12 / 9. The difference reflects the 2024 general-election party result and the heuristic residual split, not an official calibration. Geography is still meaningful: Dublin and Kildare are metropolitan-leaning; Donegal, Cavan/Monaghan, Louth and Waterford lean sovereigntist-republican; Kerry, Tipperary, Roscommon, Offaly and Galway carry the strongest rural-populist shares; and inner-city/commuter differences remain approximate at county level.

## Regeneration and verification

```bash
python3 scripts/build-ireland-district-data.py
node scripts/verify-ireland-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

- **Builder:** `scripts/build-ireland-district-data.py` fetches/caches geoBoundaries IRL ADM1 under `/tmp/opencode/geo/ireland/`, validates the 26-county/5,149,139 census table and the 43-constituency/174-seat/2,202,454-ballot snapshot, recomputes the bloc heuristic and crosswalk, projects/simplifies geometry and replaces **only** `countries.IRELAND` in `src/data/districts.json` atomically (preserving all other countries and top-level fields). It writes `mapKind: "admin"`, `modes: ["national-pr"]`, `presidentialUnit: "district"`, `presidentialUnitLabels`, the 26 districts, and a single dormant 174-seat national group required by the schema (never used because `district-pr` is not offered).
- **Verifier:** `scripts/verify-ireland-districts.mjs` is an esbuild-bundled TypeScript harness wired into `npm run verify:districts` and `npm run verify`. It checks presidential registration/system/approximation copy (including STV/IRV, law, 2025 result and limitations), the 2025/2024 snapshot totals, 26 counties/weights/blocs/source/licence, exact recomputation of the 2024 bloc heuristic, map orientation, presidential weights/units, projection anchoring and variation, >50%/exact-50% boundaries, seeded runoff breakdowns and transfers, 26-step Declaration Night reveal/live convergence, highlights, withdrawals, save normalization/legacy defaults and continuation.
- **Licences:** geoBoundaries IRL ADM1 / Ordnance Survey Ireland CC BY 4.0; CSO Census 2022 CC BY 4.0; DHLGH 2024 election results CC BY-SA 4.0.

## Limitations and non-claims

- **Administrative geography, not official presidential boundaries.** The 26 counties are administrative units; a presidential election is one nationwide constituency and official 2025 counting was reported by 43 Dáil constituencies, not counties.
- **Curated local profiles.** County blocs are a 2024 general-election party-vote heuristic with population-prorated cross-county constituencies and an arbitrary independent/other split; they do not reproduce the 2025 presidential result by county, which would require a different three-candidate model, and are not survey/polling data. Seat allocations do not apply because no parliamentary district mode is offered.
- **Approximation in the count.** The engine's two-round runoff is not STV/IRV; transfers, rankings, the quota, elimination order and the one-nomination walkover are not simulated. The county projection and Declaration Night reveal work as a visual/analytical layer despite that approximate rule, but they do not make the count accurate.
- **2025 candidate field not modelled.** The default roster is the existing four-party Sinn Féin / Fine Gael / Fianna Fáil / Labour roster with party leaders as candidates; independents, Oireachtas/council nominations, eligibility, term limits, campaign finance and the ceremonial presidency are not modelled.
