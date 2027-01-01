import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { campaignRegionLabel } from '@/lib/campaignStrategy';
import { liveDistrictBlocShares } from '@/lib/liveBlocs';
import { buildPresidentialAtlasModel, districtsForUnit, type PresidentialBreakdown } from '@/lib/presidentialAtlas';
import { unitById, type AtlasColorMode, type AtlasDetailLevel } from '@/lib/resultsAtlas';
import type { Candidate, Country, PollResult, PresidentialResultRow, RegionalFocusState } from '@/types/game';
import AtlasMapStage from '@/components/atlas/AtlasMapStage';
import PresidentialDetailBody from '@/components/PresidentialDetailBody';
import PresidentialMapControls from '@/components/PresidentialMapControls';
import '../../app/atlas.css';
import '../../app/campaign-stage.css';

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

export interface PresidentialAtlasStageProps {
  country: string;
  breakdown: PresidentialBreakdown;
  rows: readonly PresidentialResultRow[];
  candidates: readonly Candidate[];
  countryData?: Country;
  pollResults?: readonly PollResult[];
  mode: AtlasColorMode;
  onModeChange: (mode: AtlasColorMode) => void;
  partyKey: string | null;
  onPartyKeyChange: (partyKey: string) => void;
  tense?: 'projected' | 'final';
  previousBreakdown?: PresidentialBreakdown | null;
  campaignRegions?: string[];
  regionalFocus?: RegionalFocusState | null;
  onSetRegionalFocus?: (region: string | null) => boolean;
  className?: string;
  initialSelectedKey?: string | null;
  selectedKey?: string | null;
  onSelectKey?: (key: string | null) => void;
  externalReveal?: {
    active: boolean;
    declaredIds: ReadonlySet<string>;
    justDeclaredIds: ReadonlySet<string>;
    finalId?: string | null;
  } | null;
  showControls?: boolean;
  /** Embed inside another card (results view): inherit desk map styling without its outer card box. */
  embedded?: boolean;
}

/**
 * Presidential display adapter: feeds a presidential breakdown into the
 * shared interactive AtlasMapStage and renders a presidential detail panel
 * (electoral votes, candidate shares, first-round/final comparison, local
 * districts and local electorate blocs).
 */
