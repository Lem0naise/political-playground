import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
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
import type { PresidentialRegionBreakdown, PresidentialResultRow } from '@/types/game';
import '../app/presidential.css';

type RoundNumber = 1 | 2;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function winnerBadge(row: PresidentialResultRow, round: RoundNumber, isRunoff: boolean, finalistIds?: [number, number], winnerId?: number): string | null {
  if (round === 2 || !isRunoff) {
    return row.candidateId === winnerId ? 'Elected' : round === 2 ? 'Runner-up' : null;
  }
  if (finalistIds?.includes(row.candidateId)) return 'Advances to runoff';
  return 'Eliminated';
}

interface RegionMapProps {
  config: NonNullable<ReturnType<typeof getCountryDistricts>>;
  breakdown: PresidentialRegionBreakdown;
  rows: PresidentialResultRow[];
  selectedRegion: string | null;
  revealing: boolean;
  declaredRegions: ReadonlySet<string>;
  justDeclaredRegions: ReadonlySet<string>;
  finalRegion: string | null;
  onSelectRegion: (region: string) => void;
}

function RegionMap({
  config,
  breakdown,
  rows,
  selectedRegion,
  revealing,
  declaredRegions,
  justDeclaredRegions,
  finalRegion,
  onSelectRegion,
}: RegionMapProps) {
  const rowById = new Map(rows.map(row => [row.candidateId, row]));
  const regions = Object.keys(breakdown.leaders).sort((a, b) => a.localeCompare(b));
  const defaultRegion = regions[0] ?? null;
  const displayedRegion = selectedRegion ?? defaultRegion;
  const showPanel = !!displayedRegion && (!revealing || (!!selectedRegion && declaredRegions.has(selectedRegion)));
  const showPending = revealing && !showPanel;
  const selectValue = revealing && !selectedRegion ? '' : displayedRegion ?? '';

  return (
    <div className="presidential-map-layout">
      <div className="presidential-map-stage">
        <svg
          viewBox="0 0 1000 700"
          role="img"
          aria-label={`Regional presidential results map for ${regions.length} regions.${revealing ? ' Some regions are awaiting declaration.' : ''} Use the region selector to inspect a region.`}
          className={`presidential-map-svg${revealing ? ' is-revealing' : ''}`}
        >
          {config.districts.map(district => {
            const region = district.region;
            const planned = !!region && breakdown.leaders[region] !== undefined;
            const leaderId = region ? breakdown.leaders[region] : undefined;
            const leader = leaderId !== undefined ? rowById.get(leaderId) : undefined;
            const isSelected = !!region && selectedRegion === region;
            const isDeclared = !!region && declaredRegions.has(region);
            const isUndeclared = revealing && planned && !isDeclared;
            const isJustDeclared = revealing && planned && isDeclared && justDeclaredRegions.has(region);
            const isFinalRegion = isJustDeclared && finalRegion === region;
            const share = region && leader ? breakdown.shares[region]?.[String(leader.candidateId)] ?? 0 : 0;
            const title = region
              ? isUndeclared
                ? `${region}: Awaiting declaration`
                : leader
                  ? `${region}: ${leader.leader} (${leader.party}) — ${share.toFixed(1)}%`
                  : undefined
              : undefined;
            const classes = ['presidential-map-region'];
            if (isUndeclared) classes.push('is-undeclared');
            if (isJustDeclared) classes.push('is-just-declared');
            if (isFinalRegion) classes.push('is-final-region');
            return (
              <path
                key={district.id}
                d={district.path}
                fill={leader?.colour ?? '#c9c5ba'}
                stroke="rgba(255,255,255,0.7)"
                strokeWidth={0.5}
                vectorEffect="non-scaling-stroke"
                className={region ? classes.join(' ') : undefined}
                aria-label={isSelected && region ? `${region} selected` : undefined}
                onClick={region ? () => onSelectRegion(region) : undefined}
              >
                {title ? <title>{title}</title> : null}
              </path>
            );
          })}
        </svg>
        <p className="presidential-map-caption">
          {revealing ? 'Click a region to reveal and inspect its result.' : 'Click a region to inspect its result.'}
        </p>
      </div>
      <div className="presidential-region-panel">
        <label className="presidential-region-select">
          <span>Region</span>
          <select
            value={selectValue}
            onChange={event => {
              if (event.target.value) onSelectRegion(event.target.value);
            }}
          >
            {selectValue === '' && <option value="" disabled>Choose a region</option>}
            {regions.map(region => <option key={region} value={region}>{region}</option>)}
          </select>
        </label>
        {showPending ? (
          <div className="presidential-region-pending">
            <p>Declaring regions…</p>
            <span>Results appear as each region is declared.</span>
          </div>
        ) : displayedRegion && showPanel ? (
          <>
            <h3 className="presidential-region-title">{displayedRegion}</h3>
            <ul className="presidential-region-list">
              {rows
                .map(row => ({ row, share: breakdown.shares[displayedRegion]?.[String(row.candidateId)] ?? 0 }))
                .sort((a, b) => b.share - a.share || a.row.candidateId - b.row.candidateId)
                .slice(0, 5)
                .map(({ row, share }) => (
                  <li key={row.candidateId} className="presidential-region-row">
                    <span className="presidential-region-candidate">
                      <i style={{ backgroundColor: row.colour }} aria-hidden="true" />
                      <span>{row.party}</span>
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
  const revealKey = useMemo(
    () => (presidential ? presidentialRevealKey(state, presidential) : ''),
    [state, presidential],
  );
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const firstRevealKey = revealKey ? `${revealKey}|round1` : '';
  const secondRevealKey = revealKey ? `${revealKey}|round2` : '';
  // Fresh two-round results reveal round one on arrival. The runoff reveal is
  // strictly manual: it starts when the player selects the Second round tab.
  // Reduced-motion lands on the settled final round; returning after both
  // reveals have been seen also lands there.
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
    return buildPresidentialRevealPlan(config, result?.regions);
  }, [config, presidential]);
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

  const settleReveal = useCallback(() => {
    if (!revealActiveRef.current) return;
    const active = typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null;
    restoreFocusOnSettleRef.current = !!active?.classList?.contains('presidential-reveal-skip');
    revealActiveRef.current = false;
    setReveal(prev => (prev.active ? { ...prev, active: false } : prev));
    setMarks({ declared: new Set(plan?.regionOrder ?? []), justDeclared: new Set() });
    if (plan) {
      if (currentRevealKey) markRevealSeen(currentRevealKey);
      setRevealAnnouncement(`All ${plan.steps.length} regions declared.`);
    }
  }, [plan, currentRevealKey]);
  const settleRevealRef = useRef(settleReveal);
  settleRevealRef.current = settleReveal;

  const handleSelectRegion = useCallback((nextRegion: string) => {
    if (!nextRegion) return;
    if (revealActiveRef.current) declareRegions([nextRegion]);
    setSelectedRegion(nextRegion);
  }, [declareRegions]);

  const handleRoundChange = useCallback((nextRound: RoundNumber) => {
    if (nextRound === activeRound) return;
    if (revealActiveRef.current) settleRevealRef.current();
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
    settleRevealRef.current();
  }, []);

  // Announce only start and completion; the counter is visual and the map's
  // regional titles reveal each result once that region is declared.
  useEffect(() => {
    if (!revealActive || !plan) return;
    setRevealAnnouncement(
      `Declaring ${activeRound === 2 ? 'second round' : 'first round'} presidential results for ${displayCountryName(state.country)}, ${plan.steps.length} regions.`,
    );
  }, [revealActive, reveal.run, plan, state.country, activeRound]);

  // rAF scheduler: 24 regions only, so each declaration can simply update React state.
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
        // Settle this round in place; moving to the runoff is always manual.
        settleRevealRef.current();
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
      if (document.visibilityState === 'hidden') settleRevealRef.current();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (document.visibilityState === 'hidden') settleRevealRef.current();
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
      settleRevealRef.current();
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
  const sortedFirstRound = [...presidential.firstRound.results].sort((a, b) =>
    b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId);
  const firstRoundLeader = sortedFirstRound[0] ?? rows[0];
  const firstRoundRunnerUp = sortedFirstRound[1];
  const secondRoundWinner = presidential.runoff && presidential.secondRound
    ? presidential.secondRound.results.find(row => row.candidateId === presidential.winnerId)
      ?? [...presidential.secondRound.results].sort((a, b) =>
        b.percentage - a.percentage || b.votes - a.votes || a.candidateId - b.candidateId)[0]
    : undefined;
  const showingFirstRound = !presidential.runoff || activeRound === 1;
  const heroRow = showingFirstRound ? firstRoundLeader : secondRoundWinner ?? rows[0];
  const firstRoundWinner = presidential.firstRound.results.find(row => row.candidateId === presidential.winnerId);
  const totalVotes = rows.reduce((sum, row) => sum + row.votes, 0);
  const scale = state.countryData.scale || 1;
  const turnout = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;
  const date = campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll));
  const roundLabel = activeRound === 2 ? 'Second round' : 'First round';
  const heroContrast = contrastWithPaperText(heroRow.colour);
  const breakdown = round.regions;
  const declaredCount = Math.min(marks.declared.size, plan?.steps.length ?? 0);

  return (
    <div className="presidential">
      <div className="presidential-shell">
        <header className="presidential-head">
          <div>
            <p className="presidential-kicker">{displayCountryName(state.country)} · Presidential election</p>
            <h1 className="presidential-title">La course à la présidence</h1>
            <p className="presidential-meta">
              <span>Two-round national vote</span>
              <span className="presidential-dot" aria-hidden="true" />
              <span>{date}</span>
              <span className="presidential-dot" aria-hidden="true" />
              <span>{rows.length} candidates in {roundLabel.toLowerCase()}</span>
            </p>
          </div>
          <div className="presidential-round-tabs" role="tablist" aria-label="Election round">
            <button
              type="button"
              role="tab"
              aria-selected={activeRound === 1}
              className="presidential-round-tab"
              onClick={() => handleRoundChange(1)}
            >
              First round
            </button>
            {hasRunoff ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeRound === 2}
                className="presidential-round-tab"
                onClick={() => handleRoundChange(2)}
              >
                Second round
              </button>
            ) : null}
          </div>
        </header>

        <section className="presidential-hero" aria-label="Presidential result">
          <span
            className="presidential-hero-monogram"
            style={{ backgroundColor: heroRow.colour, color: heroContrast.color }}
            aria-hidden="true"
          >
            {initials(heroRow.leader)}
          </span>
          <div className="presidential-hero-text">
            {showingFirstRound ? (
              <>
                <p className="presidential-hero-kicker">
                  {presidential.runoff ? 'First round result · Top two advance' : 'First round result · Won in the first round'}
                </p>
                <h2>
                  {presidential.runoff
                    ? firstRoundLeader.isPlayer
                      ? `${firstRoundLeader.leader} — your candidate leads the first round`
                      : `${firstRoundLeader.leader} leads the first round`
                    : firstRoundLeader.isPlayer
                      ? `${firstRoundLeader.leader} — your candidate is elected President`
                      : `${firstRoundLeader.leader} is elected President`}
                </h2>
                <p>
                  <strong style={{ color: firstRoundLeader.colour }}>{firstRoundLeader.party}</strong>
                  {' · '}{firstRoundLeader.percentage.toFixed(1)}% of the national vote in round one.
                  {presidential.runoff && firstRoundRunnerUp && (
                    <> {firstRoundRunnerUp.leader} ({firstRoundRunnerUp.party}) also advances to the runoff.</>
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="presidential-hero-kicker">Second round result · Won the runoff</p>
                <h2>{heroRow.isPlayer ? `${heroRow.leader} — your candidate is elected President` : `${heroRow.leader} is elected President`}</h2>
                <p>
                  <strong style={{ color: heroRow.colour }}>{heroRow.party}</strong>
                  {' · '}{heroRow.percentage.toFixed(1)}% of the national vote in the runoff
                  {firstRoundWinner ? ` after taking ${firstRoundWinner.percentage.toFixed(1)}% in round one` : ''}.
                </p>
              </>
            )}
          </div>
        </section>

        <div className="presidential-grid">
          <section className="presidential-card presidential-results-card" aria-labelledby="presidential-results-heading">
            <div className="presidential-card-head">
              <h2 id="presidential-results-heading">{roundLabel} results</h2>
              <div className="presidential-summary-stats">
                <span><strong>{turnout !== null ? `${turnout.toFixed(1)}%` : '—'}</strong> turnout</span>
                <span><strong>{formatVotes(totalVotes, scale)}</strong> votes cast</span>
              </div>
            </div>
            <div className="presidential-table-wrap">
              <table className="presidential-table">
                <caption className="presidential-sr-only">{roundLabel} presidential results by candidate</caption>
                <thead>
                  <tr>
                    <th scope="col">Candidate</th>
                    <th scope="col">Party</th>
                    <th scope="col" className="num">Votes</th>
                    <th scope="col" className="num">Share</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const status = winnerBadge(row, activeRound, presidential.runoff, presidential.finalistIds, presidential.winnerId);
                    const isWinner = (activeRound === 2 || !presidential.runoff) && row.candidateId === presidential.winnerId;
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
                        <td className="num">{formatVotes(row.votes, scale)}</td>
                        <td className="num strong">{row.percentage.toFixed(1)}%</td>
                        <td>
                          {status && (
                            <span className={`presidential-status${status === 'Elected' ? ' is-winner' : status === 'Advances to runoff' ? ' is-advance' : ''}`}>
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
            {presidential.runoff && activeRound === 1 && presidential.secondRound && (
              <p className="presidential-card-note">
                No candidate won more than 50% in round one. The top two advanced to the second round.
              </p>
            )}
            {presidential.runoff && activeRound === 2 && (
              <p className="presidential-card-note">
                Second-round result: {heroRow.leader} ({heroRow.party}) defeated {rows.find(row => row.candidateId !== heroRow.candidateId)?.leader ?? 'the runner-up'}.
              </p>
            )}
          </section>

          <section className="presidential-card presidential-map-card" aria-labelledby="presidential-map-heading">
            <div className="presidential-card-head">
              <div>
                <h2 id="presidential-map-heading">Results by region</h2>
                <p className="presidential-card-sub">Regional vote shares are projected from local voter blocs. The national vote decides the presidency.</p>
              </div>
              {plan && revealActive && (
                <div className="presidential-reveal-bar">
                  <span className="presidential-reveal-count">
                    <strong>{declaredCount}</strong> of {plan.steps.length} regions declared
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
              <RegionMap
                config={config}
                breakdown={breakdown}
                rows={rows}
                selectedRegion={selectedRegion}
                revealing={revealActive}
                declaredRegions={marks.declared}
                justDeclaredRegions={marks.justDeclared}
                finalRegion={revealActive ? plan?.lastRegion ?? null : null}
                onSelectRegion={handleSelectRegion}
              />
            ) : (
              <p className="presidential-card-note">Regional breakdown is not available for this save.</p>
            )}
          </section>
        </div>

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
