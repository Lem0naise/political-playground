import { useMemo } from 'react';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { MAJORITY_THRESHOLD, type GameState, type GovernmentTenure } from '@/types/game';
import type { ArchivedElection } from '@/types/legacy';

interface ParliamentHistoryProps {
  state: GameState;
  onElection: (term: number) => void;
}

interface ParliamentSegment {
  key: string;
  party: string;
  leader?: string;
  colour: string;
  value: number;
  share: number;
  percentage?: number;
  delta?: number;
  isPlayer: boolean;
  isGovernment: boolean;
}

interface ParliamentRow {
  id: string;
  term: number;
  week: number;
  date: string;
  archived: boolean;
  projected?: boolean;
  early?: boolean;
  presidential?: boolean;
  unit: 'seats' | 'ev' | 'percent';
  total: number;
  metricLabel: string;
  governmentParties: string[];
  governmentTotal?: number;
  caretaker?: boolean;
  turnout?: number;
  segments: ParliamentSegment[];
}

const MAX_LEGEND_ITEMS = 6;

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function fallbackColour(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index++) {
    hash = (Math.imul(hash, 31) + name.charCodeAt(index)) >>> 0;
  }
  return `hsl(${hash % 360} 42% 42%)`;
}

function governmentForElection(
  election: ArchivedElection,
  tenures: readonly GovernmentTenure[],
): { parties: string[]; caretaker: boolean } {
  if (election.presidential) return { parties: [], caretaker: false };
  const matches = tenures
    .filter(tenure =>
      !tenure.caretaker
      && tenure.parties.length > 0
      && ((tenure.term === election.term && tenure.week >= election.week)
        || tenure.term === election.term + 1))
    .sort((left, right) => left.week - right.week || left.term - right.term);
  if (matches.length) return { parties: matches[0].parties, caretaker: false };
  return { parties: [], caretaker: false };
}

function sortSegments(segments: ParliamentSegment[], hasGovernment: boolean): ParliamentSegment[] {
  return [...segments].sort((left, right) => {
    if (hasGovernment && left.isGovernment !== right.isGovernment) {
      return left.isGovernment ? -1 : 1;
    }
    return right.value - left.value
      || (right.percentage ?? 0) - (left.percentage ?? 0)
      || left.party.localeCompare(right.party);
  });
}

