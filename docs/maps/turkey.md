# Turkey Grand National Assembly district map

The Turkey entry in [`src/data/districts.json`](../../src/data/districts.json) models parliamentary elections to the **Grand National Assembly of Turkey (Türkiye Büyük Millet Meclisi, TBMM)**: **600 seats** elected in **87 multi-member electoral districts** (*seçim çevresi*) by the **D’Hondt highest-averages method** with a **nationwide 7% threshold**. The game offers **Grand National Assembly (D’Hondt)** (`district-pr`) and the existing national vote-share mode (`national-pr`); it does not offer first-past-the-post or block voting for the Assembly.

This is a party-list seat allocator: the game allocates seats to parties, not to named candidates on party lists, and does not model open-list preference votes.

The same 87 district geometries also drive Turkey's standalone **Presidential election** campaign type. The President is directly elected in a **two-round national vote** (more than 50% of valid votes wins round one, otherwise the top two meet in a runoff), so Turkey has `presidentialUnit: "nation"` and `presidentialUnitLabels: { one: "province", many: "provinces" }`: the presidential projection and Declaration Night group the 87 district paths into **81 provinces**, with split provinces (İstanbul, Ankara, Bursa, İzmir) sharing one province unit. See [docs/presidential-elections.md](../presidential-elections.md#turkey-two-round-national-vote-on-81-provinces).

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.TURKEY` in `src/data/districts.json` |
| Built by | [`scripts/build-turkey-district-data.py`](../../scripts/build-turkey-district-data.py) |
| Reference data | [`scripts/data/turkey-2026-data.json`](../../scripts/data/turkey-2026-data.json) |
| District count | 87 electoral districts |
| Provinces / Atlas units | 81 provinces (`nation`) and 7 geographic regions (`region`) |
| Chamber | 600 Assembly seats (301 for a majority) |
| Seat range | 1 seat (Bayburt) to 36 seats (İstanbul 3) per district |
| Allocation | D’Hondt highest averages, independently in each district (`allocation: "d-hondt"`) |
| Threshold | 7% of valid votes nationwide for parties and alliances/coalitions (`thresholds: { party: 7, coalition: 7 }`) |
| Path data | ~102 KB across 87 district paths after `ilçe` unions (973 ADM2 units) |
| Weight total | 86,092,168 residents (TÜİK ADNKS, 31 December 2025) |
| `mapKind` | `admin` |
| Election modes offered | `district-pr` and `national-pr` |
| Presidential campaign | Offered (two-round national vote; `presidentialUnit: "nation"`, `presidentialUnitLabels: province/provinces`; 81-province map/reveal over the 87 district paths) |

## Current law check (26 December 2026)

- **Chamber and method.** The Grand National Assembly has 600 members elected for a five-year term. The ballot is a party-list proportional system using D’Hondt highest averages separately in each of 87 multi-member electoral districts. The next general election is due on or before 7 May 2028 (29th Parliament).
- **Threshold.** Law No. 7393 of 31 March 2022 (Resmî Gazete 6 April 2022, No. 31801) amended Law No. 2839 of 10 June 1983:
  - Article 33 replaced the old 10% nationwide threshold with **7%** (“yüzde yedisi”) for parties, also changing the related “yüzde yedilik” references. A party below 7% of valid votes nationwide cannot win MPs, regardless of how strong it is in a district.
  - Article 34 now applies the 7% threshold to an **electoral alliance’s aggregate vote**: if the alliance total clears the general threshold, district seat calculations use **each member party’s own votes in that district** under the D’Hondt rule (third paragraph). In other words, alliances are a threshold pass for member parties, not a pooled district list; votes for lists below the threshold are discarded, not transferred.
  - No later amendment to the 7% threshold or alliance rule was identified as of 26 December 2026. The game has no pre-election alliance/pact mechanic, so `thresholds` is `{ party: 7, coalition: 7 }`: every list is tested against 7% of its own nationwide votes, and a `coalition: true` list faces the same 7% (mirroring the 7% alliance aggregate threshold) without any member-party vote pooling.
- **Apportionment (2026).** **YSK Decision No. 2026/109 of 27 February 2026**, published in the Resmî Gazete on 3 March 2026, fixed the seats and district compositions for the next general election from TÜİK’s 31 December 2025 population (86,092,168). Under Law No. 2839 articles 4–5: one seat is reserved per province, the remaining 519 seats are allocated by provincial population quota and largest remainders; provinces electing at most 18 MPs form one district, 19–35 MPs are split into two districts and 36 or more into three. This gives:
  - **Ankara 37** → Ankara 1 (13), Ankara 2 (11), Ankara 3 (13)
  - **Bursa 21** → Bursa 1 (11), Bursa 2 (10)
  - **İstanbul 96** → İstanbul 1 (35), İstanbul 2 (25), İstanbul 3 (36)
  - **İzmir 28** → İzmir 1 (14), İzmir 2 (14)
  - the other 77 provinces each form one district, electing 1–18 MPs.
  - Total: 77 + 10 = **87 districts, 600 seats**. The YSK decision moved Güdül from Ankara 2 (as proposed by the commission) to Ankara 3 without changing the 11/13 seat split.
- **Changes from the 2023 election.** The 2023 election used the previous YSK apportionment (same 87 districts, 600 seats). The 2026 decision shifts seats in 13 provinces, with Istanbul losing two seats: Ankara 36→37, Antalya 17→18, Bursa 20→21, Erzurum 6→5, Eskişehir 6→7, Hatay 11→10, İstanbul 98→96, Karabük 3→2, Kütahya 5→4, Muğla 7→8, Şanlıurfa 14→15, Tunceli 1→2, Yozgat 4→3. This map uses the **2026/109** table, not the older 2023 numbers (some Wikipedia pages still showed the 2023 allocation on 24 December 2026).
- **Independents.** Independent candidates are not subject to the 7% party threshold in real elections. The game models party lists only, so this is not simulated.
- **Presidential election (checked 26 December 2026).** The President is elected directly by universal suffrage for a five-year term, on the same day as the Grand National Assembly election every five years (Constitution Arts. 77 and 101; Law No. 6271 Art. 3). A candidate who receives an **absolute majority of valid votes (more than 50%)** in the first ballot wins; if no one clears that threshold, the top two contest a second ballot on the **second Sunday after the first ballot** (14 days later), and the candidate with the majority of valid votes wins (Constitution Art. 101; Law No. 6271 Art. 4). Candidates must be Turkish citizens over 40, eligible to be deputies, and holders of a higher-education qualification; parties with at least 5% of the vote at the last general election, parliamentary groups, or 100,000 voters can nominate. A person may serve at most two terms, with a third term possible only if the Assembly calls an early election during the second term (Art. 116; 360 of 600 deputies). The last joint election was 14 May 2023, so under Law No. 6271 Art. 3 and Law No. 2839 Art. 6 the next regular polling day is computed as **Sunday 7 May 2028**, with a runoff on **21 May 2028** if needed; early elections may be called by Parliament (360 votes) or the President, and as of 26 December 2026 no renewal decision or official date change had been made despite late-2026 discussion of moving the vote earlier. No enacted 2025–2026 change to presidential election rules was identified; Law No. 7393 (2022) changed the parliamentary 7% threshold and YSK Decision No. 2026/109 changed parliamentary apportionment, while a new constitution was only being drafted in December 2026. The game's two-round model follows these current rules; the presidential map, projection, reveal and save plumbing are described below.

### Split-province districts (YSK 2026/109, EK II/A–D)

| District | Seats | 2025 population | İlçe composition |
| --- | ---: | ---: | --- |
| Ankara 1 | 13 | 2,074,540 | Bala, Çankaya, Elmadağ, Evren, Gölbaşı, Haymana, Mamak, Polatlı, Şereflikoçhisar |
| Ankara 2 | 11 | 1,780,819 | Akyurt, Altındağ, Çamlıdere, Çubuk, Kahramankazan, Kalecik, Keçiören, Kızılcahamam, Pursaklar |
| Ankara 3 | 13 | 2,054,961 | Ayaş, Beypazarı, Etimesgut, Güdül, Nallıhan, Sincan, Yenimahalle |
| Bursa 1 | 11 | 1,682,476 | Büyükorhan, Karacabey, Mustafakemalpaşa, Nilüfer, Orhaneli, Osmangazi |
| Bursa 2 | 10 | 1,580,535 | Gemlik, Gürsu, Harmancık, İnegöl, İznik, Keles, Kestel, Mudanya, Orhangazi, Yenişehir, Yıldırım |
| İstanbul 1 | 35 | 5,697,256 | Adalar, Ataşehir, Beykoz, Çekmeköy, Kadıköy, Kartal, Maltepe, Pendik, Sancaktepe, Sultanbeyli, Şile, Tuzla, Ümraniye, Üsküdar |
| İstanbul 2 | 25 | 4,188,178 | Bayrampaşa, Beşiktaş, Beyoğlu, Esenler, Eyüpsultan, Fatih, Gaziosmanpaşa, Kağıthane, Sarıyer, Sultangazi, Şişli, Zeytinburnu |
| İstanbul 3 | 36 | 5,868,619 | Arnavutköy, Avcılar, Bağcılar, Bahçelievler, Bakırköy, Başakşehir, Beylikdüzü, Büyükçekmece, Çatalca, Esenyurt, Güngören, Küçükçekmece, Silivri |
| İzmir 1 | 14 | 2,206,593 | Balçova, Buca, Çeşme, Gaziemir, Güzelbahçe, Karabağlar, Karaburun, Konak, Menderes, Narlıdere, Seferihisar, Selçuk, Torbalı, Urla |
| İzmir 2 | 14 | 2,297,592 | Aliağa, Bayındır, Bayraklı, Bergama, Beydağ, Bornova, Çiğli, Dikili, Foça, Karşıyaka, Kemalpaşa, Kınık, Kiraz, Menemen, Ödemiş, Tire |

The full 81-province / 87-district seat table and 2025 populations are in [`scripts/data/turkey-2026-data.json`](../../scripts/data/turkey-2026-data.json). Single-district province weights are the TÜİK 31 December 2025 provincial populations; split-province weights are the exact EK II district populations from the YSK decision (their sums match the four provincial totals).

## Sources

| Layer | Source | Licence / notes |
| --- | --- | --- |
| District geometry | geoBoundaries `TUR` `ADM1` (81 provinces) and `ADM2` (973 ilçe) via `https://www.geoboundaries.org/api/current/gbOpen/TUR/ADM1/` and `.../ADM2/`. The builder reads the API metadata `simplifiedGeometryGeoJSON` URL and caches downloads under `/tmp/opencode/geo/turkey/tur-adm1-simplified.geojson` and `tur-adm2-simplified.geojson` (not committed). | ADM2: Open Data Commons Open Database License 1.0 (OpenStreetMap, OSM Boundaries), boundary year 2021. ADM1: Creative Commons Attribution-ShareAlike 2.0 (OpenStreetMap), boundary year 2021. |
| Seat apportionment, split-province composition and district populations | YSK Decision No. 2026/109 of 27 February 2026, EK (I) and EK (II/A–D): <https://www.ysk.gov.tr/doc/karar/dosya/58015403/2026-109.pdf>; Resmî Gazete 3 March 2026: <https://www.resmigazete.gov.tr/eskiler/2026/03/20260303-4.pdf>. | Official public legal tables, transcribed into `scripts/data/turkey-2026-data.json`. |
| Statute | Law No. 7393 of 31 March 2022, Resmî Gazete 6 April 2022 No. 31801: <https://www.resmigazete.gov.tr/eskiler/2022/04/20220406-1.htm>; parent Law No. 2839 (Parliamentary Elections Law). | Official law text: 7% threshold (arts. 33–34), D’Hondt per district, alliance allocation rule. |
| Province populations | TÜİK Address-Based Population Registration System, 31 December 2025 (release 53899, total 86,092,168): <https://veriportali.tuik.gov.tr/en/press/53899>; provincial table cross-checked with <https://tr.wikipedia.org/wiki/N%C3%BCfusuna_g%C3%B6re_T%C3%BCrkiye%27nin_illeri> (2025 column). | Official statistics; split-province totals match the YSK EK II populations. |
| 2023 district votes | Turkish Wikipedia “2023 Türkiye genel seçimleri”, by-district results table (compiled from YSK), 87 rows: <https://tr.wikipedia.org/wiki/2023_T%C3%BCrkiye_genel_se%C3%A7imleri>. | Reference data only, not bundled at runtime; used only to derive local game bloc profiles. |
| Presidential election rules | Constitution of the Republic of Türkiye Arts. 77, 101 and 116 (TBMM English edition): <https://cdn.tbmm.gov.tr/TbmmWeb/Yayinlar/Dosya/ea266075-d26a-4bad-8007-efa2b7b773a8.pdf>; Presidency of the Republic of Türkiye, Duties and Powers: <https://tccb.gov.tr/en/presidency/power>; Law No. 6271 on Presidential Elections (Mevzuat): <https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=6271&MevzuatTertip=5&MevzuatTur=1>; YSK English Law No. 6271 (Art. 4): <https://www.ysk.gov.tr/doc/dosyalar/Ingilizce/6271_en_2018.pdf>. | Official and official-published legal sources; checked 26 December 2026. Next regular date 7 May 2028 / runoff 21 May 2028 derived under Law No. 6271 Art. 3 and Law No. 2839 Art. 6. Reuters explainers (21 July, 15 October and 26 November 2026) cover the early-election discussion and Dec 2026 constitution drafting; no enacted change to presidential rules was found. |

