# United States: 435 congressional districts, 50-state Senate and presidential Electoral College

The USA entry in [`src/data/districts.json`](../../src/data/districts.json) is the flagship country model and carries **two geometry layers** plus the standalone **Presidential election** campaign type:

- **House First Past the Post** (`district-fptp`, default): 435 single-member congressional districts from the U.S. Census Bureau 2025 Cartographic Boundary File (119th Congress, 1:500,000; public domain). Each district elects one Representative by first-past-the-post using the game's winner-take-all rules: tactical squeeze of third-place and lower candidates and the small 2-point local incumbency advantage for the previous district holder. **218 seats** form a majority. The six at-large states (Alaska, Delaware, North Dakota, South Dakota, Vermont and Wyoming) are single at-large districts; DC, Puerto Rico, Guam, American Samoa, the U.S. Virgin Islands and the Northern Mariana Islands are non-voting delegate/territory areas outside the 435 voting seats and are excluded.
- **Senate First Past the Post** (`district-block`, single-seat configuration): the base **50-state layer** elects one Senator per state by first-past-the-post. **26 seats** form a majority. The 50 Senate seats are separate from the 435-seat House. The layer uses the generic single-seat winner-take-all `district-block` key on the 50-state base geometry; every division has one seat and default FPTP method, so seat allocation, tactical squeeze, incumbency, reveal and Atlas presentation are FPTP-equivalent.
- **Presidential election** (standalone campaign type): uses the same **50-state base layer** as the Senate for the Electoral College. Each state awards its 2020 House apportionment seats plus two Senate seats to its top candidate: **535 electoral votes**, **268 to win**, with a contingent election decided by the 50 state delegations (26 to win) if no candidate reaches 268.

The **House map** is stored under `modeLayers["district-fptp"]`; the top-level `districts[]`/`groups[]` remain the 50-state layer so Senate and presidential behaviour is unchanged. `getCountryDistrictsForMode('USA', 'district-fptp')` resolves the 435-district layer, `getCountryDistrictsForMode('USA', 'district-block')` resolves the 50-state Senate layer, while `getCountryDistricts('USA')` and the presidential helpers resolve the 50-state layer. `unitWords` on each layer supplies the map labels (*congressional districts* / *states* for the House; *states* for the Senate and presidential map).

---

## Boundary provenance and geometry

- **435 congressional districts:** U.S. Census Bureau, 2025 Cartographic Boundary Files — Congressional Districts, 119th Congress, 1:500,000 (`cb_2025_us_cd119_500k`, released **10 April 2026**; checked **27 December 2026**). Source: <https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html>; direct archive: <https://www2.census.gov/geo/tiger/GENZ2025/shp/cb_2025_us_cd119_500k.zip>. Public domain. The Census file contains 441 features (435 voting districts + six non-voting delegate/territory districts); the builder keeps only the 435 voting districts in the 50 states.
- **50 states:** state boundaries remain from geoBoundaries USA ADM1, sourced from the U.S. Census Bureau cartographic boundary file (public domain). The lower 48 use an Albers equal-area conic projection fitted to the shared 1000 × 700 SVG space; Alaska and Hawaii are inset panels. The same projection and inset scheme is used for the 435-district House map.
- **Direction:** standard Albers coordinates are converted to SVG coordinates by negating y so north is up in every state and district map. Verifiers assert that Maine sits above Florida, Washington above California and Minnesota above Texas.
- **Boundary status and limitations:** `mapKind` is `official` because the geometry is the Census Bureau's official cartographic representation of the 119th-Congress districts (generalised to 1:500,000 and locally simplified for SVG display). It is not a legal metes-and-bounds parcel map. The **2026 House results** used in local profiles were fought under 2026 election lines; several states redistricted mid-decade, and the Census Bureau had not published a 120th-Congress cartographic file as of **27 December 2026** (checked). The map therefore uses the latest published 119th-Congress Census boundaries; 2026 results are applied as a directional electoral adjustment in the profile heuristic, not as a claim that every 2026 district boundary is drawn here. See [District profile method](#local-bloc-profiles-and-weights).
- **Map layers:** House paths are simplified to compact `M…L…Z` strings with representative-point labels; the state-layer paths are preserved for the Senate/EC map. Alaska's Aleutians are folded across the dateline and clipped to the Alaska inset; Hawaii's main islands are cropped to the Hawaii inset (both Hawaii districts share the inset panel).

---

