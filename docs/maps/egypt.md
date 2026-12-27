# Egypt — 27 governorates presidential projection map

Egypt has a standalone **two-round presidential election** campaign in the game. The map in `countries.EGYPT` of [`src/data/districts.json`](../../src/data/districts.json) contains the **27 governorates** from geoBoundaries `EGY ADM1` as administrative/presidential projection units (`presidentialUnit: "district"`, `presidentialUnitLabels: { one: "governorate", many: "governorates" }`, `mapKind: "admin"`). Egypt has no district-based parliamentary mode in the game: the governorates are an analytical layer for the presidential election only, and `modes` is `["national-pr"]`.

## Presidential election rules checked 27 December 2026

- **Direct secret ballot and absolute majority.** The Constitution of the Arab Republic of Egypt (2014, as amended by the April 2019 referendum), **Article 143**, provides that the President is elected by direct secret ballot with an **absolute majority of valid votes** (*الأغلبية المطلقة لعدد الأصوات الصحيحة*) and that the procedures are regulated by law. **Law No. 22 of 2014 on Regulating the Presidential Elections**, Article 1, repeats direct public secret voting by voters registered in the voter database, and **Article 39** proclaims the elected President as the candidate obtaining the absolute majority of valid votes. "Absolute majority" means **strictly more than 50%** of valid votes.
- **Runoff.** **Law No. 22 of 2014, Article 39** provides that if no candidate obtains an absolute majority, a second round is held **after at least seven days** (*بعد سبعة أيام على الأقل*) between the two candidates with the highest valid-vote totals. If a third candidate ties the second in valid votes, that candidate also participates; the candidate with the most valid votes in the runoff is proclaimed the winner. The game models the ordinary top-two runoff only (see limitations).
- **Term and eligibility.** **Constitution Article 140** (as amended 2019) sets a **six-year term** and limits the President to **two consecutive terms**; the term begins the day after the predecessor's term ends, election procedures begin at least 120 days before the term ends, and the result must be announced at least 30 days before the term ends. **Article 141** requires an Egyptian citizen born to Egyptian parents, no other nationality held by the candidate, parents or spouse, civil and political rights, military service or lawful exemption, and an age of at least 40 on the day candidacy registration opens. **Article 142** requires either the recommendation of 20 elected House members or endorsements from at least **25,000 eligible voters in at least 15 governorates**, with at least **1,000 endorsements in each** of those governorates; no voter may support more than one candidate.
- **Administration.** **Law No. 198 of 2017** (Official Gazette 30 bis (b), 1 August 2017) replaced references to the Presidential Elections Committee / High Elections Committee with the **National Elections Authority (NEA)** and repealed Chapter 2 (candidate nomination provisions, arts. 3–9) of Law 22/2014, leaving candidacy governed by the Constitution and the other law provisions. No later amendment changing the direct secret ballot, absolute-majority rule or top-two runoff was identified as of 27 December 2026.
- **Last election and next election.** The NEA held the 2023 presidential election on **10–12 December 2023** (expatriate voting 1–3 December). The official national result was **44,288,361 valid votes**, with Abdel Fattah el-Sisi 39,702,451 (89.65%), Hazem Omar 1,986,352 (4.49%), Farid Zahran 1,776,952 (4.01%) and Abdel-Sanad Yamama 822,606 (1.86%); invalid ballots 489,307, total votes 44,777,668, registered voters 67,032,438 and turnout 66.80%. El-Sisi was inaugurated for his third six-year term on 2 April 2024. The next regular presidential election is therefore expected in **2030** (the term runs to April 2030); no official election date had been published as of 27 December 2026. In October 2026 President el-Sisi publicly stated that his term would end in 2030 and ruled out constitutional changes; no election-law change had been enacted.
- **What is not modelled.** Candidate nomination and vetting (20 MPs / 25,000 endorsements across 15 governorates), eligibility, term limits and the two-consecutive-term limit, the ban on party office while President, candidate registration and appeals, state/media dominance and the wider competitiveness limitations of Egyptian elections, campaign finance and airtime, voting over multiple days, expatriate voting arrangements, blank/null ballots as a separate category, and the third-candidate-ties-second runoff rule are not simulated.
- **Sources (checked 27 December 2026):**
  - Constitution of the Arab Republic of Egypt (2014, amended 2019), official NEA PDF: <https://www.elections.eg/images/pdfs/laws/Constitution_2014.pdf>; English articles 139–143 via State Information Service: <https://www.sis.gov.eg/section/275/9615?lang=en-us>.
  - Law No. 22 of 2014 on Regulating Presidential Elections, official NEA English translation: <https://www.elections.eg/images/pdfs/laws/preselect-22_2014_en.pdf> (arts. 1, 18, 36, 38–39); Arabic official text via ConstitutionNet: <https://constitutionnet.org/sites/default/files/law_22_of_2014-presidential_elections.pdf>; International IDEA/ACE Project English translation: <https://aceproject.org/ero-en/regions/mideast/EG/egypt-presidential-decision-no-22-2014-on/view>; Law No. 198 of 2017 amending references and repealing arts. 3–9: <https://www.elections.eg/images/pdfs/laws/preselect-22_2014_en.pdf> / <https://alhasswalawfirm.com/law-library/law-22-2014>.
  - NEA, *نتيجة الانتخابات الرئاسية 2024 بالمحافظات* (2023 presidential election results by governorate, including the per-governorate data files under `/static/pres_2024_result_by_gov/data/`): <https://www.elections.eg/2023-09-19-22-59-19/pres-2024-mob/2024>; NEA national results declaration PDF (18 December 2023): <https://www.elections.eg/images/pdfs/qarar%202024/39%20%202023.pdf>.
  - Central Agency for Public Mobilization and Statistics (CAPMAS), population clock and governorate estimates reported 19 September 2026: <https://egypttoday.com/Article/1/149579/Egypt%E2%80%99s-domestic-population-reaches-109-5-Million-CAPMAS>; CAPMAS portal: <https://www.capmas.gov.eg/>.
  - 2020 parliamentary election context (four party-list constituencies used only as geographic cross-check for the regional heuristic): NEA 2020 House archive <https://www.elections.eg/archive/house-2020>; Wikipedia summary of the 2020 election and its Cairo/Central and Southern Delta, Northern/Central and Southern Upper Egypt, Western Delta and Eastern Delta PR constituencies: <https://en.wikipedia.org/wiki/2020_Egyptian_parliamentary_election>.
  - 2025 parliamentary context (Nation's Future Party 227 of 568 elected seats; 32.41% turnout) and October 2026 statements on the 2030 end of term: State Information Service <https://sis.gov.eg/en/media-center/news/nea-reports-3241-voter-turnout-as-egypt-completes-longest-parliamentary-election>, Al Arabiya <https://english.alarabiya.net/News/middle-east/2026/10/17/egypt-s-alsisi-says-his-presidency-will-end-in-2030>.

## Map provenance and derivation

| Item | Value |
| --- | --- |
| Output | `countries.EGYPT` in `src/data/districts.json` |
| Geometry | 27 governorate polygons from **geoBoundaries `EGY ADM1`** simplified GeoJSON, boundary source OpenStreetMap / Wambacher, boundary year 2017: <https://www.geoboundaries.org/api/current/gbOpen/EGY/ADM1/> |
| Licence | **Open Database License (ODbL) 1.0** (geoBoundaries EGY ADM1) |
| Cache | `/tmp/opencode/geo/egypt/egy-adm1.geojson` (not committed) |
| Map kind | `mapKind: "admin"` — administrative governorates, not official electoral boundaries |
| Projection | North-up equirectangular at the geometry's mean latitude (26.838°N): `x = lon × cos(26.838°)`, `y = −lat`, fitted into the shared `1000 × 700` viewBox with 24 px padding |
| Simplification | Shapely topology-preserving simplification at 0.4 px; tiny parts below 0.15 px² dropped, largest part kept; representative points of each largest retained part become label anchors |
| Output size | 27 paths, **21,138 path characters** (largest: Red Sea, 5,059 characters) |
| Unit words | `presidentialUnit: "district"`, labels `governorate` / `governorates` |
| Seat groups | One metadata group `egypt` listing all 27 governorates with `seats: 1`; not offered as a district allocation mode |
| Builder | [`scripts/build-egypt-district-data.py`](../../scripts/build-egypt-district-data.py) reads [`scripts/data/egypt-2023.json`](../../scripts/data/egypt-2023.json), replaces only `countries.EGYPT` atomically, and preserves every other country and top-level field |
| Verifier | [`scripts/verify-egypt-districts.mjs`](../../scripts/verify-egypt-districts.mjs), wired into `npm run verify` |

The geoBoundaries source spells `Gharbiyya Governorate` (mapped to **Gharbia**), `Monufia Governorate` (mapped to **Menoufia**), `Al Sharqia Governorate` (mapped to **Sharqia**), and contains the typos `Minya Governate` and `Luxor Governate`; all 27 are mapped explicitly by `shapeName` in the builder. No inset is needed: the map fills the width of the shared canvas, with the Western Desert and Nile Valley clearly separated and Cairo/Giza/Qalyubia/Damietta/Port Said kept as clickable governorate polygons and distinct representative-point labels.

## Population weights

Weights are **CAPMAS September 2026 governorate population estimates** as reported on 19 September 2026, rounded by CAPMAS/reporting for the larger governorates. They total **109,533,500** (the CAPMAS population clock read 109,540,965 on 19 September 2026; rounding accounts for the difference). These are population weights, not registered-electorate weights: the NEA governorate result page gives 2023 turnout and valid votes per governorate but not a governorate registered-voter table, while the national registered roll was 67,032,438. The weights drive voter assignment and the national anchoring of governorate projections.

| Governorate | Region category | 2026 population weight | 2023 valid votes | 2023 Sisi share | 2023 opposition share |
| --- | --- | ---: | ---: | ---: | ---: |
| Cairo | Greater Cairo | 10,500,000 | 5,511,069 | 89.71% | 10.29% |
| Alexandria | Urban coastal | 5,700,000 | 2,913,442 | 88.18% | 11.82% |
| Port Said | Urban coastal | 806,400 | 323,043 | 87.71% | 12.29% |
| Suez | Urban coastal | 818,000 | 332,766 | 90.11% | 9.89% |
| Damietta | Urban coastal | 1,700,000 | 692,259 | 87.68% | 12.32% |
| Dakahlia | Nile Delta | 7,300,000 | 3,124,949 | 88.73% | 11.27% |
| Sharqia | Nile Delta | 8,200,000 | 3,233,604 | 86.70% | 13.30% |
| Qalyubia | Greater Cairo | 6,400,000 | 2,412,090 | 88.02% | 11.98% |
| Kafr El-Sheikh | Nile Delta | 3,800,000 | 1,481,788 | 90.28% | 9.72% |
| Gharbia | Nile Delta | 5,600,000 | 2,190,201 | 90.38% | 9.62% |
| Menoufia | Nile Delta | 4,900,000 | 2,018,965 | 90.81% | 9.19% |
| Beheira | Nile Delta | 7,200,000 | 2,975,088 | 91.32% | 8.68% |
| Ismailia | Suez Canal | 1,500,000 | 568,382 | 85.37% | 14.63% |
| Giza | Greater Cairo | 9,900,000 | 4,122,985 | 91.38% | 8.62% |
| Beni Suef | Upper Egypt | 3,800,000 | 1,269,601 | 88.20% | 11.80% |
| Faiyum | Upper Egypt | 4,300,000 | 1,276,522 | 89.83% | 10.17% |
| Minya | Upper Egypt | 6,700,000 | 2,475,100 | 91.98% | 8.02% |
| Asyut | Upper Egypt | 5,400,000 | 1,791,311 | 89.17% | 10.83% |
| Sohag | Upper Egypt | 6,100,000 | 2,116,591 | 91.79% | 8.21% |
| Qena | Upper Egypt | 3,800,000 | 1,334,160 | 89.84% | 10.16% |
| Aswan | Upper Egypt | 1,700,000 | 681,275 | 90.82% | 9.18% |
| Luxor | Upper Egypt | 1,500,000 | 536,765 | 90.18% | 9.82% |
| Red Sea | Frontier | 422,100 | 322,597 | 81.89% | 18.11% |
| New Valley | Frontier | 278,200 | 121,937 | 87.25% | 12.75% |
| Matrouh | Frontier | 606,600 | 223,997 | 90.47% | 9.53% |
| North Sinai | Frontier | 481,500 | 163,908 | 93.88% | 6.12% |
| South Sinai | Frontier | 120,700 | 73,966 | 91.34% | 8.66% |
| **Total** | | **109,533,500** | **44,288,361** | **89.65%** | **10.35%** |

The 2023 governorate vote counts (all four candidates: el-Sisi, Omar, Zahran and Yamama) are official NEA figures and their sum matches the official national totals exactly. They are stored in [`scripts/data/egypt-2023.json`](../../scripts/data/egypt-2023.json).

## Local bloc heuristic (curated approximation)

Each governorate uses all five existing Egypt blocs from `public/data/countries.json`, in this order: `state_security_loyalists`, `urban_secular_modernists`, `squeezed_working_class`, `underground_traditionalists` and `nile_basin_farmers`. **These profiles are curated heuristics, not official polling, survey data, demographic shares or a forecast.** The builder derives them from the official 2023 NEA governorate results as follows:

1. Split the official 2023 valid vote into the el-Sisi share `s` and each opposition candidate's share (`o_omar`, `o_zahran`, `o_yamama`).
2. Allocate the el-Sisi share across the five blocs using a region-category table (rows sum to 1):

| Region category | Governorates | Loyal-vote allocation (state, urban, working, traditional, farmers) |
| --- | --- | --- |
| Greater Cairo | Cairo, Giza, Qalyubia | 0.58, 0.10, 0.18, 0.12, 0.02 |
| Urban coastal | Alexandria, Port Said, Suez, Damietta | 0.54, 0.14, 0.20, 0.10, 0.02 |
| Suez Canal | Ismailia | 0.58, 0.08, 0.19, 0.12, 0.03 |
| Nile Delta | Dakahlia, Sharqia, Gharbia, Menoufia, Beheira, Kafr El-Sheikh | 0.56, 0.02, 0.20, 0.12, 0.10 |
| Upper Egypt | Beni Suef, Faiyum, Minya, Asyut, Sohag, Qena, Aswan, Luxor | 0.56, 0.02, 0.19, 0.16, 0.07 |
| Frontier | Matrouh, Red Sea, New Valley, North Sinai, South Sinai | 0.60, 0.08, 0.15, 0.13, 0.04 |

3. Allocate each opposition candidate's 2023 share using a candidate table (rows sum to 1), reflecting a reasoned reading of the 2023 field: Zahran (Egyptian Social Democratic Party) skews urban/secular, Omar (Republican People's Party) urban/working-class, and Yamama (Wafd) traditionalist.

