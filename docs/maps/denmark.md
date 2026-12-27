# Denmark Folketing map

The bundled `DENMARK` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Folketing** elected on **24 March 2026**: **175 seats elected in Denmark** — **135 constituency seats** (*kredsmandater*) across **10 storkredse** plus **40 leveling seats** (*tillægsmandater*). Greenland and the Faroe Islands each elect two members under separate laws and are excluded from the 175-seat allocation and from this map. The map is built by [`scripts/build-denmark-district-data.py`](../../scripts/build-denmark-district-data.py) and checked by [`scripts/verify-denmark-districts.mjs`](../../scripts/verify-denmark-districts.mjs).

## Current election and government (checked 27 December 2026)

A **2026 general election did take place**: the snap election was called by Prime Minister Mette Frederiksen on 26 February 2026 and held on **24 March 2026** (before the 30 October 2026 deadline). Turnout was **83.99%** of **4,303,429** registered voters; **3,614,272** votes were cast, including **3,567,625** valid votes (`3,565,189` for the 12 seated parties and `2,436` for independent candidates). The 12 parties all won seats. On **3 June 2026** the King appointed the four-party minority government **Regeringen Mette Frederiksen III** — Social Democrats (A), Green Left/SF (F), Moderates (M) and Social Liberals (B) — holding 82 of the 179 seats including Greenland and the Faroe Islands, supported by the Red-Green Alliance (Ø) and The Alternative (Å) on a confidence-and-supply basis. Mette Frederiksen remains Prime Minister; King Frederik X remains head of state.

The bundled 12-party roster and current leaders (checked 27 December 2026, Folketinget, party pages and Lex):

| Code | Party | Leader | Colour |
| --- | --- | --- | --- |
| A | Social Democrats (*Socialdemokratiet*) | Mette Frederiksen | `#dc2626` |
| B | Social Liberals (*Radikale Venstre*) | Martin Lidegaard (political leader; organisational *landsforperson* Anne Heeager) | `#c026d3` |
| C | Conservatives (*Det Konservative Folkeparti*) | Mona Juul | `#15803d` |
| F | Socialist People's Party (SF) | Pia Olsen Dyhr | `#e11d48` |
| H | Citizens' Party (*Borgernes Parti*) | Lars Boje Mathiesen | `#64748b` |
| I | Liberal Alliance | Alex Vanopslagh | `#0ea5e9` |
| M | Moderates (*Moderaterne*) | Lars Løkke Rasmussen | `#9333ea` |
| O | Danish People's Party (*Dansk Folkeparti*) | Morten Messerschmidt | `#ca8a04` |
| V | Venstre | Troels Lund Poulsen | `#2563eb` |
| Æ | Denmark Democrats (*Danmarksdemokraterne*) | Inger Støjberg | `#0f766e` |
| Ø | Red-Green Alliance (*Enhedslisten*) | Pelle Dragsted (political spokesperson; collective leadership) | `#7f1d1d` |
| Å | The Alternative (*Alternativet*) | Franciska Rosenkilde | `#65a30d` |

