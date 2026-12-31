# India — Lok Sabha district map

The `INDIA` entry in [`src/data/districts.json`](../../src/data/districts.json) implements the **Lok Sabha** as a playable single-member district election. Setup offers **Lok Sabha First Past the Post** (`district-fptp`) alongside the existing **National vote share** (`national-pr`) mode. The country definition and five voter blocs are unchanged; the default roster was expanded on 31 December 2026 from four to twenty parties with regional scopes for major state parties (INC leader Mallikarjun Kharge), including SP, BSP, DMK, AIADMK, TVK, TDP, BRS, YSRCP, BJD, JD(U), RJD, JMM, Shiv Sena factions and NCP factions.

## System and current-law check (26 December 2026)

- **Chamber:** 543 elected members of the Lok Sabha from 543 single-member parliamentary constituencies (PCs), one MP per constituency elected by **first past the post**. A party or coalition needs **272** seats for a majority (strictly more than half of 543). Nominated seats are excluded (the two Anglo-Indian nominated seats lapsed under the Constitution (104th Amendment) Act, 2019, and no nominated members sit in the current Lok Sabha).
- **Boundaries in force:** the **Delimitation of Parliamentary and Assembly Constituencies Order, 2008** (ECI, 26 November 2008), drawn on the 2001 Census under the Delimitation Act, 2002. The 84th Amendment froze inter-state seat allocation until the first census after 2026. The 2024 general election used the 2008 Order as updated by the **Assam delimitation order (August 2023)** and the **Jammu & Kashmir Delimitation Commission order (May 2022)**, with Ladakh constituted as a separate Union Territory seat after the 2019 reorganisation.
- **State/UT apportionment (2024 Lok Sabha, 543 seats):** 28 States elect 524 members; 8 Union Territories elect 19. The map and verifier use the ECI 2024 figures: Andhra Pradesh 25, Arunachal Pradesh 2, Assam 14, Bihar 40, Chhattisgarh 11, Goa 2, Gujarat 26, Haryana 10, Himachal Pradesh 4, Jharkhand 14, Karnataka 28, Kerala 20, Madhya Pradesh 29, Maharashtra 48, Manipur 2, Meghalaya 2, Mizoram 1, Nagaland 1, Odisha 21, Punjab 13, Rajasthan 25, Sikkim 1, Tamil Nadu 39, Telangana 17, Tripura 2, Uttar Pradesh 80, Uttarakhand 5, West Bengal 42; Andaman and Nicobar Islands 1, Chandigarh 1, Dadra and Nagar Haveli and Daman and Diu 2, Delhi 7, Jammu and Kashmir 5, Ladakh 1, Lakshadweep 1, Puducherry 1. Reserved categories total **412 GEN, 84 SC, 47 ST**.
- **2026 Delimitation package — enacted but not yet applied to a general election:** the Constitution (107th Amendment) Act, 2026, the **Delimitation Act, 2026** (No. 23 of 2026) and the Union Territories Laws (Amendment) Act, 2026 received assent on **12 December 2026** and were brought into force the same day by notifications S.O. 6787(E), 6788(E) and 6789(E). The package raises the Lok Sabha ceiling from 550 to **850** (up to 815 from States and 35 from UTs), increases each State/UT's seats by **50%** (with fractions rounded, State shares tied to the 1971 Census until 2051), and provides for one-third reservation of seats for women. It also requires the Central Government to constitute a new Delimitation Commission by notification. As of 25–26 December 2026 no Commission had been notified; the Government's own FAQ and PIB release confirm that the **present Lok Sabha and Assemblies continue with their existing constituencies until dissolved**, by-elections use existing constituencies, and **new constituencies apply only to general elections held after the Commission publishes its final orders**. The next general election therefore still uses the 543-seat 2008-order map unless and until that Commission completes its work. A future implementation of the 850-seat map will need a new builder dataset and updated `modeInfo`, verifier and docs.

### Sources consulted

