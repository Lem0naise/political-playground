import type { ReactNode } from 'react';

import { useGame } from '@/contexts/GameContext';
import { getGovernmentParties } from '@/lib/roleEngine';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import type { GraphView } from './PollingGraphModal';
import { getIdeologyDescriptors, getComparativeDescriptors } from '@/lib/ideologyProfiler';
import type { VoterGroupStatistics } from '@/types/game';
import { UnaffiliatedAnalysis } from './UnaffiliatedAnalysis';

const pollColumns = 'grid gap-x-2 @min-[24rem]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @min-[34rem]:grid-cols-[minmax(0,3fr)_minmax(0,4fr)]';
const barColumns = 'grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2 @min-[24rem]:grid-cols-[minmax(0,1fr)_3.5rem]';

interface PollResultsProps {
  onViewGraph: (view: GraphView) => void;
  canViewGraph: boolean;
  partyActions?: ReactNode;
}

export default function PollResults({ onViewGraph, canViewGraph, partyActions }: PollResultsProps) {
  const { state, actions } = useGame();

  const historyLink = (state.governmentTenures?.length || state.pastPollingTerms?.length) ? (
    <button type="button" className="campaign-graph-link" onClick={() => onViewGraph('Government history')}>
      {getHeadOfGovernmentTitle(state.countryData)} history
    </button>
  ) : null;

  if (state.pollResults.length === 0) {
    return (
      <div className="bg-slate-700 border border-slate-600 rounded-lg p-2 sm:p-3 text-white relative">
        {historyLink && <div className="mb-2 flex justify-end">{historyLink}</div>}
        <p className="text-slate-300 font-mono text-xs">Start the campaign to see polling.</p>
      </div>
    );
  }

  const government = getGovernmentParties(state);
  const sortedResults = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
  const playerResult = sortedResults.find(result => result.candidate.is_player);
  const unaffiliatedAnalysis = state.unaffiliatedVoters?.analysis;
  // Widen immediately. Keep the higher ceiling until it leaves this three-poll window.
  const recentShares = state.pollingHistory
    .filter(poll => poll.week < state.currentPoll && poll.week >= state.currentPoll - 2)
    .map(poll => Math.max(0, ...Object.values(poll.percentages)));
  const peakShare = Math.max(sortedResults[0].percentage, ...recentShares);
  const barCeiling = Math.min(100, Math.max(10, Math.ceil(peakShare / 10) * 10));
  const totalVotes = state.pollResults.reduce((sum, result) => sum + result.votes, 0);
  const turnout = totalVotes > 0 ? ((totalVotes / state.countryData.pop) * 100) : 0;
  const voterGroups: { name: string; stats: VoterGroupStatistics; blocId?: string }[] = (state.blocStats ?? [])
    .map(bloc => ({ name: bloc.blocName, blocId: bloc.blocId, stats: bloc }));
  if (state.unaffiliatedVoters) voterGroups.push({ name: 'Unaffiliated voters', stats: state.unaffiliatedVoters });

  // Helper to convert bloc ID to display name
  const convertBlocName = (id: string): string =>
    id.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

  return (
    <div className="bg-slate-700 border border-slate-600 rounded-lg p-2 sm:p-3 text-white relative">
      <div className="mb-2 flex flex-wrap justify-end gap-2">
        <button type="button" className="campaign-graph-link" disabled={!canViewGraph} onClick={() => onViewGraph('Party polling')}>
          Polling graph
        </button>
        {historyLink}
      </div>

      <div className="@container mb-3">
        <div className={`${pollColumns} mb-1 border border-transparent px-2`}>
          <div className={`${barColumns} @min-[24rem]:col-start-2`}>
            <div className="relative flex justify-between font-mono text-[10px] tabular-nums text-slate-300" aria-label="Vote share scale">
              <span>0%</span>
              <span className="absolute left-1/2 -translate-x-1/2">{barCeiling / 2}%</span>
              <span>{barCeiling}%</span>
            </div>
          </div>
        </div>
        <ol className="space-y-1">
          {sortedResults.map((result, index) => {
            const { candidate, percentage } = result;
            const inGovernment = government.includes(candidate.party);
            const change = result.change ?? 0;
            const hasSwing = Math.abs(change) > 0.05;
            const width = Math.max(0, Math.min(100, percentage / barCeiling * 100));

            return (
              <li key={candidate.id} className={`${pollColumns} gap-y-0.5 rounded-lg border px-2 py-1 @min-[24rem]:items-center
                ${candidate.is_player ? 'border-yellow-400 bg-yellow-900/20'
                  : inGovernment ? 'border-slate-400 bg-slate-600/60' : 'border-slate-600 bg-slate-800/50'}`}>
                <div className="flex min-w-0 items-start gap-1.5">
                  <span aria-hidden="true" className="w-5 shrink-0 pt-0.5 text-right font-mono text-xs text-slate-300">{index + 1}</span>
                  <span aria-hidden="true" className="mt-1 size-2.5 shrink-0 rounded-full border border-white/70"
                    style={{ backgroundColor: candidate.colour }} />
                  <div className="min-w-0">
                    <div className={`text-xs font-bold leading-tight break-words sm:text-sm ${candidate.is_player ? 'text-yellow-300' : 'text-white'}`}>
                      {candidate.party}
                      {inGovernment && (
                        <span className="ml-1 rounded border border-slate-500 bg-slate-700 px-1 align-middle text-[9px] text-slate-200" title="Incumbent Government">GOV</span>
                      )}
                      {candidate.is_player && <span className="ml-1 text-[10px] uppercase">You</span>}
                    </div>
                    <div className="text-xs leading-tight break-words text-slate-300">{candidate.name}</div>
                  </div>
                </div>

                <div className={barColumns}>
                  <div aria-hidden="true" className="h-4 overflow-hidden rounded bg-slate-950/50 ring-1 ring-inset ring-white/10 @min-[24rem]:h-5">
                    <div className="h-full rounded bg-[linear-gradient(#ffffff12,#ffffff12)] transition-[width] duration-300 motion-reduce:transition-none"
                      style={{ width: `${width}%`, backgroundColor: candidate.colour }} />
                  </div>
                  <div className="flex items-baseline justify-end gap-1.5 text-right font-mono tabular-nums @min-[24rem]:block">
                    <div className="text-sm font-bold leading-tight">{percentage.toFixed(1)}%</div>
                    <div className={`min-w-[7ch] text-right whitespace-nowrap text-[10px] leading-tight ${!hasSwing ? 'text-slate-400' : change > 0 ? 'text-green-300' : 'text-red-300'}`}>
                      {hasSwing ? `${change > 0 ? '+' : '−'}${Math.abs(change).toFixed(1)} pp` : '0 pp'}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="pt-1 sm:pt-2 border-t border-slate-600 space-y-1.5">

        <div className="text-xs text-slate-300 font-mono">
          <div className="flex justify-between">
            <span>ESTIMATED TURNOUT:</span>
            <span className="text-green-400 font-bold">{turnout.toFixed(1)}%</span>
          </div>
        </div>
      </div>

      {sortedResults.some(result => result.candidate.is_player) && (
        <div className="mt-3 space-y-2 border-t border-slate-600 pt-3">
          {sortedResults.map((result) => {
            if (!result.candidate.is_player) return null;

            return (
              <div key={result.candidate.id} className="bg-slate-800/50 border border-yellow-500/30 rounded-lg p-2">
                <div className="text-xs text-yellow-400 font-mono mb-1.5 font-bold">
                  OVERALL VIEW OF {result.candidate.party.toUpperCase()}
                </div>
                <div className="space-y-1">
                  {getIdeologyDescriptors(result.candidate.vals)
                    .slice(0, 4)
                    .map((descriptor, idx) => {
                      const fontSizes = ['text-sm', 'text-xs', 'text-xs', 'text-xs'];
                      const fontWeights = ['font-bold', 'font-semibold', 'font-medium', 'font-normal'];

                      return (
                        <div
                          key={descriptor.key}
                          className={`${fontSizes[idx]} ${fontWeights[idx]} text-slate-200 uppercase tracking-wide`}
                        >
                          {descriptor.desc}
                        </div>
                      );
                    })}
                </div>
              </div>
            );
          })}

          {partyActions}
        </div>
      )}

      {/* Voter Bloc Analysis */}
      {voterGroups.length > 0 && (
        <div className="mt-2 sm:mt-3 pt-2 sm:pt-3 border-t border-slate-600">
          <h3 className="campaign-status text-xs sm:text-sm font-bold text-blue-400 mb-2">
            VOTER BLOC ANALYSIS
          </h3>

          <div className="space-y-2">
            {(() => {
              const maxBlocWeight = Math.max(...voterGroups.map(group => group.stats.weight));

              return voterGroups
                .sort(({ stats: a }, { stats: b }) => (b.turnout * b.weight) - (a.turnout * a.weight))
                .map(({ name, blocId, stats: bloc }) => {
                  const previousBloc = state.previousBlocStats?.find(b => b.blocId === blocId);
                  const sizeChange = previousBloc?.electorate !== undefined ? (bloc.weight - previousBloc.weight) * 100 : 0;

                  const turnoutPct = bloc.turnout * 100;
                  const previousTurnoutPct = previousBloc ? previousBloc.turnout * 100 : turnoutPct;
                  const turnoutChange = turnoutPct - previousTurnoutPct;
                  const hasTurnoutChange = Math.abs(turnoutChange) > 0.5;
                  const turnoutColor = turnoutPct >= 70 ? 'text-green-400' :
                    turnoutPct >= 50 ? 'text-yellow-400' : 'text-red-400';

                  const proportionalWidth = (bloc.weight / maxBlocWeight) * 100;
                  const isTargeted = !!blocId && state.targetedBlocId === blocId;

                  return (
                    <div
                      key={blocId ?? 'unaffiliated-voters'}
                      className={`bg-slate-800/50 border rounded-lg p-2 ${isTargeted ? 'border-yellow-500 ring-1 ring-yellow-500/50' : 'border-slate-600'}`}
                    >
                      <div className="flex items-start justify-between mb-1">
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <div className="font-bold text-xs text-white">
                              {name}
                            </div>
                            {blocId && <button
                              onClick={() => actions.setTargetedBloc(isTargeted ? null : blocId)}
                              className={`text-xs px-1.5 py-0.5 rounded transition-all ${isTargeted
                                ? 'bg-yellow-500 text-slate-900 hover:bg-yellow-600 font-bold'
                                : 'bg-slate-600 text-slate-300 hover:bg-slate-500 border border-slate-500'
                                }`}
                              title={isTargeted ? 'Stop analysing this bloc' : 'Analyse this voter bloc'}
                            >
                              {isTargeted ? '✓ ANALYSING' : '+ ANALYSE'}
                            </button>}
                          </div>
                          <div className="text-xs text-slate-400 font-mono">
                            {(bloc.weight * 100).toFixed(1)}% of electorate
                            {Math.abs(sizeChange) >= 0.05 && (
                              <span className="ml-1" title="Change in electorate share since last poll">
                                ({sizeChange > 0 ? '+' : ''}{sizeChange.toFixed(1)} pp)
                              </span>
                            )}
                          </div>

                          <div className={`text-xs font-mono font-bold mt-0.5 flex items-center gap-1 ${turnoutColor}`}>
                            <span>{turnoutPct.toFixed(1)}% turnout</span>
                            {hasTurnoutChange && (
                              <span className={turnoutChange > 0 ? 'text-green-400' : 'text-red-400'}>
                                {turnoutChange > 0 ? '▲' : '▼'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Mini bar chart */}
                      <div className="space-y-0.5 mt-1.5">
                        {Object.entries(bloc.percentages)
                          .sort(([, a], [, b]) => b - a)
                          .map(([party, pct]) => {
                            const candidate = sortedResults.find(r => r.candidate.party === party);
                            if (!candidate || pct < 0.5) return null;

                            const previousPct = previousBloc?.percentages[party] || pct;
                            const change = pct - previousPct;
                            const hasChange = Math.abs(change) > 0.5;

                            return (
                              <div key={party} className="flex items-center gap-1">
                                <div className="text-xs text-slate-400 w-16 truncate flex items-center pr-1 gap-0.5">
                                  <span className="truncate">{party}</span>
                                  {state.incumbentGovernment?.includes(party) && (
                                    <span className="px-0.5 text-[8px] bg-slate-600/50 text-slate-300 border border-slate-500 rounded align-middle" title="Incumbent Government">G</span>
                                  )}
                                </div>

                                <div className="flex-1 flex items-center">
                                  <div
                                    className="bg-slate-700 rounded-full h-1.5 relative"
                                    style={{ width: `${proportionalWidth}%` }}
                                  >
                                    <div
                                      className="h-1.5 rounded-full absolute"
                                      style={{
                                        backgroundColor: candidate.candidate.colour,
                                        width: `${Math.max(2, pct)}%`
                                      }}
                                    ></div>
                                  </div>
                                </div>

                                <div className="text-xs text-slate-300 w-10 text-right font-mono">
                                  {pct.toFixed(1)}%
                                </div>
                                {hasChange && (
                                  <div className={`text-xs font-mono w-3 ${change > 0 ? 'text-green-400' : 'text-red-400'}`}>
                                    {change > 0 ? '▲' : '▼'}
                                  </div>
                                )}
                                {!hasChange && <div className="w-3"></div>}
                              </div>
                            );
                          })}
                      </div>
                      {!blocId && unaffiliatedAnalysis && playerResult && (
                        <UnaffiliatedAnalysis analysis={unaffiliatedAnalysis} platform={playerResult.candidate.vals} />
                      )}
                    </div>
                  );
                });
            })()}
          </div>
        </div>
      )}

      {state.targetedBlocId && playerResult && (
        <div className="mt-2 sm:mt-3 pt-2 sm:pt-3 border-t border-slate-600">
          <h3 className="campaign-status text-xs sm:text-sm font-bold text-yellow-400 mb-2">
            YOUR ANALYSTS SAY
          </h3>
          {/* Analyst intel panel — shown while actively targeting a bloc */}
          {state.targetedBlocId && state.countryData.blocs && (() => {
            const targetedBloc = state.countryData.blocs.find(b => b.id === state.targetedBlocId);
            if (!targetedBloc) return null;

            const weeksActive = state.targetingWeeksActive ?? 0;

            // Before first reveal: show progress bar
            if (weeksActive < 4) {
              const weeksUntil = 4 - weeksActive;
              return (
                <div className="mt-2 bg-slate-800/50 border border-yellow-500/20 rounded-lg p-2">
                  <div className="text-xs text-yellow-500/80 font-mono mb-1.5 font-bold">
                    ANALYSTS ON '{convertBlocName(targetedBloc.id).toUpperCase()}':
                  </div>
                  <div className="text-xs text-slate-400 font-mono italic">
                    Preparing report... {weeksUntil} week{weeksUntil !== 1 ? 's' : ''} until first findings.
                  </div>
                  <div className="mt-1.5 w-full bg-slate-700 rounded-full h-1">
                    <div
                      className="bg-yellow-500/60 h-1 rounded-full transition-all duration-500"
                      style={{ width: `${(weeksActive / 4) * 100}%` }}
                    />
                  </div>
                </div>
              );
            }

            const memberValues = state.blocStats?.find(bloc => bloc.blocId === targetedBloc.id)?.memberValues;
            if (!memberValues) {
              return <p className="text-xs text-slate-300">The next poll will provide current bloc values.</p>;
            }

            // Reveal the first finding at week 4, then one every two weeks.
            const allComparisons = getComparativeDescriptors(playerResult.candidate.vals, memberValues, targetedBloc.salience);
            const revealCount = Math.min(
              allComparisons.length,
              1 + Math.floor((weeksActive - 4) / 2)
            );
            const visible = allComparisons.slice(0, revealCount);

            // Next unlock info
            const nextUnlockWeek = 4 + revealCount * 2; // approximate for display
            const weeksUntilNext = revealCount < allComparisons.length
              ? nextUnlockWeek - weeksActive
              : null;

            if (allComparisons.length === 0) {
              return (
                <div className="mt-2 bg-slate-800/50 border border-blue-500/30 rounded-lg p-2">
                  <div className="text-xs text-blue-400 font-mono mb-1.5 font-bold">
                    ANALYST REPORT — '{convertBlocName(targetedBloc.id).toUpperCase()}':
                  </div>
                  <div className="text-xs text-green-400 uppercase tracking-wide font-semibold">
                    CLOSE TO THE BLOC AVERAGE
                  </div>
                </div>
              );
            }

            return (
              <div className="mt-2 bg-slate-800/50 border border-blue-500/30 rounded-lg p-2">
                <div className="text-xs text-blue-400 font-mono mb-1.5 font-bold">
                  ANALYST REPORT — '{convertBlocName(targetedBloc.id).toUpperCase()}' FINDS YOU:
                </div>
                <div className="space-y-1">
                  {visible.map((comparison, idx) => {
                    const fontSizes = ['text-sm', 'text-xs', 'text-xs', 'text-xs', 'text-xs', 'text-xs', 'text-xs'];
                    const fontWeights = ['font-bold', 'font-semibold', 'font-medium', 'font-normal', 'font-normal', 'font-normal', 'font-normal'];

                    return (
                      <div
                        key={comparison.key}
                        className={`${fontSizes[idx] ?? 'text-xs'} ${fontWeights[idx] ?? 'font-normal'} text-slate-200 uppercase tracking-wide`}
                      >
                        {comparison.desc}
                      </div>
                    );
                  })}
                </div>
                {weeksUntilNext !== null && weeksUntilNext > 0 && (
                  <div className="text-[10px] text-slate-500 font-mono mt-1.5 italic">
                    Further findings in {weeksUntilNext} week{weeksUntilNext !== 1 ? 's' : ''}.
                  </div>
                )}
                {revealCount >= allComparisons.length && (
                  <div className="text-[10px] text-green-600/70 font-mono mt-1.5 italic">
                    Full analysis complete.
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
      {sortedResults.some(result => result.candidate.is_player) && (
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" className="campaign-secondary" disabled={!canViewGraph} onClick={() => onViewGraph('Ideology map')}>View ideology map</button>
          {(state.targetingWeeksActive ?? 0) >= 4 && state.targetedBlocId && (
            <button type="button" className="campaign-secondary" onClick={() => onViewGraph('Voter blocs')}>View analysed bloc graph</button>
          )}
        </div>
      )}
    </div>
  );
}
