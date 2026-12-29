import { Fragment, useId } from 'react';
import { displayCountryName } from '@/lib/resultsAtlas';
import type { ArchivedElection, ArchivedParty } from '@/types/legacy';
import type { PresidentialResultRow } from '@/types/game';
import {
  biggestMovers,
  buildClosestContests,
  buildMajorityAnalysis,
  buildPresidentialFlows,
  buildPresidentialRounds,
  buildRegionalSummary,
  buildReportHeadline,
  buildTurnout,
  clampPercent,
  compareParties,
  formatCount,
  formatPercent,
  formatPp,
  formatSignedInt,
  formatVoteCount,
  modeLabel,
  presidentialRoundNote,
  presidentialSystemLabel,
  resolvePresidentialSystem,
  topVoterTransfers,
  type MajorityAnalysis,
  type Mover,
  type PresidentialRoundView,
} from './reportHelpers';
import './report.css';

export interface ElectionReportProps {
  election: ArchivedElection;
  previous?: ArchivedElection;
  records: string[];
}

function trendClass(value: number | undefined, threshold = 0.05): string {
  if (value === undefined || !Number.isFinite(value) || Math.abs(value) < threshold) return '';
  return value > 0 ? 'er-up' : 'er-down';
}

function seatDelta(value: number): string {
  const seats = Math.abs(Math.round(value)) === 1 ? 'seat' : 'seats';
  return `${formatSignedInt(value)} ${seats}`;
}

function moverItems(items: Mover[], direction: 'gain' | 'loss') {
  if (!items.length) return <p className="er-empty">None</p>;
  return (
    <ul className="er-mover-list">
      {items.map(mover => {
        const { party, percentage, colour } = mover.row.party;
        let meta: string;
        if (mover.basis === 'seats') {
          meta = mover.row.voteSwing !== undefined
            ? `${formatPp(mover.row.voteSwing)} vote swing · ${formatPercent(percentage)}`
            : `${formatPercent(percentage)} of the vote`;
        } else if (mover.row.seatSwing !== undefined) {
          meta = `${seatDelta(mover.row.seatSwing)} · ${formatPercent(percentage)} of the vote`;
        } else {
          meta = `${formatPercent(percentage)} of the vote`;
        }
        return (
          <li key={party}>
            <div className="er-mover-top">
              <span className="er-mover-party">
                <span className="er-swatch" style={{ backgroundColor: colour }} aria-hidden="true" />
                {party}
              </span>
              <span className={`er-mover-delta ${direction === 'gain' ? 'er-up' : 'er-down'}`}>
                {mover.basis === 'seats' ? seatDelta(mover.delta) : formatPp(mover.delta)}
              </span>
            </div>
            <span className="er-mover-meta">{meta}</span>
          </li>
        );
      })}
    </ul>
  );
}

function coalitionLabel(parties: ArchivedParty[]): string {
  return parties.map(party => party.party).join(' + ');
}