- ECI, *Delimitation of Parliamentary and Assembly Constituencies Order, 2008* — <https://www.eci.gov.in/Documents/Delimitation/DelimitationofParliamentaryAssemblyConstituenciesOrder-2008%28English%29.pdf>
- ECI FAQ, *Delimitation of Constituencies* (updated 15 October 2026) — <https://www.eci.gov.in/faq/1/6?hl=en-US>
- ECI, *General Election to Lok Sabha 2024 — Atlas* (Table T3.1, state/UT-wise seats and categories; note that Assam and J&K used updated extents) — <https://www.eci.gov.in/EBooks/atlas-2024/files/basic-html/page33.html> and <https://www.eci.gov.in/general-election-to-loksabha-2024-statistical-reports>
- ECI Press Information Bureau, *ECI publishes final delimitation order for Assembly & Parliamentary Constituencies of State of Assam* (11 August 2023, PRID 1947865) — <https://www.pib.gov.in/PressReleasePage.aspx?PRID=1947865>
- PIB, *Delimitation and Women's Reservation: FAQs* (16 December 2026, PRID 2350310) — <https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2350310>
- Gazette of India, *The Delimitation Act, 2026* (No. 23 of 2026, 12 December 2026) — <https://prsindia.org/files/bills_acts/bills_parliament/2026/Delimitation_Act_2026.pdf>; PRS Legislative Research, *Issues for Consideration: Delimitation Bills of 2026* — <https://prsindia.org/files/bills_acts/bills_parliament/2026/Issues_for_Consideration_Delimitation_Bills_of_2026.pdf>
- Reporting on commencement and the Commission not yet being notified: PIB PRID 2348833 (12 December 2026), Economic Times (12 December 2026), News Lane explainer (updated 25 December 2026).

## Map provenance and derivation

