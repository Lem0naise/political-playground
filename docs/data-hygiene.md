# Country data hygiene audit (checked 27 December 2026)

This page records the current officeholders, party-leader names, place-region metadata and explicit district-mode fixes in the bundled game data, together with the sources checked on **27 December 2026**. Names in `public/data/countries.json` (`hos`) and `public/data/parties.json` (candidate `name`) are display labels for the game’s rosters; the simulation does not fetch live political data, and party ideologies, colours, IDs, scopes and roster structure were left unchanged by this audit. Deterministic checks live in [`scripts/verify-data-hygiene.mjs`](../scripts/verify-data-hygiene.mjs) and [`scripts/validate-data.mjs`](../scripts/validate-data.mjs).

## Heads of state (`countries.json`)

| Country | `hos` now | Checked facts / notes |
| --- | --- | --- |
| Poland | **Karol Nawrocki** | Elected President on 1 June 2025 (50.89% in the second round, turnout 71.63%), took office 6 August 2025; re-elected President Duda’s term ended 2025. |
| Greece | **Konstantinos Tasoulas** | Elected President by Parliament on 12 February 2025 and sworn in 13 March 2025, succeeding Katerina Sakellaropoulou. |
| UK | King Charles III | Unchanged; head of state. |
| Canada | King Charles III | Unchanged; head of state. |
| Japan | Emperor Naruhito | Unchanged; head of state. |
| Germany | Frank-Walter Steinmeier | Unchanged; Federal President (re-elected 2022, term to 2027). |
| Belgium | King Philippe | Unchanged; head of state. |

Sources checked 27 December 2026:

