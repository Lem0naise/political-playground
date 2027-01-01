import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { electionModeLabel } from '@/lib/districts';
import { liveDistrictBlocShares } from '@/lib/liveBlocs';
import { DISCORD_INVITE, track } from '@/lib/analytics';
import {
  buildAtlasModel,
  unitById,
  type AtlasColorMode,
  type AtlasDetailLevel,
  type AtlasTab,
} from '@/lib/resultsAtlas';
import {
  buildAtlasRevealPlan,
  electionRevealKey,
  EMPTY_REVEAL_PROGRESS,
  hasSeenReveal,
  markRevealSeen,
  prefersReducedMotion,
  type AtlasRevealProgress,
} from '@/lib/atlasReveal';
import ThemeToggle from '@/components/ThemeToggle';
import AtlasSeatBar from './atlas/AtlasSeatBar';
import AtlasMapStage from './atlas/AtlasMapStage';
import AtlasTabsContent from './atlas/AtlasTabsContent';
import AtlasDetailPanel from './atlas/AtlasDetailPanel';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import ResultsMilestones from './ResultsMilestones';
import ReportButton from './legacy/ReportButton';
import {
  advanceAtlasMilestones,
  appendMilestones,
  atlasMilestoneContext,
  buildAtlasFinalMilestones,
  createAtlasMilestoneTracker,
  type AtlasMilestoneTracker,
  type ResultMilestone,
} from '@/lib/resultsMilestones';
import '../app/atlas.css';

const TABS: Array<{ id: AtlasTab; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'results', label: 'Results' },
  { id: 'blocs', label: 'Blocs' },
  { id: 'places', label: 'Seats' },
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

