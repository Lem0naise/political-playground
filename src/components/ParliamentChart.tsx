import { useMemo } from 'react';
import type { Candidate } from '@/types/game';
import { VALUES } from '@/types/game';
import { useReducedMotion } from '@/hooks/useReducedMotion';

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

interface Dot {
  party: string;
  colour: string;
  x: number;
  y: number;
  r: number;
  incumbent: boolean;
}

const CHAMBER_WIDTH = 720;
const CHAMBER_HEIGHT = 430;
const CENTRE_X = CHAMBER_WIDTH / 2;
const BASELINE_Y = 380;
const INNER_RADIUS = 70;
const OUTER_RADIUS = 330;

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
  for (const entry of [...floors].sort((a, b) => b.remainder - a.remainder)) {
    if (remaining <= 0) break;
    counts.set(entry.id, (counts.get(entry.id) ?? 0) + 1);
    remaining -= 1;
  }
  return { hasSeats, total, counts };
}

function allocateRows(totalDots: number, rows: number) {
  const radii = Array.from({ length: rows }, (_, index) =>
    INNER_RADIUS + (OUTER_RADIUS - INNER_RADIUS) * (rows === 1 ? 1 : index / (rows - 1)));
  const weights = radii.map(radius => radius);
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  const raw = weights.map(weight => totalDots * weight / weightSum);
  const counts = raw.map(value => Math.max(1, Math.floor(value)));
  let assigned = counts.reduce((sum, count) => sum + count, 0);
  if (assigned > totalDots) {
    let excess = assigned - totalDots;
    while (excess > 0) {
      const index = counts.map((count, i) => ({ count, i })).filter(entry => entry.count > 1)
        .sort((a, b) => (raw[b.i] - b.count) - (raw[a.i] - a.count))[0];
      if (!index) break;
      counts[index.i] -= 1;
      assigned -= 1;
      excess -= 1;
    }
  } else if (assigned < totalDots) {
    let remaining = totalDots - assigned;
    const order = [...raw.keys()].sort((a, b) => (raw[b] - counts[b]) - (raw[a] - counts[a]));
    let cursor = 0;
    while (remaining > 0) {
      const index = order[cursor % order.length];
      counts[index] += 1;
      remaining -= 1;
      cursor += 1;
    }
  }
  return radii.map((radius, index) => ({ radius, count: counts[index] }));
}

export default function ParliamentChart({ results, playerResult, incumbentGovernment, showLegend = false }: Props) {
  const reducedMotion = useReducedMotion();
  const sortedData = useMemo(() => {
    const social = VALUES.indexOf('prog_cons');
    const economic = VALUES.indexOf('soc_cap');
    const position = ({ candidate }: ResultRow) => 0.7 * candidate.vals[economic] + 0.3 * candidate.vals[social];
    return [...results].sort((a, b) => position(a) - position(b));
  }, [results]);

  const allocation = useMemo(() => dotAllocation(sortedData), [sortedData]);
  const dots = useMemo<Dot[]>(() => {
    const totalDots = allocation.total;
    if (totalDots <= 0) return [];
    const rows = Math.max(2, Math.min(16, Math.round(Math.sqrt(totalDots) * 0.55)));
    const rowLayout = allocateRows(totalDots, rows);
    const dotRadius = totalDots > 300 ? 3.4 : totalDots > 110 ? 4.4 : totalDots > 60 ? 5.2 : 6;
    const ordered: Array<{ party: string; colour: string; incumbent: boolean }> = [];
    for (const row of sortedData) {
      const count = allocation.counts.get(row.candidate.id) ?? 0;
      for (let i = 0; i < count; i++) {
        ordered.push({
          party: row.candidate.party,
          colour: row.candidate.colour || '#94a3b8',
          incumbent: incumbentGovernment?.includes(row.candidate.party) ?? false,
        });
      }
    }
    const positioned: Dot[] = [];
    let cursor = 0;
    for (const { radius, count } of rowLayout) {
      for (let i = 0; i < count && cursor < ordered.length; i++, cursor++) {
        const angle = count === 1 ? Math.PI / 2 : Math.PI - (i / (count - 1)) * Math.PI;
        positioned.push({
          ...ordered[cursor],
          x: CENTRE_X + radius * Math.cos(angle),
          y: BASELINE_Y - radius * Math.sin(angle),
          r: dotRadius,
        });
      }
    }
    return positioned;
  }, [sortedData, allocation, incumbentGovernment]);

  const hasSeats = allocation.hasSeats;
  const leader = playerResult
    ? hasSeats ? `${playerResult.seats ?? 0} seats` : `${playerResult.percentage.toFixed(1)}%`
    : hasSeats ? `${allocation.total} seats` : '100%';
  const leaderLabel = playerResult ? (hasSeats ? 'Your seats' : 'Your share') : (hasSeats ? 'Total seats' : 'Vote share');

  return (
    <div className="w-full">
      <div className="mx-auto w-full max-w-3xl">
        <svg
          viewBox={`0 0 ${CHAMBER_WIDTH} ${CHAMBER_HEIGHT}`}
          role="img"
          aria-label={hasSeats
            ? `Parliament chamber with ${allocation.total} seats represented by dots`
            : 'Parliament chamber with 100 dots showing vote share'}
          className={`mx-auto block w-full ${reducedMotion ? '' : 'transition-opacity'}`}
        >
          <title>{hasSeats ? 'Parliament seat dots' : 'Parliament vote-share dots'}</title>
          {dots.map((dot, index) => (
            <circle
              key={`${dot.party}:${index}`}
              cx={dot.x}
              cy={dot.y}
              r={dot.r}
              fill={dot.colour}
              stroke={dot.incumbent ? '#ffffff' : 'rgba(15,23,42,0.7)'}
              strokeWidth={dot.incumbent ? 1.4 : 0.6}
            >
              <title>{dot.party}</title>
            </circle>
          ))}
          <text
            x={CENTRE_X}
            y={BASELINE_Y + 24}
            textAnchor="middle"
            className="fill-slate-200"
            style={{ fontSize: 28, fontWeight: 900 }}
          >
            {leader}
          </text>
          <text
            x={CENTRE_X}
            y={BASELINE_Y + 40}
            textAnchor="middle"
            className="fill-slate-500"
            style={{ fontSize: 10, letterSpacing: '0.16em', textTransform: 'uppercase' }}
          >
            {leaderLabel}
          </text>
        </svg>
      </div>
      {showLegend && (
        <ul className="mx-auto mt-2 flex max-w-3xl flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-slate-300">
          {sortedData.filter(row => (allocation.counts.get(row.candidate.id) ?? 0) > 0).map(row => (
            <li key={row.candidate.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ backgroundColor: row.candidate.colour }} />
              {row.candidate.party}
              <span className="font-mono text-slate-400">
                {hasSeats ? `${allocation.counts.get(row.candidate.id)} seats` : `${row.percentage.toFixed(1)}%`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