- Poland: [President of the Republic of Poland — Karol Nawrocki biography](https://www.president.pl/president/biography); [The first year in office of President Karol Nawrocki](https://www.president.pl/news/the-first-year-in-office-of-president-karol-nawrocki,124379); PKW 2025 presidential election notices at [prezydent2025.pkw.gov.pl](https://prezydent2025.pkw.gov.pl/).
- Greece: [Konstantinos Tasoulas — presidency](https://en.wikipedia.org/wiki/Konstantinos_Tasoulas); [Anadolu Agency, 12 February 2025](https://www.aa.com.tr/en/europe/konstantinos-tasoulas-becomes-greeces-new-president-after-4th-parliamentary-vote/3479656); [Robert Schuman Foundation, 12 February 2025](https://www.robert-schuman.eu/en/monitor/6474-konstantinos-tasoulas-is-elected-president-of-greece).
- Germany: [Der Bundespräsident](https://www.bundespraesident.de/EN/home/home_node.html); [Bundestag party and parliamentary-group leaders PDF, updated 2 December 2026](https://www.bundestag.de/resource/blob/196158/Kapitel_05_07_Partei-_und_Fraktionsvorsitzende.pdf).

## Party leaders (`parties.json`)

Where a real party has co-chairs, the roster keeps its existing one-candidate structure and lists one current chair, matching the pre-existing convention (for example AfD already listed Alice Weidel rather than both co-chairs). Details of the other co-chair are noted below. The separate `NI` roster was also refreshed where it still had former leaders.

### United Kingdom (`UK` and `NI` rosters)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| Conservatives | **Kemi Badenoch** | Elected leader 2 November 2024; still leader and Leader of the Opposition in 2026. |
| Labour | **Andy Burnham** | Elected Labour leader 16 July 2026 and became Prime Minister on 20 July 2026 after Keir Starmer resigned (announced 22 June 2026). |
| Liberal Democrats | Ed Davey | Unchanged (leader since 2020). |
| Green Party | **Zack Polanski** | Leader of the Green Party of England and Wales since September 2025 (single leader, replacing the previous co-leadership; Carla Denyer was stale). |
| Reform UK | Nigel Farage | Unchanged. |
| SNP | John Swinney | Unchanged; re-elected First Minister of Scotland in May 2026. |
| Plaid Cymru | Rhun ap Iorwerth | Unchanged; became First Minister of Wales in May 2026. |
| Sinn Féin | Mary Lou McDonald | Unchanged (party president); `NI` roster keeps Michelle O’Neill as its Northern Ireland figure. |
| DUP | Gavin Robinson | Unchanged (leader since May 2024); the `NI` roster had Sir Jeffrey Donaldson and was corrected. |
| Alliance | Naomi Long | Unchanged. |
| UUP | **Jon Burrows** | Became UUP leader in January 2026 (ratified 31 January 2026), succeeding Mike Nesbitt; the `UK` and `NI` rosters had Doug Beattie. |
| SDLP | **Claire Hanna** | Leader since 5 October 2024, succeeding Colum Eastwood; the `UK` and `NI` rosters had Eastwood. |
| TUV | Jim Allister | Unchanged. |

Sources checked 27 December 2026: [GOV.UK — Prime Minister](https://www.gov.uk/government/ministers/prime-minister) and [Andy Burnham profile](https://www.gov.uk/government/people/andy-burnham); [House of Commons Library briefing SN04256, 21 July 2026](https://researchbriefings.files.parliament.uk/documents/SN04256/SN04256.pdf); [UK Political Parties — current leaders, updated 3 December 2026](https://www.ukpol.co.uk/currentleaders); [Kemi Badenoch — 2026 conference welcome](https://www.kemibadenoch.org.uk/news/conservative-party-conference-2026-leaders-welcome) and [Hansard, 21 October 2026](https://hansard.parliament.uk/Commons%E2%80%8F/2026-10-21/debates/DD91F136-7DCB-4240-B027-3D8E6A764981/Engagements); [Liberal Democrats — Ed Davey](https://www.libdems.org.uk/); [Green Party — our people](https://greenparty.org.uk/about/people); [UUP — Jon Burrows MLA](https://www.uup.org/jon_burrows) and [BBC, 31 January 2026](https://www.bbc.co.uk/news/articles/cd7zl5njnqeo); [Electoral Commission registration PP83 (checked 25 December 2026)](https://search.electoralcommission.org.uk/Registrations/PP83); [SDLP — Claire Hanna](https://www.sdlp.ie/claire_hanna) and [Electoral Commission registration PP55 (checked 27 December 2026)](https://search.electoralcommission.org.uk/Registrations/PP55); [DUP — Gavin Robinson and 9 December 2026 statement](https://mydup.com/our-team/gavin-robinson).

### Poland (`POLAND` roster)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| Civic Coalition | Donald Tusk | Prime Minister and Civic Coalition chair (elected chair by members in March 2026); unchanged. |
| Law and Justice | **Jarosław Kaczyński** | Party chairman since 2003; still chair after the July 2026 split of 30–39 MPs into Mateusz Morawiecki’s Rozwój Plus grouping. Karol Nawrocki is the independent President elected with PiS support, not the party leader. |
| Confederation | Sławomir Mentzen | Co-leader with Krzysztof Bosak; roster keeps its existing single-leader convention. |
| Third Way | Władysław Kosiniak-Kamysz | PSL leader since 2015 (re-elected 15 November 2025), Deputy Prime Minister and Defence Minister. The Third Way alliance dissolved on 17 June 2025, but the game keeps its existing coalition-list roster structure; PSL remains the relevant roster leader. |
| The Left | **Włodzimierz Czarzasty** | Sole leader of Nowa Lewica since 14 December 2025 and Marshal of the Sejm. Magdalena Biejat was a Razem co-leader and only joined Nowa Lewica on 12 December 2026; she is not the party chair. |

Sources checked 27 December 2026: [Zgodność Polityczna — parties in the 2027 test, 20 November 2026](https://zgodnoscpolityczna.pl/analizy/partie-w-tescie-2027?lang=en); [Rzeczpospolita, 27 December 2026 (PiS succession poll, Kaczyński still chair)](https://www.rp.pl/polityka/art45686591-odszedl-z-pis-sondaz-pokazuje-ze-polacy-widza-w-nim-nastepce-kaczynskiego); [Euronews, 24 July 2026 (PiS split under Kaczyński)](https://www.euronews.com/2026/07/24/polands-opposition-pis-splits-ahead-of-crucial-2027-elections); [Wikipedia — Włodzimierz Czarzasty](https://en.wikipedia.org/wiki/W%C5%82odzimierz_Czarzasty); [Rzeczpospolita, 12 December 2026 (Biejat joins Nowa Lewica)](https://www.rp.pl/polityka/art45627891-biejat-gorska-olko-i-gosek-popiolek-w-nowej-lewicy-partia-zyskala-cztery-poslanki); [Wikipedia — Third Way (Poland)](https://en.wikipedia.org/wiki/Third_Way_(Poland)).

### Greece (`GREECE` roster)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| New Democracy | Kyriakos Mitsotakis | Prime Minister and party leader; unchanged. |
| SYRIZA | **Rena Dourou** | Stefanos Kasselakis was removed in September 2024; Sokratis Famellos led from 24 November 2024 until resigning on 9 July 2026. SYRIZA has had a collective leadership and no elected party president since; Rena Dourou was elected parliamentary group president on 18 July 2026 and leads the parliamentary group as of December 2026. The game uses her as the single roster leader and documents the vacancy rather than pretending she is party president. |
| Movement for Change | Nikos Androulakis | Re-elected PASOK leader in October 2024; PASOK and KINAL merged into a unitary party on 29 March 2026 with Androulakis still leader. Roster party label unchanged. |
| Communist Party | **Dimitris Koutsoumpas** | General secretary; corrected the `Dmitris` spelling. |
| Solution | Kyriakos Velopoulos | Greek Solution founder and leader; unchanged. |

Sources checked 27 December 2026: [Wikipedia — SYRIZA](https://en.wikipedia.org/wiki/Syriza) and [Sokratis Famellos](https://en.wikipedia.org/wiki/Sokratis_Famellos); [ProtoThema, 18 July 2026 (Dourou elected SYRIZA parliamentary group leader)](https://en.protothema.gr/2026/07/18/rena-dourou-elected-syriza-parliamentary-group-leader-with-7-of-8-votes/); [ProtoThema, 19 December 2026 (SYRIZA collective leadership dispute)](https://en.protothema.gr/2026/12/19/tensions-at-syriza-central-committee-polakis-submits-leadership-motion-calling-for-clear-choices-alongside-38-others-then-walks-out); [Naftemporiki, 22 December 2026](https://www.naftemporiki.gr/politics/2206727/rena-doyroy-o-prothypoyrgos-eprepe-na-eiche-paraitithei-chthes-synedriazoyn-ta-organa-toy-syriza); [PolitikoTest, 20 November 2026](https://politikotest.gr/analyseis/ta-kommata-sto-test-2027?lang=en); [Wikipedia — PASOK](https://en.wikipedia.org/wiki/PASOK).

### Canada (`CANADA` roster)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| Liberal Party | **Mark Carney** | Liberal leader since March 2025 and Prime Minister; won the 28 April 2025 election (minority) and gained a majority after the 13 April 2026 by-elections (176 of 343 seats as of 23 December 2026). |
| Conservative Party | Pierre Poilievre | Leader since 2022 and still leader at the end of 2026. |
| New Democratic Party | **Avi Lewis** | Elected NDP leader on 29 March 2026 with 56% on the first ballot, succeeding Jagmeet Singh. |
| Bloc Québécois | Yves-François Blanchet | Unchanged. |
| Green Party | **Mike Morrice** | Elected Green Party leader on 14 November 2026 with 96.56% of votes cast, succeeding Elizabeth May. |

Sources checked 27 December 2026: [Prime Minister of Canada — about Mark Carney](https://www.pm.gc.ca/en/about); [House of Commons — Mark Carney](https://www.ourcommons.ca/members/en/mark-carney(28286)); [Britannica — Mark Carney](https://www.britannica.com/biography/Mark-Carney); [The Political Record — party leaders, 23 December 2026](https://politicalrecord.ca/house); [Ipsos, December 2026](https://www.ipsos.com/en-ca/liberals-end-2026-stable-lead-over-conservatives); [CBC, 2026 NDP leadership](https://www.cbc.ca/news/politics/avi-lewis-ndp-leader-byelection-seat-house-of-commons-2027-9.7456500) and [Wikipedia — New Democratic Party](https://en.wikipedia.org/wiki/New_Democratic_Party); [Green Party of Canada, 14 November 2026](https://www.greenparty.ca/en/news/mike-morrice-elected-leader-of-the-green-party-of-canada) and [CBC, 14 November 2026](https://www.cbc.ca/news/politics/green-party-leader-mike-morrice-9.7422321).

### Japan (`JAPAN` roster)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| Liberal Democratic Party | **Sanae Takaichi** | LDP president since 4 October 2025 and Prime Minister since 21 October 2025; led the LDP to 316 of 465 House of Representatives seats in the 8 February 2026 snap election. |
| Constitutional Democratic Party | **Shunichi Mizuoka** | Became CDP president on 19/23 January 2026 after Yoshihiko Noda left with lower-house members to form the Centrist Reform Alliance with Komeito; still CDP president and a House of Councillors member as of 25 December 2026. |
| Ishin | **Hirofumi Yoshimura** | Osaka Governor and Japan Innovation Party leader since 1 December 2024; coalition partner of the LDP since October 2025. |
| Komeito | **Mitsunari Okamoto** | Elected Komeito chief representative on 3 October 2026, succeeding Toshiko Takeya (who had succeeded Tetsuo Saito). Komeito left the LDP coalition in October 2025; the game keeps its existing four-party roster. |

Sources checked 27 December 2026: [Prime Minister’s Office of Japan — Sanae Takaichi](https://japan.kantei.go.jp/105/meibo/daijin/takaichi_sanae.html); [LDP — terms of party leaders](https://www.jimin.jp/english/the-president/leaders); [Britannica — Sanae Takaichi](https://www.britannica.com/biography/Sanae-Takaichi); [CDP — list of executives, as of 14 October 2026](https://cdp-japan.jp/english/list_of_executives); [House of Councillors — Shunichi Mizuoka profile, as of 25 December 2026](https://www.sangiin.go.jp/japanese/joho1/kousei/eng/members/profile/7004058.htm); [Wikipedia — Shunichi Mizuoka](https://en.wikipedia.org/wiki/Shunichi_Mizuoka); [Wikipedia — 2026 Japanese general election](https://en.wikipedia.org/wiki/2026_Japanese_general_election); [Global Economic Times, 27 December 2026 (Yoshimura heads Ishin)](https://globaleconomictimes.kr/article/1065610041235008); [Komeito, 4 October 2026](https://www.komei.or.jp/en/news/detail/20261004_29066).

### Germany (`GERMANY` roster)

| Party | Roster leader | Checked facts |
| --- | --- | --- |
| Social Democratic Party | **Lars Klingbeil** | Party chair since 2021; co-chair with Bärbel Bas from 27 June 2025, sole chair after Bas resigned in October 2026. Re-elected Vice-Chancellor and Finance Minister in the Merz coalition; announced on 11 December 2026 he will not seek re-election at the January 2027 congress, where Manuela Schwesig and Hubertus Heil were nominated as the incoming co-chairs. As of 27 December 2026 Klingbeil is still chair. |
| Christian Democratic Union | Friedrich Merz | CDU chair since January 2022, re-elected 20 February 2026; Federal Chancellor since 6 May 2025. |
| Alliance 90/The Greens | **Franziska Brantner** | Co-chair with Felix Banaszak since November 2024; both re-elected on 5 December 2026. Roster keeps its single-leader convention and lists Brantner. |
| Alternative for Germany | Alice Weidel | Co-chair with Tino Chrupalla; roster keeps its existing single-leader choice. |
| Free Democratic Party | **Wolfgang Kubicki** | Elected FDP chair on 30 May 2026 (59.27% in a contested vote), succeeding Christian Dürr, who had succeeded Christian Lindner after the 2025 election. |
| BSW | **Fabio De Masi** | Co-chair with Amira Mohamed Ali since 6–7 December 2025, succeeding Sahra Wagenknecht. The party officially changed its name to “Bündnis Soziale Gerechtigkeit und Wirtschaftliche Vernunft” on 1 October 2026 while retaining the BSW abbreviation; the roster keeps the existing “BSW” party label. |
| The Left | Heidi Reichinnek | Co-chair with Jan van Aken; unchanged single-leader choice. |

Sources checked 27 December 2026: [Bundestag party and parliamentary-group leaders PDF, updated 2 December 2026](https://www.bundestag.de/resource/blob/196158/Kapitel_05_07_Partei-_und_Fraktionsvorsitzende.pdf); [SPD party board](https://www.spd.de/partei); [Tagesschau, 11 December 2026 (Klingbeil not seeking re-election)](https://www.tagesschau.de/inland/klingbeil-spd-vorsitz-100.html); [DW, 11 December 2026](https://www.dw.com/en/germany-vice-chancellor-klingbeil-to-step-down-as-spd-chief/a-80204626); [ZDF, 18 December 2026 (Schwesig/Heil nomination)](https://www.zdfheute.de/politik/deutschland/spd-vorsitz-schwesig-heil-100.html); [Bündnis 90/Die Grünen federal board](https://www.gruene.de/leute/unser-bundesvorstand); [Tagesschau, 5 December 2026 (Greens re-elected)](https://www.tagesschau.de/eilmeldung/gruene-vorsitzende-banaszak-brantner-100.html); [FDP, 30 May 2026 (Kubicki elected)](https://www.fdp.de/pressemitteilung/fdp-bundesparteitag-wahlergebnisse-praesidium-4) and [Tagesschau, 30 May 2026](https://www.tagesschau.de/eilmeldung/fdp-vorsitz-kubicki-100.html); [BSW party executive](https://bsw-vg.de/partei/parteivorstand) and [BSW FAQ (renaming)](https://bsw-vg.de/faq); [Bundeswahlleiterin BSW documentation, 10 December 2026](https://bundeswahlleiterin.de/dam/jcr/3855c0fe-d2c6-47e5-b73c-d8ae59279a5c/bsw.pdf); [ZDF, 6 December 2025 (BSW new leadership)](https://www.zdfheute.de/politik/deutschland/bsw-parteitag-amira-mohamed-ali-wahl-linke-brandmauer-100.html).

## Belgium explicit district modes

`countries.BELGIUM` in [`src/data/districts.json`](../src/data/districts.json) previously omitted `modes`, so `availableElectionModes('BELGIUM')` fell back to all three generic modes and wrongly offered First Past the Post. It now declares:

- `modes: ["district-pr", "national-pr"]` — no `district-fptp`;
- `modeInfo["district-pr"]` — label **Belgian Chamber proportional (district PR)**, summary `150 seats · 11 districts · Sainte-Laguë · 76 for a majority`, and a description that states the game uses 11 administrative province/Brussels districts, curated weights/blocs, and Sainte-Laguë with no threshold as a documented approximation of the real 150-seat Chamber system (which uses D’Hondt with a 5% district threshold).

The same constants are written by [`scripts/build-district-data.py`](../scripts/build-district-data.py), so regenerating Belgium preserves them. Geometry, weights, blocs and seat counts were **not** changed; they remain the curated approximations documented in [the Belgium map page](maps/belgium.md). Old Belgium `district-fptp` saves normalise back to `national-pr` and drop the retired FPTP result. [`scripts/verify-belgium-districts.mjs`](../scripts/verify-belgium-districts.mjs) checks the modes, labels, allocation fixtures, save round-trip/fallback and Atlas totals, and is wired into `npm run verify`.

## Missing place regions

Curated places in [`src/data/places.json`](../src/data/places.json) should carry a `region` drawn from that country’s `event_variables.json` region bank. Three entries lacked one; all other curated places already had a valid region:

| Country / place | Region added | Why |
| --- | --- | --- |
| India / Kochi | `Western Ghats` | Existing India region bank entry; Kochi is on Kerala’s south-western coast beside the Western Ghats. |
| Italy / Genoa | `Liguria` | Genoa is the capital of Liguria. The Italy region bank previously listed only nine regions, so `Liguria` was added to `public/data/event_variables.json`. |
| Mexico / Veracruz | `the Gulf Coast` | Veracruz is the principal port city on Mexico’s Gulf coast. The Mexico region bank had no Gulf-coast entry, so `the Gulf Coast` was added to `public/data/event_variables.json`. |

`scripts/validate-data.mjs` now rejects any curated place without a non-empty region that appears in its country’s region bank, and [`scripts/verify-data-hygiene.mjs`](../scripts/verify-data-hygiene.mjs) re-checks all places plus the specific audited entries and explicit district modes.

## Verification

```bash
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`npm run verify` runs all 49 district/map verifiers (including Belgium), six presidential verifiers, the shared electoral-logic check, the data-hygiene verifier and the UI helper checks (including `scripts/verify-presidential-districts.mjs` for simulated presidential voter districts).
