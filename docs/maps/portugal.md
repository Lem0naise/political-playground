# Portugal Assembly of the Republic map

The `PORTUGAL` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Assembly of the Republic (Assembleia da República)** as of **26 December 2026**: **230 deputies elected in 22 multi-member constituencies** — the 18 mainland administrative districts, the Azores, Madeira, Europe and Rest of World (official Portuguese: *Europa* and *Fora da Europa*). Each constituency allocates its apportioned seats by the **D’Hondt highest-averages method** with **no legal threshold**; **116 seats** form a strict majority. The same map also supports a standalone **Presidential election** campaign using Portugal's nationwide two-round absolute-majority vote; see [Presidential election mode](#presidential-election-mode).

## Law and current apportionment

- **Electoral law:** Lei n.º 14/79, de 16 de maio (*Lei Eleitoral da Assembleia da República*), arts. 12–16, as amended. Article 12 defines the 22 constituencies (mainland districts matching administrative districts, one each for Azores and Madeira, and two emigration constituencies: Europe and the rest of the world including Macao). Article 13 fixes **230 deputies**: **226 domestic seats** distributed among the 20 domestic constituencies proportionally to registered electors by D’Hondt, plus **2 deputies each** for Europe and Rest of World. Article 16 applies D’Hondt per constituency with no vote threshold.
- **Latest amendment checked:** Lei Orgânica n.º 2/2026, de 23 de julho, only extended local-radio election airtime; it did not change constituencies, seats or the seat formula. Bills to introduce a national compensation circle or reduce the number of constituencies (for example PL 33/XVII/1.ª and PL 19/XVII/1.ª) had not been enacted as of 26 December 2026, so the existing 22-constituency system remains in force. Portugal uses a closed-list party/coalition model; the game simulates parties rather than candidate lists or preference votes.
- **Official apportionment:** **CNE Mapa Oficial n.º 1/2025** (*Diário da República*, 1.ª série, n.º 58, 24 March 2025), for the 18 May 2025 election, based on the electoral roll of **20 March 2025** supplied by the Ministry of Internal Administration. No Assembly election occurred in 2026; the next regular election is due by October 2029. This is the latest official apportionment in force. Its 20 domestic elector weights reproduce the official 226-seat table **exactly** when D’Hondt is applied to them; the builder and verifier assert this formula.
- **Official results:** **CNE Mapa Oficial n.º 2-A/2025** (*Diário da República*, 1.ª série, n.º 104-A, 31 May 2025, with *Declaração de Retificação* n.º 31/2025/1 of 8 July 2025) supplies the 18 May 2025 valid votes by constituency. In the Azores the AD-backed list was `PPD/PSD.CDS-PP.PPM` (PSD/CDS/PPM); elsewhere it was `PPD/PSD.CDS-PP` (AD – Coligação PSD/CDS). The reference file records them together as `ad`, matching the 91 seats won by the AD-backed lists (88 mainland/islands/abroad `PPD/PSD.CDS-PP` + 3 Azores `PPD/PSD.CDS-PP.PPM`).

## Data and sources

- **Geometry:** geoBoundaries `PRT ADM1` (boundary ID `PRT-ADM1-24955722`, boundary year 2016, source **DG Territory / SNIG**, licence **Open Data Commons Open Database License (ODbL) 1.0**), simplified GeoJSON at `https://www.geoboundaries.org/api/current/gbOpen/PRT/ADM1/`. Cached at `/tmp/opencode/geo/portugal/prt-adm1-simplified.geojson` (not committed). The source has 20 features keyed cleanly by `shapeISO`: `PT-01`–`PT-18` for the mainland districts plus `PT-20` Azores and `PT-30` Madeira. (`shapeName` in this file contains double-encoded UTF-8, so the builder matches by `shapeISO` and uses its own display names.) The map is `mapKind: "admin"` because it uses the administrative district/region layer rather than an official electoral-boundary file; for the mainland districts, Azores and Madeira the legal constituencies coincide with these areas under art. 12.
- **Elector weights:** official registered electors at 20 March 2025 from Mapa Oficial n.º 1/2025, total **10,850,615** (9,266,116 domestic + 947,984 Europe + 636,515 Rest of World). The later election-night “inscritos” table in Mapa Oficial n.º 2-A/2025 has slightly different final roll figures (10,848,816); the apportionment map's 20 March weights are used so weights and seats come from one official table.
- **Reference snapshot:** committed at [`scripts/data/portugal-2025-results.json`](../../scripts/data/portugal-2025-results.json) with the 22 constituencies, official seats, electors, valid votes (VVE), AD/PS/CH/IL votes and sources. Not bundled at runtime.
- **Licences:** geometry ODbL 1.0 (geoBoundaries/DG Territory); apportionment and election results are official Portuguese public acts from the CNE and *Diário da República*.

