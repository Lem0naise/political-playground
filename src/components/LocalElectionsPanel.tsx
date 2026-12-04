import { useId, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate } from '@/lib/campaignCalendar';
import { localCities, localRaceKey, localRaceOptions } from '@/lib/localElections';
import type { LocalRace, LocalResult } from '@/types/localElections';

function date(week: number) {
  return `${campaignDate(week)} · Year ${Math.floor((week - 1) / 52) + 1}`;
}

function RaceControls({ race }: { race: LocalRace }) {
  const { state, actions } = useGame();
  const [endorsement, setEndorsement] = useState('');
  const endorsementId = useId();
  const city = localCities(state.country).find(option => option.id === race.cityId);
  if (!city) return null;
  const { player, canEnter, canCampaign } = localRaceOptions(state, race);
  const key = localRaceKey(race);
  const live = race.nominees.filter(nominee => nominee.partyId === undefined || state.candidates.some(party =>
    party.id === nominee.partyId && party.party === nominee.party));
  const contenders = live.filter(nominee => nominee.id !== player?.id);
  const endorsedId = race.entry?.type === 'endorse' ? race.entry.nomineeId : undefined;
  const endorsed = contenders.find(nominee => nominee.id === endorsedId);
  const paused = !!(state.snapElection || state.governmentCollapse);
  const incumbent = state.localElections?.mayors[city.id];
  const defending = incumbent && live.some(nominee => nominee.id === incumbent.id && nominee.name === incumbent.name
    && !(nominee.id === player?.id && endorsed));
  return (
    <section className="mt-3 border-t border-slate-600 pt-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-lg font-semibold text-white">{city.name} mayoral race</h3>
        <span className="text-xs text-slate-300">{paused ? 'Paused for the national election' : `Vote: ${date(race.voteWeek)}`}</span>
      </div>
      <p className="mt-1 text-sm text-slate-300">{city.context}</p>
      {incumbent && <p className="mt-1 text-xs text-slate-300">{defending
        ? `${incumbent.name} (${incumbent.party}) is defending the mayoralty.`
        : `${incumbent.name} (${incumbent.party}) is the sitting mayor and is off the ballot.`}</p>}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-medium text-slate-200">Candidates and opening estimates</summary>
        <ul className="mt-2 space-y-1">
          {live.slice().sort((a, b) => race.opening[b.id] - race.opening[a.id]).map(nominee => {
            const share = race.opening[nominee.id];
            const withdrawn = !!endorsed && player?.id === nominee.id;
            return <li key={nominee.id} className="flex items-baseline justify-between gap-2 text-slate-300">
              <span><span aria-hidden="true" className="mr-1 inline-block size-2 rounded-full" style={{ backgroundColor: nominee.colour }} />
                {nominee.name} · {nominee.party}</span>
              <span className="shrink-0 font-mono text-xs">{withdrawn ? 'Withdrawn' : `${Math.max(0, Math.round(share - 5))}–${Math.min(100, Math.round(share + 5))}%`}</span>
            </li>;
          })}
        </ul>
      </details>
      {canEnter && player && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-slate-300">Your local branch plans to run {player.name}. Back them to campaign in the next round, endorse a rival, or continue and leave it to the branch.</p>
          <button type="button" className="campaign-secondary" onClick={() => actions.chooseLocalAction(key, { type: 'nominate' })}>Back {player.name}</button>
          <details className="text-sm text-slate-300">
            <summary className="cursor-pointer">Endorse another candidate</summary>
            <p className="mt-1">Your candidate withdraws and asks supporters to back your choice.</p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor={endorsementId} className="sr-only">Candidate to endorse</label>
                <select id={endorsementId} className="setup-input max-w-full" value={endorsement}
                  onChange={event => setEndorsement(event.target.value)}>
                  <option value="">Choose a candidate</option>
                  {contenders.map(nominee => <option value={nominee.id} key={nominee.id}>{nominee.name} · {nominee.party}</option>)}
                </select>
              </div>
              <button type="button" className="campaign-secondary" disabled={!contenders.some(nominee => nominee.id === endorsement)}
                onClick={() => actions.chooseLocalAction(key, { type: 'endorse', nomineeId: endorsement })}>Confirm endorsement</button>
            </div>
          </details>
        </div>
      )}
      {canCampaign && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-slate-300">A local campaign can steadily build support. A national leader’s visit might draw a crowd or overshadow the nominee.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="campaign-secondary" onClick={() => actions.chooseLocalAction(key, { type: 'tactic', tactic: 'local' })}>{city.pledge}</button>
            <button type="button" className="campaign-secondary" onClick={() => actions.chooseLocalAction(key, { type: 'tactic', tactic: 'visit' })}>Send your national leader</button>
          </div>
        </div>
      )}
      {race.entry && !canCampaign && (
        <p className="mt-2 text-sm text-slate-300" role="status">
          {race.entry.type === 'endorse' ? (endorsed ? `Endorsing ${endorsed.name}.` : 'The endorsed candidate has left the race. Your local branch will run its own candidate.')
            : race.tactic === 'local' ? 'Your nominee is campaigning on the local issue.'
              : race.tactic === 'visit' ? 'Your national leader is due to visit.' : 'Your party is backing its local nominee.'}
        </p>
      )}
    </section>
  );
}

