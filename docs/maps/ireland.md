# Ireland: Dáil Éireann constituencies and presidential county map

The `IRELAND` entry in [`src/data/districts.json`](../../src/data/districts.json) carries **two map layers**:

- the parliamentary **Dáil Éireann** layer in `modeLayers["district-pr"]`: **43 official Dáil constituencies** electing **174 TDs** (3–5 seats each) under the Electoral (Amendment) Act 2023, modelled at party level with an explicitly labelled **Droop-quota approximation of PR-STV**; and
- the base **26 administrative counties** layer used only for the standalone **Presidential election** campaign, with `presidentialUnit: "district"` and county/counties labels. The base layer remains the generic **National vote share** parliamentary option as well as the presidential projection map.

`modes` is `["district-pr", "national-pr"]`; `modeLayers["district-pr"]` supplies the 43-constituency geometry and seat groups while the base `districts` array and `presidentialUnit` remain the 26 counties. `mapKind` is `"official"` because the Dáil layer uses official Tailte Éireann constituency boundaries; the base county layer is still general administrative geography, not official presidential boundaries.

> **Dáil approximation warning.** The real Dáil election is **proportional representation by means of the single transferable vote (PR-STV)** in 43 multi-member constituencies. The game engine has no candidate-level ranked-ballot STV count, so the `district-pr` mode used here is a **party-level first-preference approximation**: each constituency’s 3–5 seats are allocated by **Droop quota and largest remainder** from party first-preference shares. Preference transfers, candidate rankings, multiple candidates per party, surplus transfers, eliminations, the Ceann Comhairle’s automatic return and Seanad Éireann are **not modelled**. This is an honest approximation, not a full STV count, and its seat results will not always match the real STV outcome.

> **Explicit presidential approximation warning.** In law the President of Ireland is directly elected using **proportional representation by means of the single transferable vote in a single-seat contest (PR-STV)** — effectively **instant-runoff voting (IRV)**. The game registers Ireland with `PresidentialSystem: "two-round"` and counts a synthetic two-round runoff because the engine only supports two-round, Electoral College and plurality presidential systems. **That is not the real Irish counting rule and is an explicitly inaccurate approximation.** Every relevant setup summary, card, explainer, candidate explainer, campaign/results notice, this page and the changelog says so. The real rule is described below.

## Dáil Éireann law and 2024 election (checked 29 December 2026)

- **Chamber and constituencies.** Dáil Éireann currently has **174 TDs** elected from **43 multi-member constituencies**. The **Electoral (Amendment) Act 2023** (No. 40 of 2023) Schedule, implementing the Electoral Commission’s 2023 constituency review, sets out the constituencies and their seat allocations used at the **29 November 2024 general election** (34th Dáil): **13 three-seat, 15 four-seat and 15 five-seat constituencies**, totalling **174 seats**. A strict majority is **88 seats**. Article 16.2 of the Constitution requires Dáil constituencies to be revised at least once every twelve years, fixes a minimum of three members per constituency, and requires proportional representation by means of the single transferable vote.
- **Voting and count.** Each voter casts one vote, ranking candidates in order of preference. In each constituency a **Droop quota** (`floor(valid votes / (seats + 1)) + 1`) applies. Candidates reaching the quota are elected; surplus votes are transferred, and where seats remain the lowest candidate is eliminated and their ballots transfer to the next surviving preference, repeating until all seats in the constituency are filled. Candidates from the same party may stand against each other, and transfers between them and across parties are central to the real result.
- **Ceann Comhairle.** The outgoing Ceann Comhairle (Chairman of Dáil Éireann) is deemed re-elected without contest under section 36 of the Electoral Act 1992. In 2024 **Seán Ó Fearghaíl** (Fianna Fáil) was returned automatically for **Kildare South**, so 173 of the 174 seats were contested. Kildare South still returns four TDs in total; its 2024 contested poll and first-preference shares cover the other three seats. Official party totals (for example Fianna Fáil’s 48 seats) include the automatically returned Ceann Comhairle.
- **Seanad Éireann.** This ballot elects Dáil Éireann only. Seanad Éireann (the upper house: vocational panels, university constituencies and Taoiseach’s nominees) is not elected on the Dáil ballot and is **not modelled**.
- **2024 result.** The official 34th Dáil result was: electorate **3,715,285**; votes cast **2,218,302**; invalid **15,849**; valid poll **2,202,453**; turnout **59.71%**. Seats won (official Table 1(a), including the Ceann Comhairle): Fianna Fáil **48**, Sinn Féin **39**, Fine Gael **38**, Independents **16**, Social Democrats **11**, Labour **11**, Independent Ireland **4**, People Before Profit–Solidarity **3**, Aontú **2**, Green Party **1**, 100% Redress **1**. First-preference shares: Fianna Fáil 21.86%, Fine Gael 20.80%, Sinn Féin 19.01%, Independents 13.20%, Social Democrats 4.81%, Labour 4.65%, Aontú 3.91%, Independent Ireland 3.55%, Green Party 3.04%, People Before Profit–Solidarity 2.84%, other parties/groups about 2.33%. The 2024 snapshot in [`scripts/data/ireland-2024-general.json`](../../scripts/data/ireland-2024-general.json) stores each constituency’s seats, electorate, valid poll and party first-preference percentages; its national totals reconcile with the official DHLGH workbook.

