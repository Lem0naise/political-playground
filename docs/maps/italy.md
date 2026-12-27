# Italy — Chamber of Deputies (Law 180/2026)

The bundled Italy map and the `Chamber proportional (Law 180/2026)` mode model the **current** Italian Chamber of Deputies electoral law as of December 2026: **Law no. 180 of 9 October 2026**, published in *Gazzetta Ufficiale* no. 235 of 9 October 2026 and in force from **24 October 2026** (commonly called *Stabilicum*, *Bignami law* or, by opponents, *Melonellum*). It rewrote the Chamber electoral law in DPR 361/1957 and replaced the 2017 *Rosatellum* (Law 165/2017), which was used in 2018 and 2022 and is **not** the system implemented here.

The law was still being challenged before the Constitutional Court at the date of this work (first hearings in December 2026; no ruling on Law 180/2026 as of 2 December 2026), but it remains in force and is the law that would govern the next general election, expected in 2027. See [Law and source notes](#law-and-source-notes).

## The real system in brief

| Element | Law 180/2026 |
| --- | --- |
| Chamber size | **400 seats**: **8** overseas + **392** domestic |
| Domestic areas | **384** seats in the ordinary areas (49 multi-member constituencies in 27 of the 28 larger *circoscrizioni*) + **8** seats in the two special-statute regions |
| Ordinary allocation | National party-list proportional representation: **Hare quota / largest remainder** |
| Thresholds | **3%** for a list; **10%** for a coalition (which needs at least one list at 3%). Inside a coalition, lists at 3% and also the strongest list below 3% win seats. Recognised linguistic-minority lists presented only in a special-statute region qualify at **20%** there. |
| Majority bonus | **70 seats** to the single list or coalition that is first nationally and reaches **42%** of valid national votes in **both** chambers (the Chamber winner must be linked to the leading Senate list/coalition, which must also reach 42%). When awarded, 70 seats are set aside and the remaining **314** ordinary seats are shared proportionally. |
| Bonus cap | The bonus winner cannot exceed **220 domestic seats** (including Valle d'Aosta and Trentino-Alto Adige; **excluding** the 8 overseas seats). Excess seats are reallocated to the other admitted lists. |
| Special regions | **Valle d'Aosta**: 1 single-member FPTP seat. **Trentino-Alto Adige/Südtirol**: 7 seats — 4 single-member FPTP constituencies + 3 proportional seats in one multi-member constituency. Their votes count toward national thresholds, ranking and the 42% test, but they are excluded from the ordinary national allocation pool; their seats count toward the 220 cap. |
| Overseas | Two constituencies: **Europe (3 seats)** and **Rest of World (5 seats)**, allocated independently of the national bonus/proportional pool (Hare quota / largest remainder). Overseas seats are excluded from the 220 cap. |

Sources: Law 180/2026, amending DPR 361/1957 (especially Articles 1, 2, 3 and 83) and Legislative Decree 533/1993; D.Lgs 177/2020 (constituencies); official results/constituency background and a worked 2022 counterfactual in Affinità politica's [Stabilicum explainer](https://affinitapolitica.it/analisi/come-funziona-la-legge-elettorale?lang=en).

## What the game implements

The game's simulation holds elections between **parties**, not pre-election coalition lists, and models the Chamber only (the game has one parliamentary chamber). Italy is offered as `district-pr` with `nationalList: true`, using five allocation groups whose seats total **400**:

| Group | Districts | Seats | Method |
| --- | --- | --- | --- |
| `italia` (ordinary areas) | 18 regions (all except Aosta Valley and Trentino-Alto Adige) | 384 | Hare largest remainder, 3% national threshold, 70-seat bonus at 42%, cap 220 |
| `valle-d-aosta` | Aosta Valley | 1 | Hare largest remainder (identical to FPTP for one seat) |
| `trentino-alto-adige` | Trentino-Alto Adige | 7 | Hare largest remainder (regional approximation; see below) |
| `estero-europa` | Overseas — Europe | 3 | Hare largest remainder |
| `estero-resto` | Overseas — Rest of World | 5 | Hare largest remainder |

Allocation details:

- **Threshold:** a list qualifies for the 384-seat ordinary group if its share of the **national** vote across all five groups (all 22 districts) is at least **3%**. If no list clears the threshold in a synthetic fixture, the engine falls back to the lists with positive votes in that group so seats are not left unallocated.
- **No bonus:** if the leading list is below 42%, all 384 ordinary seats are allocated by Hare quota / largest remainder among the qualifying lists.
- **Bonus:** if the leading list nationally reaches **42% or more**, 70 seats are added to that list and the remaining **314** ordinary seats are shared among the qualifying lists by Hare quota / largest remainder. Lists exactly on 3% or 42% are included.
- **Cap:** after the special-region groups are allocated, if the bonus winner's total in `italia` + Valle d'Aosta + Trentino-Alto Adige exceeds 220, its ordinary allocation is reduced to `220 − special-region seats`; the freed seats are reallocated among the other qualifying lists by the same Hare method. The overseas groups are excluded from this check, so the winner's overall total can exceed 220 thanks to overseas seats.
- `nationalList: true` tells the Atlas to treat the map as a national allocation: region polygons show **local vote leaders**, while the seats are allocated from the national pool. Aosta Valley, Trentino-Alto Adige and the overseas tiles show their own group allocation in the region detail panel.

### Approximation choices and caveats

1. **Party-level single-list case.** Because the game has no pre-election coalitions, the 10% coalition threshold, the rescue of a coalition's strongest sub-3% list, the 20% linguistic-minority exception and the cross-chamber 42% linkage with the Senate are **not** simulated. A single party reaching 42% nationally receives the bonus; a party below 3% gets no seats. This is the single-list case of the law, not a full coalition-list simulation. The game's own post-election coalition bargaining then operates on the resulting party seats.
2. **Overseas votes in national totals.** Overseas votes are included in the national threshold/ranking/42% tally (the national electoral figure sums the constituencies), while the 8 overseas seats are allocated separately and excluded from the cap. The law explicitly counts special-region votes in the national figures and excludes overseas *seats* from the cap; the game follows that structure.
3. **Trentino-Alto Adige.** The real region elects 4 deputies by FPTP in single-member constituencies and 3 proportionally in one regional multi-member constituency. The game only has region-level polygons, so its 7 seats are allocated as a single 7-seat Hare pool within the region. The real exclusion of its votes from the ordinary national pool and inclusion of its seats in the cap are preserved. Aosta Valley's single seat is mathematically FPTP (top list wins the one seat).
4. **Map geography.** The 20 districts are the real Italian administrative regions (ISTAT boundaries via geoBoundaries `ITA/ADM2`), **not** the 49 Chamber multi-member constituencies or 28 *circoscrizioni*. The two overseas districts are schematic inset tiles, not geographic boundaries. `mapKind` is therefore `admin`, not `official`.
5. **National allocation vs. constituency-level allocation.** The real law also distributes national seats across the 49 multi-member constituencies and uses preference votes/list leaders and dedicated *listone* lists for the bonus seats. The game models only the national party totals and not preference votes or the geographic distribution of the bonus seats.
6. **Cap reallocation.** When the 220 cap binds, the engine reduces the winner's ordinary-group seats and reallocates them to other qualifying lists by Hare. The real law's comma 1-ter recomputes majority/minority quotas with a floor/cap procedure; the game preserves the 220 cap and proportional remainder allocation without reproducing its full quota arithmetic.
7. **Curated local profiles.** Regional bloc shares are curated for the game's five Italian blocs, not fitted to official results. Population weights are real (below), but the simulation is a fictional game, not a forecast of the 2027 election.

## Map derivation and provenance

- **Geometry:** geoBoundaries `ITA/ADM2` simplified GeoJSON — source **ISTAT, National Institute of Statistics** (boundary year 2023), licence **Creative Commons Attribution 3.0**. API: <https://www.geoboundaries.org/api/current/gbOpen/ITA/ADM2/>. The simplified download is cached at `/tmp/opencode/geo/italy-adm2-simplified.geojson` (not committed).
- **Projection/derivation:** the builder downloads/caches the GeoJSON, projects each region with an Albers equal-area conic projection (central meridian 12.5°E, standard parallels 38°N and 46°N, latitude of origin 42°N), **negates SVG y** so north is up, fits the 20 regions into the 1000 × 700 map box with 18 px padding, simplifies at tolerance 0.35, drops tiny island parts below 0.15 projected area, and emits polygon rings as `M…L…Z` paths. Label anchors are representative points of each region's largest retained polygon. Two original schematic rectangles at lower left represent Overseas — Europe and Overseas — Rest of World.
- **Generated data:** all 22 entries, weights, bloc shares, groups and SVG paths live in `src/data/districts.json` under `countries.ITALY`. Do not hand-edit them; change `scripts/build-italy-district-data.py` and rerun it. The builder reads the existing `src/data/districts.json`, replaces **only** `countries.ITALY`, and writes atomically.
- **Weights:** regional resident populations at 1 January 2026 (ISTAT figures as tabulated in [Regions of Italy](https://en.wikipedia.org/wiki/Regions_of_Italy): total 58,942,828). Overseas weights use the 2022 apportionment decree's registered-citizen basis from the [overseas constituencies](https://en.wikipedia.org/wiki/Overseas_constituencies_of_the_Italian_Parliament): Europe 3,189,905; Rest of World 2,616,163 (sum of South America, North/Central America and Africa/Asia/Oceania). In the game the weights drive voter assignment and district vote scale; the country's `pop` remains 59,110 × 1,000, so adding overseas weights gives the two overseas tiles roughly 9% of assigned synthetic voters even though their 8 seats are fixed by law.
- **Bloc profiles:** curated values in the builder for the five blocs in `public/data/countries.json` (`conservative_sovereigntists`, `urban_progressivists`, `southern_populists`, `moderate_pro_business`, `radical_greens_left`), loosely reflecting the north/south and urban/rural geography of Italian politics. They are not official results.
- **Seat groups and copy:** the builder also writes `modes: ["district-pr", "national-pr"]`, `nationalList: true`, `modeInfo["district-pr"]`, and the `source` provenance block. `national-pr` remains offered as the game's generic national vote-share mode.

## Law and source notes

Checked 26 December 2026:

- **Law 180/2026 text:** *Legge 9 ottobre 2026, n. 180*, Gazzetta Ufficiale no. 235 of 9 October 2026 — [Gazzetta Ufficiale PDF](https://www.gazzettaufficiale.it/eli/gu/2026/10/09/235/sg/pdf), [Normattiva](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2026-10-09;180), and consolidated [DPR 361/1957](https://www.normattiva.it/uri-res/N2Ls?urn:nir:presidente.repubblica:decreto:1957-03-30;361). Article 83 text inspected for thresholds, 42% condition, 1-sexies special-region treatment, 1-ter cap mechanism; Article 1(4) for the 70-seat bonus and 220 cap excluding overseas seats.
- **Constituencies and overseas seats:** D.Lgs 177/2020 and the 2022 apportionment decree (DPR 21 July 2022) as summarised in [Overseas constituencies](https://en.wikipedia.org/wiki/Overseas_constituencies_of_the_Italian_Parliament) and [Regions of Italy](https://en.wikipedia.org/wiki/Regions_of_Italy); Law 180/2026 reduces the Chamber's overseas ripartizioni from four to two.
- **Independent explainer and counterfactual:** Affinità politica, [*Stabilicum: how Italy's new electoral law works (2026)*](https://affinitapolitica.it/analisi/come-funziona-la-legge-elettorale?lang=en), published 3 November 2026, reviewed 2 December 2026 — used to cross-check the 392/8/8 split, 42% both-chamber condition, 220 cap, thresholds, TAA structure and overseas 3/5 split, and the 2022 counterfactual showing the bonus in action.
- **Adoption/challenges:** Reuters, [*Key points in Italy's new electoral law*](https://www.reuters.com/world/key-points-italys-new-electoral-law-2026-10-08/) (8 October 2026); The Guardian, [*Italian opposition cries foul as Meloni's electoral reform passed in secret ballot*](https://www.theguardian.com/world/2026/oct/08/giorgia-meloni-italy-wins-bonus-seat-electoral-reform-vote) (8 October 2026); Wikipedia, [*Italian electoral law of 2026*](https://en.wikipedia.org/wiki/Italian_electoral_law_of_2026). Challenges before the Constitutional Court were pending in December 2026 and did not suspend the law; if the Court strikes down or amends parts of the law before the next election, this implementation will need revisiting.

## Builder, verifier and regeneration

- Builder: `python3 scripts/build-italy-district-data.py` (needs Python 3.10+, `shapely`; downloads the geoBoundaries simplified file to `/tmp/opencode/geo/` if missing).
- Verifier: `node scripts/verify-italy-districts.mjs` (esbuild-bundled deterministic harness). It checks:
  - 22 districts, 5 groups, 400 seats, modes/labels/summary, `nationalList`, admin provenance;
  - map paths and labels within the 1000 × 700 box, all districts in exactly one group, north-up label ordering;
  - independent Hare largest-remainder reference against the engine for no-bonus, threshold, 3% boundary, 42% bonus, 41.9% no-bonus, cap and zero-vote fixtures;
  - cap fixture: domestic total equals 220 while overseas seats push the overall total above 220;
  - mandate helpers (`mandateScores`, `mandateShareForParties`, `sortResultsByMandate`), `buildSittingParliament` at 400 seats, and `normalizeGameState` round-trip plus rejection of bad party/group totals.
- Generic engine additions used by Italy are documented in [docs/district-elections.md](../district-elections.md) and the Italy section of [docs/electoral-system-overhaul/README.md](../electoral-system-overhaul/README.md).
- After regenerating run: `npm run validate:data`, `npm run verify`, `node scripts/verify-italy-districts.mjs`, `npm run typecheck -- --pretty false` and `npm run build`.

## Limitations checklist

- Administrative regions, not official 49 Constituency boundaries; overseas schematic tiles.
- Party-level model without pre-election coalitions, Senate linkage, 10% coalition threshold, sub-3% rescue or linguistic-minority exception.
- Trentino-Alto Adige's 4 FPTP + 3 PR collapsed into a single 7-seat regional Hare pool.
- National seat totals only; no preference votes or geographic *listone* allocation of bonus seats.
- Curated regional bloc profiles; real population weights; fixed overseas weights from 2022.
- Curated place data (`src/data/places.json`) now gives **Genoa** its missing region, `Liguria`; `Liguria` was added to Italy’s region bank in `event_variables.json` so the place links to an accurate region name (see [the country data hygiene audit](../data-hygiene.md)).
- Law 180/2026 is in force but subject to pending constitutional challenges; re-verify before the 2027 election.