export default function AtlasResultsView() {
  const { state, actions } = useGame();
  const isDark = useHtmlDarkTheme();

  const model = useMemo(() => buildAtlasModel(state, {
    liveDistrictBlocs: liveDistrictBlocShares(state.countryData.blocs),
  }), [state]);
  const revealPlan = useMemo(() => (model ? buildAtlasRevealPlan(model) : null), [model]);
  const electionKey = useMemo(() => (model ? electionRevealKey(state, model) : ''), [state, model]);
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  // Declaration Night is ephemeral presentation state: a fresh election plays
  // once per browser session; returning from coalition talks or reloading after
  // settling lands directly on final results.
  const [reveal, setReveal] = useState<{ active: boolean; run: number }>(() => {
    const autoPlay = !!model
      && !!revealPlan
      && !prefersReducedMotion()
      && state.coalitionState?.negotiationPhase !== 'complete'
      && !hasSeenReveal(electionKey);
    return { active: autoPlay, run: autoPlay ? 1 : 0 };
  });
  const revealActive = reveal.active;
  const revealActiveRef = useRef(revealActive);
  revealActiveRef.current = revealActive;
  const [revealSpeed, setRevealSpeed] = useState(1);
  const [revealProgress, setRevealProgress] = useState<AtlasRevealProgress>(EMPTY_REVEAL_PROGRESS);
  const [revealNow, setRevealNow] = useState<{ districtId: string; token: number } | null>(null);
  const revealNowTokenRef = useRef(0);
  const [revealAnnouncement, setRevealAnnouncement] = useState('');
  const majorityAnnouncedRef = useRef(false);
  const [liveMilestones, setLiveMilestones] = useState<ResultMilestone[]>([]);
  const milestoneTrackerRef = useRef<AtlasMilestoneTracker>(createAtlasMilestoneTracker());
  const milestoneRunRef = useRef<{ run: number; active: boolean }>({ run: 0, active: false });
  const milestoneContext = useMemo(
    () => (model ? atlasMilestoneContext(model, state) : null),
    [model, state],
  );
  const finalMilestones = useMemo(
    () => (model ? buildAtlasFinalMilestones(model, state) : []),
    [model, state],
  );

  const [tab, setTab] = useState<AtlasTab>('map');
  const [mode, setMode] = useState<AtlasColorMode>('winner');
  const [partyKey, setPartyKey] = useState<string | null>(null);
  const [highlightPartyKey, setHighlightPartyKey] = useState<string | null>(null);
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
  const panelRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<AtlasTab, HTMLButtonElement | null>>>({});

  // If Skip disappeared under keyboard focus as the reveal settled, land focus
  // on the map rather than dropping it to <body>.
  const prevRevealActiveRef = useRef(revealActive);
  useEffect(() => {
    const wasActive = prevRevealActiveRef.current;
    prevRevealActiveRef.current = revealActive;
    if (!wasActive || revealActive || typeof document === 'undefined') return;
    const active = document.activeElement;
    if (!active || active === document.body) setFocusMapToken(token => token + 1);
  }, [revealActive]);

  const finishReveal = useCallback(() => {
    if (!revealActiveRef.current) return;
    revealActiveRef.current = false;
    setRevealSpeed(1);
    setReveal(prev => (prev.active ? { ...prev, active: false } : prev));
    if (!model) return;
    const seats: Record<string, number> = {};
    for (const party of model.seatParties) seats[party.key] = party.seats;
    setRevealProgress({
      seats,
      declaredSeatTotal: model.totalSeats,
      declaredCount: model.districts.filter(district => district.hasResult).length,
    });
    if (electionKey) markRevealSeen(electionKey);
    const coalitionDone = state.coalitionState?.negotiationPhase === 'complete';
    const top = model.seatParties[0];
    const summary = coalitionDone
      ? 'A coalition has been formed.'
      : top && top.seats >= model.majoritySeats
        ? `${top.party} has a majority with ${top.seats} of ${model.totalSeats} seats.`
        : 'No party has a majority; coalition talks are needed.';
    if (model.isSemiLinked) {
      setRevealAnnouncement(`All ${model.totalSeats} seats declared. ${summary}`);
      return;
    }
    const unitTotal = revealPlan?.districtOrder.length || (model.nationalList ? model.config.districts.length : model.totalSeats);
    setRevealAnnouncement(`All ${unitTotal} ${model.unitWords.district.many} declared. ${summary}`);
  }, [model, electionKey, revealPlan, state.coalitionState?.negotiationPhase]);

  const handleRevealProgress = useCallback((progress: AtlasRevealProgress) => {
    setRevealProgress(progress);
  }, []);

  const handleSkipReveal = useCallback(() => {
    if (!revealActiveRef.current) return;
    finishReveal();
    setFocusMapToken(token => token + 1);
  }, [finishReveal]);

  const handleRevealClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!revealActiveRef.current || event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest('button, a, input, select, textarea, label, [role="tab"], .atlas-shape, .atlas-backdrop, .atlas-detail-card')) return;
    setRevealSpeed(speed => Math.min(8, speed * 2));
  }, []);

  const handleReplayReveal = useCallback(() => {
    if (!model || !revealPlan || reducedMotion || revealActiveRef.current) return;
    setSelectedId(null);
    setDetail('district');
    setHighlightPartyKey(null);
    setRevealNow(null);
    setRevealProgress(EMPTY_REVEAL_PROGRESS);
    setRevealSpeed(1);
    majorityAnnouncedRef.current = false;
    revealActiveRef.current = true;
    setReveal(prev => ({ active: true, run: prev.run + 1 }));
    setFocusMapToken(token => token + 1);
  }, [model, revealPlan, reducedMotion]);

  // Three accessible milestones only: start, majority reached, final result.
  useEffect(() => {
    if (!revealActive || !model) return;
    majorityAnnouncedRef.current = false;
    if (model.isSemiLinked) {
      setRevealAnnouncement(`Declaring results for ${model.countryTitle}, ${model.totalSeats} seats.`);
      return;
    }
    const unitTotal = revealPlan?.districtOrder.length || (model.nationalList ? model.config.districts.length : model.totalSeats);
    setRevealAnnouncement(`Declaring results for ${model.countryTitle}, ${unitTotal} ${model.unitWords.district.many}.`);
  }, [revealActive, reveal.run, model, revealPlan]);

  useEffect(() => {
    if (!revealActive || !model || majorityAnnouncedRef.current) return;
    const majorityParty = model.seatParties.find(
      party => (revealProgress.seats[party.key] ?? 0) >= model.majoritySeats,
    );
    if (!majorityParty) return;
    majorityAnnouncedRef.current = true;
    setRevealAnnouncement(`${majorityParty.party} reaches ${model.majoritySeats} seats, securing a majority.`);
  }, [revealActive, revealProgress, model]);

  useEffect(() => {
    if (!milestoneContext) {
      milestoneTrackerRef.current = createAtlasMilestoneTracker();
      milestoneRunRef.current.active = false;
      setLiveMilestones(previous => (previous.length ? [] : previous));
      return;
    }
    if (!revealActive) {
      // Preserve the accumulated Declaration Night milestone log after counting settles!
      milestoneRunRef.current.active = false;
      return;
    }
    if (!milestoneRunRef.current.active || milestoneRunRef.current.run !== reveal.run) {
      milestoneRunRef.current = { run: reveal.run, active: true };
      milestoneTrackerRef.current = createAtlasMilestoneTracker();
      setLiveMilestones([]);
    }
    const { tracker, milestones } = advanceAtlasMilestones(
      milestoneContext,
      milestoneTrackerRef.current,
      revealProgress,
    );
    milestoneTrackerRef.current = tracker;
    if (milestones.length) {
      setLiveMilestones(previous => appendMilestones(previous, milestones, 32));
    }
  }, [revealActive, reveal.run, revealProgress, milestoneContext]);

  // A hidden tab completes immediately rather than finishing stale timers later.
  useEffect(() => {
    if (!revealActive) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') finishReveal();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'hidden') finishReveal();
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [revealActive, finishReveal]);

  // Resolve active party key cleanly if roster changes.
  const activePartyKey = useMemo(() => {
    if (!model) return null;
    if (partyKey && model.partyMap.has(partyKey)) return partyKey;
    return model.defaultSharePartyKey;
  }, [model, partyKey]);

  const activeHighlightKey = useMemo(() => {
    if (!model || !highlightPartyKey) return null;
    return model.partyMap.has(highlightPartyKey) ? highlightPartyKey : null;
  }, [model, highlightPartyKey]);

  const handleToggleHighlightParty = useCallback((key: string) => {
    if (revealActiveRef.current) finishReveal();
    setHighlightPartyKey(prev => (prev === key ? null : key));
  }, [finishReveal]);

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
      if (revealActiveRef.current) {
        if (targetLevel === 'district' && activeDetail === 'district') {
          // Inspecting an undeclared seat reveals just that seat, not the whole map.
          const target = unitById(model, 'district', id);
          if (target?.hasResult) {
            revealNowTokenRef.current += 1;
            setRevealNow({ districtId: id, token: revealNowTokenRef.current });
          }
        } else {
          // Region/nation inspection needs aggregate fills that are already settled.
          finishReveal();
        }
      }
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
    [model, activeDetail, finishReveal],
  );

  const handleClearSelection = useCallback((focusMap = false) => {
    setSelectedId(null);
    if (focusMap) setFocusMapToken(t => t + 1);
  }, []);

  const handleDetailChange = useCallback(
    (nextLevel: AtlasDetailLevel) => {
      if (!model || !model.levels.includes(nextLevel) || nextLevel === activeDetail) return;
      if (revealActiveRef.current) finishReveal();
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
    [model, activeDetail, selectedId, finishReveal],
  );

  const handleTabChange = useCallback((nextTab: AtlasTab) => {
    if (revealActiveRef.current) finishReveal();
    setTab(nextTab);
    setSelectedId(null);
    requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.scrollTop = 0;
      if (window.matchMedia('(max-width: 1023px)').matches) {
        // On phones the map fills most of the first screen above the tabs.
        const target = nextTab === 'map' ? panel.closest('.atlas')?.querySelector('.atlas-stage') : panel;
        target?.scrollIntoView({ block: 'start' });
      }
    });
  }, [finishReveal]);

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
      handleTabChange(next);
      tabRefs.current[next]?.focus();
    },
    [tab, handleTabChange],
  );

  const handleToggleLabels = useCallback(() => {
    setShowLabels(prev => !prev);
  }, []);

  const handlePrimaryAction = useCallback(() => {
    if (!model) return;
    if (revealActiveRef.current) finishReveal();
    if (model.needsTalks) actions.startCoalitionFormation();
    else actions.continueCampaign();
  }, [model, actions, finishReveal]);

  if (!model || !state.pollResults.length) {
    return (
      <div className="atlas atlas-empty">
        <div className="atlas-empty-inner">
          <p className="atlas-kicker">Election result</p>
          <h1 className="atlas-title">No results available</h1>
          <p className="atlas-hint">Results data is missing for this save.</p>
          <div className="atlas-empty-actions">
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

  const settledFootStatusText = coalition
    ? `Coalition formed · ${coalitionSeats} of ${model.totalSeats} seats`
    : hasMajority
      ? `${topSeatParty.party} has a majority · ${topSeatParty.seats} of ${model.totalSeats} seats`
      : 'No party has a majority · coalition talks needed';

  const revealMajorityParty = model.seatParties.find(
    party => (revealProgress.seats[party.key] ?? 0) >= model.majoritySeats,
  );
  const declaredLeader = model.seatParties
    .map(party => ({ party, seats: revealProgress.seats[party.key] ?? 0 }))
    .filter(entry => entry.seats > 0)
    .sort((a, b) => b.seats - a.seats || Number(a.party.key) - Number(b.party.key))[0]?.party;
  const revealDeclared = revealProgress.declaredSeatTotal;
  const usesDistrictRevealUnits = (model.isFptp || model.nationalList) && !model.isSemiLinked;
  const totalRevealUnits = usesDistrictRevealUnits ? model.config.districts.length : model.totalSeats;
  const declaredRevealUnits = usesDistrictRevealUnits ? revealProgress.declaredCount : revealDeclared;
  const districtUnitMany = model.unitWords.district.many;

  const footDotColour = revealActive
    ? declaredLeader?.colour ?? 'var(--ink-3)'
    : coalition
      ? coalition.coalitionPartners[0]?.colour ?? '#64748b'
      : topSeatParty?.colour ?? '#64748b';
  const footStatusText = revealActive
    ? model.isFptp && model.isBlockVote
      ? declaredRevealUnits >= totalRevealUnits
        ? `All ${totalRevealUnits} ${districtUnitMany} declared`
        : `Counting ${districtUnitMany} · ${declaredRevealUnits} of ${totalRevealUnits} counted`
      : model.nationalList
        ? declaredRevealUnits >= totalRevealUnits
          ? `All ${totalRevealUnits} ${districtUnitMany} declared`
          : `Counting ${districtUnitMany} · ${declaredRevealUnits} of ${totalRevealUnits} counted`
        : revealDeclared >= model.totalSeats
          ? `All ${model.totalSeats} seats declared`
          : revealMajorityParty
            ? `${revealMajorityParty.party} reaches ${model.majoritySeats} seats · declaring remaining seats`
            : `Declaring results · ${revealDeclared} of ${model.totalSeats} seats`
    : settledFootStatusText;

  const modeLabel = model.mode === 'presidential' ? '' : electionModeLabel(model.country, model.mode);
  const dateLabel = campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll));

  return (
    <div
      className={`atlas${railCollapsed ? ' rail-collapsed' : ''}${tab !== 'map' ? ' is-wide-rail' : ''}`}
      onClick={handleRevealClick}
    >
      {railCollapsed && (
        <div className="site-theme-floating">
          <ThemeToggle compact />
        </div>
      )}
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
            {!revealActive && (
              <div className="result-report-slot">
                <ReportButton />
              </div>
            )}
          </div>
          <ThemeToggle compact />
        </div>
        <h1 className="atlas-title">{model.countryTitle}</h1>
        <p className="atlas-meta">
          <span>{modeLabel}</span>
          <span className="atlas-meta-dot" aria-hidden="true" />
          <span>{dateLabel}</span>
          {state.snapElection && <span className="atlas-badge">Snap election</span>}
        </p>
        {revealActive && (
          <div className="atlas-reveal-bar">
            <span className="atlas-reveal-count">
              <strong>{declaredRevealUnits}</strong> of {totalRevealUnits}{model.isSemiLinked ? ' seats' : model.nationalList || model.isBlockVote ? ` ${districtUnitMany}` : ''} declared
            </span>
            <span className="atlas-reveal-hint" aria-hidden="true">
              {revealSpeed > 1 ? `×${revealSpeed} speed` : 'Tap to speed up'}
            </span>
            <button type="button" className="atlas-reveal-skip" onClick={handleSkipReveal} aria-label="Skip declaration reveal">
              Skip
            </button>
          </div>
        )}
        <AtlasSeatBar
          model={model}
          declaredCounts={revealActive ? revealProgress.seats : undefined}
          declaredTotal={revealActive ? revealProgress.declaredSeatTotal : undefined}
          liveAriaLabel={model.nationalList
            ? `Counting ${districtUnitMany}: ${declaredRevealUnits} of ${totalRevealUnits} declared. ${model.majoritySeats} of ${model.totalSeats} seats for a majority.`
            : undefined}
        />
        {revealActive
          ? <ResultsMilestones items={liveMilestones.slice(-4)} live />
          : <ResultsMilestones items={finalMilestones} title="Final records" logItems={liveMilestones} />}
      </header>

      {/* 2. Map stage */}
      <AtlasMapStage
        as="section"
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
        onSelectUnit={handleSelectUnit}
        onClearSelection={handleClearSelection}
        onToggleLabels={handleToggleLabels}
        onToggleHighlightParty={handleToggleHighlightParty}
        revealPlan={revealPlan}
        revealRun={reveal.run}
        revealActive={revealActive}
        revealSpeed={revealSpeed}
        revealNow={revealNow}
        onRevealProgress={handleRevealProgress}
        onRevealComplete={finishReveal}
        onSkipReveal={handleSkipReveal}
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
        <div className="atlas-scroll" ref={panelRef}>
          <AtlasTabsContent
            state={state}
            model={model}
            activeTab={tab}
            mode={mode}
            partyKey={activePartyKey}
            highlightPartyKey={activeHighlightKey}
            detail={activeDetail}
            selectedId={selectedId}
            revealActive={revealActive}
            canReplayReveal={!!revealPlan && !reducedMotion}
            onReplayReveal={handleReplayReveal}
            onModeChange={setMode}
            onPartyChange={setPartyKey}
            onToggleHighlightParty={handleToggleHighlightParty}
            onDetailChange={handleDetailChange}
            onSelectUnit={handleSelectUnit}
            onOpenGraph={setGraphView}
          />
        </div>

        {selectedUnit && (
          <AtlasDetailPanel
            model={model}
            unit={selectedUnit}
            activeTab={tab}
            focusHeadingToken={focusHeadingToken}
            onClose={() => handleClearSelection(false)}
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
          <span>{model.needsTalks ? 'Form a coalition' : 'Start next term'}</span>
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

      <div className="atlas-sr-only" aria-live="polite" aria-atomic="true">{revealAnnouncement}</div>
      {!revealActive && <div className="atlas-sr-only">
        {coalition
          ? `Coalition formed with ${coalitionSeats} of ${model.totalSeats} seats.`
          : hasMajority && topSeatParty
            ? `${topSeatParty.party} has a majority with ${topSeatParty.seats} of ${model.totalSeats} seats.`
            : `No party has a majority; coalition talks are needed. ${model.majoritySeats} of ${model.totalSeats} seats are needed for a majority.`}
      </div>}

      <PollingGraphModal
        open={!!graphView}
        initialView={graphView}
        state={state}
        onClose={() => setGraphView(undefined)}
      />
    </div>
  );
}
