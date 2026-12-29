import { useState } from 'react';
import { campaignDate, campaignWeekAt, WEEKS_PER_CAMPAIGN_YEAR } from '@/lib/campaignCalendar';
import { MAJORITY_THRESHOLD, type GameState, type GovernmentTenure } from '@/types/game';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import { getElectionWeek } from '@/lib/snapElection';
import { formatCabinetPosition, getHeadOfGovernmentTitle } from '@/lib/officeTitles';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const approvalText = (value: number) => `${Math.round(value)}%`;
const mandateText = (value: number) => `${value.toFixed(1)}%`;

const duration = (weeks: number) => {
  const years = Math.floor(weeks / WEEKS_PER_CAMPAIGN_YEAR);
  const remainder = weeks % WEEKS_PER_CAMPAIGN_YEAR;
  if (!weeks) return 'Under 1 week';
  return [years > 0 ? `${years} ${years === 1 ? 'year' : 'years'}` : '', remainder || !years
    ? `${remainder} ${remainder === 1 ? 'week' : 'weeks'}` : ''].filter(Boolean).join(' ');
};

function ApprovalTrend({ points }: { points: [number, number][] }) {
  if (!points.length) return null;
  const width = 120;
  const height = 30;
  const pad = 3;
  const values = points.map(([, value]) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const x = (index: number) => points.length === 1 ? width / 2 : pad + index * (width - pad * 2) / (points.length - 1);
  const y = (value: number) => span ? pad + (max - value) / span * (height - pad * 2) : height / 2;
  const coords = points.map(([, value], index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' ');
  const first = values[0];
  const last = values.at(-1)!;
  const delta = last - first;
  const plot = points.map(([week, value]) =>
    `${campaignDate(week)} · ${approvalText(value)}`).join('\n');
  return (
    <div className="tenure-approval-trend">
      <svg className="tenure-sparkline" viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`Approval trend over ${points.length} ${points.length === 1 ? 'point' : 'points'}: ${approvalText(first)} to ${approvalText(last)}`}>
        <title>{plot}</title>
        {points.length > 1 && <polyline points={coords} fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinecap="round" strokeLinejoin="round" />}
        <circle cx={x(points.length - 1)} cy={y(last)} r="2.6" fill="currentColor" />
      </svg>
      <span className="tenure-approval-values">
        {approvalText(first)} → {approvalText(last)}
        {points.length > 1 && <small>{delta > 0 ? '+' : delta < 0 ? '−' : ''}{Math.abs(delta).toFixed(1)} pts</small>}
      </span>
    </div>
  );
}

export default function GovernmentTimeline({ state }: { state: GameState }) {
  const tenures = state.governmentTenures ?? [];
  const [ranking, setRanking] = useState(false);
  const headTitle = state.campaignType === 'presidential' ? 'President' : getHeadOfGovernmentTitle(state.countryData);
  const deputyTitle = formatCabinetPosition('Deputy Prime Minister', headTitle);
  const currentTerm = state.campaignTerm ?? 1;
  const completedWeeks = state.completedCampaignWeeks ?? 0;
  const currentWeek = campaignWeekAt(completedWeeks, state.currentPoll);
  const pastTerms = state.pastPollingTerms ?? [];
  let previousStart = campaignWeekAt(completedWeeks, 1);
  const currentTermStart = previousStart;
  const termStarts = new Map([[currentTerm, previousStart]]);
  const pastOrigins = new Map<number, number>();
  [...pastTerms].reverse().forEach(({ polls, term, startWeek }, index) => {
    previousStart = startWeek ?? previousStart - (polls.at(-1)?.week ?? 0);
    if (previousStart > 0) {
      termStarts.set(term ?? currentTerm - index - 1, previousStart);
      pastOrigins.set(pastTerms.length - 1 - index, previousStart - 1);
    }
  });
  for (const entry of tenures) {
    if (entry.termStartWeek !== undefined) termStarts.set(entry.term, entry.termStartWeek);
  }
  const approvalByWeek = new Map<number, number>();
  for (const poll of state.olderPolls ?? []) {
    if (finite(poll.approval)) approvalByWeek.set(poll.week, poll.approval);
  }
  pastTerms.forEach(({ polls }, index) => {
    const origin = pastOrigins.get(index);
    if (origin === undefined) return;
    for (const poll of polls) {
      if (finite(poll.approval)) approvalByWeek.set(origin + poll.week, poll.approval);
    }
  });
  const currentOrigin = currentTermStart - 1;
  for (const poll of state.pollingHistory) {
    if (finite(poll.approval)) approvalByWeek.set(currentOrigin + poll.week, poll.approval);
  }
  const approvalEntries = [...approvalByWeek.entries()].sort((a, b) => a[0] - b[0]);
  const electionDates = new Map<number, number | undefined>();
  for (const [term, start] of termStarts) {
    if (term > 1 && start > 1) electionDates.set(term - 1, start - 1);
  }
  for (const election of state.elections ?? []) electionDates.set(election.term, election.week);
  if (state.currentPoll >= getElectionWeek(state)) electionDates.set(currentTerm, currentWeek);
  for (const entry of tenures) {
    if (entry.term < currentTerm && !electionDates.has(entry.term)) electionDates.set(entry.term, undefined);
  }
  const termStart = (entry: GovernmentTenure) => entry.termStartWeek ?? termStarts.get(entry.term);
  const entryDate = (entry: GovernmentTenure) => campaignDate(Math.max(entry.week, termStart(entry) ?? 1));
  const weeksInOffice = (entry: GovernmentTenure, index: number) =>
    Math.max(0, (tenures[index + 1]?.week ?? currentWeek) - entry.week);
  const tenureApproval = (entry: GovernmentTenure, index: number): [number, number][] => {
    const points = new Map<number, number>();
    const next = tenures[index + 1];
    const endWeek = next?.week ?? Math.max(entry.week, currentWeek);
    for (const [week, value] of approvalEntries) {
      if (week < entry.week) continue;
      if (week > endWeek || (next && week >= endWeek)) continue;
      points.set(week, value);
    }
    if (finite(entry.startApproval)) points.set(entry.week, entry.startApproval);
    if (finite(entry.endApproval)) points.set(endWeek, entry.endApproval);
    return [...points.entries()].sort((a, b) => a[0] - b[0]);
  };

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

  if (!tenures.length && !electionDates.size) return <p className="mt-4 site-muted">No officeholders recorded yet.</p>;

  const elections = Array.from(electionDates, ([term, week]) => ({ type: 'election' as const, term, week }));
  const insideAdministration = (term: number, group: typeof administrations[number]) =>
    group[0].entry.term <= term && term < group.at(-1)!.entry.term;
  const timeline = [
    ...[...administrations].reverse().map(group => ({ type: 'government' as const, term: group.at(-1)!.entry.term, group })),
    ...elections.filter(election => !administrations.some(group => insideAdministration(election.term, group))),
  ].sort((a, b) => b.term - a.term || Number(b.type === 'election') - Number(a.type === 'election'));

  function electionDivider({ term, week }: typeof elections[number]) {
    return (
      <li key={`election:${term}`} className="tenure-election">
        <span aria-hidden="true" className="h-px flex-1 bg-[var(--site-border-strong)]" />
        <span>Election · Term {term}{week !== undefined && ` · ${campaignDate(week)}`}</span>
        <span aria-hidden="true" className="h-px flex-1 bg-[var(--site-border-strong)]" />
      </li>
    );
  }

  function dot(colour?: string) {
    return <span aria-hidden="true"
      className="inline-block size-2.5 shrink-0 rounded-full ring-1 ring-inset ring-white/30"
      style={{ backgroundColor: colour ?? '#94a3b8' }} />;
  }

  const longest = rankedHolders[0]?.[1];
  const winner = state.phase === 'results' && state.presidential && state.candidates.find(candidate => candidate.id === state.presidential?.winnerId);

  return (
    <section className="tenure-history site-tabular" aria-label={`${headTitle} history`}>
      <header>
        <div>
          <h3>{headTitle} history</h3>
          <p>{holders.size} {holders.size === 1 ? 'officeholder' : 'officeholders'} · {elections.length} {elections.length === 1 ? 'election' : 'elections'}</p>
        </div>
        {longest && longest.weeks > 0 && <div>
          <small>Longest serving</small>
          <strong>{longest.name} · {duration(longest.weeks)}</strong>
        </div>}
      </header>
      {winner && <p className="tenure-winner">President-elect · <strong>{winner.name}</strong> · {winner.party}</p>}
      {!!tenures.length && <div className="tenure-switch" role="group" aria-label="History view">
        <button type="button" aria-pressed={!ranking} onClick={() => setRanking(false)}>Timeline</button>
        <button type="button" aria-pressed={ranking} onClick={() => setRanking(true)}>Time in office</button>
      </div>}
      {ranking ? (
        <ol className="tenure-ranking">
          {rankedHolders.map(([key, holder], index) => {
            const parties = [...holder.parties];
            const colour = parties.at(-1)?.[1] ?? liveColours.get(holder.first.head?.party ?? '');
            return <li key={key}>
              <span>{index + 1}</span>
              <div>
                <strong>{holder.name}</strong>
                <p>{parties.map(([party]) => party).join(' · ')}</p>
                <small>First served {entryDate(holder.first)} · {holder.terms.size} {holder.terms.size === 1 ? 'term' : 'terms'}</small>
                <div className="tenure-track" aria-hidden="true">
                  <div style={{ width: `${100 * holder.weeks / Math.max(1, longest.weeks)}%`, backgroundColor: colour }} />
                </div>
              </div>
              <strong>{duration(holder.weeks)}</strong>
            </li>;
          })}
          {!rankedHolders.length && <li>No officeholders recorded.</li>}
        </ol>
      ) : <ol className="tenure-line">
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
          return <li key={group[0].index} className="tenure-entry"
            style={{ borderColor: lead && (entry.partyColours?.[lead] ?? liveColours.get(lead)) }}>
            <div className="tenure-heading">
              <h4>{heading}</h4>
              {current && <span className="site-badge">Current</span>}
              {entry.caretaker && <span className="tenure-tag tenure-tag-caretaker">Caretaker</span>}
              <strong>{duration(weeks)}</strong>
            </div>
            <p>{entry.parties.join(' · ')}</p>
            <ol>
              {cabinetTimeline.map(item => {
                if (item.type === 'election') return electionDivider(item);
                const { entry: cabinet, index: cabinetIndex } = item;
                const end = tenures[cabinetIndex + 1];
                const trend = tenureApproval(cabinet, cabinetIndex);
                const cabinetEntries = cabinet.cabinet
                  ? Object.entries(cabinet.cabinet).filter(([, holders]) => holders.length > 0) : [];
                const majority = finite(cabinet.mandatePercent) ? cabinet.mandatePercent > MAJORITY_THRESHOLD : undefined;
                const playerInGovernment = cabinet.playerParty !== undefined && cabinet.parties.includes(cabinet.playerParty);
                return <li key={cabinetIndex}>
                  <details>
                    <summary>
                      <span>Term {cabinet.term} · {entryDate(cabinet)} – {end ? entryDate(end) : 'present'}
                        {` · ${duration(weeksInOffice(cabinet, cabinetIndex))}`}</span>
                      {cabinet.caretaker && <span className="tenure-tag tenure-tag-caretaker">Caretaker</span>}
                      {!cabinet.caretaker && majority !== undefined && (
                        <span className={`tenure-tag ${majority ? 'tenure-tag-majority' : 'tenure-tag-minority'}`}>
                          {majority ? 'Majority' : 'Minority'}
                        </span>
                      )}
                      {playerInGovernment && <span className="tenure-tag tenure-tag-player">Your party</span>}
                    </summary>
                    <div className="tenure-details">
                      {cabinet.deputy && <p>{deputyTitle} · {cabinet.deputy.name}</p>}
                      <ul className="tenure-parties">{cabinet.parties.map(party => <li key={party} className="flex items-center gap-2">
                        {dot(cabinet.partyColours?.[party] ?? liveColours.get(party))}{party}
                      </li>)}</ul>
                      {cabinet.ideology && getIdeologyProfile(cabinet.ideology, 'inline')}
                      {(finite(cabinet.mandatePercent) || finite(cabinet.startApproval) || finite(cabinet.endApproval) || cabinet.departure) && (
                        <dl className="tenure-facts">
                          {finite(cabinet.mandatePercent) && (
                            <div><dt>{state.electoralSystem?.mode === 'national-pr' ? 'Vote share' : 'Seat share'}</dt><dd>{majority ? 'Majority' : 'Minority'} · {mandateText(cabinet.mandatePercent)}</dd></div>
                          )}
                          {finite(cabinet.startApproval) && (
                            <div><dt>Formation approval</dt><dd>{approvalText(cabinet.startApproval)}</dd></div>
                          )}
                          {finite(cabinet.endApproval) && (
                            <div><dt>Departure approval</dt><dd>{approvalText(cabinet.endApproval)}</dd></div>
                          )}
                          {cabinet.departure && (
                            <div><dt>Departure</dt><dd>{cabinet.departure}</dd></div>
                          )}
                        </dl>
                      )}
                      {trend.length > 0 && (
                        <div className="tenure-approval">
                          <h5>Approval trend</h5>
                          <ApprovalTrend points={trend} />
                        </div>
                      )}
                      {cabinetEntries.length > 0 && (
                        <div className="tenure-cabinet">
                          <h5>Cabinet</h5>
                          <ul>{cabinetEntries.map(([office, holders]) =>
                            <li key={office}>
                              <span className="tenure-office">{formatCabinetPosition(office, headTitle)}</span>
                              <span className="tenure-holders">{holders.map((party, holderIndex) =>
                                <span key={`${party}:${holderIndex}`} className="tenure-holder">
                                  {dot(cabinet.partyColours?.[party] ?? liveColours.get(party))}{party}
                                </span>)}</span>
                            </li>)}</ul>
                        </div>
                      )}
                    </div>
                  </details>
                </li>;
              })}
            </ol>
          </li>;
        })}
      </ol>}
    </section>
  );
}