## Local bloc profiles and weights

The USA has **twelve voter blocs** in `public/data/countries.json` (replacing the old five-bloc model). They are curated game constants, not survey data or official election results. Weights are population-weighted aggregates of the district profiles and sum to 1:

| Bloc ID | Weight | Broad description |
| --- | ---: | --- |
| `progressive_urbanites` | 0.0883 | Urban, college-educated, socially progressive and environmentally focused |
| `young_renters` | 0.0598 | Younger urban renters, economically left, high rent/no-vehicle burden |
| `college_suburbanites` | 0.1021 | College-educated suburban professionals, socially liberal, pro-institution |
| `suburban_centrists` | 0.1003 | Mixed-income suburban moderates/swing voters |
| `organised_labour` | 0.0681 | Union/blue-collar households, economically left, trade-sceptic |
| `black_working_class` | 0.0699 | Black working- and middle-class communities, economically left, religiously grounded |
| `hispanic_working_class` | 0.1007 | Hispanic/Latino working-class communities, economically left, socially traditional |
| `rural_traditionalists` | 0.1077 | Rural small-town and agrarian voters, nationalist and socially conservative |
| `evangelical_conservatives` | 0.1169 | White evangelical/religiously conservative voters, hawkish and traditional |
| `maga_populists` | 0.1153 | Populist-nationalist right, anti-establishment, protectionist |
| `mainline_business_republicans` | 0.0473 | Pro-market, college-educated business/establishment Republicans |
| `libertarian_tech` | 0.0236 | Tech/libertarian voters, free-market and civil-libertarian |

### How the 435 district profiles were built

The builder reads `scripts/data/usa-congressional-data-2026.json` (one row per voting district, checked 27 December 2026) and computes a deterministic, documented heuristic:

1. **Weights:** ACS 2020–2024 5-year total population (`B01003`) for the 119th-Congress district tabulation. The 50-state layer keeps the 2020 Census state resident population weights already used by the Senate and Electoral College map.
2. **Inputs:** ACS 2020–2024 5-year estimates tabulated for the 119th Congress — total population (`B01003`), race/ethnicity (`B03002`: non-Hispanic White, Black, Hispanic, Asian, Native), bachelor's degree or higher (`B15003`), median household income (`B19013`), poverty (`C17002`/`B17020`), age (`B01001`), tenure (`B25003`), vehicles (`B25044`), rent burden (`B25070`) and nativity (`B05002`) — plus population density and the district's combined **2024 presidential** two-party vote and **2026 House** two-party vote swing relative to the national 2026 House vote.
3. **Profile heuristic:** each population group (White non-Hispanic, Black, Hispanic, Asian, other/Native) is spread across the twelve blocs using class, education, density, age, homeownership and partisan context; race/class-specific blocs (`black_working_class`, `hispanic_working_class`) mainly come from their corresponding population group, while the other blocs draw across groups. The raw profiles are then **raked (iterative proportional fitting)** to the twelve USA bloc weights in `countries.json`, preserving local relative geography. State-layer profiles are the population-weighted averages of their congressional districts.
4. **Documented inputs (checked 27 December 2026):**
   - **2024 presidential result by congressional district:** The Downballot / Drew Savicki calculations via `jaytimm/PresElectionResults` (`2024 Pres by CD - Main.csv`), <https://github.com/jaytimm/PresElectionResults> and <https://www.the-downballot.com/p/the-downballots-calculations-of-presidential>. NY-21 is missing in that CSV and is patched to Harris 39.4% / Trump 60.1% from PollCheck's NY-21 district page (checked 27 December 2026), <https://www.pollcheck.com/house/ny-21/>.
   - **2026 U.S. House results by district:** Polling Desk's compiled table, <https://polling-desk.com/house-districts> (checked 27 December 2026; 433 called races). The two Louisiana December 12, 2026 runoffs are patched with final results: LA-05 Gabe Firment (R) 57.9% vs Pat Moore (D) 42.1% and LA-06 Blake Miguez (R) 56.34% vs Chauna Banks (D) 43.66% (Louisiana Secretary of State / AP reporting; Ballotpedia final House tally D 260, R 175, <https://ballotpedia.org/Election_results,_2026:_U.S._House>).
   - **ACS 2020–2024 5-year estimates for the 119th Congress:** U.S. Census Bureau table-based Summary File, <https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/>; Census 2020 CD119 product page <https://www.census.gov/data/tables/2024/dec/2020-census-CD119.html>. The assembled input used the Census ACS congressional-district table published through the Portolan mirror at <https://data.source.coop/portolan-mirrors/us-census-catalog/congressional-districts/congressional-districts.parquet>; the official data.census.gov tables are authoritative.

