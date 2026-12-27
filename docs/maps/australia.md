# Australia House of Representatives and Senate map

The `AUSTRALIA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Australian Parliament** with two parliamentary election modes on one 150-division map:

- **House of Representatives** (`district-fptp`): 150 single-member divisions, 76 seats for a majority. The map uses the official **AEC 2025 federal election boundaries** (`AUS-March-2025-esri.zip`), projected north-up with eight enlarged insets for the tight capital-city and territory divisions.
- **Senate** (`district-pr`): 76 senators — 12 for each of the six states and 2 for each of the two territories — configured as eight state/territory groups with a party-level **Droop quota / largest remainder** allocation over the same division votes. This is a documented approximation of the Senate's proportional single transferable vote (STV), not an exact STV count.

The existing national vote-share mode (`national-pr`) remains available.

> **Seat count correction (checked 27 December 2026):** The project brief called for a “151-division” House map. The 2022 election used 151 divisions, but the 2023 entitlement determination reduced the House to **150** for the 3 May 2025 election: North Sydney (NSW) and Higgins (Vic) were abolished and Bullwinkel (WA) was created. The AEC's **23 July 2026 entitlement determination kept 150 seats** for the next election (NSW 46, Vic 38, Qld 30, WA 16, SA 10, Tas 5, ACT 3, NT 2). The map therefore implements the accurate **150 divisions** and documents the correction in `source.note`, `modeInfo`, tests and this page. Do not restore the outdated 151-seat figure.

## Current system and facts (checked 27 December 2026)

### House of Representatives

- **Chamber:** 150 members elected from 150 single-member divisions; **76 seats** form a majority (strictly more than half).
- **Voting rule:** full preferential voting (instant-runoff voting) in each division. Formal House ballots must rank every candidate, so formal ballots do not exhaust; the candidate with an absolute majority of the continuing count wins. Ties are resolved by the returning officer's statutory procedure/lot; the game uses deterministic lower-id ties.
- **2025 election (3 May 2025, final AEC results):** Australian Labor Party **94** seats; Liberal/National Coalition **43** (Liberal 18, LNP 16, Nationals 9; Country Liberal Party 0); The Greens **1** (Ryan); Centre Alliance **1** (Mayo); Katter's Australian Party **1** (Kennedy); Independents **10**; total 150. Nationally, Labor won **34.56%** of first preferences and **55.22%** of the two-party-preferred vote; formal votes **15,490,236**, informal **919,512**, votes cast **16,409,748**; certified-list electors **18,098,797**. Because the game roster has nine parties and uses a synthetic electorate, it does not reproduce these exact seat totals (see [Bloc profiles](#local-bloc-profiles-curated-heuristics)).
- **Current entitlement and redistributions:** The AEC determined on **23 July 2026** that the House remains **150** for the next election. Redistributions in **South Australia, Tasmania and the ACT** were determined on **8 October 2026** (same seat numbers; they take effect at the next federal election). The **Queensland** redistribution was still underway at the end of 2026, with proposed boundaries expected in 2027; the AEC national GIS page therefore marks the 2025 national boundary layer “Superseded” and says a national dataset for the next election will be available after the Queensland redistribution finishes. This map uses the complete **2025 election boundaries** that match the 2025 results reference.
- **By-election and current composition:** The **Farrer by-election (9 May 2026)** was won by One Nation from the Liberals, and there have been later party realignments; the House's current membership differs from the 2025 general-election result. The bundled map/reference snapshot is deliberately the **3 May 2025 general election** geography, not a rolling current-membership roster, and the game does not simulate the 2026 by-election as history.

**House sources (checked 27 December 2026):**
- [AEC Tally Room, 2025 Federal Election, event 31496 — House final results](https://results.aec.gov.au/31496/Website/HouseDefault-31496.htm)
- [AEC, 2025 Federal Election Report](https://www.aec.gov.au/Elections/federal_elections/2025/2025-Federal-Election-Report.pdf) (published 1 October 2025)
- [AEC, National seat status fact sheet: 2025 federal election](https://www.aec.gov.au/media/files/Seat-status-fact-sheet-2025-federal-election.pdf) (150 seats; North Sydney/Higgins abolished; Bullwinkel created)
- [AEC, Current entitlement — 2026 entitlement determination](https://www.aec.gov.au/redistributions/entitlement/current-entitlement.html) and [media release, 23 July 2026](https://www.aec.gov.au/media/2026/07-23.htm) (House remains 150)
- [AEC, Federal electoral boundary GIS data](https://www.aec.gov.au/Electorates/gis/gis_datadownload.htm) (2025 national dataset `AUS-March-2025`; SA/Tas/ACT 2026 determinations; Qld redistribution)
- [AEC, 2025 federal election enrolment statistics](https://www.aec.gov.au/Enrolling_to_vote/Enrolment_stats/national/2025-fe.htm) and [certified-list CSV](https://www.aec.gov.au/Enrolling_to_vote/Enrolment_stats/national/files/enrolment-statistics-fe-2025.csv) (total 18,098,797 electors)
- [AEC, Farrer by-election 2026](https://www.aec.gov.au/Elections/supplementary_by_elections/) (context only; by-election result not used in the map snapshot)

### Senate

- **Chamber:** **76 senators** — 12 from each of the six states (NSW, Vic, Qld, WA, SA, Tas) and 2 from each of the two territories (ACT and NT). **39 seats** form a majority (strictly more than half). State senators serve staggered six-year terms, with **six per state** normally facing election at each half-Senate election; territory senators face election at every House election and serve terms tied to the House. At the **3 May 2025** election, **40 of 76** Senate seats were contested (6 per state and both seats in each territory); the remaining 36 state seats continued.
- **Voting rule:** proportional representation by single transferable vote (STV) in each state and territory (one statewide/territory-wide contest each). Voters may vote above or below the line; group voting tickets, candidate-level preference transfers, quotas, surplus transfers and eliminations are part of the real count. The game has no ranked-candidate ballot or candidate-level STV engine, so the Senate mode uses the cleanest existing configured group mode:
  - `modes` includes `district-pr`;
  - `groups[]` has **8** groups (the six states and two territories), each with `seats: 12` (states) or `seats: 2` (territories) and `allocation: "droop-largest-remainder"`;
  - the votes in each group are the summed votes of that state/territory's House divisions from the same poll projection, allocated by party-level Droop quota and largest remainder with no threshold.
- **Approximation limits:** candidate-level STV transfers, group voting tickets, above/below-the-line ballot structure, exhaustion/informality, the real Senate ballot (which differs from House first preferences), the 36 continuing senators and half-Senate rotation, territory term rules and casual vacancies are **not modelled**. The Senate mode is therefore an explicitly documented **party-level STV approximation** on the House division map, not a replay of the 2025 Senate result. The House divisions are reused as the local vote feed because the map has one geometry layer; the eight state/territory groups are the Senate allocation areas.

**Senate sources (checked 27 December 2026):**
- [AEC, 2025 Federal Election Report — Senate results and 40 of 76 seats contested](https://www.aec.gov.au/Elections/federal_elections/2025/2025-Federal-Election-Report.pdf)
- [AEC Tally Room, Senate senators elected 2025](https://results.aec.gov.au/31496/Website/SenateSenatorsElected-31496.htm)
- [Parliamentary Education Office, Who's who in the current Parliament](https://peo.gov.au/understand-our-parliament/parliament-and-its-people/people-in-parliament/whos-who-in-the-current-parliament) and [Australian Senate](https://www.aph.gov.au/About_Parliament/Senate) (76 senators; state/territory composition)

## Map provenance, projection and insets

| Item | Value |
| --- | --- |
| Geometry source | AEC `AUS-March-2025-esri.zip` → `AUS_ELB_region.shp`, 150 division polygons, downloaded from [AEC GIS downloads](https://www.aec.gov.au/Electorates/gis/gis_datadownload.htm) and cached at `/tmp/opencode/geo/australia/AUS-March-2025-esri.zip` |
| Boundary year / dataset | **March 2025** national AEC electoral boundaries (`AUS-March-2025-esri.zip`, boundaries applied at the **3 May 2025** federal election) |
| `mapKind` | `official` (real AEC federal electoral division boundaries, simplified for display) |
| Boundary licence | **AEC Spatial Data Licence** for the GIS boundaries ([AEC data download licence](https://www.aec.gov.au/Electorates/gis/licence.htm)). AEC website material including published 2025 results is **CC BY 4.0** unless noted ([AEC copyright](https://www.aec.gov.au/footer/Copyright.htm)); AEC maps/boundary downloads are the noted exception. The brief's “CC BY 4.0” description is accurate for the results/website material, while the boundary GIS download itself is recorded under the AEC Spatial Data Licence. |
| Results reference | [`scripts/data/australia-2025-results.json`](../../scripts/data/australia-2025-results.json): 150 divisions, names, states, certified-list elector weights, first-preference votes by party, winners/parties and national totals from AEC Tally Room event 31496 (final results generated 16 June 2025) |
| Results mirror note | In this environment `results.aec.gov.au` redirected to the AEC homepage, so the division-level machine-readable values were taken from the [ben-gy/au-election](https://github.com/ben-gy/au-election) mirror of the AEC Tally Room CSVs (`public/data/election.json`, accessed 27 December 2026) and reconciled exactly to the AEC national party first-preference totals, seat totals and formal-vote total. The snapshot is committed; the builder does not need the tally room at rebuild time. |
| Projection | North-up equirectangular at mid-latitude **−27°**: `x = lon × cos(−27°)`, `y = −lat`; each panel fitted with aspect preserved to the shared `1000 × 700` viewBox. Main panel `x 8–712, y 8–692`; right-column inset cells `x 720–992, y 8–692` (2 columns × 4 rows of 134 × 168 cells). |
| Simplification / output | Main panel Douglas–Peucker tolerance `0.45` SVG units, tiny parts under `0.05` sq units dropped (largest always kept); insets tolerance `0.25`, parts under `0.03` dropped. `148,398` path characters for all 150 divisions (83 KB reference JSON; the `AUSTRALIA` entry adds ~200 KB to the minified `districts.json`). Labels are representative interior points of each division's largest kept polygon part. |
| External island territories | Remote island polygons attached to Sydney (Lord Howe Island), Bean (Norfolk Island) and Lingiari (Christmas/Cocos Islands) are **omitted from the display** so the single national panel does not stretch from 96.8°E to 168°E. They remain documented here and in `source.note`; mainland/Tasmania and all 150 divisions are still represented. |
| Inset panels (real AEC geometry, enlarged, north-up) | **Sydney** (28 divisions: Banks … Werriwa), **Melbourne** (24: Aston … Wills), **Brisbane** (18: Bonner … Ryan), **Perth** (11: Brand … Tangney), **Adelaide** (7: Adelaide … Sturt), **Canberra** (3: Bean, Canberra, Fenner), **Hobart** (Clark only), **Darwin** (Solomon only). 93 divisions are rendered in insets and 57 large/regional divisions remain in the main panel. Inset divisions carry `kind: "<City> inset"` and **only** their inset path (not a duplicate main-map path), so selecting/zooming a district targets the enlarged panel. The surrounding main map simply has small gaps at the enlarged metropolitan areas; use the inset/Atlas search or zoom to inspect them. |
| `source` / `source.note` | Records AEC 2025 boundaries/results, the 150-vs-151 seat correction, 2026 redistributions, projection/insets, omitted external islands, elector weights, curated bloc heuristic and Senate approximation. |

The builder reads the AEC shapefile with `fiona` and simplifies with `shapely`; no geometry is hand-edited. The AEC `Area_SqKm` field is used only for the density adjustment in the curated bloc heuristic (below).

## Elector weights

Each division's `weight` is the official **AEC 2025 certified-list elector count** (the electoral roll used at the 3 May 2025 election), from the AEC enrolment statistics CSV total **18,098,797**. The total and every division weight match the committed snapshot and are asserted by the builder and verifier. Minimum: Clark (Tas) **74,315**; maximum: Longman (Qld) **142,810**; average ~120,659. (The game's synthetic electorate is separate: `countries.AUSTRALIA.pop = 26000`, `scale = 1000`.)

## Local bloc profiles (curated heuristics)

The five existing Australia blocs from [`public/data/countries.json`](../../public/data/countries.json) are used, with `countries.AUSTRALIA.blocs[].weight` updated to the **electorate-weighted average of the district profiles** (rounded to 4 decimals, sum 1):

| Bloc | Weight | Profile character |
| --- | ---: | --- |
| `suburban_pragmatists` | 0.2774 | outer-suburban/mid-density pragmatic centre |
| `inner_city_progressives` | 0.1513 | inner-urban progressive |
| `regional_conservatives` | 0.2658 | rural/regional conservative |
| `working_class_traditionalists` | 0.2217 | working-class traditionalist |
| `climate_activists` | 0.0838 | climate-action progressive |

Each division's profile starts from the **official 2025 division first-preference votes** in the snapshot and a documented party-family → bloc mix. Each row below sums to 1:

| 2025 party family / code | Bloc mix |
| --- | --- |
| Labor (`ALP`) | `working_class_traditionalists` 0.45, `suburban_pragmatists` 0.35, `inner_city_progressives` 0.20 |
| Coalition (`LP`, `LNP`, `NP`, `CLP`) | `regional_conservatives` 0.55, `suburban_pragmatists` 0.45 |
| Greens (`GRN`) | `climate_activists` 0.55, `inner_city_progressives` 0.45 |
| One Nation (`ON`) | `regional_conservatives` 0.50, `working_class_traditionalists` 0.50 |
| Centre Alliance (`XEN`) and Katter's Australian Party (`KAP`) | `regional_conservatives` 0.35, `working_class_traditionalists` 0.35, `suburban_pragmatists` 0.30 |
| Progressive minors (`AJP`, `HMP`) | `inner_city_progressives` 0.40, `climate_activists` 0.30, `suburban_pragmatists` 0.30 |
| Other minor parties | `regional_conservatives` 0.35, `working_class_traditionalists` 0.30, `suburban_pragmatists` 0.25, `inner_city_progressives` 0.05, `climate_activists` 0.05 |
| Independent votes in the eight community/teal seats (Bradfield, Clark, Curtin, Indi, Kooyong, Mackellar, Warringah, Wentworth) | `inner_city_progressives` 0.35, `climate_activists` 0.25, `suburban_pragmatists` 0.30, `regional_conservatives` 0.05, `working_class_traditionalists` 0.05 |
| Independent votes in Calare (Andrew Gee) | `regional_conservatives` 0.50, `working_class_traditionalists` 0.25, `suburban_pragmatists` 0.25 |
| Independent votes in Fowler (Dai Le) | `working_class_traditionalists` 0.40, `suburban_pragmatists` 0.35, `regional_conservatives` 0.15, `inner_city_progressives` 0.05, `climate_activists` 0.05 |
| All other Independent votes | `suburban_pragmatists` 0.30, `inner_city_progressives` 0.15, `climate_activists` 0.10, `regional_conservatives` 0.20, `working_class_traditionalists` 0.25 |

A **density adjustment** then corrects an artefact of mapping votes alone: sparse rural seats otherwise inherit a large “suburban” share from Coalition/Labor votes. Using AEC `Area_SqKm` and certified-list electors:

- Below **50 electors/km²**, part of `suburban_pragmatists` is shifted to `regional_conservatives`, scaled by `0.70 × strength` where `strength = clamp((log10(50) − log10(density)) / (log10(50) − log10(0.2)), 0, 1)`. For example, Maranoa's profile becomes `regional_conservatives 0.6308`, `suburban_pragmatists 0.0986`, `working_class_traditionalists 0.1737`, `inner_city_progressives 0.0619`, `climate_activists 0.0350` (rounded, sum 1.0000).
- Above **1,200 electors/km²**, part of `regional_conservatives` is shifted to `inner_city_progressives`, scaled by `0.25 × strength` with `strength = clamp((log10(density) − log10(1200)) / (log10(4000) − log10(1200)), 0, 1)`.

Every district has all five shares positive and sums to 1.0000; the electorate-weighted aggregate matches the country bloc weights within 0.0006 (verifier asserts). These profiles are **curated game heuristics**, not census microdata, survey data or a 2025 result replay. The roster/platform rework makes the simulated election competitive (typical House runs around Labor 74–80, Coalition 60–70, plus minors/independents).

## Election modes, Atlas and saves

- `modes: ["district-fptp", "district-pr", "national-pr"]` — House first, Senate second, national vote share third.
- `modeInfo["district-fptp"]`: label **House of Representatives — preferential (FPTP approximation)**; summary **150 divisions · 150 seats · 76 for a majority**. The description tells players the real House uses full preferential instant-runoff voting and that the game's `district-fptp` tactical squeeze + 2-point local incumbency edge approximate IRV flows; it does not claim a ranked-ballot count.
- `modeInfo["district-pr"]`: label **Senate — proportional (STV approximation)**; summary **76 Senate seats · 12 per state, 2 per territory**. The description spells out the eight state/territory groups, Droop quota/largest remainder, 39-seat majority and the unmodelled STV features.
- **Atlas:** `unitWordsForCountry('AUSTRALIA')` uses **division/divisions** and **state or territory / states and territories**; `winnerModeNoun` returns **MP** for Australia House maps. Eight regions aggregate the 150 divisions (NSW 46, Vic 38, Qld 30, WA 16, SA 10, Tas 5, ACT 3, NT 2). `ALL 150` divisions are one-seat Declaration Night steps (minimum 10s reveal).
- **Scopes:** the roster scopes **Centre Alliance** to `South Australia` and **Katter's Australian Party** to `Queensland`; all other parties contest every division. Scope strings match the district `region` values exactly.
- **Saves:** `SAVE_VERSION` stays 4.4 (no shape change). House `district-fptp` results normalise with 150 divisions, 0 groups, total 150; Senate `district-pr` results normalise with 8 groups, total 76. Corrupt totals, missing divisions/groups and unsupported modes fall back/drop safely (verifier round-trips both modes and corruption cases).

## Party roster (current leaders checked 27 December 2026)

[`public/data/parties.json`](../../public/data/parties.json) `AUSTRALIA` now has nine playable parties/factions (up from four: Labor, Liberal, Greens, Nationals). Leaders and scopes:

| Party | Leader | Scope / note | Colour | Platforms (axes) |
| --- | --- | --- | --- | --- |
| Australian Labor Party | Anthony Albanese (Prime Minister) | national | `#dc2626` | centre-left: prog −20, nat_glob 15, env_eco 5, soc_cap 0, pac_mil 5, auth_ana 5, rel_sec 35 |
| Liberal Party | Angus Taylor (Leader of the Opposition since 13 Feb 2026) | national | `#2563eb` | centre-right/urban liberal: 40, −15, 35, 45, 15, −25, 10 |
| The Nationals | Matt Canavan (leader since 11 Mar 2026) | national (represents the Nationals/LNP Coalition; see note) | `#32774c` | rural conservative: 80, −55, 85, 50, 35, −15, −20 |
| The Greens | David Shoebridge (leader since 30 Sep 2026) | national | `#16a34a` | left-green: −75, 45, −85, −45, −30, 40, 70 |
| Pauline Hanson's One Nation | Pauline Hanson | national | `#f97316` | right-populist: 80, −80, 55, 5, 30, −35, −25 |
| Centre Alliance | Rebekha Sharkie | scoped **South Australia** (sole MP/leader) | `#eab308` | SA centrist: 0, 10, 8, 10, 0, 22, 45 |
| Community Strong Party | Zali Steggall (co-leader/co-founder with Allegra Spender) | national | `#0d9488` | teal/community liberal: −35, 40, −55, 20, −15, 30, 65 |
| Katter's Australian Party | Robbie Katter | scoped **Queensland** (Bob Katter is the sole federal MP for Kennedy) | `#7c2d12` | agrarian populist: 65, −55, 65, −10, 20, −15, −10 |
| Independent | Andrew Wilkie | national placeholder faction | `#64748b` | community independent: −25, 25, −40, 5, −15, 30, 50 |

