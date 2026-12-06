import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { CAMPAIGN_POLICY_ISSUES, getCampaignPolicy } from '@/lib/campaignPolicies';
import {
  cloneCandidate, executePartyMerger, executePartySplit, getEngineState, partySplitChance, partySupporterValues, scheduleIdeologyEffects,
  type PartyLoyalty,
} from '@/lib/gameEngine';
import { newsItem, partyMergerDetail, partySplitDetail } from '@/lib/newsroom';
import { calculateIdeologySimilarity, generateMergedPartyNames } from '@/lib/partyMerger';
import { resolvePartyNameLexicon } from '@/lib/partyNames';
import { getGovernmentParties, splitShock } from '@/lib/roleEngine';
import { getElectionWeek } from '@/lib/snapElection';
import {
  PARTY_NAME_MAX_LENGTH, VALUES, type Candidate, type Event, type GameState, type NewsItem,
  type PartyFactionDispute, type PartyMergerOffer, type PlayerPartyPolitics, type PollingSnapshot,
} from '@/types/game';

export const MERGER_OFFER_WEEKS = 3;
export const MERGER_PARTNER_COOLDOWN = 20;
const MERGER_COOLDOWN = 8;
const FACTION_COOLDOWN = 26;
const PLAYER_SPLIT_MULTIPLIER = 0.25;
const AI_APPROACH_CHANCE = 0.012;

export type MergerCommand = { type: 'propose'; partnerId: number; name?: string }
  | { type: 'accept'; partnerId: number; week: number; name?: string }
  | { type: 'decline' | 'withdraw'; partnerId: number; week: number };

const now = (state: GameState) => campaignWeekAt(state.completedCampaignWeeks, state.currentPoll);
const shareOf = (state: GameState, party: Candidate) => state.previousPollResults[party.party] ?? party.poll_percentage ?? 0;
const issue = (axis: PartyFactionDispute['axis']) =>
  (CAMPAIGN_POLICY_ISSUES.find(entry => entry.axis === axis)?.label ?? 'party policy').toLowerCase();

function partyPoliticsWindow(state: GameState) {
  return state.phase === 'campaign' && !state.coalitionState && !state.governmentCollapse && !state.snapElection
    && state.currentPoll >= 3 && getElectionWeek(state) - state.currentPoll >= 4;
}

function canMergeParties(state: GameState, player: Candidate, partner: Candidate) {
  const government = getGovernmentParties(state);
  const inOffice = government.includes(player.party);
  return player.id !== partner.id && !partner.is_player && state.candidates.length > 2
    && inOffice === government.includes(partner.party)
    // A merger headed by the player cannot displace the sitting head of government.
    && (!inOffice || (!!state.incumbentCabinet && government[0] !== partner.party));
}

function fitFor(state: GameState, player: Candidate, partner: Candidate) {
  const similarity = calculateIdeologySimilarity(player, partner);
  const gaps = VALUES.map((_, i) => Math.abs(player.vals[i] - partner.vals[i]));
  const gap = Math.max(...gaps);
  const playerShare = shareOf(state, player);
  const partnerShare = shareOf(state, partner);
  const baseline = state.pollingHistory.slice(-8, -2)
    .find(poll => poll.percentages[partner.party] !== undefined)?.percentages[partner.party] ?? partnerShare;
  const underPressure = partnerShare < 8 && baseline - partnerShare >= 1;
  const objection = gap > (underPressure ? 65 : 55)
    ? `said the parties were too far apart on ${issue(VALUES[gaps.indexOf(gap)])}.`
    : similarity < (underPressure ? 0.70 : 0.74)
      ? 'said the parties disagreed on too much of the proposed platform.'
      : playerShare <= 0 || partnerShare > playerShare * (underPressure ? 1.25 : 1.08)
        ? 'said their party had enough support to keep its own leader.'
        : undefined;
  return {
    similarity, gap, objection,
    credible: similarity >= 0.66 && gap <= 78 && partnerShare > 0,
    willing: objection === undefined,
  };
}

