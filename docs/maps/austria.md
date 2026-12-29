# Austria Nationalrat and presidential map

Austria has two bundled map layers in [`countries.AUSTRIA`][districts-json]:

- **Base layer — 9 Bundesländer:** the country's nine states, used for the standalone **Presidential election** campaign type (`PRESIDENTIAL_COUNTRIES` includes `AUSTRIA`, system `two-round`) and as the default `national-pr` map. The nine states are also the legal presidential *Landeswahlkreise* under **Bundespräsidentenwahlgesetz 1971 (BPräsWG) § 3(1)**.
- **Parliamentary mode layer — 39 Regionalwahlkreise (`district-pr`):** the real lower-tier Nationalrat constituencies under the **Nationalrats-Wahlordnung 1992 (NRWO)** as consolidated in 2026, with a documented engine approximation explained below. The 2024 National Council result is reproduced exactly at party level by the third-scrutiny national D'Hondt allocation, but the game does not simulate the separate first and second Hare quota tiers, the basic-mandate exception or open preference votes.

Nothing here is official party-bloc membership or a forecast. The 2024 state and Regionalwahlkreis votes are official BMI figures used to derive documented **heuristic** local profiles for the game's five Austria blocs; the 2022 presidential state results are retained as a geography sanity check only.

## Current Nationalrat law and sources (checked 29 December 2026)

- **Composition, suffrage and term.** The **Nationalrat** has **183 members**, elected for a **five-year legislative period** (B-VG Art. 27). Elections are general, equal, direct, personal, free and secret; active voting age is **16**, passive voting age **18** (B-VG Art. 26; NRWO). There is no compulsory voting. A party needs at least one Land list to be voted for and a federal list to take part in the third scrutiny; the game does not model list nomination or sponsorship rules.
- **Constituencies and seat apportionment.** The federal territory is divided into **9 Landeswahlkreise** (the Bundesländer) and **39 Regionalwahlkreise** (NRWO §§ 2–3). The 183 seats are apportioned to the nine Länder under NRWO § 4 from the last census (31 October 2021) using citizens resident in Austria plus registered citizens abroad, with fractional remainders. **BGBl. II Nr. 180/2023** sets the current contingents: Burgenland 7, Kärnten 12, Niederösterreich 37, Oberösterreich 32, Salzburg 11, Steiermark 27, Tirol 16, Vorarlberg 8 and Wien 33. Those Land contingents are then distributed across the 39 Regionalwahlkreise for the first scrutiny; the Regionalwahlkreis seat contingents also total 183.
- **Wahlzahl (Hare quota, rounded up).** Before the allocation, each Land's **Wahlzahl** is calculated as the total valid votes in the Landeswahlkreis divided by the number of seats apportioned to that Land, **rounded up in every case to the next whole number** (NRWO § 96(7)). The same Land Wahlzahl is used in both the first and second scrutiny; it is not recalculated per Regionalwahlkreis.
- **First scrutiny — basic mandates (§ 97).** In each of the 39 Regionalwahlkreise, every party receives as many **basic mandates** (*Grundmandate*, also called direct mandates) as the Land Wahlzahl is contained in its Regionalwahlkreis party vote total (full Hare quotas; remainders are not allocated in this tier). Because the Wahlzahl is set at Land level and many Regionalwahlkreise have only 1–9 seats, most Regionalwahlkreise elect fewer basic mandates than their nominal contingent; in 2024 the first scrutiny elected **80** basic mandates.
- **Qualification for the second and third scrutiny (§ 100).** A party that won no basic mandate in any Regionalwahlkreis must receive **at least 4% of valid votes nationwide** to participate in the second and third scrutiny. **A basic mandate is therefore a genuine alternative qualification route to the 4% threshold**: a regional party with a basic mandate but under 4% nationwide can still take part in the Land and federal allocations. In 2024 all five parties that won seats passed 4% (NEOS 9.14%, GRÜNE 8.24%, FPÖ 28.85%, ÖVP 26.27%, SPÖ 21.14%); none of the lists below 4% won a basic mandate.
- **Second scrutiny — Land mandates (§ 101).** In each Landeswahlkreis, a qualifying party receives as many Land-level mandates as the Wahlzahl is contained in its Land party vote total, **minus any basic mandates it won in that Land's Regionalwahlkreise**. In 2024 this second scrutiny allocated **68** seats beyond the 80 basic mandates (148 Land-level seats in total). The remaining Land seats after the second scrutiny are not lost: they are among the mandates filled at federal level.
- **Third scrutiny — federal equalisation (§ 107).** All **183 seats**, less mandates won by parties that did not submit a federal list, are allocated nationwide by the **D'Hondt** highest-averages method among the parties qualified under § 100 that submitted a federal list. Each party's entitlement is then reduced by the mandates it already won in the first and second scrutiny; the difference is filled from its federal list. In 2024 the third scrutiny assigned **35** federal-list mandates (FPÖ 9, ÖVP 8, SPÖ 7, NEOS 6, GRÜNE 5), producing final party totals of **FPÖ 57, ÖVP 51, SPÖ 41, NEOS 18 and GRÜNE 16**. Those final totals equal the nationwide D'Hondt allocation of all 183 seats among the five parties at or above 4%.
- **Open preference votes.** Voters cast a party vote and may also cast up to **three preference votes** — one for a candidate on the Regionalparteiliste, one on the Landesparteiliste and one on the Bundesparteiliste (NRWO § 79; the game models party leaders only, not candidate lists). A candidate is moved ahead on the list if they receive:
  - **14%** of the party's valid votes in their Regionalwahlkreis (first scrutiny, § 97(3));
  - at least the **Land Wahlzahl** or **10%** of the party's valid votes in the Landeswahlkreis (second scrutiny, § 102(3));
  - **7%** of the party's valid votes nationwide (third scrutiny, § 108(2)).

  Candidates who cross a threshold are ordered by preference votes ahead of the list; remaining mandates follow the party list order. The game does not simulate preference votes, candidate reordering or candidate-level list assignment.
