# Argentina — Chamber of Deputies map

Argentina elects the **257-member Chamber of Deputies** (*Cámara de Diputados de la Nación*) in **24 multi-member districts**: the 23 provinces and the Autonomous City of Buenos Aires (*Ciudad Autónoma de Buenos Aires*, CABA). The map uses the 24 provincial-level administrative polygons from geoBoundaries `ARG ADM1`; each province/CABA is itself one legal electoral district, so no separate district geometry is needed.

## System in force (checked 26 December 2026)

- **Chamber:** 257 seats, 4-year terms, renewed by halves every two years (Constitution art. 50). The next regular Chamber election is due in October 2027; as of 26 December 2026 no enacted reform has changed the 257 seats, the 24 districts, D’Hondt or the threshold.
- **Districts:** Código Electoral Nacional (Law 19.945, as amended), arts. 158–159: the 23 provinces and CABA are the electoral districts; each elects a closed, blocked list of candidates equal to its seat entitlement plus alternates (*suplentes*).
- **Apportionment:** **Ley 22.847** (1983), arts. 3–4, still fixes the distribution on the **1980 census** base: one deputy per 161,000 inhabitants (fraction ≥ 80,500), plus 3 deputies per district, a minimum of 5 seats and no district below its 23 March 1976 representation. The Chamber reached 257 seats after Tierra del Fuego was provincialised (**Ley 23.775** raised its delegation from 2 to 5). No later census (1991, 2001, 2010, 2022) has produced a new apportionment law. An August 2026 bill by Deputy Álvaro Martínez proposed a new 257-seat redistribution using a 210,000-inhabitant divisor, a 3-seat floor and an 80-seat cap, but it is not law. The Senate’s 26 November 2026 *Reforma Electoral Integral* package (awaiting the Chamber) reportedly addresses PASO, candidate eligibility, party affiliation/financing and campaign rules rather than seats or the art. 160–161 formula.
- **Threshold:** **3% of the district’s electoral roll (*padrón electoral*)**, not 3% of votes cast — Código Electoral Nacional art. 160 (text substituted by Law 24.444, 1995). Lists below that floor do not participate in the district’s seat allocation; there is no national threshold and no coalition threshold.
- **Allocation:** **D’Hondt** highest averages (art. 161): each qualifying list’s votes are divided by 1, 2, 3… up to the district seat count; quotients are ordered highest to lowest. Statutory ties break by higher total list vote, then by lottery before the competent electoral board; the game uses its deterministic votes-then-ID tie-break.
- **How the game models it:** mode `district-pr` with 24 single-district groups, `allocation: "d-hondt"`, `threshold: 3` per group, and `national-pr` as the alternative national-vote mode. FPTP is not offered. Label **Chamber of Deputies**; summary **257 seats · 24 districts · D’Hondt · 3% threshold**; majority **129** (strictly more than half).
- **Threshold approximation (important):** the engine’s group `threshold` is applied to **valid votes cast in the district**, while art. 160 measures 3% against the **registered district electorate**. Because turnout is below 100%, the real bar in votes is higher than 3% of votes cast. Example: Santa Fe’s 2025 roll was 2,846,454, so the statutory threshold was 85,394 votes; with 1,675,665 affirmative votes reported, that was about 5.10% of affirmative votes. The game’s 3% of cast votes is therefore a lower, more permissive bar. This is the closest existing per-group config without changing the engine; no engine files were modified.

## Official seat apportionment and weights

Seats are the statutory Ley 22.847 distribution (total **257**). Weights are the official **Cámara Nacional Electoral (CNE) 2025 district electorates** from its published workbook `2025 Resumen distrito.xlsx` (`total_electores2025.zip`), for the 26 October 2025 general election.