export function mergerPartners(state: GameState) {
  const player = state.candidates.find(party => party.is_player);
  const politics = state.playerPartyPolitics;
  const week = now(state);
  if (!player || !partyPoliticsWindow(state) || politics?.merger || politics?.dispute
    || week < (politics?.nextMergerWeek ?? 0) || state.pendingEventContext?.source === 'crisis') return [];
  return state.candidates.filter(partner => canMergeParties(state, player, partner)
    && !(politics?.recentApproaches ?? []).some(entry => entry.partyId === partner.id && week - entry.week < MERGER_PARTNER_COOLDOWN))
    .map(partner => ({ partner, fit: fitFor(state, player, partner) }))
    .filter(({ fit }) => fit.credible)
    .sort((a, b) => b.fit.similarity - a.fit.similarity || a.partner.party.localeCompare(b.partner.party));
}

function reservedPartyNames(state: GameState) {
  return [
    ...state.candidates.map(party => party.party),
    ...Object.keys(state.initialPollResults),
    ...state.pollingHistory.flatMap(poll => Object.keys(poll.percentages)),
    ...(state.pastPollingTerms ?? []).flatMap(term => term.polls.flatMap(poll => Object.keys(poll.percentages))),
  ];
}

const mergerNameKey = (name: string) => name.trim().normalize('NFC').toLowerCase();

export function mergerNameError(state: GameState, player: Candidate, name: string) {
  const trimmed = name.trim();
  if (trimmed === player.party) return undefined;
  if (!trimmed) return 'Enter a party name.';
  if (trimmed.length > PARTY_NAME_MAX_LENGTH) return `Use at most ${PARTY_NAME_MAX_LENGTH} characters.`;
  if (reservedPartyNames(state).some(existing => mergerNameKey(existing) === mergerNameKey(trimmed))) {
    return 'This name already belongs to a current or former party.';
  }
}

export function campaignMergerNameSuggestions(
  state: GameState, player: Candidate, partner: Candidate, platform: readonly number[], random = Math.random,
) {
  const used = new Set(reservedPartyNames(state).map(mergerNameKey));
  return generateMergedPartyNames(player, partner, resolvePartyNameLexicon(state.country).nouns, random, platform)
    .filter(name => name.length <= PARTY_NAME_MAX_LENGTH && !used.has(mergerNameKey(name)));
}

export function mergerTerms(state: GameState, player: Candidate, partner: Candidate) {
  const playerShare = shareOf(state, player);
  const partnerShare = shareOf(state, partner);
  // Leave a smaller party enough say in the deal to make a genuine compromise.
  const weight = Math.max(0.25, Math.min(0.8, playerShare / (playerShare + partnerShare || 1)));
  // Keep the preview and submitted agreement identical without using simulation randomness.
  let seed = Math.imul(player.id + 1, 16777619) ^ partner.id;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const platform = player.vals.map((value, index) => Math.round(value * weight + partner.vals[index] * (1 - weight)));
  const suggestions = campaignMergerNameSuggestions(state, player, partner, platform, random);
  const name = playerShare >= partnerShare * 1.4 ? player.party
    : suggestions[0] ?? player.party;
  return { name, platform };
}

function makeOffer(state: GameState, player: Candidate, partner: Candidate, stage: 'requested' | 'offered'): PartyMergerOffer {
  const week = now(state);
  return {
    playerId: player.id, playerParty: player.party, partnerId: partner.id, partnerParty: partner.party,
    ...mergerTerms(state, player, partner), stage, week, expires: week + MERGER_OFFER_WEEKS,
  };
}

export const mergerOfferNewsId = (offer: PartyMergerOffer) => `party-merger-offer:${offer.week}:${offer.partnerId}`;

export function mergerOfferParties(state: GameState, offer: PartyMergerOffer) {
  const player = state.candidates.find(party => party.is_player && party.id === offer.playerId && party.party === offer.playerParty);
  const partner = state.candidates.find(party => !party.is_player && party.id === offer.partnerId && party.party === offer.partnerParty);
  return player && partner && canMergeParties(state, player, partner) ? { player, partner } : undefined;
}