- **2024 National Council result and official mandate tiers.** The election was held on **29 September 2024**; the Bundeswahlbehörde established the final result on **16 October 2024**. There were **6,346,059** registered voters, **4,929,745** ballots cast, **46,857** invalid and **4,882,888** valid votes. The official *endgültiger Mandatsspiegel* of 24 October 2024 records the three tiers and final seats below.

| Party | Valid votes | Share | Basic mandates (§ 97) | Land mandates (§ 101) | Federal mandates (§ 107) | Final seats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| FPÖ | 1,408,512 | 28.85% | 34 | 14 | 9 | 57 |
| ÖVP | 1,282,734 | 26.27% | 30 | 13 | 8 | 51 |
| SPÖ | 1,032,233 | 21.14% | 15 | 19 | 7 | 41 |
| NEOS | 446,379 | 9.14% | 0 | 12 | 6 | 18 |
| GRÜNE | 402,109 | 8.24% | 1 | 10 | 5 | 16 |
| **Total** | **4,882,888** | **100%** | **80** | **68** | **35** | **183** |

The seven lists below 4% (BIER 98,395; KPÖ 116,891; KEINE 27,830; LMP 28,488; MFG 19,785; GAZA 19,376; BGE 156) won no seats or basic mandates.

- **State Wahlzahlen and 2024 tier totals.**

| State | Seats | Valid votes | Wahlzahl 2024 | Basic mandates | State-list mandates |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burgenland | 7 | 190,099 | 27,157 | 3 | 1 |
| Kärnten | 12 | 328,828 | 27,403 | 4 | 4 |
| Niederösterreich | 37 | 1,050,964 | 28,405 | 17 | 16 |
| Oberösterreich | 32 | 868,253 | 27,133 | 17 | 10 |
| Salzburg | 11 | 303,439 | 27,586 | 4 | 3 |
| Steiermark | 27 | 740,246 | 27,417 | 16 | 8 |
| Tirol | 16 | 398,754 | 24,923 | 5 | 7 |
| Vorarlberg | 8 | 197,268 | 24,659 | 4 | 2 |
| Wien | 33 | 805,037 | 24,396 | 10 | 17 |
| **Total** | **183** | **4,882,888** | — | **80** | **68** |

- **Sources:** RIS consolidated **Nationalrats-Wahlordnung 1992 (NRWO)**, Fassung vom 26 December 2026 (`https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10001199`), especially §§ 2–4, 79, 96(7), 97, 100, 101, 102(3), 107 and 108(2); RIS consolidated B-VG Fassung vom 27 December 2026 (`https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000138`), especially Art. 26–27 and Art. 60; **BGBl. II Nr. 180/2023** seat contingents (`https://ris.bka.gv.at/Dokumente/BgblAuth/BGBLA_2023_II_180/BGBLA_2023_II_180.pdfsig`); BMI **Nationalratswahl 2024** (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/start.html`), final result workbook (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/endgueltiges_ergebnis_beschluss_bundeswahlbehoerde_16102024.xlsx`), final registered-voter workbook (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/wahlberechtigte_endgueltig_16102024.xlsx`), **endgültiger Mandatsspiegel** of 24 October 2024 (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/endgueltiger_mandatsspiegel_bf_24102024.pdf`), and BMI **Wahlkreiseinteilung** (`https://www.bmi.gv.at/412/nationalratswahlen/wahlkreiseinteilung.html`); Parliament Österreich, *Wie führt der Weg zum Nationalratsmandat?* and *Wie erstellen Parteien ihre Wahllisten?*; BMI *Vorzugsstimmen* (`https://www.bmi.gv.at/412/Nationalratswahlen/Vorzugsstimmen.aspx`).

## Map geometry and provenance

### Base layer: 9 Bundesländer (presidential and default map)