function buildArchivedRow(
  election: ArchivedElection,
  tenures: readonly GovernmentTenure[],
): ParliamentRow {
  const presidential = election.presidential;
  const date = campaignDate(Math.max(1, election.week));

  if (presidential) {
    const finalRound = presidential.thirdRound ?? presidential.secondRound ?? presidential.firstRound;
    const states = finalRound.states ?? presidential.firstRound.states;
    const results = finalRound.results ?? [];

    if (states?.unit === 'electoral-votes' && states.totalUnits > 0) {
      const total = states.totalUnits;
      const byId = new Map(results.map(row => [row.candidateId, row]));
      const segments: ParliamentSegment[] = Object.entries(states.totals)
        .map(([idStr, ev]) => {
          const row = byId.get(Number(idStr))
            ?? presidential.firstRound.results.find(item => item.candidateId === Number(idStr));
          const party = row?.party ?? `Candidate ${idStr}`;
          const value = finite(ev) ? Math.max(0, Math.round(ev)) : 0;
          return {
            key: idStr,
            party,
            leader: row?.leader,
            colour: row?.colour || fallbackColour(party),
            value,
            share: total > 0 ? (value / total) * 100 : 0,
            percentage: row?.percentage,
            isPlayer: Boolean(row?.isPlayer),
            isGovernment: false,
          };
        })
        .filter(seg => seg.value > 0);
      const sorted = sortSegments(segments, false);
      return {
        id: `election:${election.term}`,
        term: election.term,
        week: election.week,
        date,
        archived: true,
        early: election.early,
        presidential: true,
        unit: 'ev',
        total,
        metricLabel: `${total} EV`,
        governmentParties: [],
        turnout: finite(election.turnout) ? election.turnout : undefined,
        segments: sorted,
      };
    }

    const totalPct = results.reduce((sum, row) => sum + (finite(row.percentage) ? Math.max(0, row.percentage) : 0), 0) || 100;
    const segments: ParliamentSegment[] = results
      .filter(row => finite(row.percentage) && row.percentage > 0)
      .map(row => ({
        key: String(row.candidateId),
        party: row.party,
        leader: row.leader,
        colour: row.colour || fallbackColour(row.party),
        value: row.percentage,
        share: (row.percentage / totalPct) * 100,
        percentage: row.percentage,
        isPlayer: Boolean(row.isPlayer),
        isGovernment: false,
      }));
    const sorted = sortSegments(segments, false);
    const roundLabel = presidential.thirdRound
      ? 'Third round'
      : presidential.secondRound
        ? 'Runoff'
        : 'Presidential';
    return {
      id: `election:${election.term}`,
      term: election.term,
      week: election.week,
      date,
      archived: true,
      early: election.early,
      presidential: true,
      unit: 'percent',
      total: 100,
      metricLabel: roundLabel,
      governmentParties: [],
      turnout: finite(election.turnout) ? election.turnout : undefined,
      segments: sorted,
    };
  }

  const declaredTotal = finite(election.totalSeats) && election.totalSeats > 0 ? Math.round(election.totalSeats) : 0;
  const seatSum = election.parties.reduce((sum, party) => sum + (finite(party.seats) ? Math.max(0, Math.round(party.seats)) : 0), 0);
  const totalSeats = declaredTotal || seatSum;
  const hasSeats = totalSeats > 0 && election.parties.some(party => finite(party.seats));
  const gov = governmentForElection(election, tenures);
  const govSet = new Set(gov.parties);

  const rawSegments: ParliamentSegment[] = election.parties
    .map(party => {
      const value = hasSeats
        ? (finite(party.seats) ? Math.max(0, Math.round(party.seats)) : 0)
        : (finite(party.percentage) ? Math.max(0, party.percentage) : 0);
      return {
        key: party.party,
        party: party.party,
        leader: party.leader,
        colour: party.colour || fallbackColour(party.party),
        value,
        share: 0,
        percentage: finite(party.percentage) ? party.percentage : undefined,
        isPlayer: Boolean(party.isPlayer),
        isGovernment: govSet.has(party.party),
      };
    })
    .filter(seg => seg.value > 0);

  const totalValue = hasSeats
    ? totalSeats
    : rawSegments.reduce((sum, seg) => sum + seg.value, 0) || 100;
  for (const seg of rawSegments) {
    seg.share = totalValue > 0 ? (seg.value / totalValue) * 100 : 0;
  }

  const hasGovPresent = rawSegments.some(seg => seg.isGovernment);
  const sorted = sortSegments(rawSegments, hasGovPresent);
  const governmentTotal = hasGovPresent
    ? sorted.filter(seg => seg.isGovernment).reduce((sum, seg) => sum + seg.value, 0)
    : undefined;

  return {
    id: `election:${election.term}`,
    term: election.term,
    week: election.week,
    date,
    archived: true,
    early: election.early,
    unit: hasSeats ? 'seats' : 'percent',
    total: hasSeats ? totalSeats : 100,
    metricLabel: hasSeats ? `${totalSeats} seats` : 'Vote share',
    governmentParties: hasGovPresent ? gov.parties.filter(name => sorted.some(seg => seg.party === name)) : [],
    governmentTotal,
    caretaker: gov.caretaker,
    turnout: finite(election.turnout) ? election.turnout : undefined,
    segments: sorted,
  };
}