| # | District | Seats | 2025 electorate |
| ---: | --- | ---: | ---: |
| 1 | Ciudad Autónoma de Buenos Aires | 25 | 2,520,249 |
| 2 | Buenos Aires | 70 | 13,353,974 |
| 3 | Catamarca | 5 | 347,282 |
| 4 | Córdoba | 18 | 3,120,707 |
| 5 | Corrientes | 7 | 951,732 |
| 6 | Chaco | 7 | 1,013,621 |
| 7 | Chubut | 5 | 485,052 |
| 8 | Entre Ríos | 9 | 1,155,693 |
| 9 | Formosa | 5 | 491,558 |
| 10 | Jujuy | 6 | 602,380 |
| 11 | La Pampa | 5 | 304,693 |
| 12 | La Rioja | 5 | 310,155 |
| 13 | Mendoza | 10 | 1,523,848 |
| 14 | Misiones | 7 | 1,006,564 |
| 15 | Neuquén | 5 | 581,437 |
| 16 | Río Negro | 5 | 611,533 |
| 17 | Salta | 7 | 1,117,076 |
| 18 | San Juan | 6 | 620,823 |
| 19 | San Luis | 5 | 429,732 |
| 20 | Santa Cruz | 5 | 272,027 |
| 21 | Santa Fe | 19 | 2,846,454 |
| 22 | Santiago del Estero | 7 | 826,361 |
| 23 | Tucumán | 9 | 1,341,563 |
| 24 | Tierra del Fuego | 5 | 153,120 |
| | **Total** | **257** | **35,987,634** |

Tierra del Fuego is listed under its common short name; its full provincial name is *Tierra del Fuego, Antártida e Islas del Atlántico Sur*. The CNE workbook contains only these 24 districts (overseas electors are excluded from district counts). Apportionment is fixed by Ley 22.847 and is **not** recalculated from population; CABA’s 25 seats and the 5-seat floors are intentional features of the law, not apportionment errors.

## Map provenance and derivation

- **Geometry:** 24 province/CABA polygons from **geoBoundaries `ARG ADM1`** (`geoBoundaries-ARG-ADM1_simplified.geojson`, boundary source Wikimedia, boundary year 2006, licence **Creative Commons Attribution 2.5 Generic**), cached at `/tmp/opencode/geo/argentina/arg-adm1.geojson` (not committed). CABA is included as a separate feature; Tierra del Fuego is a `MultiPolygon` (main island plus small eastern islands).
- **Names:** geoBoundaries ASCII/source spelling differs in places: `La Roja` is mapped to **La Rioja** (source typo), `Entre Rios` to **Entre Ríos**, and `Ciudad Autónoma de Buenos Aires` to the `caba` slug.
- **Projection:** north-up equirectangular at the geometry’s mean latitude (~−38.3°), `x = lon · cos(mid_lat)`, `y = −lat` (SVG y grows downward), fitted into the shared **1000 × 700** viewBox with 22 px padding. Shapely simplification tolerance 0.35 preserves topology and keeps the small CABA polygon (97-character path) distinct from Buenos Aires. Labels are representative points of each polygon’s largest retained part.
- **Kind:** `mapKind: "admin"`. These are official provincial administrative boundaries, not a dedicated CNE/electoral-cartography boundary file; because each province/CABA is the legal district, the administrative layer is a faithful district map at provincial level. No insets are used; the vertical north–south country shape sits centred on the canvas, and CABA remains clickable next to Buenos Aires.
- **Builder:** [`scripts/build-argentina-district-data.py`](../../scripts/build-argentina-district-data.py) reads the existing `src/data/districts.json`, replaces only `countries.ARGENTINA`, preserves every other country and top-level field, and writes via a temporary file + atomic replace. It does not recompute seats or blocs from the web; it reads the committed reference table [`scripts/data/argentina-diputados-2025.json`](../../scripts/data/argentina-diputados-2025.json).
- **Paths:** total SVG path length ≈ 15 KB for all 24 districts.

## Local bloc heuristic and limitations

Each district carries all five game blocs from `public/data/countries.json`: `libertarian_youth_core`, `hardline_peronist_resistance`, `institutional_center_right`, `provincial_stability_seekers` and `squeezed_informal_workers`.

The reference `votes2025` are the official **DINE provisional Diputado nacional results of 26 October 2025** by district, aggregated from ximetria.ar’s district CSV exports (which cite DINE / datos.gob.ar, CC BY 4.0). The raw list/alliance totals were mapped to game blocs by a documented **party-family heuristic**:

