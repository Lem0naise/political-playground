# Kenya — 47-county presidential map

Kenya is offered as a standalone **Presidential election** campaign using a bundled **47-county administrative map** made from geoBoundaries `KEN ADM1` and official IEBC 2022 county data. The map is a local projection/reporting layer only: the **national popular vote plus the constitutional county-spread test** elects the President, and the counties are not an electoral college. Kenya is not offered a parliamentary district mode; its entry in [`src/data/districts.json`](../../src/data/districts.json) sets `modes: ["national-pr"]` and the county group is dormant schema metadata (no seat allocation).

## Current law checked 27 December 2026

- **Constitution of Kenya, 2010, Article 138 (Procedure at presidential election).** Art. 138(3) provides for registered voters to vote by secret ballot, with the Independent Electoral and Boundaries Commission (IEBC) tallying, verifying and declaring the result. Art. 138(4) declares a candidate elected President only if the candidate receives **(a) more than half of all the votes cast in the election** and **(b) at least twenty-five per cent of the votes cast in each of more than half of the counties**.
- **47 counties and the county count.** Kenya has 47 counties (Constitution First Schedule). “More than half” of 47 is more than 23.5, so the requirement is **at least 24 counties**. The national test is strict **>50%**; the county test is inclusive **≥25%** of the votes cast in each qualifying county. The game implements this as the generic optional `presidentialSpread: { thresholdPercent: 25, minRegions: 24 }` over 47 county units, combined with the default strict >50% national first-round rule.
- **Fresh election (runoff).** Art. 138(5) provides that if no candidate is elected, a **fresh election is held within 30 days after the previous election** between the candidates with the greatest and second-greatest number of votes; Art. 138(6) handles a tie for greatest (only the tied greatest candidates contest), and Art. 138(7) elects the candidate with the most votes in the fresh election. The game models this as the shared contained two-round runoff (top two advance when either the >50% national or the county-spread condition fails; no separate second-round polling weeks). Art. 138(8)–(9) cancellation/death, a sole candidate (Art. 138(1)), and tied-first runoff details are not separately simulated beyond the shared framework and deterministic tie-breaks.
- **Next election.** Article 101(1) sets parliamentary and presidential elections on the second Tuesday of August every fifth year. The IEBC's published 2027 general-election timeline puts polling day on **Tuesday 10 August 2027** (campaign period 29 May–7 August 2027); no enacted change to Article 138's presidential rule was identified as of 27 December 2026. The 2022 general election was held on 9 August 2022; the Supreme Court upheld William Ruto's election on 5 September 2022.
- **2022 official precedent.** The IEBC declaration of 15 August 2022 records William Ruto (UDA) **7,176,141 votes (50.49%)** with at least 25% in **39** counties, and Raila Odinga (Azimio) **6,942,930 (48.85%)** with at least 25% in **34** counties; George Wajackoyah received 61,969 (0.44%) and David Waihiga 31,987 (0.23%). Because Ruto met both conditions he was declared elected in the first round. These real figures are used only for local bloc geography and verification; the game's four-party roster, party platforms and simulated campaigns do not replay 2022.

## Sources (checked 27 December 2026)