- **Source:** geoBoundaries **AUT ADM1** (9 features), metadata `boundaryName` Austria, `boundaryCanonical` Bundesländer, `boundaryYear` 2017, `boundarySource` geoBoundaries / Federal Office for Metrology and Survey (*Bundesamt für Eich- und Vermessungswesen*, BEV), `boundaryLicense` **Creative Commons Attribution-ShareAlike 2.0**. Metadata: <https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM1/>. The builder caches the simplified GeoJSON under `/tmp/opencode/geo/austria/aut-adm1.geojson` (not committed).
- **Features and display names:** Burgenland, Kärnten, Niederösterreich, Oberösterreich, Salzburg, Steiermark, Tirol, Vorarlberg and Wien, with stable ASCII IDs `burgenland`, `kaernten`, `niederoesterreich`, `oberoesterreich`, `salzburg`, `steiermark`, `tirol`, `vorarlberg`, `wien` in official Landeswahlkreis order (1–9).
- **Projection and simplification:** north-up equirectangular at **47.7°N** (`x = lon × cos(47.7°)`, `y = −lat`), fitted to the shared **1000 × 700** SVG viewBox with 24 units padding; Shapely simplification tolerance **0.35** with topology preservation; exterior rings only; polygons below 0.15 SVG square units dropped unless none remain; each label is the representative point of the largest kept polygon. Total base path length is about **55k characters**. The verifier checks north-up/west-left orientation and that all coordinates and label anchors stay inside 1000 × 700.
- **Presidential units:** `presidentialUnit: "district"` and `presidentialUnitLabels: { "one": "state", "many": "states" }` on the base layer. Each state is both a district and a presidential unit; the nine areas are the legal presidential Landeswahlkreise under BPräsWG § 3(1), although the geometry is an administrative boundary layer (`mapKind: "admin"`).

### Parliamentary mode layer: 39 Regionalwahlkreise (`modeLayers["district-pr"]`)

- **Source:** Statistik Austria **open.data Regionale Gliederungen WFS**, layer **`GEODATA:STATISTIK_AUSTRIA_RWK_20260101`** (*Regionalwahlkreise*, Gebietsstand **1 January 2026**), metadata <https://data.statistik.gv.at/web/meta.jsp?dataset=OGDEXT_REG_SRV_1>, licence **Creative Commons Namensnennung 4.0 International (CC BY 4.0)**. The WFS GetFeature request is recorded in the reference snapshot (`scripts/data/austria-2024-nationalrat.json`) and cached under `/tmp/opencode/geo/austria/aut-rwk-2026-01-01.json` (not committed). The 39 features carry official codes `1A`–`9G` and German names.
- **Features and stable IDs:** all 39 real Regionalwahlkreise are included, with `code`, official `G…000` code, name, state (`region`) and registered-voter weight stored in the reference snapshot. Stable ASCII district IDs are `burgenland-nord`, `burgenland-sued`, `klagenfurt`, `villach`, `kaernten-west`, `kaernten-ost`, `weinviertel`, `waldviertel`, `mostviertel`, `niederoesterreich-mitte`, `niederoesterreich-sued`, `thermenregion`, `niederoesterreich-ost`, `linz-und-umgebung`, `innviertel`, `hausruckviertel`, `traunviertel`, `muehlviertel`, `salzburg-stadt`, `flachgau-tennengau`, `lungau-pinzgau-pongau`, `graz-und-umgebung`, `oststeiermark`, `weststeiermark`, `obersteiermark`, `innsbruck`, `innsbruck-land`, `unterland`, `oberland`, `osttirol`, `vorarlberg-nord`, `vorarlberg-sued`, `wien-innen-sued`, `wien-innen-west`, `wien-innen-ost`, `wien-sued`, `wien-sued-west`, `wien-nord-west`, `wien-nord`. The layer sets `unitWords.district` to *regional constituency / regional constituencies* and `unitWords.region` to *state / states*.
- **Projection and simplification:** the same north-up equirectangular projection at 47.7°N, fitted to the 1000 × 700 SVG viewBox with 24 units padding and Shapely simplification tolerance **0.35** (topology preserved); exterior rings only, minimum retained part area 0.15. Total path length for the 39 Regionalwahlkreise is about **105k characters**. All coordinates and label anchors are inside 1000 × 700, and the verifier checks west-to-east/north-south orientation.
- **`mapKind: "admin"`:** the Regionalwahlkreis layer is published by Statistik Austria as statistical/electoral boundaries for the NRWO constituencies, not a BEV survey boundary download; the game's simplified SVG paths are approximate display geometry. Do not hand-edit generated paths: change the builder/reference and rebuild.

## Nationalrat seat apportionment in the game (documented approximation)

**What the layer configures.** `countries.AUSTRIA.modes` is `["district-pr", "national-pr"]`. The base layer remains the 9 Bundesländer (for presidential and `national-pr`); `modeLayers["district-pr"]` replaces the districts with the 39 Regionalwahlkreise and configures **one nationwide group**:

- `districts`: the 39 Regionalwahlkreise, each with `nation: "Austria"`, `region` = its Bundesland, official 2024 registered-voter `weight`, and a heuristic 5-bloc profile;
- `groups`: `[{ id: "austria-nationalrat", name: "Austria (federal list)", districtIds: [all 39], seats: 183, allocation: "d-hondt", threshold: 4 }]`;
- `modeInfo["district-pr"]`: label **Nationalrat — federal D’Hondt approximation**, description explaining the three-scrutiny law and the approximation, summary **183 seats · 39 regional constituencies · national D’Hondt · 4% threshold**.