These profiles are deliberately **curated approximations** for gameplay: they combine real Census demographics and real 2024/2026 election geography but do not reproduce any official election result, polling average or district-level survey. The state-layer profiles are derived from the same district profiles rather than separate state constants.

---

## Party roster, current leaders and officeholders (checked 27 December 2026)

The USA roster in `public/data/parties.json` replaces the previous fictional eight-party list with eight real US parties/party factions. Leaders are the party leader/officer used as the game's party leader (each party's leader stands as its presidential candidate in presidential campaigns):

| Party | Game leader | Role / context | Colour | Platform (prog_cons, nat_glob, env_eco, soc_cap, pac_mil, auth_ana, rel_sec) |
| --- | --- | --- | --- | --- |
| Republican Party | Donald Trump | President of the United States; Republican leader | `#dc2626` | 68, −40, 42, 50, 30, −32, −55 |
| Democratic Party | Hakeem Jeffries | House Democratic Leader; nominated 18 November 2026 to be Speaker in the 120th Congress | `#2563eb` | −42, 40, −38, −30, −18, 30, 20 |
| Working Families Party | Maurice Mitchell | National Director; WFNC Executive Committee co-chairs Andrea Serrano and Jacob Feinspan | `#7c3aed` | −85, 15, −70, −98, −60, 55, 55 |
| Green Party | Ann Link | National Co-chair (elected July 2026; one of seven co-chairs) | `#16a34a` | −96, 55, −100, −80, −78, 65, 84 |
| Libertarian Party | Evan McMahon | National Chair, elected at the May 2026 Libertarian National Convention | `#ca8a04` | −25, 70, 85, 95, −60, 95, 65 |
| Forward Party | Kerry Healey | Executive Chair (founding co-chairs Andrew Yang, Christine Todd Whitman and Michael Willner) | `#0891b2` | 15, 70, 28, 72, 0, 50, 58 |
| American Solidarity Party | Jack Ternan | Chair, Solidarity National Committee | `#ea580c` | 25, 0, −25, −35, −80, −10, −90 |
| Constitution Party | Justin Magill | National Chairman | `#78350f` | 92, −72, 28, 80, 5, 5, −88 |

**Current facts checked on 27 December 2026:**

