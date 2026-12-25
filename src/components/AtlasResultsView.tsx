import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { ELECTION_MODE_LABELS } from '@/lib/districts';
import { DISCORD_INVITE, track } from '@/lib/analytics';
import {
  buildAtlasModel,
  unitById,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasTab,
} from '@/lib/resultsAtlas';
import AtlasSeatBar from './atlas/AtlasSeatBar';
import AtlasMapStage from './atlas/AtlasMapStage';
import AtlasTabsContent from './atlas/AtlasTabsContent';
import AtlasDetailPanel from './atlas/AtlasDetailPanel';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import '../app/atlas.css';

const TABS: Array<{ id: AtlasTab; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'results', label: 'Results' },
  { id: 'coalition', label: 'Coalition' },
  { id: 'blocs', label: 'Blocs' },
  { id: 'places', label: 'Places' },
];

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

export default function AtlasResultsView({ onSwitchToBriefing }: { onSwitchToBriefing: () => void }) {
  const { state, actions } = useGame();
  const isDark = useHtmlDarkTheme();

  const model = useMemo(() => buildAtlasModel(state), [state]);

  const [tab, setTab] = useState<AtlasTab>('map');
  const [mode, setMode] = useState<AtlasColorMode>('winner');
  const [partyKey, setPartyKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<AtlasDetailLevel>('district');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [graphView, setGraphView] = useState<GraphView | undefined>(undefined);
  const [focusHeadingToken, setFocusHeadingToken] = useState(0);
  const [focusMapToken, setFocusMapToken] = useState(0);
  const [zoomRequest, setZoomRequest] = useState<{
    id: string;
    level: AtlasDetailLevel;
    kind: 'zoom' | 'pan';
    token: number;
  } | null>(null);

  const zoomTokenRef = useRef(0);
  const collapseBtnRef = useRef<HTMLButtonElement>(null);
  const expandBtnRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<AtlasTab, HTMLButtonElement | null>>>({});

  // Resolve active party key cleanly if roster changes.
  const activePartyKey = useMemo(() => {
    if (!model) return null;
    if (partyKey && model.partyMap.has(partyKey)) return partyKey;
    return model.defaultSharePartyKey;
  }, [model, partyKey]);

  // Guard detail level against countries with fewer levels.
  const activeDetail: AtlasDetailLevel = useMemo(() => {
    if (!model) return 'district';
    return model.levels.includes(detail) ? detail : 'district';
  }, [model, detail]);

  // Auto-expand rail if crossing below desktop breakpoint while collapsed.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => {
      if (mq.matches) setRailCollapsed(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const handleToggleRail = useCallback(() => {
    setRailCollapsed(prev => {
      const next = !prev;
      requestAnimationFrame(() => {
        if (next) expandBtnRef.current?.focus({ preventScroll: true });
        else collapseBtnRef.current?.focus({ preventScroll: true });
      });
      return next;
    });
  }, []);

  const handleSelectUnit = useCallback(
    (id: string, opts?: { detail?: AtlasDetailLevel; zoom?: boolean; pan?: boolean; focusCard?: boolean }) => {
      if (!model) return;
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
        setFocusHeadingToken(t => t + 1);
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
      if (!model || !model.levels.includes(nextLevel) || nextLevel === activeDetail) return;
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

  const handleTabChange = useCallback((nextTab: AtlasTab) => {
    setTab(nextTab);
    setSelectedId(null);
  }, []);

  const handleTabKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLElement>) => {
      const idx = TABS.findIndex(t => t.id === tab);
      let nextIdx = -1;
      if (event.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
      else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = TABS.length - 1;
      if (nextIdx === -1) return;
      event.preventDefault();
      const next = TABS[nextIdx].id;
      setTab(next);
      setSelectedId(null);
      requestAnimationFrame(() => tabRefs.current[next]?.focus());
    },
    [tab],
  );

  const handleToggleLabels = useCallback(() => {
    setShowLabels(prev => !prev);
  }, []);

  const handlePrimaryAction = useCallback(() => {
    if (!model) return;
    if (model.needsTalks) actions.startCoalitionFormation();
    else actions.continueCampaign();
  }, [model, actions]);

  if (!model || !state.pollResults.length) {
    return (
      <div className="atlas" style={{ display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: 'center' }}>
          <h1 className="atlas-title">No results available</h1>
          <p className="atlas-hint">District results are missing for this save.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 16 }}>
            <button type="button" className="atlas-btn-primary" style={{ width: 'auto' }} onClick={onSwitchToBriefing}>
              Open Briefing
            </button>
            <button type="button" className="atlas-chip" onClick={actions.resetGame}>
              Start a new campaign
            </button>
          </div>
        </div>
      </div>
    );
  }

  const selectedUnit = selectedId ? unitById(model, activeDetail, selectedId) : null;
  const coalition = state.coalitionState?.negotiationPhase === 'complete' ? state.coalitionState : undefined;
  const coalitionSeats = coalition
    ? coalition.coalitionPartners.reduce(
        (sum, party) => sum + (state.pollResults.find(r => r.candidate.id === party.id)?.seats ?? 0),
        0,
      )
    : 0;
  const topSeatParty = model.seatParties[0];
  const hasMajority = !!topSeatParty && topSeatParty.seats >= model.majoritySeats;

  const footDotColour = coalition
    ? coalition.coalitionPartners[0]?.colour ?? '#64748b'
    : topSeatParty?.colour ?? '#64748b';
  const footStatusText = coalition
    ? `Coalition formed · ${coalitionSeats} of ${model.totalSeats} seats (${coalition.currentCoalitionPercentage.toFixed(0)}%)`
    : hasMajority
      ? `${topSeatParty.party} has a majority · ${topSeatParty.seats} of ${model.totalSeats} seats`
      : 'No party has a majority · coalition talks needed';

  const modeLabel = ELECTION_MODE_LABELS[model.mode];
  const dateLabel = campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll));

  return (
    <div className={`atlas${railCollapsed ? ' rail-collapsed' : ''}`}>
      {/* Desktop collapsed rail strip */}
      <button
        ref={expandBtnRef}
        type="button"
        className="atlas-expand"
        onClick={handleToggleRail}
        aria-label="Show results panel"
        title="Show results panel"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="atlas-expand-label">Results atlas</span>
      </button>

      {/* 1. Header (DOM order matches mobile reading order) */}
      <header className="atlas-head">
        <div className="atlas-head-top">
          <div className="atlas-head-left">
            <button
              ref={collapseBtnRef}
              type="button"
              className="atlas-collapse"
              onClick={handleToggleRail}
              aria-label="Collapse results panel"
              title="Collapse panel"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </button>
            <span className="atlas-eyebrow">Election results</span>
          </div>
          <div className="atlas-view-toggle" role="group" aria-label="Results view">
            <button type="button" aria-pressed="true" title="Map-first results atlas">
              Atlas
            </button>
            <button
              type="button"
              aria-pressed="false"
              title="Switch to the existing results sheet"
              onClick={onSwitchToBriefing}
            >
              Briefing
            </button>
          </div>
        </div>
        <h1 className="atlas-title">{model.countryTitle}</h1>
        <p className="atlas-meta">
          <span>{modeLabel}</span>
          <span className="atlas-meta-dot" aria-hidden="true" />
          <span>{dateLabel}</span>
          {state.snapElection && <span className="atlas-badge">Snap election</span>}
        </p>
        <AtlasSeatBar model={model} />
      </header>

      {/* 2. Map stage */}
      <AtlasMapStage
        model={model}
        detail={activeDetail}
        mode={mode}
        partyKey={activePartyKey}
        selectedId={selectedId}
        showLabels={showLabels}
        isDark={isDark}
        focusMapToken={focusMapToken}
        zoomRequest={zoomRequest}
        onSelectUnit={handleSelectUnit}
        onClearSelection={handleClearSelection}
        onToggleLabels={handleToggleLabels}
      />

      {/* 3. Tabs */}
      <nav className="atlas-tabs" role="tablist" aria-label="Result sections" onKeyDown={handleTabKeyDown}>
        {TABS.map(item => (
          <button
            key={item.id}
            ref={el => { tabRefs.current[item.id] = el; }}
            id={`atlas-tab-${item.id}`}
            type="button"
            role="tab"
            className="atlas-tab"
            aria-controls={`atlas-panel-${item.id}`}
            aria-selected={tab === item.id}
            tabIndex={tab === item.id ? 0 : -1}
            onClick={() => handleTabChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* 4. Scrollable tab panel + detail card overlay (rail desktop / bottom sheet mobile) */}
      <div className="atlas-panel-wrap">
        <div className="atlas-scroll">
          <AtlasTabsContent
            state={state}
            model={model}
            activeTab={tab}
            mode={mode}
            partyKey={activePartyKey}
            detail={activeDetail}
            showLabels={showLabels}
            selectedId={selectedId}
            onModeChange={setMode}
            onPartyChange={setPartyKey}
            onDetailChange={handleDetailChange}
            onToggleLabels={handleToggleLabels}
            onSelectUnit={handleSelectUnit}
            onOpenGraph={setGraphView}
            onPrimaryAction={handlePrimaryAction}
          />
        </div>

        {selectedUnit && (
          <AtlasDetailPanel
            model={model}
            unit={selectedUnit}
            activeTab={tab}
            focusHeadingToken={focusHeadingToken}
            onClose={() => handleClearSelection(true)}
          />
        )}
      </div>

      {/* 5. Pinned action footer */}
      <footer className="atlas-foot">
        <p className="atlas-foot-status">
          <span className="atlas-foot-dot" style={{ backgroundColor: footDotColour }} aria-hidden="true" />
          <span>{footStatusText}</span>
        </p>
        <button
          type="button"
          className={`atlas-btn-primary${model.needsTalks ? ' talks' : ''}`}
          onClick={handlePrimaryAction}
        >
          <span>{model.needsTalks ? 'Form Coalition Government' : 'Continue Playing'}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h13M13 6l6 6-6 6" />
          </svg>
        </button>
        <div className="atlas-foot-links">
          <a
            href={DISCORD_INVITE}
            target="_blank"
            rel="noopener noreferrer"
            className="atlas-btn-link"
            onClick={() => track('discord_click_results')}
          >
            Share on Discord
          </a>
          <button type="button" className="atlas-btn-link" onClick={actions.resetGame}>
            Start a new campaign
          </button>
        </div>
      </footer>

      <PollingGraphModal
        open={!!graphView}
        initialView={graphView}
        state={state}
        onClose={() => setGraphView(undefined)}
      />
    </div>
  );
}