function buildCurrentRow(state: GameState): ParliamentRow | null {
  if (state.currentPoll <= 0 || !state.pollResults.length) return null;
  const currentTerm = state.campaignTerm ?? 1;
  if ((state.elections ?? []).some(election => election.term === currentTerm)) return null;

  const week = campaignWeekAt(state.completedCampaignWeeks ?? 0, state.currentPoll);
  const date = campaignDate(Math.max(1, week));
  const isPresidential = state.campaignType === 'presidential';
  const hasSeats = !isPresidential
    && (Boolean(state.districtResults?.totalSeats) || state.pollResults.some(row => finite(row.seats)));
  const seatSum = state.pollResults.reduce((sum, row) => sum + (finite(row.seats) ? Math.max(0, Math.round(row.seats)) : 0), 0);
  const totalSeats = hasSeats
    ? (state.districtResults?.totalSeats || state.pollResults[0]?.seatTotal || seatSum)
    : 0;
  const useSeats = hasSeats && totalSeats > 0;

  const caretaker = Boolean(state.governmentCollapse);
  const govParties = !isPresidential && !caretaker ? (state.incumbentGovernment ?? []) : [];
  const govSet = new Set(govParties);

  const rawSegments: ParliamentSegment[] = state.pollResults
    .filter(row => !row.candidate.withdrawn)
    .map(row => {
      const seats = finite(row.seats) ? Math.max(0, Math.round(row.seats)) : 0;
      const pct = finite(row.percentage) ? Math.max(0, row.percentage) : 0;
      const value = useSeats ? seats : pct;
      return {
        key: isPresidential ? String(row.candidate.id) : row.candidate.party,
        party: row.candidate.party,
        leader: row.candidate.name,
        colour: row.candidate.colour || fallbackColour(row.candidate.party),
        value,
        share: 0,
        percentage: pct,
        isPlayer: Boolean(row.candidate.is_player),
        isGovernment: govSet.has(row.candidate.party),
      };
    })
    .filter(seg => seg.value > 0);

  if (!rawSegments.length) return null;

  const totalValue = useSeats
    ? totalSeats
    : rawSegments.reduce((sum, seg) => sum + seg.value, 0) || 100;
  for (const seg of rawSegments) {
    seg.share = totalValue > 0 ? (seg.value / totalValue) * 100 : 0;
  }

  const hasGovPresent = rawSegments.some(seg => seg.isGovernment);
  const sorted = sortSegments(rawSegments, hasGovPresent);
  const governmentTotal = hasGovPresent
    ? sorted.filter(seg => seg.isGovernment).reduce((sum, seg) => sum + seg.value, 0)
    : undefined;

  return {
    id: `current:${currentTerm}`,
    term: currentTerm,
    week,
    date,
    archived: false,
    projected: true,
    presidential: isPresidential,
    unit: useSeats ? 'seats' : 'percent',
    total: useSeats ? totalSeats : 100,
    metricLabel: useSeats ? `${totalSeats} seats` : isPresidential ? 'Poll projection' : 'Vote share',
    governmentParties: hasGovPresent ? govParties.filter(name => sorted.some(seg => seg.party === name)) : [],
    governmentTotal,
    caretaker,
    segments: sorted,
  };
}

function attachSwings(rows: ParliamentRow[]): ParliamentRow[] {
  return rows.map((row, index) => {
    const previous = rows.slice(index + 1).find(candidate => candidate.archived && candidate.unit === row.unit);
    if (!previous) return row;
    const prevByParty = new Map<string, number>();
    for (const seg of previous.segments) {
      prevByParty.set(seg.party, (prevByParty.get(seg.party) ?? 0) + seg.value);
    }
    return {
      ...row,
      segments: row.segments.map(seg => {
        const prev = prevByParty.get(seg.party) ?? 0;
        const rawDelta = seg.value - prev;
        const delta = row.unit === 'percent'
          ? (Math.abs(rawDelta) >= 0.05 ? rawDelta : 0)
          : Math.round(rawDelta);
        return { ...seg, delta };
      }),
    };
  });
}

