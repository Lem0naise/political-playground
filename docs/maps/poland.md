# Poland Sejm district map

The Poland entry in [`src/data/districts.json`](../../src/data/districts.json) models the lower chamber of the Polish Parliament, the **Sejm**: 460 deputies elected from 41 multi-member constituencies (*okręgi wyborcze*) by the D’Hondt highest-averages method, with a nationwide 5% threshold for party lists and 8% for coalition lists. The game offers **Sejm proportional (D’Hondt)** (`district-pr`) and the existing national vote-share mode (`national-pr`); it does not offer first-past-the-post for the Sejm.

This is a party-list seat allocator: the real open-list preference vote that decides which candidates on each list take the seats is not modelled, and the Senate (100 single-member seats) is out of scope.

**Current officeholders and roster leaders (checked 27 December 2026):** Poland’s head of state is President **Karol Nawrocki** (elected 1 June 2025, took office 6 August 2025), not Andrzej Duda. The default `POLAND` roster now lists Donald Tusk (Civic Coalition), **Jarosław Kaczyński** (Law and Justice), Sławomir Mentzen (Confederation), Władysław Kosiniak-Kamysz (Third Way) and **Włodzimierz Czarzasty** (The Left). Party IDs, coalition flags, ideologies and the district map are unchanged. See [the country data hygiene audit](../data-hygiene.md) for sources.

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.POLAND` in `src/data/districts.json` |
| Built by | [`scripts/build-poland-district-data.py`](../../scripts/build-poland-district-data.py) |
| Reference data | [`scripts/data/poland-okregi-2023.json`](../../scripts/data/poland-okregi-2023.json) |
| District count | 41 okręgi |
| Chamber | 460 Sejm seats (231 for a majority) |
| Seat range | 7–20 per okręg, set by Annex 1 of the Election Code |
| Allocation | D’Hondt highest averages, independently in each okręg (`allocation: "d-hondt"`) |
| Thresholds | 5% for party lists, 8% for coalition lists, tested on the **nationwide** vote |
| Path data | ~58 KB across 41 district paths |
| Weight total | 36,075,160 residents (30 September 2022) |
| `mapKind` | `admin` |
| Election modes offered | `district-pr` and `national-pr` |

## Apportionment

The 41 okręgi and their 460 seats follow the official table current for the 15 October 2023 election (unchanged since the 2011 Election Code). Population weights are the 30 September 2022 resident figures used in the PKW apportionment table, stored in `scripts/data/poland-okregi-2023.json`.

| Nr | District (game name) | Seats | Population (2022) | OKW seat |
| --- | --- | ---: | ---: | --- |
| 1 | Legnica | 12 | 893,996 | Legnica |
| 2 | Wałbrzych | 8 | 587,775 | Wałbrzych |
| 3 | Wrocław | 14 | 1,200,619 | Wrocław |
| 4 | Bydgoszcz | 12 | 932,918 | Bydgoszcz |
| 5 | Toruń | 13 | 976,275 | Toruń |
| 6 | Lublin | 15 | 1,135,941 | Lublin |
| 7 | Chełm | 12 | 888,630 | Chełm |
| 8 | Zielona Góra | 12 | 937,294 | Zielona Góra |
| 9 | Łódź | 10 | 698,658 | Łódź |
| 10 | Piotrków Trybunalski | 9 | 686,481 | Piotrków Trybunalski |
| 11 | Sieradz | 12 | 912,747 | Sieradz |
| 12 | Chrzanów | 8 | 627,784 | Chrzanów |
| 13 | Kraków | 14 | 1,139,569 | Kraków |
| 14 | Nowy Sącz | 10 | 788,549 | Nowy Sącz |
| 15 | Tarnów | 9 | 726,505 | Tarnów |
| 16 | Płock | 10 | 788,281 | Płock |
| 17 | Radom | 9 | 674,912 | Radom |
| 18 | Siedlce | 12 | 934,096 | Siedlce |
| 19 | Warszawa I | 20 | 1,646,386 | Warszawa |
| 20 | Warszawa II | 12 | 1,115,626 | Warszawa |
| 21 | Opole | 12 | 910,700 | Opole |
| 22 | Krosno | 11 | 844,713 | Krosno |
| 23 | Rzeszów | 15 | 1,225,218 | Rzeszów |
| 24 | Białystok | 14 | 1,116,422 | Białystok |
| 25 | Gdańsk | 12 | 1,002,786 | Gdańsk |
| 26 | Słupsk | 14 | 1,178,785 | Słupsk |
| 27 | Bielsko-Biała | 9 | 740,988 | Bielsko-Biała |
| 28 | Częstochowa | 7 | 552,071 | Częstochowa |
| 29 | Gliwice | 9 | 681,636 | Gliwice |
| 30 | Rybnik | 9 | 675,054 | Rybnik |
| 31 | Katowice | 12 | 864,547 | Katowice |
| 32 | Sosnowiec | 9 | 616,773 | Sosnowiec |
| 33 | Kielce | 16 | 1,178,159 | Kielce |
| 34 | Elbląg | 8 | 582,539 | Elbląg |
| 35 | Olsztyn | 10 | 747,176 | Olsztyn |
| 36 | Kalisz | 12 | 963,132 | Kalisz |
| 37 | Konin | 9 | 746,870 | Konin |
| 38 | Piła | 9 | 749,262 | Piła |
| 39 | Poznań | 10 | 864,830 | Poznań |
| 40 | Koszalin | 8 | 588,812 | Koszalin |
| 41 | Szczecin | 12 | 951,645 | Szczecin |

Both okręg 19 and okręg 20 have their OKW seat in Warszawa; they are named **Warszawa I** (city of Warszawa, plus overseas and ship votes in real elections) and **Warszawa II** (the surrounding counties) so their map labels stay distinct. The 41 okręgi lie inside the 16 voivodeships; the Atlas groups them by voivodeship using the `region` field.

## Sources

| Layer | Source | Licence / notes |
| --- | --- | --- |
| District geometry | geoBoundaries `POL` `ADM2` (380 powiat-level units) and `ADM1` (16 voivodeships) via `https://www.geoboundaries.org/api/current/gbOpen/POL/ADM2/` and `.../ADM1/`. The builder uses the API metadata `simplifiedGeometryGeoJSON` URL and caches downloads under `/tmp/opencode/geo/pol-adm2.geojson` and `/tmp/opencode/geo/pol-adm1.geojson` (not committed). | Open Data Commons Open Database License 1.0 (ODbL); geoBoundaries source attributes the layer to OpenStreetMap / Wambacher, boundary year 2017. Recorded in the data file's `source` block. |
| Okręg composition, seats and population | Annex 1 of the Polish Election Code (Kodeks wyborczy) and the PKW 2023 okręgi table, transcribed in `scripts/data/poland-okregi-2023.json` from the PKW page and the Wikipedia summary table (which cites PKW). | Public official legal/apportionment data; population is 30 September 2022. |
| 2023 vote shares for local bloc calibration | Five main committee vote shares by constituency for the 15 October 2023 Sejm election, transcribed from the Wikipedia “By constituency” table (compiled from PKW) into `scripts/data/poland-okregi-2023.json`. National official result from PKW: PiS 35.38% / 194 seats, KO 30.70% / 157, Third Way 14.40% / 65, Nowa Lewica 8.61% / 26, Konfederacja 7.16% / 18. | Reference data, not bundled at runtime. The per-constituency figures are the source of the game's local bloc profiles, not a claim that the game reproduces the historical result. |
| Boundary composition | Each okręg is the union of whole ADM2 units listed for it in Annex 1 (land counties `powiaty` and cities with county rights `miasta na prawach powiatu`). The builder asserts all 380 ADM2 units are assigned exactly once. | This is the legal okręg composition. Geometry is still the 2017 OSM administrative layer, not an official PKW electoral boundary file. |

