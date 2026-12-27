# Colombia — Chamber of Representatives map and presidential mode

The `COLOMBIA` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Chamber of Representatives** elected on **8 March 2026** for the 2026–2030 Congress: **182 seats** across **33 departmental constituencies** (32 departments plus Bogotá, D.C.) and **21 non-territorial seats**. The same 33 administrative departments form the local projection/map layer for Colombia's standalone **two-round presidential election**. This page records the law in force checked on **27 December 2026**, the 2026 election results and officeholders, the geometry and weights, the documented approximations and the verifier.

## Current Congress and officeholders (checked 27 December 2026)

- **President:** **Abelardo de la Espriella** (Defensores de la Patria), elected in the 21 June 2026 runoff, declared by the CNE on 24 June 2026, and inaugurated on **7 August 2026** for the 2026–2030 term. **Vice-President:** José Manuel Restrepo. Colombia is a presidential system: the President is both head of state and head of government, so `countries.COLOMBIA.hos` is `Abelardo de la Espriella` and `headOfGovernmentTitle` is `President`.
- **2026 presidential result:** first round 31 May 2026 — Abelardo de la Espriella 10,366,143 (43.78%), Iván Cepeda 9,703,921 (40.99%), Paloma Valencia 1,640,989 (6.93%), Sergio Fajardo 1,009,346 (4.26%), others 548,353; 407,304 blank among 23,676,056 valid votes (turnout 57.92% of 41,421,973). Runoff 21 June 2026 — de la Espriella **12,960,166 (49.66%)**, Cepeda **12,708,312 (48.70%)**, 427,026 blank (1.64%); 26,095,504 valid votes, turnout 63.60%.
- **Senate (2026–2030):** **103 seats** — 100 elected nationwide by the cifra repartidora (D’Hondt) with a **3%** threshold, two elected by the special nationwide indigenous constituency, and one seat for the second-placed presidential candidate (Iván Cepeda) under the opposition statute. Decreto 0720 de 2025 fixes 102 seats plus the conditional 103rd opposition seat. Results (CNE): Historic Pact 25, Democratic Center 17, Liberal 13, Alliance for Colombia 11, Conservative 10, Party of the U 8, Radical Change–ALMA 7, Colombia Now 5, National Salvation 4, plus MAIS and AICO (1 each) in the indigenous constituency and Cepeda's opposition seat.
- **Chamber (2026–2030):** **182 seats** — 161 territorial seats across 32 departments plus Bogotá, D.C. (apportionment fixed by art. 176 using the 1985 census and unchanged from 2002), **16** Special Transitory Peace Constituencies (CITREP, contested for the last time in 2026), **two** Afro-descendant seats, **one** indigenous seat, **one** overseas seat, and **one** seat for the runner-up vice-presidential candidate (Aída Quilcué) under the opposition statute. Decreto 0721 de 2025 sets the maximum at 182. The special Raizal seat created by Acto Legislativo 02/2015 was **not filled** for 2026–2030 because the implementing law had not been enacted (Decreto 719 de 2025). The 2022–2026 Chamber had **188** seats including five guaranteed Comunes seats and the unfilled Raizal seat; the 2022–2026 Senate had **108** seats including five Comunes seats. Those transitional seats expired on 20 July 2026, so this implementation uses the current **182 Chamber / 103 Senate** figures rather than the outgoing 2022–2026 totals of 188 Chamber / 108 Senate.
- **2026 legislative result (party totals in the 161 territorial Chamber seats and the 100-seat Senate ballot):** Historic Pact led both ballots (4,472,061 Senate votes, 22.96%, 25 nationwide Senate seats; 3,880,148 Chamber votes, 20.63%, 36 of the 161 territorial seats), followed by Democratic Center, Liberal, Conservative, Party of the U, Radical Change and Green Alliance. Party-level game seats are simulated from the roster and local blocs, not a replay of these totals.

Sources for this section are listed at the end.

