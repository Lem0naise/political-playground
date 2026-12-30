import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useGame } from '@/contexts/GameContext';
import { formatVotes } from '@/lib/gameEngine';
import { getCountryDistricts } from '@/lib/districts';
import { contrastWithPaperText, displayCountryName, type AtlasColorMode } from '@/lib/resultsAtlas';
import { DISCORD_INVITE, track } from '@/lib/analytics';
import { hasSeenReveal, markRevealSeen, prefersReducedMotion } from '@/lib/atlasReveal';
import {
  PRESIDENTIAL_REVEAL_SETTLE_MS,
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from '@/lib/presidentialReveal';
import {
  presidentialDeclaredShares,
  presidentialFirstRoundInfo,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfo,
  presidentialSpreadStatus,
  presidentialSystemForResult,
  summarizePresidentialUnits,
  usElectoralCollegeSummary,
} from '@/lib/presidentialElection';
import type {
  PresidentialRegionBreakdown,
  PresidentialResultRow,
  PresidentialStateBreakdown,
  PresidentialSystem,
} from '@/types/game';
import PresidentialMap from './PresidentialMap';
import PresidentialMapControls from './PresidentialMapControls';
import ThemeToggle from './ThemeToggle';
import PresidentialRunoffSankey from './PresidentialRunoffSankey';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import VoterFlowSankey from './VoterFlowSankey';
import ResultsMilestones from './ResultsMilestones';
import ReportButton from './legacy/ReportButton';
import {
  advancePresidentialMilestones,
  appendMilestones,
  buildPresidentialSettledMilestones,
  createPresidentialMilestoneTracker,
  type PresidentialMilestoneTracker,
  type ResultMilestone,
} from '@/lib/resultsMilestones';
import '../app/presidential.css';

type RoundNumber = 1 | 2 | 3;
type PresidentialBreakdown = PresidentialRegionBreakdown | PresidentialStateBreakdown;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isStateBreakdown(breakdown: PresidentialBreakdown | undefined): breakdown is PresidentialStateBreakdown {
  return !!breakdown && 'electoralVotes' in breakdown;
}

function CollapsibleCard({
  title,
  subtitle,
  className,
  open,
  children,
}: {
  title: string;
  subtitle?: string;
  className?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className={`presidential-card presidential-collapsible${className ? ` ${className}` : ''}`} open={open}>
      <summary className="presidential-collapsible-summary">
        <span className="presidential-collapsible-heading">
          <span className="presidential-collapsible-title">{title}</span>
          {subtitle && <span className="presidential-card-sub">{subtitle}</span>}
        </span>
        <svg className="presidential-collapsible-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="presidential-collapsible-body">{children}</div>
    </details>
  );
}

function winnerBadge(
  row: PresidentialResultRow,
  round: RoundNumber,
  finalRound: RoundNumber,
  isRunoff: boolean,
  system: PresidentialSystem,
  finalistIds?: [number, number],
  winnerId?: number,
): string | null {
  if (round === finalRound || !isRunoff) {
    return row.candidateId === winnerId ? 'Elected' : round > 1 ? 'Runner-up' : null;
  }
  if (finalistIds?.includes(row.candidateId)) {
    if (system === 'electoral-college') return 'Advances to contingent election';
    if (system === 'plurality-spread') {
      return round === 1 ? 'Advances to second election' : 'Advances to third election';
    }
    return 'Advances to runoff';
  }
  return 'Eliminated';
}

interface PresidentialMapPanelProps {
  config: NonNullable<ReturnType<typeof getCountryDistricts>>;
  breakdown: PresidentialBreakdown;
  rows: PresidentialResultRow[];
  selectedKey: string | null;
  revealing: boolean;
  declaredKeys: ReadonlySet<string>;
  justDeclaredKeys: ReadonlySet<string>;
  finalKey: string | null;
  isElectoralCollege: boolean;
  onSelectKey: (key: string) => void;
}

function PresidentialMapPanel({
  config,
  breakdown,
  rows,
  selectedKey,
  revealing,
  declaredKeys,
  justDeclaredKeys,
  finalKey,
  isElectoralCollege,
  onSelectKey,
}: PresidentialMapPanelProps) {
  const units = useMemo(() => presidentialMapUnits(config, breakdown), [config, breakdown]);
  const unitByKey = useMemo(() => new Map(units.map(unit => [unit.key, unit])), [units]);
  const defaultKey = units[0]?.key ?? null;
  const displayedKey = selectedKey ?? defaultKey;
  const showPanel = !!displayedKey && (!revealing || (!!selectedKey && declaredKeys.has(selectedKey)));
  const showPending = revealing && !showPanel;
  const selectValue = revealing && !selectedKey ? '' : displayedKey ?? '';
  const unitWord = isElectoralCollege
    ? { one: 'state', many: 'states', label: 'State' }
    : config.presidentialUnitLabels
      ? {
          one: config.presidentialUnitLabels.one,
          many: config.presidentialUnitLabels.many,
          label: `${config.presidentialUnitLabels.one[0].toUpperCase()}${config.presidentialUnitLabels.one.slice(1)}`,
        }
      : { one: 'region', many: 'regions', label: 'Region' };
  const unitLabel = unitWord.one[0].toUpperCase() + unitWord.one.slice(1);
  const displayedUnit = displayedKey ? unitByKey.get(displayedKey) : undefined;
  const displayedName = displayedUnit?.name ?? displayedKey ?? '';
  const stateBreakdown = isStateBreakdown(breakdown) ? breakdown : undefined;
  const delegationRound = stateBreakdown?.unit === 'state-delegations';
  const leaderId = displayedKey ? breakdown.leaders[displayedKey] : undefined;
  const selectedLeader = leaderId !== undefined ? rows.find(row => row.candidateId === leaderId) : undefined;
  const selectedEv = displayedKey && stateBreakdown ? stateBreakdown.electoralVotes[displayedKey] : undefined;
  const sortedUnitRows = displayedKey
    ? rows
        .map(row => ({ row, share: breakdown.shares[displayedKey]?.[String(row.candidateId)] ?? 0 }))
        .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId)
    : [];
  const unitLeader = sortedUnitRows[0];
  const unitRunnerUp = sortedUnitRows[1];
  const unitMargin = unitLeader && unitRunnerUp ? Math.max(0, unitLeader.share - unitRunnerUp.share) : undefined;
  const [mapMode, setMapMode] = useState<AtlasColorMode>('winner');
  const [mapPartyKey, setMapPartyKey] = useState<string | null>(null);
  const topPartyKey = rows[0] ? String(rows[0].candidateId) : null;
  const activePartyKey = mapPartyKey ?? topPartyKey;
  const partyOptions = rows.map(row => ({
    key: String(row.candidateId),
    label: row.party,
    colour: row.colour || '#64748b',
  }));

  return (
    <>
    {partyOptions.length > 0 && (
      <PresidentialMapControls
        mode={mapMode}
        onModeChange={setMapMode}
        parties={partyOptions}
        partyKey={activePartyKey}
        onPartyKeyChange={setMapPartyKey}
      />
    )}
    <div className="presidential-map-layout">
      <PresidentialMap
        config={config}
        breakdown={breakdown}
        rows={rows}
        selectedKey={selectedKey}
        onSelectKey={onSelectKey}
        revealing={revealing}
        declaredKeys={declaredKeys}
        justDeclaredKeys={justDeclaredKeys}
        finalKey={finalKey}
        mode={mapMode}
        partyKey={activePartyKey}
        svgClassName="presidential-map-svg"
        unitClassName="presidential-map-region"
        ariaLabel={`${unitLabel} presidential results map for ${units.length} ${unitWord.many}.${revealing ? ` Some ${unitWord.many} are awaiting declaration.` : ''} Use the ${unitWord.one} selector to inspect a ${unitWord.one}.`}
      />
      <div className="presidential-region-panel">
        <label className="presidential-region-select">
          <span>{unitWord.label}</span>
          <select
            value={selectValue}
            onChange={event => {
              if (event.target.value) onSelectKey(event.target.value);
            }}
          >
            {selectValue === '' && <option value="" disabled>Choose a {unitWord.one}</option>}
            {units.map(unit => <option key={unit.key} value={unit.key}>{unit.name}</option>)}
          </select>
        </label>
        {showPending ? (
          <div className="presidential-region-pending">
            <p>Declaring {unitWord.many}…</p>
            <span>Results appear as each {unitWord.one} is declared.</span>
          </div>
        ) : displayedKey && showPanel ? (
          <>
            <h3 className="presidential-region-title">{displayedName}</h3>
            {(selectedEv !== undefined || unitLeader) && (
              <p className="presidential-region-meta">
                {selectedEv !== undefined && (
                  <>
                    {selectedEv} electoral votes
                    {delegationRound && selectedLeader ? ` · ${selectedLeader.leader} won the state delegation` : ''}
                  </>
                )}
                {selectedEv !== undefined && unitLeader ? ' · ' : ''}
                {unitLeader && unitRunnerUp
                  ? `${unitLeader.row.leader} leads by ${unitMargin?.toFixed(1)} pts over ${unitRunnerUp.row.leader}`
                  : unitLeader ? `${unitLeader.row.leader} leads` : ''}
              </p>
            )}
            <ul className="presidential-region-list">
              {sortedUnitRows.map(({ row, share }) => (
                  <li key={row.candidateId} className="presidential-region-row">
                    <span className="presidential-region-candidate" title={`${row.leader} — ${row.party}`}>
                      <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                      <span>{row.leader}</span>
                    </span>
                    <span className="presidential-region-track" aria-hidden="true">
                      <i style={{ width: `${share}%`, backgroundColor: row.colour }} />
                    </span>
                    <span className="presidential-region-pct">{share.toFixed(1)}%</span>
                  </li>
                ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
    </>
  );
}

export default function PresidentialResultsView() {
  const { state, actions } = useGame();
  const [graphView, setGraphView] = useState<GraphView>();
  const presidential = state.presidential;
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const presidentialUnitLabel = useCallback((key: string) => presidentialMapUnitLabel(config, key), [config]);
  const system = presidential ? presidentialSystemForResult(presidential, state.country) : 'two-round';
  const hasRunoff = !!presidential?.secondRound;
  const hasThirdElection = !!presidential?.thirdRound;
  const isElectoralCollege = system === 'electoral-college';
  const isPlurality = system === 'plurality';
  const isPluralitySpread = system === 'plurality-spread';
  const finalStageRound: RoundNumber = hasThirdElection ? 3 : hasRunoff ? 2 : 1;
  const roundName = useCallback((round: RoundNumber): string => {
    if (isElectoralCollege) {
      return round === 1 ? 'General election' : round === 2 ? 'Contingent election' : 'Third election';
    }
    if (isPluralitySpread) {
      return round === 1 ? 'First election' : round === 2 ? 'Second election' : 'Third election';
    }
    return round === 1 ? 'First round' : round === 2 ? 'Second round' : 'Third election';
  }, [isElectoralCollege, isPluralitySpread]);
  const unitWord = isElectoralCollege
    ? { one: 'state', many: 'states', label: 'State' }
    : config?.presidentialUnitLabels
      ? {
          one: config.presidentialUnitLabels.one,
          many: config.presidentialUnitLabels.many,
          label: `${config.presidentialUnitLabels.one[0].toUpperCase()}${config.presidentialUnitLabels.one.slice(1)}`,
        }
      : { one: 'region', many: 'regions', label: 'Region' };
  const unitLabel = unitWord.one[0].toUpperCase() + unitWord.one.slice(1);
  const spreadInfo = useMemo(() => presidentialSpreadInfo(config), [config]);
  const firstRoundRule = useMemo(() => presidentialFirstRoundInfo(config), [config]);
  const secondElectionSpreadText = spreadInfo
    ? `a majority of the votes cast and at least ${spreadInfo.thresholdPercent}% of the votes cast in at least ${spreadInfo.minRegions} of ${spreadInfo.totalRegions} ${spreadInfo.scopeText}${spreadInfo.minRegions * 2 > spreadInfo.totalRegions ? ' (more than half)' : ''}`
    : undefined;
  const unitAdjective = isElectoralCollege ? 'state' : unitWord.one === 'region' ? 'regional' : unitWord.one;
  const revealKey = useMemo(
    () => (presidential ? presidentialRevealKey(state, presidential) : ''),
    [state, presidential],
  );
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const firstRevealKey = revealKey ? `${revealKey}|round1` : '';
  const secondRevealKey = revealKey ? `${revealKey}|round2` : '';
  const thirdRevealKey = revealKey ? `${revealKey}|round3` : '';
  // Fresh multi-stage results reveal the first stage on arrival. Later stages
  // are strictly manual: they start when the player selects that stage's tab.
  // Reduced-motion and already-seen results land settled.
  const planForRound = useCallback((round: RoundNumber) => {
    if (!presidential) return null;
    const result = round === 3 && presidential.thirdRound
      ? presidential.thirdRound
      : round === 2 && presidential.secondRound
        ? presidential.secondRound
        : round === 1
          ? presidential.firstRound
          : undefined;
    const roundBreakdown = isElectoralCollege ? result?.states : result?.regions;
    return buildPresidentialRevealPlan(config, roundBreakdown);
  }, [config, isElectoralCollege, presidential]);
  const [activeRound, setActiveRound] = useState<RoundNumber>(() => {
    if (finalStageRound === 1) return 1;
    if (reducedMotion) return finalStageRound;
    // National-only results (no map or reveal plan) open settled on the final round.
    const stages: RoundNumber[] = finalStageRound === 3 ? [1, 2, 3] : [1, 2];
    if (stages.every(stage => !planForRound(stage))) return finalStageRound;
    if (!hasSeenReveal(firstRevealKey)) return 1;
    if (hasRunoff && !hasSeenReveal(secondRevealKey)) return 1;
    if (hasThirdElection && !hasSeenReveal(thirdRevealKey)) return 1;
    return finalStageRound;
  });
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const plan = useMemo(() => planForRound(activeRound), [planForRound, activeRound]);
  const currentRevealKey = activeRound === 3
    ? thirdRevealKey
    : activeRound === 2 ? secondRevealKey : firstRevealKey;

  // Declaration Night is ephemeral presentation state. The first round plays
  // once on arrival; the runoff reveal plays when its tab is selected. Replay
  // re-runs whichever round is currently on screen.
  const [reveal, setReveal] = useState<{ active: boolean; run: number }>(() => {
    const autoPlay = !!presidential
      && !!plan
      && !reducedMotion
      && !hasSeenReveal(currentRevealKey);
    return { active: autoPlay, run: autoPlay ? 1 : 0 };
  });
  const revealActive = reveal.active;
  const revealActiveRef = useRef(revealActive);
  revealActiveRef.current = revealActive;
  const [revealSpeed, setRevealSpeed] = useState(1);
  const revealSpeedRef = useRef(revealSpeed);
  revealSpeedRef.current = revealSpeed;

  const [marks, setMarks] = useState<{
    declared: ReadonlySet<string>;
    justDeclared: ReadonlySet<string>;
  }>(() => ({ declared: new Set(), justDeclared: new Set() }));
  const [revealAnnouncement, setRevealAnnouncement] = useState('');
  const [liveMilestones, setLiveMilestones] = useState<ResultMilestone[]>([]);
  const milestoneTrackerRef = useRef<PresidentialMilestoneTracker>(createPresidentialMilestoneTracker());
  const milestoneRunRef = useRef<{ key: string; active: boolean }>({ key: '', active: false });
  const milestoneRound = presidential
    ? activeRound === 3 && presidential.thirdRound
      ? presidential.thirdRound
      : activeRound === 2 && presidential.secondRound
        ? presidential.secondRound
        : presidential.firstRound
    : undefined;
  const milestoneBreakdown = milestoneRound
    ? (isElectoralCollege ? milestoneRound.states : milestoneRound.regions)
    : undefined;
  const milestoneContext = useMemo(() => (milestoneRound && milestoneBreakdown
    ? {
        rows: milestoneRound.results,
        breakdown: milestoneBreakdown,
        unitOne: unitWord.one,
        unitMany: unitWord.many,
        unitLabel: presidentialUnitLabel,
      }
    : null), [milestoneRound, milestoneBreakdown, presidentialUnitLabel, unitWord.many, unitWord.one]);

  useEffect(() => {
    if (!milestoneContext) {
      milestoneTrackerRef.current = createPresidentialMilestoneTracker();
      milestoneRunRef.current.active = false;
      setLiveMilestones(previous => (previous.length ? [] : previous));
      return;
    }
    const key = `${activeRound}:${reveal.run}`;
    if (!revealActive) {
      milestoneRunRef.current.active = false;
      // Clear log only if switching to a different round that hasn't run this reveal
      if (milestoneRunRef.current.key && !milestoneRunRef.current.key.startsWith(`${activeRound}:`)) {
        setLiveMilestones([]);
      }
      return;
    }
    if (!milestoneRunRef.current.active || milestoneRunRef.current.key !== key) {
      milestoneRunRef.current = { key, active: true };
      milestoneTrackerRef.current = createPresidentialMilestoneTracker();
      setLiveMilestones([]);
    }
    const { tracker, milestones } = advancePresidentialMilestones(
      milestoneContext,
      milestoneTrackerRef.current,
      marks.declared,
    );
    milestoneTrackerRef.current = tracker;
    if (milestones.length) {
      setLiveMilestones(previous => appendMilestones(previous, milestones, 32));
    }
  }, [activeRound, marks.declared, milestoneContext, reveal.run, revealActive]);

  const liveRace = useMemo(() => {
    if (!presidential || !revealActive) return null;
    const showingRunoff = activeRound === 2 && !!presidential.secondRound;
    const showingThird = activeRound === 3 && !!presidential.thirdRound;
    const showingLaterStage = showingRunoff || showingThird;
    const roundResult = showingThird
      ? presidential.thirdRound!
      : showingRunoff ? presidential.secondRound! : presidential.firstRound;
    const roundRows = roundResult.results;
    if (!roundRows.length) return null;
    if (isElectoralCollege && showingRunoff) {
      if (roundRows.length !== 2) return null;
      const states = roundResult.states;
      if (!states || states.unit !== 'state-delegations') return null;
      const counts: Record<number, number> = {};
      for (const row of roundRows) counts[row.candidateId] = 0;
      for (const state of marks.declared) {
        const leaderId = states.leaders[state];
        if (leaderId !== undefined && counts[leaderId] !== undefined) counts[leaderId] += 1;
      }
      const totalUnits = states.totalUnits || Object.keys(states.leaders).length;
      const majorityUnits = states.majorityUnits || Math.floor(totalUnits / 2) + 1;
      return {
        candidates: [...roundRows].sort((a, b) => a.candidateId - b.candidateId),
        shares: Object.fromEntries(roundRows.map(row => [
          row.candidateId,
          totalUnits > 0 ? (counts[row.candidateId] / totalUnits) * 100 : 0,
        ])) as Record<number, number>,
        counts,
        mid: totalUnits > 0 ? (majorityUnits / totalUnits) * 100 : 50,
        headline: `Racing to ${majorityUnits} state delegations as the states report…`,
        shareLabel: 'state delegations',
      };
    }
    const shareBreakdown = isElectoralCollege ? roundResult.states : roundResult.regions;
    if (!shareBreakdown) return null;
    return {
      candidates: [...roundRows].sort((a, b) => a.candidateId - b.candidateId),
      shares: presidentialDeclaredShares(
        shareBreakdown,
        marks.declared,
        presidentialRegionWeights(state.country),
      ),
      counts: undefined,
      mid: showingLaterStage ? 50 : undefined,
      headline: showingLaterStage
        ? `Racing to 50% as the ${unitWord.many} report…`
        : `Counting the votes as the ${unitWord.many} report…`,
      shareLabel: 'declared vote',
    };
  }, [activeRound, isElectoralCollege, marks.declared, presidential, revealActive, state.country, unitWord.many, unitWord.one]);
  const replayBtnRef = useRef<HTMLButtonElement>(null);
  const skipBtnRef = useRef<HTMLButtonElement>(null);
  const roundTabRefs = useRef<Partial<Record<RoundNumber, HTMLButtonElement | null>>>({});
  const focusSkipOnRunRef = useRef(false);
  const restoreFocusOnSettleRef = useRef(false);
  const prevRevealActiveRef = useRef(revealActive);

  const declareRegions = useCallback((regions: string[]) => {
    if (!regions.length) return;
    setMarks(prev => {
      const declared = new Set(prev.declared);
      const justDeclared = new Set(prev.justDeclared);
      let changed = false;
      for (const region of regions) {
        if (declared.has(region)) continue;
        declared.add(region);
        justDeclared.add(region);
        changed = true;
      }
      return changed ? { declared, justDeclared } : prev;
    });
  }, []);

  const finishReveal = useCallback(() => {
    if (!revealActiveRef.current) return;
    const active = typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null;
    restoreFocusOnSettleRef.current = !!active?.classList?.contains('presidential-reveal-skip');
    revealActiveRef.current = false;
    setRevealSpeed(1);
    setReveal(prev => (prev.active ? { ...prev, active: false } : prev));
    setMarks({ declared: new Set(plan?.regionOrder ?? []), justDeclared: new Set() });
    if (plan) {
      if (currentRevealKey) markRevealSeen(currentRevealKey);
      setRevealAnnouncement(`All ${plan.steps.length} ${unitWord.many} declared.`);
    }
  }, [plan, currentRevealKey, unitWord.many]);
  const finishRevealRef = useRef(finishReveal);
  finishRevealRef.current = finishReveal;

  const handleSelectRegion = useCallback((nextRegion: string) => {
    if (!nextRegion) return;
    if (revealActiveRef.current) declareRegions([nextRegion]);
    setSelectedRegion(nextRegion);
  }, [declareRegions]);

  const handleRoundChange = useCallback((nextRound: RoundNumber) => {
    if (nextRound === activeRound) return;
    if (revealActiveRef.current) finishRevealRef.current();
    setSelectedRegion(null);
    const nextPlan = planForRound(nextRound);
    const nextKey = nextRound === 3 ? thirdRevealKey : nextRound === 2 ? secondRevealKey : firstRevealKey;
    const stageExists = nextRound === 1 || (nextRound === 2 && hasRunoff) || (nextRound === 3 && hasThirdElection);
    const shouldReveal = !!presidential
      && !!nextPlan
      && !reducedMotion
      && !hasSeenReveal(nextKey)
      && stageExists;
    setRevealSpeed(1);
    setActiveRound(nextRound);
    if (shouldReveal) {
      setMarks({ declared: new Set(), justDeclared: new Set() });
      setRevealSpeed(1);
      focusSkipOnRunRef.current = false;
      revealActiveRef.current = true;
      setReveal(prev => ({ active: true, run: prev.run + 1 }));
    } else {
      setMarks({ declared: new Set(nextPlan?.regionOrder ?? []), justDeclared: new Set() });
      revealActiveRef.current = false;
      setReveal(prev => (prev.active ? { ...prev, active: false } : prev));
    }
  }, [activeRound, firstRevealKey, hasThirdElection, planForRound, presidential, reducedMotion, secondRevealKey, thirdRevealKey]);

  const handleReplayReveal = useCallback(() => {
    if (!plan || reducedMotion || revealActiveRef.current) return;
    setSelectedRegion(null);
    setMarks({ declared: new Set(), justDeclared: new Set() });
    setRevealSpeed(1);
    focusSkipOnRunRef.current = true;
    revealActiveRef.current = true;
    setReveal(prev => ({ active: true, run: prev.run + 1 }));
  }, [plan, reducedMotion]);

  const handleSkipReveal = useCallback(() => {
    finishRevealRef.current();
  }, []);

  const handleRevealClick = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    if (!revealActiveRef.current || event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest('button, a, input, select, textarea, label, [role="tab"], .presidential-map-region')) return;
    setRevealSpeed(speed => Math.min(8, speed * 2));
  }, []);

  // Announce only start and completion; the counter is visual and the map's
  // unit titles reveal each result once that unit is declared.
  useEffect(() => {
    if (!revealActive || !plan) return;
    setRevealAnnouncement(
      `Declaring presidential results for ${displayCountryName(state.country)}, ${plan.steps.length} ${unitWord.many}.`,
    );
  }, [revealActive, reveal.run, plan, state.country, unitWord.many]);

  // rAF scheduler: advance virtual elapsed time so taps can multiply speed
  // without restarting the reveal run.
  useEffect(() => {
    if (!revealActive || !plan) return;
    let elapsed = 0;
    let lastFrame = performance.now();
    let cursor = 0;
    let raf = 0;
    const tick = (now: number) => {
      elapsed += Math.max(0, now - lastFrame) * Math.max(1, revealSpeedRef.current);
      lastFrame = now;
      const due: string[] = [];
      while (cursor < plan.steps.length && elapsed >= plan.steps[cursor].atMs) {
        due.push(plan.steps[cursor].region);
        cursor += 1;
      }
      if (due.length) declareRegions(due);
      if (cursor >= plan.steps.length && elapsed >= plan.totalMs + PRESIDENTIAL_REVEAL_SETTLE_MS) {
        finishRevealRef.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [revealActive, reveal.run, plan, declareRegions]);

  // A hidden tab completes immediately rather than finishing stale timers later.
  useEffect(() => {
    if (!revealActive) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') finishRevealRef.current();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'hidden') finishRevealRef.current();
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [revealActive]);

  // Esc skips, unless focus is inside a native form control or dialog.
  useEffect(() => {
    if (!revealActive) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('[role="dialog"]')) return;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      finishRevealRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [revealActive]);

  // Replay replaces its button with Skip; move focus there for keyboard users.
  useEffect(() => {
    if (!revealActive || !focusSkipOnRunRef.current) return;
    focusSkipOnRunRef.current = false;
    skipBtnRef.current?.focus({ preventScroll: true });
  }, [revealActive, reveal.run]);

  // If Skip disappears under focus as the reveal settles, return focus to Replay
  // rather than dropping it to <body>. Never steal focus on an unattended reveal.
  useEffect(() => {
    const wasActive = prevRevealActiveRef.current;
    prevRevealActiveRef.current = revealActive;
    if (!wasActive || revealActive || typeof document === 'undefined') return;
    const shouldRestore = restoreFocusOnSettleRef.current;
    restoreFocusOnSettleRef.current = false;
    if (!shouldRestore) return;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const id = requestAnimationFrame(() => {
      if (!revealActiveRef.current) replayBtnRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [revealActive]);

  if (!presidential) {
    return (
      <div className="presidential presidential-empty">
        <h1>No presidential result available</h1>
        <button type="button" className="presidential-btn" onClick={actions.resetGame}>Start a new campaign</button>
      </div>
    );
  }

  const round = activeRound === 3 && presidential.thirdRound
    ? presidential.thirdRound
    : activeRound === 2 && presidential.secondRound
      ? presidential.secondRound
      : presidential.firstRound;
  const rows = round.results;
  const breakdown = isElectoralCollege ? round.states : round.regions;
  const showingSecondStage = activeRound === 2 && !!presidential.secondRound;
  const showingThirdStage = activeRound === 3 && !!presidential.thirdRound;
  const showingLaterStage = showingSecondStage || showingThirdStage;
  const isFinalStage = activeRound === finalStageRound;
  const isContingent = isElectoralCollege && activeRound === 2;
  const firstRound = presidential.firstRound;
  const firstRows = firstRound.results;
  const firstById = new Map(firstRows.map(row => [row.candidateId, row]));
  const previousStageRows = activeRound === 3 && presidential.secondRound
    ? presidential.secondRound.results
    : firstRows;
  const previousStageById = new Map(previousStageRows.map(row => [row.candidateId, row]));
  const previousStageLabel = activeRound === 3
    ? roundName(2)
    : isElectoralCollege ? 'General' : roundName(1);
  const stats = state.postElectionStats;
  const blocs = [...(state.blocStats ?? [])].sort((a, b) => b.weight - a.weight);
  const canViewGraphs = state.pollingHistory.length > 0 || !!state.governmentTenures?.length;
  const withdrawals = state.presidentialWithdrawals ?? [];
  const showSpread = !!spreadInfo && !!round.regions && !isElectoralCollege
    && (activeRound === 1 || (isPluralitySpread && activeRound === 2));
  const spreadRows = showSpread && spreadInfo && round.regions
    ? round.results.map(row => ({
        row,
        status: presidentialSpreadStatus(round.regions, row.candidateId, spreadInfo),
      }))
    : [];
  const firstLeader = firstRows[0] ?? rows[0] ?? firstRound.results[0];
  const decidedRound = presidential.thirdRound
    ? presidential.thirdRound
    : presidential.runoff && presidential.secondRound
      ? presidential.secondRound
      : firstRound;
  const winnerSource = decidedRound.results;
  const winner = winnerSource.find(row => row.candidateId === presidential.winnerId) ?? winnerSource[0] ?? firstLeader;
  const finalistPair = (() => {
    const fromIds = (presidential.finalistIds ?? [])
      .map(id => firstById.get(id))
      .filter((row): row is PresidentialResultRow => !!row);
    if (fromIds.length >= 2) return [fromIds[0], fromIds[1]] as const;
    if (firstRows.length >= 2) return [firstRows[0], firstRows[1]] as const;
    return undefined;
  })();
  const nextStageRound: RoundNumber | undefined = activeRound < finalStageRound
    ? (activeRound === 1 ? 2 : 3)
    : undefined;
  const heroRow = isFinalStage || !presidential.runoff
    ? winner
    : finalistPair?.[0] ?? firstLeader;
  const statusHeadline = isFinalStage || !presidential.runoff
    ? `Elected: ${winner.leader}`
    : isElectoralCollege
      ? finalistPair
        ? `Contingent election: ${finalistPair[0].leader} vs ${finalistPair[1].leader}`
        : 'Contingent election'
      : isPluralitySpread
        ? finalistPair
          ? `${roundName(nextStageRound ?? 2)}: ${finalistPair[0].leader} vs ${finalistPair[1].leader}`
          : `${roundName(nextStageRound ?? 2)} required`
        : finalistPair
          ? `Runoff: ${finalistPair[0].leader} vs ${finalistPair[1].leader}`
          : 'Runoff required';
  const statsRound = isElectoralCollege && activeRound === 2 ? firstRound : round;
  const totalVotes = statsRound.results.reduce((sum, row) => sum + row.votes, 0);
  const scale = state.countryData.scale || 1;
  const turnout = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;
  const roundLabel = isElectoralCollege
    ? activeRound === 2 ? 'Contingent election' : 'General election'
    : isPlurality
      ? 'Presidential election'
      : roundName(activeRound);
  const resultKicker = isFinalStage && (hasRunoff || hasThirdElection)
    ? `Final result · ${roundLabel}`
    : roundLabel;
  const heroContrast = contrastWithPaperText(heroRow.colour);
  const declaredCount = Math.min(marks.declared.size, plan?.steps.length ?? 0);
  const stateBreakdown = isStateBreakdown(breakdown) ? breakdown : undefined;
  const usInfo = usElectoralCollegeSummary();
  const winnerDelegations = isElectoralCollege && presidential.secondRound?.states
    ? presidential.secondRound.states.totals[String(presidential.winnerId)] ?? 0
    : undefined;
  const generalMajority = usInfo.majority;
  const showSwing = true;
  const rowViews = rows.map(row => {
    const status = winnerBadge(
      row,
      activeRound,
      finalStageRound,
      presidential.runoff,
      system,
      presidential.finalistIds,
      presidential.winnerId,
    );
    const isWinner = isFinalStage && row.candidateId === presidential.winnerId;
    const isAdvancing = !!status?.startsWith('Advances');
    const firstRow = firstById.get(row.candidateId);
    const previousRow = previousStageById.get(row.candidateId);
    const openingShare = state.initialPollResults[row.party];
    const swing = showingLaterStage
      ? previousRow ? row.percentage - previousRow.percentage : undefined
      : openingShare !== undefined ? row.percentage - openingShare : undefined;
    const votesLabel = isContingent
      ? `${row.votes} ${row.votes === 1 ? 'delegation' : 'delegations'}`
      : formatVotes(row.votes, scale);
    let comparison: string | undefined;
    if (isContingent) {
      comparison = firstRow
        ? `General: ${formatVotes(firstRow.votes, scale)} (${firstRow.percentage.toFixed(1)}%) · ${firstRow.electoralVotes ?? 0} EV`
        : undefined;
    } else if (showingLaterStage) {
      comparison = previousRow ? `${previousStageLabel}: ${previousRow.percentage.toFixed(1)}%` : undefined;
    }
    const evLabel = isElectoralCollege && activeRound === 1
      ? `${row.electoralVotes ?? 0} EV${row.statesWon !== undefined ? ` · ${row.statesWon} ${row.statesWon === 1 ? 'state' : 'states'}` : ''}`
      : undefined;
    return { row, status, isAdvancing, isWinner, firstRow, previousRow, swing, votesLabel, comparison, evLabel };
  });
  const nationalShareLabel = isContingent ? 'State delegation share by candidate' : 'National vote share by candidate';
  const nationalShareSummary = rows
    .map(row => `${row.leader} (${row.party}) ${row.percentage.toFixed(1)}%`)
    .join(', ');
  const runoffTransfers = !isElectoralCollege && showingSecondStage && presidential.runoff
    ? presidential.secondRound?.transfers
    : undefined;
  const highlightRound = isElectoralCollege && activeRound === 2 ? firstRound : round;
  const highlightBreakdown = isElectoralCollege ? highlightRound.states : highlightRound.regions;
  const unitSummary = summarizePresidentialUnits(highlightRound.results, highlightBreakdown);
  const withdrawnPlayer = state.presidentialWithdrawals?.find(withdrawal => withdrawal.isPlayer);
  const highlightUnitLabel = (unit: string) => presidentialMapUnitLabel(config, unit);
  const mapHeading = isElectoralCollege
    ? activeRound === 2 ? 'Contingent election by state' : 'Results by state'
    : breakdown ? `Results by ${unitWord.one}` : 'National result';
  const mustViewRunoff = nextStageRound !== undefined;
  const runoffActionLabel = nextStageRound ? roundName(nextStageRound) : 'Start next term';
  const stageOptions: RoundNumber[] = [1, ...(hasRunoff ? [2] : []), ...(hasThirdElection ? [3] : [])] as RoundNumber[];
  const settledMilestones = buildPresidentialSettledMilestones({
    system,
    activeRound,
    isFinalStage,
    rows,
    breakdown,
    unitMany: unitWord.many,
    winner,
    finalists: finalistPair,
    nextStageLabel: nextStageRound ? roundName(nextStageRound) : undefined,
    winnerDelegations,
    electoralMajority: generalMajority,
    unitSummary,
  });
  const finalRevealKey = finalStageRound === 3
    ? thirdRevealKey
    : finalStageRound === 2 ? secondRevealKey : firstRevealKey;
  const finalRevealed = !revealActive && (isFinalStage || (!!finalRevealKey && hasSeenReveal(finalRevealKey)));
  const handleRoundTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (isPlurality) return;
    const idx = stageOptions.indexOf(activeRound);
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % stageOptions.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + stageOptions.length) % stageOptions.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = stageOptions.length - 1;
    if (nextIdx === -1) return;
    event.preventDefault();
    const next = stageOptions[nextIdx];
    handleRoundChange(next);
    requestAnimationFrame(() => roundTabRefs.current[next]?.focus({ preventScroll: true }));
  };
  return (
    <div className="presidential" onClick={handleRevealClick}>
      <div className="presidential-shell">
        <header className="presidential-head">
          <div className="presidential-head-top">
            <div className="presidential-heading">
              <p className="presidential-kicker">
                {displayCountryName(state.country)} · Presidential election
                {state.snapElection ? ' · Snap election' : ''}
              </p>
              <h1 className="presidential-title">
                {isElectoralCollege
                  ? 'The road to the White House'
                  : state.country === 'FRANCE' ? 'La course à la présidence' : 'Race for the presidency'}
              </h1>
            </div>
            <ThemeToggle compact className="presidential-header-toggle" />
          </div>
          {!isPlurality && (
            <div className="presidential-round-tabs" role="tablist" aria-label="Election round" onKeyDown={handleRoundTabKeyDown}>
              {stageOptions.map(stage => (
                <button
                  key={stage}
                  ref={el => { roundTabRefs.current[stage] = el; }}
                  id={`presidential-round-tab-${stage}`}
                  type="button"
                  role="tab"
                  aria-selected={activeRound === stage}
                  aria-controls="presidential-round-panel"
                  tabIndex={activeRound === stage ? 0 : -1}
                  className="presidential-round-tab"
                  onClick={() => handleRoundChange(stage)}
                >
                  {roundName(stage)}
                </button>
              ))}
            </div>
          )}
        </header>

        {state.country === 'IRELAND' && (
          <p className="presidential-withdrawal-note">
            <strong>Approximation:</strong> Ireland elects its President by single-seat PR-STV
            (instant-runoff voting), not a two-round runoff. This results screen uses two-round
            mechanics only as an inaccurate stand-in.
          </p>
        )}

        {withdrawnPlayer && (
          <p className="presidential-withdrawal-note" role="status">
            <strong>You withdrew from the presidential race.</strong>{' '}
            {withdrawnPlayer.leader} ({withdrawnPlayer.party}) stood down in week {withdrawnPlayer.week};
            the election went ahead without your candidacy.
          </p>
        )}

        <div
          id="presidential-round-panel"
          className="presidential-round-panel"
          role={!isPlurality ? 'tabpanel' : undefined}
          aria-labelledby={!isPlurality ? `presidential-round-tab-${activeRound}` : undefined}
        >
        <div className="presidential-grid">
          <section className="presidential-card presidential-results-card" aria-labelledby="presidential-results-heading">
            {revealActive ? (
              liveRace ? (
                <div className="presidential-live-race" role="group" aria-label="Declaration Night live count">
                  <div className="presidential-race-head">
                    <div>
                      <p className="presidential-hero-kicker">
                        <span className="presidential-race-pulse" aria-hidden="true" />
                        Declaration Night · Live count
                      </p>
                      <h2 id="presidential-results-heading">{liveRace.headline}</h2>
                    </div>
                    <p className="presidential-race-status">
                      <strong>{declaredCount}</strong> of {plan?.steps.length ?? 0} {unitWord.many} declared
                    </p>
                  </div>
                  <div className="presidential-race-list" role="group" aria-label="Live national vote shares">
                    {liveRace.candidates.map(row => {
                      const share = Math.max(0, Math.min(100, liveRace.shares[row.candidateId] ?? 0));
                      const count = liveRace.counts?.[row.candidateId];
                      return (
                        <div
                          key={row.candidateId}
                          className="presidential-race-row"
                          role="group"
                          aria-label={`${row.leader} (${row.party}): ${share.toFixed(1)}% of ${liveRace.shareLabel}${count !== undefined ? ` (${count})` : ''}`}
                        >
                          <div className="presidential-race-label">
                            <i className="presidential-race-dot" style={{ backgroundColor: row.colour }} aria-hidden="true" />
                            <span className="presidential-race-name">{row.leader}</span>
                            <span className="presidential-race-party">{row.party}</span>
                            <span className="presidential-race-pct">
                              {share.toFixed(1)}%{count !== undefined ? ` · ${count}` : ''}
                            </span>
                          </div>
                          <div className="presidential-race-track" aria-hidden="true">
                            <span
                              className="presidential-race-fill"
                              style={{ width: `${share}%`, backgroundColor: row.colour }}
                            />
                            {liveRace.mid !== undefined && (
                              <span className="presidential-race-mid" style={{ left: `${liveRace.mid}%` }} />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <ResultsMilestones items={liveMilestones.slice(-4)} live />
                </div>
              ) : (
                <div className="presidential-live-pending" role="group" aria-label="Declaration Night in progress">
                  <p className="presidential-hero-kicker">Declaration Night</p>
                  <h2 id="presidential-results-heading">Declaring the {unitAdjective} results…</h2>
                  <p className="presidential-card-note">
                    {declaredCount} of {plan?.steps.length ?? 0} {unitWord.many} declared.
                    The result will be announced when every {unitWord.one} has reported.
                  </p>
                  <ResultsMilestones items={liveMilestones.slice(-4)} live />
                </div>
              )
            ) : (
              <>
                <div className="presidential-result-head">
                  <span
                    className="presidential-hero-monogram"
                    style={{ backgroundColor: heroRow.colour, color: heroContrast.color }}
                    aria-hidden="true"
                  >
                    {initials(heroRow.leader)}
                  </span>
                  <div className="presidential-hero-text">
                    <p className="presidential-hero-kicker">{resultKicker}</p>
                    <h2 id="presidential-results-heading">{statusHeadline}</h2>
                  </div>
                </div>
                {finalRevealed && (
                  <div className="result-report-slot">
                    <ReportButton />
                  </div>
                )}
                <div
                  className="presidential-nation-bar"
                  role="img"
                  aria-label={`${nationalShareLabel}: ${nationalShareSummary}`}
                >
                  {rows.map(row => (
                    <span
                      key={row.candidateId}
                      className="presidential-nation-segment"
                      style={{
                        width: `${Math.max(0, Math.min(100, row.percentage))}%`,
                        backgroundColor: row.colour,
                      }}
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <dl className="presidential-summary-stats" aria-label="Result summary">
                  <div>
                    <dt>Turnout</dt>
                    <dd>{turnout !== null ? `${turnout.toFixed(1)}%` : '—'}</dd>
                  </div>
                  <div>
                    <dt>Votes cast</dt>
                    <dd>{formatVotes(totalVotes, scale)}</dd>
                  </div>
                  {isElectoralCollege && stateBreakdown && (
                    <div>
                      <dt>{stateBreakdown.unit === 'state-delegations' ? 'State delegations' : 'Electoral votes'}</dt>
                      <dd>{stateBreakdown.totalUnits}</dd>
                    </div>
                  )}
                </dl>
                <ResultsMilestones
                  items={settledMilestones}
                  title={isFinalStage ? 'Final records' : 'Declaration Night'}
                  logItems={liveMilestones}
                />
                <ol className="presidential-standings" aria-label={`${roundLabel} results by candidate`}>
                  {rowViews.map((view, index) => {
                    const { row, status, isAdvancing, isWinner, swing, votesLabel, comparison, evLabel } = view;
                    const statusTone = status === 'Elected'
                      ? ' is-elected'
                      : status === 'Runner-up'
                        ? ' is-runner-up'
                        : isAdvancing ? ' is-advancing' : ' is-eliminated';
                    return (
                      <li
                        key={row.candidateId}
                        className={`presidential-standing${row.isPlayer ? ' is-player' : ''}${isWinner ? ' is-winner' : ''}${isAdvancing ? ' is-advancing' : ''}`}
                      >
                        <div className="presidential-standing-main">
                          <span className="presidential-standing-rank" aria-hidden="true">{index + 1}</span>
                          <span
                            className="presidential-monogram"
                            style={{ backgroundColor: row.colour, color: contrastWithPaperText(row.colour).color }}
                            aria-hidden="true"
                          >
                            {initials(row.leader)}
                          </span>
                          <span className="presidential-standing-id">
                            <strong>{row.leader}</strong>
                            <span className="presidential-standing-party">
                              <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                              {row.party}
                              {row.isPlayer ? ' · Your candidate' : ''}
                            </span>
                          </span>
                          <span className="presidential-standing-numbers">
                            <strong>{row.percentage.toFixed(1)}%</strong>
                            <small>{votesLabel}</small>
                          </span>
                        </div>
                        <div className="presidential-standing-track" aria-hidden="true">
                          <span
                            style={{
                              width: `${Math.max(0, Math.min(100, row.percentage))}%`,
                              backgroundColor: row.colour,
                            }}
                          />
                        </div>
                        {(status || comparison || evLabel || showSwing) && (
                          <div className="presidential-standing-meta">
                            {status && <span className={`presidential-status-badge${statusTone}`}>{status}</span>}
                            {comparison && <span>{comparison}</span>}
                            {evLabel && <span>{evLabel}</span>}
                            {showSwing && (
                              <span className="presidential-swing-cell">
                                Swing{' '}
                                {swing !== undefined ? (
                                  <span className={swing > 0 ? 'is-gain' : swing < 0 ? 'is-loss' : ''}>
                                    {swing > 0 ? '+' : swing < 0 ? '−' : ''}{Math.abs(swing).toFixed(1)} pp
                                  </span>
                                ) : '—'}
                              </span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <div className="presidential-table-wrap">
                  <table className="presidential-table">
                    <caption className="presidential-sr-only">
                      {isPlurality ? `${roundLabel} results by candidate` : `${roundLabel} presidential results by candidate`}
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Candidate</th>
                        {isContingent ? (
                          <>
                            <th scope="col" className="num">State delegations</th>
                            <th scope="col" className="num">Delegation share</th>
                            <th scope="col" className="num">General votes</th>
                            <th scope="col" className="num">General share</th>
                            <th scope="col" className="num">Electoral votes</th>
                          </>
                        ) : (
                          <>
                            {showingLaterStage && <th scope="col" className="num">{previousStageLabel}</th>}
                            <th scope="col" className="num">Votes</th>
                            <th scope="col" className="num">Share</th>
                            {isElectoralCollege && activeRound === 1 && (
                              <th scope="col" className="num">Electoral votes</th>
                            )}
                          </>
                        )}
                        {showSwing && (
                          <th
                            scope="col"
                            className="num"
                            title={isContingent
                              ? 'Delegation share minus general-election share'
                              : showingLaterStage ? `Share change from ${previousStageLabel.toLowerCase()}` : 'Share change from the opening poll'}
                          >
                            Swing
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {rowViews.map(view => {
                        const { row, status, isAdvancing, isWinner, firstRow, previousRow, swing } = view;
                        const shareWidth = `${Math.max(0, Math.min(100, row.percentage))}%`;
                        const statusTone = status === 'Elected'
                          ? ' is-elected'
                          : status === 'Runner-up'
                            ? ' is-runner-up'
                            : isAdvancing ? ' is-advancing' : ' is-eliminated';
                        return (
                          <tr key={row.candidateId} className={`${row.isPlayer ? 'is-player' : ''}${isWinner ? ' is-winner' : ''}${isAdvancing ? ' is-advancing' : ''}`}>
                            <th scope="row">
                              <span className="presidential-table-candidate">
                                <i
                                  className="presidential-monogram"
                                  style={{ backgroundColor: row.colour, color: contrastWithPaperText(row.colour).color }}
                                  aria-hidden="true"
                                >
                                  {initials(row.leader)}
                                </i>
                                <span>
                                  <strong>{row.leader}</strong>
                                  <small className="presidential-table-party">
                                    <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                                    {row.party}
                                    {row.isPlayer ? ' · Your candidate' : ''}
                                  </small>
                                  {status && <span className={`presidential-status-badge${statusTone}`}>{status}</span>}
                                </span>
                              </span>
                            </th>
                            {isContingent ? (
                              <>
                                <td className="num strong">{row.votes}</td>
                                <td className="num strong presidential-share-cell">
                                  <span>{row.percentage.toFixed(1)}%</span>
                                  <span className="presidential-share-track" aria-hidden="true">
                                    <i style={{ width: shareWidth, backgroundColor: row.colour }} />
                                  </span>
                                </td>
                                <td className="num">{firstRow ? formatVotes(firstRow.votes, scale) : '—'}</td>
                                <td className="num">{firstRow ? `${firstRow.percentage.toFixed(1)}%` : '—'}</td>
                                <td className="num">{firstRow?.electoralVotes ?? 0}</td>
                              </>
                            ) : (
                              <>
                                {showingLaterStage && (
                                  <td className="num">{previousRow ? `${previousRow.percentage.toFixed(1)}%` : '—'}</td>
                                )}
                                <td className="num">{formatVotes(row.votes, scale)}</td>
                                <td className="num strong presidential-share-cell">
                                  <span>{row.percentage.toFixed(1)}%</span>
                                  <span className="presidential-share-track" aria-hidden="true">
                                    <i style={{ width: shareWidth, backgroundColor: row.colour }} />
                                  </span>
                                </td>
                                {isElectoralCollege && activeRound === 1 && (
                                  <td className="num strong presidential-ev-cell">
                                    {row.electoralVotes ?? 0}
                                    {row.statesWon !== undefined && (
                                      <small>{row.statesWon} {row.statesWon === 1 ? 'state' : 'states'}</small>
                                    )}
                                  </td>
                                )}
                              </>
                            )}
                            {showSwing && (
                              <td className="num presidential-swing-cell">
                                {swing !== undefined ? (
                                  <span className={swing > 0 ? 'is-gain' : swing < 0 ? 'is-loss' : ''}>
                                    {swing > 0 ? '+' : swing < 0 ? '−' : ''}{Math.abs(swing).toFixed(1)} pp
                                  </span>
                                ) : '—'}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
            {isElectoralCollege && presidential.runoff && activeRound === 1 && presidential.secondRound && (
              <p className="presidential-card-note">
                No candidate won {generalMajority} electoral votes. The top two advanced to a contingent election decided by the 50 state delegations.
              </p>
            )}
            {isElectoralCollege && presidential.runoff && activeRound === 2 && (
              <p className="presidential-card-note">
                Contingent election result: {winner.leader} ({winner.party}) won {winnerDelegations} state delegations and the presidency.
              </p>
            )}
            {isPluralitySpread && activeRound === 1 && presidential.secondRound && (
              <p className="presidential-card-note">
                No candidate met both first-election conditions: {spreadInfo?.conditionText}.
                {' '}{finalistPair
                  ? `${finalistPair[0].leader} and ${finalistPair[1].leader} contested the second election.`
                  : 'A second election was held.'}
                {presidential.thirdRound
                  ? ' Neither candidate met both second-election conditions, so the same two candidates contested a third election decided by a simple majority of votes cast.'
                  : ''}
              </p>
            )}
            {isPluralitySpread && activeRound === 2 && presidential.secondRound && !presidential.thirdRound && (
              <p className="presidential-card-note">
                Second-election rule: {secondElectionSpreadText}. {winner.leader} met both conditions and was elected.
              </p>
            )}
            {isPluralitySpread && activeRound === 2 && presidential.thirdRound && (
              <p className="presidential-card-note">
                No candidate met both second-election conditions: {secondElectionSpreadText}. A third election was held between the same two candidates, where a simple majority of votes cast decides the presidency.
              </p>
            )}
            {isPluralitySpread && activeRound === 3 && (
              <p className="presidential-card-note">
                Third election: {winner.leader} won a simple majority of votes cast. The 25% state-spread requirement applied to the first and second elections only.
              </p>
            )}
            {!isElectoralCollege && !isPluralitySpread && spreadInfo && presidential.runoff && activeRound === 1 && presidential.secondRound && (
              <p className="presidential-card-note">
                No {state.country === 'INDONESIA' ? 'ticket' : 'candidate'} met both first-round conditions: {spreadInfo.conditionText}. The top two advanced to the second round.
              </p>
            )}
            {!isElectoralCollege && firstRoundRule.custom && activeRound === 1 && (
              <p className="presidential-card-note">
                <strong>First-round rule:</strong> {firstRoundRule.conditionText}.{' '}
                {presidential.runoff
                  ? 'No candidate met either condition, so the top two advanced to the second round.'
                  : 'The first-place candidate met a first-round win condition.'}
              </p>
            )}
            {!isElectoralCollege && spreadInfo && spreadRows.length > 0 && (
              <div className="presidential-spread-note">
                <p className="presidential-card-note">
                  <strong>Spread rule:</strong> {activeRound === 2 && isPluralitySpread
                    ? secondElectionSpreadText
                    : spreadInfo.conditionText || `${spreadInfo.thresholdPercent}% in at least ${spreadInfo.minRegions} ${unitWord.many}`}.
                </p>
                <ul className="presidential-change-list">
                  {spreadRows.map(({ row, status }) => (
                    <li key={row.candidateId}>
                      {row.leader} ({row.party}) — {status.qualifyingRegions} of {status.totalRegions} {unitWord.many} at ≥{spreadInfo.thresholdPercent}%
                      {' '}· {status.met
                        ? (isPluralitySpread ? 'spread requirement met' : 'first-round spread met')
                        : (isPluralitySpread ? 'spread requirement not met' : 'first-round spread not met')}
                    </li>
                  ))}
                </ul>
              </div>
            )}
              </>
            )}
          </section>

          <section className="presidential-card presidential-map-card" aria-labelledby="presidential-map-heading">
            <div className="presidential-card-head">
              <div>
                <h2 id="presidential-map-heading">{mapHeading}</h2>
              </div>
              {plan && revealActive && (
                <div className="presidential-reveal-bar">
                  <span className="presidential-reveal-count">
                    <strong>{declaredCount}</strong> of {plan.steps.length} {unitWord.many} declared
                  </span>
                  <span className="presidential-reveal-hint" aria-hidden="true">
                    {revealSpeed > 1 ? `×${revealSpeed} speed` : 'Tap to speed up'}
                  </span>
                  <button
                    ref={skipBtnRef}
                    type="button"
                    className="presidential-reveal-skip"
                    onClick={handleSkipReveal}
                    aria-label="Skip declaration reveal"
                  >
                    Skip
                  </button>
                </div>
              )}
              {plan && !revealActive && !reducedMotion && (
                <button
                  ref={replayBtnRef}
                  type="button"
                  className="presidential-replay-btn"
                  onClick={handleReplayReveal}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
                    <path d="M4 4v4.5h4.5" />
                  </svg>
                  <span>Replay declaration</span>
                </button>
              )}
            </div>
            {breakdown && config ? (
              <PresidentialMapPanel
                config={config}
                breakdown={breakdown}
                rows={rows}
                selectedKey={selectedRegion}
                revealing={revealActive}
                declaredKeys={marks.declared}
                justDeclaredKeys={marks.justDeclared}
                finalKey={revealActive ? plan?.lastRegion ?? null : null}
                isElectoralCollege={isElectoralCollege}
                onSelectKey={handleSelectRegion}
              />
            ) : (
              <p className="presidential-card-note">
                {!config
                  ? `${displayCountryName(state.country)} has no regional map in this campaign. The presidency is decided by the national popular vote, and results are reported nationally.`
                  : isElectoralCollege
                    ? 'State breakdown is not available for this save.'
                    : `${unitWord.one === 'region' ? 'Regional' : unitWord.label} breakdown is not available for this save.`}
              </p>
            )}
          </section>
        </div>

        {!revealActive && unitSummary && (
          <CollapsibleCard
            title="Highlights"
            subtitle={isContingent
              ? 'General-election state highlights; the results above show state delegations.'
              : `Strongest ${unitWord.one}, ${unitWord.many} won and closest contest.`}
            className="presidential-highlights-card"
          >
            <div className="presidential-highlight-summary">
              {unitSummary.closest && (
                <div className="presidential-highlight-summary-item">
                  <span>Closest {unitWord.one}</span>
                  <strong>{highlightUnitLabel(unitSummary.closest.unit)}</strong>
                  <small>
                    {unitSummary.closest.leader.leader} +{unitSummary.closest.margin.toFixed(1)} pts over {unitSummary.closest.runnerUp.leader}
                  </small>
                </div>
              )}
              {unitSummary.biggest && (
                <div className="presidential-highlight-summary-item">
                  <span>Most one-sided</span>
                  <strong>{highlightUnitLabel(unitSummary.biggest.unit)}</strong>
                  <small>
                    {unitSummary.biggest.leader.leader} ({unitSummary.biggest.leader.party}) {unitSummary.biggest.leader.share.toFixed(1)}%
                    {' '}· +{unitSummary.biggest.margin.toFixed(1)} pts
                  </small>
                </div>
              )}
            </div>
            <div className="presidential-highlight-grid">
              {unitSummary.byCandidate.map(item => (
                <article
                  key={item.candidateId}
                  className={`presidential-highlight${item.isPlayer ? ' is-player' : ''}`}
                >
                  <header className="presidential-highlight-head">
                    <i className="presidential-highlight-dot" style={{ backgroundColor: item.colour }} aria-hidden="true" />
                    <span>
                      <strong>{item.leader}</strong>
                      <small>{item.party}</small>
                    </span>
                  </header>
                  <dl className="presidential-highlight-stats">
                    <div>
                      <dt>Best {unitWord.one}</dt>
                      <dd>{item.bestUnit ? `${highlightUnitLabel(item.bestUnit.unit)} — ${item.bestUnit.share.toFixed(1)}%` : '—'}</dd>
                    </div>
                    <div>
                      <dt>{unitLabel} won</dt>
                      <dd>{item.unitsWon} of {item.totalUnits}</dd>
                    </div>
                    <div>
                      <dt>{item.closestWin ? 'Closest win' : item.closestMiss ? 'Closest miss' : `Closest ${unitWord.one}`}</dt>
                      <dd>
                        {item.closestWin
                          ? `${highlightUnitLabel(item.closestWin.unit)} — +${item.closestWin.margin.toFixed(1)} pts over ${item.closestWin.runnerUp.leader} (${item.closestWin.runnerUp.party})`
                          : item.closestMiss
                            ? `${highlightUnitLabel(item.closestMiss.unit)} — ${item.closestMiss.margin.toFixed(1)} pts behind ${item.closestMiss.leader.leader} (${item.closestMiss.leader.party})`
                            : '—'}
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
          </CollapsibleCard>
        )}

        {!revealActive && runoffTransfers && runoffTransfers.length > 0 && presidential.secondRound && (
          <CollapsibleCard title={isPluralitySpread ? 'Second-election voter flows' : 'Second-round voter flows'} className="presidential-sankey-card" open>
            <PresidentialRunoffSankey
              transfers={runoffTransfers}
              firstRows={firstRows}
              secondRows={presidential.secondRound.results}
            />
          </CollapsibleCard>
        )}

        {!revealActive && withdrawals.length > 0 && (
          <CollapsibleCard
            title="Withdrawn candidates"
          >
            <ul className="presidential-change-list">
              {withdrawals.map((withdrawal, index) => (
                <li key={`${withdrawal.candidateId}:${withdrawal.week}:${index}`}>
                  <strong>{withdrawal.leader}</strong> ({withdrawal.party}) — withdrew in week {withdrawal.week} at {withdrawal.voteShare.toFixed(1)}%
                  {withdrawal.endorsement
                    ? ` and endorsed ${withdrawal.endorsement.leader} (${withdrawal.endorsement.party})`
                    : ' without an endorsement'}
                  {withdrawal.isPlayer ? ' · You' : ''}
                </li>
              ))}
            </ul>
          </CollapsibleCard>
        )}

        {!revealActive && blocs.length > 0 && (
          <CollapsibleCard title="Voter blocs">
            <div className="presidential-bloc-grid">
              {blocs.map(bloc => {
                const startingTurnout = state.initialBlocStats?.find(initial => initial.blocId === bloc.blocId)?.turnout;
                const turnoutChange = startingTurnout === undefined ? undefined : (bloc.turnout - startingTurnout) * 100;
                const supportRows = firstRows
                  .map(row => ({ row, support: bloc.percentages[row.party] ?? 0 }))
                  .sort((a, b) => b.support - a.support || a.row.candidateId - b.row.candidateId);
                return (
                  <details key={bloc.blocId} className="presidential-bloc" open>
                    <summary>
                      <strong>{bloc.blocName}</strong> · {(bloc.weight * 100).toFixed(1)}% of electorate · {(bloc.turnout * 100).toFixed(1)}% turnout
                      {turnoutChange !== undefined && Math.abs(turnoutChange) >= 0.05 && ` (${turnoutChange > 0 ? '+' : ''}${turnoutChange.toFixed(1)} pp)`}
                    </summary>
                    <p className="presidential-card-note">
                      {formatVotes(bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight), scale)} eligible voters
                      {' '}· {formatVotes(bloc.actualVoters, scale)} voted (expected {formatVotes(bloc.expectedVoters, scale)})
                      {bloc.poorFitShare !== undefined && bloc.poorFitShare >= 0.005
                        ? ` · ${(bloc.poorFitShare * 100).toFixed(1)}% poor fit`
                        : ''}
                    </p>
                    <ul className="presidential-support-list">
                      {supportRows.map(({ row, support }) => (
                        <li key={row.candidateId} className="presidential-support-row">
                          <span className="presidential-support-name">{row.party}</span>
                          <span className="presidential-support-track" aria-hidden="true">
                            <span style={{ width: `${Math.max(0, Math.min(100, support))}%`, backgroundColor: row.colour }} />
                          </span>
                          <span className="presidential-support-pct">{support.toFixed(1)}%</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                );
              })}
            </div>
            {stats && (stats.blocSwings.length > 0 || stats.biggestTurnoutIncrease || stats.biggestTurnoutDecrease) && (
              <div className="presidential-analytics-block">
                <h3>Biggest changes</h3>
                <ul className="presidential-change-list">
                  {stats.biggestTurnoutIncrease && (
                    <li>Biggest turnout rise · {stats.biggestTurnoutIncrease.blocName} +{(stats.biggestTurnoutIncrease.increase * 100).toFixed(1)} pp</li>
                  )}
                  {stats.biggestTurnoutDecrease && (
                    <li>Biggest turnout fall · {stats.biggestTurnoutDecrease.blocName} −{(stats.biggestTurnoutDecrease.decrease * 100).toFixed(1)} pp</li>
                  )}
                  {stats.blocSwings.map(swing => (
                    <li key={swing.blocId}>{swing.blocName} · {swing.party} {swing.swing > 0 ? '+' : ''}{swing.swing.toFixed(1)} pp</li>
                  ))}
                </ul>
              </div>
            )}
            {!!stats?.partyBlocSupport?.length && (
              <div className="presidential-analytics-block">
                <h3>Party strongholds by bloc</h3>
                <ul className="presidential-change-list">
                  {stats.partyBlocSupport.map(item => (
                    <li key={item.party}>
                      <strong>{item.party}</strong> · strongest {item.strongestBlocName} {item.strongestBlocPercentage.toFixed(1)}%
                      {' '}· weakest {item.weakestBlocName} {item.weakestBlocPercentage.toFixed(1)}%
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CollapsibleCard>
        )}

        {!revealActive && !!stats?.voterTransfers?.length && (
          <CollapsibleCard
            title="Voter transfer flows"
            subtitle="Flows below 1% of their original group are omitted."
          >
            <div className="site-ink-plate presidential-flow-plate">
              <VoterFlowSankey
                transfers={stats.voterTransfers}
                candidates={state.candidates}
                pollResults={state.pollResults}
                initialPollResults={state.initialPollResults}
                initialParty={state.playerCandidate?.party}
              />
            </div>
          </CollapsibleCard>
        )}

        {!revealActive && (
          <CollapsibleCard title="Graphs & flows">
            <div className="presidential-graph-chips">
              {canViewGraphs && (
                <button type="button" className="presidential-chip" onClick={() => setGraphView('Party polling')}>
                  Polling graph
                </button>
              )}
              {blocs.length > 0 && (
                <button type="button" className="presidential-chip" onClick={() => setGraphView('Voter blocs')}>
                  Voter blocs graph
                </button>
              )}
              <button type="button" className="presidential-chip" onClick={() => setGraphView('Ideology map')}>
                Ideology map
              </button>
              {!!stats?.voterTransfers?.length && (
                <button type="button" className="presidential-chip" onClick={() => setGraphView('Voter transfers')}>
                  Voter transfers
                </button>
              )}
              {(canViewGraphs || !!state.governmentTenures?.length) && (
                <button type="button" className="presidential-chip" onClick={() => setGraphView('Government history')}>
                  President history
                </button>
              )}
            </div>
          </CollapsibleCard>
        )}
        </div>

        <footer className="presidential-foot">
          <p className="presidential-foot-summary">
            {isElectoralCollege && activeRound === 2
              ? 'State delegations decide the contingent election.'
              : isElectoralCollege && activeRound === 1 && presidential.runoff
                ? 'No electoral-vote majority; the House chooses among the top two.'
                : isPluralitySpread && activeRound === 1 && presidential.runoff
                  ? 'No candidate met both first-election conditions.'
                  : isFinalStage
                    ? `${winner.leader} (${winner.party})${isElectoralCollege && winner.electoralVotes !== undefined ? ` · ${winner.electoralVotes} electoral votes` : ''}`
                    : `${roundLabel} result`}
          </p>
          <div className="presidential-foot-actions">
            {mustViewRunoff && nextStageRound ? (
              <button
                type="button"
                className="presidential-btn"
                title={`View the ${roundName(nextStageRound).toLowerCase()} to finish this presidential election`}
                onClick={() => handleRoundChange(nextStageRound)}
              >
                {runoffActionLabel}
              </button>
            ) : (
              <button
                type="button"
                className="presidential-btn"
                title="Run the next presidential election with the same candidates; the elected president runs as incumbent"
                onClick={actions.continueCampaign}
              >
                Start next term
              </button>
            )}
            <button type="button" className="presidential-btn presidential-btn-secondary" onClick={actions.resetGame}>
              Start a new campaign
            </button>
          </div>
          <a
            className="presidential-link"
            href={DISCORD_INVITE}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track('discord_click_results')}
          >
            Share on Discord
          </a>
        </footer>
      </div>

      <div className="presidential-sr-only" aria-live="polite" aria-atomic="true">{revealAnnouncement}</div>
      <PollingGraphModal
        open={!!graphView}
        initialView={graphView}
        state={state}
        onClose={() => setGraphView(undefined)}
      />
    </div>
  );
}
