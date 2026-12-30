import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { districtGeographicKeys, resolveDistrictRegionKey } from '@/lib/ballotContext';
import { campaignRegionLabel, eligibleCampaignRegions } from '@/lib/campaignStrategy';
import { electionModeLabel, getCountryDistricts } from '@/lib/districts';
import { comparePollResults } from '@/lib/electoralSystems';
import {
  buildAtlasModel,
  contrastWithPaperText,
  unitById,
  winnerModeNoun,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasModel,
  type AtlasUnit,
} from '@/lib/resultsAtlas';
import PresidentialRegionalProjection from '@/components/desk/PresidentialRegionalProjection';
import PresidentialMapControls from '@/components/PresidentialMapControls';
import {
  presidentialFirstRoundInfo,
  presidentialFirstRoundStatus,
  presidentialSpreadInfo,
  presidentialSpreadStatus,
  presidentialSystemForCountry,
  projectPresidentialRegions,
  toPresidentialResultRows,
} from '@/lib/presidentialElection';
import type { GameState, RegionalFocusState } from '@/types/game';
import AtlasSeatBar from '../atlas/AtlasSeatBar';
import AtlasMapStage from '../atlas/AtlasMapStage';
import { AggregateDetailBody, DistrictDetailBody } from '../atlas/AtlasDetailPanel';
import ParliamentChart from '../ParliamentChart';
import UsPresidentialStage from './UsPresidentialStage';
import type { GraphView } from '../PollingGraphModal';
import '../../app/atlas.css';
import '../../app/campaign-stage.css';

export interface CampaignStageProps {
  /** Current game state driving live district projections or PR fallback. */
  state: GameState;
  /** Optional callback to open PollingGraphModal at a specific view. */
  onOpenGraph?: (view: GraphView) => void;
  /** Controlled map color mode ('winner' | 'share' | 'lead'). */
  mapMode?: AtlasColorMode;
  onMapModeChange?: (mode: AtlasColorMode) => void;
  /** Controlled party key (`String(candidate.id)`) used when mode is 'share'. */
  mapPartyKey?: string | null;
  onMapPartyKeyChange?: (partyKey: string | null) => void;
  /** Controlled party key highlighted on the map legend/canvas. */
  highlightPartyKey?: string | null;
  onHighlightPartyKeyChange?: (partyKey: string | null) => void;
  /** Optional extra class names on the root `.desk-stage` element. */
  className?: string;
}

