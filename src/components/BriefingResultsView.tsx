import { DISCORD_INVITE, track } from '@/lib/analytics';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { formatVotes } from '@/lib/gameEngine';
import { getIdeologyProfile, calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { mandateShareForParties, sortResultsByMandate } from '@/lib/electoralSystems';
import { ELECTION_MODE_LABELS, isDistrictMode } from '@/lib/districts';
import DistrictResultsPanel from './DistrictResultsPanel';
import CabinetView from './CabinetView';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import VoterFlowSankey from './VoterFlowSankey';
import ParliamentChart from './ParliamentChart';

const panel = 'rounded-lg border border-slate-700 bg-slate-800 p-3 sm:p-4';
const heading = 'campaign-status mb-3 text-sm font-bold text-yellow-400 sm:text-base';
const control = 'setup-secondary text-sm aria-pressed:border-yellow-400 aria-pressed:text-yellow-100';
const points = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} pp`;

function hashString(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export default function BriefingResultsView({ onOpenAtlas }: { onOpenAtlas?: () => void }) {
  const { state, actions } = useGame();
  const [graphView, setGraphView] = useState<GraphView>();
  const [sort, setSort] = useState<'vote' | 'swing'>('vote');
  const [blocView, setBlocView] = useState<'bloc' | 'party'>('bloc');
  const { pollResults, initialPollResults, postElectionStats: stats, playerCandidate } = state;

  if (!pollResults.length) return <div className="p-6 text-center text-white">
    <h1>No results available</h1>
    <button type="button" className="setup-primary mt-3" onClick={actions.resetGame}>Start a new campaign</button>
  </div>;

  const ranked = [...pollResults].sort((a, b) => b.percentage - a.percentage);
  const mandateRanked = sortResultsByMandate(pollResults);
  const districtMode = isDistrictMode(state.electoralSystem?.mode);
  const totalVotes = ranked.reduce((sum, result) => sum + result.votes, 0);
  const turnout = state.countryData.pop ? totalVotes / state.countryData.pop * 100 : 0;
  const scale = state.countryData.scale;
  const formattedVotes = new Intl.NumberFormat();
  const displayedVotes = ranked.map(result => Math.round(result.votes * scale));
  // Redistribute a small number of display votes between adjacent rows. Totals and simulation stay intact.
  for (let i = 1; i < ranked.length; i++) {
    const limit = Math.floor(Math.min(scale / 2, displayedVotes[i] * 0.00005, displayedVotes[i - 1] * 0.00005));
    if (!limit) continue;
    const offset = hashString(`${state.country}:${state.campaignTerm ?? 1}:${ranked[i].candidate.party}:${ranked[i].votes}`) % (limit * 2 + 1) - limit;
    displayedVotes[i] += offset;
    displayedVotes[i - 1] -= offset;
  }
  displayedVotes[0] += Math.round(totalVotes * scale) - displayedVotes.reduce((sum, votes) => sum + votes, 0);

  const playerResult = ranked.find(result => result.candidate.is_player);
  const coalition = state.coalitionState?.negotiationPhase === 'complete' ? state.coalitionState : undefined;
  const totalSeats = pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0);
  const coalitionSeats = coalition ? coalition.coalitionPartners.reduce((sum, party) =>
    sum + (pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0), 0) : 0;
  const needsTalks = !coalition && mandateShareForParties(pollResults, [mandateRanked[0]?.candidate.party ?? '']) <= MAJORITY_THRESHOLD;
  const outgoing = state.incumbentGovernment ?? [];
  const incomingLead = coalition?.coalitionPartners[0];
  const shares = Object.fromEntries(ranked.map(result => [result.candidate.party, result.percentage]));
  const standings = ranked.map((result, index) => ({
    ...result, rank: index + 1, votes: displayedVotes[index],
    opening: initialPollResults[result.candidate.party],
    swing: result.percentage - (initialPollResults[result.candidate.party] ?? 0),
  }));
  if (sort === 'swing') standings.sort((a, b) => b.swing - a.swing || a.rank - b.rank);
  const blocs = [...(state.blocStats ?? [])].sort((a, b) => b.weight - a.weight);
  const analysed = (state.targetingWeeksActive ?? 0) >= 4 && blocs.some(bloc => bloc.blocId === state.targetedBlocId);
  const canViewGraphs = state.pollingHistory.length > 0;
  const electionPolicy = state.politicalNews.find(item => item.category === 'policy');

  const nextAction = <button type="button" className={`rounded-md border px-6 py-3 font-bold text-white shadow-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300 ${needsTalks
    ? 'border-orange-400 bg-orange-700 hover:bg-orange-600'
    : 'border-green-400 bg-green-700 hover:bg-green-600'}`}
    onClick={needsTalks ? actions.startCoalitionFormation : actions.continueCampaign}>
    {needsTalks ? 'Form Coalition Government' : 'Continue Playing'}
  </button>;

  function supportBar(name: string, value: number, colour: string) {
    return <li key={name} className="grid grid-cols-[minmax(6rem,1fr)_2fr_auto] items-center gap-2 text-xs">
      <span>{name}</span>
      <span className="h-2 rounded-full bg-slate-700" aria-hidden="true">
        <span className="block h-full rounded-full" style={{ width: `${value}%`, backgroundColor: colour }} />
      </span>
      <span className="font-mono">{value.toFixed(1)}%</span>
    </li>;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-2 text-white sm:p-4">
      <div className="mx-auto max-w-7xl space-y-3">
        {onOpenAtlas && (
          <div className="flex justify-end">
            <button type="button" className="setup-secondary text-sm" onClick={onOpenAtlas}>Open Atlas</button>
          </div>
        )}
        <section className={`${panel} text-center`}>
          <h1 className="campaign-status text-2xl font-bold text-yellow-400 sm:text-3xl">
            {state.snapElection ? 'Snap Election Results' : 'Final Election Results'}
          </h1>
          <p className="mt-1 text-slate-300">{state.country} · {campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll))} · {ELECTION_MODE_LABELS[state.electoralSystem?.mode ?? 'national-pr']}</p>
          <ParliamentChart results={ranked} playerResult={playerResult} incumbentGovernment={outgoing} />
          {outgoing.length > 0 && <p className="text-xs text-slate-400">Outgoing government in white</p>}
          <p className="mt-2 text-sm">{turnout.toFixed(1)}% turnout · {formatVotes(totalVotes, scale)} votes cast</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
            {nextAction}
            <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer"
              className="setup-secondary text-sm" onClick={() => track('discord_click_results')}>
              Share your result on Discord
            </a>
          </div>
          {electionPolicy && (
            <p className="mt-2 text-sm text-slate-300">{electionPolicy.text}</p>
          )}
        </section>

        {districtMode && <DistrictResultsPanel state={state} />}

        {coalition && incomingLead && <section className={panel} aria-label="Incoming government">
          <CabinetView cabinetAllocations={coalition.cabinetAllocations} winningParty={incomingLead}
            candidates={state.candidates} headOfGovernmentTitle={getHeadOfGovernmentTitle(state.countryData)} />
          <p className="mt-2 text-sm text-slate-300">
            {districtMode
              ? `${coalitionSeats} of ${totalSeats} seats (${coalition.currentCoalitionPercentage.toFixed(1)}% of seats)`
              : `${coalition.currentCoalitionPercentage.toFixed(1)}% combined vote share`} · {coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD ? 'Majority government' : 'Minority government'}
          </p>
          <p className="mt-2 text-sm font-semibold">Coalition ideology</p>
          {getIdeologyProfile(calculateWeightedIdeology(coalition.coalitionPartners, shares), 'inline')}
        </section>}

        <section className={panel}>
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="campaign-status text-sm font-bold text-yellow-400 sm:text-base">Final Standings</h2>
            <label className="text-sm">Sort by <select className="setup-input ml-1 w-auto" value={sort}
              onChange={event => setSort(event.target.value === 'swing' ? 'swing' : 'vote')}>
              <option value="vote">Vote share</option><option value="swing">Swing</option>
            </select></label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-y-1 text-left text-xs sm:text-sm">
              <thead className="text-slate-300"><tr>
                <th scope="col" className="px-1">#</th><th scope="col" className="px-1">Party</th>
                {sort === 'swing' && <th scope="col" className="px-1 text-right">Opening</th>}
                <th scope="col" className="px-1 text-right">Final</th>
                {districtMode && <th scope="col" className="px-1 text-right">Seats</th>}
                <th scope="col" className="px-1 text-right">Votes</th>
                <th scope="col" className="px-1 text-right">Swing</th>
              </tr></thead>
              <tbody>
                {standings.map(({ candidate, rank, percentage, seats, votes, opening, swing }) => {
                  const inGovernment = outgoing.includes(candidate.party);
                  const colour = candidate.is_player ? 'bg-yellow-900/35 text-yellow-100' : inGovernment ? 'bg-slate-600/60' : 'bg-slate-700/25';
                  return <tr className={colour} key={candidate.id}>
                    <td className="px-1 py-2">{rank}</td>
                    <th scope="row" className="px-1 py-2 font-semibold">
                      <span className="mr-1 inline-block size-2 rounded-full" style={{ backgroundColor: candidate.colour }} />
                      {candidate.party}{candidate.is_player && ' · You'}{inGovernment && <span className="ml-1 rounded bg-slate-800 px-1 text-[10px]" title="Outgoing government">GOV</span>}
                    </th>
                    {sort === 'swing' && <td className="px-1 text-right font-mono">{opening === undefined ? 'New' : `${opening.toFixed(1)}%`}</td>}
                    <td className="px-1 text-right font-mono">{percentage.toFixed(1)}%</td>
                    {districtMode && <td className="px-1 text-right font-mono">{seats ?? 0}</td>}
                    <td className="px-1 text-right font-mono">{formattedVotes.format(votes)}</td>
                    <td className={`whitespace-nowrap px-1 text-right font-mono ${swing >= 0.05 ? 'text-green-300' : swing <= -0.05 ? 'text-red-300' : ''}`}>{Math.abs(swing) < 0.05 ? '—' : points(swing)}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {canViewGraphs && <button type="button" className="campaign-graph-link" onClick={() => setGraphView('Party polling')}>Polling graph</button>}
            <button type="button" className="campaign-graph-link" onClick={() => setGraphView('Parliament')}>Parliament</button>
            {(canViewGraphs || !!state.governmentTenures?.length) && (
              <button type="button" className="campaign-graph-link" onClick={() => setGraphView('Government history')}>
                {getHeadOfGovernmentTitle(state.countryData)} history
              </button>
            )}
          </div>
        </section>

        {!!blocs.length && <section className={panel}>
          <h2 className={heading}>Voter blocs</h2>
          <div className="mb-3 flex flex-wrap gap-2">
            <button type="button" className={control} aria-pressed={blocView === 'bloc'} onClick={() => setBlocView('bloc')}>By bloc</button>
            <button type="button" className={control} aria-pressed={blocView === 'party'} onClick={() => setBlocView('party')}>By party</button>
            {analysed && canViewGraphs && <button type="button" className="campaign-secondary" onClick={() => setGraphView('Voter blocs')}>View analysed bloc graph</button>}
          </div>
          <p className="mb-2 text-xs text-slate-300">Party support is measured among all bloc members, including non-voters.</p>
          {blocView === 'bloc' ? blocs.map(bloc => {
            const startingTurnout = state.initialBlocStats?.find(initial => initial.blocId === bloc.blocId)?.turnout;
            const turnoutChange = startingTurnout === undefined ? undefined : (bloc.turnout - startingTurnout) * 100;
            return <details key={bloc.blocId} className="mb-2 rounded border border-slate-700 bg-slate-900/35 p-2">
              <summary className="cursor-pointer text-sm">
                <strong>{bloc.blocName}</strong> · {(bloc.weight * 100).toFixed(1)}% of electorate · {(bloc.turnout * 100).toFixed(1)}% turnout
                {turnoutChange !== undefined && Math.abs(turnoutChange) >= 0.05 && ` (${points(turnoutChange)})`}
              </summary>
              <p className="mt-2 text-xs text-slate-400">{formatVotes(bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight), scale)} eligible voters</p>
              <ul className="mt-2 space-y-2">
                {ranked.map(({ candidate }) => ({ candidate, support: bloc.percentages[candidate.party] ?? 0 }))
                  .sort((a, b) => b.support - a.support)
                  .map(({ candidate, support }) => supportBar(candidate.party, support, candidate.colour))}
              </ul>
            </details>;
          }) : ranked.map(({ candidate }) => <details key={candidate.id} className="mb-2 rounded border border-slate-700 bg-slate-900/35 p-2">
            <summary className="cursor-pointer text-sm"><strong>{candidate.party}</strong> · {shares[candidate.party].toFixed(1)}% nationally</summary>
            <ul className="mt-2 space-y-2">
              {blocs.map(bloc => ({ bloc, support: bloc.percentages[candidate.party] ?? 0 })).sort((a, b) => b.support - a.support)
                .map(({ bloc, support }) => supportBar(bloc.blocName, support, candidate.colour))}
            </ul>
          </details>)}
          {stats && (stats.blocSwings.length > 0 || stats.biggestTurnoutIncrease || stats.biggestTurnoutDecrease) && (
            <details className="mt-3 border-t border-slate-700 pt-2">
              <summary className="cursor-pointer font-semibold">Biggest changes</summary>
              <ul className="mt-2 space-y-2 text-sm text-slate-300">
                {stats.biggestTurnoutIncrease && <li>Biggest turnout rise · {stats.biggestTurnoutIncrease.blocName} {points(stats.biggestTurnoutIncrease.increase * 100)}</li>}
                {stats.biggestTurnoutDecrease && <li>Biggest turnout fall · {stats.biggestTurnoutDecrease.blocName} {points(-stats.biggestTurnoutDecrease.decrease * 100)}</li>}
                {stats.blocSwings.slice(0, 5).map(swing => <li key={swing.blocId}>{swing.blocName} · {swing.party} {points(swing.swing)}</li>)}
              </ul>
            </details>
          )}
        </section>}

        {!!stats?.voterTransfers?.length && <section className={panel}>
          <h2 className={heading}>Voter transfer flows</h2>
          <p className="mb-4 text-xs text-slate-400">How people voted at the start and on election day. Flows below 1% of their original group are omitted.</p>
          <VoterFlowSankey transfers={stats.voterTransfers} candidates={state.candidates} pollResults={pollResults}
            initialPollResults={initialPollResults} initialParty={playerCandidate?.party} />
        </section>}

        <div className="flex flex-wrap justify-center gap-3 py-4">
          {nextAction}
          <button type="button" className="setup-secondary" onClick={actions.resetGame}>Start a new campaign</button>
        </div>
      </div>
      <PollingGraphModal open={!!graphView} initialView={graphView} state={state} onClose={() => setGraphView(undefined)} />
    </div>
  );
}