- **Geometry source:** the India Geodata community 2024 parliamentary-constituency reference, `india-pc-2024.geojson` from release `electoral-boundaries-2026-11` — <https://github.com/yashveeeeeeer/india-geodata/releases/tag/electoral-boundaries-2026-11>. The file has **545 features**: 543 features with `is_constituency=true` (the 543 Lok Sabha seats) plus two display-only, non-constituency polygons (`Rest of J&K`, `Rest of Ladakh`) that are excluded. The community reference is built on the DataMeet `india_pc_2019_simplified.geojson` base (<https://github.com/datameet/maps/tree/master/parliamentary-constituencies>, DataMeet CC BY-SA 2.5 India; simplified layer CC0 by Arun Ganesh) with Assam 2023, J&K 2022 and Ladakh 2024 updates. The India Geodata README describes these community maps as approximate display maps, not certified for small-area allocation.
- **`mapKind: "official"`:** the geometry layers are real parliamentary constituency outlines (not administrative districts); it is, however, a community-compiled display reference rather than an ECI-certified boundary file, so treat edges as approximate. The source note in `districts.json` says so explicitly.
- **Caching and builder:** downloads are cached at `/tmp/opencode/geo/india/india-pc-2024.geojson` (not committed). The builder is [`scripts/build-india-district-data.py`](../../scripts/build-india-district-data.py). It reads the cached GeoJSON, the committed roster snapshot [`scripts/data/india-pc-2024.json`](../../scripts/data/india-pc-2024.json) and the committed result snapshot [`scripts/data/india-pc-2024-results.json`](../../scripts/data/india-pc-2024-results.json). It simplifies each polygon with Shapely (`preserve_topology=True`, tolerance **0.02°**, approximately 2.2 km at the equator; polygon parts below 0.002 deg² are dropped unless they are the largest part of a seat), projects with an equirectangular cylinder at **22.5°N** and `y = -lat` (north up, west left) into the shared **1000 × 700** viewBox with 30 px padding, and emits compact `M…L…Z` paths with representative-point labels. Interior rings are wound opposite the exterior for nonzero fill.
- **Inset:** Lakshadweep's real polygons are only about 1.2 SVG units wide at national scale, so the single Lakshadweep constituency is drawn from the same real geometry enlarged (aspect ratio preserved) in a **bottom-left inset** (`x 70–220`, `y 540–650`), clear of the mainland west coast. Andaman and Nicobar Islands remain at true geography (about 150 units tall). All other seats are at true projected positions.
- **Size:** 543 paths total about **333 KB** of SVG path text (India's `countries.INDIA` block is roughly 0.5 MB of JSON); `districts.json` grows from ~2.2 MB to ~2.7 MB.
- **Names and reserved seats:** names are the 2024 reference names cleaned of `(ex …)` notes, hyphen spacing and spelling variants (`Guwahati`, `Darrang-Udalguri`, `Puducherry`, `Haridwar`, `Firozpur`), with official `(SC)` / `(ST)` suffixes appended. Reserved categories come from DataMeet 2019 metadata mapped to the current seat numbers, with corrections for Assam's 2023 renaming (Kokrajhar ST, Diphu ST, Silchar SC), the 2024 ST status of Dadra and Nagar Haveli and Lakshadweep, and all J&K/Ladakh seats GEN; totals match ECI 2024 exactly (412/84/47). Three names repeat across States (Maharajganj, Aurangabad, Hamirpur); IDs are state-prefixed (`uttar-pradesh-maharajganj`, `bihar-maharajganj`, etc.).
- **Weights:** official **2024 general-election elector counts** per constituency from ECI statistical reports as compiled in `delimit.in/downloads/pc2024.csv` (the snapshot lives in `scripts/data/india-pc-2024.json`). Sum = **979,751,847**. Surat was returned unopposed and has no row in the report-33 CSV; its weight is derived as the ECI report-36 all-India total (979,751,847) minus the sum of the 542 published rows = **1,786,287** (matching ECI report 2A/Oquilia). Constituency weights are electors, not population; they are used for Atlas ordering/anchors and local projection weighting.
- **Merging:** the builder splices only `countries.INDIA` into the existing minified `src/data/districts.json` text and writes atomically, preserving every other country and top-level field. `scripts/data/india-pc-2024.json` and `scripts/data/india-pc-2024-results.json` are committed roster/reference snapshots, not regenerated geometry. Existing district IDs, names, elector weights, paths, labels and State/UT groups are unchanged by the profile rebuild.

## Local bloc profiles (2024 ECI results, curated proxy)

Every constituency carries a positive five-bloc profile using the five existing India blocs (`hindutva_nationalists`, `secular_welfarists`, `regional_identitarians`, `urban_aspirational`, `rural_agrarians`), summing to **1.00000** (five decimal places; the residual is applied to the largest share). The profiles are a deterministic **party-family proxy** for local political geography derived from official 2024 Lok Sabha constituency-level results. They are **not** official bloc membership, census/survey microdata, candidate-level polling or a forecast; real 2024 parties do not map one-to-one onto the game's blocs.

### Result data and provenance

- **Primary snapshot:** [`scripts/data/india-pc-2024-results.json`](../../scripts/data/india-pc-2024-results.json) (schema 1, snapshot date 2026-12-27). It records each PC's ECI party-code vote totals, NOTA separately, ECI `Valid Votes` (which exclude NOTA and equal the sum of party candidate totals), and provenance metadata. It was built from the **Election Commission of India, General Election to Lok Sabha 2024, Report 33 — Constituency-wise Detailed Result** (8,901 candidate/NOTA rows covering **542 reported PCs**), as archived by India Geodata from the in-rolls ECI CSV snapshot (SHA-256 `09739d5f3dc204286f25a596879bc469df330934ba21424920e13ba2b3d64b9a`). Data source: <https://www.data.gov.in/resource/constituency-wise-detailed-result-during-2024> (updated 30 January 2025), published under the **Government Open Data License – India (GODL-India)**; ECI statistical reports: <https://www.eci.gov.in/general-election-to-loksabha-2024-statistical-reports>.
- **Crosswalk:** result rows identify States/PCs by name rather than code. The snapshot builder matched names to the 543-seat roster in `scripts/data/india-pc-2024.json` using case/punctuation normalisation plus eight explicit spelling aliases (Andhra Pradesh `Narsaraopet`→`Narasaraopet`, `Kurnoolu`→`Kurnool`, `Ananthapur`→`Anantapur`, `Thirupathi`→`Tirupati (SC)`; Bihar `Patliputra`→`Pataliputra`; Dadra & Nagar Haveli and Daman & Diu `Dadar & Nagar Haveli`→`Dadra and Nagar Haveli (ST)`; Maharashtra `Hatkanangale`→`Hatkanangle`; Uttar Pradesh `Baharaich`→`Bahraich`) and three State aliases (`Andaman & Nicobar Islands`, `Dadra & Nagar Haveli and Daman & Diu`, `NCT OF Delhi`). All 542 reported PCs match exactly one roster seat; candidate rows were aggregated by ECI `Party Name` per PC.
- **Surat fallback (documented exception):** Surat (Gujarat PC 24) was returned unopposed in 2024 and is absent from Report 33. Its profile is derived deterministically from the last contested Lok Sabha result there (**2019 Surat**: BJP 795,651; INC 247,421; CPI 5,735; other minor candidates 9,073; NOTA 10,532 — valid party votes 1,057,880, total polled 1,068,412), recorded in the snapshot's `suratFallback` source block. The 2019 result comes from the public ECI 2019 Report 33 compilation [`pratapvardhan/Elections-India-2019`](https://github.com/pratapvardhan/Elections-India-2019/blob/master/eci-2019.csv), cross-checked against the ECI 2019 statistical report and published Surat result tables. No random jitter is used anywhere.

### Mapping heuristic

For each constituency the builder (`scripts/build-india-district-data.py`):

1. Excludes NOTA from the profile base (it is stored separately; party/independent votes are renormalised over the remaining valid party votes).
2. Aggregates each party code into a documented party family (exact sets in `PARTY_FAMILIES` in the builder). The classification reflects each party's 2024 national/regional role and alliance context; it is a heuristic, not a permanent party ideology label. The main families are:
   - `bjp`: BJP.
   - `nda_regional`: NDA-allied regional parties, e.g. TDP, Jana Sena (`JnP`), JD(U), Shiv Sena (`SHS`), LJP(RV), AIADMK, Apna Dal (`ADAL`), RLD, AGP, NDPP, NPP, AJSUP, HAM(S), SKM, SAD, NCP, JD(S), NPF, PMK, DMDK, TMC(M), BDJS, RLTP.
   - `secular_national`: INC, SP, RJD, BSP, NCP(SP), VBA.
   - `left`: CPI(M), CPI, CPI(ML)(L), AIFB, RSP, RSPS, SUCI, AISF.
   - `india_regional`: AITC, DMK, Shiv Sena (UBT), JMM, IUML, VCK, MDMK, AIUDF, Kerala Congress (`KEC`, `KEC(M)`).
   - `other_regional`: YSRCP, BJD, BRS (`BHRS`), NTK, AIMIM, NC (`JKN`), PDP, ZPM, MNF, SDF, UDP, VOTPP, SWP, INLD, GGP, SBSP, SAD(M), AMMK, BOPF, ASP(KR), BVA, CAPS, Revolutionary Goans (`RVLTGONP`), RPI(A).
   - `aap`: AAP (`AAAP`).
   - `independent`: Independents (`IND`).
   - `other`: every unrecognised minor party (the default).
3. Maps each family's vote share to the five game blocs with a fixed linear affinity profile (columns: hindutva_nationalists / secular_welfarists / regional_identitarians / urban_aspirational / rural_agrarians):

| Family | H | S | R | U | A |
| --- | ---: | ---: | ---: | ---: | ---: |
| `bjp` | 0.72 | 0.02 | 0.04 | 0.15 | 0.07 |
| `nda_regional` | 0.38 | 0.03 | 0.30 | 0.12 | 0.17 |
| `secular_national` | 0.02 | 0.58 | 0.08 | 0.13 | 0.19 |
| `left` | 0.01 | 0.66 | 0.07 | 0.06 | 0.20 |
| `india_regional` | 0.03 | 0.26 | 0.46 | 0.10 | 0.15 |
| `other_regional` | 0.02 | 0.21 | 0.52 | 0.07 | 0.18 |
| `aap` | 0.02 | 0.28 | 0.06 | 0.48 | 0.16 |
| `independent` | 0.12 | 0.25 | 0.38 | 0.11 | 0.14 |
| `other` | 0.20 | 0.23 | 0.24 | 0.13 | 0.20 |

4. Runs **iterative proportional fitting (IPF, 60 iterations)** on the 543 raw profiles, weighted by 2024 ECI elector counts, so the electorate-weighted national average equals the `countries.json` INDIA bloc weights (**0.38 / 0.22 / 0.20 / 0.12 / 0.08**) while every district row stays a composition summing to 1 and relative local differences are preserved. This matches how the engine's runtime `calibrateDistrictBlocShares` anchors local profiles to the live national bloc membership.
5. Rounds to five decimal places with a 0.00001 positivity floor, adjusts the largest share for an exact sum of 1, and asserts that all **543 profiles are unique**.

The resulting map has **543 distinct five-bloc profiles** (previously only 59 profiles across 543 seats, with duplicate groups up to 72 seats). Examples: Gujarat is 0.548 `hindutva_nationalists` (Surat 0.627 from its 2019 fallback), Kerala 0.429 `secular_welfarists`, Andhra Pradesh 0.443 `regional_identitarians`, Tamil Nadu 0.398 `regional_identitarians`, Uttar Pradesh 0.397 `hindutva_nationalists` / 0.281 `secular_welfarists`, and West Bengal 0.339 `hindutva_nationalists` / 0.318 `regional_identitarians`.

Andhra Pradesh is no longer a single state clone — all 25 seats have distinct profiles:

| Constituency | H | S | R | U | A |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nellore | 0.24822 | 0.09836 | 0.47439 | 0.08504 | 0.09399 |
| Bapatla (SC) | 0.24551 | 0.09644 | 0.47991 | 0.08440 | 0.09374 |
| Ongole | 0.22209 | 0.10048 | 0.50266 | 0.08121 | 0.09356 |

The profiles change only which voters are locally present; the live campaign's per-bloc party support, party valence, tactical squeeze and national polling still determine projected district votes and seats. Because the game's default India roster gives several blocs similar party preferences, small profile differences can look muted in a lopsided poll; in a competitive multi-bloc poll they produce clearly different local shares and winners (the verifier tests both a seeded real-roster projection and a controlled bloc-aligned projection).

## Engine, Atlas and save behaviour

- Uses the existing **`district-fptp`** engine unchanged: one winner per constituency after tactical squeeze, zero-vote constituencies elect no one, and exact ties break deterministically to the lower candidate ID. `totalSeats` is 543, `groups` results are empty, and a majority is 272.
- **Metadata groups:** 36 groups (one per State/UT, `seats` equal to the State/UT's constituency count) exist because the shared schema requires every district to belong to a group. They let the Atlas build 36 State/UT aggregate units (Uttar Pradesh 80, Maharashtra 48, …; all 36 sum to 543). They are **not** a proportional-representation tier; India offers no `district-pr` mode. `seatAllocationLevel` resolves to `region`, but no PR table is shown for FPTP.
- **Atlas / UI:** `ATLAS_UNIT_LABELS.INDIA` uses **constituency/constituencies** for districts and **state/UT**, **states and UTs** for regions; `displayCountryName('INDIA')` is `India`; `winnerModeNoun` returns **MP** for India FPTP maps (chip "MP", legend "MPs"). Setup lists India among map countries, and the preview/summary reads **"543 constituencies · 543 seats · 272 for a majority"**. At default zoom only the 36 State/UT anchors are labelled; constituency labels appear when zoomed (≥ 2.05) or via search/Places.
- **Declaration Night:** 543 individual single-seat steps, sorted by margin then weight, awarding all 543 seats; the existing large-chamber timing curve adapts from the UK 650-seat timing.
- **Saves:** normalisation accepts `district-fptp` for India with 543 district entries, 0 groups and `totalSeats` 543, and preserves `previousElection` / `sittingParliament` with that mode. Saves with a wrong total (e.g. 542), a missing constituency, or a mode not offered for India are safely dropped/fall back to `national-pr`; older India `national-pr` saves still load unchanged.

## Limitations

- Geometry is an approximate, community-compiled 2024 reference, not an ECI-certified boundary file; edge detail is simplified (~2.2 km), and the 2022 J&K and 2023 Assam boundaries are as represented in that community reference. Island outlines are approximate and Lakshadweep is an enlarged inset, not at true scale/position.
- The map implements the **543-seat boundaries in force for the next election as of 26 December 2026**. The Delimitation Act, 2026's 850-seat expansion and one-third women's reservation are law but await a Delimitation Commission and its final orders; they are not playable yet.
- Reserved SC/ST seats are shown in names only; the game does not restrict which party or candidate may contest them, and it does not model the women's reservation, anti-defection law, pre-poll alliances (NDA/INDIA bloc), recognised-party symbols, or the nominated-member rules.
- The default India roster has twenty parties with state scopes for regional parties (BJP, INC, AAP and TMC are national); parties outside their scope do not contest those constituencies. Players can still add or merge parties in setup.
- Bloc profiles are a **curated party-family proxy** derived from 2024 ECI constituency votes, not official bloc membership, census/survey cross-tabs, candidate personal-vote estimates or a forecast. The family classification and five-bloc affinity matrix are game heuristics; real alliances and party labels change over time, unrecognised minor parties/independents fall into `other`/`independent`, and Surat uses its last contested 2019 result because 2024 was unopposed. The map does not reproduce the real 2024 seat result.
- Elector weights and bloc profiles are not a forecast or a replay of the 2024 result; the game's national PR mode remains a separate, non-geographic vote-share contest.
- Curated place data (`src/data/places.json`) now gives **Kochi** its missing region, `Western Ghats`, matching the India region bank in `event_variables.json`; see [the country data hygiene audit](../data-hygiene.md).

## Verification

Run directly or through `npm run verify` (the verifier is wired into `verify:districts`):

```bash
node scripts/verify-india-districts.mjs
npm run validate:data
npm run verify
npm run typecheck -- --pretty false
npm run build
```

`scripts/verify-india-districts.mjs` bundles TypeScript with esbuild and asserts: 543 constituencies; 36 State/UT groups (28 States = 524 seats, 8 UTs = 19); full ECI 2024 distribution; 412 GEN / 84 SC / 47 ST; 2024 elector weights totalling 979,751,847 (Surat 1,786,287); every district's five positive blocs sum to 1; **543/543 unique bloc profiles** and electorate-weighted anchoring to the 0.38/0.22/0.20/0.12/0.08 country mix; documented result-snapshot provenance (checksum, 543 rows, single 2019 Surat fallback, state-level political geography sanity checks); explicit Nellore / Bapatla (SC) / Ongole profile differences and 25/25 unique Andhra Pradesh profiles; IPF calibration against the country mix and a shifted live target; seeded real-roster projection producing 25/25 distinct AP share vectors with Nellore/Bapatla/Ongole share differences and exact national-share reconciliation; a controlled competitive bloc-aligned projection producing visibly distinct AP shares and multiple winning parties; north-up/west-left map orientation and 1000×700 bounds; Lakshadweep inset and A&N visibility; modes/labels/copy/unit words/`MP` noun; FPTP tie, zero-vote and tactical-squeeze guards; a 543-seat fixture (303–240–0); mandate helpers; Atlas 543 seats / 272 majority / 36 regions summing 543; 543-step reveal summing 543; save round-trip and rejection/legacy cases.
