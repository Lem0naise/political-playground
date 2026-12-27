import type { Candidate, PollingSnapshot, PresidentialSystem, PresidentialWithdrawalEndorsement } from '@/types/game';

/** Candidates below this national vote share enter the withdrawal pressure track. */
export const PRESIDENTIAL_WITHDRAWAL_THRESHOLD = 5;
/** In a single-round (plurality) presidential election, a broader field can drop out. */
export const PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD = 10;
/** Consecutive below-threshold polls before a candidate faces public pressure to stand down. */
export const PRESIDENTIAL_WITHDRAWAL_PRESSURE_POLLS = 10;
/** Consecutive below-threshold polls before a candidate can withdraw. */
export const PRESIDENTIAL_WITHDRAWAL_POLLS = 15;
/** Per-poll chance of a pressure headline while on 10–14 low polls. */
export const PRESIDENTIAL_WITHDRAWAL_PRESSURE_CHANCE = 0.15;
/** Per-poll chance of withdrawal once on 15+ low polls. */
export const PRESIDENTIAL_WITHDRAWAL_CHANCE = 0.10;
/**
 * Multiplier for pressure and withdrawal chances in two-round elections.
 * Candidates have less incentive to stand down before a first round when a
 * second round or coalition leverage remains possible, so they are a quarter
 * as likely to face a pressure hit or withdraw.
 */
export const PRESIDENTIAL_TWO_ROUND_WITHDRAWAL_FACTOR = 0.25;
/**
 * Single-round (plurality) presidential elections have no runoff bargaining
 * stage, so pressure and withdrawal are more likely.
 */
export const PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR = 1.5;
/** Chance that a withdrawing candidate endorses a remaining ideological ally. */
export const PRESIDENTIAL_WITHDRAWAL_ENDORSEMENT_CHANCE = 0.5;
/** The contest always keeps at least two presidential candidates. */
export const MIN_PRESIDENTIAL_CANDIDATES = 2;

export interface PresidentialWithdrawalOptions {
  /** Apply the lower two-round withdrawal/pressure likelihood. */
  twoRound?: boolean;
  /** Apply the wider threshold and higher single-round likelihood (plurality). */
  singleRound?: boolean;
}

export interface PresidentialWithdrawalNotice {
  candidateId: number;
  party: string;
  leader: string;
  colour: string;
  voteShare: number;
  /** Share threshold used for this system (5% generally, 10% in single-round plurality). */
  threshold: number;
  lowPolls: number;
  withdrawn: boolean;
  endorsement?: PresidentialWithdrawalEndorsement;
}

export interface PresidentialWithdrawalCheckResult {
  candidates: Candidate[];
  notices: PresidentialWithdrawalNotice[];
}

/**
 * Withdrawal-policy options for each presidential system. Two-round systems
 * quarter pressure and withdrawal chances; single-round plurality systems
 * (including Nigeria's qualified-plurality first election) widen the threshold
 * to 10% and raise chances. The US Electoral College uses the standard regime.
 */
export function presidentialWithdrawalOptionsForSystem(system: PresidentialSystem): PresidentialWithdrawalOptions {
  return {
    twoRound: system === 'two-round',
    singleRound: system === 'plurality' || system === 'plurality-spread',
  };
}

function ideologyDistance(first: Candidate, second: Candidate): number {
  const length = Math.min(first.vals.length, second.vals.length);
  let total = 0;
  for (let index = 0; index < length; index++) {
    const difference = (first.vals[index] ?? 0) - (second.vals[index] ?? 0);
    total += difference * difference;
  }
  return total;
}

/**
 * Pick the remaining candidate closest to the withdrawing candidate on the
 * seven ideological axes. Ties resolve deterministically to the lowest ID.
 */
export function pickPresidentialEndorsement(
  candidate: Candidate,
  remaining: readonly Candidate[],
): PresidentialWithdrawalEndorsement | undefined {
  let best: Candidate | undefined;
  let bestDistance = Infinity;
  for (const other of remaining) {
    if (other.id === candidate.id) continue;
    const distance = ideologyDistance(candidate, other);
    if (distance < bestDistance || (distance === bestDistance && best && other.id < best.id)) {
      best = other;
      bestDistance = distance;
    }
  }
  return best ? { candidateId: best.id, party: best.party, leader: best.name } : undefined;
}

/**
 * Check whether minor AI presidential candidates should be pressured to stand
 * down or actually withdraw. Mirrors the party-dissolution streak pattern but
 * uses a 5% national threshold and keeps the player candidate protected so
 * voluntary withdrawal remains the player's own choice.
 *
 * A candidate counts the current poll plus consecutive prior snapshots below
 * the threshold. At 10–14 low polls a candidate may get a pressure warning; at
 * 15+ low polls they may withdraw (at most one withdrawal per poll). If they
 * withdraw, a coin flip decides whether they endorse their closest remaining
 * ideological ally; otherwise their voters simply realign in later polls.
 */
export function checkForPresidentialWithdrawals(
  candidates: Candidate[],
  pollingHistory: PollingSnapshot[],
  currentResults: Record<string, number>,
  random: () => number = Math.random,
  options: PresidentialWithdrawalOptions = {},
): PresidentialWithdrawalCheckResult {
  let surviving = [...candidates];
  const notices: PresidentialWithdrawalNotice[] = [];
  const threshold = options.singleRound
    ? PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_THRESHOLD
    : PRESIDENTIAL_WITHDRAWAL_THRESHOLD;
  const chanceFactor = options.twoRound
    ? PRESIDENTIAL_TWO_ROUND_WITHDRAWAL_FACTOR
    : options.singleRound
      ? PRESIDENTIAL_SINGLE_ROUND_WITHDRAWAL_FACTOR
      : 1;

  for (const candidate of candidates) {
    if (candidate.is_player) continue;
    if (surviving.length <= MIN_PRESIDENTIAL_CANDIDATES) break;

    const voteShare = currentResults[candidate.party];
    if (voteShare === undefined || voteShare >= threshold) continue;

    let lowPolls = 1;
    for (let index = pollingHistory.length - 1; index >= 0; index--) {
      const share = pollingHistory[index].percentages[candidate.party];
      if (share === undefined || share >= threshold) break;
      lowPolls++;
    }
    if (lowPolls < PRESIDENTIAL_WITHDRAWAL_PRESSURE_POLLS) continue;

    const withdrawn = lowPolls >= PRESIDENTIAL_WITHDRAWAL_POLLS;
    const chance = (withdrawn ? PRESIDENTIAL_WITHDRAWAL_CHANCE : PRESIDENTIAL_WITHDRAWAL_PRESSURE_CHANCE) * chanceFactor;
    if (random() >= chance) continue;

    const notice: PresidentialWithdrawalNotice = {
      candidateId: candidate.id,
      party: candidate.party,
      leader: candidate.name,
      colour: candidate.colour,
      voteShare,
      threshold,
      lowPolls,
      withdrawn,
    };

    if (withdrawn) {
      const remaining = surviving.filter(other => other.id !== candidate.id);
      if (random() < PRESIDENTIAL_WITHDRAWAL_ENDORSEMENT_CHANCE) {
        const endorsement = pickPresidentialEndorsement(candidate, remaining);
        if (endorsement) notice.endorsement = endorsement;
      }
      surviving = remaining;
    }

    notices.push(notice);
    if (withdrawn) break;
  }

  return { candidates: surviving, notices };
}