## Seat and elector table (CNE Mapa Oficial n.º 1/2025)

| Constituency | Region | Registered electors (20 Mar 2025) | Deputies |
| --- | --- | ---: | ---: |
| Lisbon (*Lisboa*) | Mainland | 1,913,096 | 48 |
| Porto | Mainland | 1,591,445 | 40 |
| Braga | Mainland | 782,401 | 19 |
| Setúbal | Mainland | 754,775 | 19 |
| Aveiro | Mainland | 642,080 | 16 |
| Leiria | Mainland | 412,030 | 10 |
| Faro | Mainland | 383,980 | 9 |
| Santarém | Mainland | 377,452 | 9 |
| Coimbra | Mainland | 370,800 | 9 |
| Viseu | Mainland | 334,060 | 8 |
| Madeira | Madeira | 255,796 | 6 |
| Viana do Castelo | Mainland | 232,603 | 5 |
| Azores (*Açores*) | Azores | 230,305 | 5 |
| Vila Real | Mainland | 206,902 | 5 |
| Castelo Branco | Mainland | 162,590 | 4 |
| Guarda | Mainland | 139,520 | 3 |
| Bragança | Mainland | 132,779 | 3 |
| Évora | Mainland | 132,631 | 3 |
| Beja | Mainland | 118,328 | 3 |
| Portalegre | Mainland | 92,543 | 2 |
| Europe (*Europa*) | Europe | 947,984 | 2 |
| Rest of World (*Fora da Europa*) | Rest of World | 636,515 | 2 |
| **Total** | | **10,850,615** | **230** |

The 226 domestic seats are the D’Hondt outcome of the 20 domestic elector weights above; Europe and Rest of World elect 2 deputies each by statute.

## Map layout and derivation

