# Kenya — 47-county presidential map and 290-constituency National Assembly map

Kenya is offered with **two campaign layers** on one country entry in [`src/data/districts.json`](../../src/data/districts.json):

- **National Assembly (`parallel-mixed`)** — a bundled **290-constituency map** from the IEBC/OCHA Admin 2 layer (geoBoundaries `KEN ADM2`), with **290 single-member constituency FPTP districts** and **47 one-seat county groups** for the county woman seats, mapped onto the existing 47 counties. The game models **337 seats** (290 + 47); the real National Assembly has **349 voting members**. The 12 party-list nominated seats and their rules are documented but not modelled.
- **Presidential election** — the standalone campaign type using the preserved **47-county base map** from geoBoundaries `KEN ADM1` / RCMRD and the **constitutional county-spread rule** (>50% nationally and ≥25% in at least 24 of 47 counties, else a fresh election between the top two within 30 days; Constitution art. 138).

`modes` is **`["parallel-mixed", "national-pr"]`**. The 47-county base `districts` and `groups` remain the default layer for presidential projection, `national-pr` and county metadata; the `parallel-mixed` `modeLayers` entry swaps in the 290 constituencies and 47 county groups. The base 47-county presidential map, weights, spread configuration and presidential mechanics are unchanged by the National Assembly layer.

## Current Kenyan Parliament law and 2027 arrangements (checked 29 December 2026)

### National Assembly — 349 voting members

- **Constitution art. 97(1):** the National Assembly consists of **(a) 290 members**, each elected by registered voters of a **single-member constituency** (first past the post); **(b) 47 women**, each elected by registered voters of a **county**, each county constituting a single-member constituency; **(c) 12 members nominated by parliamentary political parties** according to their proportion of members of the National Assembly in accordance with **Article 90**, to represent special interests including youth, persons with disabilities and workers; and **(d) the Speaker**, who is an *ex officio* member.
- **349 voting members = 290 + 47 + 12** (excluding the Speaker; sources often describe 350 including the Speaker). A strict majority is **175 of 349**.
- **Nominated seats are proportional to seats won, not party votes.** Constitution art. 90(1) puts the art. 97(1)(c) seats on the basis of proportional representation by party lists; art. 90(3) allocates those seats to parties **in proportion to the total number of seats won by the party’s candidates at the general election**. Party lists must alternate male and female candidates in priority order (except the Senate women’s list) and reflect regional/ethnic diversity (art. 90(2)). Elections Act s. 34/36 implement the lists; independents cannot earn party-list seats. The 2022 election produced 12 nominated National Assembly members.
- **Game implementation:** the 290 constituency seats use the generic FPTP district engine. The 47 county woman seats are modelled as **47 one-seat county groups**, each covering the constituencies of one county, allocated by Hare quota/largest remainder from the summed projected constituency votes. For a one-seat group that is the **county-wide party vote leader** — mathematically a party-level approximation of the county-wide single-member contest, but without a separate county ballot, candidate-level county contests or tactical squeeze. **The 12 nominated seats, Article 90 party-list allocation, special-interest categories, closed-list ordering, coalition/party symbol rules and the Speaker are not modelled.** The game chamber is therefore **337 modelled seats** (majority 169), not 349; every game majority and coalition check uses 337/169. The layer description and source notes state this explicitly.

### Senate — 67 voting members

- **Constitution art. 98(1):** the Senate consists of **(a) 47 members** elected by registered voters of the counties (one per county, each a single-member constituency); **(b) 16 women** nominated by political parties according to their proportion of the 47 elected senators under Article 90; **(c) 2 members**, one man and one woman, representing youth; **(d) 2 members**, one man and one woman, representing persons with disabilities; and **(e) the Speaker**, *ex officio*. That is **67 voting members = 47 + 16 + 2 + 2** (excluding the Speaker).
- **Not modelled as a campaign mode in this update.** The 47 elected Senate seats could map onto the 47-county base as FPTP districts, but the 20 nominated seats and their proportional party-list allocation are not supported by the generic engine without inventing a separate tier. The Senate is therefore documented here and in the source notes, not offered as a misleading 47-seat or 67-seat approximation.

