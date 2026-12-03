import type { GameState, GovernmentTenure } from '@/types/game';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import { formatCabinetPosition, getHeadOfGovernmentTitle } from '@/lib/officeTitles';

const duration = (weeks: number) => {
  const years = Math.floor(weeks / 52);
  const remainder = weeks % 52;
  return [years > 0 ? `${years} ${years === 1 ? 'year' : 'years'}` : '', remainder || !years
    ? `${remainder} ${remainder === 1 ? 'week' : 'weeks'}` : ''].filter(Boolean).join(' ');
};

export default function GovernmentTimeline({ state }: { state: GameState }) {
  const tenures = state.governmentTenures ?? [];
  const headTitle = getHeadOfGovernmentTitle(state.countryData);
  const deputyTitle = formatCabinetPosition('Deputy Prime Minister', headTitle);
  const currentWeek = (state.completedCampaignWeeks ?? 0) + state.currentPoll;
  const weeksInOffice = (entry: GovernmentTenure, index: number) =>
    Math.max(0, (tenures[index + 1]?.week ?? currentWeek) - entry.week);

  const liveColours = new Map(state.candidates.map(candidate => [candidate.party, candidate.colour]));
  const holders = new Map<string, { name: string; party: string; colour?: string; terms: Set<number>; weeks: number }>();
  tenures.forEach((entry, index) => {
    const leader = entry.head;
    if (!leader) return;
    const key = JSON.stringify([leader.name, leader.party]);
    const record = holders.get(key) ?? {
      ...leader, terms: new Set<number>(), weeks: 0,
    };
    record.colour = entry.partyColours?.[leader.party] ?? record.colour;
    record.terms.add(entry.term);
    record.weeks += weeksInOffice(entry, index);
    holders.set(key, record);
  });
  const administrations: { entry: GovernmentTenure; index: number }[][] = [];
  tenures.forEach((entry, index) => {
    const group = administrations.at(-1);
    const previous = group?.at(-1)?.entry;
    if (group && entry.head && previous?.head?.name === entry.head.name
      && previous.head.party === entry.head.party && previous.caretaker === entry.caretaker) {
      group.push({ entry, index });
    } else {
      administrations.push([{ entry, index }]);
    }
  });
  const rankedHolders = [...holders.entries()].sort(([, first], [, second]) =>
    second.weeks - first.weeks || first.name.localeCompare(second.name) || first.party.localeCompare(second.party));

  if (!tenures.length) return <p className="mt-4 text-slate-300">No governments recorded yet.</p>;

  function dot(colour?: string, large = false) {
    return <span aria-hidden="true"
      className={`inline-block shrink-0 rounded-full ring-1 ring-inset ring-white/30 ${large ? 'size-4' : 'size-2.5'}`}
      style={{ backgroundColor: colour ?? '#94a3b8' }} />;
  }

  return (
    <section className="mt-5 max-w-3xl" aria-label="Government timeline">
      <ol className="space-y-2">
        {[...administrations].reverse().map(group => {
          const { entry, index } = group.at(-1)!;
          const current = index === tenures.length - 1;
          const lead = entry.head?.party ?? entry.parties[0];
          const heading = entry.head?.name ?? (entry.caretaker ? 'Caretaker administration' : lead ?? 'Government');
          const weeks = group.reduce((total, record) => total + weeksInOffice(record.entry, record.index), 0);
          return <li key={group[0].index} className="relative ml-2 border-l border-slate-700 pb-3 pl-5">
            <span className="absolute -left-2 top-1">{dot(lead ? entry.partyColours?.[lead] ?? liveColours.get(lead) : undefined, true)}</span>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="font-semibold text-slate-100">{heading}{entry.head && <span className="ml-2 text-sm font-normal text-slate-400">{lead}</span>}</h3>
              <p className="text-xs text-slate-400">{current && <span className="mr-2 text-amber-200">Current</span>}{duration(weeks)}</p>
            </div>
            <ol className={group.length > 1 ? 'ml-1 mt-2 border-l border-slate-600 pl-3' : 'mt-2'}>
              {[...group].reverse().map(({ entry: cabinet, index: cabinetIndex }) => {
                const previous = tenures[cabinetIndex - 1];
                const reElected = previous && previous.term !== cabinet.term && !previous.caretaker && !cabinet.caretaker
                  && previous.parties[0] === cabinet.parties[0] && previous.parties.length === cabinet.parties.length
                  && cabinet.parties.every(party => previous.parties.includes(party));
                return <li key={cabinetIndex}>
                  <details className="group rounded hover:bg-slate-800/50">
                    <summary className="cursor-pointer py-2 text-sm text-slate-200">
                      Term {cabinet.term} · {duration(weeksInOffice(cabinet, cabinetIndex))}
                      {reElected && <span className="ml-2 text-amber-200">{cabinet.parties[0]} government re-elected</span>}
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
          <ol className="mt-3 divide-y divide-slate-800 text-sm">
            {rankedHolders.map(([key, holder]) => (
              <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
                <p className="flex items-center gap-2">
                  {dot(holder.colour ?? liveColours.get(holder.party))}
                  <span><strong>{holder.name}</strong> <span className="text-slate-400">· {holder.party}</span></span>
                </p>
                <p className="text-slate-400">{duration(holder.weeks)} · {holder.terms.size} {holder.terms.size === 1 ? 'term' : 'terms'}</p>
              </li>
            ))}
          </ol>
        ) : <p className="mt-2 text-sm text-slate-400">No officeholders recorded.</p>}
      </details>
    </section>
  );
}
