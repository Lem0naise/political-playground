# Germany Bundestag map and personalised proportional representation

The `GERMANY` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **post-2023-reform Bundestag electoral system** used from the 2025 federal election: a fixed 630-seat chamber, 299 single-member Wahlkreise elected by first-vote first-past-the-post, and party-list seats that keep the Bundestag proportional to second votes. The map uses real generalised Wahlkreis geometry for all 299 constituencies across the 16 Länder.

## System modelled

- **Chamber:** 630 seats fixed by Bundeswahlgesetz § 1 (no overhang or balance seats). 316 seats form a majority.
- **First vote (Erststimme):** one FPTP winner in each of 299 Wahlkreise. In the game this uses the existing tactical-squeeze model for district FPTP; the first-vote winner is recorded even when they are not subsequently seated.
- **Second vote (Zweitstimme):** determines each party's total seat entitlement nationwide using Sainte-Laguë/Schepers highest averages (divisors 0.5, 1.5, 2.5, … in highest-averages form).
- **Threshold:** a party qualifies with at least 5% of valid nationwide second votes **or** at least three constituency wins (*Grundmandatsklausel*). A party below 5% with only one or two constituency wins receives no seat; those constituency winners are not seated.
- **Länder lists:** each party's national seats are distributed across the 16 Länder by its second votes there using Sainte-Laguë. In each Land, constituency winners from that party are ranked by first-vote share (share of valid first votes in their Wahlkreis) and seated only up to the Land entitlement. Lower-ranked constituency winners in an overhang Land are not seated ("verwaiste Wahlkreise"), and remaining Land seats are list seats. No extra seats are added.
- **Minority exemption:** the real law exempts parties representing recognised national minorities (currently SSW) from the 5% threshold. The game's seven-party Germany roster has no such party, so the config implements the 5% / three-constituency-win rules only.

Sources for these rules:

- Die Bundeswahlleiterin, [Electoral systems](https://www.bundeswahlleiterin.de/en/service/glossar/w/wahlsysteme.html) (630 seats, second-vote coverage, Sainte-Laguë/Schepers).
- Die Bundeswahlleiterin, [Sainte-Laguë/Schepers](https://www.bundeswahlleiterin.de/service/glossar/s/sainte-lague-schepers.html) and [Sitzverteilung](https://www.bundeswahlleiterin.de/service/glossar/s/sitzverteilung.html).
- Bundeswahlgesetz (BWahlG) §§ 1, 4, 5 and 6, current consolidated text at [gesetze-im-internet.de](https://www.gesetze-im-internet.de/bwahlg/BJNR003830956.html). § 4(3) provides the Land-list distribution; § 6(1) provides first-vote-share ranking and second-vote coverage.
- Bundesverfassungsgericht, [press release 64/2024](https://bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/DE/2024/bvg24-064.html) (30 July 2024): the 2023 reform is largely constitutional, and the three-constituency basic mandate clause continues as an interim measure for the 5% threshold.

## Data sources and licence

### Geometry (real Wahlkreis boundaries)

- **Official source:** Die Bundeswahlleiterin / Statistisches Bundesamt, *Wahlkreiskarte für die Wahl zum 21. Deutschen Bundestag*, [Wahlkreiseinteilung downloads](https://www.bundeswahlleiterin.de/bundestagswahlen/2025/wahlkreiseinteilung/downloads.html) (generalised Wahlkreis shapefile, WGS84).
- **Ingested layer:** the official results feature service [Wahlergebnisse_2025_Wahlkreise](https://services2.arcgis.com/jUpNdisbWqRpMo35/arcgis/rest/services/Wahlergebnisse_2025_Wahlkreise/FeatureServer/0) (layer 0, 299 polygon features, WKR number/name and Land attributes; the service metadata describes it as the Bundeswahlleiterin 2025 results joined to the Wahlkreis geometries).
- **Copyright / licence:** © Die Bundeswahlleiterin, Statistisches Bundesamt, Wiesbaden 2024/2025, Wahlkreiskarte für die Wahl zum 21. Deutschen Bundestag; Grundlage der Geoinformationen © Geobasis-DE / BKG 2024, Datenlizenz Deutschland – Namensnennung 2.0 (https://www.govdata.de/dl-de/by-2-0). The official download page allows unrestricted use subject to the stated copyright notice; the attribution is recorded in `source` in `districts.json` and shown in the Atlas fine print.
- `mapKind` is **`official`**: the 299 features are the real legal Wahlkreis boundaries, generalised for web display, not approximate administrative units.

### Results used for local profiles (2025 preliminary final result, 24 February 2025)

The same official feature service carries the 2025 preliminary final Wahlkreis results. They are used **only by the builder** to derive each Wahlkreis's local voter-bloc profile; the game does not bundle or replay the real 2025 result. Fields used:

- `Wahlb_Zweitstimmen_Vorläufig` — eligible second-vote voters, used as the district population weight (sums to 60,490,603).
- Second-vote counts for SPD, CDU, CSU, BÜNDNIS 90/DIE GRÜNEN, FDP, AfD, Die Linke and BSW (`spd_2_vorl`, `cdu_2_vorl`, `csu_2_vorl`, `grün_2_vorl`, `fdp_2_vorl`, `afd_2_vorl`, `link_2_vorl`, `bsw_2_vorl`).

### Derivation

1. The 299 features are sorted by official `WKR_NR` and written as ids `wk-001` … `wk-299` with the official `WKR_NAME` and `LAND_NAME`. No names or boundaries are hand-edited.
2. The 16 Länder form `groups[]` in official order. Each group lists its Wahlkreis ids and sets `seats` to the number of Wahlkreise in that Land (11, 6, 6, 30, 2, 10, 8, 12, 64, 16, 22, 8, 15, 47, 38, 4; total 299). **This group `seats` value is real Wahlkreis apportionment metadata, not a fixed Bundestag seat quota**: mixed-member allocation computes each Land's chamber seats dynamically from second votes, unlike `district-pr` groups where `seats` fixes the PR pool.
3. Each Wahlkreis geometry is projected equirectangularly at the mean latitude of Germany (~51°N): `x = lon * cos(mid_lat)`, `y = -lat` (negating y keeps north at the top in SVG coordinates). The projection is scaled and centred into the shared 1000 × 700 map box with 16 units padding, simplified with Shapely (Douglas–Peucker, tolerance 0.45 SVG units, topology preserved), and drawn from rings of at least 0.55 square units. Label anchors are the representative point of the largest surviving ring.
4. **Local bloc profiles** are real 2025 second-vote shares folded into the six existing Germany blocs:

   | Game bloc | 2025 parties mapped |
   | --- | --- |
   | `christian_democrats` | CDU + CSU |
   | `social_democrats` | SPD |
   | `green_urbanites` | Bündnis 90/Die Grünen |
   | `right_wing_populists` | AfD |
   | `market_liberals` | FDP |
   | `anti_establishment_left` | Die Linke + BSW |

   All other parties are omitted; the six mapped values are normalised to sum to 1 per Wahlkreis and rounded to four decimals. Every mapped value is positive in all 299 Wahlkreise (minimum share 2.35%).

## Mode configuration and UI

- `modes`: `["mixed-member-pr", "national-pr"]`.
- `mixedMember`: `{ totalSeats: 630, thresholdPercent: 5, thresholdConstituencyWins: 3, regionalLists: true }`.
- `modeInfo['mixed-member-pr']`: label **Bundestag personalised PR**, summary `630 seats · 299 Wahlkreise · 16 Land lists · 5% / 3-seat threshold`.
- Unit words: **Wahlkreis / Wahlkreise** at district level and **Land / Länder** at region level. The Atlas map shows official Wahlkreis polygons; in Elected MP mode only seated constituency winners are coloured, while unseated first-vote winners (orphaned Wahlkreise) are hatched. The detail panel names the first-vote winner and explains when no MP is seated; the results/places tabs and Land breakdown show direct and list seats.
- The builder writes the first-vote winner, second votes, Land entitlements, coalition of direct/list seats and the national list allocation into `districtResults`, all validated by save normalization.

## Approximations and caveats

- **Current officeholders and roster leaders (checked 27 December 2026):** Federal President remains **Frank-Walter Steinmeier**; Friedrich Merz remains CDU chair and Chancellor. The default roster now lists **Lars Klingbeil** (SPD chair as of 27 December 2026, sole chair since Bärbel Bas resigned in October 2026; he announced on 11 December 2026 that he will not seek re-election at the January 2027 congress), **Franziska Brantner** (Greens co-chair with Felix Banaszak, re-elected 5 December 2026), **Wolfgang Kubicki** (FDP chair since 30 May 2026) and **Fabio De Masi** (BSW co-chair with Amira Mohamed Ali since December 2025; the party renamed to Bündnis Soziale Gerechtigkeit und Wirtschaftliche Vernunft on 1 October 2026 while keeping the BSW abbreviation). Party IDs, structures and ideologies are unchanged. See [the country data hygiene audit](../data-hygiene.md) for sources.
- **Game simulation vs real 2025 result:** the country model, party roster and leader ideologies are the existing fictional game calibration. The real 2025 second-vote shares only shape each Wahlkreis's local bloc mix so the map has genuine spatial variation; a game election does not reproduce the real 2025 party vote shares or seat counts. The CDU/CSU parliamentary group is represented by the existing single CDU game party, Die Linke and BSW are collapsed into one voter bloc, and small parties (including SSW and the national-minority exemption) are not modelled.
- **Ballot structure:** game voters express one simulated party preference. District first-vote tallies and second-vote tallies are both projected from the same per-bloc support; the first vote additionally passes through the game's tactical squeeze for FPTP. `allocateDistrictSeats` / `allocateMixedMemberSeats` support separate second-vote tallies (tested in the verifier), so genuine split-ticket tallies can be supplied by future code.
- **Candidates/list details:** the game does not model named Land-list candidates or district candidates; list seats are party seat totals only. The real rule that a Land list cannot elect more candidates than it nominates is not modelled.
- **Geometry simplification:** boundaries and island rings are generalised for the bundled SVG (about 302k path characters for all 299 Wahlkreise); the map is a real Wahlkreis map, not a schematic or Länder approximation.
- **Exact thresholds:** 5% is inclusive and the 3-constituency-wins alternative is implemented, including the case where a party with 1–2 constituency wins below 5% loses those seats and a party with 3 wins participates proportionally. Ties use deterministic higher-votes/lower-candidate-id ordering (the real law draws lots).

## Regeneration and verification

```bash
python3 scripts/build-germany-district-data.py
node scripts/verify-germany-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The builder needs Python 3.10+, `shapely`, and network access only if the cache `/tmp/opencode/geo/germany/wahlkreise-2025.geojson` is missing (the query downloads the 299-feature GeoJSON). It replaces only `countries.GERMANY` in `src/data/districts.json` atomically and preserves every other country and top-level field.