The builder maps a small number of OSM/geoBoundaries spelling differences to their Annex 1 names: `Lipno County` → `lipnowski`, `Grodzisk Mazowiecki County` → `grodziski`, `Siedlce County` → `siedlecki`, `Żyrardów County` → `żyrardowski`, `Bielsko County` → `bielski`, `Gliwice County` → `gliwicki`, `Racibórz County` → `raciborski`, `Tarnowskie Góry County` → `tarnogórski`, `Wodzisław County` → `wodzisławski`, `Colberg County` → `kołobrzeski`, `Kutno County` → `kutnowski`, `Krakow` → city `Kraków`, and `powiat jeleniogórski` → `karkonoski` (the 2017 layer predates the rename). Okręgi 8, 21, 24 and 33 are whole voivodeships (lubuskie, opolskie, podlaskie and świętokrzyskie). Okręg 19 also lists `zagranica` (abroad) and `statki` (ships); those have no separate polygon and are ignored in geometry matching.

## Local bloc profiles

`public/data/countries.json` defines five Poland blocs: `catholic_conservative_ruralists`, `liberal_urban_professionals`, `sovereigntist_libertarians`, `centrist_agrarians` and `secular_progressive_youth`. Each okręg stores a mix of all five, summing to 1.

The profiles are a **documented game calibration**, not census or survey data. The builder maps the five main 2023 committee vote shares in each okręg to the closest game bloc and renormalises them to sum to 1 (minor lists, including the German Minority in Opole, are omitted from the five-way normalisation):

