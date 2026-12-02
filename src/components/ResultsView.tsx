import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { formatVotes } from '@/lib/gameEngine';
import { getIdeologyProfile, calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { MAJORITY_THRESHOLD } from '@/types/game';
import CabinetView from './CabinetView';
import PollingGraphModal from './PollingGraphModal';
import VoterFlowSankey from './VoterFlowSankey';
import IdeologyScatterPlot from './IdeologyScatterPlot';
import ParliamentChart from './ParliamentChart';
import { track } from '@/lib/analytics';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';

export default function ResultsView() {
  const { state, actions } = useGame();
  const leaderTitle = getHeadOfGovernmentTitle(state.countryData);
  const [showPollingGraph, setShowPollingGraph] = useState(false);

  const handleContinueCampaign = () => {
    track('term_start', {
      country: state.country,
      party: state.playerCandidate?.party,
      partyList: state.partyList,
      totalPolls: state.totalPolls,
      week: state.currentPoll
    });
    actions.continueCampaign();
  };

  if (state.pollResults.length === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center px-4">
        <div className="text-white text-center">
          <h1 className="text-2xl sm:text-4xl font-bold mb-4">No Results Available</h1>
          <button
            onClick={actions.resetGame}
            className="px-4 sm:px-6 py-2 sm:py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
          >
            Start New Game
          </button>
        </div>
      </div>
    );
  }

  const sortedResults = [...state.pollResults].sort((a, b) => b.percentage - a.percentage);
  const totalVotes = state.pollResults.reduce((sum, result) => sum + result.votes, 0);
  const turnout = totalVotes > 0 ? ((totalVotes / state.countryData.pop) * 100) : 0;

  const coalitionComplete = state.coalitionState && state.coalitionState.negotiationPhase === 'complete';

  const winner = (coalitionComplete && (state.coalitionState?.coalitionPartners?.length ?? 0) > 0)
    ? sortedResults.find(r => r.candidate.id === state.coalitionState!.coalitionPartners[0].id) || sortedResults[0]
    : sortedResults[0];

  const playerResult = sortedResults.find(r => r.candidate.is_player);
  const playerPosition = sortedResults.findIndex(r => r.candidate.is_player) + 1;

  const needsCoalition = sortedResults[0].percentage <= MAJORITY_THRESHOLD;
  const talksPending = needsCoalition && !coalitionComplete;
  const incomingGovernment = coalitionComplete
    ? state.coalitionState!.coalitionPartners
    : talksPending ? [] : [sortedResults[0].candidate];
  const electionWeekPolicy = state.politicalNews.find(item => item.category === 'policy');
  const canViewPollingGraph = state.pollingHistory.length > 0;

  const getOrdinalSuffix = (num: number) => {
    const j = num % 10;
    const k = num % 100;
    if (j === 1 && k !== 11) return "st";
    if (j === 2 && k !== 12) return "nd";
    if (j === 3 && k !== 13) return "rd";
    return "th";
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-2 sm:p-4">
      <div className="max-w-7xl mx-auto space-y-3">

        {/* Header */}
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4 text-center">
          <h1 className="campaign-status text-2xl sm:text-3xl lg:text-4xl font-bold text-yellow-400 mb-2">
            {state.snapElection ? 'SNAP ELECTION RESULTS' : 'FINAL ELECTION RESULTS'}
          </h1>
          <h2 className="text-lg sm:text-xl text-white mb-1">{state.country.toUpperCase()}</h2>
          {state.snapElection && <p className="text-sm text-slate-300">Election held in week {state.currentPoll}.</p>}
          {needsCoalition && !coalitionComplete && (
            <button
              onClick={actions.startCoalitionFormation}
              className="my-2 px-6 py-3 bg-orange-600 hover:bg-orange-700 border border-orange-500 text-white font-bold rounded-lg transition-colors"
            >
              Form Coalition Government
            </button>
          )}
          {(!needsCoalition || coalitionComplete) && (
            <button
              onClick={handleContinueCampaign}
              className="my-2 px-6 py-3 bg-green-600 hover:bg-green-700 border border-green-500 text-white font-bold rounded-lg transition-colors"
            >
              Continue Playing
            </button>
          )}
          <div className="flex items-center justify-center gap-4 text-sm text-slate-300 mt-2">
            <span>TURNOUT: <span className="text-green-400 font-bold">{turnout.toFixed(1)}%</span></span>
            <span>•</span>
            <span>{formatVotes(totalVotes, state.countryData.scale)} VOTES CAST</span>
          </div>
        </div>

        {electionWeekPolicy && (
          <p className="rounded-lg border border-slate-700 bg-slate-800 p-3 text-sm text-slate-200">
            {electionWeekPolicy.text}
          </p>
        )}

        {/* Winner Announcement */}
        <div className={`bg-slate-800 border rounded-lg p-3 sm:p-4 ${needsCoalition ? 'border-orange-500' : 'border-yellow-500'
          }`}>
          <div className="text-center">
            <h2 className={`campaign-status text-xl sm:text-2xl font-bold mb-3 ${needsCoalition ? 'text-orange-400' : 'text-yellow-400'
              }`}>
              {coalitionComplete ? (state.coalitionState?.currentCoalitionPercentage ?? 0) <= MAJORITY_THRESHOLD
                ? incomingGovernment.length > 1 ? 'MINORITY COALITION' : 'MINORITY GOVERNMENT'
                : 'COALITION GOVERNMENT'
                : needsCoalition ? 'HUNG PARLIAMENT, LARGEST PARTY:' : 'ELECTION WINNER'}
            </h2>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <div
                className="w-16 h-16 rounded-full border-2 border-white"
                style={{ backgroundColor: winner.candidate.colour }}
              ></div>
              <div className="text-center sm:text-left">
                <div className={`text-2xl font-bold ${needsCoalition ? 'text-orange-400' : 'text-yellow-400'}`}>
                  {winner.candidate.party}
                </div>
                <div className="text-slate-300">{winner.candidate.name}</div>
                <div className="text-lg font-bold text-white">{winner.percentage.toFixed(1)}% of vote</div>
              </div>
            </div>
            {state.incumbentGovernment && state.incumbentGovernment.length > 0 && (
              <div className="mt-3 flex items-center justify-center gap-2 text-xs text-slate-400 font-mono">
                <span className="uppercase tracking-widest text-slate-500">Incumbent {leaderTitle}:</span>
                <span className="text-slate-300 font-bold">
                  {state.candidates.find(c => c.party === state.incumbentGovernment![0])?.name || 'Unknown'}
                </span>
                <span className="text-slate-500">({state.incumbentGovernment[0]})</span>
              </div>
            )}
          </div>

          {/* Coalition Partners */}
          {coalitionComplete && state.coalitionState && (
            <div className="mt-4 pt-4 border-t border-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                {state.coalitionState.coalitionPartners.map((partner, idx) => {
                  const result = sortedResults.find(r => r.candidate.id === partner.id);
                  return (
                    <div key={partner.id} className="bg-slate-700/50 border border-slate-600 rounded p-2 flex items-center gap-2">
                      <div
                        className="w-6 h-6 rounded-full border border-white"
                        style={{ backgroundColor: partner.colour }}
                      ></div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-white truncate">{partner.party}</div>
                        <div className="text-xs text-slate-300">
                          {result?.percentage.toFixed(1)}%
                          {idx === 0 && ' (Lead)'}
                          {partner.is_player && ' (You)'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coalition Ideology Descriptor */}
              {(() => {
                const pollResultMap: Record<string, number> = {};
                sortedResults.forEach(r => pollResultMap[r.candidate.party] = r.percentage);
                const coalitionValues = calculateWeightedIdeology(state.coalitionState.coalitionPartners, pollResultMap);

                return (
                  <div className="mt-3 p-2 bg-slate-700/30 border border-slate-600 rounded">
                    <div className="text-xs text-slate-400 mb-1">Coalition Ideology:</div>
                    {getIdeologyProfile(coalitionValues, 'inline')}
                  </div>
                );
              })()}

              <CabinetView
                cabinetAllocations={state.coalitionState.cabinetAllocations}
                winningParty={winner.candidate}
                candidates={state.candidates}
                headOfGovernmentTitle={leaderTitle}
              />
            </div>
          )}
        </div>

        {/* Parliament Seating */}
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4 shadow-sm">
          <h3 className="campaign-status text-sm sm:text-base font-bold text-yellow-400 mb-3 text-center tracking-wide">
            VOTE SHARE (INCUMBENT GOVT IN WHITE)
          </h3>
          <ParliamentChart results={sortedResults} playerResult={playerResult} incumbentGovernment={state.incumbentGovernment} />
        </div>

        {/* Player Performance */}
        {playerResult && (() => {
          const wasInGovernment = (state.incumbentGovernment ?? []).includes(playerResult.candidate.party);
          const willGovern = incomingGovernment.some(party => party.id === playerResult.candidate.id);
          const verdict = talksPending
            ? playerPosition === 1 ? 'LARGEST PARTY' : 'COALITION TALKS AHEAD'
            : willGovern ? wasInGovernment ? 'YOU REMAIN IN GOVERNMENT' : 'YOU TAKE OFFICE'
              : wasInGovernment ? 'YOU LEAVE GOVERNMENT' : 'YOU ARE IN OPPOSITION';
          const lostOffice = wasInGovernment && !willGovern && !talksPending;
          const verdictStyle = willGovern ? 'border-green-500 text-green-400'
            : lostOffice ? 'border-red-500 text-red-400' : 'border-blue-500 text-blue-400';
          return (
          <div className={`bg-slate-800 border rounded-lg p-3 ${verdictStyle}`}>
            <h3 className="campaign-status text-lg font-bold mb-2">
              {verdict}
            </h3>
            <div className="text-sm text-slate-300">
              You finished {playerPosition}{getOrdinalSuffix(playerPosition)} as {playerResult.candidate.party}.
            </div>
            {state.governmentApproval !== undefined && (
              <div className="mt-1 text-xs font-mono text-slate-400">
                GOVERNMENT APPROVAL AT THE DISSOLUTION: {Math.round(state.governmentApproval)}%
              </div>
            )}
            {canViewPollingGraph && (
              <button
                onClick={() => setShowPollingGraph(true)}
                className="mt-2 text-xs px-3 py-1 bg-slate-700 hover:bg-slate-600 border border-slate-600 rounded transition-colors"
              >
                View all graphs
              </button>
            )}
          </div>
          );
        })()}

        {/* Main Results Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">

          {/* Final Results */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
            <h3 className="campaign-status text-sm sm:text-base font-bold text-yellow-400 mb-3">
              FINAL STANDINGS
            </h3>
            <div className="space-y-1">
              {sortedResults.map((result, index) => {
                const initialPct = state.initialPollResults[result.candidate.party] || result.percentage;
                const change = result.percentage - initialPct;

                return (
                  <div
                    key={result.candidate.id}
                    className={`p-1.5 sm:p-2 rounded border ${result.candidate.is_player
                      ? 'border-yellow-500 bg-yellow-900/20'
                      : 'border-slate-600 bg-slate-700/30'
                      }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-green-400 w-6 text-right">{index + 1}</span>
                      <div
                        className="w-4 h-4 rounded-full border border-white flex-shrink-0"
                        style={{ backgroundColor: result.candidate.colour }}
                      ></div>
                      <div className="min-w-0 flex-1">
                        <div className={`text-sm font-bold ${result.candidate.is_player ? 'text-yellow-400' : 'text-white'
                          }`}>
                          {result.candidate.party}
                          {state.incumbentGovernment?.includes(result.candidate.party) && (
                            <span className="ml-1.5 px-1 py-0.5 text-[8px] sm:text-[9px] bg-slate-600/50 text-slate-300 border border-slate-500 rounded align-middle" title="Incumbent Government">GOV</span>
                          )}
                          {result.candidate.is_player && ' ◄'}
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="text-xs text-white font-mono">
                          {(result.percentage.toFixed(2))}%
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <div className="text-xs text-slate-400 font-mono">
                          - {formatVotes(result.votes, state.countryData.scale)}
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0">
                        {Math.abs(change) > 0.1 ? (
                          <div className={`text-xs font-bold ${change > 0 ? 'text-green-400' : 'text-red-400'}`}>
                            {change > 0 ? '+' : ''}{change.toFixed(1)}%
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500">—</div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Campaign Analysis - Winners/Losers */}
          {state.postElectionStats && (
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
              <h3 className="campaign-status text-sm sm:text-base font-bold text-yellow-400 mb-3">
                CAMPAIGN SWINGS
              </h3>
              <div className="space-y-3">

                {/* Winners */}
                {state.postElectionStats.partySwings.filter(s => s.swing > 0).length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-green-400 mb-1.5">BIGGEST WINNERS</h4>
                    <div className="space-y-1">
                      {state.postElectionStats.partySwings
                        .filter(swing => swing.swing > 0)
                        .sort((a, b) => b.swing - a.swing)
                        .slice(0, 5)
                        .map((swing) => {
                          const candidate = state.candidates.find(c => c.party === swing.party);
                          return (
                            <div key={swing.party} className="flex items-center justify-between bg-slate-700/30 rounded p-1.5">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <div
                                  className="w-3 h-3 rounded-full border border-white flex-shrink-0"
                                  style={{ backgroundColor: candidate?.colour || '#888' }}
                                ></div>
                                <span className="text-xs text-white truncate">{swing.party}</span>
                              </div>
                              <span className="text-xs text-slate-400 ml-0">   {swing.initialPercentage.toFixed(1)}% → {swing.finalPercentage.toFixed(1)}%</span>
                              <span className="text-xs font-bold text-green-400 ml-5">+{swing.swing.toFixed(1)}%</span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Losers */}
                {state.postElectionStats.partySwings.filter(s => s.swing < 0).length > 0 && (
                  <div>
                    <h4 className="text-xs font-bold text-red-400 mb-1.5">BIGGEST LOSERS</h4>
                    <div className="space-y-1">
                      {state.postElectionStats.partySwings
                        .filter(swing => swing.swing < 0)
                        .sort((a, b) => a.swing - b.swing)
                        .slice(0, 5)
                        .map((swing) => {
                          const candidate = state.candidates.find(c => c.party === swing.party);
                          return (
                            <div key={swing.party} className="flex items-center justify-between bg-slate-700/30 rounded p-1.5">
                              <div className="flex items-center gap-2 flex-1 min-w-0">
                                <div
                                  className="w-3 h-3 rounded-full border border-white flex-shrink-0"
                                  style={{ backgroundColor: candidate?.colour || '#888' }}
                                ></div>
                                <span className="text-xs text-white truncate">{swing.party}</span>
                              </div>
                              <span className="text-xs text-slate-400 ml-0">   {swing.initialPercentage.toFixed(1)}% → {swing.finalPercentage.toFixed(1)}%</span>

                              <span className="text-xs font-bold text-red-400 ml-5">{swing.swing.toFixed(1)}%</span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Detailed Analysis Sections */}
        {state.postElectionStats && state.blocStats && (
          <div className="space-y-3">

            {/* Party Performance by Voter Bloc */}
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
              <h3 className="campaign-status text-sm sm:text-base font-bold text-blue-400 mb-3">
                PARTY PERFORMANCE BY VOTER BLOC
              </h3>
              <div className="space-y-3">
                {sortedResults.map((result) => {
                  const candidate = result.candidate;

                  return (
                    <div key={candidate.party} className="bg-slate-700/30 border border-slate-600 rounded-lg p-2 sm:p-3">
                      <div className="flex items-center gap-2 mb-2 pb-2 border-b border-slate-600">
                        <div
                          className="w-4 h-4 rounded-full border border-white"
                          style={{ backgroundColor: candidate.colour }}
                        ></div>
                        <span className="font-bold text-sm text-white">{candidate.party}</span>
                        <span className="text-xs text-slate-400">({result.percentage.toFixed(1)}% overall)</span>
                      </div>

                      <div className="space-y-1">
                        {[...(state.blocStats ?? [])]
                          .sort((a, b) => {
                            const aPercentage = a.percentages[candidate.party] || 0;
                            const bPercentage = b.percentages[candidate.party] || 0;
                            return bPercentage - aPercentage;
                          })
                          .map((bloc) => {
                            const percentage = bloc.percentages[candidate.party] || 0;
                            if (percentage < 0.1) return null;

                            return (
                              <div key={bloc.blocId} className="flex items-center gap-2">
                                <div className="text-xs text-slate-400 w-20 sm:w-28 truncate">
                                  {bloc.blocName}
                                </div>

                                <div className="flex-1 bg-slate-600 rounded-full h-4 relative overflow-hidden">
                                  <div
                                    className="h-4 rounded-full transition-all duration-500"
                                    style={{
                                      backgroundColor: candidate.colour,
                                      width: `${Math.max(2, percentage)}%`
                                    }}
                                  ></div>
                                </div>

                                <div className="text-xs text-slate-200 w-12 text-right font-mono">
                                  {percentage.toFixed(1)}%
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Voter Bloc Performance by Party */}
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
              <h3 className="campaign-status text-sm sm:text-base font-bold text-blue-400 mb-3">
                VOTER BLOC BREAKDOWN
              </h3>
              <div className="space-y-3">
                {[...(state.blocStats ?? [])]
                  .sort((a, b) => b.weight - a.weight)
                  .map((bloc) => {
                    const blocPopulation = bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight);

                    return (
                      <div key={bloc.blocId} className="bg-slate-700/30 border border-slate-600 rounded-lg p-2 sm:p-3">
                        <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-600">
                          <div>
                            <span className="font-bold text-sm text-white">{bloc.blocName}</span>
                            <div className="text-xs text-slate-400">
                              {(bloc.weight * 100).toFixed(1)}% • {formatVotes(blocPopulation, state.countryData.scale)} voters
                            </div>
                          </div>
                          <div className="text-xs text-slate-300">
                            {(bloc.turnout * 100).toFixed(1)}% turnout
                          </div>
                        </div>

                        <div className="space-y-1">
                          {Object.entries(bloc.percentages)
                            .sort(([, a], [, b]) => b - a)
                            .map(([party, pct]) => {
                              const candidate = sortedResults.find(r => r.candidate.party === party);
                              if (!candidate || pct < 0.5) return null;

                              return (
                                <div key={party} className="flex items-center gap-2">
                                  <div className="text-xs text-slate-400 w-20 sm:w-28 truncate">{party}</div>

                                  <div className="flex-1 bg-slate-600 rounded-full h-4 relative overflow-hidden">
                                    <div
                                      className="h-4 rounded-full transition-all duration-500"
                                      style={{
                                        backgroundColor: candidate.candidate.colour,
                                        width: `${Math.max(2, pct)}%`
                                      }}
                                    ></div>
                                  </div>

                                  <div className="text-xs text-slate-200 w-12 text-right font-mono">
                                    {pct.toFixed(1)}%
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>



            {/* Bloc Swings */}
            {state.postElectionStats.blocSwings.length > 0 && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
                <h3 className="campaign-status text-sm sm:text-base font-bold text-purple-400 mb-3">
                  BIGGEST VOTER BLOC SHIFTS
                </h3>
                <div className="space-y-2">
                  {state.postElectionStats.blocSwings.slice(0, 5).map((swing, idx) => {
                    const candidate = state.candidates.find(c => c.party === swing.party);
                    return (
                      <div
                        key={`${swing.blocId}-${swing.party}`}
                        className="bg-slate-700/30 border border-slate-600 rounded p-2"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-green-400">#{idx + 1}</span>
                            <span className="text-sm font-bold text-blue-400">{swing.blocName}</span>
                          </div>
                          <div className={`text-sm font-bold ${swing.swing > 0 ? 'text-green-400' : 'text-red-400'
                            }`}>
                            {swing.swing > 0 ? '+' : ''}{swing.swing.toFixed(1)}%
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full border border-white"
                              style={{ backgroundColor: candidate?.colour || '#888' }}
                            ></div>
                            <span className="text-slate-300">{swing.party}</span>
                          </div>
                          <span className="text-slate-400">
                            {swing.initialPercentage.toFixed(1)}% → {swing.finalPercentage.toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Turnout Changes */}
            {(state.postElectionStats.biggestTurnoutIncrease || state.postElectionStats.biggestTurnoutDecrease) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {state.postElectionStats.biggestTurnoutIncrease && (
                  <div className="bg-slate-800 border border-green-600 rounded-lg p-3">
                    <h4 className="text-sm font-bold text-green-400 mb-2">
                      BIGGEST TURNOUT INCREASE
                    </h4>
                    <div className="text-white font-bold mb-1">
                      {state.postElectionStats.biggestTurnoutIncrease.blocName}
                    </div>
                    <div className="text-xs text-slate-300 mb-1">
                      {(state.postElectionStats.biggestTurnoutIncrease.initialTurnout * 100).toFixed(1)}% → {(state.postElectionStats.biggestTurnoutIncrease.finalTurnout * 100).toFixed(1)}%
                    </div>
                    <div className="text-lg font-bold text-green-400">
                      +{(state.postElectionStats.biggestTurnoutIncrease.increase * 100).toFixed(1)}%
                    </div>
                  </div>
                )}
                {state.postElectionStats.biggestTurnoutDecrease && (
                  <div className="bg-slate-800 border border-red-600 rounded-lg p-3">
                    <h4 className="text-sm font-bold text-red-400 mb-2">
                      BIGGEST TURNOUT DECREASE
                    </h4>
                    <div className="text-white font-bold mb-1">
                      {state.postElectionStats.biggestTurnoutDecrease.blocName}
                    </div>
                    <div className="text-xs text-slate-300 mb-1">
                      {(state.postElectionStats.biggestTurnoutDecrease.initialTurnout * 100).toFixed(1)}% → {(state.postElectionStats.biggestTurnoutDecrease.finalTurnout * 100).toFixed(1)}%
                    </div>
                    <div className="text-lg font-bold text-red-400">
                      -{(state.postElectionStats.biggestTurnoutDecrease.decrease * 100).toFixed(1)}%
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Voter Transfer Flows – Sankey */}
            {state.postElectionStats?.voterTransfers && state.postElectionStats.voterTransfers.length > 0 && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
                <h3 className="campaign-status text-sm sm:text-base font-bold text-amber-400 mb-1">
                  VOTER TRANSFER FLOWS
                </h3>
                <p className="text-xs text-slate-400 mb-4">
                  How each party's original voters voted by election day. Flow width = absolute voter count.
                </p>
                <VoterFlowSankey
                  transfers={state.postElectionStats.voterTransfers}
                  candidates={state.candidates}
                  pollResults={state.pollResults}
                  initialPollResults={state.initialPollResults}
                />
              </div>
            )}
          </div>
        )}

        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
          <IdeologyScatterPlot candidates={state.candidates} title="Party Ideology Map" />
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 py-4">
          <button
            onClick={actions.resetGame}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 border border-blue-500 text-white font-bold rounded-lg transition-colors"
          >
            Play Again
          </button>
        </div>

      </div>

      <PollingGraphModal
          open={showPollingGraph}
          onClose={() => setShowPollingGraph(false)}
          state={state}
        />
    </div>
  );
}
