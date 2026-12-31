# Sweden Riksdag map

The bundled `SWEDEN` entry in [`src/data/districts.json`](../../src/data/districts.json) models the **Riksdag** elected on 13 September 2026: **349 seats** — **310 fixed constituency seats** (*fasta valkretsmandat*) across **29 valkretsar** plus **39 national adjustment seats** (*utjämningsmandat*). The map is built by [`scripts/build-sweden-district-data.py`](../../scripts/build-sweden-district-data.py) and checked by [`scripts/verify-sweden-districts.mjs`](../../scripts/verify-sweden-districts.mjs).

## Electoral rules in force (checked 26 December 2026)

Sources: [Vallagen (SFS 2005:837), chapter 14](https://www.riksdagen.se/sv/dokument-och-lagar/dokument/svensk-forfattningssamling/vallag-2005837_sfs-2005-837/), Valmyndigheten's [Distribution of seats](https://www.val.se/english/the-swedish-electoral-system/distribution-of-seats) and *Manual för mandatfördelning* (Valmyndigheten, PDF), and the Instrument of Government (Regeringsformen) chapter 3 sections 6–8.

- **Chamber:** 349 seats = 310 fixed constituency seats + 39 adjustment seats. A majority is **175**.
- **Fixed-seat apportionment:** Valmyndigheten decides each valkrets's fixed seats by 30 April of the election year from eligible voters on 1 March (2 March in 2026 because 1 March was a Sunday). Every full 1/310th of the national electorate gives one fixed seat; the remaining seats go in order of the largest remainders. The 2026 decision (5 May 2026) uses **7,996,396** eligible voters: 295 floor seats + 15 remainder seats = 310. Changes from 2022: Stockholms län 40 → **41**, Göteborgs kommun 17 → **18**, Kalmar län 8 → **7**; the other 26 valkretsar are unchanged.
- **Thresholds:** a party must receive at least **4% of all valid national votes** to take part in the national allocation and receive adjustment seats. A party receiving at least **12% in a single valkrets** may contest that valkrets's fixed seats even if below 4% nationally, but it receives **no adjustment seats**.
- **Method:** modified Sainte-Laguë with **first divisor 1.2** (then 3, 5, 7, …) for fixed seats, the national total distribution, and placement comparison numbers. Ties are resolved in the game by votes then candidate ID (Swedish law uses drawing lots).
- **Fixed seats:** allocated inside each valkrets by modified Sainte-Laguë among parties eligible there (national 4%, or 12% in that valkrets).
- **National entitlement and overhang:** all seats other than fixed seats held by below-4% parties are distributed among the 4% parties as one nationwide constituency using the 1.2 divisor. A party whose fixed seats exceed its national entitlement returns its lowest-quotient fixed seat(s) in valkretsar with at least three fixed seats; the returned seat goes to the under-represented party in the same valkrets with the highest next comparison number (Vallagen 14:4a–4b). Gotland's 2-seat valkrets is excluded from returns.
- **Adjustment-seat placement:** each party's adjustment seats are placed one at a time in the valkrets where its next odd comparison number is highest (`votes / (2 × seats already held there + 1)`, continuing the unadjusted odd-number method; raw votes where the party holds no fixed seat there), per Vallagen 14:5.

The engine implements these rules in [`allocateLevelingDistrictPrSeats`](../../src/lib/electoralSystems.ts) through the optional `CountryDistricts.leveling` configuration and `DistrictGroup.firstDivisor`. Existing countries keep their old behaviour. The verifier reproduces the official 2026 final result **exactly**: all 349 seats and all 232 valkrets–party seat cells, including 94 fixed + 5 adjustment for the Social Democrats, 60 fixed + 2 for the Sweden Democrats, and 9 adjustment seats for the Greens.

## Apportionment and weights (2026)

| Valkrets | Eligible voters (2 Mar 2026) | Fixed seats | Valkrets | Eligible voters | Fixed seats |
| --- | ---: | ---: | --- | ---: | ---: |
| Stockholms kommun | 757,415 | 29 | Västra Götalands läns södra | 173,459 | 7 |
| Stockholms län | 1,055,158 | 41 | Västra Götalands läns östra | 209,212 | 8 |
| Uppsala län | 308,261 | 12 | Värmlands län | 218,672 | 9 |
| Södermanlands län | 228,366 | 9 | Örebro län | 237,870 | 9 |
| Östergötlands län | 365,364 | 14 | Västmanlands län | 212,381 | 8 |
| Jönköpings län | 277,723 | 11 | Dalarnas län | 222,604 | 9 |
| Kronobergs län | 151,344 | 6 | Gävleborgs län | 221,829 | 9 |
| Kalmar län | 190,411 | 7 | Västernorrlands län | 188,619 | 7 |
| Gotlands län | 48,349 | 2 | Jämtlands län | 102,949 | 4 |
| Blekinge län | 122,779 | 5 | Västerbottens län | 213,689 | 8 |
| Malmö kommun | 265,713 | 10 | Norrbottens län | 192,716 | 8 |
| Skåne läns västra | 244,160 | 9 | Västra Götalands läns norra | 209,020 | 8 |
| Skåne läns södra | 311,440 | 12 | Göteborgs kommun | 458,909 | 18 |
| Skåne läns norra och östra | 247,271 | 10 | Västra Götalands läns västra | 294,768 | 11 |
| Hallands län | 265,945 | 10 | **Total** | **7,996,396** | **310** |

The official 2026 election result used to calibrate local profiles is stored in [`scripts/data/sweden-constituencies-2026.json`](../../scripts/data/sweden-constituencies-2026.json): per-valkrets eligible voters, fixed seats, party votes for the eight parliamentary parties, official final mandates (including adjustment seats), and the 290 municipalities with their valkrets and municipality codes.

## Geometry and provenance

- **Source:** geoBoundaries `SWE ADM2` simplified GeoJSON (2017 municipality outlines from Wikimedia Commons, **CC0 1.0 Universal**), downloaded and cached at `/tmp/opencode/geo/sweden/swe-adm2.geojson` (not committed). Metadata: `https://www.geoboundaries.org/api/current/gbOpen/SWE/ADM2/`.
- **Dissolve:** the 290 municipality polygons are matched to Valmyndigheten's 2026 municipality-to-valkrets table from the final result workbook (shapeName `Gothenburg` is aliased to `Göteborg`) and unioned into the 29 statutory valkretsar. The builder asserts all 290 municipalities and all 29 union polygons are present.
- **Projection:** north-up equirectangular at Sweden's mid-latitude (`x = lon × cos(mid_lat)`, `y = −lat`), fitted into a 1000 × 700 SVG viewBox with 16 unit padding, simplified at 0.38 px. Gotland and other islands remain in the main panel; no inset is needed.
- **`mapKind: "admin"`:** the 29 valkretsar are unions of administrative municipalities, not official Valmyndigheten constituency boundary polygons. The source note and Atlas caption say so. The geometry is an honest administrative approximation, not an official electoral boundary file.

## Local bloc profiles (heuristic)

Each valkrets has a five-bloc share map (`blocs`) summing to 1, derived from the official 13 September 2026 valkrets party votes with this documented mapping (minor parties omitted and mapped shares renormalised per valkrets):

| Official 2026 party | Game bloc weights |
| --- | --- |
| Socialdemokraterna (S) | `social_democrats` 1.0 |
| Moderaterna (M) | `liberal_conservatives` 1.0 |
| Liberalerna (L) | `liberal_conservatives` 1.0 |
| Kristdemokraterna (KD) | `liberal_conservatives` 0.6, `rural_centrists` 0.4 |
| Sverigedemokraterna (SD) | `nationalist_populists` 1.0 |
| Vänsterpartiet (V) | `green_left_progressives` 1.0 |
| Miljöpartiet de gröna (MP) | `green_left_progressives` 1.0 |
| Centerpartiet (C) | `rural_centrists` 1.0 |

These are game blocs, not a one-to-one party model: the live game roster now has eight parties (Social Democrats, Moderate, Sweden Democrats, Left, Centre, Christian Democrats, Green and Liberals) matching the Riksdag parties after the 31 December 2026 refresh. Local profiles capture the 2026 geographic pattern (e.g. higher Green/Left shares in Stockholm, Malmö and Göteborg; higher Centre share in rural and small-town valkretsar; higher Sweden Democrat share in Blekinge, Skåne and central Sweden) but are not official demographics or a forecast. The game does not reproduce the 2026 party result.

## Limitations and approximations

- **Game party roster:** the eight-party game roster contests live elections; the official 2026 result is reproduced in the verifier fixture using the real parties and their reference codes.
- **Candidate selection and preference votes:** the game allocates seats to parties only; personal preference votes, list ordering and candidate election are not modelled.
- **Returns in 2-seat valkretsar:** Vallagen bars returning surplus fixed seats from valkretsar with fewer than three fixed seats (Gotland in 2026). The engine returns surplus seats from larger valkretsar first; a pathological overhang wholly inside 2-seat valkretsar is left as fixed seats (no actual 2026 or normal 29-valkrets case arises).
- **Tie-breaking:** deterministic votes-then-ID tie-breaking instead of statutory drawing lots.
- **Coalitions:** modelling is party-list based and does not add Sweden's pre-election coalition arrangements (not part of Riksdag seat allocation).
- **Map:** administrative unions of 2017 municipality outlines (CC0), simplified; `mapKind: "admin"` rather than official electoral boundaries.

## Regeneration and verification

```bash
python3 scripts/build-sweden-district-data.py
node scripts/verify-sweden-districts.mjs
npm run validate:data
npm run typecheck
npm run build
npm run verify
```

The builder replaces only `countries.SWEDEN`, preserves every other country and top-level field, and writes `src/data/districts.json` atomically. Downloads are cached under `/tmp/opencode/geo/sweden/` and not committed; the committed reference table is `scripts/data/sweden-constituencies-2026.json`. The verifier checks 29 valkretsar, 310 fixed seats, 39 adjustment seats, the 2026 apportionment formula, weights and bloc derivation, map orientation, threshold boundaries (4% inclusive / 3.99% excluded, 12% exception inclusive / 11.9% excluded), surplus-seat return, modified Sainte-Laguë divisor 1.2, zero-vote handling, the complete official 2026 result, mandate helpers (majority 175), Atlas model and reveal plan, and save normalization/rejection.
