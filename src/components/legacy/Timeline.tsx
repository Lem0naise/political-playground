import { useId, useMemo } from 'react';
import { campaignDate } from '@/lib/campaignCalendar';
import type { GameState } from '@/types/game';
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

interface TimelineProps {
  state: GameState;
  onElection: (term: number) => void;
}

type ArchiveEntry =
  | { type: 'event'; week: number; term: number; index: number; event: PoliticalEvent }
  | { type: 'election'; week: number; term: number; index: number; election: ArchivedElection }
  | { type: 'government'; week: number; term: number; index: number; tenure: NonNullable<GameState['governmentTenures']>[number] };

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

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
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

function presidentialWinner(election: ArchivedElection) {
  const presidential = election.presidential;
  if (!presidential) return undefined;
  for (const round of [presidential.thirdRound, presidential.secondRound, presidential.firstRound]) {
    const row = round?.results.find(result => result.candidateId === presidential.winnerId);
    if (row) return row;
  }
  return undefined;
}

function formatPercent(value: number): string {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : '—';
}

export default function Timeline({ state, onElection }: TimelineProps) {
  const markerId = `timeline-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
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
    const order: Record<ArchiveEntry['type'], number> = { event: 0, election: 1, government: 2 };
    return list.sort((left, right) =>
      (left.week ?? 0) - (right.week ?? 0)
      || left.term - right.term
      || order[left.type] - order[right.type]
      || left.index - right.index);
  }, [state.politicalEvents, state.elections, state.governmentTenures]);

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

  const swatch = (colour: string | undefined, name: string) => (
    <span
      className="timeline-swatch"
      style={{ backgroundColor: colour ?? fallbackColour(name) }}
      aria-hidden="true"
    />
  );

  const renderPartyChips = (names: readonly string[], leadership = false) => (
    <span className="timeline-change">
      {names.map(name => (
        <span key={name} className={`timeline-chip${leadership ? ' is-person' : ''}`}>
          {!leadership && swatch(colourFor(name), name)}
          {name}
        </span>
      ))}
    </span>
  );

  const renderElection = (election: ArchivedElection, index: number) => {
    const ranked = partySort(election);
    const top = ranked[0];
    const winner = presidentialWinner(election);
    const headline = election.presidential && winner
      ? `${winner.leader} elected president`
      : top
        ? `${top.party} leads with ${formatPercent(top.percentage)}`
        : 'Election result archived';
    return (
      <li key={`election:${election.term}:${election.week}:${index}`} className="timeline-entry timeline-entry-election">
        <div className="timeline-date">
          <span>{campaignDate(election.week)}</span>
          <span>Term {election.term}</span>
        </div>
        <div className="timeline-entry-body">
          <div className="timeline-meta">
            <span className="timeline-kind is-election">Election</span>
            {election.early && <span className="timeline-badge">Early</span>}
            {election.presidential && <span className="timeline-badge">Presidential</span>}
          </div>
          <h3 className="timeline-headline">{headline}</h3>
          {election.presidential && winner && (
            <p className="timeline-dek">{winner.leader} · {winner.party}</p>
          )}
          {ranked.length > 0 && (
            <ul className="timeline-party-list" aria-label={`Election results for term ${election.term}`}>
              {ranked.slice(0, 3).map(party => (
                <li key={party.party} className={party.isPlayer ? 'is-player' : undefined}>
                  {swatch(party.colour, party.party)}
                  <span className="timeline-party-name">{party.party}</span>
                  <span className="timeline-party-leader">{party.leader}</span>
                  <span className="timeline-party-figure">
                    {formatPercent(party.percentage)}
                    {party.seats !== undefined && election.totalSeats !== undefined
                      ? ` · ${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="timeline-entry-foot">
            {Number.isFinite(election.turnout) && (
              <span className="timeline-turnout">Turnout {formatPercent(election.turnout)}</span>
            )}
            <button
              type="button"
              className="timeline-election-link"
              onClick={() => onElection(election.term)}
              aria-label={`Open archived election for term ${election.term}`}
            >
              View Term {election.term} election <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </li>
    );
  };

  const renderGovernment = (
    tenure: NonNullable<GameState['governmentTenures']>[number],
    index: number,
  ) => {
    const leadParty = tenure.parties[0];
    const heading = tenure.caretaker
      ? 'Caretaker administration'
      : tenure.head
        ? `${tenure.head.name} leads government`
        : leadParty ? `${leadParty} government` : 'Government';
    return (
      <li key={`government:${tenure.term}:${tenure.week}:${index}`} className="timeline-entry timeline-entry-government">
        <div className="timeline-date">
          <span>{campaignDate(tenure.week)}</span>
          <span>Term {tenure.term}</span>
        </div>
        <div className="timeline-entry-body">
          <div className="timeline-meta">
            <span className="timeline-kind is-government">Government</span>
            {tenure.caretaker && <span className="timeline-badge">Caretaker</span>}
          </div>
          <h3 className="timeline-headline">{heading}</h3>
          {tenure.head && !tenure.caretaker && (
            <p className="timeline-dek">{tenure.head.name} · {tenure.head.party}</p>
          )}
          {tenure.parties.length > 0 && (
            <div className="timeline-change">
              {tenure.parties.map(party => (
                <span key={party} className="timeline-chip">
                  {swatch(tenure.partyColours?.[party] ?? colourFor(party), party)}
                  {party}
                </span>
              ))}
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
    return (
      <li key={`event:${event.week}:${event.term}:${event.kind}:${index}`} className={`timeline-entry timeline-entry-event is-${event.kind}`}>
        <div className="timeline-date">
          <span>{campaignDate(event.week)}</span>
          <span>Term {event.term}</span>
        </div>
        <div className="timeline-entry-body">
          <div className="timeline-meta">
            <span className={`timeline-kind is-${event.kind}`}>{KIND_LABELS[event.kind]}</span>
          </div>
          <h3 className="timeline-headline">{event.title}</h3>
          {showChange && (
            <div className="timeline-event-change" aria-label="Party change">
              {before.length > 0 && renderPartyChips(before, leadership)}
              {before.length > 0 && after.length > 0 && <span className="timeline-arrow" aria-hidden="true">→</span>}
              {after.length > 0 && renderPartyChips(after, leadership)}
            </div>
          )}
        </div>
      </li>
    );
  };

  const empty = entries.length === 0 && !lineage;

  return (
    <section className="timeline site-tabular" aria-label="Political archive">
      <header className="timeline-masthead">
        <p className="timeline-eyebrow">Political archive</p>
        <h2>The Campaign Chronicle</h2>
        <p className="timeline-subtitle">
          {state.country ? `${state.country} · ` : ''}
          {entries.length} {entries.length === 1 ? 'entry' : 'entries'} · chronological
        </p>
      </header>

      {lineage && (
        <section className="timeline-lineage" aria-label="Party lineage">
          <div className="timeline-lineage-head">
            <div>
              <h2>Party lineage</h2>
              <p>Arrows show splits, breakaways and mergers recorded in the archive.</p>
            </div>
            <span className="timeline-lineage-count">
              {lineage.nodes.length} {lineage.nodes.length === 1 ? 'party' : 'parties'}
            </span>
          </div>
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
        </section>
      )}

      {empty ? (
        <p className="timeline-empty">No archived elections, governments or political events yet.</p>
      ) : (
        <ol className="timeline-archive" aria-label="Chronological political archive">
          {entries.map(entry => {
            if (entry.type === 'election') return renderElection(entry.election, entry.index);
            if (entry.type === 'government') return renderGovernment(entry.tenure, entry.index);
            return renderEvent(entry.event, entry.index);
          })}
        </ol>
      )}
    </section>
  );
}