- **President:** Donald Trump remains President of the United States and the Republican Party's leader (inaugurated 20 January 2025). The 2026 midterms took place on 3 November 2026; Democrats won control of both chambers of Congress. The House result was finalised after the 12 December Louisiana runoffs at **260 Democrats, 175 Republicans** (218 for a majority); the Senate result was 56 Democratic seats. Sources: AP, "Democrats clinch historic House majority. It's the largest since 1992" (22 November 2026), <https://apnews.com/article/democrats-house-majority-election-2026-congress-721096a4d9ba2cd68683692361798cdb>; Ballotpedia, "Election results, 2026: U.S. House" (checked 27 December 2026), <https://ballotpedia.org/Election_results,_2026:_U.S._House>; Politico, "Vance praises Joe Gruters amid RNC chair fight" (9 December 2026), <https://www.politico.com/news/2026/12/09/vance-gruters-rnc-chair-fight-01203573> (RNC chair Joe Gruters remains in office pending the January 2027 RNC election).
- **Democrats:** Hakeem Jeffries (NY) was nominated by House Democrats on 18 November 2026 to be Speaker when the 120th Congress convenes on 3 January 2027; he remains Democratic Leader. Sources: Reuters, "Democrats nominate Hakeem Jeffries for next US House speaker" (18 November 2026), <https://www.reuters.com/5f374b32b07b/world/us/urgent-democrats-nominate-hakeem-jeffries-next-us-house-speaker-2026-11-18/>; AP, "Democrat Hakeem Jeffries is nominated to be House speaker" (18 November 2026), <https://apnews.com/article/hakeem-jeffries-house-leadership-speaker-democrats-260433358f776473f29151992569f81d>.
- **Working Families Party:** Maurice Mitchell is National Director; the 2026–2027 Working Families National Committee Executive Committee co-chairs are Andrea Serrano and Jacob Feinspan. Source: <https://workingfamilies.org/working-families-national-committee> (checked 27 December 2026). The party was chosen as the progressive/labour-left roster entry instead of the old fictional "Progressive Party".
- **Green Party:** Ann Link (New York) is a national co-chair elected in July 2026 along with Cassandra Lems and Kalia Fitzgerald; the seven co-chairs also include Craig Cayetano, Tamar Yager, Arshia Papari and Wissam Charafeddine. Sources: <https://www.gp.org/steering> and Independent Political Report, "Green National Committee Elects Steering Committee Co-Chairs, New Treasurer" (30 July 2026), <https://independentpoliticalreport.com/2026/07/green-national-committee-elects-steering-committee-co-chairs-new-treasurer/>.
- **Libertarian Party:** Evan McMahon was elected National Chair at the 2026 Libertarian National Convention in Grand Rapids, Michigan, in May 2026. Source: <https://lp.org/evan-mcmahon-elected-chair-at-2026-libertarian-national-convention> (28 May 2026).
- **Forward Party:** Kerry Healey is Executive Chair; Andrew Yang, Christine Todd Whitman and Michael Willner are founding co-chairs. Sources: <https://www.forwardparty.com/media/press_release/former-ma-lt-gov-kerry-healey-named-executive-chair-of-the-forward-party> and Forward Party board page <https://home.forwardparty.com/board_of_directors> (checked 27 December 2026). Forward was chosen over No Labels because Forward is a registered political party with its own ballot/endorsement organisation; No Labels is a 501(c)(4) advocacy organisation rather than a nominating party.
- **American Solidarity Party:** Jack Ternan is Chair of the Solidarity National Committee (statement on the 3 November 2026 general election, signed as Chair). Source: <https://www.solidarity-party.org/blog/a-statement-on-the-november-3-2026-general-election> (checked 27 December 2026). The old roster's 2024 nominee name is replaced by the current chair.
- **Constitution Party:** Justin Magill is National Chairman. Source: <https://constitutionparty.com/2026> (checked 27 December 2026).

Party platforms are curated game values on the project's seven −100…+100 axes, calibrated so the Democratic and Republican parties remain the two largest blocs of support while the six minor parties are playable alternatives: Working Families and the Greens on the left, Forward around the reform/technocratic centre, the Libertarians on the free-market/civil-libertarian right, American Solidarity on a Christian-democratic/distributist platform and the Constitution Party on a constitutionalist/paleoconservative right. Seeded first-poll playtests give roughly 33–35% each to the Democrats and Republicans, with the minor parties sharing the remainder and a competitive 435-seat FPTP House result; the Presidential Electoral College remains separate on the 50-state layer.

### Party names, places and leader names

- `public/data/party_names.json` USA lexicon adds real-party vocabulary (Working Families, Forward, Solidarity, Constitution, Green, Libertarian, etc.) while preserving the schema-1 minimums and legacy `Bull Moose` entry.
- `src/data/places.json` USA now has **eight bloc-tagged curated places**: Detroit, Cleveland, Pittsburgh, Boston, Seattle, Atlanta, Houston and Phoenix, each tagged with relevant blocs and valid place tags (`port`, `housing`, `industry`, `border`). Their cities and regions already exist in the USA event-variable bank.
- `src/data/leaderNames.json` adds an `african_american` name pool (30 first names, 25 surnames). USA `leaderNameWeights` are now `anglo` 0.58, `hispanic` 0.19, `african_american` 0.13, `anglo_mixed` 0.04, `chinese_diaspora` 0.025, `south_asian_hindu` 0.02, `vietnamese` 0.015. The misplaced `yoruba` 2% USA weight was removed (Yoruba remains an available pool for other countries); the existing `hispanic` pool covers Latino names.

---

## Election mechanics

