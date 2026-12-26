import type { ReactNode } from 'react';
import { useGame } from '@/contexts/GameContext';
import { getComparativeDescriptors } from '@/lib/ideologyProfiler';
import { UNAFFILIATED_ANALYSIS_ID, type VoterGroupStatistics } from '@/types/game';
import type { GraphView } from '@/components/PollingGraphModal';
import { comparePollResults } from '@/lib/electoralSystems';

export interface CampaignSidebarBlocsProps {
  /** Opens the shared PollingGraphModal view selected by a graph button. */
  onOpenGraph: (view: GraphView) => void;
  /** Defaults to whether polling history exists in the current state. */
  canViewGraph?: boolean;
}

interface SidebarVoterGroup {
  name: string;
  blocId: string;
  stats: VoterGroupStatistics;
}

/**
 * Voter-bloc analysis for the campaign sidebar.
 * Preserves the existing bloc ordering, proportional mini-bars, targeting
 * toggle, analyst countdown/report reveal cadence and comparative descriptors.
 */
export default function CampaignSidebarBlocs({ onOpenGraph, canViewGraph }: CampaignSidebarBlocsProps) {
  const { state, actions } = useGame();
  const graphsEnabled = canViewGraph ?? (state.pollingHistory.length > 0);

  const sortedResults = [...state.pollResults].sort(comparePollResults);
  const playerResult = sortedResults.find(result => result.candidate.is_player);

  const voterGroups: SidebarVoterGroup[] = (state.blocStats ?? []).map(bloc => ({
    name: bloc.blocName,
    blocId: bloc.blocId,
    stats: bloc,
  }));
  if (state.unaffiliatedVoters) {
    voterGroups.push({
      name: 'Unaffiliated voters',
      blocId: UNAFFILIATED_ANALYSIS_ID,
      stats: state.unaffiliatedVoters,
    });
  }
  const sortedGroups = [...voterGroups].sort(
    ({ stats: a }, { stats: b }) => (b.turnout * b.weight) - (a.turnout * a.weight),
  );
  const maxBlocWeight = Math.max(0, ...voterGroups.map(group => group.stats.weight));

  const analysed = (state.targetingWeeksActive ?? 0) >= 4
    && !!state.targetedBlocId
    && state.targetedBlocId !== UNAFFILIATED_ANALYSIS_ID;

  let analystPanel: ReactNode = null;
  if (state.targetedBlocId && playerResult) {
    const unaffiliated = state.targetedBlocId === UNAFFILIATED_ANALYSIS_ID;
    const targetedBloc = state.countryData.blocs?.find(bloc => bloc.id === state.targetedBlocId);
    const group = voterGroups.find(row => row.blocId === state.targetedBlocId);

    if (unaffiliated || targetedBloc) {
      const name = group?.name ?? (unaffiliated ? 'Unaffiliated voters' : targetedBloc?.id ?? '');
      const weeksActive = state.targetingWeeksActive ?? 0;

      if (weeksActive < 4) {
        const weeksUntil = 4 - weeksActive;
        analystPanel = (
          <div className="desk-sidebar-analyst" role="status">
            <p className="desk-sidebar-analyst-label">Analysts on &apos;{name}&apos;:</p>
            <p className="desk-sidebar-analyst-copy">
              Preparing report... {weeksUntil} week{weeksUntil !== 1 ? 's' : ''} until first findings.
            </p>
            <div
              className="desk-sidebar-analyst-progress"
              role="progressbar"
              aria-label={`Analyst progress for ${name}`}
              aria-valuemin={0}
              aria-valuemax={4}
              aria-valuenow={Math.max(0, Math.min(4, weeksActive))}
            >
              <div
                className="desk-sidebar-analyst-progress-fill"
                style={{ width: `${Math.max(0, Math.min(100, (weeksActive / 4) * 100))}%` }}
              />
            </div>
          </div>
        );
      } else {
        const values = group?.stats.memberValues;
        if (values) {
          const findings = getComparativeDescriptors(
            playerResult.candidate.vals,
            values,
            targetedBloc?.salience,
          );
          const revealCount = 1 + Math.floor((weeksActive - 4) / 2);
          const hasPendingFindings = findings.length > revealCount;
          const weeksUntilNext = 4 + revealCount * 2 - weeksActive;

          analystPanel = (
            <div className="desk-sidebar-analyst" role="status">
              <p className="desk-sidebar-analyst-label">
                Analyst report — &apos;{name}&apos;{findings.length > 0 && ' finds you:'}
              </p>
              <ol className="desk-sidebar-findings">
                {findings.slice(0, revealCount).map((comparison, idx) => (
                  <li
                    key={comparison.key}
                    className={`desk-sidebar-finding${idx === 0 ? ' is-first' : idx === 1 ? ' is-second' : ''}`}
                  >
                    {comparison.desc}
                  </li>
                ))}
              </ol>
              {hasPendingFindings && (
                <p className="desk-sidebar-analyst-note">
                  Further findings in {weeksUntilNext} week{weeksUntilNext !== 1 ? 's' : ''}.
                </p>
              )}
              {!hasPendingFindings && (
                <p className="desk-sidebar-analyst-note is-complete">Full analysis complete.</p>
              )}
            </div>
          );
        }
      }
    }
  }

  return (
    <div className="desk-sidebar-stack">
      <h3 className="desk-sidebar-heading">Voter bloc analysis</h3>

      {voterGroups.length === 0 ? (
        <p className="desk-sidebar-empty">No voter bloc data recorded for this election.</p>
      ) : (
        <ul className="desk-sidebar-bloc-list">
          {sortedGroups.map(({ name, blocId, stats: bloc }) => {
            const previousBloc = state.previousBlocStats?.find(row => row.blocId === blocId);
            const sizeChange = previousBloc?.electorate !== undefined
              ? (bloc.weight - previousBloc.weight) * 100
              : 0;

            const turnoutPct = bloc.turnout * 100;
            const previousTurnoutPct = previousBloc ? previousBloc.turnout * 100 : turnoutPct;
            const turnoutChange = turnoutPct - previousTurnoutPct;
            const hasTurnoutChange = Math.abs(turnoutChange) > 0.5;
            const turnoutClass = turnoutPct >= 70 ? ' is-high' : turnoutPct >= 50 ? ' is-mid' : ' is-low';

            const proportionalWidth = maxBlocWeight > 0
              ? Math.max(0, Math.min(100, (bloc.weight / maxBlocWeight) * 100))
              : 0;
            const isTargeted = !!blocId && state.targetedBlocId === blocId;

            return (
              <li key={blocId} className="desk-sidebar-bloc-item">
                <div className={`desk-sidebar-bloc-card${isTargeted ? ' is-targeted' : ''}`}>
                <div className="desk-sidebar-bloc-top">
                  <div className="desk-sidebar-bloc-id">
                    <div className="desk-sidebar-bloc-title-row">
                      <h4 className="desk-sidebar-bloc-name">{name}</h4>
                      <button
                        type="button"
                        className="desk-sidebar-analyse-btn"
                        aria-pressed={isTargeted}
                        aria-label={isTargeted ? `Stop analysing ${name}` : `Analyse ${name}`}
                        title={isTargeted ? 'Stop analysing this bloc' : 'Analyse this voter bloc'}
                        onClick={() => actions.setTargetedBloc(isTargeted ? null : blocId)}
                      >
                        {isTargeted ? '✓ ANALYSING' : '+ ANALYSE'}
                      </button>
                    </div>
                    <p className="desk-sidebar-bloc-meta">
                      <span>{(bloc.weight * 100).toFixed(1)}% of electorate</span>
                      {Math.abs(sizeChange) >= 0.05 && (
                        <span title="Change in electorate share since last poll">
                          ({sizeChange > 0 ? '+' : ''}{sizeChange.toFixed(1)} pp)
                        </span>
                      )}
                      <span className="desk-sidebar-bloc-meta-sep" aria-hidden="true">·</span>
                      <span className={`desk-sidebar-bloc-turnout${turnoutClass}`}>
                        <span>{turnoutPct.toFixed(1)}% turnout</span>
                        {hasTurnoutChange && (
                          <>
                            <span aria-hidden="true">{turnoutChange > 0 ? '▲' : '▼'}</span>
                            <span className="desk-sidebar-sr-only">
                              {turnoutChange > 0 ? 'Up' : 'Down'} {Math.abs(turnoutChange).toFixed(1)} points since last poll
                            </span>
                          </>
                        )}
                      </span>
                    </p>
                  </div>
                </div>

                <ul className="desk-sidebar-bloc-support">
                  {Object.entries(bloc.percentages)
                    .sort(([, a], [, b]) => b - a)
                    .map(([party, pct]) => {
                      const partyResult = sortedResults.find(result => result.candidate.party === party);
                      if (!partyResult || pct < 0.5) return null;

                      const previousPct = previousBloc?.percentages[party] || pct;
                      const change = pct - previousPct;
                      const hasChange = Math.abs(change) > 0.5;

                      const supportLabel = state.campaignType === 'presidential'
                        ? partyResult.candidate.name
                        : party;
                      const isPlayerParty = partyResult.candidate.is_player
                        || partyResult.candidate.party === playerResult?.candidate.party;
                      return (
                        <li key={party} className="desk-sidebar-bloc-support-row">
                          <span className={`desk-sidebar-bloc-support-name${isPlayerParty ? ' is-player' : ''}`}>
                            <span title={partyResult.candidate.party}>{supportLabel}</span>
                            {state.incumbentGovernment?.includes(party) && (
                              <span className="desk-sidebar-g-badge" title={state.campaignType === 'presidential' ? 'Incumbent president' : 'Incumbent Government'}>G</span>
                            )}
                          </span>
                          <span className="desk-sidebar-bloc-track-wrap">
                            <span
                              className="desk-sidebar-bloc-track"
                              style={{ width: `${proportionalWidth}%` }}
                              aria-hidden="true"
                            >
                              <span
                                className="desk-sidebar-bloc-fill"
                                style={{
                                  backgroundColor: partyResult.candidate.colour,
                                  width: `${Math.max(2, pct)}%`,
                                }}
                              />
                            </span>
                          </span>
                          <span className="desk-sidebar-bloc-support-pct">{pct.toFixed(1)}%</span>
                          <span
                            className={`desk-sidebar-bloc-support-change${hasChange ? change > 0 ? ' is-up' : ' is-down' : ''}`}
                          >
                            {hasChange ? (
                              <>
                                <span aria-hidden="true">{change > 0 ? '▲' : '▼'}</span>
                                <span className="desk-sidebar-sr-only">
                                  {change > 0 ? 'Up' : 'Down'} {Math.abs(change).toFixed(1)} points
                                </span>
                              </>
                            ) : null}
                          </span>
                        </li>
                      );
                    })}
                </ul>
                </div>
                {isTargeted && analystPanel && (
                  <div className="desk-sidebar-bloc-analysis">{analystPanel}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {analystPanel && !sortedGroups.some(group => group.blocId === state.targetedBlocId) && (
        <section aria-label="Your analysts say">
          {analystPanel}
        </section>
      )}

      {playerResult && (
        <div className="desk-sidebar-links">
          <button
            type="button"
            className="desk-sidebar-link"
            disabled={!graphsEnabled}
            onClick={() => onOpenGraph('Ideology map')}
          >
            View ideology map
          </button>
          {analysed && (
            <button
              type="button"
              className="desk-sidebar-link"
              onClick={() => onOpenGraph('Voter blocs')}
            >
              View analysed bloc graph
            </button>
          )}
        </div>
      )}
    </div>
  );
}
