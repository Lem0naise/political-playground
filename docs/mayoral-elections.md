# Mayoral elections

Belgium has five playable mayoralties. Each contest uses the national poll and one voter bloc as a proxy for local support. A country enables the mechanic by supplying contest records in [localElections.json](../src/data/localElections.json). Adding a city to the news or story geography alone gives it coverage without putting a mayoralty on the calendar.

## Add a city or country

1. Use the scenario key from [countries.json](../public/data/countries.json), including any period in the key. Choose a playable scenario with voter blocs. Pick an existing bloc that fits the local contest in the simulation. The bloc is a proxy and may be nationally distributed.
2. Add the city’s display name to `countrySpecific[scenario].city` in [event_variables.json](../public/data/event_variables.json). Add a record to [places.json](../src/data/places.json) with a stable lowercase ID, the same city name, and appropriate tags. Supply a region from that scenario’s region bank when you can link the two accurately. `places.json` can optionally associate a place with blocs for national party launch stories. The mayoral contest chooses its own `blocId`.
3. Add the following fields under the same scenario key in [localElections.json](../src/data/localElections.json).

| Field | What to supply |
| --- | --- |
| `id`, `name` | The same ID and display name used in the place record. Keep the ID stable after release because saves refer to it. |
| `title`, `blocId` | The local title of the office and an existing bloc ID from the scenario. |
| `issue`, `pledge`, `context` | A short issue phrase for the headline, an action the player could plausibly take, and a sentence or two explaining the local stakes and competing interests. |
| `nominees` | At least six distinct full names suited to the city. These are fictional local candidates and use their own list. |

4. Run `npm run validate:data`, typecheck and build. Start a 52-week campaign and advance until a race opens. The first race normally opens in weeks 9–13. The [Belgium data](../src/data/localElections.json) has examples of transport, housing, port and industrial issues.

Adding municipalities gives the scheduler more places to rotate through. The current pace is roughly two races every 52 playable weeks. Adding a country needs no additional UI. If a setting has a different method of choosing its municipal executive, write the scenario around an office the player can plausibly contest before changing the shared ballot model.

## How a race works

- [The scheduler and count](../src/lib/localElections.ts) use absolute campaign weeks. It seeds the initial mayor register on the first poll, opens one race at a time and favours cities with the oldest recorded election. The ballot is scheduled three polls after the opening. The next race opens 22–24 weeks after the count. Established terms of eight weeks or longer avoid opening a race in the final three national polling weeks.
- The player can nominate their slate or endorse a rival on the opening week. A nominated slate can take one campaign action in the following weeks. Inaction leaves the party on the ballot without a campaign bonus. [The panel](../src/components/LocalElectionsPanel.tsx) displays the race, local results and mayor register. There is no extra decision modal.
- The local electorate is modelled as 40% national party support and 60% support from the selected bloc, both measured among voters who cast ballots. The ballot includes the three leading local parties, the player, a live incumbent’s party if needed, and a civic list. The count uses bounded variation keyed to the campaign seed and the race. It removes party nominees whose live identity no longer matches.
- The count runs **after** the national ballot. Taking part can change national standing modestly based on performance relative to the opening estimate or a successful endorsement. That change can affect later polls. Local results generate ordinary news cards and update the mayor register.
- Coalition negotiations stop the national poll clock. The final national poll, a scheduled snap election and caretaker status pause a live race by moving its due week forward as the campaign clock advances. The race and its decisions carry over into the next national term. If a snap election interrupts the opening week, nomination and endorsement are available when the race resumes.

Keep tuning in `localElections.ts`. The city records supply context and a bloc anchor. The schedule, ballot and standing rules are shared so adding a city does not silently increase the simulation’s cadence or change the national balance.

## Save and transition checks

[Local election types](../src/types/localElections.ts) define the persisted seed, next race week, live race, current mayors and last 40 completed contests. Historical results keep the nominee names and colours recorded at the count. The [save loader](../src/lib/saveManager.ts) validates city and nominee IDs and drops stale or malformed races. Saves that predate mayoralties initialize the register on the next poll. An existing register may show a newly added city without a mayor until its first contest. Removing or renaming a city ID makes its old records unavailable on import unless you add a migration.

[Party continuity](../src/lib/partyContinuity.ts) remaps live nominations and mayors during player party transitions and keeps one slate when two nominees now represent the same merged party. If the remap invalidates an endorsement, it is cleared. Keep historical standings out of that remap. For an AI party that vanishes, the local count drops the stale nominee and retains the civic slate.

Before changing the scheduler, count or save shape, check these paths in a development campaign.

- Ignore a race, nominate and campaign, then try an endorsement in another race. Check that controls close after the relevant window, the count produces one winner, and shares total about 100%.
- Export or reload a save during an active race. Check that the ballot, prior choice and vote date persist. Carry a race through a snap election and a new term.
- While a race is active, use **Campaign debug** to try a party split or merger. Check the ballot, mayor register and historical result before and after the transition. The debug actions modify the active save, so use a test campaign.
- Advance a campaign in a country with no contest records and check that the mayoral panel stays hidden.
