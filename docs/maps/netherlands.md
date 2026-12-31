# Netherlands national-list map

The Netherlands entry in [`src/data/districts.json`](../../src/data/districts.json) models the 20 kieskringen for the Tweede Kamer election as one nationwide 150-seat party-list contest. Map polygons show local vote leaders; seat allocation uses D’Hondt across all 20 kieskringen together.

## Data and sources

- **20 kieskringen:** Groningen, Leeuwarden, Assen, Zwolle, Lelystad, Nijmegen, Arnhem, Utrecht, Amsterdam, Haarlem, Den Helder, Den Haag, Rotterdam, Dordrecht, Leiden, Middelburg, Tilburg, Den Bosch, Maastricht and Bonaire.
- **Geometry:** the 19 European kieskringen are unions of CBS 2022 municipalities from the Kiesraad `electionmaps` project (`kieskringen_2022-01-01.json` and `cbs2022_april_wgs84.min.geo.json`, CC BY 4.0, CBS/Kadaster), projected into the shared 1000 × 700 SVG space. Province-wide kieskring membership follows the province layer (Nationaal Georegister, CC0), and the builder uses the Kiesraad kieskring membership where municipalities split across kieskringen are known.
- **Bonaire inset:** kieskring 20 (Bonaire, Sint Eustatius and Saba) is a schematic tile labelled Bonaire, because the CBS municipality cache covers the European Netherlands only. It is a game abstraction, not a geographic boundary.
- **Groups / seats:** one group, `netherlands`, contains all 20 districts and allocates 150 seats with `allocation: "d-hondt"` (76 seats for a majority). The country entry offers `district-pr` (shown as **National list PR**) and `national-pr`; `modeInfo` supplies the country-specific name and description.
- **Local profiles:** each kieskring carries a six-bloc local mix (`metropolitan_liberals`, `polder_conservatives`, `green_left_socialists`, `agrarian_populists`, `moderate_centrists`, `liberal_conservatives`) with weights roughly following population. These are calibrated from National Election Study (Nationaal Kiezersonderzoek) party-bloc patterns to reproduce a recognisable 2023/2025-style Dutch party landscape; they are game constants, not official CBS statistics.
- **Roster:** `public/data/parties.json` under `NETHERLANDS` now contains 16 parties — PVV, D66, Progressief Nederland (PRO, formerly GroenLinks-PvdA), BBB, NSC, VVD, JA21, Volt, CDA, PvdD, SP, CU, FvD, DENK, SGP and 50PLUS — with calibrated ideologies and colours (31 December 2026 refresh).

## National-list behaviour

- `isNationalListMode('NETHERLANDS', 'district-pr')` is true, so the Atlas and reveal treat the district polygons as local-vote indicators while seats belong to the national list.
- The seat bar counts 150 seats; Declaration Night reveals the 20 kieskringen by local margin and declares the national seat allocation as the final wave (`AtlasReveal` national-list steps).
- Map colour-mode wording uses **Local vote leader** instead of Winner, and party highlights describe kieskringen where the party led the local vote.
- Coalition formation and confidence use seat shares through the shared mandate helpers (`mandateScores`, `mandateShareForParties`).

## Regenerating

```bash
python3 scripts/build-netherlands-district-data.py
node scripts/verify-netherlands-districts.mjs
npm run validate:data
npm run typecheck
```

The builder reads the cached Kiesraad/CBS files from `/tmp/opencode/geo/` (downloading them if absent) and replaces only `countries.NETHERLANDS` in `src/data/districts.json`, preserving every other country entry. Change the curated weights, bloc profiles or kieskring names in the script rather than hand-editing generated geometry.
