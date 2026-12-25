# District elections

Belgium, France, Israel, Singapore and the United Kingdom can use district elections in addition to the default national vote-share campaign. The setup screen offers whichever modes are listed in that country's `modes` array in [districts.json](../src/data/districts.json). The UK offers national vote share and **First Past the Post** across 650 constituencies; France offers national vote share and **First Past the Post** across 577 Assemblée nationale constituencies (including overseas and Français établis hors de France); the other three countries offer First Past the Post and district proportional as well. See [UK districts](uk-districts.md) and [France FPTP map](maps/france.md) for the UK and France data pipelines and calibration.

## Data model

[districts.json](../src/data/districts.json) is bundled with the app and validated by [validate-data.mjs](../scripts/validate-data.mjs). It is never fetched at runtime. Each country entry contains:

- `mapKind` and `source`: provenance shown in the setup preview and docs. The UK map is `official` (ONS Westminster constituency boundaries); France is `official` (data.gouv.fr constituency contour polygons plus schematic inset tiles for 18 constituencies without polygons in the contour file); Belgium, Israel and Singapore are administrative boundaries (`admin`), not legal electoral constituencies.
- `districts`: stable district IDs, display names, approximate population weights, a local `blocs` distribution summing to 1, a pre-projected SVG `path`, and a label point.
- `groups`: seat groups used by district proportional. Belgium and Israel use each district as its own group; Singapore groups its 55 planning areas into five regions, each with a proportional seat allocation.

### Bloc affinity

Districts are not random partitions of the electorate. Each district stores its own share of the country's existing blocs (for example Flanders and Wallonia have very different mixtures in Belgium, while Singapore's planning areas vary between PAP-leaning heartlands and stronger opposition areas). At campaign start, [assignVoterDistricts](../src/lib/gameEngine.ts) assigns each voter to a district conditioned on their bloc, so the national polling model is preserved while local electorates differ substantially. `VOTER_DISTRICTS` lives in engine memory alongside bloc IDs and is persisted in saves for exact continuation.

## Simulation and seat allocation

- `conductPoll` projects district votes from each district's bloc composition and the current per-bloc vote intentions, grouped by each district's eligible-party scope. This avoids tiny simulated samples per district while keeping local results responsive to national mood, events and campaigning.
- [electoralSystems.ts](../src/lib/electoralSystems.ts) is a pure seat-allocation module. FPTP applies the tactical squeeze adapted from Electland (`TACTICAL_GAP_FLOOR = 5`, `TACTICAL_GAP_SCALE = 15`, `TACTICAL_LOSS_RATE = 0.15`): third-place and lower parties lose support to the top two based on their distance from second place. District PR uses Sainte-Laguë highest averages per group with no threshold. France's real two-round runoff and alliances are approximated by calibrating to a two-round `effectiveShares` reference before the single-round FPTP allocation; see [France FPTP map](maps/france.md) for fit and seat comparison.
- Every poll attaches projected `seats` to the poll result and stores `districtResults` on the game state. Majority checks, coalition bargaining, cabinet allocation, confidence and government formation use shared mandate helpers: vote share for national campaigns, seat share for district modes.
- The final election map is interactive: selecting a district on the SVG map or in the district list opens its full vote breakdown, including raw-to-squeezed tactical changes, local bloc composition and regional PR seat allocation.
- Existing saves default to national vote share. `SAVE_VERSION` is 4.3; `voterDistricts` is optional in older engine state and is recreated on the next poll if missing.

## Map pipeline and sources

Detailed country READMEs live in [docs/maps/README.md](maps/README.md): [UK FPTP map](maps/uk-fptp.md), [France FPTP map](maps/france.md), [Belgium](maps/belgium.md) and [Singapore](maps/singapore.md). They document exactly which boundaries, weights, bloc profiles and seat tables came from external sources versus hand-curated constants, plus safe regeneration steps.

[build-district-data.py](../scripts/build-district-data.py) is a one-time contributor script (not run in CI). It downloads simplified geoBoundaries boundaries, projects and compacts them into SVG paths, and combines them with the curated population weights and bloc profiles in the script. Output is committed as `src/data/districts.json`.

> **Regeneration note:** `build-district-data.py` updates Belgium, Israel and Singapore inside `src/data/districts.json` and preserves other country entries such as the UK and France; it does still regenerate all three of its own entries, so back up the file and diff the result. The UK and France builders merge only their own country entries. See the [map READMEs](maps/README.md) for details.

Current sources (see the `source` field in the data file for exact API URLs and licences):

- **France:** data.gouv.fr `Contours géographiques des circonscriptions législatives` (`p10`, 559 real polygons) + 18 schematic inset tiles for small overseas collectivities and Français établis hors de France; results reference Ministry of the Interior 2024 legislative election (both rounds and candidate affiliations) via data.gouv.fr. See [maps/france.md](maps/france.md).
- **Belgium:** geoBoundaries `BEL-ADM2` (11 provinces/Brussels), Statistics Belgium via geoBoundaries.
- **Israel:** geoBoundaries `ISR-ADM2` (15 subdistricts), geoBoundaries/Wikimedia Commons.
- **Singapore:** geoBoundaries `SGP-ADM2` planning areas grouped by `SGP-ADM1` regions, Urban Redevelopment Authority via geoBoundaries.

Regenerate with `python3 scripts/build-district-data.py`. Update the curated weights and bloc profiles in that script for new data; do not hand-edit the generated JSON. Add new countries by updating the script, the validator will check district IDs, paths, weights, bloc IDs and group coverage.

## Verification checklist

- Start a campaign in each of Belgium, Israel and Singapore under all three systems. Check the setup map preview, district count and seat totals.
- For FPTP, verify a district's details show squeezed third parties and that tactical races are flagged. Check a party with a seat majority but less than 50% of votes can govern alone, and a party with >50% of votes but no seat majority enters coalition talks.
- For district proportional, check each region's seat allocation sums to its configured seats and total seats match the summary.
- Continue into a new term, call a snap election, export/import a save at the final results screen, and resume from a mid-campaign checkpoint. Voter districts and the chosen electoral system must survive.
- Check the map tooltips, clicking/keyboard selection of a district updates the breakdown panel, the dot parliament graph view shows one dot per seat, and the mobile layout holds together.
