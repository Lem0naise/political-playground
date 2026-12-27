# Malaysia Dewan Rakyat map

The bundled `MALAYSIA` entry in [`src/data/districts.json`](../../src/data/districts.json) is an **honest state-level interim model** of Malaysia’s 222-seat lower house, the Dewan Rakyat. The real election is **first past the post in 222 single-member federal constituencies**; because reliable open 222-constituency boundary geometry was not available, the game uses the 16 states and federal territories from geoBoundaries `MYS ADM1` as districts and seat groups, each holding that state/territory’s exact constitutional seat allocation, with D’Hondt allocation inside each state. This page records the law, data, geometry, approximation and limitations checked on **27 December 2026**.

## Current electoral system (checked 27 December 2026)

- **House and constituencies.** The Federal Constitution (reprint as at 30 November 2025) article 46 fixes the Dewan Rakyat at **222 elected members**: 209 from the 13 states and 13 from the three Federal Territories. Article 116 provides that the number of constituencies equals the number of members, one member per federal constituency. The 222 seats are allocated:
  - **States (209):** Sarawak 31, Johor 26, Sabah 25, Perak 24, Selangor 22, Kedah 15, Kelantan 14, Pahang 14, Penang 13, Negeri Sembilan 8, Terengganu 8, Melaka 6, Perlis 3.
  - **Federal Territories (13):** Kuala Lumpur 11, Labuan 1, Putrajaya 1.
- **Voting system.** Each constituency elects one member by a plurality of votes (first past the post; Election Act 1958, Constitution Part VIII arts 113–120). There is no second round and no legal party or coalition vote threshold. **112 seats** form a simple majority. The Election Commission (Suruhanjaya Pilihan Raya Malaysia, SPR) administers federal elections under Constitution arts 113–114.
- **Head of state and government — no standalone presidential election.** Malaysia is a constitutional monarchy with an elected monarch. The **17th Yang di-Pertuan Agong is Sultan Ibrahim ibni Almarhum Sultan Iskandar** (Sultan of Johor), sworn in on **31 January 2024** for the five-year term after election by the Conference of Rulers. The **Prime Minister is Anwar Ibrahim** (PKR), appointed on **24 November 2022** and still in office on 27 December 2026. Because the King is elected by the Conference of Rulers and the Prime Minister is drawn from the Dewan Rakyat, the game offers **no standalone presidential campaign** for Malaysia (`PRESIDENTIAL_COUNTRIES` excludes it).
- **Latest federal election and 2026 status.** The **15th general election (GE15)** was held on **19 November 2022** (Padang Serai polled on 7 December 2022). No 16th general election had been held as of 27 December 2026. The GE15 result was a hung parliament: PH 82 seats (5,931,856 votes including 74,392 for MUDA candidates under the PH banner), PN 74 (4,719,665), BN 30 (3,459,988), GPS 23 (662,601), GRS 6 (194,652), Warisan 3 (281,611), plus KDM 1, PBM 1 and 2 independents (other/minor/independent votes 363,607 in total). There were **21,173,638 registered voters** and **15,613,980 valid votes** (74.70% turnout). Anwar Ibrahim formed a unity government with BN, GPS, GRS and Warisan.
- **December 2026 political crisis (context only).** On 21 December 2026 BN announced it was withdrawing support from the unity government; on 24 December the King decreed that all ministers and deputy ministers remain in post; on 27 December BN returned to the administration and the King’s decree was reported as requiring GE16 to be held no later than **June 2027** (the 15th Parliament otherwise runs to 19 December 2027). These events do not change the GE15 federal baseline or the seat allocation used here.
- **2026 state elections.** Johor (11 July 2026), Negeri Sembilan (1 August 2026), Melaka (14 November 2026) and Sarawak (12 December 2026) held State Legislative Assembly elections. They are not federal Dewan Rakyat elections and are not used for the federal map; they are noted only to confirm that GE15 remains the latest federal general election as of 27 December 2026.

### Sources checked 27 December 2026

