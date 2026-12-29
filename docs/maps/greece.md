# Greece — Hellenic Parliament (Βουλή των Ελλήνων)

The bundled Greece map and the `Hellenic Parliament proportional (Law 4654/2020)` mode model the **current** Greek parliamentary electoral system as of **26 December 2026**. The law in force is **Law 4654/2020** (FEK A 15/29.01.2020), which amended Articles 99–100 of Presidential Decree 26/2012. Because it did not pass with the 200-vote supermajority required by Constitution Article 54(1), it first applied at the **25 June 2023** election; it remains the law for the next election (expected 2027).

Law 5285/2026 (FEK A 33/05.03.2026) created a 3-seat overseas constituency and reduced the State list from 15 to 12 seats, but those provisions also lacked 200 votes and apply only from the **second following** election — they do **not** apply to the 2027 election. December 2026 government discussion of a 5% threshold and/or a fixed 50-seat bonus was not enacted; no bill had been tabled as of 26 December 2026.

**Current officeholders and roster leaders (checked 27 December 2026):** Greece’s head of state is President **Konstantinos Tasoulas** (sworn in 13 March 2025), not Katerina Sakellaropoulou. The default `GREECE` roster now lists Kyriakos Mitsotakis (New Democracy), **Rena Dourou** (SYRIZA), Nikos Androulakis (Movement for Change), Dimitris Koutsoumpas (Communist Party, spelling corrected) and Kyriakos Velopoulos (Solution). SYRIZA has had collective leadership and no elected party president since Sokratis Famellos resigned on 9 July 2026; the roster uses Dourou, its parliamentary group president since 18 July 2026, as its single leader. Map, blocs and ideologies are unchanged. See [the country data hygiene audit](../data-hygiene.md) for sources.

## The real system in brief

| Element | Law in force |
| --- | --- |
| Chamber | **300 seats** — **285** in **59** multi-member electoral constituencies (*eklogikes perifereies*) plus **15** nationwide State-list (*Epikrateias*) MPs |
| Constituencies | **59**: the pre-1985 prefectures, except Attica split into **8** constituencies (Athens A, Athens B1 North, Athens B2 West, Athens B3 South, Piraeus A, Piraeus B, East Attica, West Attica) and Thessaloniki into **2** (Thessaloniki A and B). PD 26/2012 Art. 1 as amended by Law 4555/2018. |
| Seat apportionment | Presidential Decree **8/2023** (FEK A 16/25.01.2023), from the 2021 census legal population (*dhemotes*) **9,715,375**: quota = total / 285 = 34,089.035; floor(population / quota) in 2023 gives 256 seats, and the **29** seats left over go to the largest remainders. This reproduces all 59 official seat counts. |
| Ballot & threshold | Open party lists with preference crosses; **3% of all valid votes nationwide** (including overseas polling stations) required for a list to participate in seat allocation. |
| National allocation (Art. 99) | **Reinforced proportional representation**: the leading **single party** with at least **25%** receives a **sliding bonus**; the remaining **250–280** seats are shared among qualifying lists nationally by **Hare quota and largest remainder**. |
| Sliding bonus | **20 seats at 25%**, **+1 seat for every full 0.5 percentage point** above 25%, capped at **50 seats at 40% or more**. Below 25%, no bonus and all 300 seats are shared proportionally. The leading party also takes its normal proportional share, then the bonus on top. |
| Majority | **151 of 300**. The seat share needed for a single-party majority varies with the votes that fall below 3%; it is roughly 38–40% depending on excluded votes. |
| Geographic distribution (Art. 100) | The 15 State seats are allocated nationally from the national vote; the 285 constituency seats are distributed among the 59 constituencies by local quota/remainder and reconciled so each party's constituency + State seats equals its Article 99 national total. |

Sources: PD 26/2012 Articles 1, 99 and 100 (consolidated text, including Law 4555/2018 and Law 4654/2020 amendments), Law 4654/2020 (FEK A 15/29.01.2020), PD 8/2023 (FEK A 16/25.01.2023), Greek Constitution Articles 51 and 54(1)–(3), and the Hellenic Parliament's official June 2023 results page. Independent cross-checks: PolitikoTest's 20 November 2026 explainers *How Greek parliamentary elections work* and *The sliding seat bonus and the 151 seats*, ElectOS's Greece country page (reviewed 16 November 2026), and Nomoprisma's 6 October 2026 election-law note.

