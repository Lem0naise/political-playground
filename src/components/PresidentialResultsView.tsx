import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { formatVotes } from '@/lib/gameEngine';
import { getCountryDistricts } from '@/lib/districts';
import { contrastWithPaperText, displayCountryName } from '@/lib/resultsAtlas';
import { DISCORD_INVITE, track } from '@/lib/analytics';
import { hasSeenReveal, markRevealSeen, prefersReducedMotion } from '@/lib/atlasReveal';
import {
  PRESIDENTIAL_REVEAL_SETTLE_MS,
  buildPresidentialRevealPlan,
  presidentialRevealKey,
} from '@/lib/presidentialReveal';
import {
  presidentialDeclaredShares,
  presidentialMapUnitLabel,
  presidentialMapUnits,
  presidentialRegionWeights,
  presidentialSpreadInfo,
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
import PresidentialRunoffSankey from './PresidentialRunoffSankey';
import '../app/presidential.css';

type RoundNumber = 1 | 2;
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

function winnerBadge(
  row: PresidentialResultRow,
  round: RoundNumber,
  isRunoff: boolean,
  system: PresidentialSystem,
  finalistIds?: [number, number],
  winnerId?: number,
): string | null {
  if (round === 2 || !isRunoff) {
    return row.candidateId === winnerId ? 'Elected' : round === 2 ? 'Runner-up' : null;
  }
  if (finalistIds?.includes(row.candidateId)) {
    return system === 'electoral-college' ? 'Advances to contingent election' : 'Advances to runoff';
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

  return (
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
            {selectedEv !== undefined && (
              <p className="presidential-region-meta">
                {selectedEv} electoral votes
                {delegationRound && selectedLeader ? ` · ${selectedLeader.leader} won the state delegation` : ''}
              </p>
            )}
            <ul className="presidential-region-list">
              {rows
                .map(row => ({ row, share: breakdown.shares[displayedKey]?.[String(row.candidateId)] ?? 0 }))
                .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId)
                .slice(0, 5)
                .map(({ row, share }) => (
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
  );
}

export default function PresidentialResultsView() {
  const { state, actions } = useGame();
  const presidential = state.presidential;
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const hasRunoff = !!presidential?.secondRound;
  const isElectoralCollege = presidential
    ? presidentialSystemForResult(presidential, state.country) === 'electoral-college'
    : false;
  const isPlurality = presidential
    ? presidentialSystemForResult(presidential, state.country) === 'plurality'
    : false;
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
  const unitAdjective = isElectoralCollege ? 'state' : unitWord.one === 'region' ? 'regional' : unitWord.one;
  const revealKey = useMemo(
    () => (presidential ? presidentialRevealKey(state, presidential) : ''),
    [state, presidential],
  );
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const firstRevealKey = revealKey ? `${revealKey}|round1` : '';
  const secondRevealKey = revealKey ? `${revealKey}|round2` : '';
  // Fresh two-round / contingent results reveal the first round on arrival.
  // The second stage is strictly manual: it starts when the player selects the
  // second-round tab. Reduced-motion and already-seen results land settled.
  const [activeRound, setActiveRound] = useState<RoundNumber>(() => {
    if (!hasRunoff) return 1;
    if (reducedMotion) return 2;
    if (!hasSeenReveal(firstRevealKey)) return 1;
    if (!hasSeenReveal(secondRevealKey)) return 1;
    return 2;
  });
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const planForRound = useCallback((round: RoundNumber) => {
    if (!presidential) return null;
    const result = round === 2 && presidential.secondRound ? presidential.secondRound : presidential.firstRound;
    const roundBreakdown = isElectoralCollege ? result?.states : result?.regions;
    return buildPresidentialRevealPlan(config, roundBreakdown);
  }, [config, isElectoralCollege, presidential]);
  const plan = useMemo(() => planForRound(activeRound), [planForRound, activeRound]);
  const currentRevealKey = activeRound === 2 ? secondRevealKey : firstRevealKey;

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

  const [marks, setMarks] = useState<{
    declared: ReadonlySet<string>;
    justDeclared: ReadonlySet<string>;
  }>(() => ({ declared: new Set(), justDeclared: new Set() }));
  const [revealAnnouncement, setRevealAnnouncement] = useState('');
  const liveRace = useMemo(() => {
    if (!presidential || !revealActive || isElectoralCollege || !presidential.runoff || activeRound !== 2) return null;
    const roundResult = activeRound === 2 && presidential.secondRound ? presidential.secondRound : presidential.firstRound;
    const roundRows = roundResult.results;
    if (roundRows.length !== 2 || !roundResult.regions) return null;
    return {
      candidates: [...roundRows].sort((a, b) => a.candidateId - b.candidateId),
      shares: presidentialDeclaredShares(
        roundResult.regions,
        marks.declared,
        presidentialRegionWeights(state.country),
      ),
    };
  }, [activeRound, isElectoralCollege, marks.declared, presidential, revealActive, state.country]);
  const replayBtnRef = useRef<HTMLButtonElement>(null);
  const skipBtnRef = useRef<HTMLButtonElement>(null);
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
    const nextKey = nextRound === 2 ? secondRevealKey : firstRevealKey;
    const shouldReveal = !!presidential
      && !!nextPlan
      && !reducedMotion
      && !hasSeenReveal(nextKey)
      && (nextRound === 1 || hasRunoff);
    setActiveRound(nextRound);
    if (shouldReveal) {
      setMarks({ declared: new Set(), justDeclared: new Set() });
      focusSkipOnRunRef.current = false;
      revealActiveRef.current = true;
      setReveal(prev => ({ active: true, run: prev.run + 1 }));
    } else {
      setMarks({ declared: new Set(nextPlan?.regionOrder ?? []), justDeclared: new Set() });
      revealActiveRef.current = false;
      setReveal(prev => (prev.active ? { ...prev, active: false } : prev));
    }
  }, [activeRound, firstRevealKey, secondRevealKey, hasRunoff, planForRound, presidential, reducedMotion]);

  const handleReplayReveal = useCallback(() => {
    if (!plan || reducedMotion || revealActiveRef.current) return;
    setSelectedRegion(null);
    setMarks({ declared: new Set(), justDeclared: new Set() });
    focusSkipOnRunRef.current = true;
    revealActiveRef.current = true;
    setReveal(prev => ({ active: true, run: prev.run + 1 }));
  }, [plan, reducedMotion]);

  const handleSkipReveal = useCallback(() => {
    finishRevealRef.current();
  }, []);

  // Announce only start and completion; the counter is visual and the map's
  // unit titles reveal each result once that unit is declared.
  useEffect(() => {
    if (!revealActive || !plan) return;
    setRevealAnnouncement(
      `Declaring presidential results for ${displayCountryName(state.country)}, ${plan.steps.length} ${unitWord.many}.`,
    );
  }, [revealActive, reveal.run, plan, state.country, unitWord.many]);

  // rAF scheduler: 24 regions / 50 states, so each declaration can simply update React state.
  useEffect(() => {
    if (!revealActive || !plan) return;
    const startedAt = performance.now();
    let cursor = 0;
    let raf = 0;
    const tick = (now: number) => {
      const elapsed = now - startedAt;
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

  const round = activeRound === 2 && presidential.secondRound ? presidential.secondRound : presidential.firstRound;
  const rows = round.results;
  const breakdown = isElectoralCollege ? round.states : round.regions;
  const showingSecondStage = activeRound === 2 && !!presidential.secondRound;
  const firstRound = presidential.firstRound;
  const firstRows = firstRound.results;
  const firstLeader = firstRows[0] ?? rows[0] ?? firstRound.results[0];
  const winnerSource = presidential.runoff && presidential.secondRound ? presidential.secondRound.results : firstRound.results;
  const winner = winnerSource.find(row => row.candidateId === presidential.winnerId) ?? winnerSource[0] ?? firstLeader;
  const winnerGeneral = firstRound.results.find(row => row.candidateId === presidential.winnerId) ?? winner;
  const heroRow = showingSecondStage ? winner : firstLeader;
  const statsRound = isElectoralCollege && activeRound === 2 ? firstRound : round;
  const totalVotes = statsRound.results.reduce((sum, row) => sum + row.votes, 0);
  const scale = state.countryData.scale || 1;
  const turnout = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;
  const roundLabel = isElectoralCollege
    ? activeRound === 2 ? 'Contingent election' : 'General election'
    : isPlurality
      ? 'Presidential election'
      : activeRound === 2 ? 'Second round' : 'First round';
  const heroContrast = contrastWithPaperText(heroRow.colour);
  const declaredCount = Math.min(marks.declared.size, plan?.steps.length ?? 0);
  const stateBreakdown = isStateBreakdown(breakdown) ? breakdown : undefined;
  const usInfo = usElectoralCollegeSummary();
  const heroEv = isElectoralCollege
    ? heroRow.electoralVotes ?? firstRound.states?.totals[String(heroRow.candidateId)] ?? 0
    : undefined;
  const winnerEv = isElectoralCollege
    ? firstRound.states?.totals[String(presidential.winnerId)] ?? winnerGeneral.electoralVotes ?? 0
    : undefined;
  const winnerDelegations = isElectoralCollege && presidential.secondRound?.states
    ? presidential.secondRound.states.totals[String(presidential.winnerId)] ?? 0
    : undefined;
  const generalMajority = usInfo.majority;
  const showSwing = !isElectoralCollege && showingSecondStage && presidential.runoff;
  const firstPercentById = new Map(firstRows.map(row => [row.candidateId, row.percentage]));
  const runoffTransfers = !isElectoralCollege && showingSecondStage && presidential.runoff
    ? presidential.secondRound?.transfers
    : undefined;
  const highlightRound = isElectoralCollege && activeRound === 2 ? firstRound : round;
  const highlightBreakdown = isElectoralCollege ? highlightRound.states : highlightRound.regions;
  const unitSummary = summarizePresidentialUnits(highlightRound.results, highlightBreakdown);
  const withdrawnPlayer = state.presidentialWithdrawals?.find(withdrawal => withdrawal.isPlayer);
  const highlightUnitLabel = (unit: string) => presidentialMapUnitLabel(config, unit);
  return (
    <div className="presidential">
      <div className="presidential-shell">
        <header className="presidential-head">
          <div>
            <p className="presidential-kicker">{displayCountryName(state.country)} · Presidential election</p>
            <h1 className="presidential-title">
              {isElectoralCollege
                ? 'The road to the White House'
                : state.country === 'FRANCE' ? 'La course à la présidence' : 'Race for the presidency'}
            </h1>
          </div>
          {!isPlurality && (
          <div className="presidential-round-tabs" role="tablist" aria-label="Election round">
            <button
              type="button"
              role="tab"
              aria-selected={activeRound === 1}
              className="presidential-round-tab"
              onClick={() => handleRoundChange(1)}
            >
              {isElectoralCollege ? 'General election' : 'First round'}
            </button>
            {hasRunoff ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeRound === 2}
                className="presidential-round-tab"
                onClick={() => handleRoundChange(2)}
              >
                {isElectoralCollege ? 'Contingent election' : 'Second round'}
              </button>
            ) : null}
          </div>
          )}
        </header>

        {withdrawnPlayer && (
          <p className="presidential-withdrawal-note" role="status">
            <strong>You withdrew from the presidential race.</strong>{' '}
            {withdrawnPlayer.leader} ({withdrawnPlayer.party}) stood down in week {withdrawnPlayer.week};
            the election went ahead without your candidacy.
          </p>
        )}

        {revealActive ? (
          liveRace ? (
            <section className="presidential-hero presidential-hero-race" aria-label="Declaration Night live count">
              <div className="presidential-race-head">
                <div>
                  <p className="presidential-hero-kicker">
                    <span className="presidential-race-pulse" aria-hidden="true" />
                    Declaration Night · Live count
                  </p>
                  <h2>Racing to 50% as the {unitWord.many} report…</h2>
                </div>
                <p className="presidential-race-status">
                  <strong>{declaredCount}</strong> of {plan?.steps.length ?? 0} {unitWord.many} declared
                </p>
              </div>
              <div className="presidential-race-list" role="group" aria-label="Live national vote shares">
                {liveRace.candidates.map(row => {
                  const share = Math.max(0, Math.min(100, liveRace.shares[row.candidateId] ?? 0));
                  return (
                    <div
                      key={row.candidateId}
                      className="presidential-race-row"
                      role="group"
                      aria-label={`${row.leader} (${row.party}): ${share.toFixed(1)}% of declared vote`}
                    >
                      <div className="presidential-race-label">
                        <i className="presidential-race-dot" style={{ backgroundColor: row.colour }} aria-hidden="true" />
                        <span className="presidential-race-name">{row.leader}</span>
                        <span className="presidential-race-party">{row.party}</span>
                        <span className="presidential-race-pct">{share.toFixed(1)}%</span>
                      </div>
                      <div className="presidential-race-track" aria-hidden="true">
                        <span
                          className="presidential-race-fill"
                          style={{ width: `${share}%`, backgroundColor: row.colour }}
                        />
                        <span className="presidential-race-mid" />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="presidential-race-note">
                Bars show each finalist’s share of the declared national vote. The presidency is called when every {unitWord.one} has reported.
              </p>
            </section>
          ) : (
          <section className="presidential-hero presidential-hero-pending" aria-label="Declaration Night in progress">
            <span className="presidential-hero-monogram" aria-hidden="true">…</span>
            <div className="presidential-hero-text">
              <p className="presidential-hero-kicker">Declaration Night</p>
              <h2>Declaring the {unitAdjective} results…</h2>
              <p>
                {declaredCount} of {plan?.steps.length ?? 0} {unitWord.many} declared.
                The result will be announced when every {unitWord.one} has reported.
              </p>
            </div>
          </section>
          )
        ) : (
          <section className="presidential-hero" aria-label="Presidential result">
            <span
              className="presidential-hero-monogram"
              style={{ backgroundColor: heroRow.colour, color: heroContrast.color }}
              aria-hidden="true"
            >
              {initials(heroRow.leader)}
            </span>
            <div className="presidential-hero-text">
              {showingSecondStage || !presidential.runoff ? (
                <h2>{heroRow.isPlayer ? `${heroRow.leader} — your candidate is elected President` : `${heroRow.leader} is elected President`}</h2>
              ) : (
                <h2>
                  {isElectoralCollege
                    ? heroRow.isPlayer
                      ? `${heroRow.leader} — your candidate leads the general election`
                      : `${heroRow.leader} leads the general election`
                    : heroRow.isPlayer
                      ? `${heroRow.leader} — your candidate leads the first round`
                      : `${heroRow.leader} leads the first round`}
                </h2>
              )}
              {isElectoralCollege && (
                <p>
                  {heroEv} electoral votes · {heroRow.percentage.toFixed(1)}% of the national vote
                  {showingSecondStage
                    ? ` · won ${winnerDelegations} state delegations in the contingent election after ${winnerGeneral.percentage.toFixed(1)}% in the general election`
                    : presidential.runoff
                      ? '. Top two by electoral votes advance to a contingent election.'
                      : ' in the general election'}.
                </p>
              )}
            </div>
          </section>
        )}

        <div className="presidential-grid">
          <section className="presidential-card presidential-results-card" aria-labelledby="presidential-results-heading">
            <div className="presidential-card-head">
              <h2 id="presidential-results-heading">{roundLabel} results</h2>
              {!revealActive && (
                <div className="presidential-summary-stats">
                  <span><strong>{turnout !== null ? `${turnout.toFixed(1)}%` : '—'}</strong> turnout</span>
                  <span><strong>{formatVotes(totalVotes, scale)}</strong> votes cast</span>
                  {isElectoralCollege && stateBreakdown && (
                    <span>
                      <strong>{stateBreakdown.totalUnits}</strong>{' '}
                      {stateBreakdown.unit === 'state-delegations' ? 'state delegations' : 'electoral votes'}
                    </span>
                  )}
                </div>
              )}
            </div>
            {revealActive ? (
              <p className="presidential-card-note">
                Live {roundLabel.toLowerCase()} totals will appear as the {unitWord.many} finish reporting.
              </p>
            ) : (
              <>
            <div className="presidential-table-wrap">
              <table className="presidential-table">
                <caption className="presidential-sr-only">
                  {isPlurality ? `${roundLabel} results by candidate` : `${roundLabel} presidential results by candidate`}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Candidate</th>
                    <th scope="col">Party</th>
                    {isElectoralCollege && activeRound === 2 ? (
                      <>
                        <th scope="col" className="num">State delegations</th>
                        <th scope="col" className="num">Delegation share</th>
                      </>
                    ) : (
                      <>
                        <th scope="col" className="num">Votes</th>
                        <th scope="col" className="num">Share</th>
                      </>
                    )}
                    {isElectoralCollege && activeRound === 1 && (
                      <th scope="col" className="num">Electoral votes</th>
                    )}
                    {showSwing && <th scope="col" className="num">Swing</th>}
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const status = winnerBadge(
                      row,
                      activeRound,
                      presidential.runoff,
                      presidentialSystemForResult(presidential, state.country),
                      presidential.finalistIds,
                      presidential.winnerId,
                    );
                    const isWinner = (showingSecondStage || !presidential.runoff) && row.candidateId === presidential.winnerId;
                    const firstShare = firstPercentById.get(row.candidateId);
                    const swing = firstShare !== undefined ? row.percentage - firstShare : undefined;
                    return (
                      <tr key={row.candidateId} className={`${row.isPlayer ? 'is-player' : ''}${isWinner ? ' is-winner' : ''}`}>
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
                              {row.isPlayer && <small>Your candidate</small>}
                            </span>
                          </span>
                        </th>
                        <td>
                          <span className="presidential-party">
                            <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                            {row.party}
                          </span>
                        </td>
                        {isElectoralCollege && activeRound === 2 ? (
                          <>
                            <td className="num strong">{row.votes}</td>
                            <td className="num strong">{row.percentage.toFixed(1)}%</td>
                          </>
                        ) : (
                          <>
                            <td className="num">{formatVotes(row.votes, scale)}</td>
                            <td className="num strong">{row.percentage.toFixed(1)}%</td>
                          </>
                        )}
                        {isElectoralCollege && activeRound === 1 && (
                          <td className="num strong presidential-ev-cell">
                            {row.electoralVotes ?? 0}
                            {row.statesWon !== undefined && (
                              <small>{row.statesWon} {row.statesWon === 1 ? 'state' : 'states'}</small>
                            )}
                          </td>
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
                        <td>
                          {status && (
                            <span className={`presidential-status${status === 'Elected' ? ' is-winner' : status.startsWith('Advances') ? ' is-advance' : ''}`}>
                              {status}
                            </span>
                          )}
                        </td>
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
            {!isElectoralCollege && spreadInfo && presidential.runoff && activeRound === 1 && presidential.secondRound && (
              <p className="presidential-card-note">
                No ticket met both first-round conditions: {spreadInfo.conditionText}. The top two advanced to the second round.
              </p>
            )}
              </>
            )}
          </section>

          <section className="presidential-card presidential-map-card" aria-labelledby="presidential-map-heading">
            <div className="presidential-card-head">
              <div>
                <h2 id="presidential-map-heading">
                  {isElectoralCollege
                    ? activeRound === 2 ? 'Contingent election by state' : 'Results by state'
                    : `Results by ${unitWord.one}`}
                </h2>
              </div>
              {plan && revealActive && (
                <div className="presidential-reveal-bar">
                  <span className="presidential-reveal-count">
                    <strong>{declaredCount}</strong> of {plan.steps.length} {unitWord.many} declared
                  </span>
                  <button
                    ref={skipBtnRef}
                    type="button"
                    className="presidential-reveal-skip"
                    onClick={handleSkipReveal}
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
                {isElectoralCollege
                  ? 'State breakdown is not available for this save.'
                  : `${unitWord.one === 'region' ? 'Regional' : unitWord.label} breakdown is not available for this save.`}
              </p>
            )}
          </section>
        </div>

        {!revealActive && unitSummary && (
          <section className="presidential-card presidential-highlights-card" aria-labelledby="presidential-highlights-heading">
            <div className="presidential-card-head">
              <div>
                <h2 id="presidential-highlights-heading">{unitLabel} highlights by candidate</h2>
                <p className="presidential-card-sub">
                  Each candidate’s strongest {unitWord.one}, {unitWord.many} won and closest contest.
                </p>
              </div>
            </div>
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
          </section>
        )}

        {!revealActive && runoffTransfers && runoffTransfers.length > 0 && presidential.secondRound && (
          <section className="presidential-card presidential-sankey-card" aria-labelledby="presidential-sankey-heading">
            <div className="presidential-card-head">
              <h2 id="presidential-sankey-heading">Second-round voter flows</h2>
            </div>
            <PresidentialRunoffSankey
              transfers={runoffTransfers}
              firstRows={firstRows}
              secondRows={presidential.secondRound.results}
            />
          </section>
        )}

        <footer className="presidential-foot">
          <button type="button" className="presidential-btn" onClick={actions.resetGame}>Start a new campaign</button>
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
    </div>
  );
}