| 2023 candidate | Allocation (state, urban, working, traditional, farmers) |
| --- | --- |
| Zahran | 0.00, 0.55, 0.15, 0.25, 0.05 |
| Omar | 0.05, 0.30, 0.35, 0.20, 0.10 |
| Yamama | 0.05, 0.15, 0.25, 0.45, 0.10 |

4. Sum the two allocations and normalise to four-decimal shares summing to 1 (last bloc adjusted). Every governorate has all five blocs strictly positive.

The regional categories and the allocation tables are informed by the geographic pattern of the 2023 presidential vote and the four 2020 parliamentary party-list constituencies (Cairo/Central and Southern Delta; Northern/Central and Southern Upper Egypt; Western Delta; Eastern Delta), which group the same Delta, Canal, Greater Cairo, Upper Egypt and frontier governorates. The resulting profiles preserve the main urban/rural contrast: for example Cairo's urban/secular share is about 0.13 and its farmer share about 0.03, while Aswan's urban/secular share is about 0.05 and its traditionalist and farmer shares are about 0.17 and 0.07. Once projected through the game's party-bloc support, Cairo tends to be more favourable to opposition parties than rural Upper Egypt, while all 27 governorate shares are anchored back to the national poll result.

## How the game models the presidential election

1. **Registration and setup.** `EGYPT` is in `PRESIDENTIAL_COUNTRIES` (now 15 countries) with `PRESIDENTIAL_SYSTEMS.EGYPT = 'two-round'`. The setup summary reads **Two-round national vote · 27 governorates**. The card and explainer state the direct secret ballot, six-year/two-term rule, strict >50% absolute majority, top-two runoff after at least seven days, that the 27 governorates are a projection layer and not an electoral college, and that the party leader stands as candidate with nomination/vetting, state dominance and a vice-presidential running mate unmodelled.
2. **First round.** At the final poll, a candidate with strictly more than 50% wins in round one; exactly 50% goes to a runoff between the top two. The runoff is simulated at the result from the actual electorate's preferences using the existing engine; there is no separate second-round campaign, polling week or event.
3. **Projection and results.** During the campaign and on election night, `projectPresidentialRegions` projects the national vote onto the 27 governorates from each governorate's local bloc profile and the poll's per-bloc party support. Each governorate's shares sum to 100%, and the CAPMAS-population-weighted average of the 27 governorates is anchored to the national result that decides the presidency. Results show the national card, 27-governorate map and selector, governorate breakdown, first/second-round tables, swing, runoff voter-flow Sankey and candidate/governorate highlights; the map is never an electoral college.
4. **Declaration Night.** `buildPresidentialRevealPlan` declares the 27 governorates from widest lead to closest, in a ≥10-second reveal; live bars grow from zero as governorates report and converge on the national result. The second-round tab has its own 27-governorate reveal and runoff bars. Skip/Esc, Replay, round tabs and reduced-motion behaviour use the shared framework.
5. **Withdrawals and continuation.** Egypt uses the shared presidential withdrawal framework (5% threshold, 10-poll pressure, 15-poll exit, optional endorsement, player protected, two-candidate floor; two-round chances quartered). Player withdrawal from the Party tab and **Continue** into the next presidential term with the previous winner as incumbent use the shared mechanics.
6. **Saves.** `normalizeGameState` accepts Egypt as a presidential country once it is in `PRESIDENTIAL_COUNTRIES`: it forces `national-pr`, clears district/parliament artifacts and scopes, preserves the two-round system, 27-governorate first/second-round breakdowns, runoff finalists/transfers and withdrawal records, and defaults legacy Egypt presidential saves without a system to `two-round`.

