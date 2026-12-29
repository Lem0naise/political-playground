# UK districts

The UK uses the bundled Westminster constituency map in [src/data/districts.json](../src/data/districts.json). It is the largest district dataset in the app: 650 single-member districts across 4 nations and 12 regions. The setup screen offers **National vote share** and **First Past the Post** for the UK; district proportional is intentionally not offered.

## Sources and provenance

For a full source-to-map README covering downloads, licences, calibration maths, geometry processing and known caveats, see [docs/maps/uk-fptp.md](maps/uk-fptp.md). The summary below records the checked-in data and maintenance rules.

The `countries.UK.source` field records the source used for the checked-in data:

- **Source:** ONS Open Geography Portal, Westminster Parliamentary Constituencies July 2024 Boundaries UK BGC (Generalised Clipped).
- **URL:** the ArcGIS FeatureServer URL stored in `source.url`.
- **Licence:** Open Government Licence v3.0.
- **Results reference:** House of Commons Library / Wikipedia 2024 general election data, as noted in `source.note`.
- **Map kind:** `official`; the paths are simplified/projected SVG outlines of the official 2024 constituency boundaries for the game map, not legal boundary GIS data.

`scripts/data/uk-2024-results.json` is the checked-in 2024 calibration dataset: 650 constituency records with nation, source region code, winner code, turnout, total votes and party vote shares. Its metadata cites Wikipedia's 2024 general election results (CC BY-SA 4.0) and House of Commons Library briefing CBP-10009 (Open Parliament Licence v3.0). `scripts/calibrate-uk-districts.py` (Python 3.10+ with numpy/scipy) maps source labels (for example Conservative, Sinn Fein and alliance/unionist abbreviations) to engine party labels and fits the district bloc profiles to the 2024 shares. Keep that results file and the district names in the same constituency order/name set when recalibrating.

`scripts/build-district-data.py` builds the Belgium, Israel and Singapore entries. `scripts/build-uk-district-data.py` builds the UK entry from the ONS GeoJSON and the committed calibration reference. `scripts/data/uk-2024-matrix.json` stores the per-nation bloc support matrix used by calibration; `scripts/data/uk-2024-results.json` stores the 2024 reference results. Do not hand-edit the generated geometry or profiles in `districts.json`: change the model/results, rerun the scripts, and revalidate.

## Data shape

`countries.UK` has the usual `CountryDistricts` shape:

- `mapKind: "official"`, `source`, and `modes: ["national-pr", "district-fptp"]`.
- `districts`: 650 entries with a stable slug `id`, display `name`, population/electorate `weight`, `nation` (`England`, `Scotland`, `Wales`, or `Northern Ireland`), `region` (one of the 12 map groups), local `blocs` shares summing to 1, SVG `path`, and an SVG `label` point.
- `groups`: 12 regional groups, each listing the districts in that region. Group `seats` currently total 100, which is metadata for a possible future proportional mode and is **not** the FPTP seat total. In FPTP `totalSeats` is always `districts.length` = 650, one seat per district. If `district-pr` is ever enabled, recalibrate group seats to 650 and add the mode to `modes`.

`weight` is the relative electorate size (the UK weights sum to roughly 48.2 million). It is used to scale projected district vote totals for proportional aggregation; FPTP winners depend on vote shares, not raw totals. The country's simulated electorate is separate (`countries.json` `UK.pop`, currently 70,029 voters, with `scale` 1000 for display).

## Bloc calibration

UK voters are generated from the blocs in `public/data/countries.json` (`UK.blocs`). Each district stores its local mixture of those blocs. The dashboard validator enforces that every bloc key used by a district exists in the country definition and that district shares sum to 1.

The calibrator's `CONFIG` block is the contributor-facing source of truth for the UK-specific inputs: nation-specific allowed blocs and parties, source-label aliases, winner codes, region names, fixed prior weights, and the calibration lambda (default `0.001`). Its 17 blocs are the nine GB blocs (`middle_britons`, `well_off_centrists`, `traditionalist_seniors`, `left_behind_patriots`, `red_wall_working_class`, `urban_progressives`, `green_progressives`, `rural_traditionalists`, `labour_heartlands`), plus `scottish_nationalists` for Scotland, `welsh_nationalists` for Wales, and six Northern Ireland blocs (`unionist_hardliners`, `moderate_unionists`, `republican_left`, `social_democrats`, `cross_community_liberals`, `tuv_hardliners`). The calibration fits each district's bloc vote mix on the simplex to the observed 2024 shares with a small pull toward the fixed prior, converts that mix to electorate bloc shares, and derives country bloc weights as the electorate-weighted map average of the fitted profiles. The resulting model reproduces all 643 seats contested by modelled parties in the fitted target (with the 7 unmodelled Speaker/Independent seats allocated to the remaining parties, e.g. Labour 416 rather than 411 and Green/Alliance +1 each).

