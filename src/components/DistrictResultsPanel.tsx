import { useMemo, useState } from 'react';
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
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>(() =>
    getCountryDistricts(state.country)?.districts[0]?.id ?? '');

  const candidates = useMemo(() => new Map(state.candidates.map(candidate => [candidate.id, candidate])), [state.candidates]);
  if (!config || !result) return null;
  const partyOf = (id: string) => candidates.get(Number(id));
  const resultByDistrict = new Map(result.districts.map(district => [district.districtId, district]));
  const groupByDistrict = new Map<string, string>();
  for (const group of config.groups) for (const districtId of group.districtIds) groupByDistrict.set(districtId, group.id);
  const resultByGroup = new Map(result.groups.map(group => [group.groupId, group]));
  const topSeatParty = (seats: Record<string, number>) => Object.entries(seats)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))[0]?.[0];
  const districtExists = (id: string) => config.districts.some(district => district.id === id);
  const activeDistrictId = districtExists(selectedDistrictId)
    ? selectedDistrictId
    : config.districts[0]?.id ?? '';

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
    details[district.id] = result.mode === 'district-pr'
      ? `${groupResult ? `${config.groups.find(group => group.id === groupId)?.name ?? ''} region` : 'district'}`
      : `${winner?.party ?? 'No winner'} ${formatShare(leaderVotes, total)}`;
  }

  const seatStandings = Object.entries(result.seatsByParty)
    .map(([id, seats]) => ({ candidate: partyOf(id), seats }))
    .filter((entry): entry is { candidate: NonNullable<ReturnType<typeof partyOf>>; seats: number } => !!entry.candidate)
    .sort((a, b) => b.seats - a.seats || a.candidate.id - b.candidate.id);
  const majoritySeats = Math.floor(result.totalSeats / 2) + 1;

  const selectedDistrict = config.districts.find(district => district.id === activeDistrictId);
  const selectedResult = selectedDistrict ? resultByDistrict.get(selectedDistrict.id) : undefined;
  const selectedGroupId = selectedDistrict ? groupByDistrict.get(selectedDistrict.id) : undefined;
  const selectedGroup = config.groups.find(group => group.id === selectedGroupId);
  const selectedGroupResult = selectedGroupId ? resultByGroup.get(selectedGroupId) : undefined;
  const selectedTotal = selectedResult ? Object.values(selectedResult.votes).reduce((sum, value) => sum + value, 0) : 0;
  const selectedRawTotal = selectedResult?.rawVotes
    ? Object.values(selectedResult.rawVotes).reduce((sum, value) => sum + value, 0) : 0;
  const selectedOrder = selectedResult
    ? Object.entries(selectedResult.votes).sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    : [];

  return (
    <section className={panel} aria-labelledby="district-results-heading">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="district-results-heading" className={heading}>{ELECTION_MODE_LABELS[result.mode]}</h2>
        <span className="text-xs text-slate-300">{result.totalSeats} seats · {majoritySeats} needed for a majority</span>
      </div>
      <p className="mb-3 text-xs text-slate-300">
        Click a district on the map or choose one below to inspect its full vote breakdown.
        {result.mode === 'district-fptp' ? ' Colours show the elected member.' : ' Colours show the leading party in each district\'s regional seat allocation.'}
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <DistrictMap
          districts={config}
          colours={colours}
          details={details}
          title={`${state.country} district results map`}
          selectedId={activeDistrictId}
          onSelect={setSelectedDistrictId}
        />
        <div className="min-w-0 space-y-4">
          {selectedDistrict && selectedResult && (
            <article className="rounded-lg border border-slate-600 bg-slate-900/50 p-3" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-bold text-slate-50">{selectedDistrict.name}</h3>
                <span className="text-xs text-slate-400">
                  {[selectedDistrict.nation, selectedDistrict.region !== selectedDistrict.nation ? selectedDistrict.region : '']
                    .filter(Boolean).join(' · ') || (selectedGroup ? `${selectedGroup.name} region` : 'District')}
                </span>
              </div>
              {result.mode === 'district-fptp' && selectedResult.winners[0] !== undefined && (
                <p className="mt-1 text-sm text-slate-200">
                  <span className="font-semibold" style={{ color: partyOf(String(selectedResult.winners[0]))?.colour }}>
                    {partyOf(String(selectedResult.winners[0]))?.party}
                  </span>{' '}wins the seat.
                </p>
              )}
              {result.mode === 'district-pr' && selectedGroupResult && (
                <div className="mt-1 rounded border border-slate-700 bg-slate-950/40 p-2 text-xs text-slate-300">
                  <p className="font-semibold text-slate-200">{selectedGroup?.name} seat allocation</p>
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                    {Object.entries(selectedGroupResult.seats).filter(([, seats]) => seats > 0)
                      .sort((a, b) => b[1] - a[1]).map(([id, seats]) => (
                        <li key={id}><span className="mr-1 inline-block size-1.5 rounded-full" style={{ backgroundColor: partyOf(id)?.colour }} />{partyOf(id)?.party ?? id} · {seats}</li>
                      ))}
                  </ul>
                </div>
              )}
              <ul className="mt-3 space-y-1.5">
                {selectedOrder.map(([id, votes]) => {
                  const candidate = partyOf(id);
                  const share = selectedTotal > 0 ? votes / selectedTotal * 100 : 0;
                  const seats = result.mode === 'district-fptp'
                    ? (selectedResult.winners[0] === Number(id) ? 1 : 0)
                    : selectedGroupResult?.seats[id] ?? 0;
                  return (
                    <li key={id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: candidate?.colour }} />
                          <span className="truncate text-slate-100">{candidate?.party ?? `Party ${id}`}</span>
                          {seats > 0 && <span className="rounded bg-slate-700 px-1 text-[10px] text-yellow-200">{seats} {seats === 1 ? 'seat' : 'seats'}</span>}
                        </span>
                        <span className="shrink-0 font-mono text-slate-200">
                          {formatShare(votes, selectedTotal)}
                        </span>
                      </div>
                      <div className="mt-0.5 h-1.5 rounded-full bg-slate-700" aria-hidden="true">
                        <div className="h-full rounded-full" style={{ width: `${share}%`, backgroundColor: candidate?.colour }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
              {(() => {
                const adjusted = result.mode === 'district-fptp'
                  ? selectedOrder.flatMap(([id, votes]) => {
                      const share = selectedTotal > 0 ? votes / selectedTotal * 100 : 0;
                      const rawVotes = selectedResult.rawVotes?.[id];
                      const rawShare = rawVotes !== undefined && selectedRawTotal > 0 ? rawVotes / selectedRawTotal * 100 : undefined;
                      if (rawShare === undefined || Math.abs(rawShare - share) < 0.05) return [];
                      return [{ id, candidate: partyOf(id), rawShare, share }];
                    })
                  : [];
                const hasAdvanced = selectedResult.squeezed.length > 0 || selectedResult.race.length > 0 || adjusted.length > 0;
                if (!hasAdvanced) return null;
                return (
                  <details className="mt-3 border-t border-slate-700 pt-2 text-xs text-slate-300">
                    <summary className="cursor-pointer font-semibold text-slate-200">Advanced stats</summary>
                    <div className="mt-2 space-y-2">
                      {(selectedResult.squeezed.length > 0 || selectedResult.race.length > 0) && (
                        <p className="text-amber-200/90">
                          {selectedResult.squeezed.length > 0
                            ? `Tactical squeeze: ${selectedResult.squeezed.map(id => partyOf(String(id))?.party ?? id).join(', ')}`
                            : 'Close tactical race'}
                          {selectedResult.race.length > 0 && ` · close race between ${selectedResult.race.map(id => partyOf(String(id))?.party ?? id).join(' and ')}`}
                        </p>
                      )}
                      {adjusted.length > 0 && (
                        <table className="w-full text-left text-[11px]">
                          <thead className="text-slate-400">
                            <tr>
                              <th scope="col" className="py-0.5 font-semibold">Party</th>
                              <th scope="col" className="py-0.5 text-right font-semibold">First choice</th>
                              <th scope="col" className="py-0.5 text-right font-semibold">Final</th>
                            </tr>
                          </thead>
                          <tbody>
                            {adjusted.map(({ id, candidate, rawShare, share }) => (
                              <tr key={id} className="border-t border-slate-700/60">
                                <td className="py-1 text-slate-200">
                                  <span aria-hidden="true" className="mr-1.5 inline-block size-1.5 rounded-full" style={{ backgroundColor: candidate?.colour }} />
                                  {candidate?.party ?? `Party ${id}`}
                                </td>
                                <td className="py-1 text-right font-mono text-slate-400">{rawShare.toFixed(1)}%</td>
                                <td className="py-1 text-right font-mono text-slate-100">{share.toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </details>
                );
              })()}
              {selectedDistrict.blocs && (
                <p className="mt-3 border-t border-slate-700 pt-2 text-[11px] text-slate-400">
                  Local electorate: {Object.entries(selectedDistrict.blocs).filter(([, share]) => share > 0)
                    .sort((a, b) => b[1] - a[1]).slice(0, 4)
                    .map(([id, share]) => `${id.replaceAll('_', ' ')} ${(share * 100).toFixed(0)}%`).join(' · ')}
                </p>
              )}
            </article>
          )}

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
        <summary className="cursor-pointer text-sm font-semibold text-slate-100">All districts ({config.districts.length})</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {config.districts.map(district => {
            const districtResult = resultByDistrict.get(district.id);
            if (!districtResult) return null;
            const total = Object.values(districtResult.votes).reduce((sum, value) => sum + value, 0);
            const ordered = Object.entries(districtResult.votes)
              .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
              .slice(0, 4);
            const selected = district.id === activeDistrictId;
            return <button type="button" key={district.id} onClick={() => setSelectedDistrictId(district.id)}
              aria-pressed={selected}
              className={`rounded border p-2 text-left text-xs transition-colors ${selected
                ? 'border-yellow-400 bg-yellow-400/10' : 'border-slate-700 bg-slate-900/40 hover:border-slate-500'}`}>
              <span className="block font-semibold text-slate-100">{district.name}</span>
              <span className="mt-1 block space-y-0.5">
                {ordered.map(([id, votes]) => {
                  const party = partyOf(id);
                  return <span key={id} className="flex justify-between gap-2">
                    <span className="truncate"><span aria-hidden="true" className="mr-1 inline-block size-1.5 rounded-full" style={{ backgroundColor: party?.colour }} />{party?.party ?? `Party ${id}`}</span>
                    <span className="font-mono">{formatShare(votes, total)}</span>
                  </span>;
                })}
              </span>
            </button>;
          })}
        </div>
      </details>
    </section>
  );
}