- The 18 mainland districts are projected equirectangularly at 39.5°N with `x = lon × cos(39.5°)` and **`y = −lat`** (north up; west left), fitted into the left panel (box 30,20–510,680, 24 px padding), simplified with Shapely at 0.38 SVG units, and drawn as `M…L…Z` paths with representative-point labels. Tiny detached slivers under 0.0005 deg² are dropped.
- **Azores and Madeira** use their real geoBoundaries polygons in enlarged north-up insets on the right: Azores in `540,32–970,222`, Madeira in `540,238–800,488`. Both use the same equirectangular projection fitted to their own boxes at tolerance 0.16; tiny rocks below 0.00025 deg² are dropped (this removes Madeira's far-south Selvagens rocks so the main island fills its inset).
- **Europe and Rest of World** are **clearly labelled schematic, non-geographic inset tiles** (rectangles at `540,528–965,598` and `540,612–965,682`), following the overseas-tile precedent for Italy/France. They carry no false geography; the source note says so.
- Mainland map orientation is asserted in the verifier (e.g. Viana do Castelo above Faro, Lisbon left of Bragança). Inset geography is not asserted for orientation.
- `district.region` groups the districts into five Atlas aggregates: **Mainland** (18 districts, 215 seats), **Azores** (5), **Madeira** (6), **Europe** (2) and **Rest of World** (2); `district.nation` is `Portugal`. Seat groups are 22 one-constituency `allocation: "d-hondt"` groups with no threshold, totalling 230 seats. The game offers `district-pr` as **Assembly of the Republic (D’Hondt)** alongside `national-pr`; no FPTP mode is offered.

## Local bloc heuristic (official votes, approximate mapping)

Each district's five `blocs` shares are computed from the official 18 May 2025 valid constituency votes and the exact five bloc IDs in `public/data/countries.json`:

| 2025 official list | Game bloc |
| --- | --- |
| PS (Socialist Party) | `urban_socialists` |
| AD (`PPD/PSD.CDS-PP`, or `PPD/PSD.CDS-PP.PPM` in Azores) | `conservative_traditionalists` |
| CH (Chega) | `anti_establishment_nationalists` |
| IL (Liberal Initiative) | `liberal_reformists` |
| All remaining lists (BE, CDU/PCP-PEV, LIVRE, PAN, JPP, ADN and minor lists) | `radical_progressives` (residual) |

The five mapped shares are renormalised to sum to 1 and rounded to four decimals (last bloc absorbs rounding). National 2025 valid votes used: AD-backed lists 2,008,488; PS 1,442,546; CH 1,438,554; IL 338,974; residual other 830,759; total valid 6,059,321. This is a party-vote-to-bloc aggregation, **not** census/survey data, candidate-level geography, or a forecast. Folding all other lists into one residual bloc is a simplification: the game roster was expanded to seven parties (PSD, PS, Chega, IL, Left Bloc, CDU/PCP and LIVRE) on 31 December 2026, whereas the real ballot had 21 lists. For illustration, applying D’Hondt per constituency to those five pooled blocs in the verifier yields PS 57 / AD bloc 84 / Chega bloc 55 / IL 8 / residual 26; the real 2025 multiparty result was AD-backed lists 91 / PS 58 / Chega 60 / IL 9 / other parties 12. The game therefore has plausible district geography but does not reproduce the official 2025 multiparty seat totals.

## Limitations and approximations

- **Administrative geometry:** real district/region polygons from geoBoundaries, not a certified electoral-boundary file; `mapKind: "admin"`. Azores and Madeira are enlarged insets; the two emigration constituencies are schematic tiles with no geographic boundary.
- **Party-level model:** closed lists, candidate order, preference votes, coalitions beyond the game roster, and the real AD/PSD/CDS-PPM coalition structure are not modelled; the game's seven parties contest each constituency.
- **Apportionment date:** uses the latest official CNE apportionment (2025 election map). The CNE publishes a fresh map 55–60 days before each election; a future election after demographic/roll changes could shift a seat, and any enacted national-compensation-circle reform would need a new engine mode/config. Re-check CNE before updating.
- **Real 2025 results vs game blocs:** minor parties are pooled into the residual bloc and the game's generic party support drives live results, not the 2025 result. Overseas elector weight is large relative to its fixed 4 seats (the 2025 apportionment map itself assigns 2+2 seats regardless of the 14.6% overseas electorate share); no reform proposal is simulated.
- **No threshold:** Portugal has no legal threshold; small constituencies produce a high effective threshold naturally through D’Hondt district magnitude (2–48 seats). The game implements D’Hondt with no additional group or national threshold.

## Presidential election mode

Portugal offers the standalone **Presidential election** campaign type (`PRESIDENTIAL_COUNTRIES` → `PORTUGAL`; `PRESIDENTIAL_SYSTEMS.PORTUGAL = "two-round"`) alongside the Assembly modes. The President is elected by the **national popular vote in a single nationwide constituency**; the 22-constituency map is reused only as a local projection/display layer.

### Current law and sources (checked 26 December 2026)

- **Direct election, term and eligibility.** The President is elected by universal, direct and secret suffrage of Portuguese registered electors, including citizens resident abroad under the law (CRP art. 121; LEPR arts. 1, 7–9). Candidates must be Portuguese citizens by origin and over 35 (CRP art. 122; LEPR art. 4). The term is **five years** and ends with the swearing-in of the newly elected President (CRP art. 128). A third consecutive term is barred, with a five-year bar after a second consecutive term; a President who resigns cannot stand in the immediate election or the following five years (CRP art. 123).
- **Two-round absolute majority; blank ballots excluded.** A candidate is elected in the first ballot only by obtaining **more than half of the validly expressed votes, with blank ballots not counted as such** (CRP art. 126(1); LEPR art. 10(1)). If no candidate reaches that threshold, a **second ballot** is held between the **two most-voted candidates who have not withdrawn their candidacy** (CRP art. 126(2)–(3); LEPR art. 10(2)), on the **21st day after the first ballot** (LEPR art. 11(2); CRP art. 126(2) says up to the 21st day). There is no turnout threshold, spread rule or provincial minimum.
- **Single nationwide constituency and counting.** For the presidential election there is **one electoral constituency, seated in Lisbon** (LEPR art. 7); candidates stand on a uninominal list (LEPR art. 9). The count is organised through district tally assemblies and a general tally, with intermediate consular assemblies abroad (LEPR arts. 97–104 and 97-A), and the CNE publishes the official national map (LEPR art. 111). Official returns are also published geographically by district/municipality, but no district or region elects the President; the legal contest is nationwide.
- **Nomination.** Candidacies are proposed by **7,500 to 15,000 registered electors**, each elector supporting only one candidacy (CRP art. 124(1); LEPR art. 13), and filed up to 30 days before the election with the **Constitutional Court** (CRP art. 124(2)), with proof of age, Portuguese origin, voting rights and registration plus the candidate's declaration (LEPR art. 15). Electronic subscription is available through the public platform (LEPR art. 15-A).
- **Last election and next date.** The 2026 first ballot was held **18 January 2026** (Decreto n.º 105-A/2025, 30 October 2025). No candidate exceeded 50%: António José Seguro 31.11%, André Ventura 23.52%, João Cotrim de Figueiredo 16.00%, Henrique Gouveia e Melo 12.32% and Luís Marques Mendes 11.30% (5,642,696 validly expressed votes; 61,275 blank and 64,565 null ballots excluded). The second ballot was held on the **21st day, 8 February 2026**, and Seguro won with 3,502,613 votes (**66.84%**) to Ventura's 1,737,950 (**33.16%**) among 5,240,563 validly expressed votes (177,072 blank and 98,342 null excluded). Seguro took office on **9 March 2026**; his five-year term ends with the inauguration of his successor, and the next regular election must be held in the **60 days before the end of the term** (CRP art. 125(1)). No date had been set as of 26 December 2026.
- **Sources:** Constituição da República Portuguesa, arts. 120–128 (Assembleia da República consolidated text: <https://www.parlamento.pt/Legislacao/paginas/constituicaorepublicaportuguesa.aspx>); Lei Eleitoral do Presidente da República, Decreto-Lei n.º 319-A/76, de 3 de maio, consolidated to 23 July 2026 (CNE: <https://www.cne.pt/sites/default/files/dl/legis_lepr_consolidada_2026-07.pdf>; the latest listed amendment, Lei Orgânica n.º 2/2026, de 23 de julho, did not change the constituencies, majority rule or dates); CNE 2026 election pages (<https://www.cne.pt/content/eleicao-para-o-presidente-da-republica-2026>, <https://www.cne.pt/content/eleicao-para-o-presidente-da-republica-2026-2o-sufragio>); CNE Mapa Oficial n.º 1-A/2026, 30 January 2026 (<https://www.cne.pt/sites/default/files/dl/eleicoes/2026_pr/docs_geral/2026_pr_1-sufragio_mapa_oficial_dr.pdf>) and Mapa Oficial n.º 1/2026, 26 February 2026 (<https://www.cne.pt/sites/default/files/dl/eleicoes/2026_pr/docs_geral/2026_pr_2-sufragio_mapa_oficial_dr.pdf>); Decreto n.º 105-A/2025 date notice (<https://www.cne.pt/news/eleicao-do-presidente-da-republica-marcacao-oficial-18-de-janeiro-de-2026_8684>).

### Game implementation, projection units and limitations

- **Rules implemented.** Portugal uses the generic `two-round` framework unchanged: a final-poll candidate with **strictly more than 50%** of the poll wins in round one (exactly 50% does not), otherwise the top two advance to a contained runoff simulated from the actual electorate's preferences with the same voting model and data, with second-round transfer flows. Because the game has no blank or null ballots, poll shares are shares of votes for candidates; >50% of the poll therefore corresponds to the real >50% of validly expressed votes only when blank/null ballots are nil (real 2026 ballots had blank/null shares). There is no presidential spread config and no separate second-round campaign. Candidate withdrawals use the shared presidential-withdrawal framework; formal withdrawal between the first and second ballots under CRP art. 126(3) is not separately modelled.
- **Setup and results copy.** The setup card, campaign explainer and candidate explainer state the nationwide single constituency, the >50% valid-vote rule with blank ballots excluded, the 21st-day second ballot, the five-year term and that the 22 constituencies are local projections only. The Campaign Desk uses the shared two-round stage (50% tick, top-two runoff pairing and local projection map/list); results use the shared two-round Presidential results screen, Declaration Night reveal, runoff live bars, swing column, transfers Sankey and unit highlights. Save normalization forces `national-pr`, clears district results and preserves the two-round system, 22-unit breakdowns and transfers; legacy Portugal presidential snapshots without `system` default to `two-round`.
- **Map/projection units.** `countries.PORTUGAL` sets `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "constituency", many: "constituencies" }`. The 22 Assembly constituencies (18 mainland districts, Azores, Madeira, Europe and Rest of World) are the 22 presidential map/projection units, one path per unit; the Europe and Rest of World units use the existing clearly labelled schematic non-geographic tiles. `presidentialRegionWeights("PORTUGAL")` divides the 20 March 2025 official elector weights (total 10,850,615) by constituency, sums to 1, and anchors projected constituency shares to the national poll shares; each unit's shares sum to 100%. `buildPresidentialRevealPlan` produces a 22-step Declaration Night reveal. These units are an analytical display layer based on the Assembly constituencies and are **not** separate legal presidential constituencies; overseas voting is organised through consular tally assemblies, not two geographic constituencies, and the game does not model overseas electoral mechanics.
- **Party-leader abstraction and limits.** Each party's existing leader stands as the presidential candidate; there are no vice-presidential running mates, primaries, independent candidacies or 2026 candidate rosters. Candidate eligibility (Portuguese origin, age over 35), the 7,500–15,000 signature requirement, the two-consecutive-term bar, resignation bars, campaign finance, free airtime, blank/null ballots, tie-breaks, the 60-day election window and the 21-day interval are not simulated; campaign weeks are a fictional cadence. The `countries.json` head-of-state display string is updated to António José Seguro (took office 9 March 2026). The 2026 official results are context only, not a replay; projections use the five blocs and the expanded 2025-derived roster/bloc profiles.

## Regeneration and verification

```bash
python3 scripts/build-portugal-district-data.py
node scripts/verify-portugal-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

- `scripts/build-portugal-district-data.py` (Python 3.10+, `shapely`) fetches/caches the geoBoundaries PRT ADM1 simplified file under `/tmp/opencode/geo/portugal/`, validates the reference totals and statutory D’Hondt apportionment, replaces **only** `countries.PORTUGAL` in `src/data/districts.json`, preserves every other country/top-level field, and writes atomically via a temp file. It emits and asserts the presidential mapping fields (`presidentialUnit: "district"`, `presidentialUnitLabels` constituency/constituencies). Change names, boxes, tolerances or copy in the builder rather than editing generated geometry by hand.
- `scripts/verify-portugal-districts.mjs` (esbuild-bundled TypeScript harness, run directly) asserts 22 constituencies / 22 single-district groups, 230 seats and majority 116, the official 2025 apportionment (including D’Hondt on the 20 domestic elector weights), official elector weights, five valid blocs derived from the 2025 results, SVG paths/labels, north-up/west-left mainland orientation, D’Hondt fixtures for all 22 groups against an independent reference, D’Hondt vs Sainte-Laguë, zero-vote guards, mandate helpers, 5-region Atlas totals (Mainland 215, Azores 5, Madeira 6, Europe 2, Rest of World 2), and save normalization round-trip/corruption rejection. It also verifies Portugal’s presidential mode: `supportsPresidentialCampaign`, two-round system/labels/copy, 22 constituency weights and map units (including the two schematic overseas tiles), over-50% round-one win, exact-50% runoff boundary, seeded finalize with runoff transfers, 22-step Declaration Night reveal, live runoff share convergence, and save round-trip/legacy default. The verifier runs in `package.json` `verify:districts` and `npm run verify`.