| 2023 committee | Game bloc |
| --- | --- |
| Law and Justice (PiS) | `catholic_conservative_ruralists` |
| Civic Coalition (KO) | `liberal_urban_professionals` |
| Confederation | `sovereigntist_libertarians` |
| Third Way | `centrist_agrarians` |
| Nowa Lewica (game party The Left) | `secular_progressive_youth` |

This gives the map plausible geography — Warszawa I, Kraków, Poznań, Wrocław and the coast lean liberal-urban, eastern and southern rural okręgi lean conservative-rural, and Sosnowiec has the strongest progressive-youth lean — while remaining an honest mapping of party vote shares onto blocs.

## Thresholds and game plumbing

- **National threshold.** `countries.POLAND.thresholds` is `{ "party": 5, "coalition": 8 }`. In [`electoralSystems.ts`](../../src/lib/electoralSystems.ts), `allocateDistrictSeats` pools each list's votes across all 41 okręgi (the weighted district tallies) to compute its national share. Lists below their threshold are removed from the eligible set before the D’Hondt allocation in every okręg; no votes are transferred and no seats are invented. A party at exactly 5% or a coalition at exactly 8% qualifies. The threshold is deliberately **national, not per-okręg**, mirroring art. 196 of the Election Code.
- **Party vs coalition lists.** `PartyPreset` and `Candidate` accept an optional boolean `coalition`. In the bundled Poland roster, **Civic Coalition** and **Third Way** are marked `coalition: true` because they ran in 2023 as coalition committees (KKW, 8% threshold); Law and Justice, Confederation and The Left (matching the 2023 KW Nowa Lewica list) are not marked and use the 5% party threshold. The flag survives party setup, merges where cloned, save normalization and `setupPartyFromCandidate`; malformed non-boolean values are dropped during save loading. Lists passed as plain numeric candidate IDs default to the party threshold, keeping older callers and mixed rosters backwards compatible.
- **Mode copy.** `modeInfo["district-pr"]` names the mode **Sejm proportional (D’Hondt)** and states 460 seats, 41 okręgi, D’Hondt, 5%/8% and the 231-seat majority. The setup preview and mode summary display it.
- **Atlas.** All 41 one-okręg groups use D’Hondt. `buildAtlasModel` shows 41 okręgi and groups them into 16 voivodeships; the voivodeship aggregate seat totals are derived from their complete member okręg groups (460 seats in total), and the Results tab shows `National threshold: 5% for parties · 8% for coalitions` with a note that below-threshold lists win no seats. Local vote shares and seat leaders remain separate, as in other district-PR countries.
- **Save normalization.** `normalizeDistrictResults` already validates 41 district entries, 41 groups and `totalSeats === 460`; it now round-trips these alongside the top-level electoral mode and candidate `coalition` flags. Older saves without `coalition` flags load as party lists.

## Pipeline

1. **Fetch/cache boundaries.** `SOURCES` requests geoBoundaries `POL/ADM1` and `POL/ADM2` metadata with a browser User-Agent, reads `simplifiedGeometryGeoJSON`, and downloads to `/tmp/opencode/geo/pol-adm1.geojson` and `pol-adm2.geojson`. Existing cached files are reused.
2. **Assign ADM2 units to voivodeships.** Each ADM2 polygon is assigned to the ADM1 province containing its representative point (largest intersection fallback).
3. **Match to the 41 okręgi.** For each okręg in `scripts/data/poland-okregi-2023.json`, the builder canonicalises county (`powiat`) and city (`miasto`) names, matches them inside one voivodeship, unions the member polygons and asserts all 380 ADM2 units are used exactly once. Whole-voivodeship okręgi take every ADM2 unit in their province.
4. **Project and simplify.** All okręg unions share an equirectangular projection at Poland's mid-latitude (`x = lon * cos(mid_lat)`, `y = -lat`, so north is up in SVG), fitted into the shared 1000 × 700 map with 18 units of padding and simplified with a tolerance of 1.1 map units. Rings under 1.2 square units are dropped, paths are emitted as compact `M…L…Z`, and the label anchor is the representative point of the largest surviving ring.
5. **Attach metadata.** Each district records its official population weight, voivodeship `region`, normalised 2023-derived bloc mix, path and label. Each okręg is also a one-district D’Hondt seat group with its official seat count. The builder merges **only** `countries.POLAND` into the existing `src/data/districts.json` and writes atomically.