### Primary Dáil sources

- Constitution of Ireland, Articles 12–14 (President) and 16 (Dáil Éireann), enrolled text at the Irish Statute Book (January 2020 edition, checked 29 December 2026): <https://www.irishstatutebook.ie/eli/cons/en/html>.
- Electoral (Amendment) Act 2023 (No. 40 of 2023), Schedule (Dáil constituencies), Irish Statute Book (checked 29 December 2026): <https://www.irishstatutebook.ie/eli/2023/act/40/schedule/enacted/en/html>.
- Electoral Act 1992, section 36 (re-election of outgoing Chairman of Dáil), Irish Statute Book (checked 29 December 2026): <https://www.irishstatutebook.ie/eli/1992/act/23/enacted/en/html>.
- Houses of the Oireachtas, *34th Dáil General Election Results, 29 November 2024* (published 2 April 2025), Tables 1(a) and 2 (checked 29 December 2026): <https://data.oireachtas.ie/ie/oireachtas/electoralProcess/electionResults/dail/2025/2025-04-02_34th-dail-general-election-results_en.pdf>.
- Department of Housing, Local Government and Heritage (DHLGH) Open Data, *34th Dáil General Election Results 29 November 2024* (`2024-dail-general-election-results.xlsx`, CC BY-SA 4.0, checked 29 December 2026): <https://opendata.housing.gov.ie/en_GB/dataset/34th-dail-general-election-29-november-2024-election-results>.
- Electoral Commission, *Constituency Review Report 2023* (checked 29 December 2026): <https://ec-report.s3.eu-west-1.amazonaws.com/constituency-review-report-2023.pdf>.
- Consolidated summary used for cross-checking the constituency table: Wikipedia, *2024 Irish general election* (accessed 29 December 2026): <https://en.wikipedia.org/wiki/2024_Irish_general_election>. Two electorate typos in the earlier snapshot were corrected against the official DHLGH workbook (Cork North-Central 103,250; Limerick City 77,735), giving the official electorate total 3,715,285.

## How the game models the Dáil

- **Mode registration.** `availableElectionModes('IRELAND')` returns `['district-pr', 'national-pr']`. `modeInfo['district-pr']` is labelled **“Dáil Éireann — party-level STV approximation”** and summarised as **“174 seats · 43 constituencies (3–5 seats) · party-level STV approximation · 88 majority”**. Its description states the real 43-constituency, 174-TD PR-STV law and names every unmodelled feature.
- **Seat allocation (the approximation).** `modeLayers['district-pr']` has one `DistrictGroup` per constituency, with `seats` equal to the constituency’s 3–5 TDs and `allocation: "droop-largest-remainder"`. In each constituency the engine computes `floor(valid votes / (seats + 1)) + 1`, gives every positive party list `floor(votes / quota)` seats, then fills remaining seats by highest surplus (`votes − seats × quota`, ties by votes then ID), matching the existing Droop/largest-remainder party-list allocator. This is a **party-level proxy for the first count**, not STV: it cannot transfer a surplus or an eliminated candidate’s ballots because the game holds one candidate per party and no ranked ballots. It is analogous in spirit to the documented party-level approximation used for Malta.
- **What is not modelled.** Multiple candidates per party, voter rankings and preference transfers, surpluses and their transfer methods, eliminations and transfer order, non-transferable ballots, the Ceann Comhairle’s automatic return (all four Kildare South seats are allocated from party shares), casual vacancies/by-elections, Seanad Éireann, candidate-level election expenses and the constitutional/statutory timing rules for Dáil dissolution are all outside the model. Do not read the model’s seat totals as a full PR-STV forecast or an election replay.
- **Default roster and local data.** The existing four-party Irish roster (Sinn Féin, Fine Gael, Fianna Fáil, Labour) is unchanged; the other 2024 parties, groups and independents shape the historical local bloc profiles in the reference snapshot but are not separate playable parties unless added through roster editing/mixed rosters. The 2024 snapshot is used only to derive local profiles; live results come from the simulated campaign.
- **Presidential separation.** A presidential campaign continues to force `national-pr` and use the base **26-county** projection/results/reveal layer with its explicit two-round STV/IRV approximation warning; see the presidential section below.

