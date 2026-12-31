# Finland Eduskunta electoral districts

Finland elects its 200-seat Parliament (Eduskunta) in **13 multi-member electoral districts** (*vaalipiirit*): 12 mainland districts and Åland. Each district allocates its apportioned seats by the **D’Hondt highest-averages method** with **no national or district vote threshold**; 101 seats form a majority. The next parliamentary election is scheduled for **18 April 2027**. This page records the law in force as of **26 December 2026**, the bundled geometry, weights, bloc-profile heuristic and regeneration steps.

## System and apportionment in force for 2027

- **Legal basis:** Vaalilaki (Election Act, 714/1998) section 5 divides the country into 13 electoral districts on the basis of the regions (*maakunnat*), with the exact municipality composition listed by Vaalit.fi (`Kuntien sijoittuminen vaalipiireihin 2027`, situation 1 January 2027). District boundaries did not change between 2022 and 2027; the last municipality moves were in 2021 (Heinävesi and Joroinen to Savo-Karjala, Iitti to Häme, Kuhmoinen to Pirkanmaa).
- **Apportionment:** For the 2027 election the Government confirmed the seat distribution by **Valtioneuvoston asetus 968/2026** (given 5 November 2026, in force 6 November 2026 – 30 April 2027; Ministry of Justice announcement 2 November 2026). The 199 mainland seats are divided among the 12 mainland districts in proportion to Finnish citizens residing there, while **Åland always elects one representative** (200 seats in total). The 2027 calculation uses the population situation on 31 October 2026. Compared with 2023, **Varsinais-Suomi gains one seat (17 → 18) and Häme loses one (14 → 13)**; all other districts are unchanged. The official table is embedded in the builder/verifier and in `scripts/data/finland-vaalipiirit-2027.json`.
- **Allocation method:** D’Hondt highest averages inside each district independently (Finland does not pool seats nationally). There is no legal threshold; even small parties can win a district seat where the district magnitude allows it. Åland’s single seat is allocated by the same highest-averages rule to the top list in Åland (with only one seat, the plurality list wins). The game models Åland as a single-seat `d-hondt` district group.
- **Why no 2027 results:** the election has not yet taken place (as of December 2026). Official 2023 district results are the most recent completed parliamentary results and are used only for the local bloc-profile heuristic.

### Official 2027 apportionment and weights

Weights are the official **2023 Eduskuntavaalit eligible-voter counts by electoral district** from the Ministry of Justice result service (`aoik_kokomaa.html`), total **4,540,437**. They are display/electorate weights, not the 31 October 2026 citizen counts used to compute the 2027 seat allocation; the seat counts themselves are fixed from decree 968/2026.

| Code | District | Official name | Seats 2027 | Seats 2023 | 2023 electors | Municipalities |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 01 | Helsinki | Helsingin vaalipiiri | 23 | 23 | 546,375 | 1 |
| 02 | Uusimaa | Uudenmaan vaalipiiri | 37 | 37 | 801,205 | 25 |
| 03 | Varsinais-Suomi | Varsinais-Suomen vaalipiiri | 18 | 17 | 398,903 | 27 |
| 04 | Satakunta | Satakunnan vaalipiiri | 8 | 8 | 176,653 | 16 |
| 05 | Åland | Ahvenanmaan maakunnan vaalipiiri | 1 | 1 | 28,236 | 16 |
| 06 | Häme | Hämeen vaalipiiri | 13 | 14 | 310,047 | 21 |
| 07 | Pirkanmaa | Pirkanmaan vaalipiiri | 20 | 20 | 437,155 | 23 |
| 08 | Southeast Finland | Kaakkois-Suomen vaalipiiri | 15 | 15 | 353,468 | 26 |
| 09 | Savo-Karelia | Savo-Karjalan vaalipiiri | 15 | 15 | 343,887 | 32 |
| 10 | Vaasa | Vaasan vaalipiiri | 16 | 16 | 365,027 | 40 |
| 11 | Central Finland | Keski-Suomen vaalipiiri | 10 | 10 | 226,335 | 22 |
| 12 | Oulu | Oulun vaalipiiri | 18 | 18 | 393,643 | 38 |
| 13 | Lapland | Lapin vaalipiiri | 6 | 6 | 159,503 | 21 |
| **Total** | | | **200** | **200** | **4,540,437** | **308** |

