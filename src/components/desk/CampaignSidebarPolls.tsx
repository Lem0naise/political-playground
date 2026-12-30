import { useState } from 'react';
import DeskPollingGraph from './DeskPollingGraph';
import { useGame } from '@/contexts/GameContext';
import { getGovernmentParties } from '@/lib/roleEngine';
import type { GraphView } from '@/components/PollingGraphModal';
import { comparePollResults } from '@/lib/electoralSystems';
import {
  approvalEffectSignals,
  issueOwnershipSignals,
  partyLifecycleTag,
  partyRecentSeries,
  partyTrendSignal,
  standingSignal,
  valenceSignals,
} from '@/lib/campaignClarity';
import { resolveLeaderTrait } from '@/lib/campaignStrategy';
import { blocMovements, signedPoints } from '@/lib/campaignBriefing';

export interface CampaignSidebarPollsProps {
  /** Opens the shared PollingGraphModal view selected by a graph button. */
  onOpenGraph: (view: GraphView) => void;
  /** Defaults to whether polling or government history exists in the current state. */
  canViewGraph?: boolean;
}

function PollSparkline({ points, label }: { points: Array<[number, number]>; label: string }) {
  if (points.length < 2) return null;
  const values = points.map(([, value]) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.5, max - min);
  const low = (min + max) / 2 - span / 2;
  const coords = points
    .map(([, value], index) => {
      const x = 2 + (index / (points.length - 1)) * 116;
      const y = 26 - ((value - low) / span) * 24;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      className="desk-poll-spark"
      viewBox="0 0 120 28"
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      focusable="false"
    >
      <polyline
        points={coords}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Poll standings for the campaign sidebar.
 * Keeps the original bar-ceiling logic from PollResults so bar widths stay
 * stable across the three-poll window and never collapse during a dip.
 */
export default function CampaignSidebarPolls({ onOpenGraph, canViewGraph }: CampaignSidebarPollsProps) {
  const { state } = useGame();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const presidential = state.campaignType === 'presidential';
  const sortedResults = [...state.pollResults].sort(comparePollResults);
  const historyLink = (
    <button
      type="button"
      className="desk-sidebar-link"
      onClick={() => onOpenGraph('Political history')}
    >
      Political history
    </button>
  );
  const graphsEnabled = canViewGraph ?? (state.pollingHistory.length > 0 || !!state.governmentTenures?.length);

  if (sortedResults.length === 0) {
    return (
      <div className="desk-sidebar-stack">
        <p className="desk-sidebar-empty">Start the campaign to see polling.</p>
        <div className="desk-sidebar-links">
          <button
            type="button"
            className="desk-sidebar-link"
            disabled={!graphsEnabled}
            onClick={() => onOpenGraph('Party polling')}
          >
            Polling graph
          </button>
          <button
            type="button"
            className="desk-sidebar-link"
            disabled={!graphsEnabled}
            onClick={() => onOpenGraph('Parliament')}
          >
            Parliament
          </button>
          {historyLink}
        </div>
      </div>
    );
  }

  const government = getGovernmentParties(state);
  // Widen immediately. Keep the higher ceiling until it leaves this three-poll window.
  const recentShares = state.pollingHistory
    .filter(poll => poll.week < state.currentPoll && poll.week >= state.currentPoll - 2)
    .map(poll => Math.max(0, ...Object.values(poll.percentages)));
  const peakShare = Math.max(sortedResults[0]?.percentage ?? 0, ...recentShares);
  const barCeiling = Math.min(100, Math.max(10, Math.ceil(peakShare / 10) * 10));
  const totalVotes = state.pollResults.reduce((sum, result) => sum + result.votes, 0);
  const turnout = totalVotes > 0 && state.countryData.pop > 0
    ? Math.min(100, (totalVotes / state.countryData.pop) * 100)
    : 0;

  return (
    <div className="desk-sidebar-stack">
      <div className="desk-sidebar-poll-scale" aria-hidden="true">
        <span className="desk-sidebar-poll-scale-spacer" />
        <span className="desk-sidebar-poll-scale-spacer" />
        <span className="desk-sidebar-poll-scale-spacer" />
        <span className="desk-sidebar-poll-scale-track">
          <span>0%</span>
          <span>{barCeiling / 2}%</span>
          <span>{barCeiling}%</span>
        </span>
        <span className="desk-sidebar-poll-scale-spacer" />
      </div>

      <ol className="desk-sidebar-poll-list" aria-label="Poll standings">
        {sortedResults.map((result, index) => {
          const { candidate, percentage } = result;
          const inGovernment = government.includes(candidate.party);
          const change = result.change ?? 0;
          const hasSwing = Math.abs(change) > 0.05;
          const width = Math.max(0, Math.min(100, (percentage / barCeiling) * 100));
          const changeClass = !hasSwing ? '' : change > 0 ? ' is-up' : ' is-down';
          const changeLabel = hasSwing
            ? `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change).toFixed(1)} percentage points`
            : 'No change';
          const isExpanded = expandedId === candidate.id;
          const displayName = presidential ? candidate.name : candidate.party;

          const series = isExpanded ? partyRecentSeries(state, candidate.party, 8) : [];
          const netChange = series.length >= 2
            ? series[series.length - 1][1] - series[0][1]
            : 0;
          const netClass = Math.abs(netChange) < 0.05 ? '' : netChange > 0 ? ' is-up' : ' is-down';
          const moves = isExpanded ? blocMovements(state, candidate.party) : [];
          const standing = isExpanded ? standingSignal({ ...candidate, poll_percentage: percentage }) : null;
          const approvalSignals = isExpanded ? approvalEffectSignals(candidate) : [];
          const valence = isExpanded ? valenceSignals(candidate) : [];
          const ownership = isExpanded ? issueOwnershipSignals(candidate, 1) : [];
          const trendSignal = isExpanded ? partyTrendSignal(candidate) : null;
          const lifecycle = isExpanded ? partyLifecycleTag(state, candidate.party) : null;
          const leaderTrait = isExpanded ? resolveLeaderTrait(candidate) : null;
          const hasSignals = !!leaderTrait || !!standing || approvalSignals.length > 0 || valence.length > 0 || ownership.length > 0 || !!trendSignal || !!lifecycle;
          const hasDrawerContent = series.length >= 2 || moves.length > 0 || hasSignals;
          const drawerId = `desk-poll-drawer-${candidate.id}`;

          return (
            <li
              key={candidate.id}
              className={`desk-sidebar-poll-row${candidate.is_player ? ' is-player' : ''}${isExpanded ? ' is-expanded' : ''}`}
            >
              <button
                type="button"
                className="desk-poll-row-btn"
                aria-expanded={isExpanded}
                aria-controls={isExpanded ? drawerId : undefined}
                onClick={() => setExpandedId(current => (current === candidate.id ? null : candidate.id))}
              >
                <span className="desk-sidebar-rank" aria-hidden="true">{index + 1}</span>
                <span
                  className="desk-sidebar-dot"
                  style={{ backgroundColor: candidate.colour }}
                  aria-hidden="true"
                />
                <span className="desk-sidebar-poll-party">
                  <span className="desk-sidebar-party-line">
                    <span>{displayName}</span>
                    {inGovernment && (
                      <span className="desk-sidebar-badge" title="Incumbent Government">GOV</span>
                    )}
                    {candidate.is_player && (
                      <span className="desk-sidebar-badge desk-sidebar-badge-you">You</span>
                    )}
                  </span>
                  <span className="desk-sidebar-leader">{presidential ? candidate.party : candidate.name}</span>
                </span>
                <span
                  className="desk-sidebar-poll-bar"
                  role="img"
                  aria-label={`${displayName}: ${percentage.toFixed(1)}%`}
                >
                  <span
                    className="desk-sidebar-bar-fill"
                    style={{ width: `${width}%`, backgroundColor: candidate.colour }}
                  />
                </span>
                <span className="desk-sidebar-poll-figures">
                  <span className="desk-sidebar-pct">{percentage.toFixed(1)}%</span>
                  <span
                    className={`desk-sidebar-change${changeClass}`}
                    title={changeLabel}
                  >
                    {hasSwing ? `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1)} pp` : '0 pp'}
                  </span>
                  {result.seats !== undefined && (
                    <span
                      className="desk-sidebar-seats"
                      title={`Projected seats if an election were held today: ${displayName} ${result.seats} ${result.seats === 1 ? 'seat' : 'seats'}`}
                    >
                      {result.seats} proj.
                    </span>
                  )}
                </span>
              </button>

              {isExpanded && (
                <div className="desk-poll-drawer" id={drawerId}>
                  {series.length >= 2 && (
                    <div className="desk-poll-trend">
                      <span className="desk-poll-trend-label">8 wk</span>
                      <PollSparkline
                        points={series}
                        label={`${displayName} polling trend over ${series.length} polls: ${series[0][1].toFixed(1)}% to ${series[series.length - 1][1].toFixed(1)}%`}
                      />
                      <span className={`desk-poll-net${netClass}`}>{signedPoints(netChange)}</span>
                    </div>
                  )}

                  {moves.length > 0 && (
                    <div className="desk-poll-moves" aria-label="Top moving voter blocs">
                      {moves.map(move => (
                        <span key={move.name} className="desk-poll-move">
                          <span className="desk-poll-move-name">{move.name}</span>
                          <span className={`desk-poll-move-delta${move.delta > 0 ? ' is-up' : ' is-down'}`}>
                            {signedPoints(move.delta)}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}

                  {hasSignals && (
                    <div className="desk-poll-chips">
                      {leaderTrait && (
                        <span className="desk-poll-chip" title={leaderTrait.summary}>
                          {leaderTrait.label}
                        </span>
                      )}
                      {standing && (
                        <span
                          className={`desk-poll-chip${standing.direction === 'up' ? ' is-up' : ' is-down'}`}
                          title={standing.label}
                        >
                          {standing.label}
                          <span className="desk-poll-pips" aria-hidden="true">
                            {(standing.direction === 'up' ? '▲' : '▼').repeat(standing.strength)}
                          </span>
                        </span>
                      )}
                      {approvalSignals.map(signal => (
                        <span
                          key={signal.label}
                          className={`desk-poll-chip${signal.tone === 'positive' ? ' is-up' : signal.tone === 'negative' ? ' is-down' : ''}`}
                        >
                          {signal.label}
                        </span>
                      ))}
                      {valence.map(signal => (
                        <span
                          key={signal.label}
                          className={`desk-poll-chip${signal.tone === 'positive' ? ' is-up' : signal.tone === 'negative' ? ' is-down' : ''}`}
                        >
                          {signal.label}
                        </span>
                      ))}
                      {ownership.map(signal => (
                        <span
                          key={signal.label}
                          className={`desk-poll-chip${signal.tone === 'positive' ? ' is-up' : signal.tone === 'negative' ? ' is-down' : ''}`}
                        >
                          {signal.label}
                        </span>
                      ))}
                      {trendSignal && (
                        <span
                          className={`desk-poll-chip${trendSignal.tone === 'positive' ? ' is-up' : ' is-down'}`}
                        >
                          {trendSignal.label} · {trendSignal.weeks}w
                        </span>
                      )}
                      {lifecycle && (
                        <span className="desk-poll-chip">
                          {lifecycle}
                        </span>
                      )}
                    </div>
                  )}

                  {!hasDrawerContent && (
                    <p className="desk-poll-drawer-empty">No recent movement</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <dl className="desk-sidebar-stat-row">
        <dt>Estimated turnout</dt>
        <dd>{turnout.toFixed(1)}%</dd>
      </dl>

      <div className="desk-sidebar-links">
        <button
          type="button"
          className="desk-sidebar-link desk-polling-shortcut"
          disabled={!graphsEnabled}
          onClick={() => onOpenGraph('Party polling')}
        >
          Polling graph
        </button>
        <button
          type="button"
          className="desk-sidebar-link"
          disabled={!graphsEnabled}
          onClick={() => onOpenGraph('Parliament')}
        >
          Parliament
        </button>
        {historyLink}
      </div>
      <DeskPollingGraph location="polls" onExpand={() => onOpenGraph('Party polling')} />
    </div>
  );
}