### Bonus arithmetic used by the game

For a leading single party with share `p` (percentage of all valid national votes):

- `p < 25`: bonus = 0; Hare pool = 300.
- `p >= 25`: bonus = `20 + min(30, floor((p - 25) / 0.5))`; Hare pool = `300 - bonus` (280 down to 250).
- Qualifying lists are those at `p >= 3` of the **total valid vote**, not just of qualifying votes; votes for below-threshold lists remain in that denominator and are then discarded from the quota pool (Art. 99(1) and (3)).
- The threshold and step boundaries are inclusive. The statutory wording and the PolitikoTest reading count only full half-point steps: 25.4% still gives a 20-seat bonus, 25.5% gives 21, and 40.0% reaches 50. The game follows that reading.

| Leading share | Proportional pool | Bonus |
| --- | ---: | ---: |
| below 25% | 300 | 0 |
| 25% | 280 | 20 |
| 25.5% | 279 | 21 |
| 27.5% | 275 | 25 |
| 30% | 270 | 30 |
| 35% | 260 | 40 |
| 39.5% | 251 | 49 |
| 40% or more | 250 | 50 |

In June 2023 New Democracy won 40.56% and therefore the maximum 50-seat bonus, with the other 250 seats allocated proportionally among the eight lists above 3%; its official seat total was 158. Because the 2020 law had not passed with 200 votes, the May 2023 election five weeks earlier had still used the 2016 simple-proportionality law (all 300 seats proportional, no bonus).

## What the game implements

Greece is offered with `modes: ["district-pr", "national-pr"]` (no FPTP mode for the Hellenic Parliament). `district-pr` is labelled **Hellenic Parliament proportional (Law 4654/2020)** and configured as a national allocation:

| Group | Districts | Seats | Method | Threshold | Bonus |
| --- | ---: | ---: | --- | ---: | --- |
| `greece` | all 59 | **300** | Hare largest remainder | 3% national | `thresholdPct: 25`, base `seats: 20`, `capSeats: 300`, `sliding: { stepPct: 0.5, seatsPerStep: 1, maxSeats: 50 }` |

`nationalList: true` tells the Atlas to treat this as a nationwide allocation: the 59 constituency polygons show **local vote strengths**, while party seat totals come from the single 300-seat national pool. The 13 administrative regions serve as an Atlas grouping layer and a place attribute.

A separate `listTier: { seats: 15, labels: { first: "Constituency", second: "State list" } }` splits each party's national total into a **party-level State-list tier** and the remaining constituency seats, using **Article 100(1)–(3)**:

- The national electoral measure is `floor(total qualifying votes / 15)`.
- Each qualifying list first receives `floor(party national votes / measure)` State seats.
- Unallocated State seats then go one each to the largest unused remainders (`party votes - seats × measure`).
- The rest of each party's Article 99 total (300 − 15 = 285 seats across the chamber) is reported as its constituency seats.

The Atlas party table therefore shows **Constituency** and **State list** columns per party. This is still a party-level model and does not choose individual State-list candidates or assign constituency seats to the 59 polygons.

This captures **Article 99's national party result** — threshold, sliding bonus, proportional pool and Hare largest remainder — including the exact 25%/40%/3% boundaries, plus the party-level State-list split of Article 100(1)–(3):

1. **Article 100(4)–(8) geographic distribution is not modelled.** The real law distributes the 285 constituency seats among the 59 constituencies using each constituency's local votes, quota and remainders, then reconciles deviations with the national totals and leading-party bonus; the game does not elect separate constituency MPs or model preference crosses (*stavroi*). Constituency polygons show local vote strengths, while the constituency tier is only each party's national total minus its State-list seats.
2. **State-list seats are a party-level tier, not separate candidates.** The 15 State-list seats are split out at party level via `listTier`; the game does not model State-list candidate rosters, the requirement that a qualifying party actually field a State list, or candidate availability/overhang corrections under Article 99(5).
3. **Coalitions and the “single party” test are not modelled.** Article 99(2)(b) gives the sliding bonus to the leading coalition list only if the average share of its member parties exceeds the largest single party's share, as certified by the Areios Pagos First Section. The game elects parties individually, so every list is treated as a single party; the game's own post-election coalition bargaining operates on the resulting party seats.
4. **Overseas votes** are not a separate constituency in this implementation. The 59 constituencies are the domestic map units; the Article 99 threshold would include overseas votes in a full dataset. Law 5285/2026's overseas constituency does not apply to the next election.