- Federal Constitution of Malaysia, reprint as at 30 November 2025 (latest amendment Act A1663, in operation 5 October 2022), [Attorney General’s Chambers PDF](https://lom.agc.gov.my/ilims/upload/portal/akta/outputaktap/2630992_BI/REPRINT%202025%20-%20BI%20WJW25%EF%80%A20908%20Teks%20B5.pdf), arts 46 (222 members), 116 (one member per constituency), Part VIII (elections).
- Parliament of Malaysia, [House of Representatives general information](https://parlimen.gov.my/maklumat-umum.html?lang=en&uweb=dr) (222 elected members, one per constituency) and [List of Yang di-Pertuan Agong](https://www.parlimen.gov.my/yda-senarai-yang-di-pertuan-agong.html?lang=en&uweb=yg) (17th King, 31 January 2024–present).
- Conference of Rulers, [Election of His Majesty the Yang di-Pertuan Agong](https://www.majlisraja-raja.gov.my/index.php/en/election-of-his-majesty-yang-dipertuan-agong) and MyGovernment, [The Yang di-Pertuan Agong](https://www.malaysia.gov.my/en/government/spb-yang-di-pertuan-agong/his-majesty-seri-paduka-baginda-the-yang-di-pertuan-agong).
- Prime Minister’s Office, [media statement 22 December 2026](https://www.pmo.gov.my/en/media-statement-en/kenyataan-media-yab-perdana-menteri-3/); Bernama, [Anwar to seek King’s audience 27 December 2026](https://bernama.com/en/general/news.php?id=2652378) and [GPS open to federal Cabinet posts 27 December 2026](https://www.bernama.com/en/general/news.php?id=2652348); Malay Mail, [Zahid says BN returning to government, GE16 by June 2027](https://www.malaymail.com/news/malaysia/2026/12/27/zahid-says-bn-returning-to-govt-after-audience-with-king-ge16-by-june-2027/248625) and [Anwar to meet King on 28 December](https://www.malaymail.com/news/malaysia/2026/12/27/anwar-to-meet-king-tomorrow-says-polls-and-cabinet-picks-hinge-on-pms-advice/248655); The Star, [Umno to abide by King’s decree for polls by June](https://www.thestar.com.my/news/nation/2026/12/27/umno-to-abide-by-king039s-decree-for-polls-to-be-held-no-later-than-june-says-zahid); AP, [Anwar says government retains majority after ally quits coalition](https://apnews.com/article/malaysia-anwar-partner-withdraw-0808ff89a3b66483c08d2ddfe1ddcb8c).
- GE15 results: [BERNAMA Election Portal, 15th General Election (2022)](https://election.bernama.com/pru/15/parlimen/keputusan/?lang=en) (constituency results and 222-seat totals; 21,173,638 registered, 15,817,307 ballots issued, 15,613,980 valid votes; statistics page gives party vote totals); [ElectionData.MY, GE-15 (Malaysia)](https://electiondata.my/elections/mys/GE-15/); Tindak Malaysia, [HISTORICAL-ELECTION-RESULTS, 2022 federal parliament results CSV](https://github.com/TindakMalaysia/HISTORICAL-ELECTION-RESULTS/blob/main/2022-ELECTION-RESULTS/MALAYSIA_2022_PARLIAMENT_RESULTS.csv) (candidate-level compilation from SPR/data.gov.my, the source used to aggregate state totals in [`scripts/data/malaysia-2022-election.json`](../../scripts/data/malaysia-2022-election.json)).
- 2026 state elections: Bernama, [Four-state elections review 17 December 2026](https://www.bernama.com/en/politics/news.php?id=2649057), [Johor result](https://www.bernama.com/en/news.php?id=2579841), [Negeri Sembilan official result](https://election.bernama.com/prn/n9/2026/keputusan?lang=en), [Melaka result](http://www.bernama.com/en/news.php?id=2634493); Bernama, [Abang Johari sworn in as Sarawak Premier 13 December 2026](https://bernama.com/en/news.php?id=2647467). Wikipedia’s [2026 Malaysian state elections](https://en.wikipedia.org/wiki/2026_Malaysian_state_elections) summary was used as a secondary index.

## Map geometry and provenance

- **Source:** [geoBoundaries MYS ADM1](https://www.geoboundaries.org/api/current/gbOpen/MYS/ADM1/), 16 features (13 states and 3 federal territories), boundary ID `MYS-ADM1-15666254`, boundary year 2017, source `OpenStreetMap, Wambacher`, licence **Open Data Commons Open Database License 1.0**. The simplified GeoJSON download is cached at `/tmp/opencode/geo/malaysia/geoBoundaries-MYS-ADM1_simplified.geojson` and is not committed.
- **Projection:** equirectangular at Malaysia’s mid-latitude, longitude scaled by `cos(latitude)`, latitude negated so north is up, fitted to the shared `1000 × 700` SVG canvas, simplified per state (0.35 units generally; finer 0.05–0.18 for Kuala Lumpur, Putrajaya, Labuan, Penang and Perlis). Sabah/Sarawak and Peninsular Malaysia keep their true relative positions across the South China Sea, so the country is a wide horizontal map; Kuala Lumpur, Putrajaya and Labuan are tiny real polygons (but remain selectable in lists and zoomed maps). The map is `mapKind: "admin"`, **not** official electoral boundaries.
- **Regions:** each district carries a `region` for Atlas aggregation and party scoping: `Peninsular Malaysia` (the 11 peninsular states + Kuala Lumpur and Putrajaya), `Sarawak`, `Sabah`, and `Labuan`. GPS is scoped to Sarawak; GRS to Sabah; Warisan to Sabah and Labuan.
- **Seats and apportionment:** the 16 districts are also 16 single-district seat groups with **D’Hondt** allocation and no threshold. Seat counts are the exact constitutional/GE15 federal allocation: see the table below; total **222**, majority **112**. The game uses the existing `district-pr` engine (no new allocation mode); modes offered are `district-pr` and `national-pr`.

### Weights and GE15 state data

Weights are **official GE15 registered voters** by state/federal territory from the compiled SPR dataset (total **21,173,638**). The table also lists valid votes and the main coalition vote totals used for the local bloc heuristic. PH includes MUDA votes cast under the PH banner; other = GTA + minor parties + independents.

| State / territory | Region | Seats | Registered voters (weight) | Valid votes | PH (incl. MUDA) | PN | BN |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Perlis | Peninsular Malaysia | 3 | 195,927 | 148,277 | 29,317 | 80,287 | 35,365 |
| Kedah | Peninsular Malaysia | 15 | 1,575,805 | 1,209,539 | 281,523 | 664,720 | 235,353 |
| Kelantan | Peninsular Malaysia | 14 | 1,404,763 | 992,408 | 87,321 | 631,751 | 265,930 |
| Terengganu | Peninsular Malaysia | 8 | 922,856 | 739,816 | 40,645 | 461,509 | 234,392 |
| Penang | Peninsular Malaysia | 13 | 1,226,626 | 943,971 | 566,245 | 226,173 | 143,398 |
| Perak | Peninsular Malaysia | 24 | 2,036,872 | 1,482,258 | 641,235 | 456,801 | 370,809 |
| Pahang | Peninsular Malaysia | 14 | 1,136,944 | 872,826 | 199,859 | 330,904 | 335,062 |
| Selangor | Peninsular Malaysia | 22 | 3,677,848 | 2,930,276 | 1,547,383 | 806,903 | 509,856 |
| Kuala Lumpur | Peninsular Malaysia | 11 | 1,151,407 | 855,194 | 535,527 | 166,056 | 136,720 |
| Putrajaya | Peninsular Malaysia | 1 | 42,881 | 36,643 | 5,988 | 16,002 | 13,692 |
| Negeri Sembilan | Peninsular Malaysia | 8 | 850,865 | 659,425 | 295,789 | 144,836 | 212,167 |
| Melaka | Peninsular Malaysia | 6 | 657,324 | 515,041 | 199,267 | 159,238 | 152,613 |
| Johor | Peninsular Malaysia | 26 | 2,616,575 | 1,952,458 | 825,182 | 519,661 | 598,244 |
| Labuan | Labuan | 1 | 44,484 | 28,449 | 5,307 | 8,124 | 7,416 |
| Sabah | Sabah | 25 | 1,689,387 | 1,068,532 | 294,676 | 11,303 | 208,971 |
| Sarawak | Sarawak | 31 | 1,943,074 | 1,178,867 | 376,592 | 35,397 | 0 |
| **Total** | | **222** | **21,173,638** | **15,613,980** | **5,931,856** | **4,719,665** | **3,459,988** |

Additional GE15 national votes used in the mapping: GPS 662,601; GRS 194,652; Warisan 281,611; other/minor/independent 363,607.

### Local bloc profiles (documented heuristic)

Each state’s six game-bloc shares are derived from its GE15 party/coalition votes through the heuristic matrix in [`scripts/build-malaysia-district-data.py`](../../scripts/build-malaysia-district-data.py). The six blocs are `malay_heartland` (weight 0.3131), `malay_urban_middle` (0.2136), `chinese_malaysian` (0.2116), `indian_malaysian` (0.0729), `borneo_indigenous` (0.0818) and `urban_reformists` (0.1070). The matrix maps PH, BN, PN, GPS, GRS, Warisan and other/minor/independent votes onto these blocs (for example GPS 72% `borneo_indigenous`, GRS/Warisan 87%, PH 40% `chinese_malaysian` and 19% `urban_reformists`, PN 55% `malay_heartland` + 30% `malay_urban_middle`). In peninsular states the `borneo_indigenous` share is capped at 1% of the state vote and the remainder redistributed proportionally across the other five blocs. The resulting national electorate-weighted bloc weights are the six country weights. These profiles are **curated game geography** derived from election votes, not census ethnicity, survey data or a forecast.

## Parties, leaders and names (checked 27 December 2026)

The unused three-coalition `MALAYSIA` seed (Pakatan Harapan / Perikatan Nasional / Barisan Nasional) was expanded into **11 member parties** so the game can model coalition bargaining between them. Leaders and roles checked against party and news sources on 27 December 2026:

| Game party | Leader used | Source status checked 27 Dec 2026 |
| --- | --- | --- |
| People’s Justice Party (PKR) | Anwar Ibrahim | PKR president; Prime Minister (PMO 22 Dec 2026; AP 21 Dec 2026) |
| Democratic Action Party (DAP) | Anthony Loke Siew Fook | DAP Secretary-General (DAP official leaders page; Bernama 11 Nov 2026; The Vibes 22 Dec 2026); National Chairman is Gobind Singh Deo since 2025, Loke is the party’s chief executive and is used as roster leader |
| National Trust Party (Amanah) | Mohamad Sabu | Amanah president (Bernama 27 Dec 2026; Wikipedia/Amanah leadership) |
| United Malays National Organisation (UMNO) | Ahmad Zahid Hamidi | UMNO president and BN chairman; Deputy PM (The Star/Malay Mail 27 Dec 2026) |
| Malaysian Islamic Party (PAS) | Abdul Hadi Awang | PAS president (PAS official/party posts 2026; FMT Feb 2026) |
| Malaysian United Indigenous Party (Bersatu) | Muhyiddin Yassin | Bersatu president (FMT 24–25 Dec 2026; Malay Mail 2 Jan 2026) |
| Malaysian Chinese Association (MCA) | Wee Ka Siong | MCA president (Malay Mail/MCA 2026; Wikipedia current officeholders) |
| Malaysian Indian Congress (MIC) | S.A. Vigneswaran | MIC president (Malay Mail 8 Nov 2026; MIC guide 2026) |
| Gabungan Parti Sarawak (GPS) | Abang Johari Openg | GPS chairman; Sarawak Premier sworn in 13 Dec 2026 (Bernama 27 Dec 2026) |
| Gabungan Rakyat Sabah (GRS) | Hajiji Noor | GRS chairman; Sabah Chief Minister (FMT/The Star 27 Dec 2026) |
| Heritage Party (Warisan) | Shafie Apdal | Warisan president (The Star/Berita Harian 27 Dec 2026) |

**Coalition representation:** GPS and GRS are regional coalition vehicles (GPS: PBB, PRS, PDP, SUPP; GRS: Gagasan Rakyat Sabah, PBS, STAR, SAPP, direct members) registered as single regional entries in the game roster; their component parties are not separately modelled. The roster does not include smaller parties (Gerakan, MUDA, PBM, KDM, PSB, Pejuang, PRM etc.) or independents. Party platforms are game-calibrated positions on the seven axes, not formal manifestos; incumbent/coalition identities, party switching/anti-hopping law, by-elections and the December 2026 crisis are not simulated.

**Leader name pools:** `MALAYSIA.leaderNameWeights` uses `malay` 0.55, new `malaysian_chinese` 0.25 (family-first Malaysian Chinese surnames/given names), new `malaysian_indian` 0.11 (Malaysian Indian/Tamil names), `south_asian_hindu` 0.05 and `south_asian_muslim` 0.04. Event-variable banks, seven places (Kuala Lumpur, George Town, Johor Bahru, Ipoh, Kuching, Kota Kinabalu, Kota Bharu), the party-name lexicon and country-search aliases (`Malaya`, `Federated Malay States`, `Persekutuan Malaysia`, `Malaysian`) were added in the shared data files.

## Game system and limitations

- **Interim state-level PR, not FPTP.** The mode label is **Dewan Rakyat — state-level proportional interim model**. It uses the 16 states/federal territories as multi-member groups with their exact federal seat allocations and D’Hondt allocation from projected state vote shares. It cannot reproduce single-member constituency winners, the local concentration that gave GPS 23 of Sarawak’s 31 seats on 56.2% of Sarawak votes in GE15, the BN/PH/PN mixed outcomes, independent wins, gerrymandering or the disproportionality of FPTP. A full faithful 222-seat `district-fptp` map should replace this interim entry if reliable open SPR constituency geometry becomes available; the verifier and docs are written so that replacement would be explicit.
- **Admin geometry.** Boundaries are geoBoundaries states/federal territories, not SPR constituency boundaries. The map note/caption and `mapKind: "admin"` state this. Kuala Lumpur, Putrajaya and Labuan are real but very small polygons; use the list/zoom or Atlas search to select them comfortably.
- **No standalone presidential campaign.** The Yang di-Pertuan Agong is elected by the Conference of Rulers and the Prime Minister comes from Parliament. Malaysia is intentionally absent from `PRESIDENTIAL_COUNTRIES` and has no `presidentialUnit` config.
- **No 2026 state-election or GE16 replay.** Local profiles/weights are GE15 2022 federal data; the four 2026 state elections and the December 2026 federal crisis are documented context only. No GE16 had occurred by 27 December 2026.
- **Not a polling forecast.** Bloc profiles are a party-vote-to-bloc heuristic; the game’s own polling and coalition mechanics then determine live support.

## Regeneration and verification

```bash
python3 scripts/build-malaysia-district-data.py   # rebuilds countries.MALAYSIA atomically, preserves all other countries
node scripts/verify-malaysia-districts.mjs        # deterministic country/map/allocation/scope/Atlas/save checks
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder downloads/caches geoBoundaries `MYS ADM1` under `/tmp/opencode/geo/malaysia/`, reads [`scripts/data/malaysia-2022-election.json`](../../scripts/data/malaysia-2022-election.json), checks the 16 states, 222 seats, 21,173,638 electorates, 15,613,980 valid votes and national GE15 totals, and writes all other country entries untouched. The verifier checks the country definition, 11-party roster and regional scopes, event-variable/places/lexicon/naming data, GE15 reference totals, 16×222 apportionment, D’Hondt fixtures, map orientation, honest interim/presidential-exclusion copy, mandate helpers, Atlas aggregation and save round-trip.