Sources: [Danmarks Statistik — Folketingsvalg 24 March 2026](https://www.dst.dk/valg/Valg2546527/valgopg/valgopgHL.htm); [Danmarks Statistik official report PDF](https://dst.dk/Valg/Valg2546527/other/SE_Folketingsvalg%202026.pdf); [Sundheds- og Kirkeministeriet result summary](https://www.ism.dk/nyheder/2026/april/resultat-folketingsvalget-2026); [Statsministeriet — Regeringen Mette Frederiksen III](https://stm.dk/regeringen/regeringer-siden-1848/regeringen-mette-frederiksen-iii); [Folketinget — Who is who](https://www.ft.dk/da/folkestyret/folketinget/hvem-er-hvad-i-folketinget); [Radikale Venstre — Martin Lidegaard](https://www.radikale.dk/partiet/mennesker/martin-lidegaard); [Folketinget — political parties](https://www.thedanishparliament.dk/political-parties); [Lex — Folketingsvalget 2026](https://lex.dk/folketingsvalg_2026). Party platforms/colours are curated game approximations, not official party manifestos.

## Electoral rules in force (checked 27 December 2026)

Sources: [Folketingsvalgloven, LBK nr 805 af 11 September 2026](https://www.retsinformation.dk/eli/lta/2026/805) (in particular §§ 10 and 76–79); [Bekendtgørelse nr. 526 af 22 May 2025 om fordeling af kreds- og tillægsmandater ved folketingsvalg](https://www.retsinformation.dk/eli/lta/2025/526) (in force 1 June 2025); Danmarks Statistik's [official 2026 report](https://dst.dk/Valg/Valg2546527/other/SE_Folketingsvalg%202026.pdf); and the [Folketing (Parliamentary) Elections Act consolidated English text](https://www.elections.im.dk/parliament-elections/folketing-parliamentary-elections-act).

- **Chamber:** 179 members in law: **175 elected in Denmark** (135 constituency + 40 leveling seats) plus **2 in Greenland** and **2 in the Faroe Islands** under separate electoral laws. This map and game mode model the **175 Danish seats only**; a majority is **88**.
- **Storkredse and landsdele:** Denmark is divided into three landsdele — Hovedstaden (4 storkredse), Sjælland-Syddanmark (3) and Midtjylland-Nordjylland (3) — and 10 storkredse, subdivided into 92 nomination districts (*opstillingskredse*).
- **Apportionment of constituency seats:** under § 10 and Bekendtgørelse 526/2025, seats are reapportioned every five years from the sum of **population (1 January 2025) + registered voters at the last general election (1 November 2022) + 20 × area in km²**, using the largest-remainder method: first 175 seats across the 3 landsdele, then 135 constituency seats across the landsdele and then across storkredse within each landsdel. **Bornholm is guaranteed at least 2 constituency seats** (§ 10(4)); if the formula gives it fewer, Bornholm receives 2 and the other 133 seats are redistributed among the other storkredse. The 2026 apportionment is København 17, Københavns Omegn 11, Nordsjælland 10, Bornholm 2, Sjælland 20, Fyn 12, Sydjylland 17, Østjylland 19, Vestjylland 13 and Nordjylland 14 (**135**), with regional leveling-seat totals Hovedstaden 12, Sjælland-Syddanmark 14 and Midtjylland-Nordjylland 14 (**40**).
- **Constituency seats:** allocated inside each storkreds by **D'Hondt** (§ 76: party votes divided by 1, 2, 3, …; highest quotients win), with no threshold.
- **Qualification for leveling seats:** a party qualifies if it (1) wins at least one constituency seat, or (2) in at least two of the three landsdele receives at least the average number of valid votes cast per constituency seat in that landsdel, or (3) wins at least **2% of valid votes nationwide** (§ 77(1)). The engine implements the 2% threshold and constituency-seat qualification; the regional-average route is documented as unmodelled (it has not decided a seat in modern elections and every 2026 party cleared 2%).
- **National allocation:** all **175 seats** are shared among qualifying parties by **Hare quota / largest remainder** (§ 77(2)): total qualifying party votes divided by 175 (minus any constituency seats won by independents) gives the quota; each party's votes divided by the quota give its entitlement, with the largest fractional remainders receiving the remaining seats. A party's leveling seats are its entitlement minus its constituency seats. If a party wins more constituency seats than its entitlement (overhang), it keeps them, is excluded, and the remaining seats are recalculated among the other qualifying parties (§ 77(4)–(5)). There was no overhang in 2026.
- **Placement of leveling seats:** each party's leveling seats go first to the three landsdele by **Sainte-Laguë** with divisors 1, 3, 5, 7, … (§ 78), skipping as many largest quotients as the party's constituency seats in each landsdel and respecting the fixed regional totals 12/14/14. They are then placed within the landsdel's storkredse by **Danish divisors 1, 4, 7, 10, …** (§ 79), again skipping as many largest quotients as the party's constituency seats in each storkreds. Ties are drawn by lot in law; the game uses deterministic votes-then-party-ID order.

The engine implements these rules in [`allocateLevelingDistrictPrSeats`](../../src/lib/electoralSystems.ts) through the extended `CountryDistricts.leveling` configuration: group-level `allocation: "d-hondt"` for constituency seats, `nationalAllocation: "hare-largest-remainder"`, `constituencyWinQualifies: true`, `overhang: "exclude-overhang"`, `placement: "danish-regions"` and a `regions` array holding the three landsdele with their fixed leveling-seat totals. The verifier reproduces the official 24 March 2026 final result **exactly**: all 175 seats and every storkreds–party constituency and leveling seat count.

## Apportionment, weights and 2026 result

Reference data: [`scripts/data/denmark-storkredse-2026.json`](../../scripts/data/denmark-storkredse-2026.json) holds the 2025 apportionment inputs (population at 1 January 2025, voters at 1 November 2022 and `areaFactor20` = 20 × km² from Bekendtgørelse 526/2025), the 24 March 2026 registered-voter counts and party votes by storkreds, official constituency/leveling/total seats by storkreds and party, the 98-municipality-to-storkreds mapping and the bloc heuristic matrix. Party-level and storkreds-level figures were cross-checked against [Danmarks Statistik](https://www.dst.dk/valg/Valg2546527/valgopg/valgopgHL.htm) totals, [ValgTal's FV26 results](https://valgtal.dk/historisk-fv/fv26/resultater) and [mandater.dk's FV26 calculation](https://mahf.dk/mandater/detaljerFV26.pdf).

| Storkreds | Landsdel | Population (1 Jan 2025) | Voters (1 Nov 2022) | 20 × area km² | Constituency seats | Registered voters (24 Mar 2026) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Københavns Storkreds | Hovedstaden | 831,423 | 549,748 | 3,680 | 17 | 555,730 |
| Københavns Omegns Storkreds | Hovedstaden | 582,097 | 371,085 | 6,846 | 11 | 376,921 |
| Nordsjællands Storkreds | Hovedstaden | 478,217 | 341,544 | 28,984 | 10 | 346,650 |
| Bornholms Storkreds | Hovedstaden | 39,056 | 30,825 | 11,770 | 2 | 29,876 |
| Sjællands Storkreds | Sjælland-Syddanmark | 854,902 | 634,513 | 144,540 | 20 | 638,930 |
| Fyns Storkreds | Sjælland-Syddanmark | 507,349 | 378,832 | 69,626 | 12 | 380,905 |
| Sydjyllands Storkreds | Sjælland-Syddanmark | 733,123 | 526,547 | 175,700 | 17 | 521,844 |
| Østjyllands Storkreds | Midtjylland-Nordjylland | 843,449 | 602,870 | 99,846 | 19 | 618,682 |
| Vestjyllands Storkreds | Midtjylland-Nordjylland | 530,350 | 385,528 | 160,406 | 13 | 387,293 |
| Nordjyllands Storkreds | Midtjylland-Nordjylland | 592,768 | 447,556 | 157,684 | 14 | 446,598 |
| **Total** | | **5,992,734** | **4,269,048** | **859,082** | **135** | **4,303,429** |

The map's district `weight` is the official **24 March 2026 registered-voter count** (4,303,429 total), the latest official electorate at the time of writing. The apportionment inputs above are separate: they are the statutory inputs that reproduce the 135-seat distribution. The next five-year reapportionment will follow the population figure due after 2030.

### Official 24 March 2026 result (Denmark's 175 seats)

| Code | Party | Votes | Share | Constituency seats | Leveling seats | Total |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| A | Social Democrats | 779,252 | 21.8% | 37 | 1 | 38 |
| B | Social Liberals | 207,442 | 5.8% | 5 | 5 | 10 |
| C | Conservatives | 270,749 | 7.6% | 11 | 2 | 13 |
| F | Socialist People's Party (SF) | 413,306 | 11.6% | 18 | 2 | 20 |
| H | Citizens' Party | 75,928 | 2.1% | 0 | 4 | 4 |
| I | Liberal Alliance | 334,421 | 9.4% | 12 | 4 | 16 |
| M | Moderates | 274,775 | 7.7% | 10 | 4 | 14 |
| O | Danish People's Party | 324,518 | 9.1% | 12 | 4 | 16 |
| V | Venstre | 361,689 | 10.1% | 15 | 3 | 18 |
| Æ | Denmark Democrats | 205,302 | 5.8% | 7 | 3 | 10 |
| Ø | Red-Green Alliance | 226,037 | 6.3% | 7 | 4 | 11 |
| Å | The Alternative | 91,770 | 2.6% | 1 | 4 | 5 |
| — | Independents | 2,436 | 0.1% | 0 | 0 | 0 |
| **Total** | | **3,567,625** | **100%** | **135** | **40** | **175** |

The Hare quota for 2026 was `3,565,189 / 175 = 20,372.51` votes per seat. Floors gave 170 seats; the five remainder seats went to O (.93), V (.75), H (.73), Å (.50) and M (.49). Regional leveling placement was Hovedstaden 12, Sjælland-Syddanmark 14 and Midtjylland-Nordjylland 14; the verifier checks every storkreds–party seat cell (for example København elected 17 constituency + 3 leveling seats = 20, Bornholm 2 + 0 = 2, Sjælland 20 + 6 = 26 and Nordjylland 14 + 5 = 19).

## Geometry and provenance

- **Source:** geoBoundaries `DNK ADM2` simplified GeoJSON (98 municipalities, 2018 boundary year, **Public Domain**, Wikimedia Commons), cached at `/tmp/opencode/geo/denmark/dnk-adm2-simplified.geojson` (not committed). Metadata: `https://www.geoboundaries.org/api/current/gbOpen/DNK/ADM2/`; source page `https://commons.wikimedia.org/wiki/File:Map_DK.svg`.
- **Dissolve:** all 98 municipality features are matched to the 10 storkredse using the committed municipality-to-storkreds table (98 entries, each used once). geoBoundaries calls Københavns Kommune `Copenhagen`; all other names match. The 10 storkredse are unions of whole municipalities: København, Frederiksberg, Tårnby and Dragør form Københavns Storkreds; the 13 municipalities around Copenhagen form Københavns Omegns Storkreds; 11 form Nordsjællands; Bornholm is its own; 17 form Sjællands; 10 form Fyns; 12 form Sydjyllands; 10 form Østjyllands; 9 form Vestjyllands; and 11 form Nordjyllands.
- **Projection:** north-up equirectangular at Denmark's mid-latitude (`x = lon × cos(mid_lat)`, `y = −lat`), fitted into a 1000 × 700 SVG viewBox with 16-unit padding, simplified at 0.34 px with ring areas below 0.5 px² dropped (largest part always kept). All islands remain in the single main panel; Bornholm sits to the east and south-east, and no inset is needed. Total path length is about 51k characters.
- **`mapKind: "admin"`:** the 10 storkredse are dissolved administrative-municipality polygons, not an official boundary file from Klimadatastyrelsen/DAGI. Boundaries are simplified approximations; the source note, `mapNote` and Atlas caption say so.

## Local bloc profiles (heuristic)

Each storkreds has a five-bloc share map summing to 1, derived from the official 24 March 2026 storkreds party votes with this documented mapping (no minor-party votes were omitted in 2026; mapped shares are renormalised per storkreds):

| Official 2026 party | Game bloc weights |
| --- | --- |
| Social Democrats (A) | `welfare_nationalists` 0.75, `provincial_pragmatists` 0.25 |
| Social Liberals (B) | `green_progressives` 0.65, `market_liberals` 0.35 |
| Conservatives (C) | `market_liberals` 0.55, `national_conservatives` 0.45 |
| Socialist People's Party (F) | `green_progressives` 1.0 |
| Citizens' Party (H) | `national_conservatives` 0.75, `welfare_nationalists` 0.25 |
| Liberal Alliance (I) | `market_liberals` 1.0 |
| Moderates (M) | `market_liberals` 0.45, `provincial_pragmatists` 0.35, `welfare_nationalists` 0.20 |
| Danish People's Party (O) | `welfare_nationalists` 0.55, `national_conservatives` 0.45 |
| Venstre (V) | `market_liberals` 0.45, `provincial_pragmatists` 0.35, `national_conservatives` 0.20 |
| Denmark Democrats (Æ) | `provincial_pragmatists` 0.40, `national_conservatives` 0.40, `welfare_nationalists` 0.20 |
| Red-Green Alliance (Ø) | `green_progressives` 1.0 |
| The Alternative (Å) | `green_progressives` 1.0 |

These are game blocs averaged across the 12 parties, not official demographics or a forecast. The resulting party-vote-weighted national mix (welfare 24.6%, green 24.3%, market 23.6%, national-conservative 13.4%, provincial 14.0%) was used to set the country model's five bloc weights to 0.25 / 0.24 / 0.24 / 0.13 / 0.14. The geography reflects the 2026 election: `green_progressives` is strongest in København (44.5%) and Østjylland (27.3%) and weakest in Sydjylland (14.6%); `welfare_nationalists` is strongest in Bornholm (31.1%) and Nordjylland (28.7%); `market_liberals` peaks in Nordsjælland (27.9%), and `national_conservatives` in Vestjylland (17.2%) and Sydjylland (16.2%). The game does not reproduce the real 2026 party result because it uses its own behavioural voting model and party platforms.

## Limitations and approximations

- **Greenland and the Faroe Islands excluded.** Their 2 + 2 seats sit outside the 175 Danish seats and outside this map; the game chamber is 175 with an 88-seat majority rather than the 179-seat real Folketing. Greenlandic and Faroese parties are not modelled.
- **Party-level model, not candidate selection.** The game assigns seats to parties only. Personal votes (which decide which candidates are elected in Denmark), flexible lists, list alliances (*forbund*), sideordnede kandidater, nomination-district sub-allocation, substitute lists and independent candidates (2,436 valid votes in 2026) are not modelled.
- **Regional-average qualification unmodelled.** The § 77(1)(2) alternative for parties below 2% (meeting the regional votes-per-constituency-seat average in two landsdele) is not implemented; only the 2% national threshold and the constituency-win route are. It did not affect 2026 (all 12 parties cleared 2%).
- **Overhang edge cases.** The engine's `exclude-overhang` recalculation follows § 77(4)–(5); repeated rounds are handled iteratively, but the double-overhang wording of § 77(5) is an edge case not exercised by the 2026 result. Ties use deterministic votes-then-party-ID order rather than drawing lots.
- **Hare quota denominator.** Following § 77(2), the quota uses qualifying parties' national votes only; votes for non-qualifying parties and independents are outside the game's party-only calculation. The 2026 verifier fixture includes only the 12 seated parties (3,565,189 votes), matching the official quota 20,372.51.
- **No leveling-seat allocation to one landsdel or storkreds is faked.** Placement reproduces §§ 78–79 exactly against the official 2026 result; the `regions` metadata is stored in `leveling.regions`. Future § 10 reapportionment after 2030 could change both storkreds seats and the regional 12/14/14 split; regenerate from the next bekendtgørelse.
- **Weights versus statutory apportionment inputs.** District `weight` is the latest registered-voter count (24 March 2026, 4,303,429). The 2025 apportionment formula uses population (1 January 2025), 2022 voters and 20 × area; those inputs are stored in the reference snapshot and independently verified. They are not interchangeable.
- **Geometry approximation.** Storkredse are administrative municipality unions from geoBoundaries DNK ADM2 (2018, Public Domain) simplified for display, not official DAGI/Klimadatastyrelsen electoral boundaries; small islands and coastal detail are simplified. `mapKind` is `"admin"`.
- **Leaders and parties as of 27 December 2026.** The roster lists all 12 parties elected on 24 March 2026 with their current leaders. Enhedslisten has collective leadership; its game entry uses political spokesperson Pelle Dragsted. Radikale Venstre's political leader is Martin Lidegaard; its organisational *landsforperson* is Anne Heeager. Future leadership or party changes require a data refresh.
- **Game platforms and blocs.** The 7-axis party platforms, colours, places and five-bloc-to-country weights are curated approximations for gameplay, not official policy positions or polling. The country retains its five existing blocs and `leaderNameWeights` (Danish 0.95 / Arabic 0.05), with an expanded Danish name pool. Party-name lexicon entries are unchanged.

## Regeneration and verification

```bash
python3 scripts/build-denmark-district-data.py
node scripts/verify-denmark-districts.mjs
npm run validate:data
npm run typecheck
npm run build
npm run verify
```

The builder replaces only `countries.DENMARK`, preserves every other country and top-level field, and writes `src/data/districts.json` atomically. Downloads are cached under `/tmp/opencode/geo/denmark/` and not committed; `scripts/data/denmark-storkredse-2026.json` is the committed reference table. The verifier checks the 10 storkredse, 135 constituency + 40 leveling seats, the 2025 apportionment formula and Bornholm guarantee, 2026 registered-voter weights, bloc derivation and national weights, map orientation and bounds, D'Hondt constituency seats, the 2% threshold boundary (exact 2.00% in, 1.99% out), constituency-win qualification, overhang recalculation, Hare largest remainder and Danish region/storkreds placement, the official 2026 result cell by cell, zero-vote handling, mandate helpers (majority 88), Atlas model and reveal plan, save normalization/rejection, the 12-party roster/leaders, places and names.