## Map provenance and derivation

1. **Assign ilçe to provinces.** Each geoBoundaries ADM2 polygon is assigned to the ADM1 province containing its representative point (falling back to the largest polygon intersection). The 973 ADM2 units distribute across all 81 provinces with no duplicate names inside a province.
2. **Build the 87 districts.** For 77 provinces, the district is the union of every ADM2 unit in that province. For Ankara, Bursa, İstanbul and İzmir, the official YSK 2026/109 ilçe lists assign each unit to one of the ten numbered districts (111 ilçe in total: Ankara 25, Bursa 17, İstanbul 39, İzmir 30). All 973 ADM2 units are used exactly once. One geoBoundaries/OSM English name is mapped: `Prince Islands` → `Adalar` (İstanbul 1). The builder unions the member polygons per district with Shapely and raises on any missing, duplicate or leftover unit.
3. **Projection.** The unioned districts are projected with a **north-up Albers equal-area conic** projection (central meridian 35°E, latitude of origin 39°N, standard parallels 36°N and 42°N, `y` increasing south in SVG), fitted into the shared `1000 × 700` viewBox with 18 units of padding.
4. **Simplification and paths.** Each district geometry is simplified with tolerance 0.6 map units (`preserve_topology=True`); rings smaller than 0.8 square map units are dropped (tiny islets; the largest ring always remains). Paths are compact `M…L…Z` strings rounded to 0.1 units; the label anchor is the representative point of the largest ring.
5. **Metadata.** Each district stores its official name, `nation` = province (81 values), `region` = geographic region (7 values: Aegean, Black Sea, Central Anatolia, Eastern Anatolia, Marmara, Mediterranean, Southeastern Anatolia), population weight, five-bloc profile, path and label. Each district is also a one-district D’Hondt seat group with its 2026/109 seat count. The country entry sets `presidentialUnit: "nation"` and `presidentialUnitLabels: {"one":"province","many":"provinces"}` for the presidential mode; the builder writes and asserts these fields. The builder merges **only** `countries.TURKEY` into the existing `src/data/districts.json` and writes atomically; it preserves every other country and top-level field.

