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
      <ol>
        {[...tenures].reverse().map((entry, reverseIndex) => {
          const index = tenures.length - 1 - reverseIndex;
          const current = reverseIndex === 0;
          const leadParty = entry.head?.party ?? entry.parties[0];
          const heading = entry.head?.name ?? (entry.caretaker ? 'Caretaker administration' : leadParty ?? 'Government');
          return (
            <li key={index} className="relative border-b border-slate-800 last:border-b-0">
              {index > 0 && <span aria-hidden="true" className="absolute bottom-[-1.5rem] left-[0.47rem] top-6 w-px bg-slate-600" />}
              <details className="group relative">
                <summary className="grid cursor-pointer list-none grid-cols-[1rem_minmax(0,1fr)] gap-x-4 rounded-lg py-3 pr-2 outline-none hover:bg-slate-800/50 focus-visible:outline-2 focus-visible:outline-amber-300 [&::-webkit-details-marker]:hidden">
                  <span className="pt-2.5">{dot(leadParty ? entry.partyColours?.[leadParty] ?? liveColours.get(leadParty) : undefined, true)}</span>
                  <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
                    <span className="flex min-w-0 flex-col">
                      <span className="break-words font-semibold text-slate-100">{heading}</span>
                      {entry.deputy && <span className="mt-0.5 text-sm text-slate-400">{deputyTitle} · {entry.deputy.name}</span>}
                    </span>
                    <span className="flex items-center gap-2 text-xs text-slate-400">
                      {current && <span className="text-amber-200">Current</span>}
                      <span aria-hidden="true" className="text-base leading-5 group-open:rotate-180">⌄</span>
                    </span>
                    <span className="col-span-2 text-xs text-slate-400">Term {entry.term} · {duration(weeksInOffice(entry, index))}</span>
                  </span>
                </summary>
                <div className="ml-8 pb-4">
                  {entry.parties.length ? (
                    <ul className="space-y-1.5 border-l border-slate-700 pl-3 text-sm">
                      {entry.parties.map(party => (
                        <li key={party} className="flex items-center gap-2.5 text-slate-200">
                          {dot(entry.partyColours?.[party] ?? liveColours.get(party))} <span>{party}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-slate-400">No governing parties recorded.</p>}
                  {entry.ideology && (
                    <div className="mt-3">
                      <p className="mb-1 text-xs font-medium text-slate-400">{entry.parties.length > 1 ? 'Coalition ideology' : 'Government ideology'}</p>
                      {getIdeologyProfile(entry.ideology, 'inline')}
                    </div>
                  )}
                </div>
              </details>
            </li>
          );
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
