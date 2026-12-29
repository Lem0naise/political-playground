# Kresimiria Assembly map (fictional two-seat districts)

Kresimiria (the Divine Republic of Kresimiria) is a fictional country in *The Political Playground*. Its **20-seat Assembly of the Republic** is elected from **10 equal federal districts**, each returning **two Senators**; **11 seats form a majority**. The map and 2022 Assembly election reference were supplied for the game (overlay `overlay_voting.svg`, checked 29 December 2026).

This is a **fictional map and electoral system**, not real-world geography or law. The map outlines are reconstructed from the author-supplied overlay; no external boundary dataset or official Kresimiria geographic source exists.

## Electoral system and approximation

- **10 federal districts**, each with **2 seats**, **20 seats total**, **11 for a majority**.
- **Equal district weights:** each district has `weight: 1` (10% each), following the lore that the Council for Growth and Agriculture reviews district borders before each election to keep roughly one-tenth of the population per district. National vote shares in the supplied 2022 results are the unweighted average across the ten districts.
- **District model:** `district-pr` with one single-district group per district, `seats: 2`, `allocation: "d-hondt"`, no threshold.
- **Party-level SNTV approximation:** the lore describes two-member districts where voters choose individual Senators and parties may run multiple nominees (the 2022 result includes same-party sweeps in Districts II, IV, V, VI and X). The game has one candidate per party, so each district is modelled at party level by a two-seat D'Hondt allocation. With two seats this gives the same seat outcome as a two-member SNTV contest under which the leading party sweeps both seats if its vote exceeds twice the runner-up's vote; otherwise the top two parties take one seat each. Applied to aggregated 2022 party votes, this reproduces the supplied result in all ten districts:

| District | Administrative centre | Notes / political character | 2022 elected Senators |
| --- | --- | --- | --- |
| I (Sinj) | Sinj | Capital district; historic RPP/Blue Dawn stronghold (now Blue Dawn and CRF) | Magdalena Zuvic (BD), Adnan Sitar (CRF) — BD 1, CRF 1 |
| II (Kakerovecska) | Novi Otonik | Industrial heartland; competitive Blue Dawn / Vjetrusa / CRF | Vesna Horvatin (CRF), Matej Kovac (CRF) — CRF 2 |
| III (Pologradska) | Polograd | Conservative stronghold of the Sons of Kresimir; independent Maj topped the poll | Bran Maj (Ind), Malik Kondratiev (SoK) — Ind 1, SoK 1 |
| IV (Severnivaraje) | Bistrica | Northern regionalist heartland, Iric dynasty and Northern Power | Syv Iric (NP), Branimir Hup (NP) — NP 2 |
| V (Moskiprovac) | Vijrje | Long dominated by Nika Radman / Blue Dawn | Dino Colic (BD), Ivana Bogdan (BD) — BD 2 |
| VI (Viskogorje) | Lipovljana | Mountainous north; Northern Power rise | Chwa Spas (NP), Sifet Izbe (NP) — NP 2 |
| VII (Ravna Skrad) | Ravna Skrad | Diverse competitive historic cultural fault line | Zoran Pesic (BD), Drazen Horvat (CRF) — BD 1, CRF 1 |
| VIII (Zahodecelska) | Cetingrad | Western mix of conservatives and regionalists | Kresimir Bukowski (BD), Misko Maretic (VJ) — BD 1, VJ 1 |
| IX (Decelska) | Kromine | Home of Kresimir Basic, Ari Stov and Boj Volansky | Ari Stov (BD), Illes Mehic (CRF) — BD 1, CRF 1 |
| X (Moraviskameja) | Brod Moravice | Bosken separatist centre, BLF electoral monopoly | Isaak von Steuer (BLF), Ikka Wallman (BLF) — BLF 2 |

**What is not modelled:** individual candidate-level votes, multiple nominees from the same party, independent candidates in the live game roster (Bran Maj, Boj Volansky and Bogumil Hrdlicka appear only in the 2022 reference snapshot), preferences/transfers, and the district's de jure Joint Executive role. The 2022 snapshot is a verification/reference fixture; a live campaign starts from the game's six-party roster and bloc model, so it is not a forced historical replay.

## Blocs and local profiles

