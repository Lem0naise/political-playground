import { useId, useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { campaignDate } from '@/lib/campaignCalendar';
import { localCities, localRaceKey, localRaceOptions, localWeek } from '@/lib/localElections';
import type { LocalRace, LocalResult } from '@/types/localElections';
import '../app/campaign-sidebar.css';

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
    <section className="desk-sidebar-local-race">
      <div className="desk-sidebar-local-race-head">
        <h3 className="desk-sidebar-local-race-title">{city.name} mayoral race</h3>
        <span className="desk-sidebar-local-meta">
          {paused ? 'Paused for the national election' : `Vote: ${campaignDate(race.voteWeek)}`}
        </span>
      </div>
      <p className="desk-sidebar-local-context">{city.context}</p>
      {incumbent && (
        <p className="desk-sidebar-local-incumbent">
          {defending
            ? `${incumbent.name} (${incumbent.party}) is defending the mayoralty.`
            : `${incumbent.name} (${incumbent.party}) is the sitting mayor and is off the ballot.`}
        </p>
      )}
      <details className="desk-sidebar-local-disclosure">
        <summary>Candidates and opening estimates</summary>
        <ul className="desk-sidebar-local-list">
          {live.slice().sort((a, b) => race.opening[b.id] - race.opening[a.id]).map(nominee => {
            const share = race.opening[nominee.id];
            const withdrawn = !!endorsed && player?.id === nominee.id;
            return (
              <li key={nominee.id} className="desk-sidebar-local-candidate">
                <span className="desk-sidebar-local-candidate-name">
                  <span
                    aria-hidden="true"
                    className="desk-sidebar-local-dot"
                    style={{ backgroundColor: nominee.colour }}
                  />
                  {nominee.name} · {nominee.party}
                </span>
                <span className="desk-sidebar-local-mono">
                  {withdrawn ? 'Withdrawn' : `${Math.max(0, Math.round(share - 5))}–${Math.min(100, Math.round(share + 5))}%`}
                </span>
              </li>
            );
          })}
        </ul>
      </details>
      {canEnter && player && (
        <div className="desk-sidebar-local-block">
          <p className="desk-sidebar-local-copy">
            Your local branch plans to run {player.name}. Back them to campaign in the next round, endorse a rival, or continue and leave it to the branch.
          </p>
          <button
            type="button"
            className="desk-sidebar-local-btn"
            onClick={() => actions.chooseLocalAction(key, { type: 'nominate' })}
          >
            Back {player.name}
          </button>
          <details className="desk-sidebar-local-disclosure">
            <summary>Endorse another candidate</summary>
            <p className="desk-sidebar-local-copy">
              Your candidate withdraws and asks supporters to back your choice.
            </p>
            <div className="desk-sidebar-local-form">
              <div>
                <label htmlFor={endorsementId} className="desk-sidebar-sr-only">Candidate to endorse</label>
                <select
                  id={endorsementId}
                  className="site-input desk-sidebar-local-select"
                  value={endorsement}
                  onChange={event => setEndorsement(event.target.value)}
                >
                  <option value="">Choose a candidate</option>
                  {contenders.map(nominee => (
                    <option value={nominee.id} key={nominee.id}>{nominee.name} · {nominee.party}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="desk-sidebar-local-btn"
                disabled={!contenders.some(nominee => nominee.id === endorsement)}
                onClick={() => actions.chooseLocalAction(key, { type: 'endorse', nomineeId: endorsement })}
              >
                Confirm endorsement
              </button>
            </div>
          </details>
        </div>
      )}
      {canCampaign && (
        <div className="desk-sidebar-local-block">
          <p className="desk-sidebar-local-copy">
            A local campaign can steadily build support. A national leader’s visit might draw a crowd or overshadow the nominee.
          </p>
          <div className="desk-sidebar-local-tactics">
            <button
              type="button"
              className="desk-sidebar-local-btn"
              onClick={() => actions.chooseLocalAction(key, { type: 'tactic', tactic: 'local' })}
            >
              {city.pledge}
            </button>
            <button
              type="button"
              className="desk-sidebar-local-btn"
              onClick={() => actions.chooseLocalAction(key, { type: 'tactic', tactic: 'visit' })}
            >
              Send your national leader
            </button>
          </div>
        </div>
      )}
      {race.entry && !canCampaign && (
        <p className="desk-sidebar-local-status" role="status">
          {race.entry.type === 'endorse'
            ? (endorsed
              ? `Endorsing ${endorsed.name}.`
              : 'The endorsed candidate has left the race. Your local branch will run its own candidate.')
            : race.tactic === 'local'
              ? 'Your nominee is campaigning on the local issue.'
              : race.tactic === 'visit'
                ? 'Your national leader is due to visit.'
                : 'Your party is backing its local nominee.'}
        </p>
      )}
    </section>
  );
}

function Count({ result, collapsible = true }: { result: LocalResult; collapsible?: boolean }) {
  const body = (
    <>
      <ul className="desk-sidebar-local-list">
        {result.standings.map(({ nominee, share }) => (
          <li key={nominee.id} className="desk-sidebar-local-candidate">
            <span className="desk-sidebar-local-candidate-name">
              <span
                aria-hidden="true"
                className="desk-sidebar-local-dot"
                style={{ backgroundColor: nominee.colour }}
              />
              {nominee.name} · {nominee.party}
            </span>
            <span className="desk-sidebar-local-mono">{share.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
      <p className="desk-sidebar-local-turnout">{(result.turnout * 100).toFixed(1)}% turnout</p>
    </>
  );
  if (!collapsible) {
    return (
      <div className="desk-sidebar-local-count desk-sidebar-local-count-static">
        <p className="desk-sidebar-local-result-summary">
          {campaignDate(result.week)} · {result.standings[0].nominee.name} won
        </p>
        {body}
      </div>
    );
  }
  return (
    <details className="desk-sidebar-local-disclosure desk-sidebar-local-count">
      <summary className="desk-sidebar-local-result-summary">
        {campaignDate(result.week)} · {result.standings[0].nominee.name} won
      </summary>
      {body}
    </details>
  );
}

export default function LocalElectionsPanel() {
  const { state } = useGame();
  const data = state.localElections;
  if (!data) return null;
  const cities = localCities(state.country);
  const race = data.race;
  const latest = data.history.at(-1);
  const activeCity = cities.find(city => city.id === race?.cityId);
  const newResult = latest?.week === localWeek(state) ? latest : undefined;
  const recentCity = cities.find(city => city.id === newResult?.cityId);
  const title = `Local elections${activeCity ? ` · ${activeCity.name}` : recentCity ? ` · ${recentCity.name} result` : ''}`;
  return (
    <section className="desk-sidebar-local" aria-label="Local elections">
      <h3 className="desk-sidebar-local-heading">{title}</h3>
      {race && <RaceControls key={localRaceKey(race)} race={race} />}
      {newResult && <Count result={newResult} />}
      <details className="desk-sidebar-local-disclosure desk-sidebar-local-archive">
        <summary>Mayors and past results</summary>
        <p className="desk-sidebar-local-note">Fictional mayoral contests in this campaign.</p>
        <ul className="desk-sidebar-local-city-list">
          {cities.map(city => {
            const mayor = data.mayors[city.id];
            return (
              <li key={city.id} className="desk-sidebar-local-city">
                <strong className="desk-sidebar-local-city-name">{city.name}</strong>
                {mayor && (
                  <p className="desk-sidebar-local-mayor">
                    <span
                      aria-hidden="true"
                      className="desk-sidebar-local-dot"
                      style={{ backgroundColor: mayor.colour }}
                    />
                    {city.title} {mayor.name} · {mayor.party}
                  </p>
                )}
                {data.history
                  .filter(result => result.cityId === city.id)
                  .reverse()
                  .map(result => <Count key={result.week} result={result} collapsible={false} />)}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}