## Dáil geometry and provenance

- **Source:** Tailte Éireann, *Constituency Boundaries Ungeneralised — National Electoral Boundaries — 2023* (Dáil constituencies under the Electoral (Amendment) Act 2023), published via data.gov.ie / the Surveying Open Data Portal, **Creative Commons Attribution 4.0 (CC BY 4.0)**, checked 29 December 2026. Dataset/download: <https://data-osi.opendata.arcgis.com/datasets/osi::constituency-boundaries-ungeneralised-national-electoral-boundaries-2023> and <https://data-osi.opendata.arcgis.com/api/download/v1/items/a37ad6a3a6ff47e4a5a0ff313b418448/geojson?layers=0>. The GeoJSON is cached locally at `/tmp/opencode/geo/ireland/dail-constituencies-2023.geojson` (not committed).
- **Dissolution and projection.** The download contains **1,061 polygon parts** in **EPSG:2157** (Irish Transverse Mercator, metres, easting/northing). The builder groups parts by the official `ENG_NAME_VALUE` (stripping the `(n)` seat suffix), checks the seat suffix against the 2023 Act allocation in the reference snapshot, unions parts into **43 MultiPolygons**, flips northing for SVG y-down coordinates, fits the layer north-up into the shared **1000 × 700** viewBox with 24 units padding, simplifies with Shapely tolerance **0.45** (topology preserved), drops detached parts below **0.12** projected square units, and keeps exterior rings only. The 43 constituency paths total about **117,128 characters**; labels are representative points of each constituency’s largest kept part.
- **`mapKind: "official"`.** The Dáil layer is official electoral-boundary geometry (simplified for display), unlike the base layer’s 26 administrative counties. Northern Ireland is outside the State and is not present. The base 26-county layer is fetched separately from geoBoundaries **IRL ADM1** (Ordnance Survey Ireland, 2024, CC BY 4.0; simplified at tolerance 0.35) and is used for presidential projections/Declaration Night; see the county sections below.

## Dáil weights (2024 registered electorate)

Map weights for the Dáil layer are the **official 2024 registered electorates** per constituency from the DHLGH workbook / Houses of the Oireachtas Table 2 (total **3,715,285**). They are used for local projection weighting and for assigning synthetic voters to constituencies; they are registered voters, not population or valid votes.

| Constituency (ID) | Seats | 2024 electorate | Constituency (ID) | Seats | 2024 electorate |
| --- | ---: | ---: | --- | ---: | ---: |
| Carlow–Kilkenny (`carlow-kilkenny`) | 5 | 120,821 | Limerick City (`limerick-city`) | 4 | 77,735 |
| Cavan–Monaghan (`cavan-monaghan`) | 5 | 109,152 | Limerick County (`limerick-county`) | 3 | 75,018 |
| Clare (`clare`) | 4 | 96,398 | Longford–Westmeath (`longford-westmeath`) | 5 | 106,814 |
| Cork East (`cork-east`) | 4 | 83,545 | Louth (`louth`) | 5 | 104,799 |
| Cork North-Central (`cork-north-central`) | 5 | 103,250 | Mayo (`mayo`) | 5 | 112,205 |
| Cork North-West (`cork-north-west`) | 3 | 67,255 | Meath East (`meath-east`) | 4 | 84,272 |
| Cork South-Central (`cork-south-central`) | 5 | 105,076 | Meath West (`meath-west`) | 3 | 65,148 |
| Cork South-West (`cork-south-west`) | 3 | 74,364 | Offaly (`offaly`) | 3 | 62,931 |
| Donegal (`donegal`) | 5 | 131,306 | Roscommon–Galway (`roscommon-galway`) | 3 | 62,727 |
| Dublin Bay North (`dublin-bay-north`) | 5 | 110,574 | Sligo–Leitrim (`sligo-leitrim`) | 4 | 94,040 |
| Dublin Bay South (`dublin-bay-south`) | 4 | 83,689 | Tipperary North (`tipperary-north`) | 3 | 70,214 |
| Dublin Central (`dublin-central`) | 4 | 63,190 | Tipperary South (`tipperary-south`) | 3 | 68,247 |
| Dublin Fingal East (`dublin-fingal-east`) | 3 | 62,465 | Waterford (`waterford`) | 4 | 97,153 |
| Dublin Fingal West (`dublin-fingal-west`) | 3 | 51,455 | Wexford (`wexford`) | 4 | 85,744 |
| Dublin Mid-West (`dublin-mid-west`) | 5 | 85,769 | Wicklow (`wicklow`) | 4 | 84,669 |
| Dublin North-West (`dublin-north-west`) | 3 | 58,462 | Wicklow–Wexford (`wicklow-wexford`) | 3 | 63,003 |
| Dublin Rathdown (`dublin-rathdown`) | 4 | 80,852 | **Total** | **174** | **3,715,285** |
| Dublin South-Central (`dublin-south-central`) | 4 | 77,072 | | | |
| Dublin South-West (`dublin-south-west`) | 5 | 114,832 | | | |
| Dublin West (`dublin-west`) | 5 | 78,034 | | | |
| Dún Laoghaire (`dun-laoghaire`) | 4 | 95,462 | | | |
| Galway East (`galway-east`) | 4 | 87,791 | | | |
| Galway West (`galway-west`) | 5 | 103,713 | | | |
| Kerry (`kerry`) | 5 | 120,868 | | | |
| Kildare North (`kildare-north`) | 5 | 95,055 | | | |
| Kildare South (`kildare-south`) | 4 | 74,243 | | | |
| Laois (`laois`) | 3 | 65,873 | | | |