- `libertarian_youth_core`: La Libertad Avanza lists, Partido Libertario, Fuerza Libertaria, Frente Libertario Demócrata, LIBER.AR, Transformación Libertaria, Ideas de la Libertad.
- `hardline_peronist_resistance`: Fuerza Patria lists (including Frente Fuerza Patria Peronista), Fuerza Entre Ríos, Fuerza San Juan and Por San Juan, Fuerza Justicialista Mendoza, Frente Justicialista (San Luis), Frente de la Victoria (Formosa), Frente Tucumán Primero, Frente Defendemos La Pampa, Federales Defendamos La Rioja, Frente Unidos Podemos, Por Santa Cruz, Partido de la Victoria and Partido Fe.
- `institutional_center_right`: UCR, PRO, Coalición Cívica–ARI, Propuesta Federal para el Cambio, Vamos Corrientes, Vamos Chaco, Frente Jujuy Crece, Despierta Chubut, Juntos Defendemos Río Negro, Unidos por Tucumán, Juntos por la Libertad y la República, Cambia La Pampa, Alianza Defendamos Mendoza–Provincias Unidas, Frente Patriota Federal, Hacemos (San Juan), Hacemos por Santiago, Unite por la Libertad y la Dignidad, Republicanos Unidos, MID, Partido Demócrata, Fuerza Republicana, Evolución Liberal, Las Fuerzas del Centro, Partido Federal, Unión del Centro Democrático, Frente Liberal, Ciudadanos Unidos, Ahora 503, Unión Liberal, Alianza Ciudadanos, Alianza Encuentro por la República, Por la Vida y los Valores and the small Misiones `Fe` label.
- `provincial_stability_seekers`: provincial/federal and local lists without a national Peronist/UCR–PRO identity, including Provincias Unidas and Somos Provincias Unidas–Catamarca, Defendamos Córdoba, Frente Cívico por Santiago, La Neuquinidad, Más por Neuquén, Juntos/Despierta and provincial fronts in Chubut, Santa Cruz, Jujuy, Salta, Misiones (Renovador de la Concordia NEO), Formosa, San Luis (Frente Pueblo), Catamarca, Chaco, CABA and other local vehicles, plus the remaining minor labels.
- `squeezed_informal_workers`: Frente de Izquierda y de Trabajadores–Unidad, Partido Socialista, Nueva Izquierda, Movimiento al Socialismo, Política Obrera, Partido del Obrero, Movimiento Avanzada Socialista, Política para la Clase Obrera, Del Trabajo y del Pueblo, Frente del Pueblo Unido, Proyecto Sur, Instrumento Electoral por la Unidad Popular, Frente Grande, Igualdad y Participación, GEN, Partido Comunista, La Izquierda en la Ciudad, Frente Verde and Frente Amplio por la Soberanía.

**Floor and normalisation:** after summing mapped votes, `votes2025` is normalised to shares summing to 1 (4-decimal rounding, last bloc adjusted). Four districts had no list mapped to one bloc: Corrientes (`squeezed_informal_workers`), La Pampa (`provincial_stability_seekers`), Neuquén and San Luis (`institutional_center_right`). Those zero entries receive a **1% floor of that district’s mapped votes** before normalisation so every district has all five blocs; this is a documented modelling floor, not official support.

**Honest limitations:**

- **Not official results or polling.** Blocs are a heuristic aggregation of real 2025 DINE provisional district votes into the game’s five abstractions; they are not voter-survey data, a historical replay or a prediction. The game’s own party system (four-party roster: La Libertad Avanza, Fuerza Patria, Patriotic Alliance, Federal Left) does not reproduce the real 2025 seat result exactly. Parties/alliances are collapsed into families; e.g., provincial Peronist fronts (Tucumán Primero, Fuerza San Juan, Frente de la Victoria) are placed with `hardline_peronist_resistance` while provincial civic/federal lists are placed with `provincial_stability_seekers`.
- **Threshold denominator and ballot details.** Real 3% is of the district electoral roll; the game uses 3% of votes cast. Blank/null votes are not separate threshold categories, closed-list candidate order and alternates are not modelled, and the statutory lottery tie-break is replaced by deterministic votes-then-ID. Coalitions/alliances are not separate legal entities in the game and the 2025 results' multi-party alliances are already aggregated into the reference votes.
- **No candidate-level or intra-list effects.** The game elects parties/lists; individual candidate rankings, *suplentes*, campaign finance, PASO and simultaneous provincial elections are outside scope. The Senate is not modelled.
- **Apportionment is historical by design.** Ley 22.847 uses the 1980 census and remains unchanged as of 26 December 2026; a future apportionment or electoral reform law would require updating the reference seat table and builder assertions.
- **Results timing.** ximetria exports are DINE *provisional* general-election figures; final CNE scrutiny actas may differ slightly. The map and mandates depend only on the fixed legal apportionment and the game's simulated votes.

