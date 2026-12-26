# Malta House of Representatives map

The bundled `MALTA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the Maltese House of Representatives (*Il-Kamra tad-Deputati*) as **13 electoral divisions returning 5 members each = 65 statutory seats**. The statutory chamber is elected by **single transferable vote (STV)** with a Droop quota; this page records the current law checked on 26 December 2026, the map provenance, the game approximation and its limitations.

## Current electoral law (checked 26 December 2026)

- **Divisions and statutory size.** Constitution of Malta article 56(1) prescribes proportional representation by single transferable vote in an odd number of electoral divisions (between 9 and 15). Article 52(1) requires an odd number of members divisible by the number of divisions, elected in equal proportions from each division, each returning 5–7 members. The General Elections Act (Cap. 354) article 17 fixes **13 electoral divisions returning 5 members each** and the House at **65 members**. Article 18 states that members are elected by proportional representation, each voter having one transferable vote.
- **Counting rule.** STV with a **Droop quota**; the Electoral Commission's counting process uses successive counts, surplus transfers and elimination of the lowest candidate. Voters rank candidates (and may cross party lines). Candidates may contest more than one division; if elected in two, they choose one and a casual election fills the vacancy.
- **Division boundaries.** Set under Constitution article 61. The current 13 divisions and their locality composition are published by the [Electoral Commission of Malta](https://electoral.gov.mt/ElectoralDivisions); the boundaries were last amended by a Government Gazette notice on **22 July 2025**. Five local councils are split between divisions at street level: **Birkirkara** (Districts 1/8), **Fgura** (2/4), **Marsaskala** (2/3), **Naxxar** (8/10) and **Pietà** (1/9).
- **Article 52 proportionality correction.** Where only two parties elect members (or where a party wins more than 50% of all valid first-count votes while another party also elects members), additional seats are awarded to bring the two parties' seat shares in line with their national first-count vote shares and, where relevant, to ensure the absolute-majority party has a majority of seats. The calculation is set out in the General Elections (Sorting of Ballot Papers, Casual Elections and Co-opting) Regulations 1991 (Thirteenth Schedule and Annex to the General Elections Act). **The constitutional text contains no fixed four-seat cap.** Four seats were awarded in 2008 and 2013; two seats were awarded in 2017, 2022 and 2026. Top-up seats go to unelected candidates of the credited party with the highest or next-highest votes at the last count, regardless of division. The mechanism is dormant if three or more parties elect members and none has an absolute first-count majority.
- **Article 52A gender corrective mechanism.** Added by **Act No. XX of 2021** (approved 27 March 2021, in force **20 April 2021**). If a general election is contested by two or more parties and only two parties elect members (or the equivalent article 52 result occurs) and the under-represented sex is **less than 40%** of all MPs (including casual elections), the House increases by **not more than 12 members of the under-represented sex**. The Annex to the Thirteenth Schedule applies the equation `A + x = 0.40(B + x)`, rounds `x` down to the **nearest even integer** so the additional seats split equally between the majority and minority parties, and caps the total at 12 and at 40% of the enlarged House. Candidates are chosen first by highest last-count votes among unelected candidates of the credited party, then by percentage quota against their district quota, then by co-option. It is **not** a general quota for third parties or independents.
- **2022 and 2026 application.** In **2022** the 65 division seats plus 2 Article 52 seats gave 67 elected members; the gender mechanism added 12 women (6 per party), producing a **79-member** House (PL 44, PN 35; majority 40). In the **30 May 2026** snap election, the 65 division seats plus 2 Article 52 seats to the PN gave 67 elected members; after casual elections women were 15 of 67 (22.4%), so the full 12 Article 52A seats were activated (6 PL, 6 PN). The final House was **79 members**: PL 42, PN 37 (majority 40), with 27 women (34.2%, still below 40% because of the 12-seat cap). The official 31 May 2026 first-count total was 306,036 valid votes from **356,832 registered voters**: Labour 158,444 (51.77%), Nationalist 136,723 (44.68%), Momentum 4,700 (1.54%), AD+PD 3,996 (1.31%), Aħwa Maltin 1,845 (0.60%), Imperium Europa 167 (0.05%) and independents 161 (0.05%).

### Sources

- Constitution of Malta, arts 52, 52A, 56 (consolidated text, `legislation.mt/eli/const/eng/pdf`, including Act XX of 2021).
- General Elections Act (Cap. 354), arts 17–18 and Thirteenth Schedule / Annex (formula and examples for articles 52 and 52A), `legislation.mt/eli/cap/354/eng/pdf`.
- Electoral Commission of Malta, [Electoral Divisions](https://electoral.gov.mt/ElectoralDivisions) (13 districts and locality lists; Gazette notice 22 July 2025) and press releases: 2026 turnout/registered voters by district (31 May 2026), first-count result (31 May 2026) and additional seats under Article 52A (16 June 2026).
- IPU Parline and ODIHR reports for the 2022 and 2026 elections (House size and composition after corrective seats).

## Map geometry and provenance

- **Source:** [geoBoundaries MLT ADM1](https://www.geoboundaries.org/api/current/gbOpen/MLT/ADM1/) (2022 local-council layer, 68 features, source `geoBoundaries, d-maps.com`). The layer metadata records **Public Domain** for MLT ADM1; geoBoundaries project data is CC BY 4.0. The download is cached at `/tmp/opencode/geo/malta/geoBoundaries-MLT-ADM1_simplified.geojson` and is not committed.
- **Derivation:** `scripts/build-malta-district-data.py` dissolves the 68 local councils into the 13 electoral divisions using the Electoral Commission's locality list. Each of the five street-level split councils is assigned **whole** to its majority division: Birkirkara → District 8, Fgura → District 4, Marsaskala → District 3, Naxxar → District 8, Pietà → District 9. The map therefore approximates electoral boundaries with administrative boundaries; `mapKind` is **`admin`**, not `official`.
- **Projection:** equirectangular at Malta's mid-latitude, longitude scaled by cos(latitude), latitude negated so north is up, fitted to the shared `1000 × 700` SVG canvas, simplified at 0.45 SVG units. Gozo (District 13) is the north-west island; labels are representative points of the largest polygon part.
- **Division weights:** official registered voters at the **30 May 2026** general election (sum **356,832**), from the Electoral Commission's district turnout table:

| Division | Registered voters | Local councils in the map (split councils marked *) |
| --- | ---: | --- |
| 1 | 26,834 | Valletta, Floriana, Ħamrun, Marsa, Santa Venera |
| 2 | 27,347 | Birgu, Isla, Bormla, Żabbar, Kalkara, Xgħajra |
| 3 | 27,903 | Żejtun, Għaxaq, Marsaskala*, Marsaxlokk |
| 4 | 26,438 | Fgura*, Gudja, Paola, Santa Luċija, Tarxien |
| 5 | 27,353 | Birżebbuġa, Mqabba, Kirkop, Qrendi, Safi, Żurrieq |
| 6 | 26,779 | Qormi, Siġġiewi, Luqa |
| 7 | 26,511 | Mdina, Żebbuġ, Dingli, Mtarfa, Rabat |
| 8 | 27,882 | Balzan, Birkirkara*, Iklin, Lija, Naxxar* |
| 9 | 27,264 | Għargħur, Msida, Pietà*, San Ġwann, Swieqi, Ta' Xbiex |
| 10 | 27,658 | Gżira, Pembroke, San Ġiljan, Sliema |
| 11 | 26,687 | Attard, Mosta |
| 12 | 26,334 | Mġarr, Mellieħa, San Pawl il-Baħar |
| 13 | 31,842 | 14 Gozo local councils (Rabat, Fontana, Għajnsielem, Għarb, Għasri, Kerċem, Munxar, Nadur, Qala, San Lawrenz, Sannat, Xagħra, Xewkija, Żebbuġ) |

- **Local bloc profiles:** the official 2026 first-count votes by division (Labour, Nationalist and all minor lists/independents) are mapped onto the five game blocs by the documented heuristic in the builder (`labour_working_class`, `nationalist_traditionalists`, `urban_professionals`, `liberal_reformers`, `parish_traditionalists`), with small published adjustments for the Sliema/St Julian's coastal professional belt (District 10) and Gozo (District 13). They are calibrated game profiles, not survey data or an official demographic breakdown.

## Game system and limitations

- **Mode and allocation:** `modes: ['district-pr', 'national-pr']`. In district mode, one single-division group per electoral division allocates **5 seats** using `allocation: "droop-largest-remainder"` with no threshold. The chamber is **65 seats** and **33** form a majority. The mode is labelled **House of Representatives — party-level STV approximation**.
- **Approximation, not exact STV.** The game holds party-level support, not ranked candidate ballots. The configured Droop quota/largest-remainder allocation on division first preferences is a party-level proxy for STV. Preference transfers, multiple candidates per party, surplus transfers, eliminations, casual elections and candidate-level ranking are **not** modelled. A concrete divergence from 2026: in Gozo (District 13) the official division count returned 3 PL and 2 PN before the PN's Article 52 top-up, while the party-level Droop proxy predicts 2 PL and 3 PN; nationally the 2026 official first-count fixture gives 35 PL / 30 PN under the proxy against 36 PL / 29 PN in the actual division results.
- **Corrective seats not modelled.** Article 52 proportionality top-ups and Article 52A gender seats are not simulated, so the game's chamber remains at the statutory 65 seats (majority 33), not the 79-member Houses of 2022 and 2026 (majority 40). Third parties are not barred from winning seats if they poll strongly enough locally, but with the 2026 shares they win none.
- **Weights and bloc profiles** are deterministic reference data from the 2026 election; the game uses them as local geography, not as a replay of the historical result.

## Regeneration and verification

```bash
python3 scripts/build-malta-district-data.py   # rebuilds countries.MALTA atomically, preserves all other countries
node scripts/verify-malta-districts.mjs        # deterministic country/map/allocation/Atlas/save checks
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder reads `scripts/data/malta-2026-election.json` and the cached geoBoundaries file; reference data includes official registered voters, 2026 first-count votes by division and the local-council assignment. The verifier checks the 13×5=65 configuration, official weights and vote totals, bloc sums/anchors, map orientation, mode copy (including disclosure of the approximation and unmodelled corrective seats), Droop allocation fixtures, mandate helpers, Atlas labels and save round-trip.