function closeMerger(politics: PlayerPartyPolitics, offer: PartyMergerOffer, week: number): PlayerPartyPolitics {
  return {
    ...politics, merger: undefined, nextMergerWeek: week + MERGER_COOLDOWN,
    recentApproaches: [...(politics.recentApproaches ?? []).filter(entry =>
      entry.partyId !== offer.partnerId && week - entry.week < MERGER_PARTNER_COOLDOWN), { partyId: offer.partnerId, week }],
  };
}

export function negotiatePlayerMerger(state: GameState, command: MergerCommand): GameState {
  const politics = state.playerPartyPolitics ?? {};
  const offer = politics.merger;
  const week = now(state);
  if (command.type === 'propose') {
    const player = state.candidates.find(candidate => candidate.is_player);
    const match = mergerPartners(state).find(({ partner }) => partner.id === command.partnerId);
    if (!player || !match || (command.name !== undefined && mergerNameError(state, player, command.name))) return state;
    const merger = makeOffer(state, player, match.partner, 'requested');
    return { ...state, playerPartyPolitics: { ...politics, merger: { ...merger, name: command.name?.trim() ?? merger.name } } };
  }
  if (state.phase !== 'campaign' || !offer || offer.partnerId !== command.partnerId || offer.week !== command.week) return state;
  if ((command.type === 'decline' && offer.stage === 'offered') || (command.type === 'withdraw' && offer.stage === 'requested')) {
    return { ...state, playerPartyPolitics: closeMerger(politics, offer, week) };
  }
  if (command.type !== 'accept' || offer.stage !== 'offered' || week >= offer.expires || !partyPoliticsWindow(state)
    || politics.dispute) return state;
  const parties = mergerOfferParties(state, offer);
  const name = command.name?.trim() ?? offer.name;
  if (!parties || mergerNameError(state, parties.player, name)) return state;
  return { ...state, playerPartyPolitics: { ...politics, merger: { ...offer, name, stage: 'agreed' } } };
}

type RosterChange = {
  names: ReadonlyMap<string, string>;
  candidates: Candidate[];
  loyalty: PartyLoyalty;
  history: NonNullable<PollingSnapshot['playerPartyChange']>;
  shock?: number;
};

type PartyPoliticsStep = {
  politics: PlayerPartyPolitics | undefined;
  news: NewsItem[];
  change?: RosterChange;
};

export function advancePlayerPartyPolitics(state: GameState, nextPoll: number): PartyPoliticsStep {
  const politics = state.playerPartyPolitics;
  const result: PartyPoliticsStep = { politics, news: [] };
  if (!politics) return result;
  const week = now(state) + 1;
  const offer = politics.merger;
  if (offer) {
    const parties = mergerOfferParties(state, offer);
    const nameTaken = state.candidates.some(party => party.id !== offer.playerId
      && mergerNameKey(party.party) === mergerNameKey(offer.name));
    const permitted = partyPoliticsWindow(state) && nextPoll <= getElectionWeek(state) - 3 && !nameTaken;
    const paper = (text: string, detail?: string) => newsItem(text, {
      id: `party-merger:${week}:${offer.partnerId}`, priority: 'high', category: 'merger', detail,
    });
    if (!permitted || !parties || (week >= offer.expires && offer.stage === 'offered')) {
      result.politics = closeMerger(politics, offer, week);
      result.news.push(paper(`Merger talks between ${offer.playerParty} and ${offer.partnerParty} lapse`,
        !permitted ? 'The parties can no longer complete the proposed agreement in this campaign.' : 'The deadline passed without an agreement.'));
      return result;
    }
    if (offer.stage === 'offered') return result;
    const { player, partner } = parties;
    const { objection } = fitFor(state, player, partner);
    if (objection) {
      result.politics = closeMerger(politics, offer, week);
      result.news.push(paper(`${partner.party} declines merger with ${player.party}`,
        `${partner.name} ${objection}`));
      return result;
    }
    return { ...resolvePartyMerger(state, player, partner, offer), politics: closeMerger(politics, offer, week) };
  }

  const dispute = politics.dispute;
  if (!dispute?.due || week < dispute.due) return result;
  result.politics = { ...politics, dispute: undefined, nextDisputeWeek: week + FACTION_COOLDOWN };
  const player = state.candidates.find(party => party.is_player && party.id === dispute.partyId);
  const debug = import.meta.env.DEV && dispute.debug === true;
  if (!player || (debug ? nextPoll >= getElectionWeek(state)
    : !partyPoliticsWindow(state) || nextPoll > getElectionWeek(state) - 3)) {
    result.politics.nextDisputeWeek = week + 8;
    result.news.push(newsItem('Factional talks shelved as the campaign moves on', {
      id: `party-faction:${week}:lapsed`, category: 'split', priority: 'high',
    }));
    return result;
  }
  if (dispute.outcome === 'settle') {
    result.politics.nextDisputeWeek = week + 12;
    result.news.push(newsItem(`${player.party} dissidents agree to stay`, {
      id: `party-faction:${week}:settled`, category: 'split', priority: 'high',
      detail: `The dispute over ${issue(dispute.axis)} ends without a change in the party's platform.`,
    }));
    return result;
  }
  const forced = resolvePartyFracture(state, player, dispute.axis, dispute.direction, dispute.outcome === 'breakaway', debug);
  if (forced.change) return { ...forced, politics: result.politics };
  result.politics.nextDisputeWeek = week + 12;
  result.news.push(newsItem(`${player.party} faction drops its threat to leave`, {
    id: `party-faction:${week}:settled`, category: 'split', priority: 'high',
  }));
  return result;
}