With one national group spanning every district, the shared `district-pr` engine aggregates the projected district votes into one nationwide pool, applies the **4% nationwide threshold**, and allocates all **183 seats by D'Hondt**. The 39 districts remain visible on the map and in local/state breakdowns as local vote strengths/leaders; they do not elect district seats in the game's seat allocation, and the 9-state region level aggregates local vote shares. **92 seats are a majority.**

**Why this is the closest clean approximation.** In the real system the first and second scrutiny use Hare full quotas with a Land-level Wahlzahl and no remainder allocation, and the third scrutiny runs D'Hondt over all 183 seats and subtracts already-won basic and Land mandates. The engine's existing `leveling` configuration models a different two-tier structure (fixed district seats allocated by highest averages plus a fixed pool of national leveling seats placed into districts, with modified Sainte-Laguë or Hare national allocation). Austria has no fixed pool of leveling seats; its tier counts vary with the votes (2024: 80 basic + 68 Land + 35 federal = 183), and the engine's leveling national method does not offer D'Hondt. Using `leveling` would therefore mislabel the system and reproduce neither the legal tiers nor the official 2024 result cleanly. The single national D'Hondt group with a 4% threshold is the clean engine configuration that **reproduces the official 2024 final party totals exactly** (FPÖ 57, ÖVP 51, SPÖ 41, NEOS 18, GRÜNE 16; 183 total) and preserves all 39 real Regionalwahlkreise as local map units. The mode label, description and source note clearly call this a **federal D'Hondt approximation**.

**What is not modelled in the approximation.**

- The separate first-scrutiny **basic mandates** (80 in 2024) and second-scrutiny **Land mandates** (68 in 2024) are not allocated in the game; the engine allocates the whole 183-seat chamber at once. The `basicMandates2024` and `stateListMandates2024` values in the reference snapshot are official 2024 provenance and verifier fixtures, not live game seat data.
- The **basic-mandate exception to the 4% threshold** is real law (NRWO § 100(1)) but is not represented by the engine's district-PR threshold: a party below 4% nationwide that wins a Regionalwahlkreis basic mandate would participate in the real second/third scrutiny, while the game approximation excludes it at the 4% threshold. This did not affect the 2024 result (no below-4% list won a basic mandate).
- The **first/second Hare full-quota allocation** and the Land Wahlzahl are not simulated; the game applies national D'Hondt directly. Candidate-level assignment to regional, Land and federal lists, open **preference votes** (14% / Wahlzahl or 10% / 7% thresholds), overhang edge cases if first/second-tier seats ever exceeded a party's federal D'Hondt entitlement, and list nomination/sponsorship rules are not modelled. Party leaders stand as the party candidates.
- In the game, local district votes are projected from heuristic bloc profiles with IPF calibration and rescaled to the national poll, so Regionalwahlkreis and state shares are game projections rather than a replay of official 2024 local votes.

**2024 exact check.** `scripts/verify-austria-districts.mjs` feeds all 39 official 2024 Regionalwahlkreis tallies (all 12 lists) through `allocateDistrictSeats('district-pr', ...)` with the configured mode layer and asserts final seats FPÖ 57, ÖVP 51, SPÖ 41, NEOS 18, GRÜNE 16, all seven below-4% lists on zero, and 183 total seats. It also independently checks the NRWO § 96(7) Wahlzahlen, § 97 basic mandates, § 101 state-list mandates and the official tier totals (80 basic, 68 state-list, 35 federal) in the reference snapshot.

## 2024 Regionalwahlkreis reference and weights

The mode layer's `weight` is the official final **registered-voter count** per Regionalwahlkreis from the 29 September 2024 National Council election (BMI / Bundeswahlbehörde final result, declared 16 October 2024). The 39 weights total **6,346,059** and reconcile exactly to the nine state totals (and to the base layer weights). The committed reference snapshot also stores each Regionalwahlkreis's official 2024 valid-vote total, all 12 party-list vote totals, BGBl. II Nr. 180/2023 seat contingent and the 2024 basic mandates derived under NRWO § 97.