## Dáil local bloc approximation (documented heuristic)

Each of the 43 constituencies gets a five-bloc local profile by applying the **same documented party-vote-to-bloc heuristic** used for the county layer **directly** to that constituency’s 29 November 2024 first-preference shares in [`scripts/data/ireland-2024-general.json`](../../scripts/data/ireland-2024-general.json) (no county proration for the Dáil layer):

| 2024 party/group | Game bloc |
| --- | --- |
| Fianna Fáil (FF) + Fine Gael (FG) | `civil_war_centrists` |
| Sinn Féin (SF) + Aontú (Aon) | `sovereigntist_republicans` |
| Social Democrats (SD) + Labour (Lab) + People Before Profit–Solidarity (PBP–S) + Green Party (GP) | `metropolitan_liberals` |
| Two-thirds of (Independent Ireland + Independents + Other) | `rural_agri_populists` |
| One-third of (Independent Ireland + Independents + Other) | `neutrality_hardliners` |

The pools are normalised to sum to 1, any zero bloc receives a 0.2% floor before renormalisation, values are rounded to four decimals with the last absorbing rounding, and the builder/verifier recompute the result exactly. The split of the independent/other pool 2:1 between rural populists and neutrality hardliners is a modelling heuristic because no 2024 party maps directly to the game’s neutrality bloc. These are **curated game constants**, not survey data, polling, census demographics or official bloc membership; the default roster only contains four parties (Sinn Féin, Fine Gael, Fianna Fáil, Labour). Geography remains meaningful: Dublin constituencies lean metropolitan-liberal, western/rural constituencies lean rural-populist, and border/western constituencies carry stronger sovereigntist-republican shares.

## Presidential campaign: 26-county map and two-round approximation

> **Explicit approximation warning (unchanged).** In law the President of Ireland is directly elected using proportional representation by means of the single transferable vote in a single-seat contest (PR-STV) — effectively instant-runoff voting (IRV). The game uses a synthetic two-round runoff because the engine has no ranked-ballot count. **That is not the real Irish counting rule and is an explicitly inaccurate approximation.**

### Current law and 2025 election (checked 27 December 2026)

