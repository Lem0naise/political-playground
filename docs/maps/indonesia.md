# Indonesia DPR RI map (2024 apportionment)

The `INDONESIA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **People’s Representative Council** (*Dewan Perwakilan Rakyat Republik Indonesia*, DPR RI) as a playable district election: **580 seats elected in 84 multi-member electoral districts** (*daerah pemilihan*, dapil) across **38 provinces**. Each dapil allocates its 3–10 seats by the **Sainte-Laguë highest-averages method**, and parties below the **4% national parliamentary threshold** of valid votes are excluded from seat allocation, with their votes not transferred. **291 seats** form a majority.

The game’s `district-pr` mode elects party lists at the dapil level. Indonesia’s real ballots are **open lists** where voters may also mark a candidate and each party’s seats go to its highest-polling candidates (BPP/personal-vote ranking). That candidate-level ranking is **not modelled**: the engine allocates all seats by party/list vote only. This is stated in the mode copy, the `source.note` and below.

## Current-law check (26 December 2026)

- **Chamber and apportionment:** 580 DPR seats across 84 dapil in 38 provinces is the apportionment in **KPU Regulation (PKPU) No. 6 of 2023, Lampiran I**, used at the 14 February 2024 election (up from 575 seats / 80 dapil in 2019 after the four new Papua provinces were created). Each dapil elects 3–10 seats. No successor dapil regulation or province change for 2029 was found in force on 26 December 2026; the four new Papua provinces (Papua Selatan, Papua Tengah, Papua Pegunungan, Papua Barat Daya) each form one 3-seat dapil, and the other 32 provinces are unchanged in the PKPU 6/2023 table.
- **Allocation method:** **Sainte-Laguë** (odd divisors 1, 3, 5, 7, …) per dapil under **UU No. 7 of 2017 on General Elections, Art. 415**, used at the 2019 and 2024 elections. The engine uses `allocation: "sainte-lague"` on all 84 groups.
- **National threshold:** **UU 7/2017 Art. 414(1)** sets a **4%** threshold of valid votes **nationwide** for DPR seats (it does not apply to provincial/regency legislatures). The engine implements it as country-level `thresholds: { party: 4 }`, pooled across all 84 dapil before each dapil’s allocation; exactly 4.00% qualifies (`>= 4% - 1e-9`), anything lower is excluded. Below-threshold votes stay in the valid-vote denominator and are **not transferred**. This matches 2024: eight parties cleared 4%, PPP fell just short at 3.87%, and DPR seats total 580.
- **Constitutional Court status:** **MK Decision No. 116/PUU-XXI/2023** (29 February 2024) held Art. 414(1) constitutional for the 2024 election but **conditionally constitutional** for 2029 onward, requiring the legislature to revise the parliamentary threshold and its percentage first. A follow-up petition was ruled inadmissible/premature in March 2026 because the revision had not been made. As of December 2026 the 4% figure therefore remains the threshold in force; a draft election bill (RUU Pemilu) was under discussion with a 5% proposal among options but was **not enacted**. If Parliament changes the threshold or the 2029 dapil apportionment before the next election, update `thresholds`/groups and this doc.
- **Open-list rule:** MK Decision No. 114/PUU-XX/2022 (June 2023) kept open lists; candidate order is by personal votes. Not modelled in this game beyond party-list seat totals.
- **Presidential election (mode added):** Indonesia now offers a standalone **Presidential election** campaign type using the real UU 7/2017 art. 416(1)–(2) / 1945 Constitution art. 6A(3)–(4) rule: a President/Vice-President ticket needs **more than 50% of the national vote** (strictly >50%) **and at least 20% in more than half of the provinces**; with **38 provinces**, more than half means more than 19, i.e. **at least 20 provinces**. KPU Decision No. 503/2024 makes the per-province 20% test inclusive (`≥20%`). If no ticket meets both conditions, the top two advance to a runoff. The old art. 222 nomination threshold (20% DPR seats or 25% national valid votes) was struck down by MK Decision 62/PUU-XXII/2024 for 2029 and is not modelled; the `INDONESIA` country record now has President Prabowo Subianto and an eight-party roster (Gerindra, PDI-P, Golkar, PKB, NasDem, PKS, Demokrat, PAN), with each party leader treated as the presidential ticket (no separate vice-presidential running mate). MK Decision 39/PUU-XVII/2019's exception for an election with only two pairs is documented as not modelled. See [`docs/presidential-elections.md`](../presidential-elections.md#indonesia-two-round-national-vote-with-provincial-spread).

## Data and sources

- **Dapil composition, seats and party votes:** `scripts/data/indonesia-dapil-2024.json` is a checked-in snapshot built from:
  - **PKPU No. 6 of 2023, Lampiran I** (official dapil list, seat counts and regency/city composition): <https://jdih.kpu.go.id/data/data_pkpu/2023pkpu006.pdf> (also published via KPU’s infopemilu portal, <https://infopemilu.kpu.go.id/Pemilu/2024/Dapil_dpr>). The PDF text was used to cross-check the 84 dapil, 38-province counts and 580-seat apportionment.
  - **BIG DATA PEMILU / bedahdapil.com** 2024 DPR RI API, accessed 26 December 2026: <https://bedahdapil.com/api/pemilu/2024/dpr/dapil> and per-dapil `/kabupaten` lists. The snapshot records each dapil’s official name, KPU dapil code, province, seats, 514 domestic regency/city codes (Kemendagri/BPS codes, unique and assigned once), and all 18-party vote totals from the dapil aggregate endpoint (sum **151,796,539** valid votes nationwide; minor differences of a few votes exist between the site’s own per-regency roll-ups and its dapil totals, so the dapil aggregate figure is used consistently). This is a secondary compilation of KPU’s 2024 results, not the raw KPU C1 upload.
  - **Geometry:** **Badan Informasi Geospasial (BIG)**, `BATAS_KABKOTA_AR` **Edisi Tahun 2026 Semester 1** (1 June 2026), simplified tier distributed by <https://github.com/dmxsan/indonesia-admin-boundaries> (pinned `v2026.06`, 514 kabupaten/kota polygons, 38 provinces, EPSG:4326, ~111 m simplification). Cached at `/tmp/opencode/geo/indonesia/idn-districts.geojson`. BIG open geospatial data attribution applies; the dmxsan repository packaging is MIT.
  - **Presidential law:** 1945 Constitution art. 6A(3)–(4); UU No. 7 of 2017 art. 416 (<https://peraturan.bpk.go.id/Details/37644/uu-no-7-tahun-2017>); KPU Decision No. 503 of 2024 counting procedure (<https://jdih.kpu.go.id/data/data_kepkpu/2024kpt503.pdf>) with inclusive ≥20% provincial status and the `(province count / 2) + 1` more-than-half threshold; MK Decisions 39/PUU-XVII/2019 (two-pair exception) and 62/PUU-XXII/2024 (art. 222 nomination threshold struck down for 2029); 38 provinces after the 2022 Papua split.
- **Weights:** each dapil’s `weight` is its 2024 valid vote total from the snapshot (1,049,xxx to ~3.2M), not a separate population estimate.
- **Local bloc profiles:** the existing five Indonesia blocs in `public/data/countries.json` (`secular_nationalists`, `traditionalist_muslims`, `orthodox_islamists`, `resource_oligarchs`, `urban_reformers`) are filled per dapil by a documented **party-vote-to-bloc heuristic** on the 2024 dapil vote totals, renormalised to 1 and rounded to 4 decimals:

  | 2024 party | Game bloc |
  | --- | --- |
  | PDI-P, NasDem, Demokrat, Hanura | `secular_nationalists` |
  | PKB, PAN, PPP, PBB | `traditionalist_muslims` |
  | PKS, Partai Ummat, Gelora | `orthodox_islamists` |
  | Golkar, Gerindra, Perindo, Garuda, PKN | `resource_oligarchs` |
  | PSI, Partai Buruh | `urban_reformers` |

  Weighted by 2024 valid votes, the national aggregate is **secular nationalists 34.5%, traditionalist Muslims 22.0%, orthodox Islamists 9.7%, resource oligarchs 30.3%, urban reformers 3.5%**. This is a transparent proxy for regional party geography (e.g. stronger PKS/orthodox weight in Aceh and West Sumatra, stronger PDI-P/secular weight in Bali and parts of Java), **not** survey data, census demographics or a claim that the game’s parties match the 2024 party system. All five blocs are positive in every dapil. No scopes were added: the existing Indonesia roster is national.

## 2024 national result (used for bloc calibration and verification)

The verifier allocates the 84 real dapil tallies through the game engine and reproduces the official 2024 DPR result exactly:

| Party | 2024 valid votes | Share | Seats |
| --- | ---: | ---: | ---: |
| PDI-P | 25,387,279 | 16.72% | 110 |
| Golkar | 23,208,654 | 15.29% | 102 |
| Gerindra | 20,071,708 | 13.22% | 86 |
| PKB | 16,115,655 | 10.62% | 68 |
| NasDem | 14,660,516 | 9.66% | 69 |
| PKS | 12,781,353 | 8.42% | 53 |
| Demokrat | 11,283,160 | 7.43% | 44 |
| PAN | 10,984,003 | 7.24% | 48 |
| PPP | 5,878,777 | 3.87% | 0 |
| PSI | 4,260,169 | 2.81% | 0 |
| Perindo | 1,955,154 | 1.29% | 0 |
| Gelora | 1,281,991 | 0.84% | 0 |
| Hanura | 1,094,588 | 0.72% | 0 |
| Partai Buruh | 972,910 | 0.64% | 0 |
| Partai Ummat | 642,545 | 0.42% | 0 |
| PBB | 484,486 | 0.32% | 0 |
| Garuda | 406,883 | 0.27% | 0 |
| PKN | 326,708 | 0.22% | 0 |
| **Total** | **151,796,539** | **100%** | **580** |

The eight qualifying parties sum to 580 seats; removing the 4% threshold (control fixture in the verifier) lets PPP win seats as well. The snapshot’s `expectedSeats2024` records these figures. Per-dapil candidate winners from 2024 are not stored; the map colours each dapil by its leading party list in simulated results.

## Apportionment table (PKPU 6/2023 Lampiran I)

| Province | Dapil | Seats | Dapil (seats) |
| --- | ---: | ---: | --- |
| Aceh | 2 | 13 | Aceh I (7), Aceh II (6) |
| North Sumatra | 3 | 30 | Sumatera Utara I (10), Sumatera Utara II (10), Sumatera Utara III (10) |
| West Sumatra | 2 | 14 | Sumatera Barat I (8), Sumatera Barat II (6) |
| Riau | 2 | 13 | Riau I (7), Riau II (6) |
| Jambi | 1 | 8 | Jambi (8) |
| South Sumatra | 2 | 17 | Sumatera Selatan I (8), Sumatera Selatan II (9) |
| Bengkulu | 1 | 4 | Bengkulu (4) |
| Lampung | 2 | 20 | Lampung I (10), Lampung II (10) |
| Bangka Belitung Islands | 1 | 3 | Kepulauan Bangka Belitung (3) |
| Riau Islands | 1 | 4 | Kepulauan Riau (4) |
| Jakarta | 3 | 21 | DKI Jakarta I (6), DKI Jakarta II (7), DKI Jakarta III (8) |
| West Java | 11 | 91 | Jawa Barat I (7), Jawa Barat II (10), Jawa Barat III (9), Jawa Barat IV (6), Jawa Barat V (9), Jawa Barat VI (6), Jawa Barat VII (10), Jawa Barat VIII (9), Jawa Barat IX (8), Jawa Barat X (7), Jawa Barat XI (10) |
| Central Java | 10 | 77 | Jawa Tengah I (8), Jawa Tengah II (7), Jawa Tengah III (9), Jawa Tengah IV (7), Jawa Tengah V (8), Jawa Tengah VI (8), Jawa Tengah VII (7), Jawa Tengah VIII (8), Jawa Tengah IX (8), Jawa Tengah X (7) |
| Yogyakarta | 1 | 8 | Daerah Istimewa Yogyakarta (8) |
| East Java | 11 | 87 | Jawa Timur I (10), Jawa Timur II (7), Jawa Timur III (7), Jawa Timur IV (8), Jawa Timur V (8), Jawa Timur VI (9), Jawa Timur VII (8), Jawa Timur VIII (10), Jawa Timur IX (6), Jawa Timur X (6), Jawa Timur XI (8) |
| Banten | 3 | 22 | Banten I (6), Banten II (6), Banten III (10) |
| Bali | 1 | 9 | Bali (9) |
| West Nusa Tenggara | 2 | 11 | Nusa Tenggara Barat I (3), Nusa Tenggara Barat II (8) |
| East Nusa Tenggara | 2 | 13 | Nusa Tenggara Timur I (6), Nusa Tenggara Timur II (7) |
| West Kalimantan | 2 | 12 | Kalimantan Barat I (8), Kalimantan Barat II (4) |
| Central Kalimantan | 1 | 6 | Kalimantan Tengah (6) |
| South Kalimantan | 2 | 11 | Kalimantan Selatan I (6), Kalimantan Selatan II (5) |
| East Kalimantan | 1 | 8 | Kalimantan Timur (8) |
| North Kalimantan | 1 | 3 | Kalimantan Utara (3) |
| North Sulawesi | 1 | 6 | Sulawesi Utara (6) |
| Central Sulawesi | 1 | 7 | Sulawesi Tengah (7) |
| South Sulawesi | 3 | 24 | Sulawesi Selatan I (8), Sulawesi Selatan II (9), Sulawesi Selatan III (7) |
| Southeast Sulawesi | 1 | 6 | Sulawesi Tenggara (6) |
| Gorontalo | 1 | 3 | Gorontalo (3) |
| West Sulawesi | 1 | 4 | Sulawesi Barat (4) |
| Maluku | 1 | 4 | Maluku (4) |
| North Maluku | 1 | 3 | Maluku Utara (3) |
| Papua | 1 | 3 | Papua (3) |
| West Papua | 1 | 3 | Papua Barat (3) |
| South Papua | 1 | 3 | Papua Selatan (3) |
| Central Papua | 1 | 3 | Papua Tengah (3) |
| Highland Papua | 1 | 3 | Papua Pegunungan (3) |
| Southwest Papua | 1 | 3 | Papua Barat Daya (3) |
| **Total** | **84** | **580** | |

Seat-size distribution: 11 dapil elect 3 seats, 5 elect 4, 1 elects 5, 15 elect 6, 14 elect 7, 19 elect 8, 8 elect 9 and 11 elect 10.

## Map provenance and approximation

- **How each map unit relates to an allocation group:** every one of the 84 polygons is exactly one dapil and one `groups[]` seat group (`districtIds: [id]`), with the same id/name and its statutory seat count. There are no multi-dapil groups and no national list group. Each district carries `nation: "Indonesia"` and `region` = its province (38 English province names), so the Atlas can aggregate the 84 dapil into 38 provinces of 3–91 seats; the 84 dapil allocation sums to 580. Presidential mode sets `presidentialUnit: "region"` and `presidentialUnitLabels: { one: "province", many: "provinces" }`, so the same 84 dapil polygons are grouped into **38 province map/projection units** (one key per province, multiple dapil paths per province) with a 38-step Declaration Night reveal.
- **Dapil geometry is an administrative union approximation, `mapKind: "admin"`:** Indonesia’s 84 DPR dapil are legally composed of whole kabupaten/kota (regency/city) units listed in PKPU 6/2023 Lampiran I. `scripts/build-indonesia-district-data.py` unions the 514 BIG kabupaten/kota polygons by those official compositions (all 514 units used exactly once; none unassigned) to form the 84 dapil shapes. The result follows the official boundaries at regency/city precision, but the underlying geometry is BIG’s administrative boundary layer (indicative boundaries, not KPU’s official electoral boundary layer), so `mapKind` is honestly `admin`, not `official`.
- **Overseas voters:** **DKI Jakarta II** includes 129 overseas polling posts (embassies/consulates/cities abroad, 517,839 votes in the per-regency roll-up) in addition to Jakarta Pusat and Jakarta Selatan. These overseas voters are part of the dapil’s 2024 vote totals and its 7 seats, but they have no polygon; the map unit for DKI Jakarta II consists of the two Jakarta administrative cities only. This is recorded in `source.note` and the snapshot (`nonGeographicVotePosts: 129`).
- **Projection and orientation:** single full-archipelago panel, north-up equirectangular at mid-latitude **2.5°S** (`x = lon × cos 2.5°`, `y = −lat`), fitted with 14 px padding into the shared **1000 × 700** viewBox. The span is 94.97°E–141.02°E and 11.01°S–6.08°N, so the country occupies the full width (x 14.8–986) and vertical band y 173.1–530.5; no inset was needed, Papua remains to the far right at its true relative position, and all 38 provinces appear on one continuous map. Paths are simplified at 0.4 px tolerance with polygons under 0.2 px² dropped; labels are representative points of each dapil’s largest kept polygon. The builder asserts labels are inside the canvas; the verifier asserts north-is-up (Aceh above East Nusa Tenggara, North Sulawesi above South Sulawesi, North Kalimantan above South Kalimantan, Papua above South Papua), west-is-left (Aceh → North Sumatra → Jakarta → East Java → Bali → Maluku → Papua → South Papua), 38-province coverage, and path coordinates inside 1000 × 700.
- **Totals:** 84 dapil, 163,085 SVG path characters, 38 province aggregates summing to 580 seats.

## Engine and UI behaviour

- **Modes:** `modes: ["district-pr", "national-pr"]`; no FPTP mode is offered. `district-pr` is labelled **People’s Representative Council (DPR)** with summary `580 seats · 84 dapil · 38 provinces · Sainte-Laguë · 4% national threshold` and a description covering the 84 dapil, Sainte-Laguë, 4% national threshold, 291-seat majority and the open-list caveat. `national-pr` remains available as the generic national vote-share mode.
- **Allocation:** `allocateDistrictSeats('district-pr', ...)` sums each dapil’s votes, applies the country-wide 4% threshold (`countryThresholdEligibleIds`) across all 84 dapil, then runs Sainte-Laguë independently in each group among eligible parties. No per-group `threshold` is set (a per-dapil 4% test would be legally wrong). Zero-vote dapil groups award no seats; a zero-vote national total produces no seats; with positive votes every dapil fills its statutory seat count, so 580 seats are allocated.
- **Threshold copy:** the Results tab and Declaration Night desk show `National threshold: 4% for parties — lists below the threshold win no seats.` The added district detail note states that lists below the national threshold win no seats and their votes are not transferred. Because Indonesia uses a country-level threshold, the per-dapil seat table's column is absent; the threshold is shown in the Results summary and each dapil detail card.
- **Atlas:** unit words are **dapil** (singular/plural) and **province/provinces** (`ATLAS_UNIT_LABELS.INDONESIA`). The model exposes 84 dapil and 38 province aggregates (`region` level; no redundant nation level), 580 total seats, 291 majority, and `seatAllocationLevel: "district"` so the Results seat table lists the 84 dapil. Map polygons are coloured by each dapil’s leading seat winner; dapil detail shows local votes, seats won, and the national threshold note. Declaration Night declares 84 dapil waves of 3–10 seats each, summing to 580.
- **Presidential mode:** `supportsPresidentialCampaign('INDONESIA')` is true, `PRESIDENTIAL_SYSTEMS.INDONESIA` is `two-round`, and `INDONESIA` carries `presidentialSpread: { thresholdPercent: 20, minRegions: 20 }` (validated by `validate-data.mjs`). Setup summary/card/explainer and candidate explainer mention the >50% national and ≥20% in 20 of 38 provinces conditions and runoff; the campaign stage shows a **Province projection** with 38 units over the 84 dapil paths and rule-aware first-round copy; `finalizePresidentialElection` enforces both conditions after projecting first-round regions and falls back to the top-two runoff when either fails (strict >50% national, inclusive ≥20% provincial share, ≥20 qualifying provinces). Results use province unit words, reveal 38 provinces, and preserve 38-province breakdowns in saves for runoff and no-runoff outcomes. France/USA behaviour is unchanged when `presidentialSpread` is absent.
- **Saves:** the DPR mode needed no new persisted field: `normalizeDistrictResults` accepts the 84-group/580-seat `district-pr` result, checks every group’s seat total against the apportionment and `seatsByParty` against 580, rejects wrong totals/missing groups/over-filled groups, and drops malformed results while preserving older national-PR saves. Presidential saves follow the shared `campaignType: 'presidential'` normalization (force `national-pr`, clear district artifacts, preserve `system: 'two-round'`, round rows, 38-province `regions`, `runoff`, `finalistIds` and any `secondRound`).

## Verification

```bash
node scripts/verify-indonesia-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`scripts/verify-indonesia-districts.mjs` (esbuild-bundled TypeScript, same shape as the other country verifiers) checks:

- 84 dapil, 84 seat groups, 38 provinces and all 38 official province `[dapil, seats]` totals summing to 580; spot checks for Aceh (7+6), Jakarta (6+7+8), West Java (91 across 11) and the six Papua provinces (3 each); all seats in the legal 3–10 range.
- Snapshot integrity: 514 unique regency codes, all 18 parties in every dapil, per-dapil votes summing to the national 151,796,539, 8 qualifying parties and the official 2024 seat totals (PDI-P 110, Golkar 102, Gerindra 86, NasDem 69, PKB 68, PKS 53, PAN 48, Demokrat 44), PPP at 3.87%.
- Blocs: only the five `countries.json` blocs, all positive, each dapil sum ≈ 1, profiles match the snapshot 2024 vote-to-bloc derivation within tolerance, weighted national mix matches, and Aceh vs Bali geography differs in the expected direction.
- Geography: admin `mapKind`, source attribution (BIG, PKPU 6/2023, 2024 results, open-list caveat), valid M/L/Z paths inside 1000×700, all labels inside canvas, north-up and west-left orientation pairs across the full longitude span.
- Modes/copy: mode list, label, description (84 dapil, Sainte-Laguë, 4%, 291 majority, open-list caveat), summary fragments, `dapil`/`province` unit words, `thresholdPercentLabel`.
- Allocation: real 2024 official result matches engine output and a reference Sainte-Laguë + national threshold implementation; removing the threshold lets PPP win seats while still filling 580; exact-4.00% boundary included even in a dapil where the party is locally at 3%; 3.99995% excluded even where locally above 4% (proves national pooling); below-threshold votes remain in the denominator and every dapil still fills; no-threshold control; all-zero and partial-zero guards; uniform 580-seat fixture matches per-dapil reference for all 84 dapil; 291-of-580 majority helper.
- Save/Atlas/reveal: real 2024 allocation with an 18-party roster survives `normalizeGameState`; 579-seat total, missing group and over-filled group are rejected; an older national-PR save still normalizes; `buildAtlasModel` reports 84 dapil, 38 provinces with official seat totals summing 580, 291 majority, dapil/province unit words, threshold summary, PDI-P 110/Golkar 102; `buildAtlasRevealPlan` produces 84 single-dapil waves summing to 580.
- Presidential mode: support/system/config/labels/spread-rule copy; 38-province projection over all 84 dapil paths with weighted shares matching the national result; 38 map units and 38-step reveal plan; deterministic fixtures for exact 50% national (strict >50% fails to a runoff), exact 20% province inclusion (20 qualifying provinces win in round one), 19 qualifying provinces (runoff despite >50% national), and runoff fallback when national majority fails spread; save round-trip for both no-runoff and runoff presidential saves with 38 province breakdowns.