| Code | Regionalwahlkreis | State | Registered voters | Seats | Basic mandates 2024 |
| --- | --- | --- | ---: | ---: | --- |
| 1A | Burgenland Nord | Burgenland | 124,968 | 4 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 1B | Burgenland Süd | Burgenland | 108,770 | 3 | — |
| 2A | Klagenfurt | Kärnten | 120,983 | 3 | FPÖ 1 |
| 2B | Villach | Kärnten | 95,502 | 3 | FPÖ 1 |
| 2C | Kärnten West | Kärnten | 97,683 | 3 | FPÖ 1 |
| 2D | Kärnten Ost | Kärnten | 118,162 | 3 | FPÖ 1 |
| 3A | Weinviertel | Niederösterreich | 172,783 | 5 | ÖVP 1, FPÖ 1 |
| 3B | Waldviertel | Niederösterreich | 173,679 | 5 | ÖVP 1, FPÖ 1 |
| 3C | Mostviertel | Niederösterreich | 194,196 | 6 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 3D | Niederösterreich Mitte | Niederösterreich | 243,188 | 7 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 3E | Niederösterreich Süd | Niederösterreich | 161,052 | 4 | ÖVP 1, FPÖ 1 |
| 3F | Thermenregion | Niederösterreich | 197,219 | 6 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 3G | Niederösterreich Ost | Niederösterreich | 153,967 | 4 | ÖVP 1, FPÖ 1 |
| 4A | Linz und Umgebung | Oberösterreich | 240,123 | 7 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 4B | Innviertel | Oberösterreich | 165,943 | 5 | ÖVP 1, FPÖ 1 |
| 4C | Hausruckviertel | Oberösterreich | 273,190 | 8 | ÖVP 2, SPÖ 1, FPÖ 2 |
| 4D | Traunviertel | Oberösterreich | 195,450 | 6 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 4E | Mühlviertel | Oberösterreich | 223,065 | 6 | ÖVP 2, SPÖ 1, FPÖ 1 |
| 5A | Salzburg Stadt | Salzburg | 94,828 | 3 | — |
| 5B | Flachgau/Tennengau | Salzburg | 158,777 | 4 | ÖVP 1, FPÖ 1 |
| 5C | Lungau/Pinzgau/Pongau | Salzburg | 137,615 | 4 | ÖVP 1, FPÖ 1 |
| 6A | Graz und Umgebung | Steiermark | 316,057 | 9 | ÖVP 2, SPÖ 1, FPÖ 2, GRÜNE 1 |
| 6B | Oststeiermark | Steiermark | 214,694 | 6 | ÖVP 2, FPÖ 2 |
| 6C | Weststeiermark | Steiermark | 159,920 | 5 | ÖVP 1, FPÖ 1 |
| 6D | Obersteiermark | Steiermark | 260,444 | 7 | ÖVP 1, SPÖ 1, FPÖ 2 |
| 7A | Innsbruck | Tirol | 81,342 | 2 | — |
| 7B | Innsbruck-Land | Tirol | 195,140 | 6 | ÖVP 1, FPÖ 1 |
| 7C | Unterland | Tirol | 122,654 | 4 | ÖVP 1, FPÖ 1 |
| 7D | Oberland | Tirol | 101,447 | 3 | ÖVP 1 |
| 7E | Osttirol | Tirol | 39,250 | 1 | — |
| 8A | Vorarlberg Nord | Vorarlberg | 153,345 | 4 | ÖVP 1, FPÖ 1 |
| 8B | Vorarlberg Süd | Vorarlberg | 122,694 | 4 | ÖVP 1, FPÖ 1 |
| 9A | Wien Innen-Süd | Wien | 102,947 | 3 | — |
| 9B | Wien Innen-West | Wien | 88,589 | 3 | — |
| 9C | Wien Innen-Ost | Wien | 102,685 | 3 | — |
| 9D | Wien Süd | Wien | 216,702 | 6 | SPÖ 1, FPÖ 1 |
| 9E | Wien Süd-West | Wien | 210,621 | 6 | ÖVP 1, SPÖ 1, FPÖ 1 |
| 9F | Wien Nord-West | Wien | 163,019 | 5 | SPÖ 1 |
| 9G | Wien Nord | Wien | 243,366 | 7 | ÖVP 1, SPÖ 2, FPÖ 1 |
| **Total** | **39 Regionalwahlkreise** | **9 states** | **6,346,059** | **183** | **80 basic mandates** |

The base 9-state weights are the same official 2024 registered-voter totals aggregated by Land: Burgenland 233,738; Kärnten 432,330; Niederösterreich 1,296,084; Oberösterreich 1,097,771; Salzburg 391,220; Steiermark 951,115; Tirol 539,833; Vorarlberg 276,039; Wien 1,127,929.

## Local bloc profiles (curated heuristic)

The game's five Austria blocs in `public/data/countries.json` are `sovereigntist_blue_collar` (36%), `urban_progressive_liberals` (22%), `catholic_conservative_farmers` (18%), `secular_socialist_workers` (16%) and `neutrality_loyalists` (8%). Each state (base layer) and each Regionalwahlkreis (district-pr layer) has a local `blocs` profile derived by mapping the official 2024 National Council party vote totals for that area onto those five blocs with the fixed matrix below, then normalising to four decimals so each area's shares sum to 1. The matrix is a **documented game heuristic**, not survey data, official bloc membership or a claim that parties equal blocs.

| 2024 list | sovereigntist | urban progressive | catholic conservative | secular socialist | neutrality |
| --- | ---: | ---: | ---: | ---: | ---: |
| ÖVP | 0.17 | 0.12 | 0.59 | 0.04 | 0.08 |
| SPÖ | 0.12 | 0.14 | 0.04 | 0.61 | 0.09 |
| FPÖ | 0.90 | 0.00 | 0.02 | 0.02 | 0.06 |
| GRÜNE | 0.00 | 0.86 | 0.00 | 0.10 | 0.04 |
| NEOS | 0.02 | 0.80 | 0.10 | 0.03 | 0.05 |
| BIER | 0.18 | 0.48 | 0.05 | 0.14 | 0.15 |
| MFG | 0.60 | 0.05 | 0.10 | 0.05 | 0.20 |
| BGE | 0.20 | 0.30 | 0.10 | 0.30 | 0.10 |
| LMP | 0.15 | 0.35 | 0.05 | 0.35 | 0.10 |
| GAZA | 0.35 | 0.25 | 0.05 | 0.25 | 0.10 |
| KPÖ | 0.04 | 0.20 | 0.00 | 0.58 | 0.18 |
| KEINE | 0.20 | 0.25 | 0.10 | 0.25 | 0.20 |

