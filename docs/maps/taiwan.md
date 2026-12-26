# Taiwan Legislative Yuan map

The `TAIWAN` entry in [`src/data/districts.json`](../../src/data/districts.json) models the Legislative Yuan (立法院) under the **parallel mixed-member** system in force for the 2020 and 2024 legislative elections and, on current law at **26 December 2026**, the next legislative election due by 2028:

- **113 seats total:**
  - **73 regional constituencies** (區域立法委員選舉區) — single-member districts decided by first past the post, one seat each;
  - **6 indigenous seats** — two nationwide non-geographic constituencies (平地原住民 / plains indigenous and 山地原住民 / mountain indigenous), each electing **3 members** by **single non-transferable vote (SNTV)** (each voter casts one vote; the top three candidates win one seat each);
  - **34 national party-list seats** (全國不分區及僑居國外國民) — one nationwide closed-list proportional tier with a **5% threshold** and allocation by **Hare quota with largest remainders**.
- **Parallel, not compensatory:** the tiers are separate. Regional/indigenous constituency seats do not reduce or top up party-list seats; `79 district seats (73 + 6) + 34 PR = 113`. A majority is **57** seats.
- **Current-law check (26 December 2026):** the Constitution's Additional Articles (Art. 4) fix 113 seats (73 regional, 6 indigenous, 34 at-large/overseas compatriots) and four-year terms; Public Officials Election and Recall Act (公職人員選舉罷免法) Arts. 35/37 define the constituencies and ten-year review, and Art. 67 defines party-list allocation. Art. 67 excludes any party whose vote share is below 5% and omits its votes from the allocation calculation ("其得票數不列入第一款計算"), then allocates `seats × share` whole seats and distributes the remainder by largest fractional remainder (ties by lot; calculations to four decimal places). The nationality/gender list rules (at least half women) and party nomination/deposit rules are not simulated.
- **2028 boundaries:** the last redistribution was announced in January 2019 and first used in 2020 (Tainan +1 and Hsinchu County +1; Kaohsiung −1 and Pingtung −1; Taoyuan 6, total 73). Under the ten-year cycle the next review starts in 2027 for the 2028 election; no change had been promulgated as of 26 December 2026, so the map uses the 2020/2024 boundaries. If a redistribution is promulgated for 2028, re-run the builder from updated geometry/metadata and update this page.

## Apportionment and map layers

The 73 regional constituencies are apportioned across the 22 counties/cities (one-seat floor plus population; indigenous population excluded):

| County / city | Seats | County / city | Seats |
| --- | ---: | --- | ---: |
| Taipei City | 8 | Nantou County | 2 |
| New Taipei City | 12 | Yunlin County | 2 |
| Taoyuan City | 6 | Chiayi County | 2 |
| Taichung City | 8 | Pingtung County | 2 |
| Tainan City | 6 | Yilan County | 1 |
| Kaohsiung City | 8 | Hualien County | 1 |
| Keelung City | 1 | Taitung County | 1 |
| Hsinchu City | 1 | Penghu County | 1 |
| Chiayi City | 1 | Kinmen County | 1 |
| Hsinchu County | 2 | Lienchiang County (Matsu) | 1 |
| Miaoli County | 2 | **Total** | **73** |
| Changhua County | 4 | | |

- **Districts (75):** 73 regional single-member FPTP districts (`method` omitted / `fptp`, one seat) plus the 2 indigenous 3-seat SNTV districts (`method: "sntv"`, `seats: 3`). Regional districts carry `region` = county/city and `nation: "Taiwan"`. The indigenous districts are nationwide and therefore carry no `region`.
- **Group (1):** `taiwan-national-list` ("National party-list") spans all 75 districts, `seats: 34`, `allocation: "hare-largest-remainder"`, `threshold: 5`.
- **Map panels (1000 × 700):** main island plus Penghu in the main panel; Kinmen County and Lienchiang County (Matsu) in real-geometry enlarged inset boxes on the right; the two indigenous constituencies as separately labelled inset panels using Taiwan's **national outline as a locator** (they have no geographic district boundary). North is up; equirectangular projection at 24°N (`x = lon × cos 24°`, `y` inverted). Every path is `M…L…Z` inside the 1000 × 700 viewBox.
- **Atlas levels:** `district` = constituency (75), `region` = county or city (22; total 73 regional seats), `winner` mode for SNTV districts shows the top vote-getter; the detail card lists all three elected members. The 22 county/city aggregates intentionally exclude the 34 national PR seats and 6 indigenous seats; the Results tab, threshold note, national party-list table, seat bar and 76-step Declaration Night reveal expose the full 113-seat allocation.

