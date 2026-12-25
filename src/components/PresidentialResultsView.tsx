import { useMemo, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { formatVotes } from '@/lib/gameEngine';
import { getCountryDistricts } from '@/lib/districts';
import { contrastWithPaperText, displayCountryName } from '@/lib/resultsAtlas';
import { DISCORD_INVITE, track } from '@/lib/analytics';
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

function RegionMap({
  config,
  breakdown,
  rows,
  selectedRegion,
  onSelectRegion,
}: {
  config: NonNullable<ReturnType<typeof getCountryDistricts>>;
  breakdown: PresidentialRegionBreakdown;
  rows: PresidentialResultRow[];
  selectedRegion: string | null;
  onSelectRegion: (region: string) => void;
}) {
  const rowById = new Map(rows.map(row => [row.candidateId, row]));
  const regions = Object.keys(breakdown.leaders).sort((a, b) => a.localeCompare(b));
  return (
    <div className="presidential-map-layout">
      <div className="presidential-map-stage">
        <svg
          viewBox="0 0 1000 700"
          role="img"
          aria-label={`Regional presidential results map for ${regions.length} regions. Use the region selector to inspect a region.`}
          className="presidential-map-svg"
        >
          {config.districts.map(district => {
            const region = district.region;
            const leaderId = region ? breakdown.leaders[region] : undefined;
            const leader = leaderId !== undefined ? rowById.get(leaderId) : undefined;
            const isSelected = !!region && selectedRegion === region;
            return (
              <path
                key={district.id}
                d={district.path}
                fill={leader?.colour ?? '#c9c5ba'}
                stroke="rgba(255,255,255,0.7)"
                strokeWidth={0.5}
                vectorEffect="non-scaling-stroke"
                className={region ? 'presidential-map-region' : undefined}
                aria-label={isSelected && region ? `${region} selected` : undefined}
                onClick={region ? () => onSelectRegion(region) : undefined}
              >
                {region && leader ? <title>{`${region}: ${leader.leader} (${leader.party}) — ${(breakdown.shares[region]?.[String(leader.candidateId)] ?? 0).toFixed(1)}%`}</title> : null}
              </path>
            );
          })}
        </svg>
        <p className="presidential-map-caption">Click a region to inspect its result.</p>
      </div>
      <div className="presidential-region-panel">
        <label className="presidential-region-select">
          <span>Region</span>
          <select
            value={selectedRegion ?? ''}
            onChange={event => onSelectRegion(event.target.value)}
          >
            {regions.map(region => <option key={region} value={region}>{region}</option>)}
          </select>
        </label>
        {selectedRegion && (
          <>
            <h3 className="presidential-region-title">{selectedRegion}</h3>
            <ul className="presidential-region-list">
              {rows
                .map(row => ({ row, share: breakdown.shares[selectedRegion]?.[String(row.candidateId)] ?? 0 }))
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
        )}
      </div>
    </div>
  );
}

export default function PresidentialResultsView() {
  const { state, actions } = useGame();
  const presidential = state.presidential;
  const [selectedRound, setSelectedRound] = useState<RoundNumber | null>(null);
  const config = useMemo(() => getCountryDistricts(state.country), [state.country]);
  const hasRunoff = !!presidential?.secondRound;
  const activeRound: RoundNumber = selectedRound ?? (hasRunoff ? 2 : 1);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);

  const defaultRegion = useMemo(() => {
    const breakdown = activeRound === 2 ? presidential?.secondRound?.regions : presidential?.firstRound.regions;
    if (!breakdown) return null;
    return Object.keys(breakdown.leaders).sort((a, b) => a.localeCompare(b))[0] ?? null;
  }, [activeRound, presidential]);
  const region = selectedRegion ?? defaultRegion;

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
  const winnerSource = presidential.runoff && presidential.secondRound ? presidential.secondRound.results : presidential.firstRound.results;
  const winner = winnerSource.find(row => row.candidateId === presidential.winnerId) ?? rows[0];
  const firstRoundWinner = presidential.firstRound.results.find(row => row.candidateId === presidential.winnerId);
  const totalVotes = rows.reduce((sum, row) => sum + row.votes, 0);
  const scale = state.countryData.scale || 1;
  const turnout = state.countryData.pop > 0 ? Math.min(100, (totalVotes / state.countryData.pop) * 100) : null;
  const date = campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll));
  const roundLabel = activeRound === 2 ? 'Second round' : 'First round';
  const winnerLabel = presidential.runoff ? 'Won the runoff' : 'Won in the first round';
  const winnerContrast = contrastWithPaperText(winner.colour);
  const breakdown = round.regions;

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
              onClick={() => { setSelectedRound(1); setSelectedRegion(null); }}
            >
              First round
            </button>
            {hasRunoff ? (
              <button
                type="button"
                role="tab"
                aria-selected={activeRound === 2}
                className="presidential-round-tab"
                onClick={() => { setSelectedRound(2); setSelectedRegion(null); }}
              >
                Second round
              </button>
            ) : null}
          </div>
        </header>

        <section className="presidential-hero" aria-label="Presidential result">
          <span
            className="presidential-hero-monogram"
            style={{ backgroundColor: winner.colour, color: winnerContrast.color }}
            aria-hidden="true"
          >
            {initials(winner.leader)}
          </span>
          <div className="presidential-hero-text">
            <p className="presidential-hero-kicker">
              {presidential.runoff ? 'Second round result' : 'First round result'} · {winnerLabel}
            </p>
            <h2>{winner.isPlayer ? `${winner.leader} — your candidate is elected President` : `${winner.leader} is elected President`}</h2>
            <p>
              <strong style={{ color: winner.colour }}>{winner.party}</strong>
              {' · '}{winner.percentage.toFixed(1)}% of the national vote
              {presidential.runoff
                ? ` in the runoff${firstRoundWinner ? ` after taking ${firstRoundWinner.percentage.toFixed(1)}% in round one` : ''}`
                : ' in round one'}.
            </p>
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
                    const isWinner = row.candidateId === presidential.winnerId;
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
                Second-round result: {winner.leader} ({winner.party}) defeated {rows.find(row => row.candidateId !== winner.candidateId)?.leader ?? 'the runner-up'}.
              </p>
            )}
          </section>

          <section className="presidential-card presidential-map-card" aria-labelledby="presidential-map-heading">
            <div className="presidential-card-head">
              <div>
                <h2 id="presidential-map-heading">Results by region</h2>
                <p className="presidential-card-sub">Regional winners projected from local voter-bloc results.</p>
              </div>
            </div>
            {breakdown && config ? (
              <RegionMap
                config={config}
                breakdown={breakdown}
                rows={rows}
                selectedRegion={region}
                onSelectRegion={setSelectedRegion}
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
    </div>
  );
}
