import DeskPollingGraph from './DeskPollingGraph';
import { useGame } from '@/contexts/GameContext';
import { getGovernmentParties } from '@/lib/roleEngine';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import type { GraphView } from '@/components/PollingGraphModal';
import { comparePollResults } from '@/lib/electoralSystems';

export interface CampaignSidebarPollsProps {
  /** Opens the shared PollingGraphModal view selected by a graph button. */
  onOpenGraph: (view: GraphView) => void;
  /** Defaults to whether polling or government history exists in the current state. */
  canViewGraph?: boolean;
}

/**
 * Poll standings for the campaign sidebar.
 * Keeps the original bar-ceiling logic from PollResults so bar widths stay
 * stable across the three-poll window and never collapse during a dip.
 */
export default function CampaignSidebarPolls({ onOpenGraph, canViewGraph }: CampaignSidebarPollsProps) {
  const { state } = useGame();
  const presidential = state.campaignType === 'presidential';
  const sortedResults = [...state.pollResults].sort(comparePollResults);
  const historyLink = (state.governmentTenures?.length || state.pastPollingTerms?.length) ? (
    <button
      type="button"
      className="desk-sidebar-link"
      onClick={() => onOpenGraph('Government history')}
    >
      {presidential ? 'President' : getHeadOfGovernmentTitle(state.countryData)} history
    </button>
  ) : null;
  const graphsEnabled = canViewGraph ?? (state.pollingHistory.length > 0 || !!state.governmentTenures?.length);

  if (sortedResults.length === 0) {
    return (
      <div className="desk-sidebar-stack">
        <p className="desk-sidebar-empty">Start the campaign to see polling.</p>
        {(graphsEnabled || historyLink) && (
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
        )}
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
          const recent = state.pollingHistory.slice(-4).flatMap(row => {
            const share = row.percentages[candidate.party];
            return share == null ? [] : [`W${row.week} · ${share.toFixed(1)}%`];
          });
          const inGovernment = government.includes(candidate.party);
          const change = result.change ?? 0;
          const hasSwing = Math.abs(change) > 0.05;
          const width = Math.max(0, Math.min(100, (percentage / barCeiling) * 100));
          const changeClass = !hasSwing ? '' : change > 0 ? ' is-up' : ' is-down';
          const changeLabel = hasSwing
            ? `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change).toFixed(1)} percentage points`
            : 'No change';

          return (
            <li
              key={candidate.id}
              className={`desk-sidebar-poll-row${candidate.is_player ? ' is-player' : ''}`}
            >
              <span className="desk-sidebar-rank" aria-hidden="true">{index + 1}</span>
              <span
                className="desk-sidebar-dot"
                style={{ backgroundColor: candidate.colour }}
                aria-hidden="true"
              />
              <div className="desk-sidebar-poll-party">
                <div className="desk-sidebar-party-line">
                  <span>{presidential ? candidate.name : candidate.party}</span>
                  {inGovernment && (
                    <span className="desk-sidebar-badge" title="Incumbent Government">GOV</span>
                  )}
                  {candidate.is_player && (
                    <span className="desk-sidebar-badge desk-sidebar-badge-you">You</span>
                  )}
                </div>
                <span className="desk-sidebar-leader">{presidential ? candidate.party : candidate.name}</span>
              </div>
              <div
                className="desk-sidebar-poll-bar"
                role="img"
                aria-label={`${presidential ? candidate.name : candidate.party}: ${percentage.toFixed(1)}%`}
              >
                <span
                  className="desk-sidebar-bar-fill"
                  style={{ width: `${width}%`, backgroundColor: candidate.colour }}
                />
              </div>
              <div className="desk-sidebar-poll-figures">
                {recent.length > 1 ? (
                  <details className="desk-recent">
                    <summary className="desk-sidebar-pct" aria-label={`${candidate.party} ${percentage.toFixed(1)}%, recent polls`}>
                      {percentage.toFixed(1)}%
                    </summary>
                    <div>{recent.map(label => <div key={label}>{label}</div>)}</div>
                  </details>
                ) : <span className="desk-sidebar-pct">{percentage.toFixed(1)}%</span>}
                <span
                  className={`desk-sidebar-change${changeClass}`}
                  title={changeLabel}
                >
                  {hasSwing ? `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1)} pp` : '0 pp'}
                </span>
                {result.seats !== undefined && (
                  <span
                    className="desk-sidebar-seats"
                    title={`Projected seats if an election were held today: ${presidential ? candidate.name : candidate.party} ${result.seats} ${result.seats === 1 ? 'seat' : 'seats'}`}
                  >
                    {result.seats} proj.
                  </span>
                )}
              </div>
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
