import type { PresidentialDistrictBreakdown, PresidentialResultRow } from '@/types/game';
import { prettifyBloc, type AtlasDistrictUnit, type AtlasModel } from '@/lib/resultsAtlas';

export interface PresidentialDetailBodyProps {
  model: AtlasModel;
  unit: AtlasDistrictUnit;
  rows: readonly PresidentialResultRow[];
  localDistricts?: readonly PresidentialDistrictBreakdown[];
  /** Electoral votes at stake in the general election (also shown as context in a contingent round). */
  electoralVotes?: number;
  /** True while displaying a contingent state-delegation round rather than the general election. */
  delegationRound?: boolean;
  previousShares?: Record<string, number> | null;
  tense?: 'projected' | 'final';
  unitWord?: string;
}

export default function PresidentialDetailBody({
  model,
  unit,
  rows,
  localDistricts = [],
  electoralVotes,
  delegationRound = false,
  previousShares,
  tense = 'projected',
  unitWord = 'unit',
}: PresidentialDetailBodyProps) {
  const { partyMap } = model;
  const winner = unit.winnerId ? partyMap.get(unit.winnerId) : undefined;
  const winnerRow = winner ? rows.find(row => String(row.candidateId) === winner.key) : undefined;
  const runnerUp = rows.find(row => String(row.candidateId) === unit.runnerUpId);
  const isProjected = tense === 'projected';
  const order = unit.order;
  const previous = previousShares ?? null;
  const hasPreviousDifference = !!previous && order.some(id => {
    const before = previous[id] ?? 0;
    const after = unit.shares[id] ?? 0;
    return Math.abs(before - after) >= 0.05;
  });
  const topBlocs = Object.entries(unit.blocs)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const localSorted = [...localDistricts].sort((a, b) =>
    b.totalVotes - a.totalVotes || a.districtId.localeCompare(b.districtId));

  return (
    <>
      {delegationRound ? (
        <p className="atlas-dc-sub">
          State delegation
          {winner && winnerRow ? ` · ${winnerRow.leader} (${winner.party}) won this state’s delegation` : ''}
          {electoralVotes !== undefined
            ? ` · ${electoralVotes} electoral ${electoralVotes === 1 ? 'vote' : 'votes'} in the general election`
            : ''}
        </p>
      ) : electoralVotes !== undefined && (
        <p className="atlas-dc-sub">
          {electoralVotes} electoral {electoralVotes === 1 ? 'vote' : 'votes'}
          {localDistricts.length > 0 ? ` · ${localDistricts.length} local ${localDistricts.length === 1 ? 'district' : 'districts'}` : ''}
        </p>
      )}

      {winner && winnerRow ? (
        <>
          <p className="atlas-dc-result">
            <i className="atlas-dc-dot" style={{ backgroundColor: winner.colour }} aria-hidden="true" />
            {isProjected ? `${winnerRow.leader} (${winner.party}) leads` : `${winnerRow.leader} (${winner.party}) wins`}
            {winner.isPlayer && (
              <>
                {' '}
                <span className="atlas-you">Your candidate</span>
              </>
            )}
          </p>
          <div className="atlas-dc-stats">
            <div className="atlas-dc-stat">
              <b>{(unit.shares[winner.key] ?? 0).toFixed(1)}%</b>
              <span>{isProjected ? 'projected share' : 'winning share'}</span>
            </div>
            <div className="atlas-dc-stat">
              <b>+{unit.lead < 0.1 ? '<0.1' : unit.lead.toFixed(1)}</b>
              <span>{runnerUp ? `pts over ${runnerUp.leader}` : 'unopposed'}</span>
            </div>
          </div>
        </>
      ) : (
        <p className="atlas-dc-result">No result recorded for this {unitWord}.</p>
      )}

      {order.length > 0 && (
        <>
          <h3 className="atlas-dc-list-title">
            {isProjected ? `Projected result in this ${unitWord}` : `Full result in this ${unitWord}`}
          </h3>
          <ul className="atlas-dc-votes">
            {order.map(id => {
              const party = partyMap.get(id);
              const row = rows.find(item => String(item.candidateId) === id);
              if (!party) return null;
              const share = unit.shares[id] ?? 0;
              const won = unit.winnerId === id;
              return (
                <li key={id} className="atlas-vote">
                  <span className="atlas-vote-name">
                    <i style={{ backgroundColor: party.colour }} aria-hidden="true" />
                    <span>
                      {row?.leader ?? party.party}
                      {row && row.party !== row.leader ? ` · ${row.party}` : ''}
                      {party.isPlayer ? ' · You' : ''}
                      {won ? (isProjected ? ` · projected ${unitWord} winner` : ` · ${unitWord} winner`) : ''}
                    </span>
                  </span>
                  <span className="atlas-vote-pct">{share.toFixed(1)}%</span>
                  <span className="atlas-vote-bar" aria-hidden="true">
                    <i style={{ width: `${Math.max(0, Math.min(100, share))}%`, backgroundColor: party.colour }} />
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {hasPreviousDifference && previous && (
        <details className="atlas-advanced-stats atlas-disclosure">
          <summary>First round vs final shares</summary>
          <div className="atlas-advanced-stats-body">
            <table className="atlas-advanced-table">
              <thead>
                <tr>
                  <th scope="col">Candidate</th>
                  <th scope="col" className="num">First round</th>
                  <th scope="col" className="num">Final</th>
                </tr>
              </thead>
              <tbody>
                {order.map(id => {
                  const party = partyMap.get(id);
                  const row = rows.find(item => String(item.candidateId) === id);
                  if (!party) return null;
                  return (
                    <tr key={id}>
                      <td>
                        <i className="atlas-advanced-dot" style={{ backgroundColor: party.colour }} aria-hidden="true" />
                        <span>{row?.leader ?? party.party}</span>
                      </td>
                      <td className="num">{(previous[id] ?? 0).toFixed(1)}%</td>
                      <td className="num">{(unit.shares[id] ?? 0).toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}

      {localSorted.length > 0 && (
        <details className="atlas-advanced-stats atlas-disclosure">
          <summary>Local districts ({localSorted.length})</summary>
          <div className="atlas-advanced-stats-body" style={{ maxHeight: 280, overflowY: 'auto' }}>
            <ul className="atlas-dc-votes">
              {localSorted.map(district => {
                const leaderKey = district.leaderId !== null ? String(district.leaderId) : null;
                const leader = leaderKey ? partyMap.get(leaderKey) : undefined;
                const leaderRow = leaderKey ? rows.find(row => String(row.candidateId) === leaderKey) : undefined;
                const leaderShare = leaderKey ? district.shares[leaderKey] ?? 0 : 0;
                return (
                  <li key={district.districtId} className="atlas-vote">
                    <span className="atlas-vote-name">
                      <i style={{ backgroundColor: leader?.colour ?? '#64748b' }} aria-hidden="true" />
                      <span>
                        {district.districtName ?? district.districtId}
                        {leaderRow ? ` · ${leaderRow.leader}` : ''}
                      </span>
                    </span>
                    <span className="atlas-vote-pct">{leaderShare.toFixed(1)}%</span>
                    <span className="atlas-vote-bar" aria-hidden="true">
                      <i style={{ width: `${Math.max(0, Math.min(100, leaderShare))}%`, backgroundColor: leader?.colour ?? '#64748b' }} />
                    </span>
                  </li>
                );
              })}
            </ul>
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