### 2027 general election and boundary review

- **Polling day: Tuesday 10 August 2027.** Constitution art. 101(1) fixes parliamentary and presidential elections on the second Tuesday of August every fifth year. IEBC’s *Critical Timelines for the 2027GE* (25 August 2026) gives the 2027 polling day as 10 August 2027, with campaigning 29 May–7 August 2027, party primaries concluded by 8 May 2027 and candidate registration from 29 May to 11 June 2027.
- **The same 290 constituencies and 1,450 wards are used in 2027.** On **27 January 2026** IEBC announced a phased approach to boundary review and stated that **no constituency or ward boundaries will be reviewed before the 2027 General Election**; substantive delimitation is deferred until after 2027 using legally validated population data (press release PR019/270126). IEBC cited the absence of Commissioners in 2023–2025, the High Court invalidation of 2019 census data for Garissa, Wajir and Mandera (and pending appeal), the Supreme Court advisory opinion, and Constitution art. 89(4)’s requirement that a review intended to apply to a general election be completed at least 12 months before it. Constitution art. 89(1) caps constituencies at **290**; any future review can only change names and boundaries, not the number, without a constitutional amendment. The 2012 constituency boundaries (used in 2013, 2017 and 2022) therefore remain in force for 2027. The map uses the existing 290 constituencies and does not anticipate post-2027 delimitation.
- **Register of voters:** the 2022 certified register was **22,120,458** nationally, including **22,102,532** in the 290 constituencies (the separate prison and Diaspora entries account for the difference; the 47-county presidential declaration counted 22,110,015 by allocating prison polling stations to counties). IEBC press release **PR050/151226** (15 December 2026) reports **25,442,749 registered voters as at 8 December 2026**; its **290-constituency table sums to 25,425,975** (the remainder is outside the constituency table). These are **interim status figures, not the final certified 2027 register**: an independent register audit was planned for 15 February–16 March 2027 with publication of the final register in the Kenya Gazette afterwards, and Enhanced Continuous Voter Registration phase II was scheduled for 11 January–9 February 2027.
- **2027 roster refresh.** The roster was updated on 31 December 2026: UDA / William Ruto, ODM / Oburu Oginga (succeeding the late Raila Odinga), Wiper Democratic Movement – Kenya / Kalonzo Musyoka, Mt Kenya Force / Rigathi Gachagua, and Jubilee Party / Fred Matiang’i. It is still a playable game roster rather than an official 2027 candidate field; party primaries, new movements such as Linda Mwananchi and final coalition structures were still ahead, and the country’s `hos` remains William Ruto as incumbent President.

### Sources (checked 29 December 2026)

