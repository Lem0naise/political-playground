# Party Life Cycle: Issue-Based Splits and Country-Specific Names

**Status:** implemented in 4.5.0.
**Scope:** party splits, breakaways, new-party formation, mergers, and every generated party name.

---

## What was wrong

Measured on the 4.4 build before this change (60 campaigns × 52 weeks):

- **Names were generic and collided.** Splinters came from a local list of ideology adjectives and seven suffixes (`gameEngine.generateSplinterName`), independent of country and parent. A full split could produce the same name twice — e.g. `Pirate for Change` and `Pirate for Change (2)` — because the second splinter only avoided names used by *other* parties. `ANO 2011` produced a core word of `2011`, and "Democratic Democratic Party" was reachable.
- **Splits were not about anything.** Wing values got ±15 (breakaway) / ±20 (full split) random noise on all seven axes, so the two halves were incoherent; headlines named the leaders but never an issue. The decline test used a single week's change, and `pollingHistory` was passed but never read.
- **New parties never formed.** The trigger required a bloc turnout below 0.40, but measured bloc turnout is p5 0.61 / median 0.83, so the branch fired in 0.1 % of bloc-weeks. Rates: **0.00 per campaign**.
- **Mergers never fired.** `calculateIdeologySimilarity` compared named axis fields (`party1.prog_cons`, …), but `createCandidate` stores ideology only in `Candidate.vals`; every live pair therefore scored 0 % similarity against a 0.92 threshold. Rates: **0.00 per campaign**. The merger naming that *would* have run had a second bug: `checkForPartyMerger` used `names[0]` from `generateMergedPartyNames`, which returns `[party1, party2, …generated]`, so it always kept party 1's name.
- **Dead template pools.** `PARTY_SPLIT_TEMPLATES`, `PARTY_BREAKAWAY_TEMPLATES` and `PARTY_MERGER_TEMPLATES` existed in `newsTemplates.ts` with no importers; the live copy was inline in `gameEngine`.

## Design

### 1. A country lexicon deck — `public/data/party_names.json`

```json
{ "schemaVersion": 1,
  "generic":     { "modifiers": [...], "nouns": [...], "themes": [...], "legacy": [...] },
  "countries": { "CZECHIA": { "modifiers": ["Civic", "Social Democratic", "Agrarian", "Hussite", "Moravian", "Silesian"],
                              "nouns": ["Party", "Movement", "Alliance", "Union", "Initiative", "Forum"],
                              "themes": ["Justice", "Freedom", "Family", "Order"],
                              "legacy": ["Civic Forum", "National Social"] } } }
```

- **All 54 countries** get an entry, including the four without party lists (`SAUDI ARABIA`, `NORTH KOREA`, `SOVIET UNION 1925/1991`, `ROMAN EMPIRE 117 AD`, `AIRSTRIP ONE`, `KRESIMIRIA`, `YUGOSLAVIA 1990`, `SORDLAND`, `EU`), so a new movement in an anachronistic country reads accordingly ("Senatorial", "Legionary", "Populares").
- **English-rendered register**, matching the game's news voice and its party lists (`Civic Democratic Party`, `Alternative for Germany`, `Indian National Congress`). Native-language names already in `parties.json` are untouched; only generated names use the lexicon.
- **Places are not duplicated**: `partyNames.placePool` reads the existing `event_variables` region/city banks for that country, with prefix and phrase forms separated so "North Green Union" and "Movement for the Midlands" both work while "the Midlands Party" is never generated.
- **Themes** support the "{A} and {B}" construction common in party names ("Justice and Development", "Solidarity and Family"), drawn from distinct entries so "Country and" cannot appear.

`src/lib/partyNames.ts` loads the deck like `eventDeck.ts` (module-level cache, fetched on `GameProvider` mount, never in state or saves) and exposes `resolvePartyNameLexicon`, `wingLabel`, `issueLabel`, `compose…` helpers, `pickUniqueName`, and `generateDistinctColour`.

### 2. Splits are about a named issue

`chooseFractureAxis` selects the axis in this order:

1. **The leader's recent move** (`candidate.ideologyDrift`) — the rebels are the wing that objected to it;
2. **A schism inside the party's own voters** — the axis on which its supporting blocs (from `blocStats` + `countryData.blocs`) differ most, with the rebels siding with the strongest bloc;
3. **The party's defining axis** — the rebels take the opposite pole;
4. Otherwise the first axis with room to move.

`planSplitWings` then places the rebel wing at `+direction × (12–24)` and the mantle wing the other way (`×0.4`, widened when needed), on that axis only; other axes move ±5. It guarantees **≥15 points of separation after rounding** and returns `null` if the party is too close to a ±100 wall, in which case the split tries the next axis rather than producing two near-identical parties.