export function resolvePartyMerger(
  state: GameState, leader: Candidate, partner: Candidate, terms = mergerTerms(state, leader, partner),
): PartyPoliticsStep {
  const { name, platform } = terms;
  const merged = executePartyMerger(state.candidates, leader, partner, shareOf(state, leader), shareOf(state, partner), name, platform);
  const successor = merged.candidates.find(candidate => candidate.party === name)!;
  return {
    politics: state.playerPartyPolitics,
    change: {
      candidates: merged.candidates,
      names: new Map([[leader.party, name], [partner.party, name]]),
      loyalty: new Map([[leader.id, new Map([[successor.id, name === leader.party ? 1 : 0.85]])],
        [partner.id, new Map([[successor.id, 0.55]])]]),
      history: { kind: 'merger', predecessors: [leader.party, partner.party], successors: [name] },
    },
    news: merged.news.map((text, index) => newsItem(text, {
      id: `party-merger:${now(state) + 1}:${index}`, priority: index === 0 ? 'critical' : 'high', category: 'merger',
      detail: index === 0 ? partyMergerDetail(leader.party, partner.party, state.previousPollResults) : undefined,
    })),
  };
}

export function resolvePartyFracture(
  state: GameState, parent: Candidate, axis: PartyFactionDispute['axis'], direction: -1 | 1, breakaway: boolean, debug = false,
): PartyPoliticsStep {
  const result: PartyPoliticsStep = { politics: state.playerPartyPolitics, news: [] };
  const week = now(state) + 1;
  const split = executePartySplit(state.candidates, parent, shareOf(state, parent),
    state.country, state.blocStats, state.countryData, state.votingData, {
      fracture: { axisKey: axis, direction }, breakaway, reservedNames: reservedPartyNames(state), debug,
    });
  if (!split.splitInfo) return result;
  const successor = split.splitInfo.isBreakaway ? split.candidates.find(party => party.id === parent.id)!
    : split.candidates.find(party => party.party === split.splitInfo?.newParties[0])!;
  const rebel = split.candidates.at(-1)!;
  result.change = {
    candidates: split.candidates.map(party => party.id === successor.id
      ? { ...party, leaderCooldown: Math.max(party.leaderCooldown ?? 0, 6), leadershipBaseline: undefined } : party),
    names: new Map([[parent.party, successor.party]]),
    loyalty: new Map([[parent.id, new Map([[successor.id, breakaway ? 0.88 : 0.7], [rebel.id, breakaway ? 0.4 : 0.6]])]]),
    history: { kind: breakaway ? 'breakaway' : 'split', predecessors: [parent.party], successors: [successor.party, rebel.party] },
    shock: splitShock(getGovernmentParties(state), parent.party, state.previousPollResults, breakaway),
  };
  const detail = partySplitDetail(parent.party, state.previousPollResults[parent.party],
    getGovernmentParties(state).includes(parent.party), breakaway);
  result.news.push(...split.news.map((text, index) => newsItem(text, {
    id: `party-faction:${week}:${index}`, category: 'split', priority: index === 0 ? 'critical' : 'high',
    detail: index === 0 ? detail : undefined,
  })));
  return result;
}