## Data sources, licences and derivation

- **Geometry:** [dkaoster/taiwan-atlas](https://github.com/dkaoster/taiwan-atlas) `districts-10t.json` (MIT licence; cached under `/tmp/opencode/geo/taiwan/`, not committed). The atlas (added February 2021) dissolves the Ministry of the Interior village boundary layer (`村里界圖`, data.gov.tw datasets 7438/7441/7442) into the 73 legislative districts using the CEC 2020 constituency composition. `scripts/build-taiwan-district-data.py` decodes the TopoJSON, drops the single unmapped village (中壢區自強里, VILLCODE 68000020009, created after the mapping), merges it into Taoyuan City 6 as listed in the CEC 2024 district ranges, simplifies with Shapely (0.0012° for the main panel, 0.0005° for Kinmen/Matsu, 0.012° for the indigenous locator outlines) and projects north-up into the layout above. `mapKind: "official"` reflects that these are real electoral constituency boundaries at village resolution (not administrative approximations); they are third-party dissolved/generalised geometry rather than a CEC-published GIS layer.
- **Weights:** `weight` = valid votes cast in the 2024 legislative election for each district (regional candidate ballots: 13,363,780 total; plains indigenous 119,063; mountain indigenous 144,214; sum 13,627,057), used as the turnout/electorate proxy for voter assignment and PR pooling.
- **2024 election aggregates:** Central Election Commission (Taiwan) open data, "Election Database (including electoral district data)" (data.gov.tw dataset 13119, Open Government Data License v1.0), aggregated by [taiwanvotes.tw](https://taiwanvotes.tw/en/download) (compilation CC BY 4.0; retrieved data version 2026-12-22). Aggregated county party-list and district candidate totals are stored in [`scripts/data/taiwan-2024-legislative.json`](../../scripts/data/taiwan-2024-legislative.json). The 2024 party-list shares were DPP 36.16%, KMT 34.58%, TPP 22.07%, NPP 2.57% and other lists below 5%; under Art. 67 the three qualifying lists take 13 / 13 / 8 of the 34 seats, matching the official result.
- **Local bloc profiles:** curated game constants, not polling or official results. Each county/city starts from its 2024 party-list DPP/KMT/TPP/other shares, blended 55:45 with the district's own 2024 candidate vote mix (independents and third-party candidates feed `local_patronage_factions` and `pragmatic_youth`), using the five TAIWAN blocs in `public/data/countries.json`: `pan_green_sovereigntists` ← DPP; `pan_blue_traditionalists` ← KMT; `pragmatic_youth` ← TPP + some other; `deep_green_radicals` ← part of DPP/other; `local_patronage_factions` ← most other + part of KMT. Indigenous districts use the 2024 plains/mountain indigenous constituency results. Profiles are blended with the country's national bloc weights and iteratively calibrated so the vote-weighted national mix equals 0.35 / 0.30 / 0.20 / 0.08 / 0.07 exactly.
- **Legal/reference sources:** [Public Officials Election and Recall Act, art. 67 (Laws & Regulations Database)](https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=D0020010&flno=67); CEC English election-system pages and 2024 election announcements; Legislative Yuan seat/constituency descriptions; CEC 2024 district-range CSV (data.gov.tw dataset 170247).

## Election mechanics in the game

- **Regional FPTP tier (73 seats):** `allocateDistrictSeats('parallel-mixed', …)` runs the shared tactical-squeeze FPTP model in each single-member district. Each district winner takes one seat; zero-vote districts award none.
- **Indigenous SNTV tier (2 × 3 seats):** `method: "sntv"` skips the tactical squeeze (SNTV is not a two-candidate plurality contest), ranks candidates by votes and elects the top `seats` candidates with positive votes, one seat each. Ties break by lower candidate ID (the game's deterministic rule, replacing the statutory lot). If fewer than three candidates have votes, the remaining seats stay unfilled while the chamber size remains 113.
- **National party-list tier (34 seats):** the single national group pools the raw (unsqueezed) projected votes of all 75 districts. Lists whose share of all pooled valid votes is below 5% are excluded, and their votes are removed from the quota denominator (matching Art. 67). Seats are allocated by Hare quota (`eligible votes / 34`) with floors and largest-remainder distribution; ties break by remainder, then votes, then candidate ID. Zero-vote elections award no seats.
- **Two-ballot approximation:** the simulation projects one local bloc-driven vote per district. That projection drives the district tier and is pooled for the party-list tier; a separate party-list ballot/split-ticket behaviour is not modelled.
- **Not modelled:** individual district candidates (the game's candidates are party leaders, one per party per district), multiple candidates from one party in an SNTV district (so a party wins at most one indigenous seat per constituency), women's half-list requirement, list nomination thresholds, deposits, campaign finance, dual candidacy, by-elections, and the 2027 redistricting review.
- **Setup/Atlas copy:** setup offers **National vote share** and **Legislative Yuan parallel mixed** (`113 seats · 73 regional FPTP + 6 indigenous SNTV (2 three-seat constituencies) + 34 national PR · 5% threshold`); unit words are constituency/constituencies and county or city / counties and cities; the Atlas shows a separate national party-list allocation with the Hare method and 5% threshold.

## Regenerating and verifying

```bash
python3 scripts/build-taiwan-district-data.py
node scripts/verify-taiwan-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder replaces only `countries.TAIWAN` in `src/data/districts.json` and preserves all other countries. The deterministic verifier asserts 113 seats (73 FPTP + 2×3 SNTV + 34 PR), county apportionment, weights matching the 2024 aggregate file, blocs and national mix, map orientation/bounds/insets, FPTP + SNTV allocation fixtures (order, ties, partial/zero votes, no squeeze), Hare quota/largest remainder against independent reference fixtures (2024 shares 13/13/8/0, exact 5% inclusion, 4.9% exclusion with its votes out of the denominator), zero-vote guards, save normalization round-trip/corruption rejection (113 total, 75 districts, 1 group, SNTV seat bounds), previous-election/sitting-parliament shapes, Atlas totals/labels (113 seats, 57 majority, 22 counties/cities summing to 73 local seats, 34 national PR not double-counted in regions) and the 76-step reveal plan. It is run directly and is not wired into `package.json`.

## Known limitations

- **Geometry provenance:** the 73 district shapes come from a third-party MIT TopoJSON dissolve of official village boundaries (2021), not a CEC-published polygon layer; they are simplified for the game. One post-2021 village was assigned to Taoyuan 6 from the CEC range listing. The 2 indigenous constituencies are non-geographic and shown as labelled locator panels with Taiwan's outline; their inset shape is not a district boundary.
- **SNTV and party projection:** the game's party-leader model means each party fields one candidate per indigenous constituency, so at most three parties split the three seats; real SNTV races often elect two candidates from one party and depend on candidate-level transfers/name recognition. This is an honest simplification, not a full candidate-level SNTV simulation.
- **Party-list ballot:** the PR tier reuses pooled district vote shares (turnout-weighted by 2024 valid votes) rather than a separate party-list vote, so a party's projected district support and party-list support are linked. The 5% threshold is applied to the pooled projected vote including SNTV and regional districts.
- **2027 review / 2028 law:** current boundaries are those used in 2020 and 2024; the ten-year review due from 2027 may change seat allocations or boundaries for 2028. Re-check the CEC announcement before treating the map as the 2028 boundaries.
- **Blocs:** curated, calibrated constants from 2024 county party-list and district candidate shares, not polling, demographic cross-tabs, or a prediction of the 2028 result.