function Count({ result }: { result: LocalResult }) {
  return <details className="mt-2 text-sm text-slate-300">
    <summary className="cursor-pointer">{date(result.week)} · {result.standings[0].nominee.name} won</summary>
    <ul className="mt-2 space-y-1">
      {result.standings.map(({ nominee, share }) => <li key={nominee.id} className="flex justify-between gap-2">
        <span>{nominee.name} · {nominee.party}</span><span className="font-mono">{share.toFixed(1)}%</span>
      </li>)}
    </ul>
    <p className="mt-1 text-xs">{(result.turnout * 100).toFixed(1)}% turnout</p>
  </details>;
}

export default function LocalElectionsPanel() {
  const { state } = useGame();
  const data = state.localElections;
  if (!data) return null;
  const cities = localCities(state.country);
  const race = data.race;
  const latest = data.history.at(-1);
  const activeCity = cities.find(city => city.id === race?.cityId);
  const newResult = latest?.week === (state.completedCampaignWeeks ?? 0) + state.currentPoll ? latest : undefined;
  const recentCity = cities.find(city => city.id === newResult?.cityId);
  return (
    <details key={race ? localRaceKey(race) : newResult?.week ?? 'register'} open={!!race || !!newResult}
      className="campaign-board rounded-lg border border-slate-600 p-3 text-slate-100 sm:p-4">
      <summary className="cursor-pointer font-semibold">
        Local elections{activeCity ? ` · ${activeCity.name}` : recentCity ? ` · ${recentCity.name} result` : ''}
      </summary>
      {race && <RaceControls key={localRaceKey(race)} race={race} />}
      {newResult && <Count result={newResult} />}
      <details className="mt-3 border-t border-slate-700 pt-2">
        <summary className="cursor-pointer text-sm font-medium text-slate-200">Mayors and past results</summary>
        <p className="mt-1 text-xs text-slate-400">Fictional mayoral contests in this campaign.</p>
        <ul className="mt-2 divide-y divide-slate-700">
          {cities.map(city => {
            const mayor = data.mayors[city.id];
            return <li key={city.id} className="py-2 text-sm">
              <strong>{city.name}</strong>
              {mayor && <p className="mt-0.5 text-slate-300">
                <span aria-hidden="true" className="mr-1.5 inline-block size-2 rounded-full" style={{ backgroundColor: mayor.colour }} />
                {city.title} {mayor.name} · {mayor.party}
              </p>}
              {data.history.filter(result => result.cityId === city.id).reverse().map(result => <Count key={result.week} result={result} />)}
            </li>;
          })}
        </ul>
      </details>
    </details>
  );
}
