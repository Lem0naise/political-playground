import { campaignWeekAt } from '@/lib/campaignCalendar';
import { campaignPolicyOptions } from '@/lib/campaignPolicies';
import { getEngineState, scheduleIdeologyEffects } from '@/lib/gameEngine';
import { newsItem } from '@/lib/newsroom';
import { normalizedSalienceWeights } from '@/lib/partyPlatform';
import { summarizeBlocMemberValues } from '@/lib/voterBlocs';
import { EVENT_EFFECT_MULTIPLIER, VALUES, type BlocStatistics, type Candidate, type Country, type GameState,
  type NewsItem, type PendingAiPolicy, type VoterBloc } from '@/types/game';

const LEADERSHIP_PLEDGE_CHANCE = 0.5;
const LEADERSHIP_PLEDGE_DELAY = 2;
const BLOC_SUPPORT_POLLS = 4;
const MIN_GAP_REDUCTION = 4;

function policyParty(candidates: readonly Candidate[], pledge: PendingAiPolicy) {
  return candidates.find(candidate => !candidate.is_player && candidate.id === pledge.partyId
    && candidate.party === pledge.party && candidate.name === pledge.leader);
}

export function retainAiLeadershipPolicies(pledges: readonly PendingAiPolicy[], candidates: readonly Candidate[]) {
  return pledges.filter(pledge => policyParty(candidates, pledge));
}

export function scheduleAiLeadershipPolicies(
  pledges: readonly PendingAiPolicy[], outgoing: readonly Candidate[], incoming: readonly Candidate[], week: number,
  random = Math.random,
) {
  const retained = retainAiLeadershipPolicies(pledges, incoming);
  for (const candidate of incoming) {
    if (candidate.is_player) continue;
    const predecessor = outgoing.find(party => party.id === candidate.id && party.party === candidate.party);
    if (!predecessor || predecessor.is_player || predecessor.name === candidate.name || random() >= LEADERSHIP_PLEDGE_CHANCE) continue;
    retained.push({ partyId: candidate.id, party: candidate.party, leader: candidate.name, week: week + LEADERSHIP_PLEDGE_DELAY });
  }
  return retained;
}

function recentBlocPolls(state: GameState): BlocStatistics[][] {
  const previous = (state.pastPollingTerms ?? []).slice(-BLOC_SUPPORT_POLLS)
    .flatMap(term => term.blocs?.slice(-BLOC_SUPPORT_POLLS) ?? []);
  const current = state.blocStatsHistory?.slice(-BLOC_SUPPORT_POLLS) ?? [];
  if (!current.length && state.currentPoll > 0 && state.blocStats?.length) current.push(state.blocStats);
  const recent = [...previous, ...current].slice(-BLOC_SUPPORT_POLLS);
  return recent.length ? recent : [state.blocStats ?? []];
}

function strongestBloc(party: string, blocs: VoterBloc[], polls: BlocStatistics[][]) {
  let target: VoterBloc | undefined;
  let highestSupport = 0;
  for (const bloc of blocs) {
    if (bloc.weight <= 0) continue;
    const shares = polls.flatMap(rows => {
      const percentages = rows.find(row => row.blocId === bloc.id)?.percentages;
      const share = percentages && Object.hasOwn(percentages, party) ? percentages[party] : undefined;
      return share === undefined || !Number.isFinite(share) ? [] : [share];
    });
    if (!shares.length) continue;
    const support = shares.reduce((total, share) => total + share, 0) / shares.length;
    if (support > highestSupport) {
      target = bloc;
      highestSupport = support;
    }
  }
  return target;
}

function choosePolicy(state: GameState, candidate: Candidate, bloc: VoterBloc, memberValues: VoterBloc['center']) {
  const weights = normalizedSalienceWeights(bloc.salience);
  let best: ReturnType<typeof campaignPolicyOptions>[number] & { axis: typeof VALUES[number] } | undefined;
  let bestGain = 0;
  for (const [index, axis] of VALUES.entries()) {
    if (candidate.ideologyDrift?.axisKey === axis || candidate.eventDrifts?.some(drift => drift.axisKey === axis)) continue;
    const position = candidate.vals[index];
    const gap = Math.abs(memberValues[axis] - position);
    if (gap < MIN_GAP_REDUCTION || weights[index] === 0) continue;
    for (const policy of campaignPolicyOptions(state, axis)) {
      const after = Math.max(-100, Math.min(100, position + policy.effect * EVENT_EFFECT_MULTIPLIER));
      const nextGap = Math.abs(memberValues[axis] - after);
      const gain = weights[index] * (gap ** 2 - nextGap ** 2);
      if (gap - nextGap >= MIN_GAP_REDUCTION && gain > bestGain) {
        best = { ...policy, axis };
        bestGain = gain;
      }
    }
  }
  return best;
}

/** Apply the same pledge drift as the player's policies before this week's ballot. */
export function advanceAiLeadershipPolicies(state: GameState, candidates: Candidate[], data: number[][], country: Country) {
  const week = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  const valid = retainAiLeadershipPolicies(state.pendingAiPolicies ?? [], candidates);
  const pending = valid.filter(pledge => pledge.week > week);
  const due = valid.filter(pledge => pledge.week <= week);
  const news: NewsItem[] = [];
  const blocs = country.blocs ?? [];
  if (!due.length || !blocs.length) return { pending, news };

  const members = summarizeBlocMemberValues(data, blocs, getEngineState().voterBlocIds);
  const polls = recentBlocPolls(state);
  for (const pledge of due) {
    const candidate = policyParty(candidates, pledge);
    const bloc = strongestBloc(pledge.party, blocs, polls);
    const values = bloc && members.get(bloc.id);
    if (!candidate || !bloc || !values) continue;
    const policy = choosePolicy(state, candidate, bloc, values);
    if (!policy) continue;

    scheduleIdeologyEffects(candidate, { [policy.axis]: policy.effect });
    const blocName = polls.flat().find(row => row.blocId === bloc.id)?.blocName;
    news.push(newsItem(`${candidate.name} pledges to ${policy.title[0].toLowerCase()}${policy.title.slice(1)}`, {
      id: `ai-policy:${week}:${candidate.id}`,
      category: 'policy',
      priority: 'high',
      detail: `${candidate.party}'s new leader is courting ${blocName ?? 'the party’s strongest voter bloc'}.`,
    }));
  }
  return { pending, news };
}
