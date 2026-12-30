import { useMemo, useState } from 'react';
import '../app/parliament.css';
import type { Candidate } from '@/types/game';
import { VALUES } from '@/types/game';

interface ResultRow {
  candidate: Candidate;
  percentage: number;
  seats?: number;
}

interface Props {
  results: ResultRow[];
  playerResult?: ResultRow;
  incumbentGovernment?: string[];
  showLegend?: boolean;
}

interface PartyPath {
  id: number;
  party: string;
  colour: string;
  seats: number;
  percentage: number;
  d: string;
}

const W = 300;
const R = 146;
const CX = 150;
const CY = 152;

/** Rows of dots for a hemicycle: the fewest rows that hold every seat. */
function hemicycleRows(n: number) {
  const IN = n < 60 ? 0.5 : 0.44;
  let k = 1;
  let r: number[] = [];
  let d = 0.3;
  let capacity: number[] = [];
  for (;;) {
    d = k > 1 ? (1 - IN) / (k - 1) : 0.3;
    r = Array.from({ length: k }, (_, i) => k > 1 ? IN + i * d : 1);
    capacity = r.map(x => Math.floor(Math.PI * x / d) + 1);
    if (capacity.reduce((sum, value) => sum + value, 0) >= n || k > 60) break;
    k++;
  }
  const total = r.reduce((sum, value) => sum + value, 0);
  const out = r.map(x => Math.floor(n * x / total));
  let left = n - out.reduce((sum, value) => sum + value, 0);
  for (let i = k - 1; left > 0; i = (i + k - 1) % k) {
    out[i]++;
    left--;
  }
  const gap = Math.min(
    k > 1 ? (1 - IN) / (k - 1) : 0.3,
    ...r.map((x, i) => out[i] > 1 ? Math.PI * x / (out[i] - 1) : 9),
  );
  return { r, out, dot: Math.min(0.42 * gap, 0.06) };
}

/**
 * One path per party, with dots filled left to right across rows. Sorting the
 * dots by angle first and then taking each party's seats in order keeps every
 * party as one contiguous ideological wedge rather than repeating bands.
 */
function dots(P: Array<{ id: number; colour: string; seats: number; percentage: number; party: string }>, n: number): PartyPath[] {
  const { r, out, dot } = hemicycleRows(n);
  const k = R / (1 + 2 * dot);
  const points: Array<[number, number]> = [];
  for (let i = 0; i < r.length; i++) {
    for (let j = 0; j < out[i]; j++) {
      const a = out[i] > 1 ? j / (out[i] - 1) : 0.5;
      points.push([a, r[i]]);
    }
  }
  points.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let at = 0;
  const q = dot * k;
  const f = (value: number) => value.toFixed(2);
  return P.map(party => {
    let d = '';
    for (let j = 0; j < party.seats; j++) {
      const [a, radius] = points[at++];
      const t = Math.PI * (1 - a);
      const x = CX + Math.cos(t) * radius * k;
      const y = CY - Math.sin(t) * radius * k;
      d += `M${f(x - q)} ${f(y - q)}a${f(q)} ${f(q)} 0 1 0 ${f(2 * q)} 0a${f(q)} ${f(q)} 0 1 0 ${f(-2 * q)} 0`;
    }
    return {
      ...party,
      d,
    };
  });
}

/** For very large chambers: one contiguous block per party, as wide as its share. */
function blocks(P: Array<{ id: number; colour: string; seats: number; percentage: number; party: string }>, n: number): PartyPath[] {
  let start = 0;
  const at = (a: number, radius: number) => {
    const t = Math.PI * (1 - a);
    return `${(CX + Math.cos(t) * radius).toFixed(2)} ${(CY - Math.sin(t) * radius).toFixed(2)}`;
  };
  const inner = R * 0.42;
  return P.map(party => {
    const a = start / n;
    start += party.seats;
    const b = start / n;
    return {
      ...party,
      d: `M${at(a, R)}A${R} ${R} 0 0 1 ${at(b, R)}L${at(b, inner)}A${inner} ${inner} 0 0 0 ${at(a, inner)}Z`,
    };
  });
}