## Limitations

- **Administrative geometry, not electoral boundaries.** The 27 governorates are administrative units. The presidential election is one nationwide contest and Egypt's real presidential vote is administered through polling stations and general/district committees, not governorate constituencies. The map is a local analytical projection, not official electoral geography; the geometry is generalised OSM/Wambacher admin data rather than an NEA boundary file.
- **Governorates are not an electoral college.** No governorate elects presidential electors or has its own fixed electoral weight; the national popular vote elects the President. Weighted anchoring is a display/projection device only.
- **Curated bloc profiles.** The five-bloc profiles are a documented heuristic from official NEA 2023 governorate votes, not real bloc membership or polling. The 2023 election was held under severe competitiveness limitations (no serious challenger; candidate vetting, arrests/harassment and state/media dominance widely documented), so its governorate shares are not a clean measure of underlying political opinion. The game does not model those restrictions; it uses the existing Egypt roster and synthetic electorate.
- **Roster is not the 2023 field.** The bundled three-party Egypt roster is El-Sisi, Civil Democratic Movement / Ahmed Tantawy, and Egyptian Social Democratic Party / Farid Zahran. Ahmed Tantawy did not stand in the 2023 election (he failed to secure the required endorsements); Hazem Omar (Republican People's Party) and Abdel-Sanad Yamama (Wafd) stood in 2023 but are not in the game roster. The 2023 vote data is used only to shape local five-bloc profiles, not to replay the real field.
- **Party-leader-as-candidate, no ticket.** Each party's leader stands alone. Egypt's presidential ballot has no vice-presidential running mate; a President may appoint Vice-Presidents in office, but no running mate/ticket, party primary, convention or coalition-ticket mechanic is modelled. Candidate eligibility (age 40, parent nationality, military service), nomination/vetting (20 MPs or 25,000 endorsements across 15 governorates, 1,000 each), term limits and the no-party-office rule are not enforced. Like other presidential modes, eligibility and term limits can be ignored by the roster.
- **Runoff edge cases and ballots.** The game applies a deterministic top-two runoff; the statutory rule allowing a third candidate tied with the second to participate, candidate death/withdrawal between rounds, exact tie-breaking, and blank/null ballots as a separate denominator are not modelled (poll percentages are shares of valid candidate votes, matching the law's "valid votes" majority denominator). There is no separate second-round campaign, polling week, events or policy announcements.
- **Law and calendar changes.** The next election is expected in 2030; no official date or new election law was identified as of 27 December 2026. Future amendments to Law 22/2014, the Constitution or the governorate structure would require updating the builder, reference table and docs.

## Regeneration and verification

```bash
python3 scripts/build-egypt-district-data.py   # needs Python 3 + shapely; replaces only countries.EGYPT
node scripts/verify-egypt-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The verifier asserts: all 27 governorates/weights and ODbL admin provenance; full five-bloc coverage and sums; NEA 2023 national/governorate reference totals matching 44,288,361 valid votes and 39,702,451 Sisi votes, plus CAPMAS total 109,533,500; upright/east-west map orientation, valid paths and labels within canvas; Cairo vs Aswan local profiles; two-round registration/copy and strict >50% boundary; campaign projection matching the finalized first round with 27 units, varied profiles and weighted aggregation anchored to national shares; exact-50% runoff with voter transfers covering every voter and 27-governorate runoff projection; 27-step Declaration Night reveal and declared-share convergence; unit highlights; withdrawals; save normalization/round-trip, legacy defaulting, first-round-winner saves, campaign saves and continuation with the winner as incumbent.
