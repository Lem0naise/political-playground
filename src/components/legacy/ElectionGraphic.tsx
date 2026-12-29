import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ArchivedElection } from '@/types/legacy';
import {
  buildElectionGraphicModel,
  graphicDimensions,
  graphicFileName,
  graphicShareText,
  layoutHemicycle,
  renderElectionGraphic,
  type ElectionChamberData,
  type ElectionGraphicModel,
  type GraphicLayout,
  type GraphicRenderOptions,
  type GraphicSize,
  type GraphicTheme,
} from '@/lib/electionGraphic';
import { getCurrentTheme } from '@/lib/theme';
import { getCountryDistrictsForMode, loadCountryMap } from '@/lib/districts';
import './graphic.css';

function mapGeometryReady(country: string, mode: ArchivedElection['mode']): boolean {
  const config = getCountryDistrictsForMode(country, mode);
  if (!config || !config.districts.length) return true;
  return config.districts.every(district => typeof district.path === 'string' && district.path.length > 0);
}

interface Option<T extends string> {
  value: T;
  label: string;
}

function OptionGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<Option<T>>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="election-graphic-export-group">
      <legend>{label}</legend>
      <div className="election-graphic-segmented" role="group" aria-label={label}>
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function ShareBar({ model }: { model: ElectionGraphicModel }) {
  return (
    <div className="election-graphic-share" aria-hidden="true">
      <div className="election-graphic-share-track">
        {model.shareSegments.map(segment => (
          <i
            key={segment.key}
            style={{ width: `${segment.fraction * 100}%`, backgroundColor: segment.colour }}
          />
        ))}
      </div>
      {model.shareMarker !== null && (
        <span className="election-graphic-share-marker" style={{ left: `${model.shareMarker * 100}%` }} />
      )}
    </div>
  );
}

function ChamberSvg({ chamber }: { chamber: ElectionChamberData }) {
  const width = 360;
  const height = 196;
  const layout = useMemo(
    () => layoutHemicycle(chamber.parties, width, height, 10),
    [chamber.parties],
  );
  const valueSize = Math.max(22, layout.radius * 0.19);
  const labelSize = Math.max(11, layout.radius * 0.075);
  const noteSize = Math.max(9.5, layout.radius * 0.062);
  return (
    <div className="election-graphic-map-wrap election-graphic-chamber-wrap">
      <svg
        className="election-graphic-chamber"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={chamber.ariaLabel}
      >
        <title>{chamber.ariaLabel}</title>
        {layout.seats.map((seat, index) => (
          <circle
            key={`${seat.key}:${index}`}
            cx={seat.x}
            cy={seat.y}
            r={Math.max(1.8, seat.radius)}
            fill={seat.colour}
          />
        ))}
        <text
          x={layout.centerX}
          y={layout.centerY - layout.radius * 0.22}
          textAnchor="middle"
          className="election-graphic-chamber-value"
          style={{ fontSize: valueSize }}
        >
          {chamber.centerValue}
        </text>
        <text
          x={layout.centerX}
          y={layout.centerY - layout.radius * 0.08}
          textAnchor="middle"
          className="election-graphic-chamber-label"
          style={{ fontSize: labelSize }}
        >
          {chamber.centerLabel}
        </text>
        <text
          x={layout.centerX}
          y={layout.centerY + layout.radius * 0.035}
          textAnchor="middle"
          className="election-graphic-chamber-note"
          style={{ fontSize: noteSize }}
        >
          {chamber.centerNote}
        </text>
      </svg>
    </div>
  );
}

type ShareNavigator = Navigator & {
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
};

function browserCapabilities(): { copy: boolean; share: boolean } {
  let copy = false;
  let share = false;
  if (typeof navigator === 'undefined') return { copy, share };
  try {
    copy = typeof ClipboardItem !== 'undefined'
      && !!navigator.clipboard
      && typeof navigator.clipboard.write === 'function';
  } catch {
    copy = false;
  }
  try {
    const nav = navigator as ShareNavigator;
    if (typeof nav.share === 'function' && typeof File === 'function') {
      if (typeof nav.canShare === 'function') {
        const probe = new File([new Blob()], 'election-graphic.png', { type: 'image/png' });
        share = nav.canShare({ files: [probe] });
      } else {
        share = true;
      }
    }
  } catch {
    share = false;
  }
  return { copy, share };
}

const LAYOUT_OPTIONS: Array<Option<GraphicLayout>> = [
  { value: 'map', label: 'Map' },
  { value: 'results', label: 'Results' },
];

const SIZE_OPTIONS: Array<Option<GraphicSize>> = [
  { value: 'landscape', label: '1600 × 900' },
  { value: 'square', label: '1200 × 1200' },
];

