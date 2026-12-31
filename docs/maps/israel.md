# Israel map: nationwide Knesset list and regional breakdown

The Israel entry in [`src/data/districts.json`](../../src/data/districts.json) is a simplified, pre-projected SVG map of 15 geoBoundaries `ISR/ADM2` administrative subdistricts. In the game those 15 polygons are a **regional vote breakdown only**: the real Knesset is elected from one nationwide 120-seat constituency by closed party-list proportional representation. The entry therefore configures **one nationwide group** (`israel`, 120 seats, `allocation: "d-hondt"`, `threshold: 3.25`) rather than 15 separate district-PR groups, and no district allocates leftover seats.

## At a glance

| Item | Value |
| --- | --- |
| Output | `countries.ISRAEL` in `src/data/districts.json` |
| Built by | [`scripts/build-district-data.py`](../../scripts/build-district-data.py) (with Belgium and Singapore) |
| District count | 15 administrative subdistricts (map / regional breakdown only) |
| PR groups | 1 nationwide group `israel`, 120 seats, `allocation: "d-hondt"`, `threshold: 3.25` |
| Election modes offered | `district-pr` (**Knesset national list PR**) and `national-pr`; First Past the Post is deliberately not offered |
| Majority | 61 of 120 seats (strictly more than 50%) |
| Path data | ~32 KB of `M…L…Z` paths in the shared `1000 × 700` viewBox |
| Weight total | 114 (approximate relative population weights) |
| `mapKind` | `admin` |
| Source block | geoBoundaries `ISR/ADM2`, url `https://www.geoboundaries.org/api/current/gbOpen/ISR/ADM2/`; licence recorded generically as `See geoBoundaries metadata (CC BY 4.0 / ODbL / CC0 / Public Domain)`; `note` records that the districts are a regional breakdown only |
| Specific verifier | [`scripts/verify-israel-districts.mjs`](../../scripts/verify-israel-districts.mjs) |

## Real electoral system (rules in force for the 26th Knesset, 2026)

- **One nationwide constituency, 120 seats.** Voters choose a closed party list; seats belong to the list and candidates take office in the order they appear on it. There are no separate district constituencies and no FPTP seats.
- **Electoral threshold: 3.25% of all valid votes.** A list that receives less than 3.25% of the total valid vote wins no seats. Its votes are not transferred to other lists and are excluded from the pool used to allocate seats. The threshold was raised to 3.25% in March 2014 and, according to the Central Elections Committee’s current guide, continued to apply to the 26th Knesset election.
- **Seat allocation: Bader–Ofer / D’Hondt highest averages.** First-stage whole seats use the quota (total valid votes for qualifying lists divided by 120). Remaining seats go one at a time to the qualifying list with the highest `votes / (seats already held + 1)`; the calculation repeats until 120 seats are filled. This is mathematically the D’Hondt/Jefferson highest-averages method, which the game implements directly with `allocation: "d-hondt"` and its `threshold: 3.25`.
- **Surplus-vote agreements are not modelled.** Israeli law lets two lists sign a pre-election surplus-vote agreement so that, if both pass the threshold, they compete for the remaining seats as a single combined list; the extra seat is then assigned between the pair by the same list-quota rule. The game has no pre-election pact mechanic and a campaign roster can be edited, merged or mixed, so no agreement pairs are invented. This is the main seat-allocation approximation: for example, using the official 2022 CEC totals, pure Bader–Ofer/D’Hondt gives Likud 31 and Labor 5 seats, whereas the real 2022 result was Likud 32 and Labor 4 because of the Likud–Religious Zionism surplus agreement.
- **Tie-break.** The statute provides for a Central Elections Committee draw if two list quotas are equal. The game uses a deterministic tie-break (more votes, then lower candidate ID).

### Official 2022 fixture used by the verifier

The verifier embeds the Central Elections Committee’s official 25th Knesset list totals (4,764,742 valid votes in total):

