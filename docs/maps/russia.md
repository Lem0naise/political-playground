# Russia — federal-subject map and presidential election

Russia has **no bundled parliamentary district mode**. The entry in [`src/data/districts.json`](../../src/data/districts.json) supplies the 83 internationally recognised federal subjects as the map and projection layer for the standalone **Presidential election** campaign only. The game's existing `national-pr` setup mode also remains available; it is the generic national game mode, not a model of the Russian State Duma's mixed electoral system.

## Current law and electoral environment (checked 27 December 2026)

### Constitutional rules

- **Direct election and term.** Constitution of the Russian Federation, Article 81 (as amended by the all-Russian vote of 1 July 2020), provides that the President is elected for a **six-year term** by the citizens of the Russian Federation on the basis of **universal, equal, direct suffrage by secret ballot**. Candidates must be at least 35, have permanently resided in Russia for at least 25 years, and must not hold foreign citizenship or a foreign residence permit. The same person may not hold the office for more than two terms. The 2020 revision also reset the count of prior presidential terms for the incumbent (Vladimir Putin), whose earlier terms do not count towards the new limit; that transitional rule is **not modelled** in the game. ([Constitution, English text with 2020 amendments](https://constitution.garant.ru/english/); [official law on the constitutional amendment, 14 March 2020](http://en.kremlin.ru/acts/news/62988).)
- **Territorial claim caveat.** Article 65 of the Russian Constitution as amended lists 89 federal subjects, including Crimea, Sevastopol and the four Ukrainian regions claimed or occupied in 2022. This project deliberately maps only the **83 internationally recognised federal subjects** in its source geometry and reference data; see [Map coverage and exclusions](#map-coverage-and-exclusions).

### Presidential election law

- **Federal Law No. 19-FZ of 10 January 2003 "On Elections of the President of the Russian Federation"** (current consolidated text checked via Consultant, redaction of 8 August 2024):
  - Article 1: the President is elected by citizens on the basis of universal, equal and direct suffrage by secret ballot; participation is free and voluntary.
  - Article 3: voting age 18; candidates must be at least 35, permanently resident in Russia for at least 25 years and have no foreign citizenship or residence permit; Article 3(5.1) implements the 2020 constitutional rule that prior terms of the incumbent do not count towards the new two-term limit; numerous criminal-record, extremist-organisation and foreign-agent-related restrictions also apply.
  - Article 4: the election is held in a **single federal constituency** covering the whole territory and voters abroad.
  - Article 76(3): the candidate who receives **more than half of the votes of voters who took part in the voting** is elected; the number who took part is determined by the ballots of established form found in the ballot boxes.
  - Article 77(1)–(2): if more than two candidates stood and none was elected in the general election, a **repeat vote** is held **21 days later** between the two registered candidates with the highest first-round votes, subject to their written consent. Article 77(4): in the repeat vote the candidate with the greater number of votes is elected. Article 77(5): where only one candidate remains, the candidate must receive at least 50% of voters who took part.
- **No turnout threshold.** The old requirement that a presidential election be valid only with a turnout above 50% (and 25% for parliamentary elections) was abolished by the election-law amendments signed on **6 December 2006**; the Kremlin's official summary states that the law "removes the minimum voter turnout requirement for elections at every level". ([President of Russia, 6 December 2006](http://en.kremlin.ru/events/president/news/36787); contemporaneous report: [RFE/RL, 17 November 2006](https://www.rferl.org/a/1072796.html).)
- **Last election and term.** The last presidential election was held on **15–17 March 2024** and Vladimir Putin was inaugurated for a six-year term on 7 May 2024. The next regular presidential election is expected in **March 2030**; as of 27 December 2026 the Federation Council had not set the official polling day. ([2024 election overview and results](https://en.wikipedia.org/wiki/2024_Russian_presidential_election).)

### State control, repression and unfree elections

The formal direct-suffrage rule exists on paper, but Russian elections are held under **severe state control and repression** and cannot be treated as free or fair:

- **Independent observation excluded.** The OSCE/ODIHR and OSCE Parliamentary Assembly were not invited to observe the March 2024 presidential election — the second federal election in a row without OSCE observation — citing major limitations imposed by Russian authorities and a critically deteriorated democratic space. ([OSCE/ODIHR, 29 January 2024](https://odihr.osce.org/odihr/elections/russia/562065).)
- **Candidate registration and political competition restricted.** Independent opposition and anti-war candidates were barred, imprisoned, exiled or unable to register; the CEC refused registration to Boris Nadezhdin after signature verification and the ballot contained only Putin and three candidates from system parties. The Golos movement's observation statement records manipulation of the legal framework, restricted passive suffrage, fabricated or heavily constrained signature procedures, and the exclusion of independent observers. ([Golos statement on the March 2024 election](https://golosinfo.org/en/articles/146797); [U.S. Mission to the OSCE statement](https://osce.usmission.gov/on-the-russian-presidential-elections-and-russias-violations-of-osce-principles-and-commitments/).)
- **Media and campaigning restricted.** Military censorship, blocking of independent outlets and platforms, foreign-agent designations, criminal liability for "discrediting" the armed forces and restrictions on assembly and association left little space for independent campaigning or public debate. State resources and media were used overwhelmingly to promote the incumbent; Golos reported that federal TV news mentioned Putin seven times more often than the other three candidates combined. ([Golos statement](https://golosinfo.org/en/articles/146797); [Freedom House, *Freedom in the World 2026 — Russia*](https://freedomhouse.org/country/russia/freedom-world/2026).)
- **Coercion and fraud reports.** Golos and media documented administrative coercion to vote, remote electronic voting without meaningful independent verification, ballot stuffing, restrictions on observers and detention of voters and observers on polling days. The official 2024 results — including in the Russian-occupied Ukrainian territories where voting was staged — do not represent a free expression of voter preferences. ([Golos statement](https://golosinfo.org/en/articles/146797); [OSCE/ODIHR](https://odihr.osce.org/odihr/elections/russia/562065).)

The game does **not** simulate this coercive environment or the 2020 term reset: it models the formal six-year two-round rule for playability, and the copy/docs say so explicitly. The official 2024 regional percentages used for the local bloc profiles below are treated only as a relative regional signal, not as evidence of free voter preferences.

## What the game implements

- **Campaign type:** Russia is registered in `PRESIDENTIAL_COUNTRIES` in [`src/lib/presidentialElection.ts`](../../src/lib/presidentialElection.ts) with `PresidentialSystem = "two-round"`. The country summary reads **Two-round national vote · 6-year term**.
- **First round:** a candidate who wins **strictly more than 50%** of the simulated national vote becomes president immediately (`runoff: false`). Exactly 50% is not enough.
- **Runoff:** if no candidate clears 50%, the top two advance to a contained simulated runoff decided from the actual electorate's preferences using the same voting model and data. There is no separate second-round campaign, matching the shared two-round framework. The runoff records a second-round 83-subject breakdown and first-round-to-runoff voter transfers when available.
- **Setup/copy:** the campaign card, explainer and candidate explainer state the six-year direct two-round rule, the 21-day repeat vote, the abolition of the 2006 turnout threshold, the severe state control/repression, candidate-registration, media and observation restrictions, the non-modelled 2020 term reset, and that the 83-subject map is a projection layer only.
- **Map units:** `countries.RUSSIA` in `src/data/districts.json` sets `presidentialUnit: "district"`, `presidentialUnitLabels: { one: "federal subject", many: "federal subjects" }` and `modes: ["national-pr"]`. All **83** federal subjects are map, projection, results-selector and Declaration Night units; there are 83 paths and a single metadata-only `groups` entry with 450 seats covering them so the shared map schema validates. No parliamentary district mode (`district-fptp`, `district-pr`, etc.) is offered.
- **Projection and anchoring:** `projectPresidentialRegions('RUSSIA', ...)` combines each subject's local five-bloc profile with the poll's per-bloc support, normalises shares to 100% within each subject, and applies a uniform per-candidate shift so the **2021-Census-population-weighted average** of the 83 subjects reproduces the national vote shares that actually elect the president. Subjects are an analytical layer, not an electoral college.
- **Declaration Night:** `buildPresidentialRevealPlan` produces an **83-step** reveal ordered from widest lead to closest; the map shows all 83 subject paths, the results selector exposes every subject and the live bars use the Census population weights. Selecting the Second round tab starts the runoff reveal.
- **Withdrawals, continuation, saves:** the shared presidential withdrawal framework (5% threshold, 10/15-poll pressure/exit, optional ideological endorsement, quarter chances in two-round races, player withdrawal, two-candidate floor), Continue into a new presidential term with the winner as incumbent president, and `normalizeGameState` save round-trips all work for Russia. Presidential saves force `national-pr`, clear district artefacts, preserve `system: "two-round"`, 83-subject first/second-round breakdowns, transfers and withdrawals; legacy Russian presidential saves without a `system` default to two-round. The verifier checks all of these.

### Limitations

- **Party leaders stand as candidates.** Each party's leader is the presidential candidate; the game does not model the Prime Minister (appointed separately, not a running mate), primaries, nomination groups/signatures, eligibility and residency rules, criminal-record/extremist/foreign-agent disqualifications, campaign finance, media access rules, or the 2020 constitutional term-limit reset.
- **Formal rules only.** The severe state control, repression, censorship, candidate exclusions, coercion and fraud described above are not simulated; the game's synthetic electorate is a fictional multiparty contest, not a replay or forecast of Russian elections. The bundled four-party roster (United Russia, KPRF, LDPR, A Just Russia — For Truth) is not the 2024 ballot field.
- **No invalid/blank ballot row and no statutory edge cases.** The game treats candidate percentages as shares of votes cast; blank/invalid ballots are not modelled separately. The Article 77(5) single-remaining-candidate ≥50% rule, the written-consent requirement for repeat-vote candidates, replacement of a withdrawn finalist, and the 21-day repeat-vote campaign are not modelled. The generic framework awards the presidency to a sole candidate when fewer than two candidates exist.
- **Projection layer, not electoral geography.** Russia's presidential election is one nationwide federal constituency. The 83 federal subjects are used only to project local political geography from curated bloc profiles; they elect no electors and the map is neither official polling nor official regional returns. Official 2024 results were reported under an unfree process and include occupied territories and abroad; those are excluded from the profiles.
- **Parliamentary mode not modelled.** Only the generic `national-pr` setup mode and the presidential campaign are offered. The State Duma's 225 single-member + 225 party-list mixed system, 5% threshold and regional groups are not represented by the single 450-seat metadata group.
- **Weights are population, not electors.** Weights use the 2021 Census population (all residents), not registered voters, and exclude Russians living abroad. Regional registered-voter figures may differ somewhat.

## Map coverage and exclusions

### Geometry source

- **Source:** geoBoundaries **RUS ADM1**, boundary year **2017**, source **OpenStreetMap / Wambacher**, licence **Open Data Commons Open Database License 1.0 (ODbL)**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/RUS/ADM1/>. The simplified GeoJSON is cached under `/tmp/opencode/geo/russia/rus-adm1.geojson` (not committed).
- **Feature coverage:** the download contains **exactly 83 features**, matching the reference table `scripts/data/russia-federal-subjects.json`. The builder asserts the feature count, matches every `shapeName` exactly, and rejects unknown features or any feature named as an excluded occupied territory.
- **Occupied Ukrainian territories excluded:** the public 2024 election results table has 89 rows, six of which are marked as Russian-occupied Ukrainian territories: **Donetsk People's Republic, Luhansk People's Republic, Kherson Oblast, Zaporizhzhia Oblast, Republic of Crimea, Sevastopol**. All six are excluded from the map, weights and bloc profiles. The geoBoundaries 2017 source has no features for them; the English result table's remaining 83 unmarked rows match the 83 geometry features and the 83-subject reference one-to-one. This is an explicit filtering rule, not a silent omission: Russia's Constitution Art. 65 lists 89 subjects including these claimed territories, but the map follows the internationally recognised borders of Ukraine and the task brief; the exclusion is documented here, in `districts.json.source.note` and in the presidential explainer.
- **No other filtering:** all 83 internationally recognised federal subjects are retained: 21 republics, 9 krais, 46 oblasts, 2 federal cities, 1 autonomous oblast and 4 autonomous okrugs.

### Exact unit list (83)

- **21 republics:** Adygea, Altai Republic, Bashkortostan, Buryatia, Chechnya, Chuvashia, Dagestan, Ingushetia, Kabardino-Balkaria, Kalmykia, Karachay-Cherkessia, Khakassia, Komi Republic, Mari El, North Ossetia–Alania, Republic of Karelia, Republic of Mordovia, Sakha Republic, Tatarstan, Tuva, Udmurtia.
- **9 krais:** Altai Krai, Kamchatka Krai, Khabarovsk Krai, Krasnodar Krai, Krasnoyarsk Krai, Perm Krai, Primorsky Krai, Stavropol Krai, Zabaykalsky Krai.
- **46 oblasts:** Amur Oblast, Arkhangelsk Oblast, Astrakhan Oblast, Belgorod Oblast, Bryansk Oblast, Chelyabinsk Oblast, Irkutsk Oblast, Ivanovo Oblast, Kaliningrad Oblast, Kaluga Oblast, Kemerovo Oblast, Kirov Oblast, Kostroma Oblast, Kurgan Oblast, Kursk Oblast, Leningrad Oblast, Lipetsk Oblast, Magadan Oblast, Moscow Oblast, Murmansk Oblast, Nizhny Novgorod Oblast, Novgorod Oblast, Novosibirsk Oblast, Omsk Oblast, Orenburg Oblast, Oryol Oblast, Penza Oblast, Pskov Oblast, Rostov Oblast, Ryazan Oblast, Sakhalin Oblast, Samara Oblast, Saratov Oblast, Smolensk Oblast, Sverdlovsk Oblast, Tambov Oblast, Tomsk Oblast, Tula Oblast, Tver Oblast, Tyumen Oblast, Ulyanovsk Oblast, Vladimir Oblast, Volgograd Oblast, Vologda Oblast, Voronezh Oblast, Yaroslavl Oblast.
- **2 federal cities:** Moscow, Saint Petersburg.
- **1 autonomous oblast:** Jewish Autonomous Oblast.
- **4 autonomous okrugs:** Chukotka Autonomous Okrug, Khanty-Mansi Autonomous Okrug – Yugra, Nenets Autonomous Okrug, Yamalo-Nenets Autonomous Okrug.

Source-name normalisations: geoBoundaries `Kaliningrad` → **Kaliningrad Oblast**; `Leningrad oblast` → **Leningrad Oblast**; `Khanty-Mansiysk Autonomous Okrug – Ugra` → **Khanty-Mansi Autonomous Okrug – Yugra**; `Republic of Mordovia` is retained as its full name. All district IDs are lower-case slugs (for example `sakha-republic`, `karelia`, `mordovia`, `khanty-mansi-autonomous-okrug`).

### Projection, simplification and labels

- **Projection:** north-up equirectangular at the mean latitude of the geometry (~61.5°N): `x = lon × cos(mid_lat)`, `y = −lat` (SVG y grows downward). Chukotka crosses the antimeridian in the source; its western-hemisphere polygon parts are translated by **+360°** so Chukotka's eastern islands remain adjacent to the eastern Siberian mainland and the canvas does not stretch across the whole world. The builder asserts the projected longitude span stays below 95 degrees.
- **Fitting:** fitted into the shared **1000 × 700** viewBox with 24 units padding; country spans roughly x = 24–972, y = 113–587. Kaliningrad sits at the western edge and Chukotka at the eastern edge; the map is north-up (Murmansk above Krasnodar, Sakha above Primorsky, etc.).
- **Simplification:** Shapely topology-preserving simplification with tolerance **0.35** in fitted coordinates; exterior rings only; polygon parts smaller than **0.35** square fitted units are dropped unless they are the subject's only part. Labels are representative points of each subject's largest kept polygon; all 83 labels lie inside the canvas. Total path length is about **201,460 characters** (largest contributors: Sakha Republic, Krasnoyarsk Krai, Arkhangelsk Oblast, Yamalo-Nenets Autonomous Okrug, Chukotka).
- **Kind:** `mapKind: "admin"` — geoBoundaries administrative federal-subject boundaries, not an official electoral-boundary file. Because Russia's presidential election is a single federal constituency, these boundaries are used only as a projection/display layer.
- **Builder:** [`scripts/build-russia-district-data.py`](../../scripts/build-russia-district-data.py) reads the committed reference table [`scripts/data/russia-federal-subjects.json`](../../scripts/data/russia-federal-subjects.json), downloads/caches the geoBoundaries simplified GeoJSON, validates the 83-feature coverage and exclusions, computes bloc profiles from the reference 2024 shares, replaces only `countries.RUSSIA` in `src/data/districts.json` and writes atomically. It preserves all other country entries and top-level fields.

## Weights

- **Series:** 2021 Russian Census population by federal subject (Rosstat), from the [list of federal subjects of Russia by population](https://en.wikipedia.org/wiki/List_of_federal_subjects_of_Russia_by_population) (checked 27 December 2026; page cites Rosstat's 2021 Census and the 1 January 2025 Rosstat estimates).
- **Total:** **144,699,673** (sum of all 83 recognised subjects; excludes Russians living abroad). The 1 January 2025 Rosstat estimates total 143,569,049 and are stored for reference in the JSON but not used as weights.
- **Why population:** the 83-subject reference uses a complete, comparable 2021 Census series. The CEC's official national registered-voter total for the March 2024 presidential election was **113,011,059**, but a complete 83-subject registered-voter series is not bundled; the game's population weights are a documented proxy and therefore weight children/non-citizens alongside eligible voters. The verifier checks the exact total and each subject's weight against the reference.
- No separate overseas-voter weight is added; the reference covers the 83 domestic federal subjects only.

## Local bloc profiles (curated approximation)

Each subject carries all five Russia game blocs from `public/data/countries.json` in this order: `state_dependent_loyalists` (42%), `patriotic_hawks` (22%), `urban_pragmatists` (18%), `nostalgic_socialists` (12%), `ethnic_regionalists` (6%).

**Input signal:** official reported shares in the **15–17 March 2024 presidential election** for the 83 recognised federal subjects, from the results-by-federal-subject table at [2024 Russian presidential election § Results by federal subject](https://en.wikipedia.org/wiki/2024_Russian_presidential_election#Results_by_federal_subject) (checked 27 December 2026; table cites CEC/CIK final results and RIA Novosti). The shares for Putin (independent), Kharitonov (CPRF), Davankov (New People) and Slutsky (LDPR) are recorded in `scripts/data/russia-federal-subjects.json`. The six occupied-territory rows marked in that table are excluded. The 2021 State Duma election party-list results are not bundled at subject level and were not used for the profiles.

**Heuristic:** let `B` be the country's base bloc weights (0.42, 0.22, 0.18, 0.12, 0.06) and let `mean_*` be the population-weighted means of each 2024 candidate share over the 83 subjects (Putin 86.71%, Kharitonov 4.46%, Davankov 4.13%, Slutsky 3.26%). For each subject:

| Game bloc | Raw score before normalisation |
| --- | --- |
| `state_dependent_loyalists` | `B × (putin / mean_putin)` |
| `patriotic_hawks` | `B × sqrt((putin / mean_putin) × (slutsky / mean_slutsky))` |
| `urban_pragmatists` | `B × (davankov / mean_davankov)` |
| `nostalgic_socialists` | `B × (kharitonov / mean_kharitonov)` |
| `ethnic_regionalists` | `B × type_factor × (0.5 + 0.5 × ((100 − putin) / (100 − mean_putin)))` |

`type_factor` is **3.0** for the 21 republics, **2.0** for the four autonomous okrugs, **1.5** for the Jewish Autonomous Oblast, **0.5** for the two federal cities and **0.6** for krais and oblasts. Raw scores are normalised to sum to 1 per subject, rounded to four decimals and the last bloc adjusted so each profile sums to exactly 1. No ethnic-regionalist list appeared on the 2024 ballot, so the `ethnic_regionalists` component is an explicit documented subject-type prior rather than a vote share; likewise `patriotic_hawks` blends Putin and Slutsky shares. The population-weighted average of the resulting profiles is approximately 43.0% / 21.7% / 17.5% / 12.0% / 5.8%, close to the country's base weights; the builder asserts each bloc stays within 0.02 of its baseline.

**Illustrative outcomes:** Moscow has the highest `urban_pragmatists` share (~28%) reflecting its high Davankov share; Chechnya is ~70% `state_dependent_loyalists` and ~1% `urban_pragmatists`/`nostalgic_socialists`; Oryol Oblast has the highest `nostalgic_socialists` share (~22%) reflecting its high Kharitonov share; Komi Republic, Karelia and other republics have ~14–17% `ethnic_regionalists`.

**Important caveat:** these profiles are **curated game constants**, not official vote shares, survey data or a prediction. The underlying official 2024 percentages come from an election held under severe state control and repression; they are used here only because they are the documented regional series available, and they should not be read as free preferences. The same applies to the 2024 national percentages: they do not imply that Russian voters freely support the incumbent or the system parties.

## Presidential election mode: law-to-model mapping

| Real rule (checked 27 Dec 2026) | Game behaviour |
| --- | --- |
| Direct, universal, equal, secret ballot; six-year term; single federal constituency (Constitution Art. 81; 19-FZ Arts. 1, 4) | National popular vote; every party leader is a candidate; 83 federal subjects are only a projection/display layer; six-year term stated in copy (term calendar is the game's fictional campaign cadence). |
| Candidate needs more than half of voters who took part (19-FZ Art. 76(3)); no turnout threshold since 2006 | Strictly >50% of simulated national vote wins round one; exact 50% does not; no turnout threshold is applied. Blank/invalid ballots are not modelled separately. |
| If no one wins, repeat vote between the top two 21 days later (19-FZ Art. 77(1)–(2)); most votes wins (Art. 77(4)) | Contained simulated runoff between top two from actual electorate preferences; no separate second-round campaign; 21-day interval stated in copy. |
| Candidate registration, eligibility, signature thresholds, term reset, single-candidate 50% rule, campaign-finance/media rules (19-FZ Arts. 3, 6, 36–44, 77(5); Constitution Art. 81) | Not modelled; only the shared generic withdrawal framework applies (low-polling AI candidate pressure/withdrawal, optional endorsement, player withdrawal). The 2020 term reset is explicitly flagged in copy/docs as not modelled. |
| Severe state control, repression, censorship, candidate exclusions, coercion and restricted observation in practice | Not modelled; explicitly stated in card/explainer/candidate explainer and docs. |

### Sources (all checked 27 December 2026)

- Constitution of the Russian Federation, English text with the 1 July 2020 amendments: <https://constitution.garant.ru/english/>; Ministry of Foreign Affairs English text: <https://mid.ru/en/foreign_policy/fundamental_documents/1750525/>; 2020 amendment law summary: <http://en.kremlin.ru/acts/news/62988>.
- Federal Law No. 19-FZ of 10 January 2003 "On Elections of the President of the Russian Federation" (ConsultantPlus consolidated text, redaction of 8 August 2024): Arts. 1, 3, 4, 76 and 77: <https://www.consultant.ru/document/cons_doc_LAW_40445/>, <https://www.consultant.ru/document/cons_doc_LAW_40445/79ca6635046f29e9531b8a59c1348fb66e438cff/>, <https://www.consultant.ru/document/cons_doc_LAW_40445/a90a2145a34de6130bfb4367daec059ac75a9614/>; English translation (as amended 20 September 2024): <https://cis-legislation.com/document.fwx?rgn=3570>.
- Abolition of minimum turnout requirement, 2006: President of Russia official release, 6 December 2006: <http://en.kremlin.ru/events/president/news/36787>; RFE/RL, 17 November 2006: <https://www.rferl.org/a/1072796.html>.
- 2024 election, state control and repression: Golos statement, 19 March 2024: <https://golosinfo.org/en/articles/146797>; OSCE/ODIHR press release, 29 January 2024: <https://odihr.osce.org/odihr/elections/russia/562065>; U.S. Mission to the OSCE statement on the Russian presidential elections: <https://osce.usmission.gov/on-the-russian-presidential-elections-and-russias-violations-of-osce-principles-and-commitments/>; Freedom House, *Freedom in the World 2026 — Russia*: <https://freedomhouse.org/country/russia/freedom-world/2026>.
- Official 2024 results by federal subject: <https://en.wikipedia.org/wiki/2024_Russian_presidential_election#Results_by_federal_subject> (CEC/CIK final figures via RIA Novosti; six occupied-territory rows excluded); CEC portal: <http://www.cikrf.ru/>; 2024 election overview for registered voters/turnout and date: <https://en.wikipedia.org/wiki/2024_Russian_presidential_election>.
- Population weights: <https://en.wikipedia.org/wiki/List_of_federal_subjects_of_Russia_by_population> (2021 Rosstat Census and 1 January 2025 Rosstat estimates); Rosstat: <https://rosstat.gov.ru/>.
- Geometry: geoBoundaries RUS ADM1, boundary year 2017, OpenStreetMap / Wambacher, ODbL 1.0: <https://www.geoboundaries.org/api/current/gbOpen/RUS/ADM1/>.

## Verification and regeneration

```bash
python3 scripts/build-russia-district-data.py   # regenerates countries.RUSSIA only (atomic)
node scripts/verify-russia-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

The verifier checks: 83 features and reference weights; no occupied-territory IDs; five positive blocs per subject summing to 1 with weighted averages near country weights and expected regional differences; north-up orientation and antimeridian handling; no parliamentary district modes; two-round registration and copy; projection variation, 100% shares and population-weighted anchoring; 83-step reveal; the >50% vs exact-50% boundary; runoff transfers; withdrawals; Continue; and save normalization/round-trips including legacy and campaign-phase saves.