## Regenerating and verifying

Run from the repository root:

```bash
python3 scripts/build-poland-district-data.py
node scripts/verify-poland-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The verifier checks 41 districts and 41 groups totalling 460 seats, the official seat table, 7–20-seat bounds, blocs sum to 1, D’Hondt matches a reference implementation in every okręg, exact 5% party and 8% coalition boundaries, sub-threshold exclusion even with a 20% local result, numeric-ID backwards compatibility, zero-vote handling, mandate helpers, Atlas voivodeship aggregation/threshold copy, save round-trip and that northern labels sit above southern labels (Gdańsk over Kraków, Szczecin over Rzeszów, Białystok over Nowy Sącz, Koszalin over Tarnów). The lead wires the script into `package.json` when integrating branches; do not bump package/lock/version files from this branch.

## Limitations and caveats

- **Geometry is administrative, not a PKW boundary file.** The 41 shapes are exact Annex 1 unions of powiat-level units, but coordinates come from geoBoundaries' 2017 simplified OSM layer (ODbL). `mapKind` is therefore `admin`, not `official`. Newer powiat boundary changes or the 2021 `karkonoski` rename are handled by alias names; future upstream changes to the cached files could alter coordinates.
- **Overseas and ship votes.** In real elections, votes cast abroad and on Polish ships are added to okręg 19 (Warszawa I). This map has no separate polygon for them and the okręg 19 weight is the city's resident population (1,646,386); the game does not model overseas voters.
- **No national-minority exemption.** Polish law exempts registered national-minority committees from the threshold (for example the German Minority in Opole). The game's default five-party roster has no such party and the generic threshold implementation has no exemption flag; a custom minority list would be subject to the 5% party threshold unless a future generic exemption is added.
- **Party-list only.** The Sejm uses open lists where voters mark a candidate preference; the game allocates seats to parties, not to named candidates within lists. The party names "Civic Coalition" and "Third Way" are marked as coalitions based on their 2023 committee registration; "The Left" corresponds to the 2023 KW Nowa Lewica committee and is treated as a 5% party list. Custom/mixed lists default to the party threshold unless marked in data.
- **Bloc calibration is not a forecast.** Local profiles are 2023 vote shares mapped onto the game's five blocs and do not model demographic change, turnout geography, minor lists, the German Minority or the Senate. Simulation outcomes also depend on game polling dynamics, campaign events and the roster, so do not read the map as a historical election replay.
- **No seat redistribution.** The seat counts are the legal 2023 apportionment (unchanged since 2011), not a recalculation from current population. The reference weights are 30 September 2022 resident figures.
- **Label density.** Small urban okręgi (especially Warszawa I/II and Upper Silesia) have close label anchors at the full-country zoom; the game map retains all 41 labels and lets users search/select districts.

## Presidential election mode

Poland also offers the standalone **Presidential election** campaign type (two-round national majority vote under Article 127 of the Constitution and Division V of the Election Code, checked 26 December 2026). `countries.POLAND` sets `presidentialUnit: "region"` and `presidentialUnitLabels: { one: "voivodeship", many: "voivodeships" }`; `scripts/build-poland-district-data.py` preserves both fields on rebuilds. The mode reuses the existing 41 parliamentary okręgi paths grouped by their `region` field into **16 voivodeship** projection/map units, with 16-unit Declaration Night steps. Projection shares are derived from the okręgi bloc profiles and weighted back to the national vote; the President is elected by the national popular vote, not by voivodeships. The game abstracts each party leader as the presidential candidate and does not model the real 49 presidential electoral administration districts, 100,000-signature registration, age limits, term limits, or the 2025 candidate field. See [../presidential-elections.md](../presidential-elections.md#poland) for law sources and limitations, and `scripts/verify-poland-districts.mjs` for the deterministic presidential fixtures.
