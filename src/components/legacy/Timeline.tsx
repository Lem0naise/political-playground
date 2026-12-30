import { useId, useMemo, useState } from 'react';
import { campaignDate } from '@/lib/campaignCalendar';
import { MAJORITY_THRESHOLD, type GameState, type GovernmentTenure } from '@/types/game';
import type { ArchivedElection, ArchivedParty, PoliticalEvent } from '@/types/legacy';
import './timeline.css';

const STRUCTURAL_KINDS = new Set<PoliticalEvent['kind']>([
  'foundation', 'dissolution', 'merger', 'split', 'breakaway',
]);

const KIND_LABELS: Record<PoliticalEvent['kind'], string> = {
  leadership: 'Leadership',
  foundation: 'New party',
  dissolution: 'Dissolved',
  merger: 'Merger',
  split: 'Split',
  breakaway: 'Breakaway',
  collapse: 'Collapse',
  snap: 'Snap election',
};

const STRUCTURAL_ORDER: Record<string, number> = {
  dissolution: 0,
  foundation: 1,
  split: 2,
  breakaway: 3,
  merger: 4,
};

type TimelineFilter = 'all' | 'elections' | 'governments' | 'parties';

const FILTERS: { id: TimelineFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'elections', label: 'Elections' },
  { id: 'governments', label: 'Governments' },
  { id: 'parties', label: 'Parties' },
];

interface TimelineProps {
  state: GameState;
  onElection: (term: number) => void;
}

type ArchiveEntry =
  | { type: 'event'; week: number; term: number; index: number; event: PoliticalEvent }
  | { type: 'election'; week: number; term: number; index: number; election: ArchivedElection }
  | { type: 'government'; week: number; term: number; index: number; tenure: GovernmentTenure };

interface LineageNode {
  name: string;
  colour: string;
  depth: number;
  row: number;
  order: number;
  firstWeek: number;
  lastWeek: number;
  active: boolean;
}

interface LineageEdge {
  id: string;
  from: string;
  to: string;
  kind: PoliticalEvent['kind'];
  week: number;
}

interface LineageLayout {
  nodes: LineageNode[];
  nodeByName: Map<string, LineageNode>;
  edges: LineageEdge[];
  columns: number;
  rows: number;
  width: number;
  height: number;
}

const NODE_WIDTH = 176;
const NODE_HEIGHT = 36;
const COLUMN_GAP = 62;
const ROW_GAP = 16;
const PAD = 16;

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

function truncate(name: string, length = 23): string {
  return name.length > length ? `${name.slice(0, length - 1)}…` : name;
}

function entryCategory(entry: ArchiveEntry): Exclude<TimelineFilter, 'all'> {
  if (entry.type === 'election') return 'elections';
  if (entry.type === 'government') return 'governments';
  if (entry.event.kind === 'snap') return 'elections';
  if (entry.event.kind === 'collapse') return 'governments';
  return 'parties';
}

function buildLineage(
  events: readonly PoliticalEvent[],
  colourFor: (name: string) => string,
  activeNames: ReadonlySet<string>,
): LineageLayout | null {
  const structural = events
    .filter(event => STRUCTURAL_KINDS.has(event.kind))
    .map((event, index) => ({ event, index }))
    .sort((left, right) => left.event.week - right.event.week
      || (STRUCTURAL_ORDER[left.event.kind] ?? 9) - (STRUCTURAL_ORDER[right.event.kind] ?? 9)
      || left.index - right.index);
  if (!structural.length) return null;

  const records = new Map<string, Omit<LineageNode, 'colour' | 'row' | 'active'>>();
  const edges: LineageEdge[] = [];
  const seenEdges = new Set<string>();
  let order = 0;

  const ensure = (name: string, week: number) => {
    let record = records.get(name);
    if (!record) {
      record = { name, depth: 0, order: order++, firstWeek: week, lastWeek: week };
      records.set(name, record);
    } else {
      record.firstWeek = Math.min(record.firstWeek, week);
      record.lastWeek = Math.max(record.lastWeek, week);
    }
    return record;
  };

  const addEdge = (from: string, to: string, kind: PoliticalEvent['kind'], week: number) => {
    if (!from || !to || from === to) return;
    const source = ensure(from, week);
    const target = ensure(to, week);
    const id = `${from}\u0001${to}\u0001${week}\u0001${kind}`;
    if (seenEdges.has(id)) return;
    seenEdges.add(id);
    target.depth = Math.max(target.depth, source.depth + 1);
    edges.push({ id, from, to, kind, week });
  };

  for (const { event } of structural) {
    const before = event.before ?? [];
    const after = event.after ?? [];
    for (const name of before) ensure(name, event.week);
    for (const name of after) ensure(name, event.week);
    if (event.kind === 'split' || event.kind === 'breakaway') {
      const parent = before[0];
      if (parent) for (const child of after) addEdge(parent, child, event.kind, event.week);
    } else if (event.kind === 'merger') {
      const merged = after[0];
      if (merged) for (const source of before) addEdge(source, merged, event.kind, event.week);
    }
  }

  const ordered = [...records.values()].sort((left, right) => left.depth - right.depth || left.order - right.order);
  const byDepth = new Map<number, typeof ordered>();
  for (const record of ordered) {
    const column = byDepth.get(record.depth) ?? [];
    column.push(record);
    byDepth.set(record.depth, column);
  }

  let rows = 0;
  const nodes: LineageNode[] = [];
  const nodeByName = new Map<string, LineageNode>();
  for (const record of ordered) {
    const column = byDepth.get(record.depth) ?? [];
    const row = column.indexOf(record);
    rows = Math.max(rows, row + 1);
    const node: LineageNode = {
      ...record,
      row,
      colour: colourFor(record.name),
      active: activeNames.has(record.name),
    };
    nodes.push(node);
    nodeByName.set(record.name, node);
  }

  const columns = Math.max(...nodes.map(node => node.depth), 0) + 1;
  return {
    nodes,
    nodeByName,
    edges,
    columns,
    rows,
    width: PAD * 2 + columns * NODE_WIDTH + Math.max(columns - 1, 0) * COLUMN_GAP,
    height: PAD * 2 + rows * NODE_HEIGHT + Math.max(rows - 1, 0) * ROW_GAP,
  };
}