### Local bloc profiles

`public/data/countries.json` defines five Turkey blocs: `anatolian_conservatives`, `kemalist_secularists`, `grey_wolf_nationalists`, `pro_kurdish_reformists` and `disaffected_urban_youth`. Each district profile is a **documented game calibration**, not a census or survey estimate. It renormalises the district’s 14 May 2023 raw votes from the reference file:

| 2023 list | Game bloc |
| --- | --- |
| AKP (Justice and Development Party) | `anatolian_conservatives` 100% |
| CHP (Republican People’s Party) | `kemalist_secularists` 100% |
| MHP (Nationalist Movement Party) | `grey_wolf_nationalists` 100% |
| İYİ (Good Party) | 50% `grey_wolf_nationalists`, 50% `disaffected_urban_youth` |
| YSP (Green Left / DEM) | `pro_kurdish_reformists` 100% |
| Other lists (Yeniden Refah, Zafer, DEVA, Gelecek, TİP etc.) | `disaffected_urban_youth` 100% |

The split is a heuristic: İYİ’s secular-nationalist electorate is split between the nationalist and anti-establishment youth blocs, and all smaller lists are folded into the urban-youth bloc. At national level this yields roughly 36% Anatolian conservatives, 25% Kemalist secularists, 15% Grey Wolf nationalists, 9% pro-Kurdish reformists and 15% disaffected urban youth, close to the game’s country bloc weights. All five shares are positive in every district and sum to 1 (four-decimal rounding adjusts the last bloc).

