# Japan House of Representatives map

The `JAPAN` entry in [`src/data/districts.json`](../../src/data/districts.json) models the House of Representatives (Shūgiin) under the **parallel mixed-member majoritarian** system in force for the 2024 general election:

- **465 seats total:** 289 members elected by first past the post in single-member districts, plus 176 members elected by party-list proportional representation in 11 regional blocks. The two tiers are **parallel, not compensatory**: district victories never reduce a party's block-list seats, and there are no overhang or levelling seats.
- **Two ballots:** each voter casts one vote for a named district candidate and one vote for a party (party-list). District winners are decided by plurality; block seats are allocated by the D’Hondt highest-averages method with **no vote threshold**.
- **Current statutory map (2022 revision, used in 2024):** 289 official single-member districts across all 47 prefectures and 11 statutory proportional blocks with seats summing to 176:

  | PR block | PR seats | SMD districts |
  | --- | ---: | ---: |
  | Hokkaido | 8 | 12 |
  | Tohoku | 12 | 21 |
  | North Kanto | 19 | 33 |
  | South Kanto | 23 | 36 |
  | Tokyo | 19 | 30 |
  | Hokuriku-Shinetsu | 10 | 18 |
  | Tokai | 21 | 33 |
  | Kinki | 28 | 45 |
  | Chugoku | 10 | 17 |
  | Shikoku | 6 | 10 |
  | Kyushu | 20 | 34 |
  | **Total** | **176** | **289** |