function factionPressure(state: GameState, previous: GameState, player: Candidate) {
  const previousPlayer = previous.playerCandidate;
  const current = shareOf(state, player);
  const recent = state.pollingHistory.slice(-7).map(poll => poll.percentages[player.party]);
  if (!previousPlayer || current < 8 || recent.length < 6 || recent.some(share => share === undefined)) return;
  const opening = (recent[0] + recent[1] + recent[2]) / 3;
  const latest = recent.slice(-3).reduce((a, b) => a + b, 0) / 3;
  if (opening - latest < Math.max(0.75, opening * 0.04) || current > opening - 0.5) return;
  const policy = getCampaignPolicy(previous.pendingPolicyId);
  const supporters = partySupporterValues(state.votingData, state.countryData, player.id);
  const choices = getEngineState().lastChoices ?? [];
  const electorateSupport = 100 * choices.filter(id => id === player.id).length / Math.max(1, choices.length);
  const blocs = (state.blocStats ?? []).flatMap(stats => {
    const centre = supporters.get(stats.blocId);
    return centre ? [{ centre, support: stats.weight * (stats.percentages[player.party] ?? 0) }] : [];
  });
  const pressure = player.vals.map((value, index) => {
    const axis = VALUES[index];
    const shifts = previousPlayer.eventDrifts?.filter(drift => drift.axisIndex === index) ?? [];
    const move = shifts.reduce((sum, drift) => sum + drift.weeklyShift * drift.totalWeeks, 0)
      + (policy?.axis === axis ? policy.effect : 0);
    if (Math.abs(value) <= 94 && Math.abs(move) >= 12) {
      return { axis, direction: (move < 0 ? 1 : -1) as -1 | 1, cause: 'policy' as const, score: Math.abs(move) + 50 };
    }
    const negative = blocs.filter(bloc => bloc.centre[axis] <= value - 12).reduce((sum, bloc) => sum + bloc.support, 0);
    const positive = blocs.filter(bloc => bloc.centre[axis] >= value + 12).reduce((sum, bloc) => sum + bloc.support, 0);
    if (Math.abs(value) <= 94 && electorateSupport > 0 && Math.min(negative, positive) >= electorateSupport * 0.10) {
      return { axis, direction: (positive > negative ? 1 : -1) as -1 | 1, cause: 'blocs' as const, score: negative + positive };
    }
  });
  return pressure.filter(value => value !== undefined).sort((a, b) => b.score - a.score)[0];
}

export function factionEvent(player: Candidate, dispute: PartyFactionDispute): Event {
  const topic = issue(dispute.axis);
  return {
    title: `${player.party} faces a faction revolt over ${topic}`,
    description: dispute.cause === 'policy'
      ? 'A group of party organisers says the leadership’s recent shift has left its supporters behind. They want a change of course before deciding whether to stay.'
      : 'Two wings of the party are pulling in different directions. Local organisers threaten to leave unless the leadership meets them partway.',
    choices: [
      { text: `Make a concession on ${topic} to keep the party together.`, effect: { [dispute.axis]: dispute.direction * 12 }, boost: 0 },
      { text: 'Hold the line and let the dissidents decide whether to stay.', effect: {}, boost: 0 },
    ],
  };
}

export function factionWarning(party: Candidate, dispute: PartyFactionDispute) {
  return newsItem(`${party.party} factions clash over ${issue(dispute.axis)}`, {
    id: `party-faction:${dispute.week}:warning`, category: 'split', priority: 'critical',
  });
}