The registered-voter-weighted national mix of the derived Regionalwahlkreis profiles is sovereigntist 34.1%, urban progressive 22.5%, catholic conservative 18.0%, secular socialist 17.9% and neutrality 7.5%, staying close to the 36/22/18/16/8 country calibration. The geography tracks the election: Kärnten (41.7% sovereigntist) and Kärnten West are the most sovereigntist, Wien Innen-West/Wien is the most urban-progressive and secular-socialist, and Salzburg/Tirol lean catholic-conservative. All 39 Regionalwahlkreise have positive shares for every bloc.

The raw committed reference contains all 12 lists' exact state totals and all 39 Regionalwahlkreis party-vote totals. The 29 September 2024 National Council result had 4,882,888 valid votes and 6,346,059 registered voters; the five National Council parties' state totals were:

| State | ÖVP | SPÖ | FPÖ | GRÜNE | NEOS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burgenland | 54,287 (28.6%) | 51,374 (27.0%) | 54,718 (28.8%) | 8,926 (4.7%) | 12,300 (6.5%) |
| Kärnten | 68,404 (20.8%) | 76,034 (23.1%) | 126,219 (38.4%) | 15,511 (4.7%) | 25,785 (7.8%) |
| Niederösterreich | 314,587 (29.9%) | 212,564 (20.2%) | 306,506 (29.2%) | 69,912 (6.7%) | 89,256 (8.5%) |
| Oberösterreich | 228,759 (26.3%) | 176,003 (20.3%) | 264,515 (30.5%) | 71,700 (8.3%) | 72,630 (8.4%) |
| Salzburg | 95,736 (31.6%) | 50,955 (16.8%) | 83,981 (27.7%) | 25,883 (8.5%) | 27,376 (9.0%) |
| Steiermark | 199,697 (27.0%) | 137,646 (18.6%) | 238,267 (32.2%) | 55,994 (7.6%) | 60,429 (8.2%) |
| Tirol | 123,612 (31.0%) | 61,270 (15.4%) | 114,510 (28.7%) | 32,414 (8.1%) | 42,284 (10.6%) |
| Vorarlberg | 57,435 (29.1%) | 25,828 (13.1%) | 53,508 (27.1%) | 22,415 (11.4%) | 24,931 (12.6%) |
| Wien | 140,217 (17.4%) | 240,559 (29.9%) | 166,288 (20.7%) | 99,354 (12.3%) | 91,388 (11.4%) |

The resulting base state profiles are:

| State | sovereigntist | urban progressive | catholic conservative | secular socialist | neutrality |
| --- | ---: | ---: | ---: | ---: | ---: |
| Burgenland | 34.79% | 17.99% | 19.34% | 20.23% | 7.65% |
| Kärnten | 41.70% | 17.83% | 14.96% | 18.05% | 7.46% |
| Niederösterreich | 34.90% | 20.71% | 20.15% | 16.71% | 7.53% |
| Oberösterreich | 35.74% | 21.59% | 18.09% | 17.03% | 7.55% |
| Salzburg | 33.33% | 22.45% | 20.95% | 15.69% | 7.58% |
| Steiermark | 36.87% | 20.76% | 18.34% | 16.48% | 7.55% |
| Tirol | 34.27% | 23.25% | 20.80% | 14.25% | 7.43% |
| Vorarlberg | 32.55% | 27.31% | 19.82% | 13.07% | 7.25% |
| Wien | 26.60% | 28.38% | 13.28% | 24.06% | 7.68% |

**2022 presidential geography check (not mixed into the profiles).** The committed snapshot also stores the official 9 October 2022 first-round state results for all seven candidates. They are not used in the matrix because those candidates did not run under uniform party labels, but they corroborate the geography: Van der Bellen's best state was Wien (65.4%) and weakest Kärnten (46.8%), while FPÖ-backed Rosenkranz's strongest state was Kärnten (23.9%) and weakest Wien (10.4%).

| State | Valid votes 2022 | Van der Bellen | Rosenkranz |
| --- | ---: | ---: | ---: |
| Burgenland | 159,110 | 84,279 (53.0%) | 27,395 (17.2%) |
| Kärnten | 271,847 | 127,191 (46.8%) | 64,851 (23.9%) |
| Niederösterreich | 914,101 | 494,206 (54.1%) | 169,769 (18.6%) |
| Oberösterreich | 731,530 | 404,829 (55.3%) | 148,552 (20.3%) |
| Salzburg | 254,102 | 152,200 (59.9%) | 42,855 (16.9%) |
| Steiermark | 602,620 | 319,228 (53.0%) | 117,772 (19.5%) |
| Tirol | 301,613 | 185,037 (61.3%) | 50,824 (16.9%) |
| Vorarlberg | 152,561 | 94,776 (62.1%) | 25,201 (16.5%) |
| Wien | 669,245 | 437,844 (65.4%) | 69,878 (10.4%) |

## Presidential mode implementation