function majorityCardCopy(majority: MajorityAnalysis, election: ArchivedElection, rounds: PresidentialRoundView[]): string {
  if (majority.hasSeats) {
    if (majority.majorityParty) {
      return `${majority.majorityParty.party} already commands a majority with ${formatCount(majority.majorityParty.seats ?? 0)} of ${formatCount(majority.totalSeats)} seats. The threshold is ${formatCount(majority.majority)}.`;
    }
    const leader = majority.leading;
    if (!leader) return `No party reaches the ${formatCount(majority.majority)} seats needed for a majority.`;
    return `No party has a majority. ${leader.party} leads with ${formatCount(leader.seats ?? 0)} seats, but ${formatCount(majority.majority)} are needed in the ${formatCount(majority.totalSeats)}-seat chamber.`;
  }

  if (election.presidential && rounds.length) {
    const finalRound = rounds[rounds.length - 1];
    const winner = finalRound.results.find(row => row.candidateId === finalRound.winnerId) ?? finalRound.results[0];
    if (!winner) return 'No result is recorded for this election.';
    const winnerEv = finalRound.evTotals[String(winner.candidateId)];
    if (finalRound.hasEv && typeof winnerEv === 'number') {
      const unit = finalRound.evUnit === 'state-delegations' ? 'state delegations' : 'electoral votes';
      const threshold = finalRound.evMajority !== undefined ? ` against a threshold of ${formatCount(finalRound.evMajority)}` : '';
      const firstRoundNote = finalRound.round > 1 && rounds[0]
        ? ` The ${rounds[0].shortTitle.toLowerCase()} produced no majority and sent the contest onward.`
        : '';
      const wonThreshold = finalRound.evMajority === undefined || winnerEv >= finalRound.evMajority
        ? `${winner.leader} cleared the threshold with ${formatCount(winnerEv)} ${unit}${threshold}.`
        : `${winner.leader} won ${formatCount(winnerEv)} ${unit}${threshold}.`;
      return `${wonThreshold}${firstRoundNote}`;
    }
    if (finalRound.round > 1 && rounds[0]) {
      return `No candidate won a majority in the ${rounds[0].shortTitle.toLowerCase()}; the contest went to the ${finalRound.shortTitle.toLowerCase()}. ${winner.leader} finished with ${formatPercent(winner.percentage)}.`;
    }
    const majorityStatus = winner.percentage > 50 + 1e-9
      ? 'more than half the vote'
      : 'a plurality of the vote, below the 50% majority mark';
    return `${winner.leader} won ${formatPercent(winner.percentage)}, ${majorityStatus}.`;
  }

  const leader = majority.voteLeader;
  if (!leader) return 'No result is recorded for this election.';
  const majorityText = leader.percentage > 50 + 1e-9
    ? 'above the 50% majority mark'
    : 'below the 50% majority mark';
  return `${leader.party} topped the poll with ${formatPercent(leader.percentage)} of the vote, ${majorityText}.`;
}

function roundBadge(
  round: PresidentialRoundView,
  row: PresidentialResultRow,
  index: number,
  system: ReturnType<typeof resolvePresidentialSystem>,
): string | undefined {
  if (round.isFinal) {
    if (row.candidateId === round.winnerId) return 'Elected';
    if (index === 1 && round.results.length > 1) return 'Runner-up';
    return undefined;
  }
  if (round.finalistIds?.includes(row.candidateId)) {
    return system === 'plurality-spread' ? 'Advances' : 'Runoff';
  }
  return undefined;
}