export function partyPoliticsDiagnostics(state: GameState) {
  const available = new Set(mergerPartners(state).map(({ partner }) => partner.id));
  const splits = state.candidates.map(party => {
    const base = partySplitChance(party, state.pollingHistory.slice(0, -1), shareOf(state, party));
    const chance = party.is_player ? base * PLAYER_SPLIT_MULTIPLIER : base;
    return { party, chance, pressure: party.is_player ? !!factionPressure(state, state, party) : undefined };
  }).sort((a, b) => b.chance - a.chance);
  const pairs = state.candidates.flatMap((first, i) => state.candidates.slice(i + 1).map(second => {
    const player = first.is_player ? first : second.is_player ? second : undefined;
    const partner = player === first ? second : first;
    const similarity = calculateIdeologySimilarity(first, second);
    const fit = player && fitFor(state, player, partner);
    const status = fit ? !available.has(partner.id) ? 'Talks unavailable'
      : fit.willing ? 'Would consider terms' : 'Likely to refuse'
      : state.candidates.length > 2 && similarity > 0.92 && Math.max(shareOf(state, first), shareOf(state, second)) >= 2
        ? 'AI merger candidate' : 'Below AI eligibility';
    return { first, second, similarity, status };
  })).sort((a, b) => b.similarity - a.similarity);
  return { splits, pairs };
}

export function openPlayerPartyPolitics(state: GameState, previous: GameState, allowDecision: boolean, random = Math.random) {
  const politics = state.playerPartyPolitics ?? {};
  const player = state.candidates.find(party => party.is_player);
  const week = now(state);
  if (!player || !partyPoliticsWindow(state) || politics.dispute || politics.merger) return;
  const room = getElectionWeek(state) - state.currentPoll;
  if (allowDecision && room >= 6 && week >= (politics.nextDisputeWeek ?? 0)) {
    const pressure = factionPressure(state, previous, player);
    const chance = partySplitChance(player, previous.pollingHistory, shareOf(state, player)) * PLAYER_SPLIT_MULTIPLIER;
    if (pressure && random() < chance) {
      const roll = random();
      const dispute: PartyFactionDispute = {
        partyId: player.id, axis: pressure.axis, direction: pressure.direction, cause: pressure.cause,
        week, outcome: roll < 0.2 ? 'settle' : roll < 0.84 ? 'breakaway' : 'split',
      };
      return { politics: { ...politics, dispute }, event: factionEvent(player, dispute),
        news: factionWarning(player, dispute) };
    }
  }
  if (room < MERGER_OFFER_WEEKS + 4) return;
  const match = mergerPartners(state).find(({ fit }) => fit.willing);
  if (!match || random() >= AI_APPROACH_CHANCE) return;
  const merger = makeOffer(state, player, match.partner, 'offered');
  return { politics: { ...politics, merger }, event: undefined, news: newsItem(
    `${merger.partnerParty} approaches ${merger.playerParty} about a merger`, {
      id: mergerOfferNewsId(merger), category: 'merger', priority: 'high',
      detail: `The offer is open until ${campaignDate(merger.expires)}.`,
    }) };
}

export function respondToFaction(state: GameState, choice: number): GameState {
  const politics = state.playerPartyPolitics;
  const dispute = politics?.dispute;
  const player = state.playerCandidate;
  if (state.phase !== 'campaign' || state.pendingEventContext?.source !== 'faction'
    || !player || !politics || !dispute || dispute.partyId !== player.id || dispute.due
    || (choice !== 0 && choice !== 1)) return state;
  const updated = cloneCandidate(player);
  const week = now(state);
  const compromise = choice === 0;
  if (compromise) scheduleIdeologyEffects(updated, { [dispute.axis]: dispute.direction * 12 });
  const report = newsItem(compromise
    ? `${player.party} agrees a compromise on ${issue(dispute.axis)}`
    : `${player.party} leadership stands firm as faction talks continue`, {
    id: `party-faction:${week}:response`, category: 'split', priority: 'high',
  });
  return {
    ...state,
    playerCandidate: updated,
    candidates: state.candidates.map(party => party.id === updated.id ? updated : party),
    pendingPlayerEvent: null, pendingEventContext: null,
    pendingNews: [...(state.pendingNews ?? []), report],
    playerPartyPolitics: compromise ? { ...politics, dispute: undefined, nextDisputeWeek: week + 12 }
      : { ...politics, dispute: { ...dispute, due: week + (dispute.outcome === 'split' ? 2 : 1) } },
  };
}