- **Constitution of Kenya, Article 138:** Kenya Law Reform Commission text <https://klrc.go.ke/index.php/constitution-of-kenya/128-chapter-nine-the-executive/130-part-2-the-president-and-deputy-president/306-138-procedure-at-presidential-election>; National Council for Law Reporting (Kenya Law) consolidated Constitution <https://new.kenyalaw.org/akn/ke/act/2010/constitution/eng@2022-12-31#sec_138>. Article 101(1) fixes the second Tuesday of August every fifth year; Article 137 (candidate qualifications) is not modelled.
- **IEBC 2022 official county results and registered voters:** *Declaration of Results for the Election of President of the Republic of Kenya at the National Tallying Centre, Bomas of Kenya, 15 August 2022* (Chairperson W. W. Chebukati), <https://www.iebc.or.ke/uploads/resources/QLTlLJx0Vr.pdf>, checked 27 December 2026. This PDF supplies all 47 county totals, the Diaspora row and the official national aggregate (22,120,458 registered voters; 14,213,137 printed total valid votes; 113,614 rejected ballots).
- **IEBC 2027 election calendar:** IEBC *Critical Timelines for the 2027GE* <https://www.iebc.or.ke/news/?Critical_Timelines_for_the_2027GE> (polling day Tuesday 10 August 2027; campaign 29 May–7 August 2027), checked 27 December 2026.
- **Geometry:** geoBoundaries **KEN ADM1** (`geoBoundaries-KEN-ADM1_simplified.geojson`, boundary year 2020, 47 counties; source RCMRD GeoPortal / Africa GeoPortal, <https://rcmrd.africageoportal.com/datasets/africageoportal::kenya-county-boundaries/about>), metadata <https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM1/>. Licence: **Public Domain** for the geoBoundaries KEN ADM1 entry (geoBoundaries project data CC BY 4.0). The downloaded simplified file is cached at `/tmp/opencode/geo/kenya/ken-adm1.geojson` and not committed.

## Map provenance, projection and simplification

- **Geometry:** 47 county polygons from geoBoundaries KEN ADM1 simplified layer, matched to official IEBC county names. The source's `Tharaka` is recorded as **Tharaka-Nithi**; `Nairobi` is the official `Nairobi City` county; all other 45 feature names match the IEBC county table after ordinary title-casing (`Taita Taveta`, `Elgeyo-Marakwet`, `Trans Nzoia`, `Murang'a`).
- **Projection:** single north-up panel, equirectangular at Kenya's mean latitude (about 0.36°N): `x = lon × cos(mid_lat)`, `y = −lat`, fitted into the shared **1000 × 700** viewBox with **24** units padding. Shapely simplification tolerance **0.35** with topology preserved; polygons under 0.15 px² are dropped. Labels are representative points of each county's largest retained polygon; all 47 labels and path coordinates are inside the canvas. Total SVG path length is ~60,752 characters.
- **`mapKind: "admin"`:** the polygons are administrative counties from geoBoundaries/RCMRD, not an official IEBC electoral-boundary layer. Kenyan presidential elections are administered through constituencies and polling stations, but the constitutional spread rule counts counties, so the county administrative layer is the appropriate 47-unit reporting geometry. No inset was needed.
- **Builder:** [`scripts/build-kenya-district-data.py`](../../scripts/build-kenya-district-data.py) reads the committed reference snapshot [`scripts/data/kenya-counties-2022.json`](../../scripts/data/kenya-counties-2022.json), downloads/caches KEN ADM1 if absent, projects/simplifies the 47 polygons, derives the local bloc profiles, and replaces **only** `countries.KENYA` in `src/data/districts.json` atomically while preserving all other countries and top-level fields. It asserts 47 counties, the 22,110,015 weight sum, unit/projection fields and the constitutional spread config.
- **Schema choice:** `countries.KENYA` offers `modes: ["national-pr"]` only. Because the shared validator requires at least one group covering every district, a single dormant group `kenya-counties` lists all 47 county IDs with `seats: 47`; it is never used for seat allocation and no Kenyan parliamentary district mode is displayed. `presidentialUnit: "region"`, `presidentialUnitLabels: { one: "county", many: "counties" }` groups the 47 polygons into 47 county units.

## Weights and 2022 county results

- **Weights:** each county's `weight` is its official **IEBC 2022 registered-voter count** from the 15 August 2022 declaration (the `REGISTERED VOTERS` column). The 47 counties sum to **22,110,015**. The declaration's separate **Diaspora** row (10,443 registered voters; 5,988 valid votes; 44 rejected ballots) has no county polygon and is excluded from the district weights; the national total including Diaspora is 22,120,458.
- **Snapshot:** [`scripts/data/kenya-counties-2022.json`](../../scripts/data/kenya-counties-2022.json) stores each county's IEBC code, slug, name, registered voters, printed valid votes, rejected ballots and the four candidate vote totals (Ruto, Odinga, Wajackoyah, Waihiga), plus the Diaspora row and national totals. County candidate totals plus Diaspora match the official national candidate totals exactly: Ruto 7,176,141, Odinga 6,942,930, Wajackoyah 61,969, Waihiga 31,987 (sum 14,213,027).
- **Official-PDF caveat:** the declaration PDF's printed `TOTAL VALID VOTES` column for Kilifi (285,496) and West Pokot (173,705) is 10 and 100 votes above the sum of the four candidate vote columns (285,486 and 173,605), and its national printed total valid votes is 14,213,137 versus the 14,213,027 candidate sum. The snapshot preserves the printed figures, while bloc normalization uses the sum of the four candidate columns (and the Diaspora row is excluded from county profiles).
- **County winners in 2022:** Ruto won 20 counties and Odinga 27; Ruto reached 25% in 39 counties and Odinga in 34. These are the official county spread facts the map is calibrated against, not a prediction for the game.

## Curated local bloc profiles

Each county carries all five existing `KENYA` blocs from `public/data/countries.json`: `hustler_nation_loyalists`, `gen_z_tribeless_activists`, `mount_kenya_pragmatists`, `broad_based_coalitionists` and `marginalized_pastoralists`.

The profiles are a **documented curated approximation**, not survey, census or official bloc data. They combine the official 2022 county presidential vote shares with transparent regional coefficients:

- Let `r` = Ruto share, `o` = Odinga share and `m = 1 − r − o` = Wajackoyah + Waihiga share of the county's four-candidate vote.
- `mt = 1.0` for Mount Kenya core counties (Kiambu, Murang'a, Kirinyaga, Nyeri, Nyandarua, Embu, Tharaka-Nithi, Meru); `mt = 0.35` for Nakuru and Laikipia; `0` otherwise.
- `asal = 1` for the curated northern/rangeland county set (Turkana, Marsabit, Mandera, Wajir, Garissa, Isiolo, Samburu, West Pokot, Baringo, Laikipia, Narok, Kajiado, Tana River); `0` otherwise.
- `urban` values: Nairobi 1.0, Mombasa 0.9, Kisumu 0.65, Nakuru 0.55, Uasin Gishu and Kiambu 0.5, Machakos 0.4, Kajiado and Kilifi 0.35, Kakamega 0.25, Meru/Bungoma/Kisii/Laikipia/Nyeri/Trans Nzoia 0.2, Busia/Homa Bay/Migori/Kwale/Taita Taveta/Garissa 0.15, Siaya/Lamu/Marsabit/Isiolo/Wajir/Mandera/Turkana 0.1; default 0.05.
- Allocation formulas (before the floor and normalisation):

  | Bloc | Formula |
  | --- | --- |
  | `hustler_nation_loyalists` | `r × (1 − (0.02 + 0.55mt) − (0.01 + 0.16asal) − (0.05 + 0.12urban) − 0.03) + 0.03o + 0.12m` |
  | `gen_z_tribeless_activists` | `r × (0.05 + 0.12urban) + o × (0.10 + 0.45urban) + 0.55m` |
  | `mount_kenya_pragmatists` | `r × (0.02 + 0.55mt) + o × (0.02 + 0.10mt) + 0.03m` |
  | `broad_based_coalitionists` | `0.03r + o × (1 − (0.02 + 0.10mt) − 0.18asal − (0.10 + 0.45urban) − 0.03) + 0.20m` |
  | `marginalized_pastoralists` | `r × (0.01 + 0.16asal) + 0.18asal × o + 0.10m` |

- Any bloc below 1% of the county's raw total is raised to **1%** before renormalisation so every county carries all five blocs; shares are rounded to 4 decimal places with the last bloc adjusted to sum to 1.
- The resulting registered-voter-weighted national mix is **hustler nation loyalists 33.0%, Gen Z tribeless activists 17.3%, Mount Kenya pragmatists 12.1%, broad-based coalitionists 34.4%, marginalized pastoralists 3.2%**. Spot checks pinned in the verifier: Nairobi leans `gen_z_tribeless_activists`, Nyeri `mount_kenya_pragmatists`, Mandera `marginalized_pastoralists`, and Siaya `broad_based_coalitionists`.
- **Honest limitations:** the game's four-party roster (UDA, ODM, Wiper/United Opposition, Independent/Mt Kenya Force) and its leader personas are not the 2022 candidate/party field and do not reproduce the official 2022 result. The coefficients encode broad regional political geography (Mount Kenya, urban youth, Luo/western/coastal coalition, northern rangelands) and are game constants, not a claim about individual voters or ethnic blocs. Local profiles are used only to project the game's simulated national poll onto counties; the national result remains the poll result.

## Presidential mode and boundaries

- **Configuration:** `KENYA` is in `PRESIDENTIAL_COUNTRIES` and `PRESIDENTIAL_SYSTEMS` as `two-round`. Its config carries `presidentialSpread: { thresholdPercent: 25, minRegions: 24 }`; the generic two-round national rule remains strict **>50%**. The game treats poll/result percentages as shares of valid votes cast; blank/rejected ballots are not modelled separately.
- **First round:** at the final poll, `finalizePresidentialElection` first projects the first-round vote onto all 47 counties, then checks both conditions: the leading candidate must have strictly more than 50% nationally and at least 25% (inclusive) in at least 24 of 47 counties. If either fails, the top two advance to a contained simulated runoff within the same flow (no separate second-round campaign), and the runoff winner with the most votes becomes President.
- **Setup and Methodology copy:** the summary reads **Two-round national vote · >50% and ≥25% in 24 of 47 counties**; the card, explainer and candidate explainer state the >50% + 25%-in-24-of-47-counties rule, the 30-day fresh election, the party-leader-as-candidate abstraction (no deputy-president running mate, primaries or nomination rules) and that the 47 counties are reporting/spread units rather than an electoral college. Spread-rule result notes list each candidate's qualifying county count out of 47, and use candidate wording rather than “ticket”.
- **Campaign, results and reveal:** the Campaign Desk shows a **County projection** over 47 counties using the existing local bloc composition and registered-voter weights, anchored so the weighted county average equals the national poll/result. Results show a 47-county map, selector, all-candidate shares and margin, candidate highlights, a 47-step Declaration Night reveal from widest lead to closest, and live declared-county bars converging on the national result. Saves keep the 47-county breakdowns, withdrawals and runoff data; Continue starts the next Kenya presidential election with the previous winner as incumbent.
- **What is not modelled:** the party-leader-as-candidate abstraction excludes running mates/deputy-presidential tickets, coalition/Azimio/Kenya Kwanza alliances, party primaries, candidate eligibility and nomination (Art. 137), the two-term limit, the Diaspora vote as a geographic unit, real constituency-level presidential tallies, the 30-day fresh-election campaign, cancellation/death rules (Art. 138(8)–(9)), tied-first runoff variants (Art. 138(6)), and simultaneous parliamentary elections. The game roster is the existing four-party Kenya roster, not the 2022 or 2027 candidate field.

## Verification and regeneration

Run from the `playground` root:

```bash
python3 scripts/build-kenya-district-data.py   # regenerates countries.KENYA only (atomic)
node scripts/verify-kenya-presidential.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`scripts/verify-kenya-presidential.mjs` (esbuild-bundled TypeScript, wired into `npm run verify` through `verify:presidential`) checks:

- support/system/config (`KENYA` in `PRESIDENTIAL_COUNTRIES`, two-round, `presidentialSpread` 25/24, county/county labels), setup summary/card/explainer/candidate explainer copy, and strict vs inclusive rule wording;
- official 2022 snapshot integrity: 47 counties, 22,110,015 registered voters, Diaspora row, national candidate totals, and the 39/34 county ≥25% counts;
- all five blocs positive and summing to 1, every county profile matching the documented heuristic, weighted national mix, and geographic extremes (Nairobi, Nyeri, Mandera, Siaya);
- geometry: 47 districts/units, weights, names, paths inside 1000×700, labels inside canvas, north-up/west-left orientation pairs, source URL/licence/limitations;
- projection: 47-county projection with varied profiles/leaders, 100% sums, weighted average anchored to national shares, 47 map units, 47-step reveal, declared-share convergence and 47-county highlights;
- rule fixtures on a deterministic 47-county equal-weight config: exact 50% runoff (spread met), exact 25% county inclusive with 24 qualifying counties winning round one, 23 qualifying counties forcing a runoff despite >50% national, exact 50% with 23 qualifying counties going to runoff, and missing breakdown failing closed;
- withdrawals, presidential save normalization/round-trip (no-runoff, runoff, legacy save without `system`, 47-county breakdowns, foreign-scope stripping, withdrawal preservation) and continuation into a new term.