export default function PresidentialAtlasStage({
  country,
  breakdown,
  rows,
  candidates,
  countryData,
  pollResults,
  mode,
  onModeChange,
  partyKey,
  onPartyKeyChange,
  tense = 'projected',
  previousBreakdown = null,
  campaignRegions = [],
  regionalFocus = null,
  onSetRegionalFocus,
  className,
  initialSelectedKey = null,
  selectedKey: controlledSelectedKey,
  onSelectKey,
  externalReveal = null,
  showControls = true,
  embedded = false,
}: PresidentialAtlasStageProps) {
  const isDark = useHtmlDarkTheme();
  const [internalSelectedKey, setInternalSelectedKey] = useState<string | null>(initialSelectedKey);
  const selectedKey = controlledSelectedKey !== undefined ? controlledSelectedKey : internalSelectedKey;
  const setSelectedKey = useCallback((next: string | null) => {
    if (onSelectKey) onSelectKey(next);
    else setInternalSelectedKey(next);
  }, [onSelectKey]);
  const [showLabels, setShowLabels] = useState(true);
  const [highlightPartyKey, setHighlightPartyKey] = useState<string | null>(null);
  const [focusMapToken, setFocusMapToken] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{
    id: string;
    level: AtlasDetailLevel;
    kind: 'zoom' | 'pan';
    token: number;
  } | null>(null);
  const zoomTokenRef = useRef(0);
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);

  const model = useMemo(() => buildPresidentialAtlasModel({
    country,
    breakdown,
    rows,
    candidates,
    ...(countryData ? { countryData } : {}),
    ...(pollResults ? { pollResults } : {}),
    ...(countryData?.blocs ? { liveDistrictBlocs: liveDistrictBlocShares(countryData.blocs) } : {}),
  }), [country, breakdown, rows, candidates, countryData, pollResults]);

  const activeFocusRegion = regionalFocus?.region && campaignRegions.includes(regionalFocus.region)
    ? regionalFocus.region
    : null;
  const focusedIds = useMemo(
    () => (activeFocusRegion ? new Set([activeFocusRegion]) : null),
    [activeFocusRegion],
  );

  const selectedUnit = model && selectedKey ? unitById(model, 'district', selectedKey) : null;
  const selectedUnitId = selectedUnit?.id ?? null;
  const detailVisible = !!selectedUnit && (!externalReveal?.active || !selectedUnitId || externalReveal.declaredIds.has(selectedUnitId));
  const selectedElectoralVotes = selectedUnitId && 'electoralVotes' in breakdown
    ? breakdown.electoralVotes[selectedUnitId]
    : undefined;
  const selectedDistricts = useMemo(
    () => districtsForUnit(breakdown, selectedUnitId),
    [breakdown, selectedUnitId],
  );
  const selectedPreviousShares = selectedUnitId && previousBreakdown
    ? previousBreakdown.shares[selectedUnitId] ?? null
    : null;
  const canFocus = !!onSetRegionalFocus && campaignRegions.length >= 2;
  const selectedCanFocus = !!selectedUnitId && canFocus && campaignRegions.includes(selectedUnitId);

  const handleSelectUnit = useCallback(
    (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; pan?: boolean; focusCard?: boolean }) => {
      setSelectedKey(id);
      if (opts?.detail && opts.detail !== 'district') return;
      if (opts?.zoom || opts?.pan) {
        zoomTokenRef.current += 1;
        setZoomRequest({
          id,
          level: 'district',
          kind: opts.zoom ? 'zoom' : 'pan',
          token: zoomTokenRef.current,
        });
      }
      if (opts?.focusCard) {
        requestAnimationFrame(() => detailHeadingRef.current?.focus({ preventScroll: true }));
      }
    },
    [setSelectedKey],
  );

  const handleClearSelection = useCallback((focusMap = false) => {
    setSelectedKey(null);
    if (focusMap) setFocusMapToken(token => token + 1);
  }, [setSelectedKey]);

  const handleToggleHighlight = useCallback((key: string) => {
    setHighlightPartyKey(previous => previous === key ? null : key);
  }, []);

  if (!model) return null;

  const delegationRound = 'unit' in breakdown && breakdown.unit === 'state-delegations';
  const metric = model.presidential?.metric
    ?? { one: model.unitWords.district.one, many: model.unitWords.district.many };
  const partyOptions = rows.map(row => ({
    key: String(row.candidateId),
    label: row.leader,
    colour: row.colour || '#64748b',
  }));

  return (
    <div className={`presidential-atlas-stage${embedded ? ' desk-stage desk-stage-embedded' : ''}${className ? ` ${className}` : ''}`}>
      {showControls && partyOptions.length > 0 && (
        <PresidentialMapControls
          mode={mode}
          onModeChange={onModeChange}
          parties={partyOptions}
          partyKey={partyKey}
          onPartyKeyChange={onPartyKeyChange}
        />
      )}
      {activeFocusRegion && (
        <div className="desk-stage-focus-bar" role="status">
          <span className="desk-stage-focus-dot" aria-hidden="true" />
          <span className="desk-stage-focus-text">
            Ground game: <strong>{campaignRegionLabel(country, 'presidential', activeFocusRegion)}</strong> ({regionalFocus?.weeksActive ?? 0}w)
          </span>
          <button
            type="button"
            className="desk-stage-focus-clear"
            onClick={() => onSetRegionalFocus?.(null)}
          >
            Clear
          </button>
        </div>
      )}
      <div className="desk-stage-map-wrap">
        <AtlasMapStage
          variant="desk"
          as="section"
          tense={tense}
          model={model}
          detail="district"
          mode={mode}
          partyKey={partyKey}
          highlightPartyKey={highlightPartyKey}
          selectedId={selectedKey}
          showLabels={showLabels}
          isDark={isDark}
          focusMapToken={focusMapToken}
          zoomRequest={zoomRequest}
          focusedDistrictIds={focusedIds}
          onSelectUnit={handleSelectUnit}
          onClearSelection={handleClearSelection}
          onToggleLabels={() => setShowLabels(previous => !previous)}
          onToggleHighlightParty={handleToggleHighlight}
          externalReveal={externalReveal}
          metric={metric}
          shareNoun="vote share"
        />
      </div>
      {detailVisible && selectedUnit && (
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
          {selectedCanFocus && (
            <div className="desk-stage-detail-focus">
              {activeFocusRegion === selectedUnitId ? (
                <button
                  type="button"
                  className="desk-stage-focus-btn"
                  onClick={() => onSetRegionalFocus?.(null)}
                >
                  Clear ground-game focus
                </button>
              ) : (
                <button
                  type="button"
                  className="desk-stage-focus-btn"
                  onClick={() => onSetRegionalFocus?.(selectedUnitId)}
                >
                  Focus ground game in {selectedUnit.name}
                </button>
              )}
            </div>
          )}
          <PresidentialDetailBody
            model={model}
            unit={selectedUnit as Parameters<typeof PresidentialDetailBody>[0]['unit']}
            rows={rows}
            localDistricts={selectedDistricts}
            {...(selectedElectoralVotes !== undefined ? { electoralVotes: selectedElectoralVotes } : {})}
            delegationRound={delegationRound}
            previousShares={selectedPreviousShares}
            tense={tense}
            unitWord={model.unitWords.district.one}
          />
        </article>
      )}
    </div>
  );
}
