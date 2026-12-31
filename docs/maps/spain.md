# Spain Congress of Deputies map

The `SPAIN` entry in [`src/data/districts.json`](../../src/data/districts.json) models the Spanish Congress of Deputies (lower chamber only): **350 seats elected in 52 multi-member constituencies** — the 50 provinces plus the autonomous cities of Ceuta and Melilla. Each constituency uses the **D’Hondt highest-averages method**, excluding lists below **3% of valid votes in that constituency** (LOREG arts. 161–163). **176 seats** form a majority.

## Data and sources

- **52 constituencies:** 50 provinces and the autonomous cities of Ceuta and Melilla, each stored as one district and one seat group. Every group uses `allocation: "d-hondt"` and `threshold: 3` (3% of valid votes), and carries the constituency’s apportioned seat total.
- **Geometry:** geoBoundaries `ESP ADM2` (boundary ID `ESP-ADM2-93216281`, boundary year 2018, 52 features) sourced by geoBoundaries from Spain’s **Instituto Nacional de Estadística (INE)** provincial boundary layer (`https://www.geoboundaries.org/api/current/gbOpen/ESP/ADM2/`). The metadata licence is the **National Institute of Statistics (INE) Data License**. The entry records `mapKind: "admin"` because the input is the INE administrative province layer; under LOREG art. 161.1, however, each province and each autonomous city is the legal Congress constituency, so the polygons coincide with the electoral constituencies rather than being an invented approximation.
- **Population weights:** official provincial population figures at **1 January 2026** from the Padrón municipal, published in the annex of **Real Decreto 1089/2026, de 2 de diciembre** (BOE 3 December 2026). The 52 weights total 49,571,175 residents and are used as each district’s `weight`.
- **Seat apportionment:** the **29 November 2026** Congress allocation fixed by the annex of **Real Decreto 806/2026, de 5 de octubre** (BOE-A-2026-20742). Under LOREG art. 162, each province receives an initial 2 seats and Ceuta/Melilla 1 each (102), with the remaining 248 distributed by population using the Hare quota and largest remainders. The builder verifies that this statutory formula reproduces the decree’s table exactly.
- **2023 vs 2026 apportionment:** the 2026 decree changes two constituencies relative to July 2023: **Madrid rises from 37 to 38** and **Cádiz falls from 9 to 8**; the other 50 seats are unchanged. The bundled map uses the current 2026 real-world apportionment. The 2023 reference allocation (Madrid 37, Cádiz 9) is historical.
- **Threshold and allocation law:** LOREG art. 163.1 excludes lists that have not obtained at least 3% of valid votes in the constituency (valid votes include blank ballots in real elections; the game has no blank or exhausted ballot input) and allocates the remaining seats by dividing each list’s votes by 1, 2, 3… D’Hondt.
- **Roster scopes:** in `public/data/parties.json`, Junts and ERC carry `scope: ["Catalonia"]`, and PNV carries `scope: ["Basque Country"]`. Every district has `nation: "Spain"` and a `region` matching its autonomous community (19 names, including Ceuta and Melilla). PSOE, People’s Party, Vox and Sumar remain national (unscoped). The validator checks that every scope string matches a district nation or region.
- **Local voter-bloc profiles:** each district stores a five-bloc local mix (`social_democratic_loyalists`, `conservative_traditionalists`, `peripheral_nationalists`, `right_wing_populists`, `urban_metropolitan_left`) summing to 1. These are **curated game constants**, not official statistics or election results: peripheral-nationalist weight is higher in Catalonia and the Basque Country, conservative/right weights higher in the interior and Madrid/Murcia, and social-democratic/urban-left weights higher in the south and large coastal cities. See `scripts/build-spain-district-data.py` for the exact values.

## Seat and population table (2026)

| Constituency | Autonomous community | Population (1 Jan 2026) | Deputies |
| --- | --- | ---: | ---: |
| Madrid | Madrid | 7,168,732 | 38 |
| Barcelona | Catalonia | 6,029,711 | 32 |
| Valencia | Valencian Community | 2,804,756 | 16 |
| Alicante | Valencian Community | 2,078,737 | 12 |
| Sevilla | Andalusia | 1,996,328 | 12 |
| Málaga | Andalusia | 1,811,696 | 11 |
| Murcia | Murcia | 1,608,332 | 10 |
| A Coruña | Galicia | 1,143,934 | 8 |
| Bizkaia | Basque Country | 1,172,964 | 8 |
| Cádiz | Andalusia | 1,262,495 | 8 |
| Illes Balears | Balearic Islands | 1,251,089 | 8 |
| Las Palmas | Canary Islands | 1,178,002 | 8 |
| Asturias | Asturias | 1,021,412 | 7 |
| Granada | Andalusia | 953,294 | 7 |
| Pontevedra | Galicia | 949,431 | 7 |
| Santa Cruz de Tenerife | Canary Islands | 1,090,937 | 7 |
| Zaragoza | Aragon | 1,005,465 | 7 |
| Almería | Andalusia | 785,387 | 6 |
| Córdoba | Andalusia | 772,789 | 6 |
| Gipuzkoa | Basque Country | 735,658 | 6 |
| Girona | Catalonia | 840,880 | 6 |
| Tarragona | Catalonia | 889,785 | 6 |
| Toledo | Castilla-La Mancha | 768,003 | 6 |
| Badajoz | Extremadura | 665,304 | 5 |
| Cantabria | Cantabria | 597,469 | 5 |
| Castellón | Valencian Community | 641,556 | 5 |
| Ciudad Real | Castilla-La Mancha | 497,626 | 5 |
| Huelva | Andalusia | 539,595 | 5 |
| Jaén | Andalusia | 618,382 | 5 |
| Navarra | Navarre | 689,934 | 5 |
| Valladolid | Castile and León | 533,712 | 5 |
| Albacete | Castilla-La Mancha | 392,599 | 4 |
| Burgos | Castile and León | 364,703 | 4 |
| Cáceres | Extremadura | 388,680 | 4 |
| La Rioja | La Rioja | 330,095 | 4 |
| León | Castile and León | 448,630 | 4 |
| Lleida | Catalonia | 463,160 | 4 |
| Lugo | Galicia | 327,891 | 4 |
| Ourense | Galicia | 306,818 | 4 |
| Salamanca | Castile and León | 330,199 | 4 |
| Álava | Basque Country | 344,734 | 4 |
| Cuenca | Castilla-La Mancha | 199,187 | 3 |
| Guadalajara | Castilla-La Mancha | 291,010 | 3 |
| Huesca | Aragon | 233,343 | 3 |
| Palencia | Castile and León | 160,265 | 3 |
| Segovia | Castile and León | 160,548 | 3 |
| Teruel | Aragon | 137,551 | 3 |
| Zamora | Castile and León | 165,144 | 3 |
| Ávila | Castile and León | 161,489 | 3 |
| Soria | Castile and León | 90,852 | 2 |
| Ceuta | Ceuta | 84,207 | 1 |
| Melilla | Melilla | 86,675 | 1 |
| **Total** | | **49,571,175** | **350** |