1. **Setup and copy.** Choose Austria → **Presidential election** → choose a party. The setup summary reads *Two-round national vote · 6-year term*. The country explainer describes equal, direct, personal, free and secret suffrage, the >50% of all valid votes first-round rule, the second ballot on the fourth Sunday after the first ballot (fifth if the first is not a Sunday), the six-year term with at most one immediate re-election, the nine Bundesländer as presidential Landeswahlkreise/reporting units that do not elect the president, and the unmodelled 6,000-signature nomination rule, independents, age-35 eligibility, running mates and term limits. The party leader stands as the candidate.
2. **Map/projection config.** The base layer keeps `presidentialUnit: "district"` and `presidentialUnitLabels: { "one": "state", "many": "states" }`. Each of the 9 state paths is its own presidential unit keyed by district ID and labelled with the state name. `presidentialRegionWeights('AUSTRIA')` uses the 2024 registered-voter weights (total 6,346,059). Projection derives each state's shares from its local bloc profile and the poll's per-bloc party support, sums each state to 100%, and anchors the voter-weighted average to the national shares that actually elect the President. The new 39-Regionalwahlkreis layer is confined to `modeLayers["district-pr"]` and does not alter the presidential units.
3. **First round and runoff.** At the final poll, a candidate with **strictly more than 50%** of valid votes wins immediately (`system: "two-round"`, `runoff: false`, no second round). Exactly 50% is not a majority; the top two advance to a contained runoff simulated directly from the actual electorate's preferences between them, recording `runoff: true`, `finalistIds`, second-round 9-state shares and first-round-to-runoff transfers when available. There is no separate second-round campaign.
4. **Campaign and results UI.** The Campaign Desk shows the national first-round race, 50% marker, top-two pairing and a live **State projection** map/list over 9 states. Results show person-first standings/tables, the 9-state map/selector, highlights, breakdowns, withdrawals, a 9-step Declaration Night reveal (widest lead to closest) and live declared-share bars converging on the national result. Skip/Esc, Replay, round tabs and reduced-motion behaviour use the shared presidential framework.
5. **Withdrawals, continuation and saves.** The shared presidential withdrawal framework applies (AI pressure/withdrawal below 5%, optional endorsement, player withdrawal from the Party tab, at least two candidates remain). Presidential saves force `national-pr`, clear district results, preserve `system: "two-round"` and the 9-state breakdowns/withdrawals, and legacy saves without a system default to `two-round`. A finished result can **Continue** into another same-country presidential election with the same roster and player candidate, clearing withdrawals and recording the winner as incumbent president.

## Limitations and approximations

- **Nationalrat approximation (see above).** The `district-pr` mode uses one 183-seat nationwide D'Hondt group with a 4% threshold over the projected 39-Regionalwahlkreis votes. It reproduces the official 2024 final party totals exactly, but does not simulate the separate first/second Hare basic and Land tiers, the basic-mandate exception to 4%, overhang edge cases, candidate-level list assignment or open preference votes (14% / Wahlzahl or 10% / 7%). The 9-state/39-Regionalwahlkreis local shares are game projections from heuristic bloc profiles, not official local replays. The engine's `leveling` config is not used because its two-tier fixed-seats plus Sainte-Laguë/Hare leveling model does not match Austria's three-scrutiny system.
- **Party leaders as candidates; no nomination, candidate or preference machinery.** Each game party's leader stands directly as the candidate in both modes. The game does not model Austria's list nomination and sponsorship rules (NRWO), independent candidacies, passive voting age 18, active voting age 16, preference votes and candidate reordering, or candidate-level regional/Land/federal list assignment. Presidential rules not modelled are detailed under the presidential implementation above: 6,000 support declarations (BPräsWG § 7), independent candidacies, the 37-day deadline, age-35 eligibility (Art. 60(3), § 6(1)), sole-candidate referendum, the two-consecutive-term limit (Art. 60(5), § 6(2)) and candidacy disputes.
- **No 2024 or 2022 replay and no invented polling.** The game uses its existing five-party Austria roster (ÖVP, FPÖ, SPÖ, NEOS, The Greens) and its existing five blocs. Local bloc profiles are a documented heuristic from official 2024 party votes (state totals for the base layer, Regionalwahlkreis totals for the mode layer), not official election results, survey data or local polls. The 2022 presidential table and 2024 official tier tables are provenance/geography checks only.
- **Administrative/statistical geometry.** The base 9-state paths come from geoBoundaries AUT ADM1 (BEV administrative states, 2017) and the 39 Regionalwahlkreis paths come from Statistik Austria open.data WFS (Gebietsstand 1 January 2026, CC BY 4.0), both simplified and projected into the game canvas; neither is a BEV survey boundary download, and holes/enclaves are not preserved. `mapKind` remains `"admin"`.
- **Nine states are a presidential reporting/projection layer, not an electoral college.** The national popular vote alone elects the President. State shares sum to 100% and are anchored to the national vote; states award no electoral votes and do not independently decide the presidency.
- **Contained runoff and deterministic ties.** The runoff is resolved at the final first-round result from the actual simulated electorate; the statutory four-week gap exists only in the copy, not as playable weeks. Statutory tie procedures (lot for tied top-two qualification in § 18; repeated second ballot on a tied result in § 20(3)) are not modelled; the shared deterministic ordering breaks ties by votes then candidate ID. Blank/invalid ballots, postal/abroad voting mechanics and the separate second-ballot ballot paper rules are not modelled; shares are shares of valid votes for candidates, consistent with the >50% of all valid votes rule.
- **Timing.** The 2028 presidential election day is set by federal government ordinance under BPräsWG § 1 and was not fixed in the sources checked on 27 December 2026; the game does not enforce the 2029 term end or schedule the next election automatically. The next Nationalrat election is due after the five-year legislative period; the game does not enforce legislative-period timing or campaign-finance rules.