- **Direct election and voting system.** Article 12.2 of the Constitution of Ireland (Bunreacht na hÉireann) provides that the President is elected by direct vote of the people, by secret ballot, on the system of proportional representation by means of the single transferable vote. For a single-seat election this is instant-runoff voting: voters rank candidates in order of preference; first preferences are counted; a candidate who reaches the quota is elected; otherwise the lowest candidate is excluded and their ballots transfer to the next available preference, repeating until a candidate reaches the quota or is the last remaining. The statutory count is governed by the Presidential Elections Act 1993.
- **Quota.** The Electoral Commission explains that the presidential quota is **50% of the total valid poll plus one vote** (for a single seat, `floor(valid / (1 + 1)) + 1`). A candidate can also be elected without reaching the quota if all other candidates have been eliminated. In a three-candidate race a candidate above 50% of first preferences is elected on the first count without any transfers.
- **Term and re-election.** Article 12.3 provides a **seven-year term**; a person who holds or has held office may be re-elected **once, but only once** (maximum two terms). Article 12.3.3 requires a presidential election within the 60 days before the term expires (or within 60 days after a death, resignation, removal or permanent incapacity).
- **Eligibility and nomination.** Article 12.4: every citizen who has reached age 35 is eligible; a candidate (other than a former or retiring President, who may nominate themselves) must be nominated by at least **20 members of either House of the Oireachtas** or by the councils of at least **four administrative counties** (including county boroughs/city councils). Each subscriber may nominate only one candidate. Where only one candidate is nominated, **no ballot is necessary**: the candidate is declared elected. The last walkover was Mary McAleese in November 2004.
- **Role.** The President is Ireland’s head of state; the office is largely ceremonial and the Government is led by the **Taoiseach**. Presidential elections are standalone and do not elect parliamentary seats.
- **2025 presidential election.** Polling was held on **Friday 24 October 2025**. The official result was: electorate **3,614,450**; total poll **1,656,436** (turnout **45.83%**); valid poll **1,442,698**; spoiled votes **213,738** (12.90%, a record driven in part by a spoil-the-vote campaign); quota **721,350**. **Catherine Connolly** (Independent, nominated by Oireachtas members from Sinn Féin, Labour, the Social Democrats, People Before Profit–Solidarity, the Green Party and others) was elected on the **first count** with **914,143** first-preference votes (**63.36%**). Heather Humphreys (Fine Gael) received **424,987** (**29.46%**) and Jim Gavin (Fianna Fáil) **103,568** (**7.18%**); Gavin discontinued his campaign on 5 October 2025 but remained on the ballot because nominations had already closed. Connolly was inaugurated on **11 November 2025**; her seven-year term runs to November 2032, with the next election required within the 60 days before the term expires (the exact 2032 polling date had not been announced as of 27 December 2026).
- **2026 status.** No amendment to Article 12's direct-election/PR-STV/term rules or to the Presidential Elections Act 1993's counting rule was identified as of **27 December 2026**. The `countries.json` head-of-state string was updated to **Catherine Connolly**.

### Primary legal and official sources for the presidency

- Constitution of Ireland, Articles 12–14, enrolled text at the Irish Statute Book (Office of the Attorney General; January 2020 edition, checked 27 December 2026): <https://www.irishstatutebook.ie/eli/cons/en/html>.
- Presidential Elections Act 1993 (Irish Statute Book, checked 27 December 2026): <https://www.irishstatutebook.ie/eli/1993/act/28/enacted/en/html>.
- Electoral Commission, *Presidential election* (checked 27 December 2026): <https://www.electoralcommission.ie/presidential-elections/>; *Ireland's voting system* (PR-STV, quota, transfers): <https://www.electoralcommission.ie/irelands-voting-system/>; *Easy-to-Read Presidential Election* (50% + 1 quota): <https://www.electoralcommission.ie/app/uploads/2025/08/ETR-Presidential_Election_EN-V2_tagged.pdf>.
- Citizens Information, *Presidential elections in Ireland* (page edited 3 November 2025; checked 27 December 2026): <https://www.citizensinformation.ie/en/government-in-ireland/elections-and-referenda/types-of-elections-and-referendums/presidential-election/>; *Proportional representation*: <https://www.citizensinformation.ie/en/government-in-ireland/elections-and-referenda/voting/proportional-representation/>.
- Official 2025 result, Presidential Returning Officer: <https://www.presidentialelection.ie/2025-presidential-election/index.html> and result press release (25 October 2025): <https://www.presidentialelection.ie/wp-content/uploads/2025/10/Presidential-Election-2025-result-press-release-1.pdf>.
- ODIHR, *Ireland — Presidential Election 24 October 2025: Election Assessment Mission Final Report* (27 July 2026), including the final results annex: <https://odihr.osce.org/sites/default/files/documents/official_documents/2026/07/IRL%20Presidential%202025_EAM%20final%20report_27.07.2026.pdf>.
- Consolidated context: Wikipedia, *2025 Irish presidential election* (accessed 27 December 2026): <https://en.wikipedia.org/wiki/2025_Irish_presidential_election>.

### How the game models the presidential campaign

