import { useMemo, useState } from 'react';
import { Candidate, VALUES } from '@/types/game';

type AxisKey = (typeof VALUES)[number];

const AXIS_META: Record<AxisKey, { label: string; left: string; right: string }> = {
  prog_cons: { label: 'Social Values', left: 'Progressive', right: 'Conservative' },
  nat_glob: { label: 'Worldview', left: 'Nationalist', right: 'Globalist' },
  env_eco: { label: 'Environment', left: 'Environment', right: 'Growth' },
  soc_cap: { label: 'Economy', left: 'Socialist', right: 'Capitalist' },
  pac_mil: { label: 'Security', left: 'Pacifist', right: 'Militarist' },
  auth_ana: { label: 'Authority', left: 'Authoritarian', right: 'Libertarian' },
  rel_sec: { label: 'Religion', left: 'Religious', right: 'Secular' },
};

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function getAxisValue(candidate: Candidate, key: AxisKey) {
  const idx = VALUES.indexOf(key);
  const raw = candidate.vals?.[idx];
  return typeof raw === 'number' ? raw : 0;
}

export default function IdeologyScatterPlot({
  candidates,
  className,
  title = 'Ideology Map',
  reference,
}: {
  candidates: Candidate[];
  className?: string;
  title?: string;
  reference?: { label: string; values: number[] };
}) {
  const [xAxis, setXAxis] = useState<AxisKey>('prog_cons');
  const [yAxis, setYAxis] = useState<AxisKey>('nat_glob');

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectParty = (id: number) => setSelectedId(previous => previous === id ? null : id);

  const axisOptions = useMemo(
    () =>
      VALUES.map((k) => ({
        key: k,
        label: `${AXIS_META[k].label} (${AXIS_META[k].left} - ${AXIS_META[k].right})`,
      })),
    []
  );

  const randomStrokeColors = useMemo(() => {
    const map = new Map<number, string>();
    candidates.forEach((c, idx) => {
      // Golden angle approximation for well-distributed hues
      const hue = (idx * 137.508) % 360;
      map.set(c.id, `hsl(${hue}, 85%, 65%)`);
    });
    return map;
  }, [candidates]);

  const points = useMemo(() => {
    const unique = new Map<number, Candidate>();
    candidates.forEach((c) => unique.set(c.id, c));
    return [...unique.values()]
      .map((c) => {
        const x = clamp(getAxisValue(c, xAxis), -100, 100);
        const y = clamp(getAxisValue(c, yAxis), -100, 100);
        return { c, x, y };
      })
      .sort((a, b) => {
        // Draw non-player first so player is on top.
        if (a.c.is_player && !b.c.is_player) return 1;
        if (!a.c.is_player && b.c.is_player) return -1;
        return a.c.party.localeCompare(b.c.party);
      });
  }, [candidates, xAxis, yAxis]);

  const selected = points.find(point => point.c.id === selectedId);
  const W = 520;
  const H = 360;
  const pad = 42;
  const innerW = W - pad * 2;
  const innerH = H - pad * 2;

  const toSvgX = (v: number) => pad + ((v + 100) / 200) * innerW;
  const toSvgY = (v: number) => pad + ((100 - v) / 200) * innerH;

  const moodPoint = reference
    ? {
        x: clamp(reference.values[VALUES.indexOf(xAxis)] ?? 0, -100, 100),
        y: clamp(reference.values[VALUES.indexOf(yAxis)] ?? 0, -100, 100),
      }
    : null;

  const ticks = [-100, -50, 0, 50, 100];
  const xMeta = AXIS_META[xAxis];
  const yMeta = AXIS_META[yAxis];

  const setAxisWithSwap = (next: AxisKey, which: 'x' | 'y') => {
    if (which === 'x') {
      if (next === yAxis) {
        setYAxis(xAxis);
      }
      setXAxis(next);
      return;
    }
    if (next === xAxis) {
      setXAxis(yAxis);
    }
    setYAxis(next);
  };

  return (
    <div className={className}>
      <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
        <div>
          <div className="campaign-status text-sm sm:text-base font-bold text-[var(--site-ink)]">{title}</div>

        </div>

        <div className="grid w-full gap-2 sm:grid-cols-2">
          <label className="min-w-0 flex-1 text-xs site-ink-secondary">
            X axis
            <select
              value={xAxis}
              onChange={(e) => setAxisWithSwap(e.target.value as AxisKey, 'x')}
              className="site-input mt-1 text-sm"
            >
              {axisOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label className="min-w-0 flex-1 text-xs site-ink-secondary">
            Y axis
            <select
              value={yAxis}
              onChange={(e) => setAxisWithSwap(e.target.value as AxisKey, 'y')}
              className="site-input mt-1 text-sm"
            >
              {axisOptions.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="bg-[var(--site-surface-muted)] border border-[var(--site-border)] rounded-lg p-2 sm:p-3">
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-[280px] sm:h-[320px]"
            role="img"
            aria-label={`${title}: ${xMeta.label} vs ${yMeta.label}`}
          >
            <rect x={0} y={0} width={W} height={H} fill="var(--site-surface)" rx={10} />

            {/* Grid */}
            {ticks.map((t) => (
              <g key={`grid-${t}`}>
                <line
                  x1={toSvgX(t)}
                  y1={pad}
                  x2={toSvgX(t)}
                  y2={H - pad}
                  stroke={t === 0 ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.18)'}
                  strokeWidth={t === 0 ? 1.2 : 1}
                />
                <line
                  x1={pad}
                  y1={toSvgY(t)}
                  x2={W - pad}
                  y2={toSvgY(t)}
                  stroke={t === 0 ? 'rgba(148,163,184,0.55)' : 'rgba(148,163,184,0.18)'}
                  strokeWidth={t === 0 ? 1.2 : 1}
                />
              </g>
            ))}

            {/* Tick labels */}
            {ticks.map((t) => (
              <g key={`tick-${t}`}>
                <text
                  x={toSvgX(t)}
                  y={H - 16}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--site-ink-secondary)"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace"
                >
                  {t}
                </text>
                <text
                  x={18}
                  y={toSvgY(t) + 3}
                  textAnchor="start"
                  fontSize={10}
                  fill="var(--site-ink-secondary)"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace"
                >
                  {t}
                </text>
              </g>
            ))}

            {/* Axis titles */}
            <text x={W / 2} y={18} textAnchor="middle" fontSize={12} fill="var(--site-accent-ink)">
              {yMeta.label}
            </text>
            <text x={W / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="var(--site-accent-ink)">
              {xMeta.label}
            </text>

            {/* End labels */}
            <text x={pad} y={H - pad + 14} textAnchor="start" fontSize={10} fill="var(--site-ink-secondary)">
              {xMeta.left}
            </text>
            <text x={W - pad} y={H - pad + 14} textAnchor="end" fontSize={10} fill="var(--site-ink-secondary)">
              {xMeta.right}
            </text>

            <text
              x={12}
              y={pad}
              textAnchor="start"
              fontSize={10}
              fill="var(--site-ink-secondary)"
              transform={`rotate(-90 12 ${pad})`}
            >
              {yMeta.right}
            </text>
            <text
              x={12}
              y={H - pad}
              textAnchor="start"
              fontSize={10}
              fill="var(--site-ink-secondary)"
              transform={`rotate(-90 12 ${H - pad})`}
            >
              {yMeta.left}
            </text>

            {/* Public mood marker */}
            {moodPoint && (
              <g>
                <line
                  x1={toSvgX(moodPoint.x) - 7}
                  y1={toSvgY(moodPoint.y)}
                  x2={toSvgX(moodPoint.x) + 7}
                  y2={toSvgY(moodPoint.y)}
                  stroke="var(--site-secondary-accent)"
                  strokeWidth={2}
                />
                <line
                  x1={toSvgX(moodPoint.x)}
                  y1={toSvgY(moodPoint.y) - 7}
                  x2={toSvgX(moodPoint.x)}
                  y2={toSvgY(moodPoint.y) + 7}
                  stroke="var(--site-secondary-accent)"
                  strokeWidth={2}
                />
                <circle cx={toSvgX(moodPoint.x)} cy={toSvgY(moodPoint.y)} r={11} fill="none" stroke="rgba(56,189,248,0.5)" strokeWidth={1.5} />
                <title>{`${reference?.label}\n${xMeta.label}: ${moodPoint.x.toFixed(0)}\n${yMeta.label}: ${moodPoint.y.toFixed(0)}`}</title>
              </g>
            )}

            {/* Points */}
            {points.map(({ c, x, y }) => {
              const cx = toSvgX(x);
              const cy = toSvgY(y);
              const r = c.is_player ? 9 : 7;
              return (
                <g key={c.id} className="cursor-pointer" onClick={() => selectParty(c.id)}
                  opacity={!selected || selected.c.id === c.id ? 1 : 0.35}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 4}
                    fill={c.is_player ? 'rgba(250,204,21,0.18)' : 'rgba(255,255,255,0.06)'}
                  />
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={c.colour || '#94a3b8'}
                    stroke={c.is_player ? 'rgba(250,204,21,0.95)' : (randomStrokeColors.get(c.id) || 'rgba(255,255,255,0.85)')}
                    strokeWidth={c.is_player ? 2.5 : 2}
                  >
                    <title>
                      {`${c.party}${c.is_player ? ' (You)' : ''}\n${xMeta.label}: ${x.toFixed(0)}\n${yMeta.label}: ${y.toFixed(0)}`}
                    </title>
                  </circle>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 border-t border-[var(--site-border)] pt-2">
          <p role="status" className="mb-2 text-sm site-tabular empty:hidden">
            {selected && <><strong>{selected.c.party}</strong> · {xMeta.label} {selected.x.toFixed(0)} · {yMeta.label} {selected.y.toFixed(0)}</>}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {moodPoint && (
              <div className="flex items-center gap-2 text-xs text-[var(--site-secondary-ink)] bg-[var(--site-surface-muted)] px-1.5 py-0.5 rounded border border-sky-700/50">
                <span className="w-3 h-3 flex-shrink-0 relative">
                  <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-sky-400" />
                  <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-sky-400" />
                </span>
                <span>{reference?.label} · {xMeta.label} {moodPoint.x.toFixed(0)} · {yMeta.label} {moodPoint.y.toFixed(0)}</span>
              </div>
            )}
            {points.map(({ c }) => (
              <button type="button" key={c.id} className="paper-control"
                aria-pressed={selectedId === c.id} onClick={() => selectParty(c.id)}>
                <span
                  className="w-3 h-3 rounded-full border-[1.5px] flex-shrink-0"
                  style={{
                    backgroundColor: c.colour || '#94a3b8',
                    borderColor: c.is_player ? 'rgba(250,204,21,0.95)' : (randomStrokeColors.get(c.id) || 'rgba(255,255,255,0.85)')
                  }}
                ></span>
                <span className={c.is_player ? 'text-[var(--site-accent-ink)] font-semibold' : ''}>{c.party}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