function partySort(election: ArchivedElection): ArchivedParty[] {
  const hasSeats = election.totalSeats !== undefined && election.parties.some(party => party.seats !== undefined);
  return [...election.parties].sort((left, right) =>
    (hasSeats ? (right.seats ?? 0) - (left.seats ?? 0) : 0)
    || right.percentage - left.percentage
    || left.party.localeCompare(right.party));
}

function presidentialFinalStandings(election: ArchivedElection) {
  const presidential = election.presidential;
  if (!presidential) return { winner: undefined, standings: [] };
  const finalRound = presidential.thirdRound ?? presidential.secondRound ?? presidential.firstRound;
  const standings = [...(finalRound?.results ?? [])].sort((left, right) => right.percentage - left.percentage);
  const winner = standings.find(row => row.candidateId === presidential.winnerId)
    ?? presidential.firstRound.results.find(row => row.candidateId === presidential.winnerId)
    ?? standings[0];
  return { winner, standings };
}

function formatPercent(value: number): string {
  return finite(value) ? `${value.toFixed(1)}%` : '—';
}

export default function Timeline({ state, onElection }: TimelineProps) {
  const markerId = `timeline-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [filter, setFilter] = useState<TimelineFilter>('all');

  const partyColours = useMemo(() => {
    const map = new Map<string, string>();
    for (const candidate of state.candidates) {
      if (candidate.colour) map.set(candidate.party, candidate.colour);
    }
    for (const result of state.pollResults ?? []) {
      if (result.candidate.colour && !map.has(result.candidate.party)) {
        map.set(result.candidate.party, result.candidate.colour);
      }
    }
    for (const tenure of state.governmentTenures ?? []) {
      for (const [party, colour] of Object.entries(tenure.partyColours ?? {})) {
        if (colour && !map.has(party)) map.set(party, colour);
      }
    }
    for (const election of state.elections ?? []) {
      for (const party of election.parties) {
        if (party.colour && !map.has(party.party)) map.set(party.party, party.colour);
      }
    }
    return map;
  }, [state.candidates, state.pollResults, state.governmentTenures, state.elections]);

  const colourFor = (name: string) => partyColours.get(name) ?? fallbackColour(name);

  const entries = useMemo(() => {
    const list: ArchiveEntry[] = [];
    (state.politicalEvents ?? []).forEach((event, index) => {
      list.push({ type: 'event', week: event.week, term: event.term, index, event });
    });
    (state.elections ?? []).forEach((election, index) => {
      list.push({ type: 'election', week: election.week, term: election.term, index, election });
    });
    (state.governmentTenures ?? []).forEach((tenure, index) => {
      list.push({ type: 'government', week: tenure.week, term: tenure.term, index, tenure });
    });
    // Strictly newest-first: week desc, term desc, government formed after election, then event.
    const order: Record<ArchiveEntry['type'], number> = { government: 0, election: 1, event: 2 };
    return list.sort((left, right) =>
      (right.week ?? 0) - (left.week ?? 0)
      || right.term - left.term
      || order[left.type] - order[right.type]
      || right.index - left.index);
  }, [state.politicalEvents, state.elections, state.governmentTenures]);

  const counts = useMemo(() => {
    const totals: Record<TimelineFilter, number> = { all: entries.length, elections: 0, governments: 0, parties: 0 };
    for (const entry of entries) totals[entryCategory(entry)] += 1;
    return totals;
  }, [entries]);

  const visibleEntries = useMemo(
    () => (filter === 'all' ? entries : entries.filter(entry => entryCategory(entry) === filter)),
    [entries, filter],
  );

  const lineage = useMemo(
    () => buildLineage(
      state.politicalEvents ?? [],
      colourFor,
      new Set(state.candidates.map(candidate => candidate.party)),
    ),
    // colourFor is derived from partyColours, so depend on that map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.politicalEvents, state.candidates, partyColours],
  );

  const dot = (colour: string | undefined, name: string) => (
    <span
      className="timeline-dot"
      style={{ backgroundColor: colour ?? fallbackColour(name) }}
      aria-hidden="true"
    />
  );

  const renderInlineParties = (
    names: readonly string[],
    options: { leadership?: boolean; colours?: Record<string, string> } = {},
  ) => (
    <span className="timeline-inline-list">
      {names.map((name, idx) => (
        <span key={`${name}:${idx}`} className={`timeline-inline-item${options.leadership ? ' is-person' : ''}`}>
          {idx > 0 && <span className="timeline-sep" aria-hidden="true">·</span>}
          {!options.leadership && dot(options.colours?.[name] ?? colourFor(name), name)}
          <span>{name}</span>
        </span>
      ))}
    </span>
  );

  const renderElection = (election: ArchivedElection, index: number) => {
    const ranked = partySort(election);
    const hasSeats = election.totalSeats !== undefined && election.parties.some(party => party.seats !== undefined);
    const top = ranked[0];
    const { winner, standings } = presidentialFinalStandings(election);
    const headline = election.presidential && winner
      ? `${winner.leader} elected president (${formatPercent(winner.percentage)})`
      : top && hasSeats && top.seats !== undefined
        ? `${top.party} wins ${top.seats} ${top.seats === 1 ? 'seat' : 'seats'} (${formatPercent(top.percentage)})`
        : top
          ? `${top.party} leads with ${formatPercent(top.percentage)}`
          : 'Election result archived';

    return (
      <li key={`election:${election.term}:${election.week}:${index}`} className="timeline-item is-election">
        <div className="timeline-date">
          <span className="timeline-date-main">{campaignDate(election.week)}</span>
          <span className="timeline-date-term">Term {election.term}</span>
        </div>
        <div className="timeline-rail" aria-hidden="true">
          <span className="timeline-marker is-election" />
        </div>
        <div className="timeline-content">
          <div className="timeline-row-head">
            <h3 className="timeline-headline">
              {headline}
              {election.early && <span className="timeline-kicker">Early</span>}
              {election.presidential && <span className="timeline-kicker">Presidential</span>}
            </h3>
            <button
              type="button"
              className="timeline-report-link"
              onClick={() => onElection(election.term)}
              aria-label={`Open election report for Term ${election.term}`}
            >
              Report <span aria-hidden="true">→</span>
            </button>
          </div>
          <div className="timeline-subline">
            {election.presidential ? (
              standings.slice(0, 3).map((row, idx) => (
                <span key={row.candidateId} className={`timeline-inline-item${row.isPlayer ? ' is-player' : ''}`}>
                  {idx > 0 && <span className="timeline-sep" aria-hidden="true">·</span>}
                  {dot(row.colour, row.party)}
                  <span>{row.leader}</span>
                  <span className="timeline-figure">{formatPercent(row.percentage)}</span>
                </span>
              ))
            ) : (
              ranked.slice(0, 3).map((party, idx) => (
                <span key={party.party} className={`timeline-inline-item${party.isPlayer ? ' is-player' : ''}`}>
                  {idx > 0 && <span className="timeline-sep" aria-hidden="true">·</span>}
                  {dot(party.colour, party.party)}
                  <span>{party.party}</span>
                  <span className="timeline-figure">
                    {hasSeats && party.seats !== undefined ? party.seats : formatPercent(party.percentage)}
                  </span>
                </span>
              ))
            )}
            {finite(election.turnout) && (
              <span className="timeline-inline-item is-muted">
                <span className="timeline-sep" aria-hidden="true">·</span>
                <span>Turnout {formatPercent(election.turnout)}</span>
              </span>
            )}
          </div>
        </div>
      </li>
    );
  };

  const renderGovernment = (tenure: GovernmentTenure, index: number) => {
    const leadParty = tenure.head?.party ?? tenure.parties[0];
    const leadColour = leadParty ? (tenure.partyColours?.[leadParty] ?? colourFor(leadParty)) : undefined;
    const majority = finite(tenure.mandatePercent) ? tenure.mandatePercent > MAJORITY_THRESHOLD : undefined;
    const heading = tenure.caretaker
      ? 'Caretaker administration'
      : tenure.head
        ? `${tenure.head.name} forms ${majority === true ? 'majority ' : majority === false ? 'minority ' : tenure.parties.length > 1 ? 'coalition ' : ''}government`
        : leadParty ? `${leadParty} forms government` : 'Government formed';

    return (
      <li key={`government:${tenure.term}:${tenure.week}:${index}`} className="timeline-item is-government">
        <div className="timeline-date">
          <span className="timeline-date-main">{campaignDate(tenure.week)}</span>
          <span className="timeline-date-term">Term {tenure.term}</span>
        </div>
        <div className="timeline-rail" aria-hidden="true">
          <span
            className={`timeline-marker is-government${tenure.caretaker ? ' is-caretaker' : ''}`}
            style={!tenure.caretaker && leadColour ? { backgroundColor: leadColour } : undefined}
          />
        </div>
        <div className="timeline-content">
          <div className="timeline-row-head">
            <h3 className="timeline-headline">
              {heading}
              {tenure.caretaker && <span className="timeline-kicker">Caretaker</span>}
            </h3>
          </div>
          {(tenure.parties.length > 0 || finite(tenure.mandatePercent)) && (
            <div className="timeline-subline">
              {tenure.parties.length > 0 && renderInlineParties(tenure.parties, { colours: tenure.partyColours })}
              {!tenure.caretaker && finite(tenure.mandatePercent) && (
                <span className="timeline-inline-item is-muted">
                  {tenure.parties.length > 0 && <span className="timeline-sep" aria-hidden="true">·</span>}
                  <span>{formatPercent(tenure.mandatePercent)} mandate</span>
                </span>
              )}
            </div>
          )}
        </div>
      </li>
    );
  };

  const renderEvent = (event: PoliticalEvent, index: number) => {
    const before = event.before ?? [];
    const after = event.after ?? [];
    const leadership = event.kind === 'leadership';
    const showChange = before.length > 0 || after.length > 0;
    const isAlert = event.kind === 'collapse' || event.kind === 'dissolution' || event.kind === 'snap';
    const partyForDot = !leadership ? (after[0] ?? before[0]) : undefined;
    const markerColour = !isAlert && partyForDot ? partyColours.get(partyForDot) : undefined;

    return (
      <li key={`event:${event.week}:${event.term}:${event.kind}:${index}`} className={`timeline-item is-event is-${event.kind}`}>
        <div className="timeline-date">
          <span className="timeline-date-main">{campaignDate(event.week)}</span>
          <span className="timeline-date-term">Term {event.term}</span>
        </div>
        <div className="timeline-rail" aria-hidden="true">
          <span
            className={`timeline-marker is-event${isAlert ? ' is-alert' : ''}`}
            style={markerColour ? { backgroundColor: markerColour } : undefined}
          />
        </div>
        <div className="timeline-content">
          <div className="timeline-row-head">
            <h3 className="timeline-headline">
              {event.title}
              <span className={`timeline-kicker${isAlert ? ' is-alert' : ''}`}>{KIND_LABELS[event.kind]}</span>
            </h3>
          </div>
          {showChange && (
            <div className="timeline-subline" aria-label="Party change">
              {before.length > 0 && renderInlineParties(before, { leadership })}
              {before.length > 0 && after.length > 0 && (
                <span className="timeline-arrow" aria-hidden="true">→</span>
              )}
              {after.length > 0 && renderInlineParties(after, { leadership })}
            </div>
          )}
        </div>
      </li>
    );
  };

  const empty = entries.length === 0 && !lineage;

  return (
    <section className="timeline site-tabular" aria-label="Political archive">
      <header className="timeline-header">
        <div>
          <p className="timeline-eyebrow">Political archive</p>
          <h2 className="timeline-title">The Campaign Chronicle</h2>
        </div>
        <p className="timeline-subtitle">
          {state.country ? `${state.country} · ` : ''}
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'} · newest first
        </p>
      </header>

      {entries.length > 0 && (
        <div className="timeline-filters" role="group" aria-label="Filter timeline">
          {FILTERS.map(item => (
            <button
              key={item.id}
              type="button"
              className="timeline-filter-btn"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
            >
              <span>{item.label}</span>
              <span className="timeline-filter-count">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      )}

      {lineage && (
        <details className="timeline-lineage-details" open={entries.length === 0 ? true : undefined}>
          <summary className="timeline-lineage-summary">
            <span className="timeline-lineage-title">Party lineage</span>
            <span className="timeline-lineage-meta">
              {lineage.nodes.length} {lineage.nodes.length === 1 ? 'party' : 'parties'}
              {lineage.edges.length > 0
                ? ` · ${lineage.edges.length} ${lineage.edges.length === 1 ? 'transition' : 'transitions'}`
                : ''}
            </span>
          </summary>
          <div className="timeline-lineage-body">
            <div className="timeline-lineage-scroll">
              <svg
                className="timeline-lineage-svg"
                width={lineage.width}
                height={lineage.height}
                viewBox={`0 0 ${lineage.width} ${lineage.height}`}
                role="img"
                aria-label="Party lineage diagram"
              >
                <defs>
                  <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M1 1 L7 4 L1 7 Z" fill="currentColor" />
                  </marker>
                </defs>
                {lineage.edges.map(edge => {
                  const source = lineage.nodeByName.get(edge.from);
                  const target = lineage.nodeByName.get(edge.to);
                  if (!source || !target) return null;
                  const x1 = PAD + source.depth * (NODE_WIDTH + COLUMN_GAP) + NODE_WIDTH;
                  const y1 = PAD + source.row * (NODE_HEIGHT + ROW_GAP) + NODE_HEIGHT / 2;
                  const x2 = PAD + target.depth * (NODE_WIDTH + COLUMN_GAP);
                  const y2 = PAD + target.row * (NODE_HEIGHT + ROW_GAP) + NODE_HEIGHT / 2;
                  const handle = Math.max(22, (x2 - x1) * 0.5);
                  const path = `M ${x1} ${y1} C ${x1 + handle} ${y1}, ${x2 - handle} ${y2}, ${x2} ${y2}`;
                  return (
                    <path
                      key={edge.id}
                      d={path}
                      className={`timeline-lineage-edge is-${edge.kind}`}
                      fill="none"
                      stroke={source.colour}
                      markerEnd={`url(#${markerId})`}
                    >
                      <title>{`${KIND_LABELS[edge.kind]}: ${edge.from} → ${edge.to} (${campaignDate(edge.week)})`}</title>
                    </path>
                  );
                })}
                {lineage.nodes.map(node => {
                  const x = PAD + node.depth * (NODE_WIDTH + COLUMN_GAP);
                  const y = PAD + node.row * (NODE_HEIGHT + ROW_GAP);
                  return (
                    <g key={node.name} className={`timeline-lineage-node${node.active ? ' is-active' : ''}`}>
                      <rect
                        x={x}
                        y={y}
                        width={NODE_WIDTH}
                        height={NODE_HEIGHT}
                        rx={4}
                        fill={node.colour}
                        fillOpacity={node.active ? 0.2 : 0.08}
                        stroke={node.colour}
                        strokeWidth={node.active ? 2 : 1.1}
                        strokeDasharray={node.active ? undefined : '4 3'}
                      />
                      <rect x={x} y={y} width={5} height={NODE_HEIGHT} rx={2} fill={node.colour} />
                      <text x={x + 14} y={y + 23} className="timeline-lineage-label">{truncate(node.name)}</text>
                      <title>{`${node.name}${node.active ? ' · active' : ''} · since ${campaignDate(node.firstWeek)}`}</title>
                    </g>
                  );
                })}
              </svg>
            </div>
            <div className="timeline-lineage-legend">
              <span><i className="timeline-legend-line is-split" aria-hidden="true" />Split / breakaway</span>
              <span><i className="timeline-legend-line is-merger" aria-hidden="true" />Merger</span>
              <span><i className="timeline-legend-node" aria-hidden="true" />Active party</span>
            </div>
          </div>
        </details>
      )}

      {empty ? (
        <p className="timeline-empty">No archived elections, governments or political events yet.</p>
      ) : visibleEntries.length === 0 ? (
        <p className="timeline-empty">No matching entries in this view yet.</p>
      ) : (
        <ol className="timeline-ledger" aria-label="Political archive, newest first">
          {visibleEntries.map(entry => {
            if (entry.type === 'election') return renderElection(entry.election, entry.index);
            if (entry.type === 'government') return renderGovernment(entry.tenure, entry.index);
            return renderEvent(entry.event, entry.index);
          })}
        </ol>
      )}
    </section>
  );
}