function useHtmlDarkTheme(): boolean {
  const [isDark, setIsDark] = useState(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.getAttribute('data-theme') === 'dark';
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    const sync = () => setIsDark(el.getAttribute('data-theme') === 'dark');
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(el, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

function formatDelta(change: number | undefined): { text: string; tone: '' | 'is-gain' | 'is-loss' } | null {
  if (change === undefined || !Number.isFinite(change)) return null;
  if (Math.abs(change) < 0.05) return { text: '0.0 pp vs last poll', tone: '' };
  const sign = change > 0 ? '+' : '−';
  return {
    text: `${sign}${Math.abs(change).toFixed(1)} pp vs last poll`,
    tone: change > 0 ? 'is-gain' : 'is-loss',
  };
}

function NationalPrFallback({
  state,
  onOpenGraph,
  className,
}: {
  state: GameState;
  onOpenGraph?: (view: GraphView) => void;
  className?: string;
}) {
  const mode = state.electoralSystem?.mode ?? 'national-pr';
  const modeLabel = electionModeLabel(state.country, mode);
  const rankedResults = useMemo(
    () => [...state.pollResults].sort(comparePollResults),
    [state.pollResults],
  );
  const playerResult = useMemo(
    () => rankedResults.find(r => r.candidate.is_player),
    [rankedResults],
  );
  const leader = rankedResults[0];

  const hasSeats = rankedResults.some(r => r.seats !== undefined);
  const totalSeats = hasSeats
    ? rankedResults.find(r => typeof r.seatTotal === 'number')?.seatTotal
      ?? rankedResults.reduce((sum, r) => sum + Math.max(0, Math.round(r.seats ?? 0)), 0)
    : 0;
  const barTotal = hasSeats && totalSeats > 0 ? totalSeats : 100;
  const majoritySeats = hasSeats && totalSeats > 0 ? Math.floor(totalSeats / 2) + 1 : 0;

  const totalVotes = rankedResults.reduce((sum, r) => sum + r.votes, 0);
  const turnoutPct = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;

  const barAriaSummary = rankedResults
    .map(r => {
      const value = hasSeats && totalSeats > 0
        ? `${Math.max(0, Math.round(r.seats ?? 0))} seats`
        : `${r.percentage.toFixed(1)}%`;
      return `${r.candidate.party} ${value}`;
    })
    .join(', ');

  return (
    <section
      className={`desk-stage${className ? ` ${className}` : ''}`}
      aria-label={`Projected standings, ${modeLabel}`}
    >
      <div className="desk-stage-chart-plate">
        <ParliamentChart
          results={rankedResults}
          playerResult={playerResult}
          incumbentGovernment={state.incumbentGovernment}
          showLegend
        />
      </div>

      <div className="desk-stage-pr-bar-wrap">
        <div
          className="atlas-seatbar"
          role="img"
          aria-label={`Projected ${hasSeats && totalSeats > 0 ? 'seats' : 'vote share'}: ${barAriaSummary}.`}
        >
          {rankedResults.map(row => {
            const value = hasSeats && totalSeats > 0
              ? Math.max(0, Math.round(row.seats ?? 0))
              : Math.max(0, row.percentage);
            if (value <= 0) return null;
            const pct = (value / barTotal) * 100;
            const colour = row.candidate.colour || '#64748b';
            const contrast = contrastWithPaperText(colour);
            const label = hasSeats && totalSeats > 0 ? String(value) : `${Math.round(row.percentage)}%`;
            const showLabel = pct >= label.length * 1.9 + 2.8 && contrast.ratio >= 4.5;
            return (
              <span
                key={row.candidate.id}
                className="atlas-seat-seg"
                style={{
                  width: `${pct}%`,
                  backgroundColor: colour,
                  color: contrast.color,
                }}
                title={`${row.candidate.party}: ${row.percentage.toFixed(1)}%${hasSeats && totalSeats > 0 ? ` (${value} seats)` : ''}`}
              >
                {showLabel ? label : null}
              </span>
            );
          })}
          <span className="atlas-seat-tick" aria-hidden="true" />
        </div>
        <p className="atlas-majority">
          {hasSeats && totalSeats > 0 ? (
            <>
              <strong>{majoritySeats}</strong> of {totalSeats} seats for a majority
            </>
          ) : (
            <>
              Majority threshold: <strong>&gt;50%</strong> of national vote
            </>
          )}
        </p>
      </div>

      <p className="text-center text-sm site-tabular">
        {leader && <>Leading · {leader.candidate.party} · </>}
        Estimated turnout {turnoutPct !== null ? `${turnoutPct.toFixed(1)}%` : '—'}
      </p>
    </section>
  );
}

function resolveRegionForUnit(
  unit: AtlasUnit,
  model: AtlasModel,
  geoKeys: ReadonlyMap<string, string>,
  eligibleSet: ReadonlySet<string>,
): string | null {
  if (eligibleSet.size === 0) return null;
  if (unit.level === 'district') {
    const geoKey = geoKeys.get(unit.id);
    if (geoKey && eligibleSet.has(geoKey)) return geoKey;
    for (const candidate of [unit.region, unit.nation, unit.groupName, unit.name, unit.id]) {
      if (candidate && eligibleSet.has(candidate)) return candidate;
    }
    const resolved = resolveDistrictRegionKey(
      unit.region ?? unit.nation ?? unit.groupName ?? unit.name,
      model.config,
    );
    return resolved && eligibleSet.has(resolved) ? resolved : null;
  }
  if (eligibleSet.has(unit.name)) return unit.name;
  if (eligibleSet.has(unit.id)) return unit.id;
  const memberRegions = new Set<string>();
  for (const member of unit.members) {
    const key = geoKeys.get(member.id);
    if (key && eligibleSet.has(key)) memberRegions.add(key);
  }
  return memberRegions.size === 1 ? [...memberRegions][0] : null;
}

interface DistrictStageContentProps {
  model: AtlasModel;
  isDark: boolean;
  campaignRegions: string[];
  regionalFocus: RegionalFocusState | null;
  onSetRegionalFocus: (region: string | null) => boolean;
  mapMode?: AtlasColorMode;
  onMapModeChange?: (mode: AtlasColorMode) => void;
  mapPartyKey?: string | null;
  onMapPartyKeyChange?: (partyKey: string | null) => void;
  highlightPartyKey?: string | null;
  onHighlightPartyKeyChange?: (partyKey: string | null) => void;
  className?: string;
}

function DistrictStageContent({
  model,
  isDark,
  campaignRegions,
  regionalFocus,
  onSetRegionalFocus,
  mapMode,
  onMapModeChange,
  mapPartyKey,
  onMapPartyKeyChange,
  highlightPartyKey,
  onHighlightPartyKeyChange,
  className,
}: DistrictStageContentProps) {
  const [internalMode, setInternalMode] = useState<AtlasColorMode>('winner');
  const [internalPartyKey, setInternalPartyKey] = useState<string | null>(null);
  const [internalHighlightKey, setInternalHighlightKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<AtlasDetailLevel>('district');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [focusMapToken, setFocusMapToken] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{
    id: string;
    level: AtlasDetailLevel;
    kind: 'zoom' | 'pan';
    token: number;
  } | null>(null);

  const zoomTokenRef = useRef(0);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  const mode = mapMode ?? internalMode;
  const setMode = useCallback(
    (next: AtlasColorMode) => {
      if (onMapModeChange) onMapModeChange(next);
      else setInternalMode(next);
    },
    [onMapModeChange],
  );

  const rawPartyKey = mapPartyKey !== undefined ? mapPartyKey : internalPartyKey;
  const setPartyKey = useCallback(
    (next: string | null) => {
      if (onMapPartyKeyChange) onMapPartyKeyChange(next);
      else setInternalPartyKey(next);
    },
    [onMapPartyKeyChange],
  );

  const rawHighlightKey = highlightPartyKey !== undefined ? highlightPartyKey : internalHighlightKey;
  const setHighlightKey = useCallback(
    (next: string | null) => {
      if (onHighlightPartyKeyChange) onHighlightPartyKeyChange(next);
      else setInternalHighlightKey(next);
    },
    [onHighlightPartyKeyChange],
  );

  const activePartyKey = useMemo(() => {
    if (rawPartyKey && model.partyMap.has(rawPartyKey)) return rawPartyKey;
    return model.defaultSharePartyKey;
  }, [model, rawPartyKey]);

  const activeHighlightKey = useMemo(() => {
    if (!rawHighlightKey) return null;
    return model.partyMap.has(rawHighlightKey) ? rawHighlightKey : null;
  }, [model, rawHighlightKey]);

  const activeDetail: AtlasDetailLevel = useMemo(
    () => (model.levels.includes(detail) ? detail : 'district'),
    [model, detail],
  );

  const selectedUnit = selectedId ? unitById(model, activeDetail, selectedId) : null;

  const canFocusRegion = campaignRegions.length >= 2;
  const campaignRegionSet = useMemo(() => new Set(campaignRegions), [campaignRegions]);
  const geoKeys = useMemo(() => districtGeographicKeys(model.config), [model.config]);
  const activeFocusRegion = canFocusRegion && regionalFocus?.region && campaignRegionSet.has(regionalFocus.region)
    ? regionalFocus.region
    : null;
  const activeFocusWeeks = regionalFocus?.weeksActive ?? 0;

  const focusedDistrictIds = useMemo(() => {
    if (!activeFocusRegion) return null;
    const ids = new Set<string>();
    for (const d of model.config.districts) {
      if (geoKeys.get(d.id) === activeFocusRegion) ids.add(d.id);
    }
    return ids.size > 0 ? ids : null;
  }, [activeFocusRegion, model.config.districts, geoKeys]);

  const selectedUnitRegion = useMemo(
    () => (canFocusRegion && selectedUnit
      ? resolveRegionForUnit(selectedUnit, model, geoKeys, campaignRegionSet)
      : null),
    [canFocusRegion, selectedUnit, model, geoKeys, campaignRegionSet],
  );

  const handleToggleHighlightParty = useCallback(
    (key: string) => {
      setHighlightKey(activeHighlightKey === key ? null : key);
    },
    [activeHighlightKey, setHighlightKey],
  );

  const handleSelectUnit = useCallback(
    (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; pan?: boolean; focusCard?: boolean }) => {
      const targetLevel = opts?.detail && model.levels.includes(opts.detail) ? opts.detail : activeDetail;
      if (!unitById(model, targetLevel, id)) return;
      if (targetLevel !== activeDetail) {
        setDetail(targetLevel);
      }
      setSelectedId(id);
      if (opts?.zoom || opts?.pan) {
        zoomTokenRef.current += 1;
        setZoomRequest({
          id,
          level: targetLevel,
          kind: opts.zoom ? 'zoom' : 'pan',
          token: zoomTokenRef.current,
        });
      }
      if (opts?.focusCard) {
        requestAnimationFrame(() => detailHeadingRef.current?.focus({ preventScroll: true }));
      }
    },
    [model, activeDetail],
  );

  const handleClearSelection = useCallback((focusMap = false) => {
    setSelectedId(null);
    if (focusMap) setFocusMapToken(t => t + 1);
  }, []);

  const handleDetailChange = useCallback(
    (nextLevel: AtlasDetailLevel) => {
      if (!model.levels.includes(nextLevel) || nextLevel === activeDetail) return;
      setDetail(nextLevel);
      if (selectedId) {
        if (activeDetail === 'district' && nextLevel !== 'district') {
          const dist = model.districtMap.get(selectedId);
          const promoted = nextLevel === 'region' ? dist?.region : dist?.nation;
          setSelectedId(promoted && unitById(model, nextLevel, promoted) ? promoted : null);
        } else {
          setSelectedId(null);
        }
      }
    },
    [model, activeDetail, selectedId],
  );

  const handleToggleLabels = useCallback(() => {
    setShowLabels(prev => !prev);
  }, []);

  const colorLabels = useMemo<Array<{ id: AtlasColorMode; label: string }>>(() => [
    { id: 'winner', label: winnerModeNoun(model).replace(/^./, letter => letter.toUpperCase()) },
    { id: 'share', label: 'Party share' },
    { id: 'lead', label: 'Lead' },
  ], [model]);
  const modeLabel = electionModeLabel(model.country, model.mode);

  return (
    <section
      id="campaign-stage"
      className={`desk-stage${className ? ` ${className}` : ''}`}
      aria-label={`Projected seats map, ${modeLabel}`}
    >
      <AtlasSeatBar model={model} tense="projected" />

      <div className="desk-stage-toolbar">
        <div className="desk-stage-mode-group" role="group" aria-label="Map coloring">
          {colorLabels.map(item => (
            <button
              key={item.id}
              type="button"
              className="desk-stage-chip"
              aria-pressed={mode === item.id}
              onClick={() => setMode(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {model.levels.length > 1 && (
          <div className="desk-stage-detail-group" role="group" aria-label="Map detail level">
            {model.levels.map(level => (
              <button
                key={level}
                type="button"
                className="desk-stage-seg"
                aria-pressed={activeDetail === level}
                onClick={() => handleDetailChange(level)}
              >
                {model.unitWords[level].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'share' && model.parties.length > 0 && (
        <div className="desk-stage-parties" role="group" aria-label="Party for vote share map">
          {model.parties.map(party => (
            <button
              key={party.key}
              type="button"
              className="desk-stage-party-chip"
              aria-pressed={activePartyKey === party.key}
              onClick={() => setPartyKey(party.key)}
            >
              <span className="desk-stage-swatch" style={{ backgroundColor: party.colour }} aria-hidden="true" />
              <span>{party.short}</span>
            </button>
          ))}
        </div>
      )}

      {activeFocusRegion && (
        <div className="desk-stage-focus-bar" role="status">
          <span className="desk-stage-focus-dot" aria-hidden="true" />
          <span className="desk-stage-focus-text">
            Ground game: <strong>{activeFocusRegion}</strong> ({activeFocusWeeks}w)
          </span>
          <button
            type="button"
            className="desk-stage-focus-clear"
            onClick={() => onSetRegionalFocus(null)}
          >
            Clear
          </button>
        </div>
      )}

      <div className="desk-stage-map-wrap">
        <AtlasMapStage
          variant="desk"
          as="section"
          tense="projected"
          model={model}
          detail={activeDetail}
          mode={mode}
          partyKey={activePartyKey}
          highlightPartyKey={activeHighlightKey}
          selectedId={selectedId}
          showLabels={showLabels}
          isDark={isDark}
          focusMapToken={focusMapToken}
          zoomRequest={zoomRequest}
          focusedDistrictIds={focusedDistrictIds}
          onSelectUnit={handleSelectUnit}
          onClearSelection={handleClearSelection}
          onToggleLabels={handleToggleLabels}
          onToggleHighlightParty={handleToggleHighlightParty}
        />
      </div>

      {selectedUnit && (
        <article className="desk-stage-detail" aria-labelledby="desk-stage-detail-title">
          <div className="desk-stage-detail-head">
            <h3 id="desk-stage-detail-title" className="desk-stage-detail-title" ref={detailHeadingRef} tabIndex={-1}>
              {selectedUnit.name}
            </h3>
            <button
              type="button"
              className="desk-stage-detail-close"
              onClick={() => handleClearSelection(true)}
              aria-label={`Close ${selectedUnit.name} preview`}
              title="Close (Esc)"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {selectedUnitRegion && activeFocusRegion !== selectedUnitRegion && (
            <div className="desk-stage-detail-focus">
              <button
                type="button"
                className="desk-stage-focus-btn"
                onClick={() => onSetRegionalFocus(selectedUnitRegion)}
              >
                Focus ground game in {selectedUnitRegion}
              </button>
            </div>
          )}
          {selectedUnit.level === 'district' ? (
            <DistrictDetailBody model={model} unit={selectedUnit} tense="projected" />
          ) : (
            <AggregateDetailBody model={model} unit={selectedUnit} tense="projected" />
          )}
        </article>
      )}
    </section>
  );
}

function PresidentialStage({
  state,
  onOpenGraph,
  className,
  campaignRegions,
  regionalFocus,
  onSetRegionalFocus,
  mapMode,
  onMapModeChange,
  mapPartyKey,
  onMapPartyKeyChange,
}: {
  state: GameState;
  onOpenGraph?: (view: GraphView) => void;
  className?: string;
  campaignRegions: string[];
  regionalFocus: RegionalFocusState | null;
  onSetRegionalFocus: (region: string | null) => boolean;
  mapMode?: AtlasColorMode;
  onMapModeChange?: (mode: AtlasColorMode) => void;
  mapPartyKey?: string | null;
  onMapPartyKeyChange?: (partyKey: string | null) => void;
}) {
  const rankedResults = useMemo(
    () => [...state.pollResults].sort(comparePollResults),
    [state.pollResults],
  );
  const leader = rankedResults[0];
  const runnerUp = rankedResults[1];
  const playerResult = rankedResults.find(r => r.candidate.is_player);
  const system = presidentialSystemForCountry(state.country);
  const plural = system === 'plurality';
  const spreadPlurality = system === 'plurality-spread';
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const spreadInfo = useMemo(() => presidentialSpreadInfo(config), [config]);
  const firstRoundInfo = useMemo(() => presidentialFirstRoundInfo(config), [config]);
  const playerDelta = formatDelta(playerResult?.change);
  const [internalMapMode, setInternalMapMode] = useState<AtlasColorMode>('winner');
  const [internalMapPartyKey, setInternalMapPartyKey] = useState<string | null>(null);
  const activeMapMode = mapMode ?? internalMapMode;
  const topPartyKey = rankedResults[0] ? String(rankedResults[0].candidate.id) : null;
  const activeMapPartyKey = mapPartyKey ?? internalMapPartyKey ?? topPartyKey;
  const setMapMode = (next: AtlasColorMode) => {
    if (onMapModeChange) onMapModeChange(next);
    else setInternalMapMode(next);
  };
  const setMapPartyKey = (next: string) => {
    if (onMapPartyKeyChange) onMapPartyKeyChange(next);
    else setInternalMapPartyKey(next);
  };
  const partyOptions = rankedResults.map(r => ({
    key: String(r.candidate.id),
    label: r.candidate.party,
    colour: r.candidate.colour || '#64748b',
  }));
  const activeFocusRegion = regionalFocus?.region && campaignRegions.includes(regionalFocus.region)
    ? regionalFocus.region
    : null;
  const barAria = rankedResults
    .map(r => `${r.candidate.name} ${r.percentage.toFixed(1)}%`)
    .join(', ');
  const regionalProjection = useMemo(() => {
    const rows = toPresidentialResultRows(state.pollResults);
    const breakdown = state.presidentialProjection?.regions
      ?? projectPresidentialRegions(state.country, state.blocStats, rows);
    return breakdown ? { breakdown, rows } : null;
  }, [state.country, state.pollResults, state.blocStats, state.presidentialProjection]);
  const firstRoundStatus = leader
    ? presidentialFirstRoundStatus(leader.percentage, runnerUp?.percentage, config?.presidentialFirstRound)
    : undefined;
  const leaderWinsOutright = spreadPlurality
    ? !!leader
      && (rankedResults.length <= 2 ? leader.percentage > 50 : true)
      && (!spreadInfo
        || (!!regionalProjection
          && presidentialSpreadStatus(regionalProjection.breakdown, leader.candidate.id, spreadInfo).met))
    : !!firstRoundStatus?.met && (
      !spreadInfo
      || (!!regionalProjection
        && presidentialSpreadStatus(regionalProjection.breakdown, leader!.candidate.id, spreadInfo).met)
    );

  return (
    <section
      className={`desk-stage${className ? ` ${className}` : ''}`}
      aria-label="Presidential election projection"
    >
      <div className="desk-stage-pr-bar-wrap">
        <div
          className="atlas-seatbar"
          role="img"
          aria-label={`${plural || spreadPlurality ? 'Presidential' : 'First-round presidential'} vote share: ${barAria}`}
        >
          {rankedResults.map(row => {
            if (row.percentage <= 0) return null;
            const colour = row.candidate.colour || '#64748b';
            const contrast = contrastWithPaperText(colour);
            const label = `${Math.round(row.percentage)}%`;
            const showLabel = row.percentage >= label.length * 1.9 + 2.8 && contrast.ratio >= 4.5;
            return (
              <span
                key={row.candidate.id}
                className="atlas-seat-seg"
                style={{ width: `${row.percentage}%`, backgroundColor: colour, color: contrast.color }}
                title={`${row.candidate.name} (${row.candidate.party}): ${row.percentage.toFixed(1)}%`}
              >
                {showLabel ? label : null}
              </span>
            );
          })}
          {!plural && !spreadPlurality && <span className="atlas-seat-tick" style={{ left: `${firstRoundInfo.outrightPercent}%` }} aria-hidden="true" />}
        </div>
        <p className="atlas-majority">
          {plural ? (
            <><strong>Most votes</strong> · One round</>
          ) : spreadPlurality ? (
            <><strong>Most votes</strong> nationally and <strong>at least {spreadInfo?.thresholdPercent ?? 25}% in {spreadInfo?.minRegions ?? 25} of {spreadInfo?.totalRegions ?? 37} states/FCT</strong> to win outright</>
          ) : spreadInfo ? (
            <><strong>More than 50%</strong> nationally and <strong>at least {spreadInfo.thresholdPercent}% in {spreadInfo.minRegions}+ {spreadInfo.unitMany}</strong> to avoid a runoff</>
          ) : firstRoundInfo.minimumPercent !== undefined && firstRoundInfo.leadPercent !== undefined ? (
            <><strong>More than {firstRoundInfo.outrightPercent}%</strong> of affirmative votes or <strong>at least {firstRoundInfo.minimumPercent}%</strong> with a lead of <strong>more than {firstRoundInfo.leadPercent} pp</strong> to avoid a runoff</>
          ) : (
            <><strong>More than {firstRoundInfo.outrightPercent}%</strong> to avoid a runoff</>
          )}
        </p>
        {state.country === 'IRELAND' && (
          <p className="desk-stage-national-note">
            Ireland uses a simulated runoff in place of ranked voting.
          </p>
        )}
      </div>

      <div className="desk-stage-podium">
        {leader && (
          <div className={`desk-stage-podium-row is-leader${playerResult?.candidate.id === leader.candidate.id ? ' is-player' : ''}`}>
            <span className="desk-stage-podium-rank">1</span>
            <i className="desk-stage-swatch" style={{ backgroundColor: leader.candidate.colour || '#64748b' }} aria-hidden="true" />
            <span className="desk-stage-podium-name">{leader.candidate.name}</span>
            <span className="desk-stage-podium-party">{leader.candidate.party}</span>
            <span className="desk-stage-podium-pct">{leader.percentage.toFixed(1)}%</span>
          </div>
        )}
        {runnerUp && (
          <div className={`desk-stage-podium-row${playerResult?.candidate.id === runnerUp.candidate.id ? ' is-player' : ''}`}>
            <span className="desk-stage-podium-rank">2</span>
            <i className="desk-stage-swatch" style={{ backgroundColor: runnerUp.candidate.colour || '#64748b' }} aria-hidden="true" />
            <span className="desk-stage-podium-name">{runnerUp.candidate.name}</span>
            <span className="desk-stage-podium-party">{runnerUp.candidate.party}</span>
            <span className="desk-stage-podium-pct">{runnerUp.percentage.toFixed(1)}%</span>
          </div>
        )}
        {playerResult && leader && runnerUp
          && playerResult.candidate.id !== leader.candidate.id
          && playerResult.candidate.id !== runnerUp.candidate.id && (
          <div className="desk-stage-podium-row is-player is-yours">
            <span className="desk-stage-podium-tag">Your candidate</span>
            <i className="desk-stage-swatch" style={{ backgroundColor: playerResult.candidate.colour || '#64748b' }} aria-hidden="true" />
            <span className="desk-stage-podium-name">{playerResult.candidate.name}</span>
            <span className="desk-stage-podium-party">{playerResult.candidate.party}</span>
            {playerDelta && (
              <span className={`desk-stage-podium-delta${playerDelta.tone ? ` ${playerDelta.tone}` : ''}`}>{playerDelta.text}</span>
            )}
            <span className="desk-stage-podium-pct">{playerResult.percentage.toFixed(1)}%</span>
          </div>
        )}
      </div>

      {partyOptions.length > 0 && (
        <PresidentialMapControls
          mode={activeMapMode}
          onModeChange={setMapMode}
          parties={partyOptions}
          partyKey={activeMapPartyKey}
          onPartyKeyChange={setMapPartyKey}
        />
      )}
      {activeFocusRegion && (
        <div className="desk-stage-focus-bar" role="status">
          <span className="desk-stage-focus-dot" aria-hidden="true" />
          <span className="desk-stage-focus-text">
            Ground game: <strong>{campaignRegionLabel(state.country, state.campaignType, activeFocusRegion)}</strong> ({regionalFocus?.weeksActive ?? 0}w)
          </span>
          <button
            type="button"
            className="desk-stage-focus-clear"
            onClick={() => onSetRegionalFocus(null)}
          >
            Clear
          </button>
        </div>
      )}
      {regionalProjection ? (
        <PresidentialRegionalProjection
          country={state.country}
          breakdown={regionalProjection.breakdown}
          rows={regionalProjection.rows}
          mode={activeMapMode}
          partyKey={activeMapPartyKey}
          campaignRegions={campaignRegions}
          regionalFocus={regionalFocus}
          onSetRegionalFocus={onSetRegionalFocus}
        />
      ) : null}
    </section>
  );
}

/**
 * Persistent live Projection Stage for the Campaign Desk.
 *
 * Renders:
 * - District modes (when `state.districtResults` produces an atlas model):
 *   projected `AtlasSeatBar`, Winner / Party share / Lead chips, optional
 *   detail-level toggle, compact embedded `AtlasMapStage`, and inline projected
 *   unit preview drawer (with close button and Esc).
 * - National-PR or missing `districtResults` fallback:
 *   `ParliamentChart` hemicycle, 100%-scale vote/seat bar with majority tick,
 *   leader / player / turnout summary stats, and optional chart buttons via
 *   `onOpenGraph`.
 * - Empty polling state when `state.pollResults` is empty.
 */
export default function CampaignStage({
  state,
  onOpenGraph,
  mapMode,
  onMapModeChange,
  mapPartyKey,
  onMapPartyKeyChange,
  highlightPartyKey,
  onHighlightPartyKeyChange,
  className,
}: CampaignStageProps) {
  const { actions } = useGame();
  const isDark = useHtmlDarkTheme();
  const stateRef = useRef(state);
  stateRef.current = state;

  const campaignRegions = useMemo(() => {
    if (state.phase !== 'campaign' || state.currentPoll <= 0) {
      return [];
    }
    return eligibleCampaignRegions(state);
  }, [
    state.phase,
    state.campaignType,
    state.currentPoll,
    state.country,
    state.electoralSystem,
    state.candidates,
    state.playerCandidate,
  ]);

  const model = useMemo(() => {
    if (!state.districtResults) return null;
    return buildAtlasModel(stateRef.current);
    // Recompute only when fields read by buildAtlasModel change (not on news/tab updates).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.country,
    state.districtResults,
    state.candidates,
    state.pollResults,
    state.countryData,
    state.campaignTerm,
    state.previousElection,
    state.initialPollResults,
    state.coalitionState,
  ]);

  if (!state.pollResults.length) {
    const presidential = state.campaignType === 'presidential';
    const electoralCollege = presidential && presidentialSystemForCountry(state.country) === 'electoral-college';
    return (
      <section
        className={`desk-stage${className ? ` ${className}` : ''}`}
        aria-label={presidential ? (electoralCollege ? 'Electoral College projection' : 'Presidential election projection') : 'Projection stage'}
      >
        <div className="desk-stage-empty">
          <p className="desk-stage-empty-title">No polling projection yet</p>
          <p className="desk-stage-empty-text">
            Launch the campaign to view live standings and {presidential ? (electoralCollege ? 'the Electoral College map' : 'the presidential race') : 'projected seats'} here.
          </p>
        </div>
      </section>
    );
  }

  if (state.campaignType === 'presidential') {
    if (presidentialSystemForCountry(state.country) === 'electoral-college') {
      return (
        <UsPresidentialStage
          state={state}
          className={className}
          campaignRegions={campaignRegions}
          regionalFocus={state.regionalFocus ?? null}
          onSetRegionalFocus={actions.setRegionalFocus}
          mapMode={mapMode}
          onMapModeChange={onMapModeChange}
          mapPartyKey={mapPartyKey}
          onMapPartyKeyChange={onMapPartyKeyChange}
        />
      );
    }
    return (
      <PresidentialStage
        state={state}
        onOpenGraph={onOpenGraph}
        className={className}
        campaignRegions={campaignRegions}
        regionalFocus={state.regionalFocus ?? null}
        onSetRegionalFocus={actions.setRegionalFocus}
        mapMode={mapMode}
        onMapModeChange={onMapModeChange}
        mapPartyKey={mapPartyKey}
        onMapPartyKeyChange={onMapPartyKeyChange}
      />
    );
  }

  if (model) {
    return (
      <DistrictStageContent
        model={model}
        isDark={isDark}
        campaignRegions={campaignRegions}
        regionalFocus={state.regionalFocus ?? null}
        onSetRegionalFocus={actions.setRegionalFocus}
        mapMode={mapMode}
        onMapModeChange={onMapModeChange}
        mapPartyKey={mapPartyKey}
        onMapPartyKeyChange={onMapPartyKeyChange}
        highlightPartyKey={highlightPartyKey}
        onHighlightPartyKeyChange={onHighlightPartyKeyChange}
        className={className}
      />
    );
  }

  return (
    <NationalPrFallback state={state} onOpenGraph={onOpenGraph} className={className} />
  );
}