Important maintenance rules:

- Add or rename a bloc in `countries.json` and update the district profiles and `scripts/calibrate-uk-districts.py` together.
- Nation/region profiles are deliberately different (for example Scotland/Wales have nationalist blocs and Northern Ireland uses unionist/republican/centrist blocs). A district entry must only reference blocs present in `UK.blocs`; otherwise the projection silently ignores that share and results drift badly.
- Keep `nation` and `region` strings exact. Party scopes and the projection grouping compare them by exact string equality.
- Re-run `python3 scripts/calibrate-uk-districts.py` after result/profile changes, then validate the generated data and run the verification script.

## Scoped parties

`PartyPreset` and `Candidate` both accept an optional `scope?: string[]`. A scoped party contests a district only when at least one scope entry equals the district's `nation` or `region`. Parties without `scope` (or with an empty array) contest every district. This is how UK-wide parties and nation parties are represented; the calibration config's `allowed_parties` maps Scotland to the UK-wide parties plus SNP, Wales to the UK-wide parties plus Plaid Cymru, and Northern Ireland to Sinn Féin, DUP, Alliance, UUP, SDLP and TUV. Add those parties to `public/data/parties.json` with the matching `scope` (for example `["Scotland"]`, `["Wales"]`, `["Northern Ireland"]`) so the validator can verify the place names.

Scope is local to the country whose districts define those places, and presidential campaigns never use it:

- `sanitizePartyScope(scope, country, campaignType)` trims/dedupes scope entries, returns `undefined` for presidential campaigns, and keeps only entries matching a `nation`/`region` in that country's district config. If nothing matches, the party is treated as unscoped in that country. `hasApplicableScope` reports whether a candidate's scope affects districts in a given country/campaign context.
- Setup previews/start (`SET_PARTY_LIST`, `START_CAMPAIGN`), poll calculation (`reducerLogic.ts`), and save normalization (`saveManager.ts`) apply this sanitization. A UK roster mixed into France therefore contests nationwide instead of being zeroed out by French districts. Setup drafts keep their raw catalog scopes so switching campaign type/country can restore valid scopes; the party picker only displays a "Contests … only" label when the scope applies to the current country and campaign.
- `districtAllowsParty` and `conductPoll` also treat a scope matching none of the passed district config's places as unscoped, as a defensive fallback for unsanitized callers.
- Legacy saves with foreign scopes are repaired on load; valid UK scopes in UK parliamentary saves are preserved.

Scope must survive the full lifecycle:

- `createCandidate` copies `scope` from a `PartyPreset`; `setupPartyFromCandidate` copies it back for setup editing and saves.
- `SET_PARTY_LIST` passes `party.scope` to `createCandidate`; `START_CAMPAIGN` clones candidates and keeps scope.
- Saves retain candidate objects. When adding or normalising saved candidates, validate scope as an array of non-empty strings and apply `sanitizePartyScope` so foreign or presidential scopes are dropped. Older saves without `scope` are treated as unrestricted.
- Party lifecycle code (new parties, splits, breakaways, mergers, setup merges) should explicitly carry or combine parent scope; otherwise a regional party can unexpectedly become a nationwide party. New-party formation should assign an appropriate regional scope if it is meant to be regional-only.

In `gameEngine.ts`, `districtAllowsParty` builds a per-district allowed mask. Disallowed candidates are excluded from utility maximisation, turnout distance, and the softmax, so voters in that district choose among the parties actually standing there. If no candidate is allowed in a district, the engine falls back to allowing all candidates to avoid an empty ballot; keep scopes correct so this fallback is not relied on. Scopes that match no place in the passed country's district config (for example UK party scopes in France) are ignored defensively, and presidential campaigns never use districts or pass a district config to `conductPoll`.

## Projection and seat allocation

