import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { allocationMethodLabel } from '@/lib/electoralSystems';
import { formatVotes } from '@/lib/gameEngine';
import { quotientThresholdLabel, thresholdPercentLabel } from '@/lib/districts';
import {
  clamp,
  leadStatText,
  prettifyBloc,
  type AtlasAggregateUnit,
  type AtlasDistrictUnit,
  type AtlasModel,
  type AtlasTab,
  type AtlasUnit,
} from '@/lib/resultsAtlas';

const BACK_LABELS: Record<AtlasTab, string> = {
  map: 'Back to map',
  results: 'Back to results',
  coalition: 'Back to coalition',
  blocs: 'Back to voter blocs',
  places: 'Back to seats',
};

interface AtlasDetailPanelProps {
  model: AtlasModel;
  unit: AtlasUnit;
  activeTab: AtlasTab;
  focusHeadingToken: number;
  onClose: () => void;
}

export type AtlasDetailTense = 'final' | 'projected';

export function DistrictDetailBody({
  model,
  unit,
  tense = 'final',
}: {
  model: AtlasModel;
  unit: AtlasDistrictUnit;
  tense?: AtlasDetailTense;
}) {
  const { partyMap, isFptp, mixedMember } = model;
  const isProjected = tense === 'projected';
  const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
  const secondVote = model.config.mixedMember?.voteLabels?.second ?? 'second vote';
  const electorateWord = model.unitWords.district.one;
  const winner = unit.winnerId ? partyMap.get(unit.winnerId) : undefined;
  const firstVoteWinner = unit.firstVoteWinnerId ? partyMap.get(unit.firstVoteWinnerId) : undefined;
  const runnerUp = unit.runnerUpId ? partyMap.get(unit.runnerUpId) : undefined;
  const holderPartyName = model.previousElection?.districtHolders?.[unit.id];
  const holderParty = holderPartyName
    ? model.parties.find(party => party.party === holderPartyName)
    : undefined;
  const winnerSeats = unit.winnerSeats > 0 ? unit.winnerSeats : 1;
  const multiSeatWin = winnerSeats > 1;
  const isSntv = unit.method === 'sntv';
  const blockPr = model.isBlockVote && unit.method === 'pr';
  const seatedWinnerIds = unit.winnerIds
    .filter(id => (unit.winnerSeatCounts[id] ?? 0) > 0)
    .sort((a, b) => (unit.winnerSeatCounts[b] ?? 0) - (unit.winnerSeatCounts[a] ?? 0)
      || (unit.shares[b] ?? 0) - (unit.shares[a] ?? 0) || Number(a) - Number(b));
  const blockSub = model.isBlockVote && !unit.kind
    ? blockPr
      ? `${unit.seatsAtStake} ${unit.seatsAtStake === 1 ? 'seat' : 'seats'} · proportional (D’Hondt)`
      : `${unit.seatsAtStake} ${unit.seatsAtStake === 1 ? 'seat' : 'seats'} · winner takes all`
    : '';
  const sub = [
    unit.kind ?? blockSub,
    unit.nation,
    unit.region && unit.region !== unit.nation ? unit.region : '',
    model.isParallelMixed && unit.groupName
      ? (model.prNationalList ? unit.groupName : `${model.prRegionNoun}: ${unit.groupName}`)
      : '',
    !isFptp && !model.isParallelMixed && !mixedMember && unit.groupName && unit.groupName !== unit.name
      ? model.nationalList ? `${unit.groupName} national list` : `${unit.groupName} region`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const firstVoteMode = (isFptp && !blockPr) || mixedMember;
  const squeezedNames = firstVoteMode
    ? unit.squeezed.map(id => partyMap.get(String(id))?.party).filter((x): x is string => !!x)
    : [];
  const raceNames = firstVoteMode
    ? unit.race.map(id => partyMap.get(String(id))?.party).filter((x): x is string => !!x)
    : [];

  const winnerShare = unit.leaderId ? unit.shares[unit.leaderId] ?? 0 : 0;
  const topBlocs = Object.entries(unit.blocs)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  const prSeatsSorted = (!isFptp || model.isParallelMixed) && unit.groupSeats
    ? Object.entries(unit.groupSeats)
        .filter(([, seats]) => seats > 0)
        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    : [];
  const prTotalSeats = prSeatsSorted.reduce((sum, [, seats]) => sum + seats, 0);
  const nationalListSorted = model.isCompensatoryPr
    ? Object.entries(model.result.nationalListSeatsByParty ?? {})
        .filter(([, seats]) => seats > 0)
        .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    : [];
  const nationalListTotal = nationalListSorted.reduce((sum, [, seats]) => sum + seats, 0);
  const nationalSeatLeader = model.nationalList && prSeatsSorted.length > 0
    ? partyMap.get(prSeatsSorted[0][0])
    : undefined;
  const prHeadline = model.nationalList
    ? nationalSeatLeader ?? winner
    : model.isParallelMixed && prSeatsSorted.length > 0
      ? partyMap.get(prSeatsSorted[0][0])
      : winner;
  const prGroup = unit.groupId ? model.config.groups.find(group => group.id === unit.groupId) : undefined;
  const prMethod = allocationMethodLabel(prGroup?.allocation, prGroup?.firstDivisor);
  const prThreshold = prGroup?.threshold;
  const prQuotientThreshold = prGroup?.quotientThreshold;
  const parallelRules = model.isParallelMixed ? model.config.parallelMixed : undefined;
  const nationalPrPool = parallelRules?.nationalPr === true;
  const prRuleNote = [
    parallelRules?.thresholdPercent !== undefined ? `${thresholdPercentLabel(parallelRules.thresholdPercent)} national threshold` : '',
    parallelRules?.maxOverrepresentationPoints !== undefined ? `${parallelRules.maxOverrepresentationPoints}-point overrepresentation cap` : '',
    parallelRules?.maxTotalSeats !== undefined ? `${parallelRules.maxTotalSeats}-seat ceiling` : '',
  ].filter(Boolean).join(' · ');
  const parallelPrNote = model.isParallelMixed && prTotalSeats > 0 ? (
    <p className="atlas-dc-note">
      {nationalPrPool
        ? `${model.prRegionNoun} (${unit.groupName ?? unit.region}): ${prTotalSeats} party-list ${prTotalSeats === 1 ? 'seat' : 'seats'} from the national PR pool, distributed across the circumscriptions by party votes (${prMethod}${prRuleNote ? `; ${prRuleNote}` : ''}).${prHeadline ? ` ${prHeadline.party}${prHeadline.isPlayer ? ' (your party)' : ''} leads this circumscription.` : ''}`
        : `${model.prNationalList ? 'Nationwide party-list' : `Separate ${model.prRegionNoun} (${unit.groupName ?? unit.region})`}: ${prTotalSeats} party-list ${prTotalSeats === 1 ? 'seat' : 'seats'} allocated by ${prMethod}
      ${prThreshold !== undefined
        ? `, with a ${thresholdPercentLabel(prThreshold)} threshold of valid votes (below-threshold lists win no seats)`
        : prQuotientThreshold !== undefined
          ? `, with a ${quotientThresholdLabel(prQuotientThreshold.percent)} threshold (below-threshold lists win no seats)`
          : ''}.
      ${prHeadline ? `${prHeadline.party}${prHeadline.isPlayer ? ' (your party)' : ''} leads the party-list seats.` : ''}`}
    </p>
  ) : null;
  const sntvNote = isSntv ? (
    <p className="atlas-dc-note">
      Single non-transferable vote: each voter casts one vote; the top {unit.seatsAtStake} candidates win one seat each.
      {unit.kind?.includes('indigenous') ? ' Nationwide indigenous constituency; the inset uses Taiwan’s national outline as a locator, not a district boundary.' : ''}
    </p>
  ) : null;
  const combinedLocalPr = !isFptp && !mixedMember && !model.isParallelMixed && !model.isCompensatoryPr && !model.nationalList && !isSntv;
  const combinedPrRows = combinedLocalPr && unit.groupSeats
    ? [...new Set([...unit.order, ...Object.keys(unit.groupSeats).filter(id => (unit.groupSeats?.[id] ?? 0) > 0)])]
        .flatMap(id => {
          const party = partyMap.get(id);
          if (!party) return [];
          return [{
            id,
            party,
            share: unit.shares[id] ?? 0,
            seats: unit.groupSeats?.[id] ?? 0,
          }];
        })
        .sort((a, b) => b.seats - a.seats || b.share - a.share || Number(a.id) - Number(b.id))
    : [];
  const combinedPrList = combinedLocalPr && !isProjected && combinedPrRows.length > 0 ? (
    <>
      <h3 className="atlas-dc-list-title">
        Seats and local votes in this {model.unitWords.district.one}
      </h3>
      <ul className="atlas-dc-votes">
        {combinedPrRows.map(({ id, party, share, seats }) => (
          <li key={id} className="atlas-vote">
            <span className="atlas-vote-name">
              <i style={{ backgroundColor: party.colour }} aria-hidden="true" />
              <span>
                {party.party}
                {party.isPlayer ? ' · You' : ''}
              </span>
            </span>
            <span className="atlas-vote-pct">
              {share.toFixed(1)}%
              {seats > 0 && <small>· {seats} {seats === 1 ? 'seat' : 'seats'}</small>}
            </span>
            <span className="atlas-vote-bar" aria-hidden="true">
              <i style={{ width: `${clamp(share, 0, 100)}%`, backgroundColor: party.colour }} />
            </span>
          </li>
        ))}
      </ul>
    </>
  ) : null;
  const prSeatList = prSeatsSorted.length > 0 ? (
    <>
      <h3 className="atlas-dc-list-title">
        {model.nationalList
          ? isProjected ? 'Projected seats nationally' : 'Seats won nationally'
          : model.isParallelMixed
            ? `${isProjected ? 'Projected' : 'Elected'} ${model.prNationalList ? 'national party-list' : model.prRegionNoun} seats${model.prNationalList ? '' : ' (party-list)'}`
            : model.isCompensatoryPr
              ? isProjected ? 'Projected regional list seats' : 'Regional list seats'
              : isProjected ? 'Projected seats' : 'Seats'}
      </h3>
      <ul className="atlas-dc-votes">
        {prSeatsSorted.map(([id, seats]) => {
          const p = partyMap.get(id);
          if (!p) return null;
          return (
            <li key={id} className="atlas-vote">
              <span className="atlas-vote-name">
                <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                <span>
                  {p.party}
                  {p.isPlayer ? ' · You' : ''}
                </span>
              </span>
              <span className="atlas-vote-pct">
                {seats} {seats === 1 ? 'seat' : 'seats'}
              </span>
              <span className="atlas-vote-bar" aria-hidden="true">
                <i style={{ width: `${clamp((seats / prTotalSeats) * 100, 0, 100)}%`, backgroundColor: p.colour }} />
              </span>
            </li>
          );
        })}
      </ul>
    </>
  ) : null;

  const adjustedRows = firstVoteMode
    ? unit.order.flatMap(id => {
        const party = partyMap.get(id);
        if (!party) return [];
        const share = unit.shares[id] ?? 0;
        const raw = unit.rawShares[id];
        if (raw === undefined || Math.abs(raw - share) < 0.05) return [];
        return [{ id, party, raw, share }];
      })
    : [];
  const hasAdvancedStats = firstVoteMode && (squeezedNames.length > 0 || raceNames.length > 0 || adjustedRows.length > 0);

  return (
    <>
      {sub && <p className="atlas-dc-sub">{sub}</p>}
      {unit.hasResult && !isProjected && (
        <p className="atlas-dc-note">
          {formatVotes(unit.totalVotes, model.scale)} votes counted locally
          {unit.rawTotalVotes > 0 && Math.abs(unit.rawTotalVotes - unit.totalVotes) > 0.5
            ? ` · ${formatVotes(unit.rawTotalVotes, model.scale)} first-choice votes before tactical squeeze`
            : ''}
        </p>
      )}

      {!unit.hasResult ? (
        <p className="atlas-dc-result">No result recorded for this {model.unitWords.district.one}.</p>
      ) : mixedMember && firstVoteWinner ? (
        <>
          <p className="atlas-dc-result">
            <i className="atlas-dc-dot" style={{ backgroundColor: (winner ?? firstVoteWinner).colour }} aria-hidden="true" />
            {winner ? (
              isProjected
                ? `${winner.party} leads the ${firstVote} and would take this ${electorateWord} seat.`
                : `${winner.party} wins this ${electorateWord} and takes the seat.`
            ) : (
              isProjected
                ? `${firstVoteWinner.party} leads the ${firstVote}, but the ${electorateWord} would have no seated MP: the party's ${secondVote} entitlement is already used.`
                : `${firstVoteWinner.party} wins the ${firstVote} in this ${electorateWord}, but no MP is seated: the party's ${secondVote} entitlement is already used.`
            )}
            {(winner ?? firstVoteWinner).isPlayer && (
              <>
                {' '}
                <span className="atlas-you">Your party</span>
              </>
            )}
          </p>
          {!isProjected && (
            <div className="atlas-dc-stats">
              <div className="atlas-dc-stat">
                <b>{winnerShare.toFixed(1)}%</b>
                <span>{isProjected ? `projected ${firstVote} share` : `winning ${firstVote} share`}</span>
              </div>
              <div className="atlas-dc-stat">
                <b>+{leadStatText(unit.lead)}</b>
                <span>{runnerUp ? `pts over ${runnerUp.short}` : 'unopposed'}</span>
              </div>
            </div>
          )}
        </>
      ) : isSntv ? (
        <>
          <p className="atlas-dc-result">
            <i className="atlas-dc-dot" style={{ backgroundColor: winner?.colour ?? '#64748b' }} aria-hidden="true" />
            {seatedWinnerIds.length > 0
              ? (isProjected
                ? `${seatedWinnerIds.length} ${seatedWinnerIds.length === 1 ? 'member' : 'members'} projected elected (one seat each): `
                : `${seatedWinnerIds.length} ${seatedWinnerIds.length === 1 ? 'member' : 'members'} elected (one seat each): `)
              : 'No candidates elected.'}
            {seatedWinnerIds.map((id, index) => {
              const p = partyMap.get(id);
              if (!p) return null;
              return (
                <span key={id}>
                  {index > 0 ? ', ' : ''}
                  {p.party}
                  {p.isPlayer ? ' (your party)' : ''}
                </span>
              );
            })}
          </p>
          {!isProjected && (
            <div className="atlas-dc-stats">
              <div className="atlas-dc-stat">
                <b>{winnerShare.toFixed(1)}%</b>
                <span>{isProjected ? 'projected top vote share' : 'top vote share'}</span>
              </div>
              <div className="atlas-dc-stat">
                <b>+{leadStatText(unit.lead)}</b>
                <span>{runnerUp ? `pts over ${runnerUp.short}` : 'unopposed'}</span>
              </div>
              <div className="atlas-dc-stat">
                <b>{seatedWinnerIds.length} / {unit.seatsAtStake}</b>
                <span>seats filled</span>
              </div>
            </div>
          )}
          {sntvNote}
          {parallelPrNote}
          {model.isParallelMixed && prSeatList}
        </>
      ) : blockPr ? (
        <>
          <p className="atlas-dc-result">
            <i
              className="atlas-dc-dot"
              style={{ backgroundColor: winner?.colour ?? '#64748b' }}
              aria-hidden="true"
            />
            {isProjected ? 'Projected proportional seat split' : 'Proportional seat split'}
            {seatedWinnerIds.length > 0
              ? `: ${seatedWinnerIds.map(id => {
                  const p = partyMap.get(id);
                  const seats = unit.winnerSeatCounts[id] ?? 0;
                  return p ? `${p.party} ${seats}` : '';
                }).filter(Boolean).join(', ')}.`
              : ': no seats awarded.'}
          </p>
          {!isProjected && (
            <div className="atlas-dc-stats">
              <div className="atlas-dc-stat">
                <b>{winnerShare.toFixed(1)}%</b>
                <span>top vote share</span>
              </div>
              <div className="atlas-dc-stat">
                <b>+{leadStatText(unit.lead)}</b>
                <span>{runnerUp ? `pts over ${runnerUp.short}` : 'unopposed'}</span>
              </div>
              <div className="atlas-dc-stat">
                <b>{seatedWinnerIds.length} / {unit.seatsAtStake}</b>
                <span>seats filled</span>
              </div>
            </div>
          )}
          <h3 className="atlas-dc-list-title">{isProjected ? 'Projected seats' : 'Seats'}</h3>
          <ul className="atlas-dc-votes">
            {seatedWinnerIds.map(id => {
              const p = partyMap.get(id);
              if (!p) return null;
              const seats = unit.winnerSeatCounts[id] ?? 0;
              return (
                <li key={id} className="atlas-vote">
                  <span className="atlas-vote-name">
                    <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                    <span>
                      {p.party}
                      {p.isPlayer ? ' · You' : ''}
                    </span>
                  </span>
                  <span className="atlas-vote-pct">
                    {(unit.shares[id] ?? 0).toFixed(1)}%
                    <small> · {seats} {seats === 1 ? 'seat' : 'seats'}</small>
                  </span>
                  <span className="atlas-vote-bar" aria-hidden="true">
                    <i style={{ width: `${clamp(unit.shares[id] ?? 0, 0, 100)}%`, backgroundColor: p.colour }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : isFptp && winner ? (
        <>
          <p className="atlas-dc-result">
            <i
              className="atlas-dc-dot"
              style={{ backgroundColor: isProjected && holderPartyName ? holderParty?.colour ?? '#64748b' : winner.colour }}
              aria-hidden="true"
            />
            {isProjected
              ? holderPartyName
                ? `${holderPartyName} currently holds ${multiSeatWin ? 'these seats' : 'this seat'}.`
                : multiSeatWin
                  ? `${winner.party} currently leads and would take all ${winnerSeats} seats.`
                  : `${winner.party} currently leads this seat.`
              : multiSeatWin
                ? `${winner.party} wins all ${winnerSeats} seats${unit.kind?.includes('GRC') ? ' in this GRC' : ''}.`
                : `${winner.party} wins the seat.`}
            {(isProjected && holderPartyName ? holderParty?.isPlayer : winner.isPlayer) && (
              <>
                {' '}
                <span className="atlas-you">Your party</span>
              </>
            )}
          </p>
          {!isProjected && holderPartyName && (
            <p className="atlas-dc-note">
              {holderPartyName === winner.party
                ? `${holderPartyName} held ${multiSeatWin ? 'these seats' : 'this seat'} before this election.`
                : `Changed hands from ${holderPartyName} to ${winner.party}.`}
            </p>
          )}
          {!isProjected && (
            <div className="atlas-dc-stats">
              <div className="atlas-dc-stat">
                <b>{winnerShare.toFixed(1)}%</b>
                <span>{isProjected ? 'projected share' : 'winning share'}</span>
              </div>
              <div className="atlas-dc-stat">
                <b>+{leadStatText(unit.lead)}</b>
                <span>{runnerUp ? `pts over ${runnerUp.short}` : 'unopposed'}</span>
              </div>
            </div>
          )}
          {model.isSemiLinked && model.config.semiLinked && (
            <p className="atlas-dc-note">
              Constituency seat. The separate nationwide PR list allocates {model.config.semiLinked.prSeats} seats across all {model.config.districts.length} constituencies
              with {model.config.semiLinked.linkagePercent ?? 50}% linkage to seat deficits; list seats are not assigned to this constituency.
            </p>
          )}
          {model.isParallelMixed && parallelPrNote}
          {model.isParallelMixed && !isProjected && prSeatList}
        </>
      ) : (
        <>
          {model.nationalList && model.nationalListThreshold !== undefined && (
            <p className="atlas-dc-note">
              National list threshold: {model.nationalListThreshold}% of valid votes. Seats are allocated in one nationwide pool; the {model.unitWords.district.many} shown on the map show local vote strengths.
            </p>
          )}
          {!model.nationalList && !isFptp && unit.groupThreshold !== undefined && (
            <p className="atlas-dc-note">
              Lists below {thresholdPercentLabel(unit.groupThreshold)} of valid votes in this {model.unitWords.district.one} are excluded from seat allocation.
            </p>
          )}
          {!model.nationalList && !isFptp && unit.groupQuotientThreshold !== undefined && (
            <p className="atlas-dc-note">
              Lists below {thresholdPercentLabel(unit.groupQuotientThreshold.percent)} of the {model.unitWords.district.one} electoral quotient (valid votes divided by seats, rounded half down) are excluded from seat allocation.
            </p>
          )}
          {!model.nationalList && !isFptp && model.thresholdSummary && (
            <p className="atlas-dc-note">
              {model.thresholdSummary}. Lists below the threshold win no seats and their votes are not transferred.
            </p>
          )}
          {model.isCompensatoryPr && (
            <p className="atlas-dc-note">
              {unit.name} elects {prTotalSeats} regional list {prTotalSeats === 1 ? 'seat' : 'seats'} by Droop quota and largest remainder. The other {nationalListTotal} national list seats are compensatory and allocated nationwide so each party’s total matches its overall {model.totalSeats}-seat entitlement.
            </p>
          )}
          {model.isLeveling && model.levelingSummary && (
            <p className="atlas-dc-note">
              {model.levelingSummary} {unit.name} returns {prTotalSeats} {prTotalSeats === 1 ? 'seat' : 'seats'}
              {prGroup ? ` (${prGroup.seats} fixed plus ${Math.max(0, prTotalSeats - prGroup.seats)} leveling)` : ''}.
            </p>
          )}
          {model.isEstonian && model.estonianSummary && (
            <p className="atlas-dc-note">
              {unit.name} elects {prTotalSeats} district {prTotalSeats === 1 ? 'mandate' : 'mandates'}
              {prGroup ? ` from ${prGroup.seats} apportioned seats` : ''}; remaining chamber seats are national compensation mandates.
            </p>
          )}
          {!isProjected && !combinedLocalPr && prSeatList}
          {combinedPrList}
          {model.isCompensatoryPr && nationalListSorted.length > 0 && (
            <>
              <h3 className="atlas-dc-list-title">National compensatory list seats</h3>
              <ul className="atlas-dc-votes">
                {nationalListSorted.map(([id, seats]) => {
                  const p = partyMap.get(id);
                  if (!p) return null;
                  return (
                    <li key={id} className="atlas-vote">
                      <span className="atlas-vote-name">
                        <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                        <span>{p.party}{p.isPlayer ? ' · You' : ''}</span>
                      </span>
                      <span className="atlas-vote-pct">{seats} {seats === 1 ? 'seat' : 'seats'}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}

      {unit.order.length > 0 && !(combinedLocalPr && !isProjected && combinedPrRows.length > 0) && (
        <>
          <h3 className="atlas-dc-list-title">
            {isFptp
              ? (isProjected ? 'Projected result' : 'Full result')
              : mixedMember
                ? (isProjected
                    ? `Projected ${firstVote} result in this ${model.unitWords.district.one}`
                    : `${firstVote.replace(/^./, c => c.toUpperCase())} result in this ${model.unitWords.district.one}`)
                : (isProjected
                    ? `Projected votes in this ${model.unitWords.district.one}`
                    : `Local votes in this ${model.unitWords.district.one}`)}
          </h3>
          <ul className="atlas-dc-votes">
            {unit.order.map(id => {
              const p = partyMap.get(id);
              if (!p) return null;
              const share = unit.shares[id] ?? 0;
              const rowSeats = unit.winnerSeatCounts[id] ?? 0;
              const wonSeat = (isFptp || mixedMember) && (isSntv ? rowSeats > 0 : unit.winnerId === id);
              const unseatedWinner = mixedMember && !wonSeat && unit.firstVoteWinnerId === id;
              const seatLabel = `${isSntv ? Math.max(1, rowSeats) : winnerSeats} ${(isSntv ? Math.max(1, rowSeats) : winnerSeats) === 1 ? 'seat' : 'seats'}`;
              return (
                <li key={id} className="atlas-vote">
                  <span className="atlas-vote-name">
                    <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                    <span>
                      {p.party}
                      {p.isPlayer ? ' · You' : ''}
                      {mixedMember
                        ? wonSeat
                          ? (isProjected ? ' · projected MP' : ' · elected MP')
                          : unseatedWinner ? ` · ${firstVote} winner, not seated` : ''
                        : isSntv
                          ? wonSeat ? (isProjected ? ' · projected elected' : ' · elected') : ''
                          : wonSeat ? (isProjected ? ` · projected winner · ${seatLabel}` : ` · ${seatLabel}`) : ''}
                    </span>
                  </span>
                  <span className="atlas-vote-pct">{share.toFixed(1)}%</span>
                  <span className="atlas-vote-bar" aria-hidden="true">
                    <i style={{ width: `${clamp(share, 0, 100)}%`, backgroundColor: p.colour }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {hasAdvancedStats && !isSntv && (
        <details className="atlas-advanced-stats atlas-disclosure" open>
          <summary>First-choice vs final shares</summary>
          <div className="atlas-advanced-stats-body">
            {(squeezedNames.length > 0 || raceNames.length > 0) && (
              <p className="atlas-dc-note">
                {squeezedNames.length > 0
                  ? `Tactical squeeze: ${squeezedNames.join(', ')} shifted some third-place support toward the top two`
                  : 'Close tactical race'}
                {raceNames.length > 0
                  ? `${squeezedNames.length > 0 ? ' (close race: ' : ': '}${raceNames.join(' vs ')}${squeezedNames.length > 0 ? ')' : ''}.`
                  : '.'}
              </p>
            )}
            {adjustedRows.length > 0 && (
              <table className="atlas-advanced-table">
                <thead>
                  <tr>
                    <th scope="col">Party</th>
                    <th scope="col" className="num">First choice</th>
                    <th scope="col" className="num">{isProjected ? 'Projected' : 'Final'}</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustedRows.map(({ id, party, raw, share }) => (
                    <tr key={id}>
                      <td>
                        <i className="atlas-advanced-dot" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                        <span>{party.short}</span>
                      </td>
                      <td className="num">{raw.toFixed(1)}%</td>
                      <td className="num">{share.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </details>
      )}

      {topBlocs.length > 0 && (
        <p className="atlas-dc-blocs">
          <strong>Local electorate:</strong>{' '}
          {topBlocs.map(([id, share]) => `${prettifyBloc(id)} ${(share * 100).toFixed(0)}%`).join(' · ')}
        </p>
      )}
    </>
  );
}

export function AggregateDetailBody({
  model,
  unit,
  tense = 'final',
}: {
  model: AtlasModel;
  unit: AtlasAggregateUnit;
  tense?: AtlasDetailTense;
}) {
  const { partyMap, mixedMember } = model;
  const isProjected = tense === 'projected';
  const firstVote = model.config.mixedMember?.voteLabels?.first ?? 'first vote';
  const nationalMixedLists = mixedMember && model.config.mixedMember?.regionalLists === false;

  const seatsSorted = Object.entries(unit.seats)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || (unit.votes[b[0]] ?? 0) - (unit.votes[a[0]] ?? 0) || Number(a[0]) - Number(b[0]));

  const voteOrder = Object.entries(unit.shares)
    .filter(([, share]) => share > 0.05)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .slice(0, 6);

  return (
    <>
      {model.isSemiLinked && model.config.semiLinked && (
        <p className="atlas-dc-note">
          {unit.level === 'region'
            ? `These are constituency seats won in this region only. ${model.config.semiLinked.prSeats} national PR list seats are allocated nationwide across all ${model.config.districts.length} constituencies and are not attributed to regions.`
            : `Constituency seats only; ${model.config.semiLinked.prSeats} national PR list seats are allocated nationwide.`}
        </p>
      )}
      {nationalMixedLists && (
        <p className="atlas-dc-note">
          {unit.level === 'region'
            ? `These are ${model.unitWords.district.one} seats won in this region only. The nationwide list seats are allocated across the whole country and are not attributed to regions.`
            : `These are ${model.unitWords.district.one} seats only; nationwide list seats are allocated across the whole country.`}
        </p>
      )}

      {seatsSorted.length > 0 && (
        <>
          <h3 className="atlas-dc-list-title">{isProjected ? 'Projected seats by party' : 'Seats by party'}</h3>
          <ul className="atlas-dc-votes">
            {seatsSorted.map(([id, count]) => {
              const p = partyMap.get(id);
              if (!p) return null;
              return (
                <li key={id} className="atlas-vote">
                  <span className="atlas-vote-name">
                    <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                    <span>
                      {p.party}
                      {p.isPlayer ? ' · You' : ''}
                    </span>
                  </span>
                  <span className="atlas-vote-pct">
                    {count} {count === 1 ? 'seat' : 'seats'}
                  </span>
                  <span className="atlas-vote-bar" aria-hidden="true">
                    <i
                      style={{
                        width: `${unit.totalSeats > 0 ? clamp((count / unit.totalSeats) * 100, 0, 100) : 0}%`,
                        backgroundColor: p.colour,
                      }}
                    />
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {voteOrder.length > 0 && (
        <>
          <h3 className="atlas-dc-list-title">
            {isProjected
              ? `Projected ${mixedMember ? `${firstVote} ` : ''}votes added together`
              : `${mixedMember ? `${firstVote.replace(/^./, c => c.toUpperCase())} ` : ''}votes added together`}
          </h3>
          <ul className="atlas-dc-votes">
            {voteOrder.map(([id, share]) => {
              const p = partyMap.get(id);
              if (!p) return null;
              return (
                <li key={id} className="atlas-vote">
                  <span className="atlas-vote-name">
                    <i style={{ backgroundColor: p.colour }} aria-hidden="true" />
                    <span>
                      {p.party}
                      {p.isPlayer ? ' · You' : ''}
                    </span>
                  </span>
                  <span className="atlas-vote-pct">{share.toFixed(1)}%</span>
                  <span className="atlas-vote-bar" aria-hidden="true">
                    <i style={{ width: `${clamp(share, 0, 100)}%`, backgroundColor: p.colour }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

export default function AtlasDetailPanel({
  model,
  unit,
  activeTab,
  focusHeadingToken,
  onClose,
}: AtlasDetailPanelProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setCompact(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Remember the invoking control so closing returns keyboard focus there.
  useEffect(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    return () => {
      const target = returnFocusRef.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (focusHeadingToken > 0 || compact) titleRef.current?.focus({ preventScroll: true });
  }, [focusHeadingToken, unit.id, compact]);

  // Lock page scroll on mobile while the bottom sheet is open.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    if (!mq.matches) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const handlePanelKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (!compact || event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusable = Array.from(panel.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
    )).filter(element => element.getClientRects().length > 0);
    if (focusable.length === 0) {
      event.preventDefault();
      panel.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (active === first || !panel.contains(active)) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last || !panel.contains(active)) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div className="atlas-backdrop" onClick={onClose} aria-hidden="true" />
      <section
        ref={panelRef}
        className="atlas-detail-card"
        role="dialog"
        aria-modal={compact ? true : undefined}
        aria-labelledby="atlas-dc-title"
        tabIndex={-1}
        onKeyDown={handlePanelKeyDown}
      >
        <button type="button" className="atlas-dc-back" onClick={onClose}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
          {BACK_LABELS[activeTab]}
        </button>

        <div className="atlas-dc-head">
          <div style={{ minWidth: 0 }}>
            <h2 className="atlas-dc-title" id="atlas-dc-title" ref={titleRef} tabIndex={-1}>
              {unit.name}
            </h2>
          </div>
          <button
            type="button"
            className="atlas-dc-close"
            onClick={onClose}
            aria-label={`Close ${unit.name} result`}
            title="Close (Esc)"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {unit.level === 'district' ? (
          <DistrictDetailBody model={model} unit={unit} />
        ) : (
          <AggregateDetailBody model={model} unit={unit} />
        )}
      </section>
    </>
  );
}