## What the game implements

`countries.COLOMBIA` offers **`district-pr`** (Chamber of Representatives) and **`national-pr`** (Senate / national vote share), with `mapKind: "admin"` and 33 departments.

| Item | Config / approximation |
| --- | --- |
| Chamber label / summary | **Chamber of Representatives** · `182 seats · 33 departments · cifra repartidora · 92 majority` |
| Districts | 33 departments/Capital District, `nation: "Colombia"`, six natural-region aggregates (Andina, Caribe, Pacífica, Orinoquía, Amazonía, Bogotá D.C.) |
| Groups | 33 one-department groups; 21 departments with ≥3 seats use `allocation: "d-hondt"` (cifra repartidora) and `threshold: round(50 / seats, 4)` percent; 12 two-seat departments use `allocation: "hare-largest-remainder"` and `threshold: 15` percent |
| Territorial seats | 161 official seats, apportioned across 33 departments (EU EOM 2026 Annex II) |
| Non-territorial seats | 21 (16 CITREP + 2 Afro + 1 indigenous + 1 overseas + 1 opposition). Since the engine only draws departmental groups, these are **approximated** by distributing 21 seats across the 33 departments by largest remainder on the 2026 registered electorate, making the modelled Chamber **182 seats**. The actual special constituencies, their separate rolls and candidate-level results are not modelled. |
| Majority | **92 of 182** (strictly more than 50%) |
| Senate (`national-pr`) | `modeInfo.national-pr` explains the current **103-seat** Senate (100 nationwide + 2 indigenous + 1 opposition; 3% threshold). The game's `national-pr` mode is the shared **national vote-share** campaign; it does not allocate the 100 Senate seats separately. |
| Presidential | `PRESIDENTIAL_COUNTRIES` includes `COLOMBIA`, system `two-round`; `presidentialUnit: "district"` and `presidentialUnitLabels: { one: "department", many: "departments" }`; the 33 departments are projection/map units only. |

### Chamber allocation rules and the game's threshold approximation

Constitution **article 263** (as amended) defines the party-level rules:

- **Three or more seats (21 departments):** the *cifra repartidora* (successively divide each list's votes by 1, 2, 3 …; the smallest quotient among the seats available is the divisor; each list wins seats as many times as the divisor fits its vote). This is mathematically **D’Hondt highest averages**. Lists must exceed **50% of the electoral quotient** (`valid votes / seats`) — i.e. `50 / seats` percent of the department's valid votes.
- **Exactly two seats (12 departments):** the Constitution applies the **cuociente electoral** (Hare quota) among lists exceeding **30% of the quotient**. For two seats, 30% of the quotient equals **15% of valid votes**. The engine implements this as `allocation: "hare-largest-remainder"` with group `threshold: 15`.
- **One seat:** plurality; no department currently has one seat (minimum two).
- If no list clears the threshold, the seats are distributed among all registered lists under the applicable method. The engine has this fallback.
- Open or closed lists with *voto preferente* are not modelled: the game elects parties/one candidate per party, not individual list members. Candidate ranking, alternates, gender/ethnic list quotas and coalition-list mechanics are outside scope.
- Group thresholds use valid votes cast in the department (the engine's group denominator), which matches the constitutional formula's party-level threshold; the real count includes blank votes in valid votes, while the game's simulated party shares have no separate blank row.

### Apportionment and modelled 2026 departmental seats

The 161 territorial seats are the official distribution (EU EOM Colombia 2026 Final Report, Annex II, citing DANE 2025 projections and the unchanged 1985-census apportionment). The **modelled chamber seats** column adds the documented largest-remainder approximation of 21 non-territorial seats; it is **not** an official per-department Chamber seat total. Note that the 2026 electorate (Registraduría) differs slightly from the EU Annex II table's 40,036,202 total because the table transcribes Vaupés as 26,126 while the official census release lists 26,162; this implementation uses the official 26,162 and total **40,036,238 domestic voters**.

| Department | Natural region | 2026 electorate | Territorial seats | Approx. special seats | Modelled chamber seats |
| --- | --- | ---: | ---: | ---: | ---: |
| Bogotá, D. C. | Bogotá D.C. | 6,101,479 | 18 | 3 | 21 |
| Antioquia | Andina | 5,404,926 | 17 | 3 | 20 |
| Valle del Cauca | Pacífica | 3,800,777 | 13 | 2 | 15 |
| Cundinamarca | Andina | 2,288,130 | 7 | 1 | 8 |
| Atlántico | Caribe | 2,133,135 | 7 | 1 | 8 |
| Santander | Andina | 1,867,345 | 7 | 1 | 8 |
| Bolívar | Caribe | 1,794,168 | 6 | 1 | 7 |
| Córdoba | Caribe | 1,406,985 | 5 | 1 | 6 |
| Norte de Santander | Andina | 1,382,708 | 5 | 1 | 6 |
| Nariño | Pacífica | 1,233,757 | 5 | 1 | 6 |
| Tolima | Andina | 1,177,350 | 6 | 1 | 7 |
| Magdalena | Caribe | 1,095,749 | 5 | 1 | 6 |
| Cauca | Pacífica | 1,078,208 | 4 | 1 | 5 |
| Boyacá | Andina | 1,045,700 | 6 | 1 | 7 |
| Huila | Andina | 939,740 | 4 | 1 | 5 |
| Cesar | Caribe | 931,353 | 4 | 1 | 5 |
| Risaralda | Andina | 874,695 | 4 | 0 | 4 |
| Meta | Orinoquía | 849,587 | 3 | 0 | 3 |
| Caldas | Andina | 834,103 | 5 | 0 | 5 |
| Sucre | Caribe | 768,586 | 3 | 0 | 3 |
| La Guajira | Caribe | 708,871 | 2 | 0 | 2 |
| Quindío | Andina | 504,543 | 3 | 0 | 3 |
| Chocó | Pacífica | 363,743 | 2 | 0 | 2 |
| Caquetá | Amazonía | 330,453 | 2 | 0 | 2 |
| Casanare | Orinoquía | 328,998 | 2 | 0 | 2 |
| Putumayo | Amazonía | 264,820 | 2 | 0 | 2 |
| Arauca | Orinoquía | 223,380 | 2 | 0 | 2 |
| Guaviare | Amazonía | 70,147 | 2 | 0 | 2 |
| Vichada | Orinoquía | 58,204 | 2 | 0 | 2 |
| Amazonas | Amazonía | 57,440 | 2 | 0 | 2 |
| San Andrés y Providencia | Caribe | 54,067 | 2 | 0 | 2 |
| Guainía | Amazonía | 36,929 | 2 | 0 | 2 |
| Vaupés | Amazonía | 26,162 | 2 | 0 | 2 |
| **Total** | | **40,036,238** | **161** | **21** | **182** |

## Map geometry and provenance

- **Source:** geoBoundaries `COL/ADM1` simplified GeoJSON, boundary ID `COL-ADM1-41075838`, boundary year **2024**, source **Instituto Geográfico Agustín Codazzi (IGAC)**, licence **Creative Commons Attribution 4.0 International (CC BY 4.0)**. API metadata: <https://www.geoboundaries.org/api/current/gbOpen/COL/ADM1/>. The 33 features match the 32 departments plus the Capital District (`Distrito Capital de Bogotá`), with San Andrés, Providencia y Santa Catalina as a `MultiPolygon` of three islands. The download is cached under `/tmp/opencode/geo/colombia/` (not committed).
- **Kind:** `mapKind: "admin"`. These are official administrative departments, not a separate parliamentary constituency boundary file. The 33 administrative areas coincide with the 33 territorial Chamber constituencies; special/non-territorial constituencies have no geographic polygon and are approximated in seat counts only.
- **Projection:** north-up equirectangular at the mainland mean latitude (~4.12°N): `x = lon × cos(mid_lat)`, `y = −lat` (SVG y grows downward), fitted into the main box `(25, 20)`–`(690, 680)` with 16 px padding and Shapely simplification tolerance 0.45. The 32 mainland departments fill the left/centre of the shared `1000 × 700` canvas.
- **San Andrés inset:** because the archipelago lies far in the western Caribbean (about 12.5–13.4°N, 81.4–81.7°W), it is fitted separately into a real-geometry inset box `(715, 500)`–`(975, 665)` with 14 px padding and tolerance 0.15. There is no schematic overseas tile; the overseas Chamber constituency is only approximated in seat totals, not drawn.
- **Labels/paths:** representative points of each feature's largest retained part; all polygons are emitted as `M…L…Z` paths rounded to 0.1 SVG units. Total path size is about **69 KB**.
- **Builder:** [`scripts/build-colombia-district-data.py`](../../scripts/build-colombia-district-data.py) reads the committed reference [`scripts/data/colombia-2026.json`](../../scripts/data/colombia-2026.json), validates the 33 departments, 2026 census total, territorial 161 seats, 21-seat largest-remainder allocation, and presidential totals, fetches/caches the geoBoundaries geometry, replaces **only** `countries.COLOMBIA` in `src/data/districts.json`, preserves every other country/top-level field, and writes atomically.

## Weights, 2026 census and local blocs

- **Weights:** official **2026 Congress registered electorate by department**, Registraduría Nacional del Estado Civil, published 18 February 2026. The census totals **41,287,084**: **40,036,238** in the 33 domestic departments (summed in the table above) and **1,250,846** abroad. Only the 33 domestic departments are map units; overseas voters (3.0% of the census) are not shown geographically and are not in the 33 weight sums. The weights are registered voters, not population and not a presidential-only roll.
- **Six game blocs** in `public/data/countries.json`: `progresismo_popular`, `uribismo_seguridad`, `conservadurismo_catolico`, `centro_liberal_urbano`, `maquinarias_regionales`, `pueblos_territoriales`. Country weights are 0.25 / 0.20 / 0.13 / 0.16 / 0.17 / 0.09 and country values are `prog_cons` 3, `nat_glob` −10, `env_eco` −3, `soc_cap` 6, `pac_mil` 16, `auth_ana` 0, `rel_sec` 6; each bloc’s full center, variance and salience are in `countries.json`.
- **Local profiles:** each department's six bloc shares are a documented **curated approximation** computed by the builder from the official **31 May 2026 first-round presidential votes by department** (de la Espriella, Cepeda, Valencia, Fajardo, all other candidates), using this candidate-to-bloc matrix (rows normalised before applying):

| 2026 first-round candidate | progresismo | uribismo | conservadurismo | centro liberal | maquinarias | pueblos |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Abelardo de la Espriella | 0.03 | 0.42 | 0.20 | 0.12 | 0.23 | 0.00 |
| Iván Cepeda | 0.60 | 0.02 | 0.04 | 0.10 | 0.08 | 0.16 |
| Paloma Valencia | 0.03 | 0.48 | 0.28 | 0.11 | 0.10 | 0.00 |
| Sergio Fajardo | 0.16 | 0.08 | 0.10 | 0.50 | 0.12 | 0.04 |
| Others | 0.18 | 0.10 | 0.10 | 0.24 | 0.20 | 0.18 |

- **Geographic uplifts** (share of candidate votes added to the named bloc before normalising, distinguishing blocs that share a candidate basket): `pueblos_territoriales` in Chocó +0.15, Vaupés +0.13, Amazonas/Guainía +0.12, San Andrés +0.12, Cauca +0.10, La Guajira +0.09, Nariño +0.09, Putumayo +0.08, Vichada/Guaviare +0.07–0.08, Caquetá +0.05, Valle del Cauca +0.03; `uribismo_seguridad` in Antioquia +0.08, Norte de Santander +0.06, Santander/Casanare +0.05, Meta +0.04, Caldas/Risaralda +0.03, Quindío +0.02; `conservadurismo_catolico` in Huila +0.07, Boyacá +0.06, Tolima +0.05, Caldas +0.04, Cauca/Nariño/Santander +0.02; `maquinarias_regionales` in Sucre +0.09, Bolívar/Córdoba +0.08, Magdalena/Cesar +0.07, Atlántico/La Guajira +0.06, Cundinamarca +0.05, Tolima +0.04, Bogotá +0.03; `centro_liberal_urbano` in Bogotá +0.10, Valle del Cauca +0.05, Antioquia/Atlántico +0.04, Santander +0.03, Risaralda/Quindío +0.02; `progresismo_popular` in Bogotá +0.04, Valle del Cauca/Atlántico +0.03. A **0.8% floor** of the department's candidate votes is then applied to every bloc and the six values are normalised to four decimals.
- **Anchors / sanity checks:** Chocó leads `pueblos_territoriales` (24.1%), Norte de Santander leads `uribismo_seguridad` (36.9%), Huila leads `conservadurismo_catolico` (20.3%), Bogotá leads `centro_liberal_urbano` (20.4%), Sucre leads `maquinarias_regionales` (20.9%), and Putumayo/Vaupés/Chocó lead `progresismo_popular` (~41–42%). These reproduce the broad 2026 geography (Cepeda's Pacific/Caribbean/Amazon strength; de la Espriella's Andean/Antioquia/Santander strength).
- **Why first round?** The first round includes distinct Valencia (Centro Democrático), Fajardo (centre) and minor-candidate baskets, giving more information to separate the right, centre and regional-machine blocs than the two-candidate runoff alone. Second-round departmental results are retained in `scripts/data/colombia-2026.json` for provenance and cross-checking; they sum to the official runoff totals.
- **Limitations:** these six blocs are synthetic game archetypes, not survey data, official demographic profiles, or a forecast. Departmental party votes for the 2026 Chamber/Senate election are not used directly because there are many local lists and coalitions; a party-family candidate heuristic plus documented uplifts is used instead. The game roster is eight parties, not the full real party/coalition field.

## Presidential election mode

Colombia is registered in `PRESIDENTIAL_COUNTRIES` with system **`two-round`** (not Electoral College or plurality). The President is elected by the **national popular vote**, not by departments.

### Current law and 2026 result (checked 27 December 2026)

- **Constitution article 190:** the President is elected for a **four-year term** by “la mitad más uno de los votos que, de manera secreta y directa, depositen los ciudadanos”. If no candidate obtains that majority, a **new vote is held three weeks later** between the **two candidates with the highest votes**, and the candidate with the most votes is declared President. Article 197 bars re-election. Article 258(1) provides for a repeat first-round vote if blank votes constitute a majority of valid votes; in a runoff a blank majority has only symbolic effect and the more-voted candidate wins.
- **2026 election:** first round **31 May 2026** (13 candidates; no majority), runoff **21 June 2026**, official national scrutiny declared **24 June 2026**; de la Espriella 12,960,166 (49.66%) vs Cepeda 12,708,312 (48.70%), with 427,026 blank (1.64%) and 26,095,504 valid votes. The next presidential election is due in **2030** (the last Sunday of May under Código Electoral art. 207, unless the law changes or an early vacancy occurs).
- **Game model:** the final poll checks for **strictly more than 50%**; exactly 50% goes to a contained runoff simulated from the actual electorate's preferences between the top two, with second-round voter transfers. The game has no blank-ballot row, so simulated percentages are shares of votes for candidates: the threshold approximates “more than 50% of valid votes including blank” only when blank is nil. Candidate eligibility, President–Vice-President tickets and running mates, coalition tickets, primaries, campaign finance, blank-vote repeat rules, tie-breaks and the 2030 calendar are not modelled.
- **Map/projection units:** `presidentialUnit: "district"`, labels department/departments. All **33 departments** are used; each department's shares derive from its local six-bloc profile and the poll's per-bloc support, sum to 100%, and are weighted by the 2026 domestic registered electorate (total 40,036,238; normalised to 1) so the weighted average matches the national poll. Departments are **not an electoral college**. Declaration Night reveals 33 departments; results expose department highlights and the runoff transfer Sankey. Saves force `electoralSystem: { mode: "national-pr" }`, drop parliamentary district results, preserve `system: "two-round"`, both rounds' 33-department breakdowns and transfers, and legacy saves without `system` default to `two-round`.
- **Sources:** Constitution of Colombia 1991 PDF (Presidencia): <https://dapre.presidencia.gov.co/normativa/normativa/Constitucion-Politica-Colombia-1991.pdf>; Registraduría/CNE 2026 result and calendar pages; CNE Resolución E-2838 of 4 June 2026 (first round) and E-3181 of 24 June 2026 (declaration); Registraduría 2026 second-round Q&A page (`registraduria.gov.co/El-voto-en-blanco-no-tiene-efectos-juridicos-para-la-segunda-vuelta-de-las.html`); OAS/EOM 2026 third report (`oas.org/fpdb/press/2026_EOM_Colombia_Presidential_Runoff_Third_Report_ENG.pdf`); EU EOM Colombia 2026 Final Report; AP/Reuters/El Tiempo coverage of the 24 June declaration and 21 June runoff.

## Party roster (checked 27 December 2026)

`public/data/parties.json` has **eight** playable parties. Each entry uses a current leader/director/party president as the game candidate; leaders and colours are documented here because the game is not a snapshot of every leader or coalition.

| Party (game) | Leader (game) | 2026 context / leadership source | Colour |
| --- | --- | --- | --- |
| Historic Pact | Gustavo Petro | Former President; elected president of Pacto Histórico by its provisional national coordination on 16 October 2026. 2026 presidential candidate was Iván Cepeda. | `#8F3292` |
| Democratic Center | Gabriel Vallejo | National director since April 2024; party founder/leader Álvaro Uribe. 2026 presidential candidate was Paloma Valencia. | `#63B9EA` |
| Colombian Liberal Party | César Gaviria | National director since 2017; confirmed still in post after September 2026 reports. | `#E0040B` |
| Colombian Conservative Party | Omar Yepes | Party president by December 2026; Efraín Cepeda had held the post earlier in 2026 before Omar Yepes was reported as president in December 2026. | `#1351BC` |
| Party of the U | Dilian Francisca Toro | Maximum national leader in 2026 (former governor of Valle del Cauca; formal direction includes a collegial body including Clara Luz Roldán). | `#E87E13` |
| Radical Change | Enrique Vargas Lleras | Co-director with Fuad Char Abdala after founder Germán Vargas Lleras died on 8 May 2026; Gonzalo Baute and Julio César Triana joined the political co-direction in December 2026. | `#00529E` |
| Green Alliance | Carolina Espitia | Co-president elected 13 April 2026 alongside Rodrigo Romero (and the late Antonio Navarro Wolff); party co-president in December 2026. | `#008431` |
| Defenders of the Homeland | Abelardo de la Espriella | Party founder/leader and President of Colombia; legalized by CNE on 3 August 2026; first provisional national director Camilo Noguera Abello. | `#C9A227` |

Colours follow 2026 party seat charts (Historic Pact purple, Centro Democrático light blue, Liberal red, Conservative blue, La U orange, Cambio Radical dark blue, Alianza Verde green); Defensores de la Patria uses Colombian yellow/blue/red, represented in-game by a distinct gold `#C9A227` so it remains distinguishable in the map/chart palette. Ideological axes are curated descriptions of each platform, not official party scores.

## Sources (checked 27 December 2026)

- **Electoral census 2026:** Registraduría Nacional del Estado Civil, *41.287.084 colombianos están habilitados para votar en las elecciones de Congreso de 2026* (18 February 2026), reproduced with the departmental table by Magdalena Noticias <https://magdalenanoticias.co/41-287-084-colombianos-estan-habilitados-para-votar-en-las-elecciones-de-congreso-de-2026/>, 360 Radio <https://360radio.com.co/elecciones-congreso-confirmado-el-censo-electoral-total-y-por-departamentos-en-colombia/211156/>, and El Tiempo <https://www.eltiempo.com/politica/elecciones-colombia-2026/registraduria-publica-oficialmente-el-censo-electoral-para-las-elecciones-de-2026-41-287-084-colombianos-habilitados-para-votar-3533348>; Alfil's departmental registry table <https://www.alfil.co/investigaciones/peso-del-censo-por-territorio>.
- **2026 presidential results:** Registraduría / CNE official scrutiny tables as tabulated at <https://en.wikipedia.org/wiki/2026_Colombian_presidential_election> (department first-round and second-round tables sourced to Registraduría's Observatorio electoral; checked 27 Dec 2026), plus AP <https://apnews.com/article/colombia-election-ivan-cepeda-concedes-de-la-espriella-e0a39ed59a9d432d318e11c1e0735f4e>, Reuters <https://www.reuters.com/world/americas/colombia-votes-runoff-pitting-leftist-reformer-against-law-and-order-newcomer-2026-06-21/>, El Tiempo CNE declaration <https://www.eltiempo.com/politica/elecciones-colombia-2026/abelardo-de-la-espriella-es-oficialmente-el-presidente-electo-cne-oficializa-los-escrutinios-y-promulga-su-eleccion-3566824>, OAS/EOM third report <http://www.oas.org/fpdb/press/2026_EOM_Colombia_Presidential_Runoff_Third_Report_ENG.pdf>, and EU EOM final report <https://www.eeas.europa.eu/sites/default/files/2026/documents/Final%20Report%20EU%20EOM%20Colombia%202026%20EN.pdf>.
- **2026 legislative results and Chamber apportionment:** EU EOM Colombia 2026 Final Report, Annex II (161 territorial seats; departmental voters table); Senate press release *Ojo al dato: ¿cuántos senadores y representantes se eligen este 8 de marzo?* (20 Feb 2026) <https://www.senado.gov.co/index.php/el-senado/noticias/7175-ojo-al-dato-cuantos-senadores-y-representantes-se-eligen-este-8-de-marzo>; MOE *Resultados Electorales en Colombia: Elecciones Congreso 2026* <https://moe.org.co/resultados-electorales-en-colombia-elecciones-congreso-2026/>; Senate Decreto 0720 de 2025 <https://dapre.presidencia.gov.co/normativa/normativa/DECRETO%200720%20DEL%2025%20DE%20JUNIO%20DE%202025.pdf>; Chamber Decreto 0721 de 2025 <https://sidn.ramajudicial.gov.co/SIDN//NORMATIVA/TEXTOS_COMPLETOS/5_DECRETOS/DECRETOS%202025/Decreto%200721%20de%202025.pdf>; Decreto 719 de 2025 on the unfilled Raizal seat <http://www.suin-juriscol.gov.co/viewDocument.asp?id=30055110>; 2026 parliamentary results tables <https://en.wikipedia.org/wiki/2026_Colombian_parliamentary_election>.
- **Law:** Constitution of Colombia 1991 (arts. 171, 176, 190, 197, 258, 263) <https://dapre.presidencia.gov.co/normativa/normativa/Constitucion-Politica-Colombia-1991.pdf>; Decreto Ley 2241 de 1986 (Código Electoral) arts. 207, 262–263; Registraduría cartilla for 2026 scrutineers <https://www.registraduria.gov.co/IMG/pdf/cartilla_comision_escrutadora_congreso.pdf>; Vote360 *Cifra repartidora y umbral* (verified 27 Nov 2026) <https://vote360.co/cifra-repartidora-umbral>; El Universal explainer (8 Mar 2026) <https://www.eluniversal.com.co/colombia/2026/03/08/elecciones-como-se-asignan-curules-al-congreso-con-umbral-y-la-cifra-repartidora>.
- **Party leadership:** Pacto Histórico (Gustavo Petro) <https://www.elpais.com.co/politica/gustavo-petro-es-el-nuevo-presidente-del-pacto-historico-exmandatario-sera-el-lider-de-cara-a-las-elecciones-regionales-del-2027-1654.html>; Centro Democrático (Gabriel Vallejo) <https://www.elespectador.com/politica/gabriel-vallejo-habla-de-alvaro-uribe-y-abelardo-de-la-espriella-desde-el-centro-democratico>; Liberal (César Gaviria) <https://www.elnuevosiglo.com.co/politica/convencion-del-partido-liberal-no-seria-este-ano-y-gaviria-sigue-firme>; Conservative (Omar Yepes, Dec 2026) <https://www.infobae.com/colombia/2026/12/26/presidente-del-partido-conservador-hizo-un-llamado-a-abelardo-de-la-espriella-a-bajar-la-tension-entre-el-gobierno-y-el-congreso-independencia-total>; La U (Dilian Francisca Toro) <https://www.ecosdelcombeima.com/politica/nota-198988-andres-hurtado-con-doble-poder-en-el-partido-de-la-u-precandidato-a-la-alcaldia>; Cambio Radical codirectors <https://www.eltiempo.com/politica/partidos-politicos/cambio-radical-reconfigura-su-direccion-de-cara-a-las-elecciones-de-2027-gonzalo-baute-y-julio-cesar-triana-se-suman-a-la-cupula-3608685>; Alianza Verde co-presidents <https://caracol.com.co/2026/04/14/la-senadora-boyacense-carolina-espitia-es-nueva-copresidenta-del-partido-alianza-verde>; Defensores de la Patria legalization <https://elpais.com/america-colombia/2026-08-03/abelardo-de-la-espriella-tiene-partido-propio-el-consejo-nacional-electoral-avala-a-defensores-de-la-patria.html> and leadership <https://es.wikipedia.org/wiki/Defensores_de_la_Patria>.
- **Geometry:** geoBoundaries COL ADM1 metadata and simplified GeoJSON <https://www.geoboundaries.org/api/current/gbOpen/COL/ADM1/> (IGAC, boundary year 2024, CC BY 4.0).

## Regeneration and verification

```bash
python3 scripts/build-colombia-district-data.py   # rebuilds countries.COLOMBIA only, atomically
node scripts/verify-colombia-districts.mjs        # deterministic verifier
npm run validate:data && npm run typecheck && npm run build
```

`scripts/verify-colombia-districts.mjs` is wired into `npm run verify:districts` / `npm run verify`. It asserts the country definition and six blocs, eight-party roster/leaders/colours, event bank, seven places, party-name lexicon, Hispanic + Afro-Colombian leader pools and search aliases; 33 departments/33 groups/182 seats with the 161-territorial + 21-special approximation and 2026 electorate weights; map orientation, San Andrés inset placement, breadcrumb text and labels; all-six-bloc positive sums and documented geographic anchors; the 12 two-seat Hare groups versus 21 D’Hondt groups, exact thresholds, boundary and zero-vote fixtures; mandate helpers; Atlas 33 departments / 6 natural regions / 182 seats / 92 majority; save normalization round-trip and rejection of inconsistent totals; and the full Colombia presidential campaign (support, copy, 33 weights/units, campaign and finalize projections, 33-step Declaration Night, runoff transfers and convergence, withdrawal framework, save round-trip/legacy defaults).
