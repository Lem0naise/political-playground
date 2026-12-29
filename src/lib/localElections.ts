import cityData from '@/data/localElections.json';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { placesIn } from '@/lib/places';
import { STANDING_CLAMP, type GameState, type NewsItem, type RegionalEffect } from '@/types/game';
import type { LocalCommand, LocalElectionsState, LocalNominee, LocalRace, LocalResult } from '@/types/localElections';

type City = (typeof cityData.BELGIUM)[number];
const citiesByCountry: Record<string, City[]> = cityData;
const RACE_WEEKS = 3;
const HISTORY_LIMIT = 40;
const LOCAL_LIST = 'civic';
const playerOnBallot = (race: LocalRace, state: GameState) => race.nominees.find(nominee =>
  nominee.id === race.playerNomineeId && state.candidates.some(party =>
    party.is_player && party.id === nominee.partyId && party.party === nominee.party));

export const localCities = (country: string) => citiesByCountry[country] ?? [];
export const localWeek = (state: Pick<GameState, 'completedCampaignWeeks' | 'currentPoll'>) =>
  campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);

function variation(seed: number, key: string) {
  let hash = seed ^ 0x811c9dc5;
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

function localSupport(state: GameState, city: City, party: string) {
  const national = state.pollResults.find(row => row.candidate.party === party)?.percentage ?? 0;
  const bloc = state.blocStats?.find(row => row.blocId === city.blocId);
  // Bloc shares include abstention. Compare both inputs as shares of votes cast.
  const anchor = bloc && bloc.turnout > 0 ? (bloc.percentages[party] ?? 0) / bloc.turnout : national;
  return national * 0.4 + anchor * 0.6;
}

function ballotScore(state: GameState, city: City, nominee: LocalNominee, incumbent?: LocalNominee) {
  const support = nominee.partyId === undefined ? 10 : Math.max(0.5, localSupport(state, city, nominee.party));
  // Local organisation and personal votes give smaller slates more room than national support alone.
  return Math.pow(support, 0.86) * (nominee.name === incumbent?.name && nominee.party === incumbent.party ? 1.15 : 1);
}

function nomineesFor(state: GameState, city: City, seed: number, week: number, incumbent?: LocalNominee) {
  const ranked = [...state.candidates].sort((a, b) =>
    localSupport(state, city, b.party) - localSupport(state, city, a.party));
  const parties = ranked.filter((party, index) => index < 3 || party.is_player
    || (party.id === incumbent?.partyId && party.party === incumbent.party));
  const reserved = new Set(state.candidates.map(party => party.name));
  if (incumbent) reserved.add(incumbent.name);
  const names = [...city.nominees].sort((a, b) =>
    variation(seed, `${city.id}:${week}:${a}`) - variation(seed, `${city.id}:${week}:${b}`))
    .filter(name => !reserved.has(name));
  function nextName(index: number) {
    let name = names.shift() ?? `${city.nominees[index % city.nominees.length]} (${city.name})`;
    while (reserved.has(name)) name += ' Jr.';
    reserved.add(name);
    return name;
  }
  const nominees: LocalNominee[] = parties.map((party, index) => ({
    id: `party:${party.id}`, partyId: party.id, party: party.party,
    colour: /^#[0-9a-f]{6}$/i.test(party.colour) ? party.colour : '#94a3b8',
    name: party.id === incumbent?.partyId && party.party === incumbent.party ? incumbent.name : nextName(index),
  }));
  nominees.push({
    id: LOCAL_LIST, party: 'Civic list', colour: '#94a3b8',
    name: incumbent?.id === LOCAL_LIST ? incumbent.name : nextName(nominees.length),
  });
  return nominees;
}

function percentages(scores: Record<string, number>) {
  const sum = Object.values(scores).reduce((total, score) => total + score, 0);
  return Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, score / sum * 100]));
}

function openRace(state: GameState, data: LocalElectionsState, city: City, week: number): LocalRace {
  const incumbent = data.mayors[city.id];
  const nominees = nomineesFor(state, city, data.seed, week, incumbent);
  return {
    cityId: city.id,
    startWeek: week,
    voteWeek: week + RACE_WEEKS,
    nominees,
    opening: percentages(Object.fromEntries(nominees.map(nominee =>
      [nominee.id, ballotScore(state, city, nominee, incumbent)]))),
    playerNomineeId: nominees.find(nominee => nominee.partyId !== undefined && state.playerCandidate?.id === nominee.partyId)?.id,
  };
}

export function localRaceOptions(state: GameState, race: LocalRace) {
  const player = playerOnBallot(race, state);
  const week = localWeek(state);
  const entryWeek = race.entryWeek ?? race.startWeek;
  const open = state.phase === 'campaign' && state.currentPoll > 0 && week < race.voteWeek
    && !state.snapElection && !state.governmentCollapse && !!player;
  return {
    player,
    canEnter: open && !race.entry && week === entryWeek,
    canCampaign: open && race.entry?.type === 'nominate' && !race.tactic && week > entryWeek,
  };
}