- **Constitution of Kenya, 2010:** arts. 90 (allocation of party-list seats), 97 (National Assembly membership), 98 (Senate membership), 101 (election date), 138 (presidential election). Texts checked via Kenya Law (`https://new.kenyalaw.org/akn/ke/act/2010/constitution/eng@2022-12-31`), KLRC (`https://www.klrc.go.ke/index.php/constitution-of-kenya/123-chapter-eight-the-legislature/part-2-composition-and-membership-of-parliament/265-97-membership-of-the-national-assembly`), SheriaPlex (`https://www.sheriaplex.com/kenya-acts/296-article-97-of-the-constitution-of-kenya-membership-of-the-national-assembly`, Article 90 at `/289-article-90-of-the-constitution-of-kenya-allocation-of-party-list-seats`), Kenya Parliament (`https://parliament.go.ke/the-senate/house-business/role-and-membership-of-the-senate`), and Elections Act s. 34/36 (`https://new.kenyalaw.org/akn/ke/act/2011/24/eng%402022-12-31`).
- **IEBC 2022 presidential declaration (15 August 2022):** *Declaration of Results for the Election of President of the Republic of Kenya at the National Tallying Centre*, <https://www.iebc.or.ke/uploads/resources/QLTlLJx0Vr.pdf> — 47 county totals, Diaspora row and national aggregate.
- **IEBC 2022 constituency register / registered voters:** <https://www.iebc.or.ke/docs/rov_per_constituency.pdf> (290 constituencies, 22,102,532 registered voters; Gazette Notice 7290, 21 June 2022).
- **IEBC 2022 elected National Assembly members:** Kenya Gazette Notice 9950, 23 August 2022, and corrigenda (Gazette Notice 10533/10535), <https://www.iebc.or.ke/uploads/resources/p3sivVm8LM.pdf>; 290 declared constituency winners and their official votes/parties (four postponed constituency elections held 29 August 2022 under Gazette Notice 9948). Full all-candidate 2022 MP vote breakdowns from the Kura254 historical-results archive snapshot 2026-09-11, <https://kura254.com/open-data>, which credits IEBC’s final 2022 GE results workbook; cross-checked against Gazette Notice 9950 (all 290 winning parties agree; 13 winning-vote differences are recorded in the reference snapshot).
- **IEBC 2026 register status and 2027 timeline:** IEBC press release **PR050/151226**, 15 December 2026, <https://www.iebc.or.ke/uploads/resources/5b068272ae82138e.pdf>; IEBC *Critical Timelines for the 2027GE*, 25 August 2026, <https://www.iebc.or.ke/news/?Critical_Timelines_for_the_2027GE>; IEBC press release **PR019/270126**, 27 January 2026, <https://www.iebc.or.ke/uploads/resources/jmFjJrsim3.pdf>; Nation, “How IEBC decision to defer boundaries review will affect 2027 polls” (27 January 2026).
- **Geometry:** base counties from geoBoundaries **KEN ADM1** (`geoBoundaries-KEN-ADM1_simplified.geojson`, boundary year 2020, source RCMRD GeoPortal / Africa GeoPortal, licence Public Domain; <https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM1/>). Constituencies from OCHA COD-AB Kenya Admin 2 / geoBoundaries **KEN ADM2** simplified (`geoBoundaries-KEN-ADM2_simplified.geojson`, 290 features, boundary canonical “Sub-Counties”, source IEBC / OCHA ROSEA, boundary year 2020, last edit 3 July 2018; OCHA data CC BY 3.0 IGO, geoBoundaries project data CC BY 4.0; <https://www.geoboundaries.org/api/current/gbOpen/KEN/ADM2/>, HDX COD-AB <https://data.humdata.org/dataset/cod-ab-ken>). Name mapping and county assignment come from IEBC/OCHA Admin 2 names and the official IEBC county/constituency table.
- **Roster sources:** The Star, 19 and 28 December 2026 (ODM leadership under Oburu Oginga after Raila Odinga’s death; party changes), and Nation, 24 December 2026 (2026 party/coalition shifts). These informed the 31 December 2026 roster refresh; the game still simplifies party structures and does not treat every movement as a separate party.

## National Assembly map data and provenance

- **290 constituencies:** every IEBC constituency code and official name from the 2022 register (1 Changamwe … 290 Mathare), grouped by the official 47 counties. The OCHA COD-AB / geoBoundaries Admin 2 layer has 290 IEBC-created polygons; 12 feature names use older spellings and are mapped to the official IEBC names:

  | ADM2 feature name | Official IEBC constituency name |
  | --- | --- |
  | Buret | Bureti |
  | Cental Imenti | Central Imenti |
  | Dagoretti | Dagoretti South |
  | Kilimani | Dagoretti North |
  | Dujis | Garissa Township |
  | Gachoka | Mbeere South |
  | Homa Bay | Homa Bay Town |
  | Lunga Lunga | Lungalunga |
  | Mukurweni | Mukurweini |
  | Mwingi East | Mwingi Central |
  | Nithi | Chuka/Igambang’ombe |
  | Siakago | Mbeere North |

  All other 278 feature names match the official IEBC names directly. The HDX COD-AB Admin 2 metadata notes one historical overlap between Belgut and Konoin that was resolved by the data provider; the layer is simplified display geometry, not a certified IEBC GIS shapefile. **`mapKind` remains `"admin"`** for the country entry because both the 47-county base layer and the simplified OCHA/geoBoundaries Admin 2 constituency layer are administrative/COD geometry rather than official IEBC GIS electoral-boundary files. Provenance, licence and the distinction from official electoral GIS are recorded in `source` and `modeLayers["parallel-mixed"].source`.
- **Projection and layout:** north-up equirectangular at the mean latitude of the 290-feature layer (`x = lon × cos(mid_lat)`, `y = −lat`), fitted into the shared **1000 × 700** viewBox with **24** units padding, Shapely topology-preserving simplification tolerance **0.25** SVG units, polygons under 0.15 px² dropped (always keeping each feature’s largest polygon). Labels are representative points of each constituency’s largest retained polygon; every path and label is inside the canvas. Total path length is ~179,929 characters over 290 features. No inset panels were used.
- **Weights:** each constituency’s `weight` is the official IEBC **registered-voter status count at 8 December 2026** by constituency (PR050/151226; 290 constituencies sum **25,425,975**; official headline total **25,442,749** includes entries outside the constituency table). These are interim status counts, not the final certified 2027 register; the final register was due after the February–March 2027 audit and ECVR phase II. The base 47-county presidential layer keeps its separate 2022 county weights (22,110,015; Diaspora excluded).
- **County groups:** 47 groups, one per county, each with `seats: 1` and `allocation: "hare-largest-remainder"`, listing all constituencies in that county (e.g. Mombasa: Changamwe, Jomvu, Kisauni, Nyali, Likoni, Mvita). The group names are `"<County> County woman representative"`. The 290 districts carry `region` equal to their official county name, `nation: "Kenya"`, and `id` in the stable form `ke-<code>-<slug>` (e.g. `ke-001-changamwe`).

## Local bloc profiles (National Assembly)

The five game blocs are `hustler_nation_loyalists`, `gen_z_tribeless_activists`, `mount_kenya_pragmatists`, `broad_based_coalitionists` and `marginalized_pastoralists`. The 290 constituency profiles are a **documented curated heuristic**, not survey data, census microdata, polling or a forecast of 2027. The reference inputs are in [`scripts/data/kenya-constituencies-2027.json`](../../scripts/data/kenya-constituencies-2027.json).

Each constituency profile is built deterministically:

1. **County baseline.** Start from the county’s existing five-bloc profile in the 47-county map: the documented 2022 county presidential vote heuristic with Mount Kenya (`mt`), arid/semi-arid (`asal`) and `urban` coefficients (`derive_blocs` in the builder).
2. **2022 National Assembly party signal.** Take the constituency’s 2022 MP candidate party votes (all 2,134 candidates, aggregated by party label/IND; 71 party labels) and the county-wide pooled party votes for the same 2022 MP results. Fold each party through the documented matrix in the reference JSON (`profileHeuristic.partyBlocWeights`; unlisted parties and independents use `defaultPartyBlocWeights`). Add **0.75 × (constituency signal − county signal)** to the county baseline. The named party vectors (all sum to 1) are:

   | Party key | Hustler | Gen Z | Mt Kenya | Broad | Pastoral |
   | --- | ---: | ---: | ---: | ---: | ---: |
   | UDA | 0.50 | 0.08 | 0.18 | 0.18 | 0.06 |
   | ODM | 0.06 | 0.22 | 0.05 | 0.59 | 0.08 |
   | JP | 0.20 | 0.16 | 0.28 | 0.28 | 0.08 |
   | WDM | 0.06 | 0.20 | 0.06 | 0.61 | 0.07 |
   | DAP-K | 0.08 | 0.20 | 0.06 | 0.58 | 0.08 |
   | ANC | 0.22 | 0.16 | 0.08 | 0.46 | 0.08 |
   | FORD-KENYA | 0.24 | 0.14 | 0.06 | 0.48 | 0.08 |
   | KANU | 0.30 | 0.12 | 0.10 | 0.30 | 0.18 |
   | UDM | 0.24 | 0.10 | 0.06 | 0.20 | 0.40 |
   | MCCP | 0.22 | 0.18 | 0.10 | 0.40 | 0.10 |
   | TSP | 0.35 | 0.10 | 0.25 | 0.22 | 0.08 |
   | PAA | 0.28 | 0.10 | 0.05 | 0.22 | 0.35 |
   | KUP | 0.20 | 0.12 | 0.08 | 0.35 | 0.25 |
   | UPIA | 0.25 | 0.10 | 0.05 | 0.25 | 0.35 |
   | NAPK | 0.10 | 0.20 | 0.05 | 0.55 | 0.10 |
   | IND | 0.22 | 0.22 | 0.12 | 0.30 | 0.14 |
   | default/other | 0.22 | 0.18 | 0.10 | 0.36 | 0.14 |

3. **2026 youth signal.** Add **0.5 × (constituency youth share − county youth share)** to `gen_z_tribeless_activists`, where youth share is the 18–35 registered-voter count divided by total registered voters in the 8 December 2026 register status by constituency, and the county share is weighted by the same 2026 totals. The offset is subtracted from the other four blocs in proportion to their raw values.
4. **Floor and rounding.** Raise any bloc below 1% to 1% of the raw total, normalise, and round to four decimals with the residual on `marginalized_pastoralists`.

The resulting registered-voter-weighted national mix (2026 weights) is **hustler nation loyalists 33.2%, Gen Z tribeless activists 17.0%, Mount Kenya pragmatists 12.0%, broad-based coalitionists 34.2%, marginalized pastoralists 3.6%**, close to the 2022-county mix because the county baseline anchors regional geography. All 290 rounded profiles are distinct (no duplicate profiles). Spot checks pinned in the verifier: Westlands and Embakasi East lean `gen_z_tribeless_activists`; Nyeri Town leans `mount_kenya_pragmatists`; Mandera West and Tiaty carry strong `marginalized_pastoralists`; Alego Usonga and Bondo lean `broad_based_coalitionists`; Soy leans `hustler_nation_loyalists`; Kisumu Central carries an urban Gen Z share. These are game modelling constants, not a claim about individual voters or ethnic groups, and the game’s five-party roster does not reproduce the 2022 or 2027 party field.

### 2022 MP result reference caveat

The official Kenya Gazette Notice 9950 lists only elected MPs with their party and votes. The full all-candidate 2022 National Assembly vote breakdown used for the party-vote signal comes from the **Kura254 historical-results archive** (snapshot 2026-09-11; credited to IEBC’s final 2022 GE RESULTS workbook). Cross-checks in the verifier and reference snapshot show **every winning party agrees with Gazette Notice 9950 in all 290 constituencies**, while the archive winning-candidate vote differs from the Gazette printed winner vote in **13 constituencies** (Garsen, Wajir North, Eldas, Mwea, Marakwet East, Kuresoi North, Kabuchai, Webuye East, Kisumu East, Nyando, Rangwe, Embakasi East, Mathare). The official Gazette winner name, party and vote are stored in each constituency’s `mp2022` metadata; `mp2022.parties` preserves the archive party-vote totals used for shares. The archive has 2,134 candidates and 71 party labels plus independents; one zero-vote CPK row in Malindi is omitted. These 2022 data are reference geography only and are not replayed as a saved initial campaign.

## Base county profiles and 2022 presidential data (full details)

The 47 county profiles remain the documented curated heuristic from the 2022 presidential declaration, not survey, census or official bloc data:

- Let `r` = Ruto share, `o` = Odinga share and `m = 1 − r − o` = Wajackoyah + Waihiga share of the county’s four-candidate vote.
- `mt = 1.0` for Mount Kenya core counties (Kiambu, Murang’a, Kirinyaga, Nyeri, Nyandarua, Embu, Tharaka-Nithi, Meru); `mt = 0.35` for Nakuru and Laikipia; `0` otherwise.
- `asal = 1` for the curated northern/rangeland county set (Turkana, Marsabit, Mandera, Wajir, Garissa, Isiolo, Samburu, West Pokot, Baringo, Laikipia, Narok, Kajiado, Tana River); `0` otherwise.
- `urban` values: Nairobi 1.0, Mombasa 0.9, Kisumu 0.65, Nakuru 0.55, Uasin Gishu and Kiambu 0.5, Machakos 0.4, Kajiado and Kilifi 0.35, Kakamega 0.25, Meru/Bungoma/Kisii/Laikipia/Nyeri/Trans Nzoia 0.2, Busia/Homa Bay/Migori/Kwale/Taita Taveta/Garissa 0.15, Siaya/Lamu/Marsabit/Isiolo/Wajir/Mandera/Turkana 0.1; default 0.05.
- Allocation formulas before the floor and normalisation:

  | Bloc | Formula |
  | --- | --- |
  | `hustler_nation_loyalists` | `r × (1 − (0.02 + 0.55mt) − (0.01 + 0.16asal) − (0.05 + 0.12urban) − 0.03) + 0.03o + 0.12m` |
  | `gen_z_tribeless_activists` | `r × (0.05 + 0.12urban) + o × (0.10 + 0.45urban) + 0.55m` |
  | `mount_kenya_pragmatists` | `r × (0.02 + 0.55mt) + o × (0.02 + 0.10mt) + 0.03m` |
  | `broad_based_coalitionists` | `0.03r + o × (1 − (0.02 + 0.10mt) − 0.18asal − (0.10 + 0.45urban) − 0.03) + 0.20m` |
  | `marginalized_pastoralists` | `r × (0.01 + 0.16asal) + 0.18asal × o + 0.10m` |

- Any bloc below 1% of the county’s raw total is raised to **1%** before renormalisation so every county carries all five blocs; shares are rounded to 4 decimal places with the last bloc adjusted to sum to 1. The resulting registered-voter-weighted national mix is **hustler nation loyalists 33.0%, Gen Z tribeless activists 17.3%, Mount Kenya pragmatists 12.1%, broad-based coalitionists 34.4%, marginalized pastoralists 3.2%**.
- **Official-PDF caveat:** the 15 August 2022 presidential declaration’s printed `TOTAL VALID VOTES` column for Kilifi (285,496) and West Pokot (173,705) is 10 and 100 votes above the sum of the four candidate vote columns (285,486 and 173,605), and its national printed total valid votes is 14,213,137 versus the 14,213,027 candidate sum. The snapshot preserves the printed figures; county bloc normalisation uses the sum of the four candidate columns and excludes the Diaspora row (10,443 registered voters; 5,988 valid votes; 44 rejected ballots). County candidate totals plus Diaspora match the official national candidate totals exactly: Ruto 7,176,141, Odinga 6,942,930, Wajackoyah 61,969, Waihiga 31,987. County winners in 2022: Ruto 20 counties and Odinga 27; Ruto reached 25% in 39 counties and Odinga in 34 (reference facts, not a game prediction).

## National Assembly mode configuration and limitations

- **Mode and copy:** `modeInfo["parallel-mixed"]` labels the mode **National Assembly** with summary `337 modelled seats (349 constitutional) · 290 constituency FPTP + 47 county women · 12 nominated not modelled · 169 majority`. The description states the constitutional composition, that the 12 nominated seats and Senate are not modelled, that county woman seats are one-seat county groups, and that the 2027 election uses the same 290 constituencies after IEBC deferred boundary review.
- **Allocation mechanics:** `allocateDistrictSeats("parallel-mixed", …)` runs the shared FPTP engine for each of the 290 constituency districts (with tactical squeeze and local incumbency) and allocates each of the 47 one-seat county groups from the **raw unsqueezed** summed party votes of the constituencies in that county by Hare quota/largest remainder; the tiers are added without compensation. In a one-seat group the highest county-wide party vote wins the seat. District and group seats sum to 337; a strict game majority is 169.
- **Atlas and Declaration Night:** regions are the 47 counties; each county aggregate shows its constituency seats plus its county woman seat (for example Nairobi 17 + 1 = 18; Mombasa 6 + 1 = 7); all regions sum to 337. The Declaration Night plan declares the 290 constituency winners first and then the 47 county woman seat waves as separate one-seat group awards (no district re-declaration), 337 steps in total.
- **Saves:** National Assembly results normalize as mode `parallel-mixed` with 337 total seats, 290 district results and 47 group results; wrong total seats, wrong group seat counts, missing groups, inconsistent party totals and double-winner FPTP districts are rejected. Presidential saves remain mode `national-pr` with the 47-county base layer and two-round county-spread results (covered by the Kenya presidential verifier).
- **What is not modelled:** the 12 nominated seats and Article 90 party-list allocation/closed lists/gender alternation/special-interest categories; the Senate (67 voting members) and its 20 nominated seats; separate candidate-level ballots for constituency MP, county woman representative, senator, governor, president and MCA; split-ticket voting; candidate names and party primaries/nomination rules; coalitions and party symbols; the Speaker ex officio; and the final certified 2027 register (weights are 8 December 2026 interim status) or post-2027 boundary delimitation. The game’s five-party roster is a playable simplification of the 2027 field (see the roster note above).

## Presidential map and mode (preserved 47-county layer)

- **Current law checked 29 December 2026 — Constitution art. 138.** Art. 138(3) provides for secret ballots and IEBC tallying/verification/declaration. Art. 138(4) declares a candidate elected President only with **(a) more than half of all votes cast nationally** and **(b) at least twenty-five per cent of the votes cast in each of more than half of the 47 counties** (at least **24 counties**). “More than half” of 47 is more than 23.5, so 24 counties; the national test is strict **>50%**, the county test inclusive **≥25%**. The game implements this as `presidentialSpread: { thresholdPercent: 25, minRegions: 24 }` over 47 county units combined with the generic strict >50% first-round rule. Art. 138(5)–(7) provides a fresh election within 30 days between the top two (or tied greatest candidates) if no one meets both conditions; the game models the shared contained two-round runoff. Art. 138(8)–(9) cancellation/death, a sole candidate (Art. 138(1)) and tied-first details are not separately simulated beyond the shared framework and deterministic tie-breaks.
- **2022 official precedent.** The IEBC declaration of 15 August 2022 records William Ruto (UDA) **7,176,141 votes (50.49%)** with at least 25% in **39** counties, and Raila Odinga (Azimio) **6,942,930 (48.85%)** with at least 25% in **34** counties; George Wajackoyah received 61,969 (0.44%) and David Waihiga 31,987 (0.23%). Ruto met both conditions and was declared elected in the first round. The 2022 figures are reference geography only; the game’s five-party roster does not replay 2022 and does not represent a full 2027 candidate roster.
- **Base map geometry:** 47 county polygons from geoBoundaries **KEN ADM1** simplified (RCMRD GeoPortal / Africa GeoPortal, boundary year 2020; `Tharaka` mapped to Tharaka-Nithi, `Nairobi` to Nairobi; licence Public Domain / geoBoundaries CC BY 4.0). Same north-up equirectangular projection and 1000 × 700 layout, simplification tolerance 0.35 as before; 47 labels/paths inside canvas; ~60,752 path characters. Base **weights** are official IEBC 2022 registered voters by county from the 15 August 2022 declaration, summing **22,110,015**; the declaration’s separate **Diaspora** row (10,443 registered voters; 5,988 valid votes; 44 rejected ballots) has no polygon and is excluded (national total including Diaspora 22,120,458). **`mapKind: "admin"`**: county polygons are administrative/COD, not an official IEBC electoral-boundary layer; the 47 counties are the constitutional county-spread units.
- **Base county bloc profiles:** the existing documented curated heuristic from 2022 county presidential votes plus Mount Kenya/ASAL/urban coefficients remains unchanged (full formulas are in the appendix above and in `derive_blocs` in the builder plus the reference snapshot). Registered-voter-weighted national county mix: hustler nation loyalists 33.0%, Gen Z tribeless activists 17.3%, Mount Kenya pragmatists 12.1%, broad-based coalitionists 34.4%, marginalized pastoralists 3.2%. Pinned spot checks: Nairobi leans `gen_z_tribeless_activists`, Nyeri `mount_kenya_pragmatists`, Mandera `marginalized_pastoralists`, Siaya `broad_based_coalitionists`. The same county profiles are the starting baseline for the 290 National Assembly profiles.
- **Presidential campaign behaviour:** Kenya remains in `PRESIDENTIAL_COUNTRIES` and `PRESIDENTIAL_SYSTEMS` as `two-round` with spread 25%/24 and county/county labels. At the final poll `finalizePresidentialElection` projects the first-round vote onto all 47 counties and checks both conditions; if either fails the top two advance to a contained simulated runoff. Campaign Desk and results show the 47-county projection/map, 47-step Declaration Night reveal, declared-county bars, save/continuation support and the existing copy (summary **Two-round national vote · >50% and ≥25% in 24 of 47 counties**; 30-day fresh election; party-leader-as-candidate abstraction; no running mate/deputy-president ticket, primaries, coalition tickets, candidate eligibility, two-term limit, Diaspora geographic unit, real constituency-level presidential tallies or simultaneous parliamentary elections).
- **Verification of preservation:** the presidential verifier checks the base 47-county layer still has its 47 units, weights 22,110,015, spread 25/24, projected 47-county averages anchored to national shares, 47-step reveal, all rule boundary fixtures and presidential saves/continuation, and that `national-pr` returns the same 47-county base layer rather than the parliamentary layer.

## Regeneration and verification

Reference snapshots:
- [`scripts/data/kenya-counties-2022.json`](../../scripts/data/kenya-counties-2022.json) — official 2022 county presidential declaration, 47 counties, 22,110,015 county registered voters, Diaspora row and county candidate totals.
- [`scripts/data/kenya-constituencies-2027.json`](../../scripts/data/kenya-constituencies-2027.json) — 290 official IEBC constituency codes/names/counties, 2022 constituency register (22,102,532), 2026 register status/youth counts by constituency (25,425,975 total; official headline 25,442,749), 2022 MP winner metadata (Gazette Notice 9950), full 2022 MP candidate party votes from the Kura254 archive, the 13 Gazette/archive winner-vote differences, the party-to-bloc matrix and the profile heuristic constants/sources.

Run from the `playground` root:

```bash
python3 scripts/build-kenya-district-data.py   # regenerates countries.KENYA base + modeLayers atomically
node scripts/verify-kenya-districts.mjs        # 290-constituency layer, profiles, groups, save, Atlas, reveal
node scripts/verify-kenya-presidential.mjs     # preserved 47-county presidential layer/rule/saves
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The builder downloads/caches geoBoundaries KEN ADM1 and ADM2 simplified GeoJSON under `/tmp/opencode/geo/kenya/` if absent, verifies the 290-feature/47-feature coverage and official names, preserves all other countries and top-level fields, and replaces only `countries.KENYA`.

`scripts/verify-kenya-districts.mjs` checks: mode/copy/seat count (337 modelled of 349; 169 majority; 12 nominated not modelled; Senate 67 not offered); preserved base 47-county layer/spread/weights; 290 official constituency names/IDs/counties/weights; geometry paths/labels inside 1000×700, north-up/west-left orientation, source/licence/mapKind; 47 county groups partitioning all 290 constituencies with one seat each; 2022/2026 reference totals and 13 Gazette/archive differences; recomputation of all 290 five-bloc profiles from the reference and county base (distinct profiles, weighted mix, geographic spot checks); allocation fixtures (uniform/varied county leaders/no compensation/zero-vote guard); save normalization round-trip and corruption rejection; Atlas 337 seats/169 majority/47 regions; and the 337-step Declaration Night reveal plan.

`scripts/verify-kenya-presidential.mjs` (updated for the new two-mode list while preserving the base layer) checks the 47-county presidential map, official 2022 declaration data, county five-bloc profiles, projection/reveal mechanics, the >50% + ≥25% in 24/47 county rule boundaries, withdrawals, saves and continuation. The parent integration should wire `verify-kenya-districts.mjs` into the global `verify:districts` list alongside the existing presidential verifier.