## Reference snapshot, builder and verifiers

- **Committed snapshot:** `scripts/data/austria-2024-nationalrat.json` (~44 KB) records the source URLs, all nine states' 2024 National Council registered voters, valid votes, 12-list party votes, BGBl. II Nr. 180/2023 state seat contingents, 2024 Wahlzahlen and official basic/state-list mandates, all **39 Regionalwahlkreise**' 2024 registered voters, valid votes, 12-list party votes, seat contingents and basic mandates, the official national 2024 tier/final-seat table, the Statistik Austria Regionalwahlkreis WFS metadata, plus the 2022 presidential state candidate votes and national totals.
- **Builder:** `scripts/build-austria-district-data.py` validates the snapshot totals, NRWO §§ 96–101 arithmetic, 2024 official tiers and D'Hondt final seats and the 2022 geography checks; recomputes the base 9-state and 39-Regionalwahlkreis bloc profiles with the matrix above; downloads/caches the geoBoundaries AUT ADM1 and Statistik Austria Regionalwahlkreis geometries; projects and simplifies both layers; and replaces **only** `countries.AUSTRIA` in `src/data/districts.json` atomically (preserving all other countries and top-level fields). Run with:

  ```bash
  python3 scripts/build-austria-district-data.py
  ```

- **Verifiers:** `scripts/verify-austria-districts.mjs` checks the 9-state base preservation, the 39-Regionalwahlkreis mode layer geometry/weights/bloc derivations/reconciliation, official 2024 tier arithmetic and 183-seat D'Hondt reproduction, 4% threshold boundary and documented basic-mandate caveat, save round-trip and Atlas national-list/region presentation. `scripts/verify-austria-presidential.mjs` remains in `npm run verify:presidential` and checks registration/system/copy, the 9-state map geometry/weights/bloc derivation/orientation/unit words, projection variation and weighted national anchoring, exact-50% runoff versus >50% first-round win, 9-state Declaration Night reveal plans and declared-share convergence, withdrawal fixtures, continuation, and save round-trip/legacy defaults. Run the Nationalrat verifier directly with `node scripts/verify-austria-districts.mjs`.

## Sources and licences summary

- **Law:** RIS consolidated NRWO 1992 (Fassung 26.12.2026), <https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10001199>; RIS consolidated B-VG (Fassung 27.12.2026), <https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000138>; BPräsWG 1971 (Fassung 27.12.2026), <https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10000494>; BGBl. II Nr. 180/2023 seat contingents, <https://ris.bka.gv.at/Dokumente/BgblAuth/BGBLA_2023_II_180/BGBLA_2023_II_180.pdfsig>.
- **Elections:** BMI 2024 National Council final result (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/start.html`), final workbook (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/endgueltiges_ergebnis_beschluss_bundeswahlbehoerde_16102024.xlsx`), final registered voters workbook (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/wahlberechtigte_endgueltig_16102024.xlsx`), endgültiger Mandatsspiegel 24 October 2024 (`https://www.bmi.gv.at/412/nationalratswahlen/nationalratswahl_2024/files/endgueltiger_mandatsspiegel_bf_24102024.pdf`), Wahlkreiseinteilung (`https://www.bmi.gv.at/412/nationalratswahlen/wahlkreiseinteilung.html`) and Vorzugsstimmen (`https://www.bmi.gv.at/412/Nationalratswahlen/Vorzugsstimmen.aspx`); BMI 2022 presidential final result (`https://www.bmi.gv.at/412/Bundespraesidentenwahlen/Bundespraesidentenwahl_2022`, OTS declaration `https://www.ots.at/presseaussendung/OTS_20221017_OTS0132/bundespraesidentenwahl-2022-endgueltiges-ergebnis`) and BMI presidential elections overview (`https://www.bmi.gv.at/412/Bundespraesidentenwahlen/start.html`). Official public data with attribution.
- **Geometry:** Statistik Austria open.data Regionale Gliederungen WFS, `GEODATA:STATISTIK_AUSTRIA_RWK_20260101` (Gebietsstand 1 January 2026), metadata <https://data.statistik.gv.at/web/meta.jsp?dataset=OGDEXT_REG_SRV_1>, licence **CC BY 4.0**; geoBoundaries AUT ADM1 (Federal Office for Metrology and Survey, Austria; boundaryYear 2017), metadata <https://www.geoboundaries.org/api/current/gbOpen/AUT/ADM1/>, licence **Creative Commons Attribution-ShareAlike 2.0**.

[districts-json]: ../../src/data/districts.json