export function chooseLocalAction(state: GameState, raceKey: string, command: LocalCommand): GameState {
  const data = state.localElections;
  const race = data?.race;
  if (!data || !race || raceKey !== localRaceKey(race)) return state;
  const { player, canEnter, canCampaign } = localRaceOptions(state, race);
  if (command.type === 'tactic') {
    if (!canCampaign || command.tactic !== 'local' && command.tactic !== 'visit') return state;
    return { ...state, localElections: { ...data, race: { ...race, tactic: command.tactic } } };
  }
  if (!canEnter || (command.type === 'endorse' && !race.nominees.some(nominee =>
    nominee.id === command.nomineeId && nominee.id !== player?.id
    && (nominee.partyId === undefined || state.candidates.some(party => party.id === nominee.partyId && party.party === nominee.party))))) return state;
  return { ...state, localElections: { ...data, race: { ...race, entry: command } } };
}

export const localRaceKey = (race: LocalRace) => `${race.cityId}:${race.startWeek}`;

function localNews(city: City, week: number, beat: string, text: string, detail: string): NewsItem {
  return {
    id: `local:${city.id}:${week}:${beat}`, category: 'local-election', priority: 'high',
    dateline: city.name, text, detail,
  };
}

function countRace(state: GameState, data: LocalElectionsState, race: LocalRace, city: City): LocalResult {
  const live = race.nominees.filter(nominee => nominee.partyId === undefined || state.candidates.some(party =>
    party.id === nominee.partyId && party.party === nominee.party));
  const scores = Object.fromEntries(live.map(nominee => {
    const current = ballotScore(state, city, nominee, data.mayors[city.id]);
    return [nominee.id, current * (0.83 + variation(data.seed, `${localRaceKey(race)}:${nominee.id}:count`) * 0.34)];
  }));
  const player = playerOnBallot(race, state);
  const target = race.entry?.type === 'endorse' ? race.entry.nomineeId : undefined;
  if (player && target && scores[target] !== undefined) {
    const withdrawn = scores[player.id];
    delete scores[player.id];
    scores[target] += withdrawn * 0.55;
    const otherIds = Object.keys(scores).filter(id => id !== target);
    const otherSupport = otherIds.reduce((total, id) => total + scores[id], 0);
    for (const id of otherIds) scores[id] += withdrawn * 0.18 * scores[id] / otherSupport;
  } else if (player && race.tactic) {
    // A doorstep campaign has less upside. A national visit can dominate the story
    // or crowd out the local candidate, using the race's fixed seed.
    const lift = race.tactic === 'local' ? 1.15
      : variation(data.seed, `${localRaceKey(race)}:visit`) < 0.4 ? 0.94 : 1.27;
    scores[player.id] *= lift;
  }
  const shares = percentages(scores);
  const standings = live.flatMap(nominee => shares[nominee.id] === undefined ? []
    : [{ nominee, share: shares[nominee.id] }]).sort((a, b) => b.share - a.share || a.nominee.id.localeCompare(b.nominee.id));
  const nationalTurnout = state.pollResults.reduce((sum, row) => sum + row.votes, 0) / Math.max(1, state.countryData.pop);
  const anchorTurnout = state.blocStats?.find(bloc => bloc.blocId === city.blocId)?.turnout ?? nationalTurnout;
  const turnout = 0.30 + 0.50 * Math.min(1, 0.6 * anchorTurnout + 0.4 * nationalTurnout)
    + 0.08 * (variation(data.seed, `${localRaceKey(race)}:turnout`) - 0.5);
  return { cityId: city.id, week: localWeek(state), turnout, standings };
}

function withLocalStanding(state: GameState, race: LocalRace, result: LocalResult): GameState {
  const player = playerOnBallot(race, state);
  if (!player || !race.entry) return state;
  const elected = result.standings[0].nominee;
  const ownShare = result.standings.find(row => row.nominee.id === player.id)?.share ?? 0;
  const change = race.entry.type === 'endorse' ? (elected.id === race.entry.nomineeId ? 35 : 0)
    : Math.max(-95, Math.min(125, Math.round((ownShare - (race.opening[player.id] ?? 0)) * 8
      + (elected.id === player.id && ownShare - (race.opening[player.id] ?? 0) >= 2 ? 20 : 0))));
  if (!change) return state;
  const candidates = state.candidates.map(candidate => candidate.is_player ? {
    ...candidate,
    base_utility_modifier: Math.max(-STANDING_CLAMP, Math.min(STANDING_CLAMP, (candidate.base_utility_modifier ?? 0) + change)),
  } : candidate);
  return { ...state, candidates, playerCandidate: candidates.find(candidate => candidate.is_player) ?? state.playerCandidate };
}