- **House First Past the Post (`district-fptp`):** each of the 435 single-member districts returns one seat to its highest-polling candidate after the standard FPTP tactical squeeze and 2-point local incumbent-holder advantage. Results have `mode: "district-fptp"` and no PR groups. Every district elects exactly one member and the seat totals sum to **435**, with the majority marker at **218**. The Atlas declares each district seat in turn, labels the mode and units as FPTP/congressional districts, shows squeezed shares/races, and aggregates districts to 50 `region` states for roll-ups. The layer keeps 435 one-seat groups as metadata for schema validation (FPTP allocation ignores groups).
- **Senate First Past the Post (`district-block` on the 50-state base):** the 50-state base layer elects one Senator per state; states are the map districts, **50 seats**, **26 for a majority**, with tactical squeeze and the local incumbent-holder advantage in the normal way. Because each state has one seat and the default FPTP district method, generic single-seat `district-block` allocation matches FPTP, and the Atlas presents a single-member block layer as FPTP (not block vote). `modeInfo["district-block"]` supplies the Senate First Past the Post label, description and summary.
- **Presidential election:** the 50-state base layer is used unchanged for the Electoral College (535 EVs, 268 to win, state-delegation contingent election), independent of the House's 435-district layer. See [Presidential elections](../presidential-elections.md).
- **Mode metadata:** `modeInfo["district-fptp"]` is labelled **House First Past the Post** (short **House FPTP**) with the summary “435 House seats · 435 congressional districts · FPTP”; `modeInfo["district-block"]` is **Senate First Past the Post** (short **Senate FPTP**) with “50 Senate seats · one per state · FPTP”.
- **Saves:** `normalizeDistrictResults` resolves the layer for the saved `mode`. USA Senate `district-block` saves keep 50 state districts and no PR groups; USA House `district-fptp` saves expect 435 districts, 435 district votes/winners and no PR groups. Legacy saves are migrated deliberately: 435-district House `district-pr` results/electoral-system/baselines move to `district-fptp` with their one-seat PR groups dropped; old 50-state Senate `district-fptp` saves (detected by their 50-state district/holder shape or 50 seats) move to `district-block`; 50-state at-large State proportional `district-pr` results from before the 435-district upgrade are still dropped because they do not match the 435-district House layer (the campaign itself still loads on House FPTP). `getAllDistrictIds('USA')` accepts both layers for engine voter-district validation.
- **Mode/engine wiring:** `getCountryDistrictsForMode(country, mode)` returns the effective layer; `conductPoll`, `allocateDistrictSeats`, Voter-district assignment, campaign previews and the Results Atlas all use the layer for the active mode. Presidential helpers keep calling the base 50-state config.

---

## Regenerating and verifying

```bash
python3 scripts/build-usa-district-data.py
node scripts/verify-usa-districts.mjs
node scripts/verify-electoral-logic.mjs
node scripts/verify-presidential.mjs
npm run validate:data
npm run typecheck
npm run build
```

The builder reads:
- `scripts/data/usa-congressional-data-2026.json` (curated 435-row ACS/2024/2026 reference input),
- `public/data/countries.json` USA bloc weights,
- `/tmp/opencode/geo/usa-adm1.geojson` (state geometry; downloaded if missing),
- `/tmp/opencode/geo/usa-cd2025/cb_2025_us_cd119_500k.zip` (Census 2025 congressional boundaries; downloaded and unzipped if missing).

It replaces only `countries.USA` in `src/data/districts.json` and preserves every other country. Curated weights, profile constants and labels belong in the builder and reference JSON, not hand-edited into generated geometry. The builder asserts 50 states, 435 districts, 50 state groups, 435 one-seat groups, apportionment totals of 435, and bloc sums of 1 on both layers, and writes `modes: ["district-fptp", "district-block", "national-pr"]`, the House layer under `modeLayers["district-fptp"]`, and both `modeInfo` entries. Verification checks: the 50-state layer remains intact for Senate/Electoral College; the 435-district House layer has 119th-Congress Census provenance, 50 state regions matching 2020 apportionment counts, 12 bloc profiles summing to 1, plausible ACS population weights, upright map labels, real FPTP district awards with tactical squeeze and local incumbency, no PR groups, 435-seat allocation and 50-state Senate FPTP presented as FPTP rather than block vote; seeded House and Senate polls exercise 435 district tallies and 50 state tallies respectively; save round-trips cover House FPTP and Senate results, legacy `district-pr` House migration, legacy `district-fptp` Senate migration and legacy-House cleanup; and the shared presidential verifier confirms 535 EVs / 268 majority and 50 presidential map units are unaffected by the 435-district layer.

**Limitations:** curated bloc profiles are approximations from Census/2024/2026 geography, not official results or polling; district population is the ACS 2020–2024 estimate rather than a 2026 population estimate; Census 119th-Congress geometry is the latest cartographic release checked and does not reflect every 2026 mid-decade redistricting line; the Senate uses the generic single-seat `district-block` layer key to keep a separate 50-state FPTP geometry from the 435-district House `district-fptp` layer; and the party leaders/officeholders are current as of 27 December 2026 and will need updating as offices change.