Wing labels are fixed per axis and direction (`prog_cons` Progressive/Traditional, `nat_glob` Sovereign/Open, `env_eco` Green/Growth, `soc_cap` Social/Free-Market, `pac_mil` Peace/Defence, `auth_ana` Liberty/Order, `rel_sec` Faith/Secular), and each maps to a plain-language issue ("Europe and immigration", "energy and the environment", …) used in the headline.

Split shares are now taken from **this poll's result** (`currentResults`) rather than last week's stored percentage, so the parent's share is conserved exactly.

### 3. Names

- Full split: a **mantle** name keeps the parent's identity (`parent core + local noun`, e.g. "Civic Democratic Alliance") and a **rebel** name takes the wing label, optionally with a place ("Reform Alliance", "Silesian Reform Front", "Alliance for the Midlands"). The parent's exact name is never reused.
- Breakaway: wing label + local noun/place ("Union for Berlin", "Warsaw Reform Movement").
- New party: dominant-axis wing label or a local modifier, country noun, 30 % place-based, plus the theme-pair and legacy-name strategies.
- Every composition is de-duplicated (no "Civic Civic", no "Party Party"), capped at 36 characters at a word boundary, and retried up to eight times before a numeric suffix.

### 4. New parties actually form

The trigger is now **representation**, not just turnout: a bloc is an eligible host when its leading party is under `NEW_PARTY_MAX_LEADING_SHARE` (24 %) **or** turnout is under `NEW_PARTY_MIN_TURNOUT` (0.55). Weekly chance remains `0.03 + weight × 0.05`. Values are the bloc centre ±`NEW_PARTY_VALUE_NOISE` (12, previously ±50 — the old noise swamped the bloc), the colour is chosen to be distinct from every existing party, and a name collision retries instead of silently aborting the spawn.

### 5. Mergers repaired

`calculateIdeologySimilarity` now reads named fields **or** the `vals` tuple (`axisValues`), so live candidates score correctly; similarity, threshold and chance are unchanged, and mergers appear at ~0.1 per campaign. Naming picks a generated blend 60 % of the time and the larger party's name 40 % of the time, and when a name is kept the copy uses dedicated absorption templates ("SPD absorbs Progressive Movement without a rebrand") instead of "absorbs X to create X".

### 6. Copy consolidation

The three dead pools in `newsTemplates.ts` are now live, extended with `{issue}`/`{wing}` tokens and paired with reaction pools; new-party and merger-absorption pools were added. The inline arrays in `gameEngine` were deleted.

## Measured result (40 campaigns × 52 weeks, 6 countries)

| | before | after |
|---|---|---|
| Full splits | 0.37 / campaign | 0.40–0.53 |
| Breakaways | not separately measured | 0.35–0.47 |
| New parties | **0.00** | 0.53–1.20 |
| Mergers | **0.00** | 0.10–0.17 |
| Live parties at election day | 6 | median 6, max 8 |
| Name collisions / "(2)" suffixes | frequent | none |
| Wings split over one named issue | never | always (≥15 on one axis, ≤12 elsewhere) |

8,640 generated names were checked across all 54 lexicons: no empty names, no name over 36 characters, no unresolved tokens, no doubled words, and the two halves of a split never share a name.

## Validation and verification

- `scripts/validate-data.mjs` checks the deck: `schemaVersion`, a generic pool, an entry for **every** `countries.json` key and no unknown keys, per-entry minimums (5 modifiers / 4 nouns / 3 themes), 2–28 character words, no braces, no duplicates. `npm run validate:data -- --names` prints the vocabulary per country.
- The implementation was verified with a headless esbuild harness (not committed, as with 4.3/4.4): name-generation sweep over all countries, and 40 full campaigns asserting wing separation, share conservation, unique names, issue-bearing headlines, nascent penalties (1500 split / 12000 breakaway / 20000 formation), and party-count stability.
- A direct merger harness stubs `Math.random` to reach the 1.5 % roll and exercises the naming path (`Civic Liberal Union`, `United Civic Party`, name-retention).

## Open items

- **Merger frequency is still low** (~0.1/campaign). The 0.92 similarity threshold is very strict for a party system whose positions now diverge faster (4.4's adaptation). Lowering it to ~0.86 with a smaller weekly chance would make mergers as visible as splits; that is a balance decision, not part of this fix.
- **Register**: generated names are English-rendered. A native-language mode would be a data-only addition (`party_names.json` could gain native pools plus connector words), but mixed-language composition needs grammar per language.
- **Name reuse across terms**: a dissolved party's name can be generated again later in a run. That is realistic and currently allowed; a `recentNames` ring in `GameState` would prevent it if desired.