function withLocalRegionalBoost(
  state: GameState,
  city: City,
  winner: LocalNominee,
): Record<string, Record<string, RegionalEffect>> | undefined {
  if (winner.partyId === undefined) return state.regionalEffects;
  const place = placesIn(state.country).find(p => p.city.toLowerCase() === city.name.toLowerCase());
  const region = place?.region;
  if (!region) return state.regionalEffects;
  const currentRegion = state.regionalEffects?.[region] ?? {};
  const existing = currentRegion[winner.party];
  const merged: RegionalEffect = {
    utility: Math.min(450, (existing?.utility ?? 0) + 180),
    turnout: Math.min(0.08, (existing?.turnout ?? 0) + 0.025),
    weeks: Math.max(existing?.weeks ?? 0, 12),
    source: 'mayor',
  };
  return {
    ...(state.regionalEffects ?? {}),
    [region]: { ...currentRegion, [winner.party]: merged },
  };
}

/** Step after the national ballot so a local result can only affect later polls. */
export function advanceLocalElections(
  state: GameState, mayStart: boolean, paused: boolean, previouslyPaused = false,
): { state: GameState; news?: NewsItem } {
  const cities = localCities(state.country);
  if (!cities.length || !state.candidates.length) return { state };
  const week = localWeek(state);
  const seed = state.localElections?.seed ?? Math.floor(Math.random() * 0x100000000);
  const data = state.localElections ?? {
    seed, nextRaceWeek: week + 8 + Math.floor(variation(seed, 'first') * 5),
    mayors: Object.fromEntries(cities.map(city => {
      const nominees = nomineesFor(state, city, seed, week);
      const mayor = nominees.reduce((best, nominee) =>
        ballotScore(state, city, nominee) > ballotScore(state, city, best) ? nominee : best);
      return [city.id, mayor];
    })), history: [],
  };

  const race = data.race;
  if (race) {
    const city = cities.find(entry => entry.id === race.cityId);
    if (!city) return { state: { ...state, localElections: { ...data, race: undefined } } };
    if (paused) {
      const entryWeek = race.entryWeek ?? race.startWeek;
      const deferEntry = !race.entry && (entryWeek === week || (previouslyPaused && entryWeek === week - 1));
      return { state: { ...state, localElections: { ...data, race: {
        ...race, voteWeek: race.voteWeek + 1, entryWeek: deferEntry ? week + 1 : race.entryWeek,
      } } } };
    }
    if (week >= race.voteWeek) {
      const result = countRace(state, data, race, city);
      const [winner, runnerUp] = result.standings;
      const held = data.mayors[city.id]?.name === winner.nominee.name && data.mayors[city.id]?.party === winner.nominee.party;
      const boostedState = withLocalStanding(state, race, result);
      return {
        state: {
          ...boostedState,
          regionalEffects: withLocalRegionalBoost(boostedState, city, winner.nominee),
          localElections: {
            ...data, race: undefined, nextRaceWeek: week + 22 + Math.floor(variation(seed, `${localRaceKey(race)}:next`) * 3),
            history: [...data.history, result].slice(-HISTORY_LIMIT),
            mayors: { ...data.mayors, [city.id]: winner.nominee },
          },
        },
        news: localNews(city, week, 'count', `${winner.nominee.name} ${held ? 'holds' : 'wins'} the ${city.name} mayoralty`,
          `${winner.nominee.party} took ${winner.share.toFixed(1)}% of votes cast${runnerUp ? `, ahead of ${runnerUp.nominee.name} on ${runnerUp.share.toFixed(1)}%` : ''}. Turnout was ${(result.turnout * 100).toFixed(1)}%.`),
      };
    }
    if (week === race.voteWeek - 1) return {
      state,
      news: localNews(city, week, 'final', `Final canvass in ${city.name} before the mayoral vote`, city.context),
    };
  } else if (mayStart && !paused && week >= data.nextRaceWeek) {
    const lastHeld = new Map(data.history.map(result => [result.cityId, result.week]));
    const [city] = [...cities].sort((a, b) => (lastHeld.get(a.id) ?? 0) - (lastHeld.get(b.id) ?? 0)
      || variation(seed, a.id) - variation(seed, b.id));
    const upcoming = openRace(state, data, city, week);
    return {
      state: { ...state, localElections: { ...data, race: upcoming } },
      news: localNews(city, week, 'called', `Mayoral race opens in ${city.name} over ${city.issue}`,
        `Voting is set for ${campaignDate(upcoming.voteWeek)}. ${city.context}`),
    };
  }
  const recent = data.history.at(-1);
  const recentCity = recent && cities.find(city => city.id === recent.cityId);
  if (!paused && recent && recentCity && week === recent.week + 6) {
    const mayor = recent.standings[0].nominee;
    return {
      state,
      news: localNews(recentCity, week, 'office', `${mayor.name} opens talks on ${recentCity.issue} in ${recentCity.name}`,
        `The mayor is meeting local groups after the election. ${recentCity.context}`),
    };
  }
  return state.localElections ? { state } : { state: { ...state, localElections: data } };
}