The 2023 results table used the earlier 2023 apportionment (İstanbul 98, Ankara 36, Bursa 20) and pre-2026 subdistrict lines. The builder maps each 2023 row to the same 2026 district ID/number (e.g. `İstanbul (III)` → `istanbul-3`, `Ankara (II)` → `ankara-2`). Because YSK 2026/109 moved Güdül from Ankara 2 to Ankara 3, Ankara 2 inherits the 2023 Ankara (II) profile and Ankara 3 the 2023 Ankara (III) profile; Güdül is a very small rural district and its voters’ shift is not separately reflected. These are historical reference profiles, not a forecast for 2028.

## Thresholds and game plumbing

- **`countries.TURKEY.thresholds`** is `{ "party": 7, "coalition": 7 }`. `countryThresholdEligibleIds` pools every candidate’s votes across all 87 districts to test the national share (including votes for lists below the threshold in the denominator); lists below 7% are excluded before D’Hondt allocation in every district, and their votes are not transferred. The test is inclusive at exactly 7% (`share + 1e-9 >= 7`), matching the shared engine convention for Poland, Israel and Spain; 6.9% fails. Zero-vote elections and the case where every list misses 7% award no seats rather than inventing an allocation, while `totalSeats` stays 600.
- **Alliance/coalition threshold.** The law applies the same 7% to an alliance’s aggregate vote. Because the game has no alliance vote-pooling mechanic, `coalition: 7` simply applies the same 7% to any list carrying the generic `coalition: true` flag; it does not exempt or pool member parties. The `modeInfo["district-pr"]` description states the nationwide 7% rule without claiming a separate coalition-list percentage; the Atlas Results tab shows `National threshold: 7% for parties · 7% for coalitions — lists below the threshold win no seats.`
- **Mode copy.** `modeInfo["district-pr"]` names the mode **Grand National Assembly (D’Hondt)** and describes 600 seats, 87 multi-member districts, D’Hondt, the 7% nationwide threshold, non-transfer of below-threshold votes and the 301-seat majority. The mode summary is `600 seats · 87 electoral districts · D’Hondt · 7% national threshold`.
- **Atlas labels and unit words.** `ATLAS_UNIT_LABELS.TURKEY` sets **electoral district(s)** for `district`, **geographic region(s)** for `region` and **province(s)** for `nation`. The Atlas has three detail levels: 87 electoral districts, 7 geographic regions and 81 provinces; split provinces aggregate their member districts (Ankara/İstanbul 3 districts, Bursa/İzmir 2). Region and province aggregates derive their seat totals from their complete member district groups (summing to 600). `winnerModeNoun` remains **seat leader**, and `seatAllocationLevel` is `district` because every group is one district. The Results tab shows `National threshold: 7% for parties — lists below the threshold win no seats.`
- **Map copy.** `mapKind` is `admin`, so the setup/Atlas notes say administrative geometry is simplified and approximate. The generic note was adjusted from “map areas are not legal electoral constituencies” to “boundaries are approximate” because Turkey’s districts are exact legal unions of ilçe even though the coordinates are OSM-derived. The setup map country list and preview show Turkey.
- **Saves.** No save schema change was needed. `normalizeDistrictResults` already validates `district-pr` with 87 districts, 87 groups matching `definition.seats`, `totalSeats` 600 and `seatsByParty` summing to 600. Save round-trip and rejection of wrong totals, missing groups/districts and wrong party totals are covered by the verifier.
- **Presidential mode.** Turkey is listed in `PRESIDENTIAL_COUNTRIES` and uses `PRESIDENTIAL_SYSTEMS.TURKEY = 'two-round'`. `countries.TURKEY.presidentialUnit: "nation"` groups the 87 district paths into 81 provinces (`presidentialDistrictUnitKey` uses `district.nation`; `presidentialMapUnitLabel` returns the province name; `presidentialRegionWeights` sums member-district weights per province; `presidentialMapUnits` returns 81 deduplicated units including İstanbul, Ankara, Bursa and İzmir). `projectPresidentialRegions` projects local bloc composition onto each province, each province's shares sum to 100%, and population weighting anchors the 81-province average to the national vote. The Campaign Desk shows the two-round first-round bar (50% marker) and an **81-province projection**; results show **province** labels, a province map/selector, 81-step Declaration Night reveal and a manually started Second round tab whose live runoff bars use the same weighted province aggregation. Presidential saves force `national-pr`, drop district/parliament artifacts, and round-trip the 81-province breakdown (including multi-district provinces) with `system: "two-round"`. Copy in `PresidentialResultsView` now uses the configured province units instead of hardcoded regions. The setup card/explainer shows the generic two-round copy: party leaders stand as candidates, >50% wins round one, otherwise top two advance; no president/VP ticket or nomination rules are modelled.