- **Registration.** `PRESIDENTIAL_COUNTRIES` includes `IRELAND`, and `PRESIDENTIAL_SYSTEMS.IRELAND` is `"two-round"`. `presidentialSystemForCountry('IRELAND')` and legacy presidential results without a stored system resolve to `"two-round"` for engine compatibility only.
- **Explicit, visible approximation.** The setup summary reads **“Approx. two-round only · real system: STV/IRV”**; the system label reads **“Approx. two-round (real: STV/IRV)”**; the setup card states in terms that the two-round runoff is **not accurate** and explains PR-STV/IRV, the quota, elimination/transfers, the seven-year/two-term rule and the single-nomination walkover; the campaign explainer adds Article 12, eligibility/nominations, the largely ceremonial role, the 2025 result and the 26-county projection-only caveat; the candidate explainer flags the inaccurate approximation and the candidate abstraction. The Campaign Desk and results screen also show a short approximation notice.
- **Engine behaviour (the approximation).** At the final poll, a candidate with strictly more than 50% wins round one (`system: "two-round"`, `runoff: false`); exactly 50% triggers a runoff between the top two. If a runoff is needed, it is simulated directly from the actual synthetic electorate's preferences between the two finalists using the same voting model, with first-round-to-runoff transfer flows; there is no separate second-round campaign. This differs from real IRV whenever three or more candidates matter and transfers/eliminations decide the result: real voters rank candidates and no separate "runoff" round occurs. In 2025 the real election was decided on the first count because Connolly exceeded 50%, which happens to resemble the game's first-round path, but that is coincidence, not accuracy.
- **Counties as a reporting/projection layer.** `countries.IRELAND` sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "county", many: "counties" }` on the base layer. All 26 county polygons are one unit each. Campaign projection uses each county's local voter-bloc mix and the poll's per-bloc party support, normalises every county to 100%, and anchors the population-weighted average to the national poll shares. Results store the 26-county breakdown; `buildPresidentialRevealPlan` produces a **26-step Declaration Night reveal** ordered from widest lead to closest; `summarizePresidentialUnits` produces per-candidate best county/units won/closest win or miss and overall closest/most one-sided county; `presidentialMapUnits` returns the 26 named counties. Counties are **not** an electoral college and do not elect the President: the contest is a single nationwide vote. The 2025 official result was declared by 43 Dáil constituencies, not counties; the county layer is an analytical display over administrative geography.
- **Withdrawals, continuation and saves.** The shared presidential withdrawal framework applies (5% threshold, pressure/withdrawal polls, optional endorsement, protected player, minimum field). The generic Continue action starts the next presidential election with the same roster and records the winner as incumbent president. Save normalization forces `national-pr`, clears parliamentary district artifacts/scopes, preserves the two-round system and 26-county breakdowns/transfers/withdrawals; legacy Ireland presidential saves without a system default to `two-round`. A separate Dáil `district-pr` save keeps its 43 constituencies/43 groups/174 seats.

### Limitations of the presidential mode

- **The counting rule is wrong on purpose for now.** Two-round majority/runoff is used only because the engine has no ranked-choice/STV count. Ranked ballots, preference transfers, surpluses, elimination order, the 50% + 1 quota, non-transferable ballots and the walkover rule for a single nomination are **not simulated**. The game also keeps at least two candidates and removing a withdrawn candidate differs from real law (in 2025 Jim Gavin remained on the ballot after discontinuing his campaign).
- **Party leaders stand as candidates.** Each bundled party's leader is treated as the presidential candidate (Sinn Féin, Fine Gael, Fianna Fáil, Labour in the default roster). Independents, the 2025 candidate field, party/council nomination procedures (20 Oireachtas members, four local authorities, self-nomination by a former/retiring President), age-35/citizenship eligibility, the two-term limit, campaign finance, free airtime, postal/special voters and the largely ceremonial role of the President are not modelled.
- **Independent/third-party and non-party votes in the local profiles are heuristic**, and the county layer is not official presidential geography. See the limitations below.

### Presidential county geometry and provenance

- **Source:** geoBoundaries **IRL ADM1** (`boundaryYearRepresented` 2024), source **Ordnance Survey Ireland (OSI)**, licence **Creative Commons Attribution 4.0 (CC BY 4.0)**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/IRL/ADM1/>; source dataset: <https://data-osi.opendata.arcgis.com/datasets/osi::counties-national-statutory-boundaries-ungeneralised-2024/explore>. Simplified geometry is fetched to `/tmp/opencode/geo/ireland/irl-adm1.geojson` (not committed).
- **Features:** 26 county polygons, matched from `shapeName` (`Carlow`, `Cavan`, …, `Wicklow`) to stable lowercase IDs. The layer covers the 26 counties of the Republic of Ireland and excludes Northern Ireland; no synthetic or overseas tiles are needed.
- **Projection and simplification:** equirectangular at the mid-latitude of the layer, `x = lon × cos(midLat)`, `y = −lat` (north-up in SVG), fitted into the shared `1000 × 700` viewBox with 24 units padding; Shapely simplification tolerance 0.35 with topology preserved; exterior rings only; detached parts under 0.15 projected square units dropped; labels are representative points of each county's largest kept polygon. All 26 paths total about 126.5k characters.
- **Base-layer classification:** the counties are the `admin` administrative layer, not a presidential electoral-boundary dataset (the presidential election is a single nationwide contest). No boundary geometry was invented. The top-level `mapKind` is `official` because the Dáil layer is official electoral geometry; the county base layer itself is still general administrative geography.

### Presidential county weights

Map weights for the base layer are **CSO Census 2022 county populations** (Census of Population, 3 April 2022, table **F1004A** / **F1001**, both sexes, persons present on census night; <https://ws.cso.ie/public/api.restful/PxStat.Data.Cube_API.ReadDataset/F1004A/CSV/1.0/en>, CC BY 4.0, checked 27 December 2026). The 26 counties total **5,149,139**, matching the official State total. Census 2022 populations are used as the game's population proxy for anchoring county projections and Declaration Night live shares; they are not the 2025 presidential electorate (3,614,450 registered voters), whose county breakdown is not used here.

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

### Presidential county local bloc approximation (curated heuristic)

The five county `blocs` use the same documented party-vote-to-bloc heuristic as the Dáil layer, derived from the **29 November 2024 Dáil general election** first-preference shares by the 43 Dáil constituencies (174 seats; **2,202,453 valid ballots**; official electorate **3,715,285**) in [`scripts/data/ireland-2024-general.json`](../../scripts/data/ireland-2024-general.json). The 2024 general election is used rather than the 2025 presidential result because it provides party-level geography across all 43 constituencies, whereas the 2025 presidential election had only three candidates and was decided on the first count. The 2025 result is retained in the snapshot and cited in the copy as context and as the source of the current head of state.

- **Official source:** DHLGH Open Data, *34th Dáil General Election Results 29 November 2024* (`2024-dail-general-election-results.xlsx`, CC BY-SA 4.0, checked 29 December 2026): <https://opendata.housing.gov.ie/en_GB/dataset/34th-dail-general-election-29-november-2024-election-results>. Constituency names/areas are checked against the Electoral (Amendment) Act 2023 Schedule: <https://www.irishstatutebook.ie/eli/2023/act/40/schedule/enacted/en/html>. The consolidated constituency table at <https://en.wikipedia.org/wiki/2024_Irish_general_election> (accessed 29 December 2026) was used for transcription and cross-check; the official constituency rows sum to the official national valid poll of **2,202,453**, and electorates sum to **3,715,285**.

#### County crosswalk (presidential layer only)

Each constituency's valid ballots and party shares are prorated to counties. Single-county constituencies go 100% to that county. Cross-county constituencies use the following documented allocations:

- **Carlow–Kilkenny:** Carlow 0.3730 / Kilkenny 0.6270 (2022 county populations).
- **Cavan–Monaghan:** Cavan 0.5558 / Monaghan 0.4442 (2022 populations).
- **Longford–Westmeath:** Longford 0.3270 / Westmeath 0.6730 (2022 populations).
- **Roscommon–Galway:** Roscommon 0.8292 / Galway 0.1708 (Electoral Commission 2023 review populations: all County Roscommon 70,259 plus 14,468 people in east Galway, total 84,727).
- **Sligo–Leitrim:** Sligo 0.6116 / Leitrim 0.3067 / Donegal 0.0817 (Electoral Commission 2023 review: Sligo 70,198 + Leitrim 35,199 + nine south Donegal EDs 9,384, total 114,781).
- **Wicklow–Wexford:** Wicklow 0.4179 / Wexford 0.5821 (Electoral Commission 2023 review transfers: 35,708 Wicklow + 49,743 Wexford, total 85,451).

Tiny boundary transfers are folded into the constituency's named county (for example the small Kilkenny EDs in Tipperary North and the one Meath ED in Louth). Because they share one 2024 constituency, Carlow/Kilkenny, Cavan/Monaghan, Longford/Westmeath and Sligo/Leitrim have identical county profiles; the remaining counties differ, giving 22 distinct profiles across 26 counties. **The Dáil layer does not use this crosswalk:** its 43 constituencies use their own direct constituency profiles.

#### County party-to-bloc heuristic

2024 first-preference shares (national snapshot: Fianna Fáil 21.86%, Sinn Féin 19.01%, Fine Gael 20.80%, Social Democrats 4.81%, Labour 4.65%, Independent Ireland 3.55%, People Before Profit–Solidarity 2.84%, Aontú 3.91%, Green Party 3.04%, Other 2.31%, Independents 13.20%) are mapped to Ireland's five game blocs:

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

- **Builder:** `scripts/build-ireland-district-data.py` fetches/caches geoBoundaries IRL ADM1 and Tailte Éireann Constituency Boundaries 2023 under `/tmp/opencode/geo/ireland/`, validates the 26-county/5,149,139 census table, the 43-constituency/174-seat/3,715,285-electorate/2,202,453-ballot snapshot, the 3–5 seat distribution and the county crosswalk, recomputes both the county and direct-constituency bloc heuristics, projects/simplifies both geometries, and replaces **only** `countries.IRELAND` in `src/data/districts.json` atomically (preserving all other countries and top-level fields). It writes the base 26-county layer plus `modeLayers['district-pr']` with 43 districts, 43 one-constituency seat groups (`droop-largest-remainder`), `unitWords` (`constituency`/`constituencies`), and layer source metadata; the base layer keeps the 26 counties, `presidentialUnit: "district"`, `presidentialUnitLabels` and a metadata-only national group required by the schema.
- **Verifier:** `scripts/verify-ireland-districts.mjs` is an esbuild-bundled TypeScript harness wired into `npm run verify:districts` and `npm run verify`. It checks presidential registration/system/approximation copy (including STV/IRV, law, 2025 result and limitations), the 2025/2024 official snapshot totals, the 26-county base geometry/weights/blocs/source, exact recomputation of the county heuristic, county map orientation, presidential weights/units, projection anchoring and variation, >50%/exact-50% boundaries, seeded runoff breakdowns and transfers, 26-step Declaration Night reveal/live convergence, highlights, withdrawals, save normalization/legacy defaults and continuation; it also checks the 43-constituency Dáil layer (seat totals 13/15/15, 3,715,285 electorate weights, official Tailte geometry/orientation, direct constituency bloc heuristic, source/licence/approximation copy, deterministic Droop/largest-remainder fixtures, zero-vote guard, 88-seat majority helpers, Atlas model and Dáil save round-trip).
- **Licences:** Tailte Éireann 2023 constituency boundaries CC BY 4.0; geoBoundaries IRL ADM1 / Ordnance Survey Ireland CC BY 4.0; CSO Census 2022 CC BY 4.0; DHLGH 2024 election results CC BY-SA 4.0.

## Limitations and non-claims

- **Dáil mode is not full PR-STV.** It is a party-level first-preference Droop-quota/largest-remainder approximation over 43 constituencies. It does not model ranked ballots, preference transfers, surpluses, eliminations, multiple candidates per party, non-transferable ballots, the Ceann Comhairle’s automatic return (Kildare South’s four seats are all allocated from party shares), casual vacancies, Seanad Éireann, or the constitutional/statutory dissolution and timing rules. Seat totals are not an election replay or an accurate STV forecast; the real 2024 result (including the automatically returned Ceann Comhairle) is cited for context only.
- **Administrative presidential geography, not official presidential boundaries.** The 26 counties on the base layer are administrative units; a presidential election is one nationwide constituency and official 2025 counting was reported by 43 Dáil constituencies, not counties. The base county layer is used only for the standalone presidential campaign and the generic national-pr option.
- **Curated local profiles.** Both the 26-county and 43-constituency bloc profiles are a 2024 general-election party-vote heuristic with an arbitrary independent/other split and a 0.2% floor; they do not reproduce party results or 2025 presidential returns by area and are not survey/polling/census demographics. County profiles use population-prorated crosswalk shares; Dáil profiles use direct constituency shares.
- **Approximation in the presidential count.** The engine's two-round runoff is not STV/IRV; transfers, rankings, the quota, elimination order and the one-nomination walkover are not simulated. The county projection and Declaration Night reveal work as a visual/analytical layer despite that approximate rule, but they do not make the count accurate.
- **2025 candidate field not modelled.** The default roster is the existing four-party Sinn Féin / Fine Gael / Fianna Fáil / Labour roster with party leaders as candidates; independents, Oireachtas/council nominations, eligibility, term limits, campaign finance, the other 2024 parties, and the ceremonial presidency are not modelled. The default roster is shared by both parliamentary and presidential campaigns; roster editing/mixed rosters can add other parties but their 2024 profiles are still not individual candidate-level records.
