import { DISCORD_INVITE, track } from '@/lib/analytics';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { formatVotes } from '@/lib/gameEngine';
import { getIdeologyProfile, calculateWeightedIdeology } from '@/lib/ideologyProfiler';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { MAJORITY_THRESHOLD } from '@/types/game';
import { comparePollResults, mandateShareForParties, sortResultsByMandate } from '@/lib/electoralSystems';
import { electionModeLabel, isDistrictMode } from '@/lib/districts';
import PollingGraphModal, { type GraphView } from './PollingGraphModal';
import CabinetView from './CabinetView';
import VoterFlowSankey from './VoterFlowSankey';
import ParliamentChart from './ParliamentChart';
import ResultsMilestones from './ResultsMilestones';
import ReportButton from './legacy/ReportButton';
import { buildBriefingFinalMilestones } from '@/lib/resultsMilestones';
import '../app/paper-ui.css';

const points = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} pp`;

function hashString(value: string) {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/** Paper-and-ink results briefing for national vote-share elections. */
export default function BriefingResultsView() {
  const { state, actions } = useGame();
  const [graphView, setGraphView] = useState<GraphView>();
  const [sort, setSort] = useState<'vote' | 'swing'>('vote');
  const [blocView, setBlocView] = useState<'bloc' | 'party'>('bloc');
  const { pollResults, initialPollResults, postElectionStats: stats, playerCandidate } = state;

  if (!pollResults.length) {
    return (
      <div className="paper-results">
        <div className="paper-results-inner paper-empty">
          <h1 className="site-display">No results available</h1>
          <button type="button" className="site-btn-primary mt-3" onClick={actions.resetGame}>
            Start a new campaign
          </button>
        </div>
      </div>
    );
  }

  const ranked = [...pollResults].sort(comparePollResults);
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
  const totalSeats = pollResults.find(result => typeof result.seatTotal === 'number')?.seatTotal
    ?? pollResults.reduce((sum, result) => sum + (result.seats ?? 0), 0);
  const coalitionSeats = coalition ? coalition.coalitionPartners.reduce((sum, party) =>
    sum + (pollResults.find(result => result.candidate.id === party.id)?.seats ?? 0), 0) : 0;
  const needsTalks = !coalition && mandateShareForParties(pollResults, [mandateRanked[0]?.candidate.party ?? '']) <= MAJORITY_THRESHOLD;
  const outgoing = state.incumbentGovernment ?? [];
  const incomingLead = coalition?.coalitionPartners[0];
  const shares = Object.fromEntries(ranked.map(result => [result.candidate.party, result.percentage]));
  const standings = ranked.map((result, index) => ({
    ...result, rank: index + 1, votes: displayedVotes[index],
    opening: initialPollResults[result.candidate.party],
    swing: initialPollResults[result.candidate.party] === undefined
      ? undefined : result.percentage - initialPollResults[result.candidate.party],
  }));
  if (sort === 'swing') standings.sort((a, b) => (b.swing ?? -Infinity) - (a.swing ?? -Infinity) || a.rank - b.rank);
  const blocs = [...(state.blocStats ?? [])].sort((a, b) => b.weight - a.weight);
  const analysed = (state.targetingWeeksActive ?? 0) >= 4 && blocs.some(bloc => bloc.blocId === state.targetedBlocId);
  const canViewGraphs = state.pollingHistory.length > 0;
  const electionPolicy = state.politicalNews.find(item => item.category === 'policy');
  const finalMilestones = buildBriefingFinalMilestones(state);

  const nextAction = (
    <button
      type="button"
      className={`site-btn-primary paper-cta${needsTalks ? ' is-talks' : ''}`}
      onClick={needsTalks ? actions.startCoalitionFormation : actions.continueCampaign}
    >
      {needsTalks ? 'Form a government' : 'Continue playing'}
    </button>
  );

  function supportBar(name: string, value: number, colour: string) {
    return (
      <li key={name} className="paper-support-row">
        <span className="paper-support-name">{name}</span>
        <span className="paper-support-track" aria-hidden="true">
          <span className="paper-support-fill" style={{ width: `${value}%`, backgroundColor: colour }} />
        </span>
        <span className="paper-support-value">{value.toFixed(1)}%</span>
      </li>
    );
  }

  return (
    <div className="paper-results">
      <div className="paper-results-inner">
        <section className="site-card paper-hero" aria-labelledby="briefing-title">
          <p className="site-eyebrow">Election result</p>
          <h1 id="briefing-title" className="site-display paper-hero-title">
            {state.snapElection ? 'Snap Election Results' : 'Final Election Results'}
          </h1>
          <p className="site-ink-secondary mt-1 text-sm">
            {state.country} · {campaignDate(campaignWeekAt(state.completedCampaignWeeks, state.currentPoll))} · {electionModeLabel(state.country, state.electoralSystem?.mode ?? 'national-pr')}
          </p>
          <div className="site-ink-plate paper-plate">
            <ParliamentChart
              results={ranked}
              playerResult={playerResult}
              incumbentGovernment={coalition
                ? coalition.coalitionPartners.map(party => party.party)
                : outgoing}
              showLegend
            />
          </div>
          {outgoing.length > 0 && <p className="site-muted mt-2 text-xs">GOV marks parties in the outgoing government.</p>}
          <dl className="mt-4 grid grid-cols-2 gap-2 text-left sm:grid-cols-3" aria-label="Election summary">
            <div className="rounded-lg border border-[var(--site-border)] bg-[var(--site-surface-muted)] px-3 py-2">
              <dt className="site-muted text-[0.68rem] font-semibold uppercase tracking-wide">Turnout</dt>
              <dd className="site-tabular mt-0.5 text-lg font-bold leading-tight">{turnout.toFixed(1)}%</dd>
            </div>
            <div className="rounded-lg border border-[var(--site-border)] bg-[var(--site-surface-muted)] px-3 py-2">
              <dt className="site-muted text-[0.68rem] font-semibold uppercase tracking-wide">Votes cast</dt>
              <dd className="site-tabular mt-0.5 text-lg font-bold leading-tight">{formatVotes(totalVotes, scale)}</dd>
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-x-2 rounded-lg border border-[var(--site-border)] bg-[var(--site-surface-muted)] px-3 py-2 sm:col-span-1 sm:block">
              <dt className="site-muted text-[0.68rem] font-semibold uppercase tracking-wide">Majority</dt>
              <dd className="site-tabular mt-0.5 text-lg font-bold leading-tight">
                {districtMode && totalSeats > 0
                  ? <>{Math.floor(totalSeats / 2) + 1} <span className="text-xs font-semibold text-[var(--site-muted)]">of {totalSeats} seats</span></>
                  : <>&gt;50% <span className="text-xs font-semibold text-[var(--site-muted)]">of votes</span></>}
              </dd>
            </div>
          </dl>
          <ResultsMilestones items={finalMilestones} title="Final records" />
          {electionPolicy && (
            <p className="mt-3 rounded-lg border border-[var(--site-border)] bg-[var(--site-surface-muted)] px-3 py-2 text-left text-sm site-ink-secondary">
              {electionPolicy.text}
            </p>
          )}
          <div className="paper-actions">
            {nextAction}
            <ReportButton />
            <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer"
              className="site-btn-secondary text-sm" onClick={() => track('discord_click_results')}>
              Join Discord
            </a>
          </div>
        </section>

        {coalition && incomingLead && (
          <section className="site-card paper-section" aria-label="Incoming government">
            <h2 className="site-display paper-section-title">Incoming government</h2>
            <div className="site-ink-plate paper-plate">
              <CabinetView cabinetAllocations={coalition.cabinetAllocations} winningParty={incomingLead}
                candidates={state.candidates} headOfGovernmentTitle={getHeadOfGovernmentTitle(state.countryData)} />
            </div>
            <p className="site-ink-secondary mt-3 text-sm">
              {districtMode
                ? `${coalitionSeats} of ${totalSeats} seats`
                : `${coalition.currentCoalitionPercentage.toFixed(1)}% combined vote share`} · {coalition.currentCoalitionPercentage > MAJORITY_THRESHOLD ? 'Majority government' : 'Minority government'}
            </p>
            <div className="paper-ideology">
              <p className="paper-subhead">Coalition ideology</p>
              <div className="site-ink-plate paper-ideology-plate">
                {getIdeologyProfile(calculateWeightedIdeology(coalition.coalitionPartners, shares), 'inline')}
              </div>
            </div>
          </section>
        )}

        <section className="site-card paper-section" aria-labelledby="standings-title">
          <div className="paper-section-head">
            <h2 id="standings-title" className="site-display paper-section-title">Final standings</h2>
            <label className="site-ink-secondary text-sm" htmlFor="briefing-standings-sort">
              Sort by
              <select id="briefing-standings-sort" className="site-input paper-select" value={sort}
                onChange={event => setSort(event.target.value === 'swing' ? 'swing' : 'vote')}>
                <option value="vote">Vote share</option>
                <option value="swing">Swing</option>
              </select>
            </label>
          </div>
          <div className="paper-table-wrap" role="region" aria-label="Final standings table" tabIndex={0}>
            <table className="paper-table" aria-labelledby="standings-title">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">Party</th>
                  {sort === 'swing' && <th scope="col" className="num">Opening</th>}
                  <th scope="col" className="num">Final</th>
                  {districtMode && <th scope="col" className="num">Seats</th>}
                  <th scope="col" className="num">Votes</th>
                  <th scope="col" className="num">Swing</th>
                </tr>
              </thead>
              <tbody>
                {standings.map(({ candidate, rank, percentage, seats, votes, opening, swing }) => {
                  const inGovernment = outgoing.includes(candidate.party);
                  return (
                    <tr key={candidate.id} className={candidate.is_player ? 'is-player' : inGovernment ? 'is-outgoing' : undefined}>
                      <td className="num">{rank}</td>
                      <th scope="row">
                        <span className="paper-swatch" style={{ backgroundColor: candidate.colour }} aria-hidden="true" />
                        {candidate.party}
                        {candidate.is_player && <span className="site-badge ml-1.5">You</span>}
                        {inGovernment && <span className="site-badge ml-1.5" title="Outgoing government">GOV</span>}
                      </th>
                      {sort === 'swing' && <td className="num">{opening === undefined ? 'New' : `${opening.toFixed(1)}%`}</td>}
                      <td className="num strong">{percentage.toFixed(1)}%</td>
                      {districtMode && <td className="num">{seats ?? 0}</td>}
                      <td className="num">{formattedVotes.format(votes)}</td>
                      <td className={`num ${swing === undefined ? '' : swing >= 0.05 ? 'is-gain' : swing <= -0.05 ? 'is-loss' : ''}`}>
                        {swing === undefined || Math.abs(swing) < 0.05 ? '—' : points(swing)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="paper-chip-row" role="group" aria-label="Explore the results">
            {canViewGraphs && <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Party polling')}>Polling graph</button>}
            <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Parliament')}>Parliament explorer</button>
            {blocs.length > 0 && <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Voter blocs')}>Voter blocs graph</button>}
            <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Ideology map')}>Ideology map</button>
            {!!stats?.voterTransfers?.length && <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Voter transfers')}>Voter transfers</button>}
            {(canViewGraphs || !!state.governmentTenures?.length) && (
              <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Government history')}>
                {getHeadOfGovernmentTitle(state.countryData)} history
              </button>
            )}
          </div>
        </section>

        {!!blocs.length && (
          <section className="site-card paper-section" aria-labelledby="blocs-title">
            <div className="paper-section-head">
              <h2 id="blocs-title" className="site-display paper-section-title">Voter blocs</h2>
              <div className="paper-chip-row" role="group" aria-label="Group voter blocs by">
                <button type="button" className="site-btn-secondary paper-chip" aria-pressed={blocView === 'bloc'} onClick={() => setBlocView('bloc')}>By bloc</button>
                <button type="button" className="site-btn-secondary paper-chip" aria-pressed={blocView === 'party'} onClick={() => setBlocView('party')}>By party</button>
                {analysed && canViewGraphs && <button type="button" className="site-btn-secondary paper-chip" onClick={() => setGraphView('Voter blocs')}>Analysed bloc graph</button>}
              </div>
            </div>
            {blocView === 'bloc' ? blocs.map(bloc => {
              const startingTurnout = state.initialBlocStats?.find(initial => initial.blocId === bloc.blocId)?.turnout;
              const turnoutChange = startingTurnout === undefined ? undefined : (bloc.turnout - startingTurnout) * 100;
              return (
                <details key={bloc.blocId} className="paper-disclosure" open>
                  <summary>
                    <strong>{bloc.blocName}</strong> · {(bloc.weight * 100).toFixed(1)}% of electorate · {(bloc.turnout * 100).toFixed(1)}% turnout
                    {turnoutChange !== undefined && Math.abs(turnoutChange) >= 0.05 && ` (${points(turnoutChange)})`}
                  </summary>
                  <p className="site-muted mt-2 text-xs">
                    {formatVotes(bloc.electorate ?? Math.round(state.countryData.pop * bloc.weight), scale)} eligible voters
                    {' '}· {formatVotes(bloc.actualVoters, scale)} voted (expected {formatVotes(bloc.expectedVoters, scale)})
                    {bloc.poorFitShare !== undefined && bloc.poorFitShare >= 0.005
                      ? ` · ${(bloc.poorFitShare * 100).toFixed(1)}% poor fit`
                      : ''}
                  </p>
                  <ul className="paper-support-list">
                    {ranked.map(({ candidate }) => ({ candidate, support: bloc.percentages[candidate.party] ?? 0 }))
                      .sort((a, b) => b.support - a.support)
                      .map(({ candidate, support }) => supportBar(candidate.party, support, candidate.colour))}
                  </ul>
                </details>
              );
            }) : ranked.map(({ candidate }) => (
              <details key={candidate.id} className="paper-disclosure">
                <summary><strong>{candidate.party}</strong> · {shares[candidate.party].toFixed(1)}% nationally</summary>
                <ul className="paper-support-list">
                  {blocs.map(bloc => ({ bloc, support: bloc.percentages[candidate.party] ?? 0 })).sort((a, b) => b.support - a.support)
                    .map(({ bloc, support }) => supportBar(bloc.blocName, support, candidate.colour))}
                </ul>
              </details>
            ))}
            {stats && (stats.blocSwings.length > 0 || stats.biggestTurnoutIncrease || stats.biggestTurnoutDecrease) && (
              <details className="paper-disclosure paper-disclosure-rule" open>
                <summary>Biggest changes</summary>
                <ul className="paper-change-list">
                  {stats.biggestTurnoutIncrease && <li>Biggest turnout rise · {stats.biggestTurnoutIncrease.blocName} {points(stats.biggestTurnoutIncrease.increase * 100)}</li>}
                  {stats.biggestTurnoutDecrease && <li>Biggest turnout fall · {stats.biggestTurnoutDecrease.blocName} {points(-stats.biggestTurnoutDecrease.decrease * 100)}</li>}
                  {stats.blocSwings.map(swing => <li key={swing.blocId}>{swing.blocName} · {swing.party} {points(swing.swing)}</li>)}
                </ul>
              </details>
            )}
            {!!stats?.partyBlocSupport?.length && (
              <div className="mt-4">
                <h3 className="site-muted text-sm font-semibold">Party strongholds by bloc</h3>
                <ul className="paper-change-list">
                  {stats.partyBlocSupport.map(item => (
                    <li key={item.party}>
                      <strong>{item.party}</strong> · strongest {item.strongestBlocName} {item.strongestBlocPercentage.toFixed(1)}%
                      {' '}· weakest {item.weakestBlocName} {item.weakestBlocPercentage.toFixed(1)}%
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {!!stats?.voterTransfers?.length && (
          <section className="site-card paper-section" aria-labelledby="transfers-title">
            <h2 id="transfers-title" className="site-display paper-section-title">Voter transfer flows</h2>
            <p className="site-muted mb-3 text-xs">Flows below 1% of their original group are omitted.</p>
            <div className="site-ink-plate paper-plate">
              <VoterFlowSankey transfers={stats.voterTransfers} candidates={state.candidates} pollResults={pollResults}
                initialPollResults={initialPollResults} initialParty={playerCandidate?.party} />
            </div>
          </section>
        )}

        <div className="paper-actions paper-actions-center">
          {nextAction}
          <button type="button" className="site-btn-secondary" onClick={actions.resetGame}>Start a new campaign</button>
        </div>
      </div>
      <PollingGraphModal open={!!graphView} initialView={graphView} state={state} onClose={() => setGraphView(undefined)} />
    </div>
  );
}