### Generic engine extension (backwards compatible)

To express Greece's sliding bonus without hard-coding a country special case:

- `MajorityBonusRule` in `src/types/districts.ts` gains optional `sliding?: { stepPct, seatsPerStep, maxSeats }`. `seats` remains the fixed bonus when `sliding` is omitted (Italy's 42% / 70-seat rule is unchanged) and becomes the minimum bonus at `thresholdPct` when `sliding` is present.
- `majorityBonusSeats(rule, leaderSharePct)` in `src/lib/electoralSystems.ts` computes the bonus; `allocateDistrictPrGroups` uses it for the existing bonus branch. The threshold, each step and the max cap are inclusive; fixed-bonus rules behave exactly as before.
- `scripts/validate-data.mjs` validates `sliding` (`stepPct` in (0,100], positive integer `seatsPerStep`, integer `maxSeats` between `seats` and both `group.seats` and `capSeats`).
- `CountryDistricts.listTier` (`NationalListTierRule` in `src/types/districts.ts`) is an optional nationwide list tier for a single-group `district-pr` national allocation (`nationalList: true`, group covering every district, list seats below the group total). `allocateNationalListTierSeats` in `src/lib/electoralSystems.ts` applies the integer-measure/largest-unused-remainder formula with a party-seat capacity guard; `allocateDistrictSeats` reports `listSeatsByParty` and `constituencySeatsByParty`. `normalizeGameState` validates the optional tier totals and per-party decomposition while still accepting older saves that omit both fields. `src/lib/resultsAtlas.ts` builds `tierLabels`/`tierSeats` for the Atlas party table, and adds Greek unit words (`constituency/constituencies`, `region/regions`) and display name.

## Map derivation and provenance

- **Geometry source:** geoBoundaries `GRC/ADM3` simplified GeoJSON, boundary year 2010, `boundaryCanonical: municipality`, 326 features. API metadata: <https://www.geoboundaries.org/api/current/gbOpen/GRC/ADM3/>; download URL: <https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen/GRC/ADM3/geoBoundaries-GRC-ADM3_simplified.geojson>. License: geoBoundaries lists **CC0 1.0 Universal** (the layer's source is the Wikimedia Commons Kallikratis municipality map, whose base is credited **CC BY 3.0**). The download is cached at `/tmp/opencode/geo/greece/grc-adm3-simplified.geojson` and is not committed.
- **Composition into the 59 constituencies:** the 2010 layer contains 324 distinct Kallikratis municipality names (325 municipality polygons because Oraiokastro appears twice) plus Mount Athos. Each municipality was assigned to one of the 59 electoral constituencies using the statutory membership in PD 26/2012 Article 1 (as amended by Law 4555/2018) and checked against the Ministry of Interior's 25 June 2023 municipal election returns (iMEdD open-data CSV, `parliamentary_elections_subdistrict_data_June_2023_GR.csv`, which lists all 332 current municipalities). The post-2010 municipal splits (Corfu, Cephalonia, Lesvos, Samos, Anogeia and Servia-Velventos/Velventos) all remained inside the same electoral constituency, so the 2010 polygons dissolve unambiguously to the current constituencies. **Mount Athos** is an autonomous monastic state outside every electoral constituency (shown grey/empty on official election maps; monks vote where they are registered) and is omitted from the map paths.
- **Projection:** union/dissolve the municipality polygons per constituency, then Albers equal-area conic projection (central meridian 23.5°E, latitude of origin 38.5°N, standard parallels 35°N and 41°N). SVG y grows downward and the projection is fitted north-up; the verifier checks that Thessaloniki is above Athens, Crete is below Athens, and Corfu/Achaea sit west of Athens, Lesbos and the Dodecanese. The fitted extent is 1000 × 700 with 18 px padding, simplified at tolerance 0.35, dropping parts below 0.15 projected area, rounded to 0.1 SVG units, with labels at representative points of each district's largest retained polygon. No inset tiles were needed: the whole Greek mainland and islands fit legibly in one panel, and every constituency's main polygon is visible. The 59 districts total 77,610 path characters. Athens/Piraeus are dense at default zoom; the Atlas zoom and Places list remain the way to inspect them closely.
- **`mapKind: "admin"`:** the geometry is administrative municipality data dissolved by statutory membership, **not** an official electoral-commission boundary file (and the law's constituencies are defined with 1 January 1985 administrative limits). The caption and source note say so. The 59 maps are the real legal constituencies in name and composition, but the linework is a modern administrative approximation.
- **Weights:** each district's `weight` is the official 2021 census **legal population** (*dhemotes*) from PD 8/2023 Article 1 (total **9,715,375**). These weights also reproduce the official 285 seat apportionment exactly under the PD 8/2023 formula (see verifier). They are population figures rather than registered-electorate counts; the game uses them for voter assignment and district vote scales.
- **Builder:** `scripts/build-greece-district-data.py` reads `scripts/data/greece-constituencies-2023.json`, regenerates every path and label, replaces **only** `countries.GREECE` in `src/data/districts.json`, preserves every other country and top-level field, and writes atomically through a temporary file. It never hand-edits generated geometry. The reference JSON stores each constituency's code, English and Greek names, region, legal population, official seat count, June 2023 party shares and the list of ADM3 municipality names that compose it.

## Local bloc profiles

The five game blocs in `public/data/countries.json` are synthetic voter groups (`neoliberal_modernizers`, `orthodox_traditionalists`, `social_democratic_pragmatists`, `patriotic_populists`, `anti_establishment_radicals`), not a direct copy of Greek parties. To give the map realistic geographic variation, the 25 June 2023 constituency party percentages are mapped into the five blocs using the fixed heuristic below and renormalised per constituency:

| June 2023 list | Neoliberal modernizers | Orthodox traditionalists | Social-democratic pragmatists | Patriotic populists | Anti-establishment radicals |
| --- | ---: | ---: | ---: | ---: | ---: |
| New Democracy (ND) | 0.60 | 0.25 | — | 0.15 | — |
| SYRIZA | — | — | 0.70 | — | 0.30 |
| PASOK–KINAL | 0.15 | — | 0.85 | — | — |
| KKE | — | — | 0.20 | — | 0.80 |
| Spartans | — | 0.40 | — | 0.60 | — |
| Greek Solution | — | 0.30 | — | 0.70 | — |
| Niki | — | 1.00 | — | — | — |
| Course of Freedom | — | — | 0.20 | — | 0.80 |
| MeRA25 | — | — | 0.20 | — | 0.80 |

Minor lists (`altri`, `fl`, `ek` — in total about 3.7% of valid votes) are omitted and each constituency's mapped shares are renormalised to sum to 1. This is a **documented calibration heuristic, not official demographic or survey data**. Population-weighted across the 59 constituencies, it gives approximately **27.0% neoliberal modernizers, 17.6% orthodox traditionalists, 26.2% social-democratic pragmatists, 12.4% patriotic populists and 16.7% anti-establishment radicals**, compared with the country's synthetic bloc weights 32/24/18/14/12. The gap is expected: the game's five Greek blocs are generic archetypes, not a one-to-one recoding of the 2023 multi-party system, and the mapping intentionally preserves real geographic differences (e.g. stronger ND/modernizer shares in Attica, the Peloponnese and Crete; stronger KKE/left shares in Piraeus B, West Athens and the islands; stronger Niki/Greek Solution shares in Macedonia and Thrace).

- **Results source:** `votantonio.eu/data/grecia/elezioni/vouli-2023.json` (13 KB), a compilation attributed by VotAntonio to the Greek Ministry of Interior (`ekloges.ypes.gr`) constituency results for 25 June 2023. Its 59 constituency valid-vote totals sum to 5,197,319 and its party shares match the Ministry ordering and geographic pattern, but its total is 17,888 votes (0.34%) below the certified national valid-vote figure of 5,215,207 reported by the Hellenic Parliament; the small discrepancy is noted and the JSON is used only for relative local bloc composition, never for seat arithmetic. Official national totals: New Democracy 2,114,780 (40.56%, 158 seats), SYRIZA 929,968 (17.83%, 47), PASOK–KINAL 617,574 (11.84%, 32), KKE 401,187 (7.69%, 21), Spartans 241,633 (4.63%, 12), Greek Solution 231,378 (4.44%, 12), Niki 192,239 (3.69%, 10), Course of Freedom 165,210 (3.17%, 8).
- **Why not one-to-one?** Greece elected eight parliamentary parties in June 2023, while the game has only five blocs and no alignment/diaspora/party-family mechanic; the matrix above splits the broad ND and left electorates across the closest game blocs and is reproducible in both the builder and verifier.

## Seat table (PD 8/2023, 2021 census legal population)

| # | Constituency | Greek | Region | Legal population | Seats |
| ---: | --- | --- | --- | ---: | ---: |
| 1 | Achaea | Αχαΐας | West Greece | 296,574 | 9 |
| 2 | Aetolia-Acarnania | Αιτωλοακαρνανίας | West Greece | 235,371 | 7 |
| 3 | Arcadia | Αρκαδίας | Peloponnese | 96,092 | 3 |
| 4 | Argolis | Αργολίδος | Peloponnese | 93,934 | 3 |
| 5 | Arta | Άρτας | Epirus | 79,776 | 2 |
| 6 | Athens A | Α' Αθηνών | Attica | 430,362 | 13 |
| 7 | Athens B1 — North Athens | Β1' Βόρειου Τομέα Αθηνών | Attica | 557,407 | 16 |
| 8 | Athens B2 — West Athens | Β2' Δυτικού Τομέα Αθηνών | Attica | 405,623 | 12 |
| 9 | Athens B3 — South Athens | Β3' Νότιου Τομέα Αθηνών | Attica | 636,474 | 19 |
| 10 | Boeotia | Βοιωτίας | Central Greece | 109,293 | 3 |
| 11 | Cephalonia | Κεφαλληνίας | Ionian Islands | 41,069 | 1 |
| 12 | Chalkidiki | Χαλκιδικής | Central Macedonia | 104,702 | 3 |
| 13 | Chania | Χανίων | Crete | 144,259 | 4 |
| 14 | Chios | Χίου | North Aegean | 52,096 | 2 |
| 15 | Corfu | Κέρκυρας | Ionian Islands | 97,037 | 3 |
| 16 | Corinthia | Κορινθίας | Peloponnese | 136,401 | 4 |
| 17 | Cyclades | Κυκλάδων | South Aegean | 122,738 | 4 |
| 18 | Dodecanese | Δωδεκανήσου | South Aegean | 180,591 | 5 |
| 19 | Drama | Δράμας | Eastern Macedonia and Thrace | 95,701 | 3 |
| 20 | East Attica | Α' Ανατολικής Αττικής | Attica | 403,714 | 12 |
| 21 | Elis | Ηλείας | West Greece | 168,358 | 5 |
| 22 | Euboea | Εύβοιας | Central Greece | 213,179 | 6 |
| 23 | Evros | Έβρου | Eastern Macedonia and Thrace | 134,776 | 4 |
| 24 | Evrytania | Ευρυτανίας | Central Greece | 24,545 | 1 |
| 25 | Florina | Φλώρινας | Western Macedonia | 50,921 | 2 |
| 26 | Grevena | Γρεβενών | Western Macedonia | 34,548 | 1 |
| 27 | Heraklion | Ηρακλείου | Crete | 285,528 | 8 |
| 28 | Imathia | Ημαθίας | Central Macedonia | 136,602 | 4 |
| 29 | Ioannina | Ιωαννίνων | Epirus | 163,044 | 5 |
| 30 | Karditsa | Καρδίτσας | Thessaly | 129,171 | 4 |
| 31 | Kastoria | Καστοριάς | Western Macedonia | 48,464 | 1 |
| 32 | Kavala | Καβάλας | Eastern Macedonia and Thrace | 129,872 | 4 |
| 33 | Kilkis | Κιλκίς | Central Macedonia | 85,885 | 3 |
| 34 | Kozani | Κοζάνης | Western Macedonia | 149,733 | 4 |
| 35 | Laconia | Λακωνίας | Peloponnese | 87,104 | 3 |
| 36 | Larissa | Λάρισας | Thessaly | 268,451 | 8 |
| 37 | Lasithi | Λασιθίου | Crete | 73,258 | 2 |
| 38 | Lefkada | Λευκάδας | Ionian Islands | 25,365 | 1 |
| 39 | Lesbos | Λέσβου | North Aegean | 97,824 | 3 |
| 40 | Magnesia | Μαγνησίας | Thessaly | 181,879 | 5 |
| 41 | Messenia | Μεσσηνίας | Peloponnese | 161,953 | 5 |
| 42 | Pella | Πέλλας | Central Macedonia | 138,568 | 4 |
| 43 | Phocis | Φωκίδας | Central Greece | 39,800 | 1 |
| 44 | Phthiotis | Φθιώτιδας | Central Greece | 151,036 | 4 |
| 45 | Pieria | Πιερίας | Central Macedonia | 123,245 | 4 |
| 46 | Piraeus A | Α' Πειραιώς | Attica | 182,667 | 5 |
| 47 | Piraeus B | Β' Πειραιώς | Attica | 274,730 | 8 |
| 48 | Preveza | Πρέβεζας | Epirus | 62,769 | 2 |
| 49 | Rethymno | Ρεθύμνης | Crete | 79,801 | 2 |
| 50 | Rhodope | Ροδόπης | Eastern Macedonia and Thrace | 101,767 | 3 |
| 51 | Samos | Σάμου | North Aegean | 42,202 | 1 |
| 52 | Serres | Σερρών | Central Macedonia | 182,226 | 5 |
| 53 | Thesprotia | Θεσπρωτίας | Epirus | 47,947 | 1 |
| 54 | Thessaloniki A | Α' Θεσσαλονίκης | Central Macedonia | 568,576 | 17 |
| 55 | Thessaloniki B | Β' Θεσσαλονίκης | Central Macedonia | 316,369 | 9 |
| 56 | Trikala | Τρικάλων | Thessaly | 139,562 | 4 |
| 57 | West Attica | Β' Δυτικής Αττικής | Attica | 148,548 | 4 |
| 58 | Xanthi | Ξάνθης | Eastern Macedonia and Thrace | 107,548 | 3 |
| 59 | Zakynthos | Ζακύνθου | Ionian Islands | 38,340 | 1 |
| | **Total constituencies** | | | **9,715,375** | **285** |
| | State list (nationwide) | Επικρατείας | — | — | **15** |
| | **Parliament total** | | | | **300** |

## Law and source notes

Checked 26 December 2026:

- **Presidential Decree 26/2012** (FEK A 57/15.03.2012, *Codification of the legislation on the election of MPs*), especially Articles 1 (constituencies, as amended by Law 4555/2018 Art. 255 and Law 5285/2026) and 2 (300 MPs: 285 constituency + 15 State); Articles 99–100 as replaced by Law 4654/2020. Consolidated texts inspected at <https://anoixtodikaio.gr/pd26-2012/arthro-1/>, <https://anoixtodikaio.gr/pd26-2012/arthro-99/> and <https://anoixtodikaio.gr/pd26-2012/arthro-100/>; official gazette PDFs linked there (FEK A 57/2012, FEK A 15/29.01.2020). Article 99(2)(b) was read for the 25%/0.5-point/30-seat reduction wording; Article 100 for the State-list and constituency distribution mechanism that is documented but not simulated.
- **Constitution of Greece**, Articles 51 (number of MPs, 200–300) and 54 (electoral law takes effect from the second following election unless passed by two thirds / 200 MPs; apportionment by presidential decree after each census; up to one twentieth elected nationwide): <https://www.hellenicparliament.gr/en/Vouli-ton-Ellinon/To-Politevma/Syntagma/>.
- **Presidential Decree 8/2023** (FEK A 16/25.01.2023), *Determination of the parliamentary seats of each electoral constituency*, based on the published 2021 census legal population (9,715,375): official PDF via the Ministry of the Interior, <https://www.ypes.gr/wp-content/uploads/2023/04/FEK-2023-Tefxos-A-00016.pdf>. The 59 populations and seats in the table/reference file were reconciled with the decree's arithmetic: quota 34,089.035, 256 floor seats + 29 largest-remainder seats = 285.
- **Law 4654/2020** (FEK A 15/29.01.2020, *Election of MPs*), published text via Forin: <https://www.forin.gr/laws/law/3817/n-4654-2019>; gazette PDF via Kodiko: <https://www.kodiko.gr/nomologia/download_fek?f=fek%2F2020%2Fa%2Ffek_a_15_2020.pdf>. The law was passed with 163 votes and therefore first applied at the second following election (June 2023) under Article 54(1).
- **Law 5285/2026** (FEK A 33/05.03.2026), amending PD 26/2012 for an overseas constituency, postal voting for voters abroad and a 12-seat State list. Its provisions on the overseas constituency/State list did not obtain 200 votes and apply from the second following election; see the consolidated Article 1 note at <https://anoixtodikaio.gr/pd26-2012/arthro-1/> and Nomoprisma's 6 October 2026 summary, <https://nomoprisma.gr/news/2026-10-06/election-law-2027>. The next (2027) election therefore keeps 59 constituencies + 15 State seats.
- **Explanatory sources:** PolitikoTest, *How Greek parliamentary elections work* (20 November 2026) and *The sliding seat bonus and the 151 seats* (20 November 2026), <https://politikotest.gr/analyseis/pos-leitourgoun-oi-voulevtikes-ekloges> and <https://politikotest.gr/analyseis/to-klimakoto-bonus-kai-oi-151-edres>; ElectOS, *Greece's electoral system* (reviewed 16 November 2026), <https://electos.net/countries/greece/>. These confirm the 3% threshold, 285 + 15 structure, 59 constituencies, 20-seat start, +1 per full 0.5 point, 50-seat cap at 40%, and the 25.4% rounding reading.
- **December 2026 reform status:** reports on 19–22 December 2026 (eKathimerini, ProtoThema, Skai, Naftemporiki, Newsit, politic.gr) described three scenarios under discussion — raising the entry threshold to 5%, restoring a fixed 50-seat bonus for the first party, or combining them/fixing a majority threshold. No bill had been tabled and no law was enacted as of 26 December 2026; any change would need 200 votes to apply to the next election. This implementation follows the law in force (Law 4654/2020) and should be revisited if the law changes.
- **Election results:** Hellenic Parliament, *Electoral Results — 25 June 2023*, <https://www.hellenicparliament.gr/Vouli-ton-Ellinon/To-Politevma/Ekloges/Eklogika-apotelesmata-New>; Ministry of Interior archive page for the 60 constituency workbooks, <https://ypes.gr/lipsi-archeion-apotelesmaton-ethnikon-eklogon/archeia-apotelesmaton-ethnikon-eklogon-25is-iouniou-2023/>. Constituency-level party percentages used for the bloc heuristic are from VotAntonio's open JSON, <https://votantonio.eu/data/grecia/elezioni/vouli-2023.json> (attributed to `ekloges.ypes.gr`; see caveat above about its 5,197,319 valid-vote total vs the certified 5,215,207).
- **Municipal mapping cross-check:** iMEdD Lab open data, *VOTING_ABSTENTION/parliamentary_elections_subdistrict_data_June_2023_GR.csv*, <https://raw.githubusercontent.com/iMEdD-Lab/open-data/master/VOTING_ABSTENTION/parliamentary_elections_subdistrict_data_June_2023_GR.csv> — used only to verify which of the 332 current municipalities belongs to each electoral constituency; the builder itself uses the ADM3 name lists stored in the reference JSON.
- **Geometry:** geoBoundaries `GRC/ADM3` (2010; 326 features; CC0 1.0 per geoBoundaries, base map Wikimedia Commons Kallikratis dioikisi CC BY 3.0), <https://www.geoboundaries.org/api/current/gbOpen/GRC/ADM3/>.

## Builder, verifier and regeneration

- Builder: `python3 scripts/build-greece-district-data.py` (Python 3.10+, `shapely`; downloads the simplified geoBoundaries file to `/tmp/opencode/geo/greece/grc-adm3-simplified.geojson` if missing). Reads `scripts/data/greece-constituencies-2023.json`; validates the 59 populations reproduce the 285 seats; replaces only `countries.GREECE` in `src/data/districts.json` atomically; asserts 59 districts, one 300-seat group, canonical modes and bloc sums.
- Verifier: `node scripts/verify-greece-districts.mjs` (esbuild-bundled TypeScript harness). It checks:
  - 59 districts, 59 group memberships, 13 regions with expected constituency counts, one 300-seat Hare group with 3% threshold and sliding 20–50 bonus (25%–40%, 0.5-point steps), `nationalList`, the 15-seat `listTier` with Constituency/State list labels, modes/labels/summary/unit words, provenance/licence notes;
  - official PD 8/2023 weights (total 9,715,375) and independent apportionment recomputation (256 floor + 29 remainder seats) against the embedded 59-seat table;
  - local bloc shares match an independent re-mapping of the committed June 2023 reference JSON, sum to 1, use only Greek bloc IDs and sit within documented national-average ranges;
  - map paths/labels are inside 1000 × 700, closed, and north-up/west-left across Thessaloniki, Athens, Crete, Corfu, Lesbos, the Dodecanese, Achaea and Evros;
  - sliding bonus direct boundaries (24.99, 25, 25.4, 25.5, 27.5, 30, 35, 37.5, 39.5, 40, 40.1, 100) and fixed-rule backward compatibility;
  - engine fixtures against an independent Hare + threshold + sliding-bonus reference: 24.9% no bonus, exact 25% (20), 25.4% (20), 25.5% (21), 39.5% (49), 40% (50), 55% (50), exact 3% qualifies, 2.99% excluded, 40% + exact 3% list, zero votes, single-party 100%;
  - Article 100(1)–(3) State-list tier fixtures: floored-measure divergence from fractional Hare (20 votes / 3 seats), overfill trim guard, party-seat capacity cap, and per-party State(15)+Constituency(285)=Article 99 total checks;
  - mandate helpers (`mandateScores`, `mandateShareForParties`, `mandateShareForCandidate`, `sortResultsByMandate`), a 300-seat sitting parliament, `normalizeGameState` round-trip (including tier fields, legacy saves without tiers, and rejection of inconsistent party/group/tier totals), and the Atlas model (national list threshold 3, 300 seats / 151 majority, 13 regions, local-vote-leader mode noun, national group seats mirrored on districts, Constituency/State list tier columns).
- Before handing off run: `npm run validate:data`, `node scripts/verify-greece-districts.mjs`, `npm run verify`, `npm run typecheck`, `npm run build`. No `package.json`, version/changelog or shared README/doc edits were made in this branch; the lead wires the verifier into `verify:districts` and updates shared lists/docs.

## Limitations checklist

- **National party allocation plus party-level State-list split.** Article 99 party totals and the party-level 15-seat State-list tier of Article 100(1)–(3) are modelled; Article 100(4)–(8)'s geographic distribution of the 285 constituency seats, local quota/remainder reconciliation, distinct State-list candidate rosters and preference crosses are not. Constituency polygons show local party strengths and do not elect separate constituency MPs.
- **Coalition bonus test not modelled.** Lists are treated as single parties; the coalition-average rule and Areios Pagos recognition are omitted. The game has no pre-election coalition lists or member-party structure to apply the average test to; post-election bargaining happens after seats are awarded.
- **Administrative geometry, not official electoral boundaries.** 324 distinct 2010 ADM3 municipalities are dissolved by statutory membership; current 332 municipalities include post-2010 splits that all remain in the same constituency. `mapKind` is `admin`; small islands/islets below the simplification threshold are dropped and Oraiokastro's duplicated polygon is merged.
- **Mount Athos is omitted** from the district polygons because it is not part of any electoral constituency.
- **Weights are 2021 legal population**, not registered voters; the 285 seat table is PD 8/2023 (the latest published apportionment checked; no newer census decree exists as of December 2026).
- **Bloc profiles are a heuristic** from a secondary compilation of June 2023 constituency percentages (valid-vote total 0.34% below the certified national count), omit minor lists and are mapped through the fixed matrix above to synthetic game blocs; they are not official demographic/survey data and their national average differs from the game's generic Greek bloc weights.
- **Law timing:** Law 5285/2026's overseas constituency and 12-seat State list do not apply to 2027; December 2026 reform proposals are not law. Re-check the Gazette before the next election in case a 200-vote law changes the threshold or bonus.