## Regenerating

```bash
python3 scripts/build-indonesia-district-data.py
```

The builder reads `scripts/data/indonesia-dapil-2024.json`, caches/downloads the pinned BIG simplified regency GeoJSON to `/tmp/opencode/geo/indonesia/idn-districts.geojson` if absent, dissolves the 514 kabupaten/kota into the 84 dapil, projects/simplifies them into 1000 × 700, and replaces **only** `countries.INDONESIA` in `src/data/districts.json` atomically while preserving every other country and top-level field. Do not hand-edit the generated paths; change the snapshot/builder constants instead.

## Limitations and approximations

- **Open-list candidate seats not modelled:** the engine elects party lists in each dapil; it does not model candidate personal-vote ranking, BPP/strict-majority vs party-order seat awarding, the 30% women candidate quota, or individual candidate profiles. Simulated “winners” are party vote leaders per dapil.
- **Geometry precision:** `mapKind: "admin"` because dapil polygons are unions of BIG 2026 kabupaten/kota administrative polygons simplified to 0.4 px, not KPU’s official electoral boundary geometry. Small islands under 0.2 px² are omitted; DKI Jakarta II’s 129 overseas polling posts have no polygon, and the three Jakarta dapil are tiny at default zoom (use zoom/search/Places).
- **Secondary results compilation:** 2024 votes come from bedahdapil.com’s KPU-derived dapil aggregates (151,796,539 valid votes) rather than raw KPU C1 files; some per-regency roll-up totals differ by a handful to a few thousand votes from the dapil aggregate, and the dapil aggregate is used. The snapshot is frozen at 26 December 2026.
- **Bloc profiles are a heuristic:** 2024 party votes mapped into the game’s five existing blocs by the table above; not survey/census data. The roster was refreshed to eight major parties and the country population updated in the 31 December 2026 pass, though the game still simplifies the party system and will not exactly reproduce the 2024 seat totals in normal play; the real result is used for bloc geography and deterministic verification only.
- **Pending 2029 law:** the 4% threshold is conditionally constitutional for 2029 and Parliament was still debating a replacement (a 5% proposal was circulating in December 2026). This map implements the law in force for the 2024 election / still in force on 26 December 2026: 84 dapil, 580 seats, Sainte-Laguë, 4%. If the election law or apportionment changes before 2029, update `thresholds`, the snapshot seats/composition and rebuild.
- **Chamber scope:** the bundled map covers the 84 DPR dapil; DPD (152 regional representatives, 4 per province, non-partisan) and provincial/regency legislatures (DPRD) remain out of scope. Presidential mode reuses the 84 dapil polygons grouped into 38 provinces rather than a separate province boundary layer.
- **Presidential approximations:** no separate vice-presidential running mate/ticket or presidential nomination threshold (art. 222 was struck down by MK 62/PUU-XXII/2024 for 2029); party leaders stand as candidates. MK 39/PUU-XVII/2019's two-pair exception to art. 416(1), art. 416(3)–(5) regional-spread tie-breaks, and KPU 503/2024's exclusion of overseas valid votes from the art. 416 determination are not modelled (DKI Jakarta II overseas posts remain folded into its dapil votes and the national/province totals). Province projections derive from the documented 2024 vote-to-bloc heuristic, not province polling, and the expanded game roster does not reproduce the 2024 presidential result.