| List | Votes | Share | 2022 official seats | Pure D’Hondt (game) |
| --- | ---: | ---: | ---: | ---: |
| Likud | 1,115,336 | 23.41% | 32 | 31 |
| Yesh Atid | 847,435 | 17.79% | 24 | 24 |
| Religious Zionism–Otzma Yehudit | 516,470 | 10.84% | 14 | 14 |
| National Unity | 432,482 | 9.08% | 12 | 12 |
| Shas | 392,964 | 8.25% | 11 | 11 |
| United Torah Judaism | 280,194 | 5.88% | 7 | 7 |
| Yisrael Beiteinu | 213,687 | 4.48% | 6 | 6 |
| Ra’am | 194,047 | 4.07% | 5 | 5 |
| Hadash–Ta’al | 178,735 | 3.75% | 5 | 5 |
| Labor | 175,992 | 3.69% | 4 | 5 |
| Meretz | 150,793 | 3.16% | 0 | 0 |
| Balad | 138,617 | 2.91% | 0 | 0 |
| Other lists combined | 127,990 | 2.69% | 0 | 0 |

The fixture checks that Meretz, Balad and the other micro-lists are excluded by the 3.25% threshold and that the remaining 120 seats are distributed deterministically by D’Hondt. The one-seat difference from the real 2022 result is the unmodelled surplus-vote agreement described above.

## Data and sources

| Layer | Source / derivation | Licence and caveats |
| --- | --- | --- |
| Geometry | geoBoundaries `ISR` `ADM2` via `https://www.geoboundaries.org/api/current/gbOpen/ISR/ADM2/`. `scripts/build-district-data.py` reads the API metadata, downloads `simplifiedGeometryGeoJSON` and caches it under `/tmp/opencode/geo/` (not committed). | The repo records the generic geoBoundaries licence string; consult upstream metadata for the exact release terms. These are administrative subdistricts, not Knesset constituencies (there are none). |
| Projection | Shared builder projection: mid-latitude equirectangular approximation (`x = lon * cos(mid_lat)`, `y = -lat`), scaled and centred into `1000 × 700` with 14 units padding; coordinates rounded to 0.1. | SVG y grows downward, so the negative latitude keeps north up. Label anchors are the centroids of each feature’s largest surviving ring. |
| Display names and weights | Hand-curated in `ISRAEL_BLOCS` in the builder: Be’er Sheva, Jerusalem, Ashqelon, Tel Aviv, Zefat, Rehovot, Ramla, Petah Tiqwa, HaSharon, Haifa, Hadera, Akko, Yizre’el, Golan and Kinneret; first tuple value is the weight (total 114). | Approximate relative weights for the game; no population dataset URL or year is recorded in the repo. They are **not** official Central Bureau of Statistics figures or electoral weights. |
| Local voter-bloc profiles | Hand-curated five-bloc mixtures in `ISRAEL_BLOCS`, using the blocs in `public/data/countries.json` (`haredi_loyalists`, `secular_liberal_center`, `nationalist_security_hawks`, `arab_israeli_civic_bloc`, `russian_national_secularists`). The builder normalises each set to sum to 1. | Game constants chosen to give recognisable local geography (e.g. Tel Aviv secular-liberal, Jerusalem Haredi/nationalist, northern districts more Arab-Israeli). They are not calibrated to 2022/2026 polling-station or CEC results. |
| National seat allocation | One group `israel` spans all 15 districts, with `seats: 120`, `allocation: "d-hondt"` and `threshold: 3.25`; `modeInfo["district-pr"]` sets the label **Knesset national list PR**, description and summary. | No leftover district seat apportionment. The earlier data file wrongly split 120 seats across 15 one-district PR groups via largest-remainder weighting; that was removed. |
| Party roster | Twelve parties in `public/data/parties.json` under `ISRAEL`, refreshed after the 27 October 2026 election on 31 December 2026: Likud, Yesh Atid, Otzma Yehudit, Ra’am, Yisrael Beiteinu, The Democrats, Yashar, B’Yachad, Joint List, UTJ, Shas and Religious Zionist Party. | A playable game roster rather than an exhaustive 2022 or 2026 ballot list; some real-world joint lists are represented as individual parties. |

### Web sources for the electoral rules