The FPTP simulation is in `conductPoll` (`src/lib/gameEngine.ts`) and `allocateDistrictSeats` (`src/lib/electoralSystems.ts`):

1. `generateVotingData` assigns each simulated voter to a bloc. `assignVoterDistricts` assigns voters to districts conditioned on their bloc and district weights, preserving each district's intended local bloc mixture in aggregate while keeping the national polling model.
2. `conductPoll` votes each voter with the district's allowed-candidate mask, then groups voters by their allowed set (which effectively separates nations/scopes). It records, per allowed-set group and bloc, member counts and vote counts.
3. For each district, projected vote support for each candidate is the sum over local blocs of `local_bloc_share * group_votes[bloc][candidate] / group_members[bloc]`. If a group has no members for a bloc, it falls back to the nationwide total for that bloc. Votes are scaled by `district.weight` for proportional tallies. Because projection uses group-level per-bloc intentions times local bloc composition, tiny districts still get stable local results without relying on a handful of sampled voters.
4. In FPTP, `allocateDistrictSeats` applies the tactical squeeze to each district's raw votes: third-place and lower parties below the second-place share by more than `TACTICAL_GAP_FLOOR` lose support to the top two, then the highest candidate wins the single seat. `totalSeats` is 650.
5. In district PR (not currently offered for the UK), votes are summed per group/district and Sainte-Laguë or D’Hondt highest averages allocate each group's seats, applying an optional group threshold where configured. Belgium and Singapore use this with no threshold; Israel uses one nationwide D’Hondt/Bader–Ofer group with a 3.25% threshold. See [docs/maps/israel.md](maps/israel.md).

Projected votes are filtered to the district's allowed candidate set. The current calibration is at nation scope; if a future scenario introduces sub-nation regional parties, group support by the exact scope signature and verify the fallback path remains renormalised.

## Verification

Run from `playground/`:

```bash
npm run validate:data
node scripts/verify-uk-districts.mjs
node scripts/verify-uk-districts.mjs --runs 5
python3 scripts/calibrate-uk-districts.py --output /tmp/uk-calibration.json
python3 scripts/build-uk-district-data.py --calibration /tmp/uk-calibration.json --output /tmp/districts-uk.json
npm run typecheck
npm run build
```

`npm run validate:data` validates district shape, bloc references/sums, group coverage, `modes` (non-empty, valid values, includes `national-pr`, no duplicates), optional district `nation`/`region` strings, and party `scope` shape/known place names.

`scripts/verify-uk-districts.mjs` is a standalone Node script (not part of `npm run build`). It bundles a small TypeScript harness with the project's local `esbuild`, runs a UK FPTP simulation against the bundled data, prints per-run and mean seat totals with a 2024 seat comparison for the bundled roster, and asserts that total seats are exactly 650 and every party's seat count is non-negative and sums to 650. It also warns if UK districts reference unknown country blocs.

In-game manual checks:

- Start a UK campaign in both National vote share and First Past the Post. Confirm the setup map preview, 650 districts and 650 total seats.
- Open district results and click/keyboard through districts; verify the detail panel shows nation/region, local bloc mix, tactical squeeze and FPTP winners.
- Check the dot parliament shows 650 seats (not 100 vote-share dots), and that coalition/majority logic uses seats in district mode.
- Save and reload mid-campaign; `voterDistricts` must survive. Older saves without `voterDistricts` should recreate assignments on the next district-mode poll.
- If scoped parties are present, verify they appear only in allowed districts, are absent from other district ballots, and still have the right scope after setup editing, save/reload, and party splits/mergers.

## Limitations

- FPTP projection is an ecological bloc model: it does not model individual constituency candidates, local campaigning, independent MPs, by-elections, or party-specific regional strength beyond the local bloc mix and nation-level group vote intentions. The 2024 calibration is a baseline fit, not a guarantee that every simulated election matches the 2024 seat totals after tactical squeeze, mood shifts or campaign events.
- If a country roster contains only UK-wide parties, every party contests Northern Ireland/Scotland/Wales and can win seats where no regional party stands; the calibration assumes the nation-scoped parties listed in `allowed_parties` are present in the roster. Independents and the Speaker are not modelled.
- UK group seats sum to 100 and are not used by FPTP; only `districts.length` determines the 650-seat chamber. Do not enable `district-pr` without recalibrating groups.
- There is no automated browser test deck for the district UI. Use the manual checklist and the two commands above.