## Regenerating and verifying

Run from the repository root:

```bash
python3 scripts/build-turkey-district-data.py
node scripts/verify-turkey-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The verifier is not wired into `package.json` on this branch; it is run directly (as instructed for country branches). It checks:

- 87 districts, 87 one-district D’Hondt groups, 81 provinces and 7 geographic regions; the complete YSK 2026/109 seat table (600 total), the 13 changes from 2023, split district seats/populations, and the 86,092,168 weight total;
- all five country blocs used with positive shares summing to 1, plus spot-checks of the 2023 vote-to-bloc calibration;
- north-up/west-left map orientation, label/path coordinates inside the 1000 × 700 viewBox, and distinct real polygons for the ten split districts;
- D’Hondt per district against an independent reference on a 600-seat uniform fixture and other fixtures; D’Hondt vs Sainte-Laguë; exact 7% inclusion, 6.9% and 4.9% exclusion, a 20% local / ~1.2% national party receiving no seats, lower-threshold control showing it would otherwise win, zero-vote and all-below-threshold guards, and non-transfer of below-threshold votes;
- mandate helpers using seat shares, strict majority 301 of 600, Atlas totals (87 districts, 7 regions, 81 provinces each summing to 600), region/province aggregates, threshold summary, unit words, 175 search items and the 87-step Declaration Night reveal plan summing to 600;
- save normalization round-trip (87 districts/groups, 600 seats, zero-seat below-threshold party) and rejection of malformed saves;
- presidential coverage: `supportsPresidentialCampaign('TURKEY')`, two-round system/label/copy, over-50% first-round winner and two-finalist runoff finalize fixtures, 81 province units over 87 paths, province map unit keys/labels/weights, 100% province share sums, weighted province averages matching national shares, 81-step Declaration Night reveal plan, runoff reveal-key distinction, and presidential save round-trip (forcing `national-pr`, clearing district artifacts, preserving all 81 provinces including İstanbul's three aggregated districts, plus legacy system default and runoff save) without regressing Turkey's district system.

Presidential browser smoke on port 5188 passed: setup offered **Presidential election** with two-round copy and a 4-week campaign; campaign desk showed `Province projection` over all 87 district paths with 81 unique province units/options and person-first İstanbul detail; first-round Declaration Night hid the winner/table/summary while provinces declared one by one; settled results showed `Results by province`, all 81 provinces (including İstanbul), person-first table/panel; selecting **Second round** launched live runoff bars that grew from 0% as provinces reported, kept the winner hidden until settle, then showed Elected/Runner-up with 87 paths and 81 province options; zero console errors.

Browser smoke (Vite on port 5188, Chromium via Playwright) reached setup → party selection → 4-week campaign (including week-2 coalition formation) → Declaration Night skipped → Atlas: 87 preview paths and 87 clickable map shapes, upright bounding boxes (Edirne above Antalya/Adana, İzmir left of Van), Konya click showing its 15-seat breakdown, Results tab showing `Majority 301 of 600` and the 7% threshold note, and Map detail tabs showing 81 provinces (Ankara aggregated from 3 districts) and 7 geographic regions, with zero console errors.

## Limitations and approximations

- **Geometry is administrative, not an official YSK boundary file.** District composition is legally exact (unions of whole ilçe from YSK 2026/109), but the polygons come from geoBoundaries’ 2021 OSM ADM1/ADM2 layer and are simplified for the 1000 × 700 game map. `mapKind` is therefore `admin`. Tiny islands or coastal slivers below 0.8 square map units are dropped from paths; boundary lines are approximate.
- **Alliance pooling.** Turkey’s 7% threshold can be met by an electoral alliance’s aggregate vote, after which each member party uses its own district votes. The game has no pre-election alliance formation, so each party/list must clear 7% alone; `thresholds.coalition` is 7 (the same percentage) and the `coalition` flag does not create an aggregate-vote exemption.
- **7% boundary convention.** The shared engine treats exactly 7.00% as qualifying; the statute’s wording (“geçemeyen”) and YSK practice concern crossing the baraj, and exact 7.0000% is practically impossible. The inclusive edge is documented and tested.
- **Party lists only.** Voters in real elections can express preferences within lists; the game allocates seats to parties only. Independent candidates (exempt from the threshold) are not modelled.
- **Single-seat district.** Bayburt elects one MP; D’Hondt among qualifying parties reduces to awarding that seat to the local vote leader among parties clearing 7%.
- **2023 calibration caveats.** Local bloc profiles are renormalised 2023 district vote totals mapped onto five game archetypes, not current polling or a 2028 forecast. The 2023 election used different seat totals (İstanbul 98, Ankara 36, Bursa 20, etc.), and the 2026 YSK decision’s Güdül transfer from Ankara 2 to Ankara 3 is not reflected in the 2023 subdistrict vote split.
- **Overseas voters and overseas/customs votes** are not separately modelled; the map covers the 87 domestic electoral districts and their resident populations. The game projects each district's votes from its local bloc mix and current per-bloc support, not from a voter file or overseas ballot breakdown.
- **Label density.** With 87 districts, the ten districts inside İstanbul, Ankara, Bursa and İzmir have closely spaced anchors. The Atlas shows region anchors at the default zoom and withholds district labels until zoom; use search, the Places tab or zoomed map to inspect individual districts. The 81 provinces and 87 districts remain reachable via search and detail controls.
- **Presidential modelling limits.** The presidential race is a standalone national vote: no separate second-round campaign or polling weeks, no party alliances/parliamentary 7% threshold, no candidate nomination/eligibility/term-limit/early-election rules, and no president/VP ticket (Turkey's President appoints Vice-Presidents after taking office; there is no running-mate ticket on the ballot). The 81-province projection is a re-projection of the same district voter-bloc compositions, not separate province-only polling or official province results, and the map uses the administrative `ilçe`-derived geometry. Overseas/customs votes are not modelled separately. Current rules and the 7 May 2028 regular-date calculation were checked on 26 December 2026; late-2026 early-election and new-constitution discussions had not changed the law.