function dotAllocation(results: ResultRow[]) {
  const hasSeats = results.some(result => result.seats !== undefined);
  if (hasSeats) {
    const counts = new Map<number, number>();
    for (const result of results) {
      const seats = Math.max(0, Math.round(result.seats ?? 0));
      if (seats > 0) counts.set(result.candidate.id, seats);
    }
    return { hasSeats, total: [...counts.values()].reduce((sum, count) => sum + count, 0), counts };
  }
  const total = 100;
  const raw = results.map(result => ({ id: result.candidate.id, raw: Math.max(0, result.percentage) }));
  const counts = new Map<number, number>();
  const floors = raw.map(entry => {
    const value = Math.floor(entry.raw);
    counts.set(entry.id, value);
    return { ...entry, remainder: entry.raw - value };
  });
  let remaining = total - [...counts.values()].reduce((sum, count) => sum + count, 0);
  for (const entry of [...floors].sort((a, b) => b.remainder - a.remainder || b.raw - a.raw || a.id - b.id)) {
    if (remaining <= 0) break;
    counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
    remaining -= 1;
  }
  return { hasSeats, total, counts };
}

export default function ParliamentChart({ results, playerResult, incumbentGovernment = [], showLegend = false }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [hoverId, setHoverId] = useState<number | null>(null);
  const [governmentActive, setGovernmentActive] = useState(false);

  // Same left/right ordering as the original ideological chart: 70% economic
  // axis + 30% social axis, with a stable name tie-break.
  const sortedData = useMemo(() => {
    const social = VALUES.indexOf('prog_cons');
    const economic = VALUES.indexOf('soc_cap');
    const position = ({ candidate }: ResultRow) => 0.7 * candidate.vals[economic] + 0.3 * candidate.vals[social];
    return [...results].sort((a, b) => position(a) - position(b) || a.candidate.party.localeCompare(b.candidate.party));
  }, [results]);

  const allocation = useMemo(() => dotAllocation(sortedData), [sortedData]);

  const parties = useMemo(() => sortedData
    .map(row => ({
      id: row.candidate.id,
      party: row.candidate.party,
      colour: row.candidate.colour || '#94a3b8',
      seats: allocation.counts.get(row.candidate.id) ?? 0,
      percentage: row.percentage,
    }))
    .filter(party => party.seats > 0), [sortedData, allocation]);

  const paths = useMemo(() => allocation.total > 1000 ? blocks(parties, allocation.total) : dots(parties, allocation.total),
    [parties, allocation.total]);

  const hasSeats = allocation.hasSeats;
  const majority = Math.floor(allocation.total / 2) + 1;
  const activeId = hoverId ?? (parties.some(party => party.id === selectedId) ? selectedId : null);
  const toggleParty = (id: number) => {
    setGovernmentActive(false);
    setHoverId(null);
    setSelectedId(previous => previous === id ? null : id);
  };
  const activeParty = activeId === null ? undefined : paths.find(party => party.id === activeId);

  // Parties currently in government stay highlighted together when the
  // Government control is active, mirroring a selected-party dot highlight.
  const governmentParties = useMemo(() => {
    if (!incumbentGovernment.length) return [];
    const names = new Set(incumbentGovernment);
    return parties.filter(party => names.has(party.party));
  }, [parties, incumbentGovernment]);
  const governmentIds = useMemo(() => new Set(governmentParties.map(party => party.id)), [governmentParties]);
  const governmentSeats = governmentParties.reduce((sum, party) => sum + party.seats, 0);
  const governmentShare = governmentParties.reduce((sum, party) => sum + party.percentage, 0);
  const governmentShown = governmentActive && governmentParties.length > 0;
  const highlightedIds = activeId !== null ? new Set([activeId]) : governmentShown ? governmentIds : null;
  const governmentMeta = hasSeats
    ? `${governmentSeats} ${governmentSeats === 1 ? 'seat' : 'seats'}`
    : `${governmentShare.toFixed(1)}% vote`;
  const governmentDetail = governmentParties
    .map(party => `${party.party} (${hasSeats ? `${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}` : `${party.percentage.toFixed(1)}%`})`)
    .join(' · ');

  const firstLine = activeParty
    ? hasSeats ? String(activeParty.seats) : `${activeParty.percentage.toFixed(1)}%`
    : governmentShown
      ? hasSeats ? String(governmentSeats) : `${governmentShare.toFixed(1)}%`
      : hasSeats ? String(allocation.total)
        : playerResult ? `${playerResult.percentage.toFixed(1)}%` : '100%';
  const secondLine = activeParty
    ? activeParty.party
    : governmentShown
      ? hasSeats
        ? governmentParties.length === 1 ? 'government seat' : 'government seats'
        : 'government vote'
      : hasSeats ? 'seats'
        : playerResult ? 'your vote share' : 'vote share';
  const thirdLine = activeParty
    ? hasSeats ? `${(activeParty.seats / Math.max(1, allocation.total) * 100).toFixed(1)}% of seats` : 'vote share'
    : governmentShown
      ? hasSeats
        ? `${(governmentSeats / Math.max(1, allocation.total) * 100).toFixed(1)}% of seats`
        : `${governmentParties.length} ${governmentParties.length === 1 ? 'party' : 'parties'}`
      : hasSeats ? `majority: ${majority}`
        : '1 dot ≈ 1%';

  const ariaLabel = hasSeats
    ? `Parliament diagram: ${paths.map(party => `${party.party} ${party.seats}`).join(', ')}${governmentParties.length ? `. Government: ${governmentDetail}` : ''}`
    : `Vote-share diagram: ${parties.map(party => `${party.party} ${party.percentage.toFixed(1)}%`).join(', ')}${governmentParties.length ? `. Government: ${governmentDetail}` : ''}`;

  return (
    <div className="w-full">
      <div className="mx-auto w-full max-w-lg">
        <svg
          viewBox={`0 0 ${W} 168`}
          role="img"
          aria-label={ariaLabel}
          className="mx-auto block w-full touch-manipulation"
        >
          <title>{hasSeats ? `Parliament: ${allocation.total} seats` : 'Vote share'}</title>
          {paths.map(party => (
            <path
              key={party.id}
              d={party.d}
              fill={party.colour}
              stroke="transparent"
              strokeWidth={1.5}
              className={`cursor-pointer transition-opacity duration-150 ${highlightedIds !== null && !highlightedIds.has(party.id) ? 'opacity-20' : 'opacity-100'}`}
              onPointerEnter={event => { if (event.pointerType === 'mouse') setHoverId(party.id); }}
              onPointerLeave={() => setHoverId(null)}
              onClick={() => toggleParty(party.id)}
            />
          ))}
          <path className="stroke-slate-500" d={`M${CX} 0V8`} strokeWidth={1.2} fill="none" aria-hidden="true" />
          <text x={CX} y={121} textAnchor="middle" className="pointer-events-none fill-[var(--site-ink)]"
            style={{ fontSize: hasSeats ? 22 : 18, fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>
            {firstLine}
          </text>
          <text x={CX} y={136} textAnchor="middle" className="pointer-events-none fill-[var(--site-ink-secondary)]"
            style={{ fontSize: 11, fontWeight: 600 }}>
            {secondLine}
          </text>
          <text x={CX} y={150} textAnchor="middle" className="pointer-events-none fill-[var(--site-muted)]"
            style={{ fontSize: 10 }}>
            {thirdLine}
          </text>
        </svg>
      </div>
      {governmentParties.length > 0 && (
        <div className="parliament-government">
          <button
            type="button"
            className="parliament-government-btn"
            aria-pressed={governmentShown}
            title={governmentShown ? 'Stop highlighting government parties' : 'Highlight parties in government'}
            onClick={() => {
              setHoverId(null);
              setSelectedId(null);
              setGovernmentActive(previous => !previous);
            }}
          >
            <span className="parliament-government-icon" aria-hidden="true" />
            <span>Government</span>
            <span className="parliament-government-meta">{governmentMeta}</span>
          </button>
          {governmentShown && (
            <p className="parliament-government-list" role="status">
              {governmentDetail}
            </p>
          )}
        </div>
      )}
      {showLegend && (
        <ul className="mx-auto mt-3 flex max-w-2xl flex-wrap justify-center gap-x-3 gap-y-1 text-xs site-ink-secondary" aria-label="Parties in ideological order">
          {parties.map(party => (
            <li key={party.id}>
              <button
                type="button"
                className="inline-flex min-h-8 items-center gap-1.5 rounded px-1.5 py-1 text-inherit hover:bg-[var(--site-surface-muted)] focus-visible:outline-2 focus-visible:outline-[var(--site-focus)]"
                onPointerEnter={event => { if (event.pointerType === 'mouse') setHoverId(party.id); }}
                onPointerLeave={() => setHoverId(null)}
                onClick={() => toggleParty(party.id)}
                aria-pressed={selectedId === party.id}
              >
                <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ backgroundColor: party.colour }} />
                {party.party}
                <span className="tabular-nums site-muted">
                  {hasSeats ? `${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}` : `${party.percentage.toFixed(1)}%`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