export default function ElectionReport({ election, previous, records }: ElectionReportProps) {
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const isPresidential = !!election.presidential;
  const system = resolvePresidentialSystem(election.presidential);
  const rounds = isPresidential && election.presidential
    ? buildPresidentialRounds(election.presidential)
    : [];
  const firstRound = rounds[0];
  const finalRound = rounds[rounds.length - 1];
  const rows = compareParties(election.parties, previous?.parties);
  const turnout = buildTurnout(election, previous);
  const majority = buildMajorityAnalysis(election);
  const movers = biggestMovers(rows);
  const regional = buildRegionalSummary(election);
  const closest = buildClosestContests(election, regional).slice(0, 8);
  const transfers = topVoterTransfers(election.transfers, 6);
  const presidentialFlows = isPresidential && transfers.length === 0
    ? buildPresidentialFlows(election, 5)
    : [];
  const headline = buildReportHeadline(election, rows, majority, rounds);
  const recordList = (records ?? []).map(record => record.trim()).filter(Boolean);
  const countryName = displayCountryName(election.country);
  const firstRoundById = new Map((firstRound?.results ?? []).map(row => [row.candidateId, row]));
  const partyColours = new Map(election.parties.map(party => [party.party, party.colour]));

  const showSeats = election.parties.some(party => typeof party.seats === 'number' && Number.isFinite(party.seats))
    || (election.totalSeats ?? 0) > 0;
  const showSeatChange = showSeats && !!previous;
  const showStatesWon = rounds.some(round => Object.keys(round.statesWon).length > 0);
  const totalVotesRaw = election.parties.reduce((sum, party) => sum + (Number.isFinite(party.votes) ? party.votes : 0), 0);
  const totalPercentage = election.parties.reduce(
    (sum, party) => sum + (Number.isFinite(party.percentage) ? party.percentage : 0),
    0,
  );
  const totalSeatSum = election.parties.reduce(
    (sum, party) => sum + (typeof party.seats === 'number' && Number.isFinite(party.seats) ? party.seats : 0),
    0,
  );
  const totalSeatsDisplay = majority.hasSeats ? majority.totalSeats : totalSeatSum;

  const finalWinner = finalRound
    ? finalRound.results.find(row => row.candidateId === finalRound.winnerId) ?? finalRound.results[0]
    : undefined;
  const finalWinnerEv = finalRound && finalWinner ? finalRound.evTotals[String(finalWinner.candidateId)] : undefined;
  const summaryKicker = isPresidential
    ? presidentialSystemLabel(system)
    : modeLabel(election.mode);

  let fourthStat: { label: string; value: string; sub: string };
  if (isPresidential && finalRound?.hasEv && finalWinner && typeof finalWinnerEv === 'number') {
    const unit = finalRound.evUnit === 'state-delegations' ? 'delegations' : 'EV';
    const totalUnits = finalRound.evTotalUnits ?? (Object.values(finalRound.evTotals).reduce((sum, value) => sum + value, 0));
    const threshold = finalRound.evMajority !== undefined ? ` · ${formatCount(finalRound.evMajority)} to win` : '';
    fourthStat = {
      label: finalRound.evUnit === 'state-delegations' ? 'State delegations' : 'Electoral votes',
      value: formatCount(finalWinnerEv),
      sub: `of ${formatCount(totalUnits)} ${unit}${threshold}`,
    };
  } else if (majority.hasSeats) {
    fourthStat = {
      label: 'Chamber',
      value: formatCount(majority.totalSeats),
      sub: `${formatCount(majority.majority)} seats for a majority`,
    };
  } else {
    fourthStat = {
      label: 'Parties',
      value: formatCount(election.parties.length),
      sub: 'in the recorded result',
    };
  }

  const hasMoverCard = !!previous;
  const hasMajorityCard = true;
  const showClosestCard = closest.length > 0;
  const showFlowsCard = transfers.length > 0 || presidentialFlows.length > 0;
  const maxPresidentialFlow = presidentialFlows.reduce((max, flow) => Math.max(max, flow.count), 1);

  return (
    <article className="er-report" aria-labelledby={`${uid}-headline`}>
      <div className="er-paper">
        <p className="er-nameplate">The Election Report</p>

        <header className="er-hero">
          <div className="er-hero-main">
            <p className="er-kicker">
              <span>{countryName}</span>
              <span aria-hidden="true">·</span>
              <span>{summaryKicker}</span>
              <span aria-hidden="true">·</span>
              <span>Term {election.term} · Week {election.week}</span>
              {election.early && <span className="er-flag">Early election</span>}
            </p>
            <h2 id={`${uid}-headline`} className="er-headline">{headline.title}</h2>
            <p className="er-standfirst">{headline.standfirst}</p>
          </div>

          {headline.winner && (
            <aside className="er-winner" aria-label="Result at a glance">
              <p className="er-winner-label">Result at a glance</p>
              <p className="er-winner-party">
                <span className="er-swatch" style={{ backgroundColor: headline.winner.colour }} aria-hidden="true" />
                {headline.winner.party}
              </p>
              <p className="er-winner-leader">{headline.winner.leader}</p>
              <p className="er-winner-stat">{headline.winner.stat}</p>
              <p className="er-winner-stat-label">{headline.winner.statLabel}</p>
              {headline.winner.note && <p className="er-winner-note">{headline.winner.note}</p>}
            </aside>
          )}
        </header>

        <dl className="er-stats" aria-label="Election totals">
          <div className="er-stat">
            <dt>Turnout</dt>
            <dd>
              <span className="er-stat-value">{formatPercent(turnout.turnout)}</span>
              <span className="er-stat-sub">
                {turnout.turnoutSwing !== undefined
                  ? (
                    <>
                      <span className={trendClass(turnout.turnoutSwing)}>{formatPp(turnout.turnoutSwing)}</span>
                      {turnout.previousTurnout !== undefined ? ` vs ${formatPercent(turnout.previousTurnout)}` : ' vs previous'}
                    </>
                  )
                  : 'of eligible voters'}
              </span>
            </dd>
          </div>
          <div className="er-stat">
            <dt>Votes cast</dt>
            <dd>
              <span className="er-stat-value">{turnout.votesCastDisplay}</span>
              <span className="er-stat-sub">of {turnout.eligibleDisplay} eligible</span>
            </dd>
          </div>
          <div className="er-stat">
            <dt>Eligible voters</dt>
            <dd>
              <span className="er-stat-value">{turnout.eligibleDisplay}</span>
              <span className="er-stat-sub">{formatCount(election.parties.length)} parties listed</span>
            </dd>
          </div>
          <div className="er-stat">
            <dt>{fourthStat.label}</dt>
            <dd>
              <span className="er-stat-value">{fourthStat.value}</span>
              <span className="er-stat-sub">{fourthStat.sub}</span>
            </dd>
          </div>
        </dl>

        {isPresidential && rounds.length > 0 && (
          <section className="er-presidential" aria-labelledby={`${uid}-presidential`}>
            <div className="er-section-head">
              <div>
                <p className="er-eyebrow">Presidential count</p>
                <h3 id={`${uid}-presidential`} className="er-section-title">Round-by-round comparison</h3>
              </div>
              <p className="er-section-note">
                {rounds.length === 1 ? 'Decided in a single national count' : `${rounds.length} rounds compared with the first round`}
              </p>
            </div>

            <div className="er-rounds">
              {rounds.map(round => {
                const roundShareTotal = round.results.reduce(
                  (sum, row) => sum + (Number.isFinite(row.percentage) ? row.percentage : 0),
                  0,
                );
                const roundEvTotal = round.evTotalUnits
                  ?? Object.values(round.evTotals).reduce((sum, value) => sum + value, 0);
                const roundStatesTotal = Object.values(round.statesWon).reduce((sum, value) => sum + value, 0);
                return (
                  <article key={round.round} className="er-round" aria-labelledby={`${uid}-round-${round.round}`}>
                    <header className="er-round-head">
                      <div>
                        <span className="er-round-number">Round {round.round}</span>
                        <h4 id={`${uid}-round-${round.round}`} className="er-round-title">{round.title}</h4>
                      </div>
                      <p className="er-round-note">{presidentialRoundNote(round, system)}</p>
                    </header>

                    <div
                      className="er-table-scroll"
                      tabIndex={0}
                      role="region"
                      aria-label={`${round.title} results table`}
                    >
                      <table className="er-table">
                        <caption className="er-sr-only">
                          {countryName} {round.title.toLowerCase()} presidential results
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">Candidate</th>
                            <th scope="col">Party</th>
                            <th scope="col" className="er-num">Votes</th>
                            <th scope="col" className="er-num">Share</th>
                            {round.hasEv && (
                              <th scope="col" className="er-num">
                                {round.evUnit === 'state-delegations' ? 'Delegations' : 'EV'}
                              </th>
                            )}
                            {showStatesWon && <th scope="col" className="er-num">States</th>}
                            {round.round > 1 && <th scope="col" className="er-num">vs round 1</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {round.results.map((row, index) => {
                            const first = firstRoundById.get(row.candidateId);
                            const delta = round.round > 1 && first ? row.percentage - first.percentage : undefined;
                            const badge = roundBadge(round, row, index, system);
                            const ev = round.evTotals[String(row.candidateId)];
                            const statesCount = round.statesWon[String(row.candidateId)] ?? row.statesWon;
                            return (
                              <tr key={row.candidateId}>
                                <th scope="row">
                                  <span className="er-party-cell">
                                    <span className="er-swatch" style={{ backgroundColor: row.colour }} aria-hidden="true" />
                                    <span>
                                      <span className="er-party-name">
                                        {row.leader}
                                        {badge && (
                                          <span className={`er-badge ${badge === 'Elected' ? 'is-winner' : ''}`}>
                                            {badge}
                                          </span>
                                        )}
                                        {row.isPlayer && <span className="er-badge is-player">You</span>}
                                      </span>
                                      <span className="er-party-leader">Candidate</span>
                                    </span>
                                  </span>
                                </th>
                                <td>{row.party}</td>
                                <td className="er-num">{formatVoteCount(row.votes, election.scale)}</td>
                                <td className="er-num er-strong">{formatPercent(row.percentage)}</td>
                                {round.hasEv && (
                                  <td className="er-num">
                                    {typeof ev === 'number'
                                      ? formatCount(ev)
                                      : typeof row.electoralVotes === 'number'
                                        ? formatCount(row.electoralVotes)
                                        : '—'}
                                  </td>
                                )}
                                {showStatesWon && (
                                  <td className="er-num">
                                    {typeof statesCount === 'number' ? formatCount(statesCount) : '—'}
                                  </td>
                                )}
                                {round.round > 1 && (
                                  <td className={`er-num ${trendClass(delta)}`}>
                                    {delta !== undefined ? formatPp(delta) : '—'}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={2}>Total</th>
                            <td className="er-num">{formatVoteCount(round.totalVotes, election.scale)}</td>
                            <td className="er-num">{formatPercent(roundShareTotal)}</td>
                            {round.hasEv && (
                              <td className="er-num">{roundEvTotal > 0 ? formatCount(roundEvTotal) : '—'}</td>
                            )}
                            {showStatesWon && (
                              <td className="er-num">{roundStatesTotal > 0 ? formatCount(roundStatesTotal) : '—'}</td>
                            )}
                            {round.round > 1 && <td />}
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <div className="er-columns">
          <section className="er-card" aria-labelledby={`${uid}-result`}>
            <div className="er-section-head">
              <div>
                <p className="er-eyebrow">The count</p>
                <h3 id={`${uid}-result`} className="er-section-title">
                  {isPresidential ? 'First-round result' : 'National result'}
                </h3>
              </div>
            </div>
            <p className="er-card-sub">
              {previous
                ? `Comparable swings are measured against term ${previous.term}. New entrants have no prior baseline.`
                : 'No previous election was supplied for a comparable swing analysis.'}
            </p>

            <div
              className="er-table-scroll"
              tabIndex={0}
              role="region"
              aria-label={isPresidential ? 'First-round national result table' : 'National result table'}
            >
              <table className="er-table">
                <caption className="er-sr-only">
                  {isPresidential ? 'First-round national result' : 'National result'} by party
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Party</th>
                    <th scope="col" className="er-num">Vote share</th>
                    <th scope="col" className="er-num">Votes</th>
                    {previous && <th scope="col" className="er-num">Swing</th>}
                    {showSeats && <th scope="col" className="er-num">Seats</th>}
                    {showSeatChange && <th scope="col" className="er-num">Seat change</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="er-empty">No party results are recorded.</td>
                    </tr>
                  )}
                  {rows.map(({ party, voteSwing, seatSwing, isNew }) => (
                    <tr key={`${party.id}-${party.party}`} className={previous && isNew ? 'er-new-row' : undefined}>
                      <th scope="row">
                        <span className="er-party-cell">
                          <span className="er-swatch" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                          <span>
                            <span className="er-party-name">
                              {party.party}
                              {party.isPlayer && <span className="er-badge is-player">You</span>}
                            </span>
                            <span className="er-party-leader">{party.leader}</span>
                          </span>
                        </span>
                      </th>
                      <td className="er-num">
                        <span className="er-share">
                          <span className="er-share-value">{formatPercent(party.percentage)}</span>
                          <span className="er-share-track" aria-hidden="true">
                            <span
                              className="er-share-fill"
                              style={{ width: `${clampPercent(party.percentage)}%`, backgroundColor: party.colour }}
                            />
                          </span>
                        </span>
                      </td>
                      <td className="er-num">{formatVoteCount(party.votes, election.scale)}</td>
                      {previous && (
                        <td className={`er-num ${trendClass(voteSwing)}`}>
                          {isNew ? <span className="er-badge is-new">New</span> : formatPp(voteSwing)}
                        </td>
                      )}
                      {showSeats && (
                        <td className="er-num er-strong">
                          {typeof party.seats === 'number' && Number.isFinite(party.seats)
                            ? formatCount(party.seats)
                            : '—'}
                        </td>
                      )}
                      {showSeatChange && (
                        <td className={`er-num ${trendClass(seatSwing, 0.5)}`}>
                          {seatSwing !== undefined ? formatSignedInt(seatSwing) : '—'}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                {rows.length > 0 && (
                  <tfoot>
                    <tr>
                      <th scope="row">Total</th>
                      <td className="er-num">{formatPercent(totalPercentage)}</td>
                      <td className="er-num">{formatVoteCount(totalVotesRaw, election.scale)}</td>
                      {previous && <td className="er-num">—</td>}
                      {showSeats && <td className="er-num">{formatCount(totalSeatsDisplay)}</td>}
                      {showSeatChange && <td className="er-num">—</td>}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>

          <div className="er-stack">
            {hasMoverCard && (
              <section className="er-card" aria-labelledby={`${uid}-movers`}>
                <h3 id={`${uid}-movers`} className="er-card-title">
                  Biggest {movers.basis === 'seats' && (movers.gains.length || movers.losses.length) ? 'seat ' : 'vote '}gains &amp; losses
                </h3>
                <p className="er-card-sub">Change since term {previous?.term}</p>
                {movers.gains.length || movers.losses.length ? (
                  <div className="er-movers">
                    <div>
                      <h4 className="er-minihead">Gains</h4>
                      {moverItems(movers.gains, 'gain')}
                    </div>
                    <div>
                      <h4 className="er-minihead">Losses</h4>
                      {moverItems(movers.losses, 'loss')}
                    </div>
                  </div>
                ) : (
                  <p className="er-empty">No comparable swings were recorded.</p>
                )}
              </section>
            )}

            {hasMajorityCard && (
              <section className="er-card" aria-labelledby={`${uid}-majority`}>
                <h3 id={`${uid}-majority`} className="er-card-title">Majority possibilities</h3>
                <p className="er-card-sub">
                  {majority.hasSeats
                    ? `${formatCount(majority.totalSeats)} seats in the chamber`
                    : isPresidential
                      ? 'How the winning threshold was met'
                      : 'Share of the national vote'}
                </p>
                <p className="er-majority-lead">{majorityCardCopy(majority, election, rounds)}</p>
                {majority.hasSeats && majority.coalitions.length > 0 && (
                  <>
                    <h4 className="er-minihead er-coalition-heading">Minimum winning combinations</h4>
                    <ul className="er-coalitions">
                      {majority.coalitions.map(option => (
                        <li key={coalitionLabel(option.parties)} className="er-coalition">
                          <span className="er-coalition-names">
                            {option.parties.map((party, index) => (
                              <Fragment key={party.party}>
                                {index > 0 && <span className="er-sr-only"> plus </span>}
                                {index > 0 && <span className="er-coalition-sep" aria-hidden="true">+</span>}
                                <span className="er-mover-party">
                                  <span className="er-swatch" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                                  {party.party}
                                </span>
                              </Fragment>
                            ))}
                          </span>
                          <span className="er-seats">
                            {formatCount(option.seats)} seats
                            <span className="er-seats-sub">+{formatCount(option.surplus)} above threshold</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}

            {recordList.length > 0 && (
              <section className="er-card" aria-labelledby={`${uid}-records`}>
                <h3 id={`${uid}-records`} className="er-card-title">Records broken</h3>
                <p className="er-card-sub">Marks set by this election</p>
                <ul className="er-records">
                  {recordList.map((record, index) => (
                    <li key={`${record}-${index}`} className="er-record">
                      <span className="er-record-mark" aria-hidden="true">★</span>
                      <span>{record}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>

        {(showClosestCard || showFlowsCard) && (
          <div className="er-grid">
            {showClosestCard && (
              <section className="er-card" aria-labelledby={`${uid}-closest`}>
                <h3 id={`${uid}-closest`} className="er-card-title">Closest contests</h3>
                <p className="er-card-sub">Tightest finishes in the recorded count</p>
                <ol className="er-ranked">
                  {closest.map((contest, index) => (
                    <li key={`${contest.name}-${index}`} className="er-ranked-item">
                      <span className="er-rank" aria-hidden="true">{index + 1}</span>
                      <span>
                        <span className="er-ranked-title">{contest.name}</span>
                        <span className="er-ranked-sub">{contest.winner} ahead of {contest.runnerUp}</span>
                      </span>
                      <span className="er-margin">{contest.margin.toFixed(1)} pts</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {showFlowsCard && (
              <section className="er-card" aria-labelledby={`${uid}-flows`}>
                <h3 id={`${uid}-flows`} className="er-card-title">
                  {transfers.length > 0 ? 'Voter transfers' : 'Voter movement between rounds'}
                </h3>
                <p className="er-card-sub">
                  {transfers.length > 0
                    ? 'Largest flows from the opening poll to the result'
                    : 'Where voters moved in the later round'}
                </p>
                <ul className="er-flows">
                  {transfers.map((transfer, index) => {
                    const fromColour = partyColours.get(transfer.from);
                    const toColour = partyColours.get(transfer.to);
                    const share = clampPercent(transfer.percentage);
                    return (
                      <li key={`${transfer.from}-${transfer.to}-${index}`}>
                        <div className="er-flow-head">
                          <span className="er-flow-names">
                            {fromColour && <span className="er-swatch" style={{ backgroundColor: fromColour }} aria-hidden="true" />}
                            <span>{transfer.from}</span>
                            <span className="er-sr-only"> to </span>
                            <span className="er-flow-arrow" aria-hidden="true">→</span>
                            {toColour && <span className="er-swatch" style={{ backgroundColor: toColour }} aria-hidden="true" />}
                            <span>{transfer.to}</span>
                          </span>
                          <span className="er-flow-count">{formatVoteCount(transfer.count, election.scale)}</span>
                        </div>
                        <p className="er-flow-meta">
                          {formatPercent(transfer.percentage)} of {transfer.from} voters
                        </p>
                        <span className="er-flow-track" aria-hidden="true">
                          <span
                            className="er-flow-fill"
                            style={{ width: `${share}%`, backgroundColor: toColour ?? 'var(--er-accent)' }}
                          />
                        </span>
                      </li>
                    );
                  })}
                  {transfers.length === 0 && presidentialFlows.map((flow, index) => (
                    <li key={`${flow.from}-${flow.to}-${index}`}>
                      <div className="er-flow-head">
                        <span className="er-flow-names">
                          {flow.fromColour && <span className="er-swatch" style={{ backgroundColor: flow.fromColour }} aria-hidden="true" />}
                          <span>{flow.from}</span>
                          <span className="er-sr-only"> to </span>
                          <span className="er-flow-arrow" aria-hidden="true">→</span>
                          {flow.toColour && <span className="er-swatch" style={{ backgroundColor: flow.toColour }} aria-hidden="true" />}
                          <span>{flow.to}</span>
                        </span>
                        <span className="er-flow-count">{formatVoteCount(flow.count, election.scale)}</span>
                      </div>
                      <p className="er-flow-meta">voters moving between these candidates</p>
                      <span className="er-flow-track" aria-hidden="true">
                        <span
                          className="er-flow-fill"
                          style={{
                            width: `${clampPercent((flow.count / maxPresidentialFlow) * 100)}%`,
                            backgroundColor: flow.toColour ?? 'var(--er-accent)',
                          }}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {regional && (
          <section className="er-section" aria-labelledby={`${uid}-regions`}>
            <div className="er-section-head">
              <div>
                <p className="er-eyebrow">Where the map shifted</p>
                <h3 id={`${uid}-regions`} className="er-section-title">Regional strengths</h3>
              </div>
            </div>
            <div className="er-card">
              {regional.partyStrengths.length > 0 && (
                <div className="er-strengths">
                  {regional.partyStrengths.slice(0, 6).map(strength => (
                    <div key={strength.party} className="er-strength">
                      {strength.colour && (
                        <span className="er-swatch" style={{ backgroundColor: strength.colour }} aria-hidden="true" />
                      )}
                      <span className="er-strength-body">
                        <span className="er-strength-party">{strength.party}</span>
                        <span className="er-strength-detail">
                          Led {formatCount(strength.regionsWon)} {strength.regionsWon === 1 ? 'region' : 'regions'}
                          {' '}· best in {strength.bestRegion} ({formatPercent(strength.bestShare)})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div
                className="er-table-scroll er-region-scroll"
                tabIndex={0}
                role="region"
                aria-label="Regional strengths table"
              >
                <table className="er-table er-region-table">
                  <caption className="er-sr-only">Leading party or candidate in each region</caption>
                  <thead>
                    <tr>
                      <th scope="col">Region</th>
                      <th scope="col">Leader</th>
                      <th scope="col" className="er-num">Share</th>
                      <th scope="col" className="er-num">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {regional.regions.map((region, index) => (
                      <tr key={`${region.name}-${index}`}>
                        <th scope="row">{region.name}</th>
                        <td>
                          <span className="er-region-leader">
                            {region.colour && (
                              <span className="er-swatch" style={{ backgroundColor: region.colour }} aria-hidden="true" />
                            )}
                            {region.leader}
                          </span>
                          {region.runnerUp && region.runnerUpShare !== undefined && (
                            <span className="er-region-sub">
                              Runner-up: {region.runnerUp} {formatPercent(region.runnerUpShare)}
                            </span>
                          )}
                        </td>
                        <td className="er-num er-strong">{formatPercent(region.share)}</td>
                        <td className="er-num">
                          {region.margin !== undefined ? `${region.margin.toFixed(1)} pts` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