District geography follows the region structure except for two legal details: Helsinki is a separate district from the rest of Uusimaa, and three mainland electoral districts combine multiple regions: Häme = Kanta-Häme + Päijät-Häme; Southeast Finland = Kymenlaakso + South Karelia + South Savo; Savo-Karelia = North Savo + North Karelia. Vaasa combines Ostrobothnia, South Ostrobothnia and Central Ostrobothnia; Oulu combines North Ostrobothnia and Kainuu. The reference JSON lists all 308 municipalities by official code in each district.

## Map geometry and provenance

- **Source:** Statistics Finland open WFS `tilastointialueet` service, layers `tilastointialueet:kunta4500k_2026` (308 municipalities) and `tilastointialueet:vaalipiiri4500k_2026` (13 electoral districts), downloaded as GeoJSON in EPSG:3067 (ETRS-TM35FIN). These are Statistics Finland municipality-based statistical-unit boundaries generalized at 1:4,500,000 (CC BY 4.0). Exact WFS URL: `https://geo.stat.fi/geoserver/tilastointialueet/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=tilastointialueet:kunta4500k_2026&outputFormat=application/json` (and the same with `vaalipiiri4500k_2026`). Downloads are cached under `/tmp/opencode/geo/finland/` and are not committed.
- **Derivation:** [scripts/build-finland-district-data.py](../../scripts/build-finland-district-data.py) checks the 13-district / 200-seat apportionment, verifies that the official municipality composition covers all 308 municipalities exactly once, builds each district by dissolving its municipality polygons with `shapely.ops.unary_union`, and asserts that each dissolved union is identical (symmetric-difference area < 1e-6 of district area) to the corresponding Statistics Finland `vaalipiiri4500k_2026` feature. It then projects the EPSG:3067 metres north-up into the 1000 × 700 SVG viewBox (`x → x`, northing → `-y`, fit with 20-unit padding), simplifies geometry at 0.55 SVG units while preserving topology, keeps polygons at least 0.16 SVG square units (falling back to the largest part), and places each label at the representative point of the largest polygon. Åland is drawn at its true southwest location, not in an inset.
- **Honest map kind:** `mapKind: "admin"`. The district composition is legal, but the bundled polygons are Statistics Finland generalized municipality/statistical-area geometry rather than an official election-authority boundary file. No coastline/lake holes are preserved in the SVG paths, matching the other country maps. Total path length is about 20.8k characters.
- **Licence:** Creative Commons Attribution 4.0 International (Statistics Finland, https://stat.fi/fi/tietoa-meista/tutustu-tilastokeskukseen/lainsaadanto/kayttoehdot); official legal tables from Finlex and Vaalit.fi. Statistics Finland attribution: *Tilastokeskus / Statistics Finland*.

## District election mode

The `countries.FINLAND` entry in `src/data/districts.json` has:

- `modes: ["district-pr", "national-pr"]` — no FPTP mode.
- One group per district (13 groups), each with its own `districtIds` entry, `seats` from the 2027 table, and `allocation: "d-hondt"`. No per-group or national `threshold` is configured.
- `modeInfo["district-pr"]` label **Eduskunta — district D’Hondt**, description explaining the 13 vaalipiirit, 199 mainland seats + Åland’s 1, D’Hondt, no threshold and 101-seat majority, and summary `200 seats · 13 vaalipiirit · D’Hondt · no threshold · 2027 apportionment`.
- `ATLAS_UNIT_LABELS.FINLAND` in `src/lib/resultsAtlas.ts` uses **vaalipiiri / vaalipiirit** for the district unit.

## Local bloc profiles (documented approximation)

The game’s Finland roster now has eight parties (National Coalition, Social Democratic Party, Finns Party, Left Alliance, Centre, Greens, Swedish People’s Party and Christian Democrats) and `public/data/countries.json` defines five voter blocs. The local `blocs` in `districts.json` are therefore a **calibration heuristic**, not official survey or election data. They use the **official 2023 Eduskuntavaalit party votes by electoral district** from the Ministry of Justice result service (`tulospalvelu.vaalit.fi/EKV-2023/fi/vptulos_01.html` … `vptulos_13.html`), covering the nine parties that won seats nationally in 2023 plus Åland’s four local lists. Minor lists (Liberaalipuolue, Vapauden liitto, Piraattipuolue, etc.) are omitted and the mapped votes renormalised to 100% in each district; all five blocs remain positive in every district. The raw 2023 party votes and all 308 municipalities are stored in [scripts/data/finland-vaalipiirit-2027.json](../../scripts/data/finland-vaalipiirit-2027.json).

The fixed party-to-bloc weight matrix is:

| 2023 list | helsinki_progressives | security_first_conservatives | welfare_loyalists | rural_traditionalists | nordic_industrial_workers |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kokoomus (National Coalition) | 0.15 | 0.85 | — | — | — |
| SDP | — | — | 0.80 | — | 0.20 |
| Perussuomalaiset (Finns Party) | — | 0.50 | — | 0.50 | — |
| Keskusta (Centre) | — | — | 0.15 | 0.85 | — |
| Vihreät (Greens) | 0.80 | — | 0.20 | — | — |
| Vasemmistoliitto (Left Alliance) | 0.30 | — | 0.35 | — | 0.35 |
| RKP (Swedish People’s Party) | 0.25 | 0.35 | 0.15 | 0.25 | — |
| KD (Christian Democrats) | — | 0.55 | — | 0.45 | — |
| Liike Nyt (Movement Now) | 0.15 | 0.60 | — | 0.10 | 0.15 |
| Åland: För Åland | 0.12 | 0.20 | 0.10 | 0.50 | 0.08 |
| Åland: Hållbart Initiativ | 0.70 | 0.05 | 0.15 | 0.05 | 0.05 |
| Åland: Obunden Samling | 0.05 | 0.55 | 0.05 | 0.30 | 0.05 |
| Åland: Välfärd och jämlikhet | 0.10 | 0.05 | 0.60 | 0.05 | 0.20 |

Each mainland district’s profile is `normalise(Σ party_votes × weights)`, rounded to four decimals with the residual placed on the last bloc so the shares sum exactly to 1. Åland’s profile is built from its four local lists with the documented broad-orientation mapping above; the national game roster is not changed. The resulting profiles reflect real geography (for example Helsinki has the largest `helsinki_progressives` share and Åland the largest `rural_traditionalists` share) but do not reproduce the 2023 election result or predict 2027.

### Limitations

- **Not a historical replay or poll:** the party-to-bloc matrix is a game abstraction; the eight-party game roster simplifies smaller parties and its ideology axes do not exactly match Finland’s nine parliamentary parties, and Åland’s local party system is collapsed into the same five blocs.
- **2027 apportionment, 2023 weights/results:** seats follow decree 968/2026 for 18 April 2027, while weights are official 2023 electorate counts and local profiles use 2023 votes. No 2027 election result exists yet and none is claimed.
- **Simplified geometry:** generalized 1:4.5M Statistics Finland statistical boundaries, not official election-authority boundary lines; small islands and lake holes are omitted, so polygons are visual/display geometry only.
- **Party-level simulation:** like other district-PR countries, Finland uses the game’s projected district votes (bloc-derived support) and party lists; ballot-level candidate preference voting, electoral alliances (*vaaliliitot*), and Åland’s distinct party-list system are not modelled. There is no national threshold, as under Finnish law.
- **Municipal mergers:** boundaries and the 2027 composition are pinned to the 1 January 2027 municipality list (308 municipalities). Future mergers or a redistricting law would require updating the reference JSON and rebuilding. The 2027 election remains scheduled for 18 April 2027 as of December 2026; check Finlex/vaalit.fi for any later amendments.

## Presidential election mode

Finland also offers the standalone **Presidential election** campaign type (`PRESIDENTIAL_COUNTRIES` includes `FINLAND`, system `two-round`). The President of the Republic is directly elected by the national popular vote for a six-year term and may serve at most two consecutive terms. The game uses the generic two-round framework because Finnish law has no regional-spread qualification rule: a candidate who wins **strictly more than 50% of valid (approved) votes** in round one is elected President; otherwise the top two candidates advance to a second round two weeks later, where the candidate receiving more votes wins. If only one candidate is nominated, that person is elected without a ballot (not reachable in the game because withdrawals keep at least two candidates). The campaign is a standalone presidential contest — parliamentary seats are not used and it does not chain into a parliamentary term.

### Law and sources checked 26 December 2026

- **Constitution of Finland (731/1999; amendments up to 817/2018), Section 54:** the President is elected by direct vote for six years, must be a native-born Finnish citizen, and may be elected for a maximum of two consecutive terms. A candidate who receives more than half of the votes cast is elected; otherwise a new election is held between the two candidates who received the most votes, and the candidate receiving more votes in the new election is elected. Parties with at least one MP elected in the most recent parliamentary election, and groups of at least 20,000 eligible voters, may nominate a candidate. Section 55 puts the President in office on the first day of the calendar month following election. Sources: Finlex consolidated text <https://finlex.fi/fi/laki/ajantasa/1999/19990731> and the Ministry of Justice English translation (dated 2026) <https://www.finlex.fi/api/media/statute-foreign-language-translation/1070874/mainPdf/main.pdf>.
- **Election Act (Vaalilaki 714/1998), Chapter 10 (series 127–141) and Section 2:** Section 127 (amended 21.5.2010/431) sets the first round on the **fourth Sunday of January** in the sixth year after the year the President last assumed office, and the second round on the **second Sunday after** the first round (two weeks later); it also covers an extraordinary election after death or permanent impediment. Section 128 allows nomination by a registered party with at least one MP from the latest parliamentary election or by a constituency association (*valitsijayhdistys*) of at least 20,000 eligible voters; each party or association may nominate one candidate, and candidates stand nationwide. Section 2 gives the vote to every Finnish citizen aged 18 by the first-round election day, resident in Finland or abroad. Sections 137–138 have the district electoral committees (*vaalipiirilautakunnat*) confirm district vote counts, with the **Helsinki electoral district committee** combining all districts into the national result; the Government declares a first-round majority winner, or the Ministry of Justice orders a second round. Consolidated text: <https://finlex.fi/fi/laki/ajantasa/1998/19980714>. The 2025 amendments (Act 375/2025 on candidate-list timing and Act 570/2025 on administrative authorities, the latter in force 1 January 2026) did not change the voting, majority or scheduling rules in Chapter 10.
- **Ministry of Justice / Vaalit.fi:** *General information* (direct vote, fourth Sunday of January, more than half of approved votes, second Sunday runoff, single candidate without election, office on the first day of the following month) <https://vaalit.fi/en/general-information-en>; *Eligibility and Nomination of Candidates* (party/20,000-voter nomination, nationwide candidates, Helsinki district committee) <https://vaalit.fi/en/eligibility-and-nomination-of-candidates3>; *Electoral Districts* in the presidential election (Finland is one nationwide constituency; votes are counted first by the 13 vaalipiirit, then Helsinki combines them) <https://vaalit.fi/vaalipiirit-presidentinvaalissa> and the English results page <https://vaalit.fi/en/election-results3>; *Presidential election* (next election **Sunday 27 January 2030**, possible second round **Sunday 10 February 2030**) <https://vaalit.fi/presidentinvaali> and <https://vaalit.fi/en/presidential-election>. The Office of the President confirms the fourth-Sunday/two-week runoff rule, 50% + 1 vote majority and tie-by-lot <https://www.presidentti.fi/en/presidency/election-of-the-president>.
- **2024 precedent and blank-ballot caveat:** the first round was held on 28 January 2024 and the second round on 11 February 2024; Alexander Stubb won the runoff with 51.6% (1,575,444 votes) against Pekka Haavisto's 48.4% (1,476,634). Statistics Finland reports 9,095 rejected votes in round one and 20,389 in round two, with an empty ballot paper among the rejection grounds (24.3% of round-two rejected votes). Vaalit.fi describes the majority as more than half of **approved** votes cast, so blank and rejected ballots are outside the majority base. The game models vote shares among valid votes for candidates and does not separately model blank or rejected ballots. Sources: <https://vaalit.fi/-/1410853/presidentinvaalin-vahvistettu-tulos-nyt-verkossa>, <https://stat.fi/en/publication/cln47u3jbdtqc0bvzmtp7uw1u>, and <https://tulospalvelu.vaalit.fi/TPV-2024_1/en/ehdtulos_kokomaa.html>.

### Setup, stage, results and units

- **Setup and copy:** choose Finland → **Presidential election** → choose a candidate. The summary is *Two-round national vote*. Finland-specific copy explains that voters choose one candidate in a single nationwide constituency, that more than 50% of valid (approved) votes wins round one, that the top two meet two weeks later, that elections are held every six years on the fourth Sunday of January, that the president is head of state and directs foreign policy with the government while the prime minister leads the government, and that the 13 vaalipiirit are reporting/projection units rather than an electoral college. The candidate explainer also notes the real nomination routes (a parliamentary party or a constituency association of at least 20,000 eligible voters). The party leader stands as the candidate in the game.
- **Map/projection config:** `countries.FINLAND` sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "vaalipiiri", many: "vaalipiirit" }`; `scripts/build-finland-district-data.py` writes and asserts those fields so rebuilds preserve them. Each of the 13 district paths is its own presidential unit keyed by district id and labelled with the district display name (Helsinki, Uusimaa, … Åland). `presidentialRegionWeights('FINLAND')` uses the bundled official 2023 Eduskunta eligible-voter weights (total 4,540,437; Helsinki 546,375; Åland 28,236).
- **Campaign and results:** the Campaign Desk shows the national first-round race, the 50% threshold, the top-two runoff pairing and a live **Vaalipiiri projection** map/list over all 13 vaalipiirit. The final poll either elects a strictly-over-50% winner or simulates the runoff from the actual electorate's preferences between the two finalists (no separate second-round campaign). The results screen uses person-first tables, a 13-unit map and selector, closest/most-one-sided unit and per-candidate highlights, and a **13-step Declaration Night** reveal. The generic presidential withdrawal framework (5% threshold, pressure, withdrawal and optional endorsement, player withdrawal) applies because Finland is a supported presidential country. Saves preserve the 13-vaalipiiri breakdowns and force `system: "two-round"`; legacy Finland presidential saves without a system default to `two-round`.

### Presidential limitations

- **Party leaders as candidates; no 2024 replay.** The game uses its eight-party roster and each party leader as the presidential candidate, not the nine-candidate 2024 field or independents/constituency associations. The 20,000-signature nomination route, native-born citizenship requirement, two-consecutive-term limit, candidate registration deadlines, campaign finance and the single-candidate automatic election are not modelled.
- **No separate second-round campaign.** Like France, Poland and Brazil, the runoff is resolved at the final first-round result from the actual electorate; there are no second-round polling weeks, events or policy announcements. The two-week gap exists in the law/copy, not as playable weeks.
- **13 vaalipiirit are a local analytical layer, not an electoral college.** The President is elected by the national popular vote. Official Finnish presidential results are counted by vaalipiiri before Helsinki combines them, so the game reuses the 13 Eduskunta districts for projection, map and reveal; district shares are projected from local game-bloc composition and the poll's per-bloc support, sum to 100%, and are population-weighted back to the national shares. They are not official presidential results or new polling, and the game does not model the district electoral committees, advance/overseas voting arrangements, or the Helsinki consolidation procedure.
- **Weights and blocs are parliamentary proxies.** Projection weights are the bundled 2023 Eduskunta eligible-voter counts, not the 2024 presidential district electorates (4,546,041 nationally) or the future 2030 register; local profiles remain the documented 2023 parliamentary vote-to-bloc heuristic. Åland and the mainland use the same game blocs.
- **No presidential powers or linkage.** The mode only explains the president's role; it does not model presidential powers, foreign-policy/cohabitation mechanics, cabinets tied to a presidential term, or a parliamentary election following the presidential race. Second-round exact-tie drawing of lots is replaced by the shared deterministic vote/candidate-id ordering.

## Regeneration and verification

From the repository root:

```bash
python3 scripts/build-finland-district-data.py
node scripts/verify-finland-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The builder replaces only `countries.FINLAND` in `src/data/districts.json` and writes atomically (temporary file then rename), preserving every other country and top-level field. The deterministic verifier checks 13 districts/13 single-district D’Hondt groups, the official 2027 seat table (total 200, majority 101), official 2023 elector weights, bloc IDs/sums/geography patterns, mode labels/copy and unit words, source/licence attribution, north-up/west-left orientation, D’Hondt per-district allocation against an independent reference, the no-threshold 2.9% fixture, Åland’s single-seat group, zero-vote guards, mandate helpers, Atlas output and save normalization round-trip/corruption rejection. It also checks the presidential mode: support/system/copy, `presidentialUnit`/labels, 13-district weights, projection sums and weighted national match, strict >50% first-round win, exact-50% and plurality runoff fixtures with transfers, 13 map units, 13-step Declaration Night reveal, live declared-share convergence and presidential save round-trip/legacy system default. The lead wires `verify-finland-districts.mjs` into `npm run verify` alongside the shared documentation indexes.