## Map layout

- The main panel shows peninsular Spain and the Balearic Islands in a north-up equirectangular projection at 40°N (`x = lon × cos 40°`, `y = −lat`), then simplified and fitted to the shared 1000 × 700 SVG space.
- The **Canary Islands** (Las Palmas and Santa Cruz de Tenerife) are drawn from their real geoBoundaries polygons in an enlarged inset at the bottom-right, clear of the mainland and Balearics.
- **Ceuta** and **Melilla** are drawn from their real polygons in separate enlarged insets at the top-right, because their true scale would be only a few pixels at national map scale.
- Labels use a representative point of each province’s largest kept polygon. The Canary and autonomous-city inset anchors are inside their respective insets, not their true geographic positions. Main-map orientation is asserted by the verifier (e.g. A Coruña is above Cádiz, Huelva left of Valencia).

## Engine and UI behaviour

- `district-pr` is offered as **Congress of Deputies** alongside the national vote-share mode; FPTP is not offered for Spain.
- `isNationalListMode('SPAIN', 'district-pr')` is false because there are 52 separate constituency groups. The map colours each constituency by its local seat-allocation leader; local vote shares remain available in the detail panel.
- `threshold` is a generic optional `DistrictGroup` field as a percentage of valid votes (0–100; `3` = 3%). `allocateDistrictSeats` filters each group’s votes independently before applying D’Hondt or Sainte-Laguë. If no list reaches a configured threshold, allocation falls back to all positive-vote lists so the constituency’s seats are still filled; zero-vote groups award no seats.
- The Atlas district detail panel states the applicable constituency threshold, the seat-allocation table shows a Threshold column, and regional/national aggregate views sum the member constituencies’ seat allocations. Declaration Night reveals each of the 52 constituency allocations directly.
- The spotlighted roster is a simplified seven-party game roster (PSOE, People’s Party, Vox, Frente Amplio, Junts, ERC, PNV) refreshed for the 29 November 2026 election; real Spanish elections also include EH Bildu, BNG, Coalición Canaria, UPN, CUP and other lists not modelled here.

## Verification

```bash
node scripts/verify-spain-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`verify-spain-districts.mjs` checks the 52 constituencies, 350-seat apportionment (including Madrid 38/Cádiz 8 and Ceuta/Melilla 1 each), population ordering, 3% threshold and D’Hondt groups, party scope matching, north-up/west-left map orientation, inset placement, threshold inclusion/exclusion and fallback fixtures, a uniform 350-seat allocation fixture, and save normalization round-trip.

## Regenerating

```bash
python3 scripts/build-spain-district-data.py
```

The builder reads the cached geoBoundaries file at `/tmp/opencode/geo/spain-adm2.geojson` (downloading it if absent), replaces only `countries.SPAIN` in `src/data/districts.json`, preserves every other country entry, verifies the official apportionment against the population formula, and writes atomically. Change curated names, weights, seats, blocs or inset constants in the script rather than editing generated JSON by hand. It needs Python 3.10+ and shapely (with numpy).

## Limitations and approximations

- **Current-law election, not a historical result:** seats use the 2026 Real Decreto 806/2026 allocation (Madrid 38, Cádiz 8), which differs from the 2023 allocation (Madrid 37, Cádiz 9). The game does not reproduce official 2023 or 2026 vote totals.
- **Administrative geometry source:** `mapKind` is `admin` because the polygons come from INE provincial boundaries via geoBoundaries; they are legally the Congress constituencies but are simplified for SVG rendering. Insets enlarge the Canary Islands, Ceuta and Melilla.
- **No blank ballots or real census:** the 3% threshold is computed on the game’s cast votes in each constituency (real law uses valid votes including blank ballots). Turnout, census and district magnitudes are otherwise modelled by the game.
- **Curated blocs and simplified roster:** local bloc mixes and party scopes are game constants designed to produce a recognisable Spanish regional pattern (e.g. Junts/ERC in Catalonia, PNV in the Basque Country). They are not calibrated to official election results, and several real regional parties are absent.
- **Lower chamber only:** the Senate, autonomous-community elections and municipal elections are outside this map.