- Central Elections Committee, *Elections in Israel* (updated 22 September 2026): <https://www.gov.il/en/pages/election-about-info> — nationwide proportional system, closed lists, 3.25% threshold in force for the 26th Knesset, Bader–Ofer allocation, surplus-vote agreements.
- Knesset Elections Law [Consolidated Version], 5729-1969, Chapter VIII §§81–82 (Israel Legislation): <https://israelilegislation.com/laws/knesset-elections-law-consolidated-version-1969/p-13/> — statutory 3.25% threshold, quota, list-quota distribution and allied-list rules.
- Israel Democracy Institute, Ofer Kenig, *How Votes Become Knesset Seats* (16 March 2026): <https://en.idi.org.il/articles/63750>; and Assaf Shapira, *Vote-Sharing Agreements* (30 October 2022): <https://en.idi.org.il/articles/47485>.
- Knesset, *Israel in Elections*: <https://main.knesset.gov.il/EN/activity/mmm/me03504.pdf>; apolitit, *How Knesset seats are counted: the threshold, Bader-Ofer and surplus-vote agreements* (updated 6 December 2026): <https://www.apolitit.co.il/en/explainers/how-seats-are-allocated>.

## How the game uses the map and allocation

- **Knesset national list PR (`district-pr`):** district votes are projected from each district’s local bloc mix and the current per-bloc national party support, scaled by the curated district weights. All 15 districts are summed into the single `israel` group; lists below 3.25% of that national total receive zero seats; the remaining lists are allocated all 120 seats by D’Hondt/Bader–Ofer. No per-district seats are created (`districtResults[].seats` is `{}` for every district).
- **Regional map only:** because `isNationalListMode('ISRAEL', 'district-pr')` is true, the Atlas and results views treat polygons as **local vote leaders**, not seat winners. The map colour mode is labelled **Local vote leader**, place cards say “local vote”, and the selected-district panel reports the nationwide seat allocation and threshold separately from local votes. Declaration Night fills districts by local vote margin and declares the nationwide 120-seat allocation in the final wave.
- **National vote share (`national-pr`):** the pre-existing generic national campaign remains available and uses national vote share rather than Knesset seats.
- **First Past the Post removed:** Israel no longer offers `district-fptp`; the 15 polygons are not single-member constituencies.
- **Saves:** new national-list results round-trip through `normalizeDistrictResults`. Legacy Israel saves that stored 15 one-district PR groups are migrated on load by reallocating the saved district votes under the current national-list rules; legacy Israel FPTP saves fall back to `national-pr` and drop their obsolete district result.
- **Coalition and majority checks:** these use the shared seat-share helpers (`mandateScores`, `mandateShareForParties`, `mandateShareForCandidate`) and therefore see the 120-seat national allocation (61 for a majority). Parties below the threshold hold zero seats in the chamber.

## Regenerating and verifying

Run from the repository root:

```bash
python3 scripts/build-district-data.py
node scripts/verify-israel-districts.mjs
npm run validate:data
npm run typecheck
npm run build
```

The verifier is deterministic and does not touch the network: it checks the 15-district/one-group data shape, 120 seats, D’Hondt/Bader–Ofer fixture, 3.25% threshold boundary and exclusion, no leftover district seats, map orientation/bounds, legacy save migration and Atlas local-vote-leader labelling.

> **Regeneration warning:** `scripts/build-district-data.py` regenerates Belgium and Israel (and Singapore) together and merges them into the existing `src/data/districts.json`, preserving other countries. The geoBoundaries cache in `/tmp/opencode/geo/` is not checked in; if it is missing the script downloads current upstream files, which may change geometry bytes or feature names. Back up the file and diff before and after a rebuild. Do not hand-edit generated geometry.

## Limitations and maintenance notes

- **Administrative approximation, not electoral geography.** The 15 districts are geoBoundaries administrative subdistricts. Knesset elections have no district boundaries; the map is only a visual regional breakdown and a way to model local variation in party support.
- **Curated local weights and blocs.** The 114 weight total and all five-bloc profiles are hand-entered game constants, not sourced census or polling-station data. District votes are projected indirectly from district bloc shares and simulated national bloc-level party support, not counted from real ballots.
- **Unmodelled surplus-vote agreements** are the main real-world rule not represented; see the 2022 table above. The game also uses weighted fractional projected votes with no invalid/blank votes and a deterministic tie-break instead of a lottery.
- **Roster scope.** The 12-party roster is a simplified playable line-up; party mergers/renames in play can change the party labels and support, while allocation rules remain unchanged.
- **Changing the model.** If the Israel bloc definitions in `public/data/countries.json` or the party roster in `public/data/parties.json` change, update `ISRAEL_BLOCS` in the builder and revalidate; every district profile must use only the country’s defined bloc IDs and sum to 1. Any change to the threshold or modes should also update the mode copy, this document, `docs/district-elections.md` and `scripts/verify-israel-districts.mjs`.
