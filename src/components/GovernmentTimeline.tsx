import { campaignDate, campaignWeekAt, WEEKS_PER_CAMPAIGN_YEAR } from '@/lib/campaignCalendar';
import type { GameState, GovernmentTenure } from '@/types/game';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import { getElectionWeek } from '@/lib/snapElection';
import { formatCabinetPosition, getHeadOfGovernmentTitle } from '@/lib/officeTitles';

const duration = (weeks: number) => {
  const years = Math.floor(weeks / WEEKS_PER_CAMPAIGN_YEAR);
  const remainder = weeks % WEEKS_PER_CAMPAIGN_YEAR;
  return [years > 0 ? `${years} ${years === 1 ? 'year' : 'years'}` : '', remainder || !years
    ? `${remainder} ${remainder === 1 ? 'week' : 'weeks'}` : ''].filter(Boolean).join(' ');
};

export default function GovernmentTimeline({ state }: { state: GameState }) {
  const tenures = state.governmentTenures ?? [];
  const headTitle = getHeadOfGovernmentTitle(state.countryData);
  const deputyTitle = formatCabinetPosition('Deputy Prime Minister', headTitle);
  const currentTerm = state.campaignTerm ?? 1;
  const completedWeeks = state.completedCampaignWeeks ?? 0;
  const currentWeek = campaignWeekAt(completedWeeks, state.currentPoll);
  let previousStart = campaignWeekAt(completedWeeks, 1);
  const termStarts = new Map([[currentTerm, previousStart]]);
  [...(state.pastPollingTerms ?? [])].reverse().forEach(({ polls, term, startWeek }, index) => {
    previousStart = startWeek ?? previousStart - (polls.at(-1)?.week ?? 0);
    if (previousStart > 0) termStarts.set(term ?? currentTerm - index - 1, previousStart);
  });
  for (const entry of tenures) {
    if (entry.termStartWeek !== undefined) termStarts.set(entry.term, entry.termStartWeek);
  }
  const electionDates = new Map<number, number | undefined>();
  for (const [term, start] of termStarts) {
    if (term > 1 && start > 1) electionDates.set(term - 1, start - 1);
  }
  if (state.currentPoll >= getElectionWeek(state)) electionDates.set(currentTerm, currentWeek);
  for (const entry of tenures) {
    if (entry.term < currentTerm && !electionDates.has(entry.term)) electionDates.set(entry.term, undefined);
  }
  const termStart = (entry: GovernmentTenure) => entry.termStartWeek ?? termStarts.get(entry.term);
  const entryDate = (entry: GovernmentTenure) => campaignDate(Math.max(entry.week, termStart(entry) ?? 1));
  const weeksInOffice = (entry: GovernmentTenure, index: number) =>
    Math.max(0, (tenures[index + 1]?.week ?? currentWeek) - entry.week);

  const liveColours = new Map(state.candidates.map(candidate => [candidate.party, candidate.colour]));
  const holderKey = (name: string) => name.trim().replace(/\s+/g, ' ').normalize('NFC').toLowerCase();
  const holders = new Map<string, { name: string; parties: Map<string, string | undefined>; first: GovernmentTenure; terms: Set<number>; weeks: number }>();
  tenures.forEach((entry, index) => {
    const leader = entry.head;
    if (!leader) return;
    const key = holderKey(leader.name);
    const record = holders.get(key) ?? {
      name: leader.name, parties: new Map(), first: entry, terms: new Set<number>(), weeks: 0,
    };
    record.parties.set(leader.party, entry.partyColours?.[leader.party] ?? record.parties.get(leader.party));
    record.terms.add(entry.term);
    record.weeks += weeksInOffice(entry, index);
    holders.set(key, record);
  });
  const administrations: { entry: GovernmentTenure; index: number }[][] = [];
  tenures.forEach((entry, index) => {
    const group = administrations.at(-1);
    const previous = group?.at(-1)?.entry;
    if (group && entry.head && previous?.head && holderKey(previous.head.name) === holderKey(entry.head.name)
      && previous.caretaker === entry.caretaker) {
      group.push({ entry, index });
    } else {
      administrations.push([{ entry, index }]);
    }
  });
  const rankedHolders = [...holders.entries()].sort(([, first], [, second]) =>
    second.weeks - first.weeks || first.name.localeCompare(second.name));

  if (!tenures.length && !electionDates.size) return <p className="mt-4 text-slate-300">No governments recorded yet.</p>;

  const elections = Array.from(electionDates, ([term, week]) => ({ type: 'election' as const, term, week }));
  const insideAdministration = (term: number, group: typeof administrations[number]) =>
    group[0].entry.term <= term && term < group.at(-1)!.entry.term;
  const timeline = [
    ...[...administrations].reverse().map(group => ({ type: 'government' as const, term: group.at(-1)!.entry.term, group })),
    ...elections.filter(election => !administrations.some(group => insideAdministration(election.term, group))),
  ].sort((a, b) => b.term - a.term || Number(b.type === 'election') - Number(a.type === 'election'));

  function electionDivider({ term, week }: typeof elections[number]) {
    return (
      <li key={`election:${term}`} className="flex items-center gap-3 py-2 text-xs font-semibold text-amber-200">
        <span aria-hidden="true" className="h-px flex-1 bg-amber-400/30" />
        <span>Election{week !== undefined && ` · ${campaignDate(week)}`}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-amber-400/30" />
      </li>
    );
  }

  function dot(colour?: string, large = false) {
    return <span aria-hidden="true"
      className={`inline-block shrink-0 rounded-full ring-1 ring-inset ring-white/30 ${large ? 'size-4' : 'size-2.5'}`}
      style={{ backgroundColor: colour ?? '#94a3b8' }} />;
  }

  return (
    <section className="mt-5 max-w-3xl" aria-label="Government timeline">
      <ol className="space-y-2">
        {timeline.map(item => {
          if (item.type === 'election') return electionDivider(item);
          const { group } = item;
          const { entry, index } = group.at(-1)!;
          const current = index === tenures.length - 1;
          const lead = entry.head?.party ?? entry.parties[0];
          const heading = entry.head?.name ?? (entry.caretaker ? 'Caretaker administration' : lead ?? 'Government');
          const weeks = group.reduce((total, record) => total + weeksInOffice(record.entry, record.index), 0);
          const cabinetTimeline = [
            ...[...group].reverse().map(record => ({ type: 'cabinet' as const, term: record.entry.term, ...record })),
            ...elections.filter(election => insideAdministration(election.term, group)),
          ].sort((a, b) => b.term - a.term || Number(b.type === 'election') - Number(a.type === 'election'));
          return <li key={group[0].index} className="relative ml-2 border-l border-slate-700 pb-3 pl-5">
            <span className="absolute -left-2 top-1">{dot(lead ? entry.partyColours?.[lead] ?? liveColours.get(lead) : undefined, true)}</span>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="font-semibold text-slate-100">{heading}{entry.head && <span className="ml-2 text-sm font-normal text-slate-400">{lead}</span>}</h3>
              <p className="text-xs text-slate-400">{current && <span className="mr-2 text-amber-200">Current</span>}{duration(weeks)}</p>
            </div>
            <ol className={group.length > 1 ? 'ml-1 mt-2 border-l border-slate-600 pl-3' : 'mt-2'}>
              {cabinetTimeline.map(item => {
                if (item.type === 'election') return electionDivider(item);
                const { entry: cabinet, index: cabinetIndex } = item;
                return <li key={cabinetIndex}>
                  <details className="group rounded hover:bg-slate-800/50">
                    <summary className="cursor-pointer py-2 text-sm text-slate-200">
                      <span className="block text-xs text-slate-400">From {entryDate(cabinet)} · {duration(weeksInOffice(cabinet, cabinetIndex))}</span>
                      {cabinet.deputy && <span className="block text-xs text-slate-400">{deputyTitle} · {cabinet.deputy.name}</span>}
                    </summary>
                    <div className="pb-3 pl-3 text-sm">
                      {cabinet.parties.length ? <ul className="space-y-1.5">
                        {cabinet.parties.map(party => <li key={party} className="flex items-center gap-2">
                          {dot(cabinet.partyColours?.[party] ?? liveColours.get(party))}{party}
                        </li>)}
                      </ul> : <p>No governing parties recorded.</p>}
                      {cabinet.ideology && <div className="mt-2">
                        <p className="text-xs text-slate-400">{cabinet.parties.length > 1 ? 'Coalition ideology' : 'Government ideology'}</p>
                        {getIdeologyProfile(cabinet.ideology, 'inline')}
                      </div>}
                    </div>
                  </details>
                </li>;
              })}
            </ol>
          </li>;
        })}
      </ol>
      <details className="mt-5 border-t border-slate-700 pt-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-200">Time in office as {headTitle}</summary>
        {rankedHolders.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1 text-left text-xs sm:text-sm">
              <thead className="text-slate-300"><tr>
                <th scope="col" className="px-2">{headTitle}</th>
                <th scope="col" className="px-2">Party</th>
                <th scope="col" className="whitespace-nowrap px-2">First took office</th>
                <th scope="col" className="whitespace-nowrap px-2 text-right">Time in office</th>
                <th scope="col" className="whitespace-nowrap px-2 text-right" title="Distinct terms served in">Terms</th>
              </tr></thead>
              <tbody>
                {rankedHolders.map(([key, holder]) => <tr key={key} className="bg-slate-700/25">
                  <th scope="row" className="px-2 py-2">{holder.name}</th>
                  <td className="px-2 py-2">
                    {[...holder.parties].map(([party, colour]) => <span key={party} className="flex items-center gap-1.5">
                      {dot(colour ?? liveColours.get(party))}{party}
                    </span>)}
                  </td>
                  <td className="whitespace-nowrap px-2">{entryDate(holder.first)}</td>
                  <td className="whitespace-nowrap px-2 text-right">{duration(holder.weeks)}</td>
                  <td className="px-2 text-right">{holder.terms.size}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-2 text-sm text-slate-400">No officeholders recorded.</p>}
      </details>
    </section>
  );
}