function formatValue(value: number, unit: ParliamentRow['unit']): string {
  if (unit === 'seats') return String(Math.round(value));
  if (unit === 'ev') return `${Math.round(value)} EV`;
  return `${value.toFixed(1)}%`;
}

function formatDelta(delta: number | undefined, unit: ParliamentRow['unit']): string | null {
  if (delta === undefined || delta === 0) return null;
  const sign = delta > 0 ? '+' : '−';
  if (unit === 'percent') return `${sign}${Math.abs(delta).toFixed(1)}`;
  return `${sign}${Math.abs(Math.round(delta))}`;
}

function buildLegend(segments: ParliamentSegment[]) {
  const orderedBySize = [...segments].sort((left, right) =>
    right.value - left.value || left.party.localeCompare(right.party));
  const selectedKeys = new Set<string>();
  for (const seg of orderedBySize.slice(0, MAX_LEGEND_ITEMS)) selectedKeys.add(seg.key);
  for (const seg of segments) {
    if (seg.isPlayer) selectedKeys.add(seg.key);
  }
  const visible = segments.filter(seg => selectedKeys.has(seg.key));
  const hidden = segments.filter(seg => !selectedKeys.has(seg.key));
  const othersValue = hidden.reduce((sum, seg) => sum + seg.value, 0);
  return { visible, othersValue, othersCount: hidden.length };
}