- **Map detail levels:** districts (289), PR blocks (11, from each district's `region`), and prefectures (47, from each district's `nation`). Winner colouring at district level shows the single-member district winner; at block level it shows the combined seat leader (district winners in the block plus the block's party-list seats). The Atlas Results tab lists both the district tier and the separate PR block allocation.

## Current rules and the 2026 reform

As of **26 December 2026**, the 465-seat system above is the law in force. Under the Public Offices Election Act:

- Voters write a candidate's name on the district ballot and a party name (or abbreviation) on the proportional ballot. The 289 district seats are won by the highest-polling candidate (with a validity floor in real law).
- The 176 proportional seats are allocated **within each of the 11 blocks by D’Hondt** (votes divided by 1, 2, 3, …). There is no nationwide or block-level percentage threshold for winning seats.
- A party may submit a block list if it has at least five Diet members (either chamber), won at least 2% of valid votes in the most recent national election, or fields enough list candidates in the block (two-tenths of the block's seats). Lists are closed/ordered, but dual candidates on the same rank are ordered by their district runner-up ratio (惜敗率).
- A candidate who loses a single-member district may be revived through the party's block list; under the 2024 rules the candidate must have won at least **one-tenth** of valid district votes. District winners and candidates below that floor are treated as not on the list for both the D’Hondt count and the order of election.

**Enacted but not yet in force — 23 December 2026 reform.** On 23 December 2026 the Diet enacted an amendment (Public Offices Election Act revision) that:

- cuts proportional seats from 176 to 145 and the total from **465 to 434**, keeping 289 single-member districts;
- merges Chugoku (10) and Shikoku (6) into a single **Chugoku-Shikoku** block with 13 seats, reducing 11 blocks to 10 (Hokkaido 6, Tohoku 10, North Kanto 16, South Kanto 19, Tokyo 16, Hokuriku-Shinetsu 8, Tokai 17, Kinki 23, Chugoku-Shikoku 13, Kyushu 17);
- replaces D’Hondt with **modified Sainte-Laguë** (divisors 1.4, 3, 5, 7, …);
- raises the district-vote floor for a dual candidate's proportional revival from **one-tenth to one-sixth** of valid votes;
- makes unfilled list seats vacancies instead of transferring them to other parties, and adjusts deposit-forfeiture rules; a unified multi-party list system is to be enabled by later legislation.

The amendment's commencement is tied to the law implementing the next single-member redistricting (the boundaries commission is to recommend in 2027), so it does **not** apply to a general election held before that date. This repository models the **465-seat 289+176 system in force on 26 December 2026** across 11 blocks, matching the 2024 boundaries and 2020 Census apportionment. The 2026 reform is documented here and in the `source.note` field so the map can be updated when the new apportionment takes effect.

## Data and sources

- **289 district polygons:** [sankei-news/japan-constituency-map](https://github.com/sankei-news/japan-constituency-map), `japanese_constituency_map.geojson`, the 2022-revision boundaries used in the 2024 House of Representatives election. Licence: **CC BY 4.0**. The repository documents its inputs as the Ministry of Land, Infrastructure, Transport and Tourism (MLIT) National Land Numerical Information administrative boundaries (`N03`) and the University of Tokyo Center for Spatial Information Science / Akira Nishizawa single-member constituency polygons (published as CC0-equivalent at [gtfs-gis.jp/senkyoku](https://gtfs-gis.jp/senkyoku/)). The GeoJSON was cached under `/tmp/opencode/geo/japan/` at build time.
- **Population weights:** 2020 Census single-member-district population totals from [gtfs-gis.jp/senkyoku2022](https://gtfs-gis.jp/senkyoku2022/senkyoku2022_toukei.zip) (`02_*.csv`, column `人口_総数`), attributed to each district by its `kucode`. gtfs-gis.jp permits use with attribution (CC-BY-equivalent) and treats the district polygons as public domain / CC0-equivalent. Weights are raw 2020 district populations; the 289 values sum to about 126.1 million.
- **Block and prefecture structure:** district `prefecture` codes (1–47) map to official prefectures; district `constituency` numbers map to `"<Prefecture> <n>"` English names. The 11 blocks follow the Public Offices Election Act Schedule 2 (2022 revision), with the prefecture-to-block grouping listed in the builder. Each district carries `region` = its PR block and `nation` = its prefecture, so Atlas block aggregates match the statutory list groups exactly.
- **Legal sources:** Ministry of Internal Affairs and Communications (Sōmushō) election-system pages ([House of Representatives single-member district counts](https://www.soumu.go.jp/senkyo/senkyo_s/naruhodo/naruhodo03.html), [2022 redistricting](https://www.soumu.go.jp/senkyo/senkyo_s/news/senkyo/shu_kuwari/shu_kuwari_4.html)); House of Representatives 2026 amendment outline ([PDF](https://www.shugiin.go.jp/internet/itdb_annai.nsf/html/statics/housei/pdf/222hou3youkou.pdf/$File/222hou3youkou.pdf)); 2026 reform reporting (Kyodo, Nikkei, Mainichi, NHK, 23 December 2026).
- **Local bloc profiles:** deterministic game constants, not real election results or census cross-tabs. Each district starts from one of Japan's five game blocs in `public/data/countries.json` (`conservative_establishment`, `urban_pragmatists`, `pacifist_progressives`, `neoliberal_reformists`, `komeito_buddhists`). Its profile interpolates between curated rural and urban archetypes using the percentile of log population density (census population divided by projected polygon area), applies a small block-level tilt, and normalises to 1. The population-weighted national average lands close to the country's defined bloc weights. This produces plausible geographic variation (rural conservative strength, urban progressive/reformist and Komeito strength) without pretending to be constituency polling.
- **Current party leaders (checked 27 December 2026):** the default four-party roster now lists **Sanae Takaichi** (LDP; Prime Minister since 21 October 2025, LDP won 316 of 465 seats in the 8 February 2026 snap election), **Shunichi Mizuoka** (Constitutional Democratic Party; president since January 2026), **Hirofumi Yoshimura** (Ishin; party leader and Osaka Governor) and **Mitsunari Okamoto** (Komeito; chief representative since 3 October 2026). The roster keeps its four-party structure even though CDP and Komeito formed the lower-house Centrist Reform Alliance in 2026; ideologies and map data are unchanged. See [the country data hygiene audit](../data-hygiene.md) for sources.

## Derivation

`scripts/build-japan-district-data.py`:

1. Ensures the cached Sankei GeoJSON and gtfs-gis census zip exist under `/tmp/opencode/geo/japan/`, downloading them if missing.
2. Validates 289 features, 47 prefecture codes and 289 matching census population rows.
3. Projects lon/lat with an equirectangular projection at mid-latitude 35° (`x = lon × cos 35°`, `y = −lat`, negating y so **north is up**), scales uniformly into a `1000 × 700` SVG canvas with a 42 px pad, and simplifies at 0.012° (~1.3 km) with topology preserved.
4. Emits compact `M…L…Z` paths and anchor labels from the representative point of each district's largest polygon.
5. Builds the 11 `groups[]` with `allocation: "d-hondt"`; their `districtIds` partition the 289 districts.
6. Replaces only `countries.JAPAN` in `src/data/districts.json`, preserving all other country entries, and writes atomically.

## Election mechanics in the game

- **District tier (289 seats):** `allocateDistrictSeats('parallel-mixed', …)` runs the same tactical-squeeze FPTP model as the other FPTP maps. Third parties below second place lose some support to the top two; a district with no positive vote awards no seat. District winners are stored in `districts[].winners` / `seats` and shown on the map.
- **Party-list tier (176 seats):** each block aggregates the **raw (unsqueezed)** projected votes of its member districts and allocates its fixed block seats by D’Hondt. This is a separate parallel pool: it is not reduced by district wins and has no compensation or levelling. Block allocations are stored in `groups[]` and added to `seatsByParty`; `totalSeats` is 465 (233 for a majority).
- **Two-ballot approximation:** the simulation projects one local bloc-driven vote per district. That projection supplies the district ballot; the party-list ballot is approximated by the same local party support aggregated across each block **before** tactical squeeze. This preserves the parallel logic and lets tactical voting affect district seats without touching list seats, but it does not simulate split-ticket ballots or a separate national party-list swing. Documented honestly as a game approximation.
- **Not modelled:** individual district candidates (the game's candidates are national party leaders), dual candidacy and 惜敗率 ordering, party list nomination eligibility rules, the one-tenth (future one-sixth) revival floor, and prefectoral district sub-apportionment inside the game's party-leader model.
- **UI:** setup offers **National vote share** and **Parallel mixed-member** (`465 seats · 289 district FPTP + 176 PR (11 blocks)`). The Campaign Stage and Results Atlas show district winners on the 289-district map, 11 PR-block regions, 47 prefectures, and a separate PR block seat-allocation table. Majority, coalition and confidence checks use the combined 465-seat mandate through the shared helpers.

## Regenerating

```bash
python3 scripts/build-japan-district-data.py
node scripts/verify-japan-districts.mjs
npm run validate:data
npm run typecheck
```

The builder needs Python 3.10+ with `shapely` (and the cached or downloadable source files noted above). Change curated profiles, block mapping, or source metadata in the builder rather than hand-editing `src/data/districts.json`. The deterministic verifier asserts 289 districts, 11 blocks, 176 PR + 289 FPTP = 465 seats, statutory block/seat tables, map orientation (north up), D’Hondt PR allocations, parallel non-compensation, zero-vote edge cases, save round-trip and Atlas block/prefecture totals.