## Sources

- Código Electoral Nacional (Ley 19.945, text ordered by Decreto 2.135/83, as amended), arts. 158–162: <https://www.argentina.gob.ar/normativa/nacional/ley-19945-19442/actualizacion>; BCN updated text (Sept 2025): <https://bcn.gob.ar/uploads/Codigo-Electoral-Nacional-Actualizado-nov-2024.pdf>; INFOLEG consolidated text: <https://servicios.infoleg.gob.ar/infolegInternet/anexos/15000-19999/19442/texact.htm>.
- Ley 22.847 (1983) *Representación de Diputados Nacionales*, arts. 3–4: <https://www.argentina.gob.ar/normativa/nacional/ley-22847-195989/texto>; OEAR (CIPPEC), *Sistema Nacional Electoral* (apportionment fixed by Ley 22.847 on the 1980 census; 257 seats, 24 districts, D’Hondt, 3% of district roll): <https://oear.cippec.org/sistema-nacional-electoral/>; Ley 23.775 provincialising Tierra del Fuego (5 seats) as summarised in the Cámara/UNPA sources and current apportionment tables.
- Afinidad Política, *Cómo se eligen los diputados y senadores en 2027* (19 Nov 2026; art. 160 threshold on the roll, not votes cast; 24 districts): <https://afinidadpolitica.com.ar/analisis/como-se-eligen-diputados-y-senadores>.
- Cámara Nacional Electoral, *Total de electores 2025* (`total_electores2025.zip`, workbook `2025 Resumen distrito.xlsx`): <https://electoral.gob.ar/nuevo/paginas/datos/total_electores_2025.php>.
- Dirección Nacional Electoral / Ministerio del Interior, *Resultados Provisionales Elecciones 2025* dataset: <https://datos.mininterior.gob.ar/dataset/elecciones_legislativas_2025>; district CSV exports used here via ximetria.ar (CC BY 4.0): <https://ximetria.ar/elecciones/ar-2025-nacionales?categoria=diputado-nacional&vuelta=generales>.
- GeoBoundaries `ARG ADM1` metadata and simplified geometry (Wikimedia Commons source, CC BY 2.5 Generic): <https://www.geoboundaries.org/api/current/gbOpen/ARG/ADM1/>.
- Argentine Chamber system/context and apportionment commentary: Cámara de Diputados *Congreso Explicado* <https://www.diputados.gov.ar/congreso_explicado>; DINE *Sistema Electoral Argentino* <https://www.argentina.gob.ar/dine/sistema-electoral-argentino>; *La trampa de la última dictadura* / Infobae / El Tribuno 2026 coverage of Ley 22.847 and the unenacted reform bill.

## Verification and regeneration

Run from the `playground` root:

```bash
python3 scripts/build-argentina-district-data.py   # regenerates countries.ARGENTINA only (atomic)
node scripts/verify-argentina-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

`scripts/verify-argentina-districts.mjs` bundles the TypeScript harness with esbuild and asserts: 24 districts / 24 single-district groups; official Ley 22.847 seat table summing to 257 (Buenos Aires 70, CABA 25, Córdoba 18, Santa Fe 19, Tierra del Fuego 5); total CNE 2025 electorate 35,987,634 and key weights; all five country blocs positive and summing to 1 with known IDs; modes `['district-pr', 'national-pr']`, labels/summary/majority copy, source/licence; label bounds and SVG paths; north-up/west-left orientation (Tierra del Fuego south of Jujuy, Mendoza west of Buenos Aires, CABA next to Buenos Aires); full 257-seat D’Hondt fixture per district against an independent thresholded reference; exact-3% eligibility and 2.9% exclusion; per-district (not national) threshold behaviour despite pooled national vote >3%; no-threshold control; D’Hondt vs Sainte-Laguë separation; zero-vote guard; mandate helpers; Atlas model (257 seats, 129 majority, 24 districts); and save round-trip plus rejection of inconsistent seat/group totals.

The lead wires this verifier into `verify:districts` / `npm run verify` and adds this page to `docs/maps/README.md` and the country summary to `docs/district-elections.md`; those shared files, `package.json`, `package-lock.json` and `src/lib/version.ts` were deliberately not edited on this branch.