const THEME_OPTIONS: Array<Option<GraphicTheme>> = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function ElectionGraphic({ election }: { election: ArchivedElection }) {
  const [mapTick, setMapTick] = useState(0);
  const geometryReady = useMemo(
    () => mapGeometryReady(election.country, election.mode),
    [election.country, election.mode, mapTick],
  );
  const model = useMemo(() => buildElectionGraphicModel(election), [election, mapTick]);
  const titleId = useId();
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [layout, setLayout] = useState<GraphicLayout>('map');
  const [size, setSize] = useState<GraphicSize>('landscape');
  const [theme, setTheme] = useState<GraphicTheme>(() => getCurrentTheme());
  const [exportOpen, setExportOpen] = useState(false);
  const [capabilities, setCapabilities] = useState({ copy: false, share: false });
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const dimensions = graphicDimensions(size);
  const exportOptions = useMemo<GraphicRenderOptions>(
    () => ({ layout, size, theme }),
    [layout, size, theme],
  );

  useEffect(() => {
    setCapabilities(browserCapabilities());
  }, []);

  useEffect(() => {
    if (geometryReady) return;
    let cancelled = false;
    loadCountryMap(election.country)
      .then(() => {
        if (!cancelled) setMapTick(value => value + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [election.country, geometryReady]);

  useEffect(() => {
    if (!exportOpen) return;
    const canvas = previewRef.current;
    if (!canvas) return;
    let cancelled = false;
    const draw = () => {
      if (!cancelled && previewRef.current) {
        renderElectionGraphic(previewRef.current, model, exportOptions);
      }
    };
    draw();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(draw).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [exportOpen, model, exportOptions]);

  const exportBlob = useCallback(async (): Promise<Blob> => {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready.catch(() => {});
    }
    const canvas = document.createElement('canvas');
    renderElectionGraphic(canvas, model, exportOptions);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('Could not create the PNG image.'));
      }, 'image/png');
    });
  }, [exportOptions, model]);

  const handleDownload = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Preparing PNG…');
    try {
      const blob = await exportBlob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = graphicFileName(election, exportOptions);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('PNG downloaded.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not export the PNG.');
    } finally {
      setBusy(false);
    }
  }, [busy, election, exportBlob, exportOptions]);

  const handleCopy = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Copying PNG…');
    try {
      const blob = await exportBlob();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setStatus('PNG copied to clipboard.');
    } catch {
      setStatus('Could not copy the PNG. Try downloading it instead.');
    } finally {
      setBusy(false);
    }
  }, [busy, exportBlob]);

  const handleShare = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setStatus('Preparing share…');
    try {
      const blob = await exportBlob();
      const file = new File([blob], graphicFileName(election, exportOptions), { type: 'image/png' });
      const nav = navigator as ShareNavigator;
      if (!nav.share) throw new Error('Sharing is not supported on this device.');
      if (nav.canShare && !nav.canShare({ files: [file] })) {
        throw new Error('Image sharing is not supported on this device.');
      }
      await nav.share({ files: [file], title: graphicShareText(model), text: graphicShareText(model) });
      setStatus('Shared.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setStatus('');
      } else {
        setStatus(error instanceof Error ? error.message : 'Could not share the PNG.');
      }
    } finally {
      setBusy(false);
    }
  }, [busy, election, exportBlob, exportOptions, model]);

  const visualIsMap = geometryReady && !!model.map?.units.length;
  const visualIsChamber = !visualIsMap && !!model.chamber;
  const meta = [model.electionLabel, model.modeLabel, model.roundLabel].filter(Boolean).join(' · ');

  return (
    <section className="election-graphic" aria-labelledby={titleId}>
      <header className="election-graphic-head">
        <div className="election-graphic-heading">
          <p className="election-graphic-eyebrow">
            <span>Term {model.term} · {model.dateLabel}</span>
            {model.early && <span className="election-graphic-early">Early election</span>}
          </p>
          <h3 id={titleId} className="election-graphic-title">{model.countryName}</h3>
          <p className="election-graphic-meta">{meta}</p>
        </div>
        {model.winner && (
          <div className="election-graphic-winner" style={{ borderLeftColor: model.winner.colour }}>
            <span className="election-graphic-winner-label">{model.winnerLabel}</span>
            <strong>{model.kind === 'presidential' ? model.winner.leader : model.winner.party}</strong>
            <span>
              {model.kind === 'presidential'
                ? `${model.winner.party} · ${model.winner.primaryText}`
                : `${model.winner.leader ? `${model.winner.leader} · ` : ''}${model.winner.primaryText}`}
            </span>
          </div>
        )}
      </header>

      <dl className="election-graphic-stats">
        {model.stats.map(stat => (
          <div key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>
              {stat.value}
              {stat.note && <small>{stat.note}</small>}
            </dd>
          </div>
        ))}
      </dl>

      <div className="election-graphic-layout">
        <figure className="election-graphic-visual">
          {visualIsMap && model.map ? (
            <>
              <div className="election-graphic-map-wrap">
                <svg
                  className="election-graphic-map"
                  viewBox="0 0 1000 700"
                  role="img"
                  aria-label={model.map.ariaLabel}
                  preserveAspectRatio="xMidYMid meet"
                >
                  <title>{model.map.ariaLabel}</title>
                  {model.map.units.map(unit => (
                    <path
                      key={unit.id}
                      d={unit.path}
                      fill={unit.colour ?? undefined}
                      className={`election-graphic-map-unit${unit.colour ? '' : ' is-neutral'}`}
                      strokeWidth={0.6}
                      vectorEffect="non-scaling-stroke"
                    >
                      <title>{unit.title}</title>
                    </path>
                  ))}
                </svg>
              </div>
              {model.map.legend.length > 0 && (
                <ul className="election-graphic-legend" aria-label="Map legend">
                  {model.map.legend.map(item => (
                    <li key={item.key}>
                      <span
                        className={`election-graphic-swatch${item.colour ? '' : ' is-neutral'}`}
                        style={item.colour ? { backgroundColor: item.colour } : undefined}
                        aria-hidden="true"
                      />
                      <span className="election-graphic-legend-label">{item.label}</span>
                      <span className="election-graphic-legend-count">{item.countText}</span>
                    </li>
                  ))}
                </ul>
              )}
              <figcaption className="election-graphic-caption">{model.map.caption}</figcaption>
            </>
          ) : visualIsChamber && model.chamber ? (
            <>
              <ChamberSvg chamber={model.chamber} />
              <figcaption className="election-graphic-caption">{model.chamber.caption}</figcaption>
            </>
          ) : (
            <p className="election-graphic-empty">
              {geometryReady ? 'No map data is available for this election.' : 'Loading map…'}
            </p>
          )}
        </figure>

        <section className="election-graphic-results" aria-label="Election results">
          <div className="election-graphic-results-head">
            <h4>{model.kind === 'national' ? 'National results' : 'Results'}</h4>
            <span>{model.resultsHint}</span>
          </div>
          <ShareBar model={model} />
          {model.rows.length > 0 ? (
            <ul className="election-graphic-rows">
              {model.rows.map(row => (
                <li key={row.key} className={`election-graphic-row${row.isWinner ? ' is-winner' : ''}`}>
                  <span
                    className="election-graphic-row-swatch"
                    style={{ backgroundColor: row.colour }}
                    aria-hidden="true"
                  />
                  <div className="election-graphic-row-main">
                    <div className="election-graphic-row-top">
                      <strong>{row.party}</strong>
                      <span className="election-graphic-row-value">{row.primaryText}</span>
                    </div>
                    <p>
                      {row.leader ? `${row.leader} · ` : ''}
                      {row.secondaryText}
                    </p>
                    <div className="election-graphic-row-bar" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.max(0, Math.min(100, row.bar * 100))}%`,
                          backgroundColor: row.colour,
                        }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="election-graphic-empty">No party results were recorded.</p>
          )}
        </section>
      </div>

      <details
        className="election-graphic-export"
        onToggle={event => {
          const open = event.currentTarget.open;
          setExportOpen(open);
          if (open) setStatus('');
        }}
      >
        <summary>
          <span>Export PNG</span>
          <span className="election-graphic-export-hint">1600 × 900 · 1200 × 1200 · map or results</span>
        </summary>
        {exportOpen && (
          <div className="election-graphic-export-body">
            <div className="election-graphic-export-controls">
              <OptionGroup
                label="Size"
                value={size}
                options={SIZE_OPTIONS}
                onChange={next => { setSize(next); setStatus(''); }}
              />
              <OptionGroup
                label="Layout"
                value={layout}
                options={LAYOUT_OPTIONS}
                onChange={next => { setLayout(next); setStatus(''); }}
              />
              <OptionGroup
                label="Theme"
                value={theme}
                options={THEME_OPTIONS}
                onChange={next => { setTheme(next); setStatus(''); }}
              />
            </div>
            <div className="election-graphic-export-preview">
              <canvas
                ref={previewRef}
                width={dimensions.width}
                height={dimensions.height}
                role="img"
                aria-label={`${model.countryName} ${model.electionLabel} ${layout} layout PNG preview, ${dimensions.width} by ${dimensions.height}, ${theme} theme.`}
              />
            </div>
            <div className="election-graphic-export-actions">
              <button
                type="button"
                className="election-graphic-btn-primary"
                onClick={handleDownload}
                disabled={busy}
              >
                Download PNG
              </button>
              {capabilities.copy && (
                <button type="button" className="election-graphic-btn" onClick={handleCopy} disabled={busy}>
                  Copy image
                </button>
              )}
              {capabilities.share && (
                <button type="button" className="election-graphic-btn" onClick={handleShare} disabled={busy}>
                  Share…
                </button>
              )}
              <p className="election-graphic-status" role="status" aria-live="polite">{status}</p>
            </div>
          </div>
        )}
      </details>
    </section>
  );
}