Leader/party notes and sources:
- **Prime Minister / Opposition Leader:** PEO, [Who's who in the current Parliament](https://peo.gov.au/understand-our-parliament/parliament-and-its-people/people-in-parliament/whos-who-in-the-current-parliament) (checked 27 December 2026): Anthony Albanese (ALP) and Angus Taylor (Liberal, Leader of the Opposition). Taylor became Liberal leader on 13 February 2026, defeating Sussan Ley; Peter Dutton lost Dickson at the 2025 election and resigned ([Parliament of Australia, Angus Taylor MP](https://www.aph.gov.au/a_taylor_mp)).
- **The Nationals:** Matt Canavan replaced David Littleproud as leader on 11 March 2026 ([PEO](https://peo.gov.au/understand-our-parliament/parliament-and-its-people/people-in-parliament/whos-who-in-the-current-parliament); [directory.gov.au Senate party leaders](https://www.directory.gov.au/commonwealth-parliament/senate-party-leaders-and-whips); ABC, 10 March 2026). The real **Liberal National Party of Queensland (LNP)** is the Queensland division of the Liberal/National Coalition and has no separate federal leader; its 16 federal MPs sit in the federal Coalition and are represented here by the Liberal/Nationals entries rather than a fabricated separate federal leader.
- **The Greens:** David Shoebridge became leader on 30 September 2026 after Larissa Waters stepped down for health reasons; Adam Bandt lost Melbourne at the 2025 election and had already been replaced by Waters in May 2025 ([Australian Greens, 30 Sep 2026](https://greens.org.au/news/media-release/david-shoebridge-and-steph-hodgins-may-lead-greens-fight-against-corporate-greed); ABC, 30 Sep 2026). The bundled old leader Adam Bandt was stale.
- **One Nation:** Pauline Hanson remains leader ([directory.gov.au](https://www.directory.gov.au/commonwealth-parliament/senate-party-leaders-and-whips)); One Nation won the Farrer by-election on 9 May 2026 (context; not in the 2025 snapshot).
- **Centre Alliance:** Rebekha Sharkie is the party's sole MP/leader, registered officer and public face (Mayo, SA); the party's AEC registration remains Centre Alliance ([Parliament of Australia, Rebekha Sharkie MP](https://www.aph.gov.au/R_Sharkie_MP); [AEC Register of Political Parties](https://www.aec.gov.au/Parties_and_Representatives/party_registration/Registered_parties/)).
- **Community Strong Party:** Zali Steggall (Warringah) and Allegra Spender (Wentworth) founded **Community Strong Australia** on 25 June 2026 and registered it on 2 October 2026; on 25 November 2026 they renamed it **Community Strong Party** ([AEC registration decision, 2 Oct 2026](https://www.aec.gov.au/Parties_and_Representatives/Party_Registration/Registration_Decisions/2026/Community%20Strong%20Australia%20-%20Statement%20of%20Reasons.pdf); AFR, 25 Nov 2026; ABC, 25 Jun 2026). The constitution says parliamentary members lead collectively and there is **no single leader**; the game's single `name` field uses **Zali Steggall** as the playable co-leader placeholder (Allegra Spender is co-founder/co-leader in reality). Only the two founders joined; other teals such as Monique Ryan, Kate Chaney and David Pocock remained independents.
- **Katter's Australian Party:** **Robbie Katter** has been party leader since February 2020 (state member for Traeger); Bob Katter is the federal member for Kennedy and party founder. The game uses Robbie Katter in the leader field because the brief asks for current party leaders; Bob Katter remains the party's only federal MP in the map/2025 result reference ([KAP official media releases, Dec 2026](https://kattersaustralianparty.org.au/media-releases/); APH Bob Katter MP).
- **Independent:** there is no federal Independent party leader. **Andrew Wilkie** (Clark, Tas) is a long-serving sitting independent MP used as a documented playable placeholder; other independents (Helen Haines, Dai Le, Andrew Gee, Nicolette Boele, etc.) remain separate individuals in reality.

The old roster's **Peter Dutton** (Liberal), **Adam Bandt** (Greens) and **David Littleproud** (Nationals) leaders have been replaced; the verifier asserts those stale names are absent. Colors are distinct six-digit hex. The values in the table are the seven game axes in order `prog_cons, nat_glob, env_eco, soc_cap, pac_mil, auth_ana, rel_sec`.

## Country model, event variables, places and names

- `countries.AUSTRALIA`: unchanged `pop: 26000`, `scale: 1000`, head of state **King Charles III**, head of government **Prime Minister**; five blocs with the updated weights above. `leaderNameWeights` reviewed: `anglo 0.66`, `irish 0.08`, `italian 0.04`, `greek_m 0.03`, `chinese_diaspora 0.06`, `south_asian_hindu 0.04`, `vietnamese 0.03`, `anglo_mixed 0.06` (sum 1; all pools exist in [`src/data/leaderNames.json`](../../src/data/leaderNames.json)). This adds Italian and Greek naming pools reflecting large Australian communities and retains the existing Asian-Australian and mixed pools.
- `event_variables.json` `countrySpecific.AUSTRALIA`: added the previously missing **`organisation`** bank (Reserve Bank, ACTU, Business Council, AMA, Australian Education Union, National Farmers' Federation, Minerals Council, Grattan Institute, Productivity Commission, High Court, CSIRO, Australian Workers' Union); expanded `region` to all eight states/territories plus the Outback, coastal cities, Pilbara, Riverina and Murray-Darling Basin; expanded `city` to 20 places (adding Albury, Mount Isa, Kalgoorlie, Port Augusta, Launceston); expanded `foreign_country` (Japan, India, United Kingdom, European Union, ASEAN, Pacific island nations); expanded newspaper/company lists. Every place's city/region matches these banks.
- `src/data/places.json` `AUSTRALIA`: expanded from 3 to **7** entries, each with region, tags and bloc links:
  - Newcastle (NSW; port, industry; working-class traditionalists)
  - Hobart (Tas; port, housing; suburban pragmatists, climate activists)
  - Geelong (Vic; port, industry; working-class traditionalists)
  - Albury (NSW; border, industry; regional conservatives, working-class traditionalists)
  - Mount Isa (Qld; industry; regional conservatives, working-class traditionalists)
  - Kalgoorlie (WA; industry; regional conservatives, working-class traditionalists)
  - Port Augusta (SA; port, industry; working-class traditionalists, regional conservatives)
- `party_names.json` `AUSTRALIA` lexicon expanded: 12 modifiers (including Federal, United, Progressive, Regional, Australian), 8 nouns (including Coalition, Network, Voice), 8 themes (including Cost of Living, Strong Regions, Economic Responsibility, Climate Action), and legacy names (Australian Democrats, United Australia Party, Palmer United Party, Nick Xenophon Team, Family First Party). All entries satisfy the 2–28-character and uniqueness rules.

## Limitations and maintenance notes

- **2025 election snapshot, not rolling 2026 membership.** The map and results reference use the 3 May 2025 general election. The 2026 Farrer by-election and later defections/realignments are not in the snapshot; current party standings in 2026 differ.
- **Boundary vintage and next-election redistributions.** Geometry is the March 2025 AEC national dataset matching the 2025 results. SA, Tasmania and ACT redistributions determined 8 October 2026 and the ongoing Queensland redistribution will change boundaries for the next federal election; a new national AEC dataset is not available until Queensland completes. Rebuild with a new boundary zip and snapshot when the next national dataset is published (expected 2027).
- **Incumbent/IRV approximation.** `district-fptp` is not a full ranked-ballot instant-runoff engine: it uses the shared tactical squeeze and 2-point local incumbent advantage, which approximate preferential flows but do not model full rankings, exhaustion, real preference distributions, independent candidate ballots or local candidate effects. A true generic IRV mode remains future work (see [`docs/electoral-system-overhaul/instant-runoff-evaluation.md`](../electoral-system-overhaul/instant-runoff-evaluation.md)).
- **Senate STV approximation.** Party-level Droop quota/largest remainder over summed House division votes is not candidate-level STV. It has no group voting tickets, above/below-the-line ballots, candidate transfers, quota surplus transfers, half-Senate rotation (the model elects all 76 seats at once), territory term rules or casual vacancies. A real Senate election uses a separate ballot; the game's Senate mode is a documented party-level layer on the House map and is not offered as a separate map geometry.
- **Curated bloc profile heuristic.** The party-to-bloc vectors and density adjustment are documented game heuristics, not official census/survey microdata and not a replay of the 2025 result. The game roster/platform tuning gives competitive but different results (e.g., Centre Alliance's South Australia scope concentrates its vote and FPTP can over-reward it in some runs; the Senate party-level approximation may over-reward a party polling around 10–15%).
- **Insets and omitted external islands.** Inset divisions are drawn only in their enlarged cells (with small gaps left in the main map at the capital-city regions); remote island territories attached to Sydney, Bean and Lingiari are omitted from the display. Inset boundaries are real AEC geometry, simplified for display, not survey-grade; the main map is a single national panel with right-column insets, not a legal cadastral map. Regional-city divisions (e.g. Newcastle, Shortland, Corio) remain in the main panel and are small at default zoom; use Atlas zoom/search.
- **Party roster abstraction.** The game models parties as unified actors; internal factions, preference deals, Coalition joint tickets (Liberal/Nationals/LNP), candidate nominations, independents' individual platforms, campaign finance and the 2026 Farrer by-election are not modelled. Community Strong Party has no single real leader; Zali Steggall is a playable placeholder. Katter's Australian Party's current party leader Robbie Katter is a Queensland state MP while Bob Katter is the sole federal MP. Independent uses Andrew Wilkie as placeholder.
- **AEC licence note.** The AEC's boundary GIS download is under the AEC Spatial Data Licence (not CC BY 4.0); AEC website material/results are CC BY 4.0. Attribution and the boundary licence are recorded in `districts.json` `source.license` and shown on `/credits`.
- **Do not hand-edit generated JSON.** Change `scripts/build-australia-district-data.py` or `scripts/data/australia-2025-results.json` and rebuild.

## Regeneration and verification

```bash
# Requires Python 3.10+, shapely, fiona (and numpy for shapely); Node + local esbuild for verification.
python3 scripts/build-australia-district-data.py            # downloads AEC zip if needed to /tmp/opencode/geo/australia/
python3 scripts/build-australia-district-data.py --help     # options: --snapshot --cache-dir --districts --output --refresh
node scripts/verify-australia-districts.mjs                 # deterministic country/map/allocation/Atlas/save checks
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

- Builder: [`scripts/build-australia-district-data.py`](../../scripts/build-australia-district-data.py) — reads the committed snapshot + cached AEC `AUS-March-2025-esri.zip` shapefile (downloads it if absent), computes curated bloc profiles with the documented amounts/density shift, projects/insets/simplifies geometry, validates 150 divisions/18,098,797 electors/8 groups/76 Senate seats, replaces **only** `countries.AUSTRALIA` in `src/data/districts.json` atomically preserving every other country and top-level field, and preserves file permissions. `--output PATH` writes a single-country preview JSON.
- Reference snapshot: [`scripts/data/australia-2025-results.json`](../../scripts/data/australia-2025-results.json) — committed AEC 2025 election facts (150 divisions, party first preferences, winners, elector weights, national totals); not regenerated by the builder.
- Verifier: [`scripts/verify-australia-districts.mjs`](../../scripts/verify-australia-districts.mjs) — esbuild-bundled deterministic TypeScript harness wired into `package.json` `verify:districts`/`npm run verify`. It asserts:
  - country blocs/weights/leader pools, nine-party roster/leaders/colours/scopes, event-variable and place/lexicon data;
  - 150-division reference snapshot totals (seats, votes, electors, Bullwinkel/North Sydney/Higgins boundaries) and every district name/region/elector weight;
  - 8 Senate groups (12 per state + 2 per territory = 76), modes/labels/descriptions/summaries, source/licence notes;
  - all 150 SVG paths/labels inside 1000×700, 8 inset cells (93 inset divisions) with inset-only paths, north-up/west-left orientation, 5 positive bloc profiles summing to 1 and aggregate matching `countries.json`;
  - FPTP tie/three-way/zero-vote/tactical-squeeze fixtures, 150-seat House allocation/scope winners, 76-seat Senate Droop allocation with 12/2 group totals, zero-vote guard, mandate/majority thresholds (76 of 150, 39 of 76);
  - save round-trips and corruption guards for House `district-fptp` and Senate `district-pr`, Atlas 150-seat/76-majority/8-region model, `MP` terminology, 150-step ≥10s reveal plan and 76-seat Senate Atlas.
- Package wiring: `verify:districts` runs `node scripts/verify-australia-districts.mjs` alongside all other country verifiers.