A sixth Kresimiria bloc, **`military_conservatives`**, was added to `public/data/countries.json` alongside the five existing blocs. Its weight is 0.12 and its centre/salience/variance are a broad political profile rather than a copy of Vjetrusa:

- `statist_establishment` 0.30, `urban_liberals` 0.25, `northern_eco_socialists` 0.20, `religious_nationalists` 0.03, `military_conservatives` 0.12, `bosken_separatists` 0.10.
- `military_conservatives`: centre `prog_cons` 65, `nat_glob` −65, `env_eco` 40, `soc_cap` 10, `pac_mil` 80, `auth_ana` −30, `rel_sec` −30; variance 28; salience emphasising `pac_mil` 1.8, `nat_glob` 1.5, `prog_cons` 1.3, `auth_ana` 1.1, with `rel_sec` 0.8, `env_eco` 0.7, `soc_cap` 0.8.
- In the deterministic verification electorate, Vjetrusa draws most of its votes from this bloc (about 97.5% in the seeded fixture) while the bloc itself gives about 72.7% of its support to Vjetrusa, 19% to the Sons of Kresimir and smaller shares to Blue Dawn — it is not a single-party clone.

Local district profiles are curated game constants derived from the 2022 district party shares using a party-family mapping (`BD` → statist, `CRF` → urban liberals, `NP` → northern eco-socialists, `SoK` → religious nationalists, `VJ` → military conservatives, `BLF` → Bosken separatists). Independent candidates are excluded, and each district row is blended **12% toward the national bloc weights** so no district is an exact copy of its 2022 party vote lineup and every bloc retains a positive local share. Runtime IPF calibration in `districtProjection.ts` still reconciles district aggregates to the live national bloc membership.

## Map provenance, geometry and SVG format

- **Source:** author-supplied fictional `overlay_voting.svg` (29 Dec 2026); source geometry snapshot `scripts/data/kresimiria-map.json`.
- **Extraction:** the source SVG embeds a 1098×650 transparent raster map with ten blue interior components separated by black borders, plus ten Roman-numeral label positions. The ten connected interiors correspond one-to-one to labels I–X. Border pixels were assigned to their nearest interior to remove gaps, contours were traced, simplified at 0.8 px tolerance, and fitted with equal aspect and 24-unit padding into the standard **1000 × 700** viewBox (north-up). Label points were transformed with the same mapping and are checked inside their district polygons.
- **Map metadata:** `mapKind: "synthetic"` and `source` notes fictional/author-provided provenance. No real-world boundaries, external tile service or runtime fetch are involved. Paths are compact `M…L…Z` polygons (about 16.5 KB total for the ten districts).
- **IDs/names:** slugs `sinj`, `kakerovecska`, `pologradska`, `severnivaraje`, `moskiprovac`, `viskogorje`, `ravna-skrad`, `zahodecelska`, `decelska`, `moraviskameja`; display names use the normal `I (Sinj)` style. No schema additions were needed.

## 2022 reference snapshot

`scripts/data/kresimiria-2022-election.json` stores the supplied candidate-level results, national vote shares and changes. National shares (average across ten equal districts): Blue Dawn 31.7%, Civic Renewal Front 21.2%, Northern Power 17.2%, Vjetrusa 12.3%, Bosken Liberation Front 9.2%, Sons of Kresimir 2.1%; independents held the remaining 6.4% across Districts III, IX and X. Under the party-level two-seat rule, the 2022 fixture produces **BD 6, CRF 5, NP 4, BLF 2, VJ 1, SoK 1, independent 1 = 20 seats**.

## Regeneration and verification

```bash
python3 scripts/build-kresimiria-district-data.py
node scripts/verify-kresimiria-districts.mjs
npm run validate:data
npm run verify
npm run typecheck
npm run build
```

`scripts/verify-kresimiria-districts.mjs` is wired into `npm run verify:districts` and checks the six-bloc country data (including the new `military_conservatives` bloc and its non-clone relationship to Vjetrusa), modes and copy, 10 equal districts / 10 two-seat D'Hondt groups / 20 seats / 11 majority, geometry and label containment, the 2022 reference allocation exact seats, save round-trip and wrong-total/inconsistent-group rejection, retired-mode fallback, Atlas model (single district level, 20 seats, 11 majority) and Declaration Night reveal (10 districts, ≥10 seconds).
