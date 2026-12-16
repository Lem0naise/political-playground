import { ELECTION_MODE_LABELS, getCountryDistricts } from '@/lib/districts';
import { MAJORITY_THRESHOLD, type GameState } from '@/types/game';
import DistrictMap from './DistrictMap';

const panel = 'rounded-lg border border-slate-700 bg-slate-800 p-3 sm:p-4';
const heading = 'campaign-status mb-3 text-sm font-bold text-yellow-400 sm:text-base';

function formatShare(votes: number, total: number) {
  return total > 0 ? `${(votes / total * 100).toFixed(1)}%` : '0.0%';
}

export default function DistrictResultsPanel({ state }: { state: GameState }) {
  const config = getCountryDistricts(state.country);
  const result = state.districtResults;
  if (!config || !result) return null;
  const candidates = new Map(state.candidates.map(candidate => [candidate.id, candidate]));
  const partyOf = (id: string) => candidates.get(Number(id));
  const resultByDistrict = new Map(result.districts.map(district => [district.districtId, district]));
  const groupByDistrict = new Map<string, string>();
  for (const group of config.groups) for (const districtId of group.districtIds) groupByDistrict.set(districtId, group.id);
  const resultByGroup = new Map(result.groups.map(group => [group.groupId, group]));
  const topSeatParty = (seats: Record<string, number>) => Object.entries(seats)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0]?.[0];

  const colours: Record<string, string> = {};
  const details: Record<string, string> = {};
  for (const district of config.districts) {
    const districtResult = resultByDistrict.get(district.id);
    if (!districtResult) continue;
    const groupId = groupByDistrict.get(district.id);
    const groupResult = groupId ? resultByGroup.get(groupId) : undefined;
    const winnerId = result.mode === 'district-pr' && groupResult
      ? topSeatParty(groupResult.seats)
      : String(districtResult.winners[0] ?? '');
    const winner = winnerId ? partyOf(winnerId) : undefined;
    colours[district.id] = winner?.colour ?? '#334155';
    const total = Object.values(districtResult.votes).reduce((sum, value) => sum + value, 0);
    const leaderVotes = districtResult.votes[winnerId] ?? 0;
    const squeezedNames = districtResult.squeezed.map(id => partyOf(String(id))?.party).filter(Boolean);
    details[district.id] = result.mode === 'district-pr'
      ? `${groupResult ? `${config.groups.find(group => group.id === groupId)?.name ?? ''} region` : 'district'}${squeezedNames.length ? '' : ''}`
      : `${winner?.party ?? 'No winner'} ${formatShare(leaderVotes, total)}${districtResult.race.length ? ' · tactical race' : ''}${squeezedNames.length ? ` · squeezed: ${squeezedNames.join(', ')}` : ''}`;
  }

  const seatStandings = Object.entries(result.seatsByParty)
    .map(([id, seats]) => ({ candidate: partyOf(id), seats }))
    .filter((entry): entry is { candidate: NonNullable<ReturnType<typeof partyOf>>; seats: number } => !!entry.candidate)
    .sort((a, b) => b.seats - a.seats || a.candidate.id - b.candidate.id);
  const majoritySeats = Math.floor(result.totalSeats / 2) + 1;

  return (
    <section className={panel} aria-labelledby="district-results-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="district-results-heading" className={heading}>{ELECTION_MODE_LABELS[result.mode]}</h2>
        <span className="text-xs text-slate-300">{result.totalSeats} seats · {majoritySeats} needed for a majority</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <DistrictMap districts={config} colours={colours} details={details} title={`${state.country} district results map`} />
        <div>
          <h3 className="mb-2 text-sm font-semibold text-slate-100">Seats by party</h3>
          <ul className="space-y-1 text-sm">
            {seatStandings.map(({ candidate, seats }) => (
              <li key={candidate.id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: candidate.colour }} />
                  <span className="truncate">{candidate.party}{candidate.is_player ? ' · You' : ''}</span>
                </span>
                <span className="font-mono">{seats} <span className="text-xs text-slate-400">({formatShare(seats, result.totalSeats)})</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-400">
            A party needs more than {MAJORITY_THRESHOLD}% of seats (at least {majoritySeats}) to govern alone.
          </p>
        </div>
      </div>

      {result.mode === 'district-pr' && (
        <details className="mt-4 border-t border-slate-700 pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-slate-100">Regional seat allocation</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-300"><tr>
                <th scope="col" className="px-1 py-1">Region</th>
                <th scope="col" className="px-1 py-1 text-right">Seats</th>
                <th scope="col" className="px-1 py-1">Winners</th>
              </tr></thead>
              <tbody>
                {result.groups.map(group => {
                  const definition = config.groups.find(entry => entry.id === group.groupId);
                  const winners = Object.entries(group.seats).filter(([, seats]) => seats > 0)
                    .sort((a, b) => b[1] - a[1]).map(([id, seats]) => `${partyOf(id)?.party ?? id} (${seats})`);
                  return <tr key={group.groupId} className="border-t border-slate-700/60">
                    <th scope="row" className="px-1 py-1.5 font-medium text-slate-200">{definition?.name ?? group.groupId}</th>
                    <td className="px-1 py-1.5 text-right font-mono">{definition?.seats ?? 0}</td>
                    <td className="px-1 py-1.5 text-slate-300">{winners.join(', ')}</td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <details className="mt-3 border-t border-slate-700 pt-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-100">All districts</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {config.districts.map(district => {
            const districtResult = resultByDistrict.get(district.id);
            if (!districtResult) return null;
            const total = Object.values(districtResult.votes).reduce((sum, value) => sum + value, 0);
            const ordered = Object.entries(districtResult.votes)
              .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
              .slice(0, 4);
            const squeezed = districtResult.squeezed.map(id => partyOf(String(id))?.party).filter(Boolean);
            return <article key={district.id} className="rounded border border-slate-700 bg-slate-900/40 p-2 text-xs">
              <h4 className="font-semibold text-slate-100">{district.name}</h4>
              <ul className="mt-1 space-y-0.5">
                {ordered.map(([id, votes]) => {
                  const party = partyOf(id);
                  return <li key={id} className="flex justify-between gap-2">
                    <span className="truncate"><span aria-hidden="true" className="mr-1 inline-block size-1.5 rounded-full" style={{ backgroundColor: party?.colour }} />{party?.party ?? `Party ${id}`}</span>
                    <span className="font-mono">{formatShare(votes, total)}</span>
                  </li>;
                })}
              </ul>
              {!!squeezed.length && <p className="mt-1 text-amber-200/80">Tactical squeeze: {squeezed.join(', ')}</p>}
            </article>;
          })}
        </div>
      </details>
    </section>
  );
}