export default function ParliamentHistory({ state, onElection }: ParliamentHistoryProps) {
  const rows = useMemo(() => {
    const tenures = state.governmentTenures ?? [];
    const archived = [...(state.elections ?? [])]
      .sort((left, right) => right.term - left.term || right.week - left.week)
      .map(election => buildArchivedRow(election, tenures));
    const current = buildCurrentRow(state);
    const combined = current ? [current, ...archived] : archived;
    return attachSwings(combined);
  }, [state]);

  const allPresidential = rows.length > 0 && rows.every(row => row.presidential);
  const archivedCount = rows.filter(row => row.archived).length;
  const hasProjected = rows.some(row => row.projected);

  return (
    <section className="ph-section site-tabular" aria-label={allPresidential ? 'Elections over time' : 'Parliament over time'}>
      <header className="ph-header">
        <div>
          <p className="ph-eyebrow">{allPresidential ? 'Electoral archive' : 'Chamber composition'}</p>
          <h2 className="ph-title">{allPresidential ? 'Elections over time' : 'Parliament over time'}</h2>
        </div>
        <p className="ph-summary">
          {state.country ? `${state.country} · ` : ''}
          {archivedCount} {archivedCount === 1 ? 'election' : 'elections'}
          {hasProjected ? ' + current projection' : ''} · newest first
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="ph-empty">
          No parliamentary composition recorded yet. Seat and vote distributions appear here as polls and elections take place.
        </p>
      ) : (
        <>
          <div className="ph-scale" aria-hidden="true">
            <span>0%</span>
            <span className="ph-scale-mid">50% majority</span>
            <span>100%</span>
          </div>

          <ol className="ph-list">
            {rows.map(row => {
              const { visible, othersValue, othersCount } = buildLegend(row.segments);
              const govCount = row.segments.filter(seg => seg.isGovernment).length;
              const govShare = row.governmentTotal !== undefined && row.total > 0
                ? (row.governmentTotal / row.total) * 100
                : undefined;
              const govMajority = govShare !== undefined ? govShare > MAJORITY_THRESHOLD : undefined;

              return (
                <li key={row.id} className={`ph-row${row.projected ? ' is-projected' : ''}`}>
                  <div className="ph-row-head">
                    <div className="ph-row-meta">
                      <strong className="ph-term">
                        {row.projected ? `Current · Term ${row.term}` : `Term ${row.term}`}
                      </strong>
                      <span className="ph-sep" aria-hidden="true">·</span>
                      <span className="ph-date">{row.date}</span>
                      <span className="ph-sep" aria-hidden="true">·</span>
                      <span className="ph-metric">{row.metricLabel}</span>
                      {row.projected && <span className="ph-tag is-projected">Projected</span>}
                      {row.early && <span className="ph-tag">Early</span>}
                      {row.presidential && !allPresidential && <span className="ph-tag">Presidential</span>}
                    </div>

                    <div className="ph-row-actions">
                      {row.caretaker ? (
                        <span className="ph-gov-note">Caretaker</span>
                      ) : row.governmentParties.length > 0 ? (
                        <span className="ph-gov-note" title={`Governing coalition: ${row.governmentParties.join(', ')}`}>
                          <span className="ph-gov-label">Gov</span>
                          {' '}
                          {row.governmentParties.join(' · ')}
                          {row.governmentTotal !== undefined && (
                            <span className={`ph-gov-total${govMajority ? ' is-majority' : ''}`}>
                              {' '}({formatValue(row.governmentTotal, row.unit)})
                            </span>
                          )}
                        </span>
                      ) : null}
                      {row.archived && (
                        <button
                          type="button"
                          className="ph-report-link"
                          onClick={() => onElection(row.term)}
                          aria-label={`Open election report for Term ${row.term}`}
                        >
                          Report <span aria-hidden="true">→</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div
                    className="ph-bar-wrap"
                    role="img"
                    aria-label={`${row.projected ? 'Current projection' : `Term ${row.term}`} ${row.metricLabel}: ${row.segments.slice(0, 5).map(seg => `${seg.party} ${formatValue(seg.value, row.unit)}`).join(', ')}`}
                  >
                    <div className="ph-bar">
                      {row.segments.map((seg, segIndex) => {
                        const isGovBoundary = govCount > 0 && segIndex === govCount - 1 && govCount < row.segments.length;
                        const deltaText = formatDelta(seg.delta, row.unit);
                        const pctDetail = row.unit !== 'percent' && finite(seg.percentage)
                          ? ` (${seg.percentage.toFixed(1)}%)`
                          : '';
                        const titleText = [
                          row.presidential && seg.leader ? `${seg.leader} (${seg.party})` : seg.party,
                          `${formatValue(seg.value, row.unit)}${pctDetail}`,
                          deltaText ? `${deltaText} vs prior` : undefined,
                          seg.isGovernment ? 'Governing' : undefined,
                        ].filter(Boolean).join(' · ');

                        return (
                          <span
                            key={seg.key}
                            className={`ph-segment${seg.isGovernment ? ' is-gov' : ''}${isGovBoundary ? ' is-gov-end' : ''}`}
                            style={{ width: `${seg.share}%`, backgroundColor: seg.colour }}
                            title={titleText}
                          />
                        );
                      })}
                    </div>
                    <span className="ph-majority-line" aria-hidden="true" />
                  </div>

                  <ul className="ph-legend" aria-label={`Party breakdown for Term ${row.term}`}>
                    {visible.map(seg => {
                      const deltaText = formatDelta(seg.delta, row.unit);
                      const label = row.presidential && seg.leader ? seg.leader : seg.party;
                      return (
                        <li key={seg.key} className={`ph-legend-item${seg.isPlayer ? ' is-player' : ''}`}>
                          <span className="ph-dot" style={{ backgroundColor: seg.colour }} aria-hidden="true" />
                          <span className="ph-party">{label}</span>
                          <span className="ph-val">{formatValue(seg.value, row.unit)}</span>
                          {deltaText && (
                            <span className={`ph-delta${(seg.delta ?? 0) > 0 ? ' is-up' : ' is-down'}`}>
                              {deltaText}
                            </span>
                          )}
                        </li>
                      );
                    })}
                    {othersCount > 0 && othersValue > 0 && (
                      <li className="ph-legend-item is-others">
                        <span className="ph-dot is-others" aria-hidden="true" />
                        <span className="ph-party">Others</span>
                        <span className="ph-val">{formatValue(othersValue, row.unit)}</span>
                      </li>
                    )}
                  </ul>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
