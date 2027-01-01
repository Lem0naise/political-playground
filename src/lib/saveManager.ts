import { localCities } from '@/lib/localElections';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import type { LocalElectionsState, LocalNominee, LocalRace, LocalResult } from '@/types/localElections';
import { GameState, NewsItem, APPROVAL_MAX, APPROVAL_MIN, STORY_FIRST_WEEK, TREND_MOMENTUM_MAX, EVENT_TITLE_MEMORY, VALUES, CABINET_POSITIONS, PARTY_NAME_MAX_LENGTH, NEW_PARTY_NASCENT_PENALTY, type PoliticalValues, type SnapElection, type PlayerPartyPolitics, type PartyFactionDispute, type PreviousElection, type SittingParliament, type CampaignType, type PresidentialDistrictBreakdown, type PresidentialElectionState, type PresidentialProjection, type PresidentialRegionBreakdown, type PresidentialResultRow, type PresidentialRoundResult, type PresidentialStateBreakdown, type PresidentialSystem, type PresidentialTransferEntry, type PresidentialWithdrawal } from '@/types/game';
import { getEngineState, setEngineState, resetEngineState, EngineState } from '@/lib/gameEngine';
import { track } from '@/lib/analytics';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { MAX_GOVERNMENT_SHOCK_PER_WEEK } from '@/lib/roleEngine';
import { normalizeFundamentals, normalizeFundamentalsModifiers, RECORD_CLAMP, TRUST_CLAMP } from '@/lib/fundamentals';
import {
  AGENDA_COOLDOWN_WEEKS,
  AGENDA_DURATION_WEEKS,
  assignLeaderTrait,
  CONTRAST_COOLDOWN_WEEKS,
  CONTRAST_DURATION_WEEKS,
  eligibleCampaignRegions,
  isLeaderTrait,
} from '@/lib/campaignStrategy';
import { isGoverningPriority, NO_CONFIDENCE_COOLDOWN, OWNERSHIP_CLAMP } from '@/lib/governingStrategy';

import { getCampaignPolicy, POLICY_COOLDOWN_POLLS } from '@/lib/campaignPolicies';
import { factionEvent, MERGER_OFFER_WEEKS, MERGER_PARTNER_COOLDOWN } from '@/lib/playerPartyPolitics';
import { captureBlocAnchors, reviewBlocMembership, summarizeBlocMemberValues, summarizeUnaffiliatedVoters } from '@/lib/voterBlocs';
import { retainAiLeadershipPolicies } from '@/lib/aiLeadershipPolicies';
import { COALITION_TENSION_LIMIT } from '@/lib/coalitionStability';
import type { ElectionMode } from '@/types/districts';
import { allocateDistrictSeats } from '@/lib/electoralSystems';
import { availableElectionModes, districtSeatsAtStake, getAllDistrictIds, getCountryDistrictsForMode, sanitizePartyScope } from '@/lib/districts';
import { presidentialSystemForCountry, supportsPresidentialCampaign } from '@/lib/presidentialElection';

export const SAVE_VERSION = '4.4';

export interface SaveGame {
    version: string;
    gameState: GameState;
    engineState: EngineState;
}

export type LoadedSave = {
    gameState: GameState;
    engineState: EngineState | null;
};

export function captureSave(gameState: GameState): SaveGame {
    return { version: SAVE_VERSION, gameState, engineState: getEngineState() };
}

const VALID_PHASES: GameState['phase'][] = [
    'setup', 'party-selection', 'partyMerging', 'player-selection', 'campaign', 'results', 'coalition'
];

const PRIORITIES: NewsItem['priority'][] = ['critical', 'high', 'medium', 'low'];

function isPriority(value: unknown): value is NewsItem['priority'] {
    return typeof value === 'string' && (PRIORITIES as string[]).includes(value);
}

function normalizeNews(raw: unknown, completedWeeks: number): NewsItem[] {
    if (!Array.isArray(raw)) return [];
    const items: NewsItem[] = [];
    for (const [index, entry] of raw.entries()) {
        // v3.x saves stored plain strings; v4 stores NewsItem objects; 4.3 adds
        // the id/detail/paper/story fields.
        if (typeof entry === 'string') {
            items.push({ id: `legacy:${index}`, text: entry, priority: 'medium' });
        } else if (entry && typeof entry === 'object' && typeof (entry as { text?: unknown }).text === 'string') {
            const item = entry as Partial<NewsItem>;
            const id = typeof item.id === 'string' && item.id ? item.id : `legacy:${index}`;
            let text = item.text as string;
            let detail = typeof item.detail === 'string' ? item.detail : undefined;
            const date = (week: string) => campaignDate(campaignWeekAt(completedWeeks, Number(week)));
            if (id.startsWith('snap-election:')) {
                text = text.replace(/(snap election (?:called )?for )week (\d+)/i, (_, prefix, week) => `${prefix}${date(week)}`);
            } else if (id.startsWith('caretaker:')) {
                text = text.replace(/ahead of week (\d+) (snap election|election)/, (_, week, election) => `ahead of the ${election} on ${date(week)}`);
            } else if (detail?.startsWith('Voting is set for ')) {
                const raceStart = /^local:[\w-]+:(\d+):called$/.exec(id)?.[1];
                // These old opening reports always announced a race three weeks ahead.
                if (raceStart) detail = detail.replace(/^Voting is set for [A-Z]{3} WK \d+\./,
                    `Voting is set for ${campaignDate(Number(raceStart) + 3)}.`);
            }
            items.push({
                id,
                text,
                priority: isPriority(item.priority) ? item.priority : 'medium',
                category: item.category,
                detail,
                dateline: typeof item.dateline === 'string' ? item.dateline : undefined,
                paperName: typeof item.paperName === 'string' ? item.paperName : undefined,
                paperKey: typeof item.paperKey === 'string' ? item.paperKey : undefined,
                storyId: typeof item.storyId === 'string' ? item.storyId : undefined,
                storyTitle: typeof item.storyTitle === 'string' ? item.storyTitle : undefined,
                storyWeek: typeof item.storyWeek === 'number' ? item.storyWeek : undefined,
                storyTotalWeeks: typeof item.storyTotalWeeks === 'number' ? item.storyTotalWeeks : undefined,
                role: item.role,
            });
        }
    }
    return items;
}

function normalizeApproval(value: unknown, fallback: number | undefined): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.max(APPROVAL_MIN, Math.min(APPROVAL_MAX, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function normalizeLegacy(base: Record<string, unknown>, country: string, presidential: boolean) {
    const strings = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string');
    const numbers = (value: unknown) => isRecord(value) && Object.values(value).every(Number.isFinite);
    const axes = (value: unknown) => value === undefined ||
        (Array.isArray(value) && value.length === VALUES.length && value.every(Number.isFinite));
    const events = Array.isArray(base.politicalEvents) ? base.politicalEvents.filter(event =>
        isRecord(event) && positiveInteger(event.term) && Number.isSafeInteger(event.week)
        && typeof event.title === 'string' && typeof event.kind === 'string'
        && strings(event.before ?? []) && strings(event.after ?? [])) : [];
    const olderPolls = Array.isArray(base.olderPolls) ? base.olderPolls.filter(poll =>
        isRecord(poll) && positiveInteger(poll.week) && numbers(poll.percentages)
        && (poll.approval == null || Number.isFinite(poll.approval))) : [];
    const elections: NonNullable<GameState['elections']> = [];
    const nonNegativeInteger = (value: unknown): value is number =>
        typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    for (const item of Array.isArray(base.elections) ? base.elections : []) {
        if (!isRecord(item) || item.country !== country || !nonNegativeInteger(item.term) || !nonNegativeInteger(item.week)
            || elections.some(entry => entry.term === item.term) || typeof item.mode !== 'string'
            || ![item.turnout, item.scale, item.electorate].every(Number.isFinite)
            || !strings(item.incumbents) || !axes(item.mood) || !numbers(item.holders ?? {})
            || !Array.isArray(item.parties) || !item.parties.length || !item.parties.every(p => isRecord(p)
                && typeof p.party === 'string' && typeof p.leader === 'string' && typeof p.colour === 'string'
                && /^#[0-9a-f]{6}$/i.test(p.colour) && [p.id, p.votes, p.percentage, p.seats ?? 0].every(Number.isFinite)
                && axes(p.ideology))) continue;
        const rounds = presidential ? normalizePresidentialState(item.presidential, country) : undefined;
        if (presidential && !rounds) continue;
        const validRows = (value: unknown, check: (v: Record<string, unknown>) => boolean) =>
            value === undefined || (Array.isArray(value) && value.every(row => isRecord(row) && check(row)));
        if (!validRows(item.blocs, row => typeof row.name === 'string' && numbers(row.percentages))
            || !validRows(item.regions, row => typeof row.name === 'string' && numbers(row.shares))
            || !validRows(item.closest, row => strings([row.name, row.winner, row.runnerUp]) && Number.isFinite(row.margin))
            || !validRows(item.transfers, row => strings([row.from, row.to]) && [row.count, row.fromTotal, row.percentage].every(Number.isFinite))) continue;
        elections.push({ ...item, presidential: rounds } as NonNullable<GameState['elections']>[number]);
    }
    return { elections: elections.sort((a, b) => a.term - b.term), politicalEvents: events, olderPolls };
}

function positiveInteger(value: unknown) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function normalizeAiPolicies(raw: unknown, candidates: GameState['candidates'], week: number) {
    if (!Array.isArray(raw)) return [];
    const entries = raw.flatMap(entry => {
        if (!isRecord(entry) || typeof entry.partyId !== 'number' || !Number.isSafeInteger(entry.partyId)
            || typeof entry.party !== 'string' || typeof entry.leader !== 'string'
            || typeof entry.week !== 'number' || !positiveInteger(entry.week) || entry.week <= week) return [];
        return [{ partyId: entry.partyId, party: entry.party, leader: entry.leader, week: entry.week }];
    });
    const active = retainAiLeadershipPolicies(entries, candidates);
    return [...new Map(active.map(entry => [entry.partyId, entry])).values()];
}

function normalizePartyPolitics(raw: unknown, candidates: GameState['candidates'], phase: GameState['phase'], week: number): PlayerPartyPolitics | undefined {
    if (!isRecord(raw)) return;
    const recentApproaches = Array.isArray(raw.recentApproaches) ? raw.recentApproaches.filter(entry =>
        isRecord(entry) && Number.isSafeInteger(entry.partyId) && typeof entry.week === 'number' && !!positiveInteger(entry.week)
        && entry.week <= week && entry.week > week - MERGER_PARTNER_COOLDOWN)
        .slice(-MERGER_PARTNER_COOLDOWN) as PlayerPartyPolitics['recentApproaches'] : undefined;
    const merger = raw.merger;
    const dispute = raw.dispute;
    const player = candidates.find(candidate => candidate.is_player);
    const open = phase === 'campaign' && !!player;
    const isValidMerger = open && isRecord(merger) && merger.playerId === player.id && merger.playerParty === player.party
        && Number.isSafeInteger(merger.partnerId) && merger.partnerId !== player.id
        && typeof merger.partnerParty === 'string' && !!merger.partnerParty.trim()
        && typeof merger.name === 'string' && !!merger.name.trim() && merger.name.length <= Math.max(PARTY_NAME_MAX_LENGTH, player.party.length)
        && (merger.stage === 'offered' || merger.stage === 'agreed' || merger.stage === 'requested')
        && typeof merger.week === 'number' && !!positiveInteger(merger.week) && merger.week <= week && merger.week >= week - MERGER_OFFER_WEEKS
        && merger.expires === merger.week + MERGER_OFFER_WEEKS && Array.isArray(merger.platform) && merger.platform.length === VALUES.length
        && merger.platform.every(value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100);
    const isValidDispute = open && !isValidMerger && isRecord(dispute) && dispute.partyId === player.id
        && VALUES.some(axis => axis === dispute.axis) && (dispute.direction === 1 || dispute.direction === -1)
        && (dispute.cause === 'policy' || dispute.cause === 'blocs')
        && (dispute.outcome === 'settle' || dispute.outcome === 'breakaway' || dispute.outcome === 'split')
        && typeof dispute.week === 'number' && !!positiveInteger(dispute.week) && dispute.week <= week && dispute.week >= week - 2
        && (dispute.due === undefined || dispute.due === dispute.week + (dispute.outcome === 'split' ? 2 : 1));
    return {
        merger: isValidMerger ? merger as unknown as PlayerPartyPolitics['merger'] : undefined,
        dispute: isValidDispute ? { ...dispute, debug: import.meta.env.DEV && dispute.debug === true } as unknown as PartyFactionDispute : undefined,
        nextMergerWeek: positiveInteger(raw.nextMergerWeek),
        nextDisputeWeek: positiveInteger(raw.nextDisputeWeek),
        recentApproaches,
    };
}

function normalizeRecentPartySplit(raw: unknown, currentPoll: number): GameState['recentPartySplit'] {
    if (!isRecord(raw) || typeof raw.week !== 'number' || !Number.isSafeInteger(raw.week)
        || raw.week < 1 || raw.week > currentPoll || currentPoll - raw.week > 4
        || typeof raw.parent !== 'string' || !raw.parent.trim()
        || !Array.isArray(raw.parties) || !raw.parties.length
        || !raw.parties.every(party => typeof party === 'string' && party.trim())) return undefined;
    return { week: raw.week, parent: raw.parent, parties: raw.parties };
}

function isCollapseReason(value: unknown): value is NonNullable<GameState['governmentCollapse']>['reason'] {
    return value === 'confidence-lost' || value === 'government-collapse';
}

function normalizeCollapse(raw: unknown, currentPoll: number): GameState['governmentCollapse'] {
    if (!isRecord(raw) || !isCollapseReason(raw.reason) || typeof raw.week !== 'number'
        || !Number.isSafeInteger(raw.week) || raw.week < 2 || raw.week > currentPoll) return undefined;
    return { week: raw.week, reason: raw.reason };
}

function isPoliticalValues(raw: unknown): raw is PoliticalValues {
    return isRecord(raw) && VALUES.every(axis => typeof raw[axis] === 'number' && Number.isFinite(raw[axis]));
}

function normalizeBlocAnchors(raw: unknown): GameState['blocAnchors'] {
    if (!isRecord(raw) || !isPoliticalValues(raw.national) || !isRecord(raw.byBloc)) return undefined;
    return {
        national: raw.national,
        byBloc: Object.fromEntries(Object.entries(raw.byBloc)
            .filter((entry): entry is [string, PoliticalValues] => isPoliticalValues(entry[1]))),
    };
}

function normalizeBlocReferences(raw: unknown): GameState['blocReferences'] {
    if (!isRecord(raw) || !isPoliticalValues(raw.observedMood) || !isRecord(raw.localDisplacements)) return undefined;
    const references = normalizeBlocAnchors(raw);
    if (!references) return undefined;
    return { ...references, observedMood: raw.observedMood,
        localDisplacements: Object.fromEntries(Object.entries(raw.localDisplacements)
            .filter((entry): entry is [string, PoliticalValues] => isPoliticalValues(entry[1]))) };
}

function normalizeSnapElection(
    raw: unknown, currentPoll: number, totalPolls: number, phase: GameState['phase']
): SnapElection | undefined {
    if (!isRecord(raw)) return undefined;
    const { calledWeek, electionWeek, party, leader } = raw;
    const collapse = isCollapseReason(raw.reason);
    if (
        typeof calledWeek !== 'number' || !Number.isSafeInteger(calledWeek)
        || calledWeek < 1 || calledWeek > currentPoll
        || typeof electionWeek !== 'number' || !Number.isSafeInteger(electionWeek)
        || electionWeek <= calledWeek || electionWeek >= totalPolls || electionWeek < currentPoll
        || typeof party !== 'string' || typeof leader !== 'string' || (!collapse && (!party.trim() || !leader.trim()))
    ) return undefined;

    if (phase === 'campaign' && currentPoll === electionWeek) return undefined;
    if (phase === 'results' && currentPoll !== electionWeek) return undefined;
    if (phase !== 'campaign' && phase !== 'coalition' && phase !== 'results') return undefined;

    return {
        calledWeek, electionWeek, party: party.trim(), leader: leader.trim(),
        ...(raw.reason === 'leadership-challenge' || raw.reason === 'fresh-mandate' || isCollapseReason(raw.reason) ? { reason: raw.reason } : {}),
    };
}

/** Accept v1 (raw GameState / v3.17 string news) and v2 saves, filling fields
 *  added since the save was written. Returns null for unusable input. */
function normalizeLocalElections(raw: unknown, country: string): LocalElectionsState | undefined {
    const cityIds = new Set(localCities(country).map(city => city.id));
    const isCity = (value: unknown): value is string => typeof value === 'string' && cityIds.has(value);
    const isWeek = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
    const isShare = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100.000001;
    const isNominee = (value: unknown): value is LocalNominee => isRecord(value)
        && typeof value.name === 'string' && typeof value.party === 'string'
        && typeof value.colour === 'string' && /^#[0-9a-f]{6}$/i.test(value.colour)
        && (value.partyId === undefined ? value.id === 'civic'
            : Number.isSafeInteger(value.partyId) && value.id === `party:${value.partyId}`);
    if (!cityIds.size || !isRecord(raw) || typeof raw.seed !== 'number'
        || !Number.isSafeInteger(raw.seed) || !isWeek(raw.nextRaceWeek)) return undefined;

    const history = (Array.isArray(raw.history) ? raw.history : []).flatMap((entry): LocalResult[] => {
        if (!isRecord(entry) || !isCity(entry.cityId) || !isWeek(entry.week) || !isShare(entry.turnout) || entry.turnout > 1
            || !Array.isArray(entry.standings)) return [];
        const standings = entry.standings.flatMap(row => isRecord(row) && isNominee(row.nominee) && isShare(row.share)
            ? [{ nominee: row.nominee, share: row.share }] : []).sort((a, b) => b.share - a.share);
        return standings.length ? [{ cityId: entry.cityId, week: entry.week, turnout: entry.turnout, standings }] : [];
    }).sort((a, b) => a.week - b.week).slice(-40);
    const mayorEntries = isRecord(raw.mayors) ? Object.entries(raw.mayors) : [];
    const mayors = Object.fromEntries(mayorEntries.flatMap(([cityId, mayor]) => isCity(cityId) && isNominee(mayor) ? [[cityId, mayor] as const] : []));
    let race: LocalRace | undefined;
    const active = raw.race;
    const startWeek = isRecord(active) ? active.startWeek : undefined;
    if (isRecord(active) && isCity(active.cityId) && isWeek(startWeek) && isWeek(active.voteWeek)
        && active.voteWeek > startWeek && isRecord(active.opening) && Array.isArray(active.nominees)
        && !history.some(result => result.cityId === active.cityId && result.week >= startWeek)) {
        const opening = active.opening;
        const nominees = [...new Map(active.nominees.filter(isNominee)
            .filter(nominee => isShare(opening[nominee.id])).map(nominee => [nominee.id, nominee])).values()].slice(0, 7);
        const player = nominees.find(nominee => nominee.id === active.playerNomineeId && nominee.partyId !== undefined);
        const entry = active.entry;
        const target = isRecord(entry) && entry.type === 'endorse' ? nominees.find(nominee =>
            nominee.id === entry.nomineeId && nominee.id !== player?.id) : undefined;
        if (nominees.some(nominee => nominee.id === 'civic')) {
            race = {
                cityId: active.cityId, startWeek, voteWeek: active.voteWeek, nominees,
                entryWeek: isWeek(active.entryWeek) && active.entryWeek >= startWeek && active.entryWeek < active.voteWeek
                    ? active.entryWeek : undefined,
                opening: Object.fromEntries(nominees.map(nominee => [nominee.id, Number(opening[nominee.id])])),
                playerNomineeId: player?.id,
                entry: player && isRecord(entry) && entry.type === 'nominate' ? { type: 'nominate' }
                    : player && target ? { type: 'endorse', nomineeId: target.id } : undefined,
                tactic: player && isRecord(entry) && entry.type === 'nominate' && (active.tactic === 'local' || active.tactic === 'visit')
                    ? active.tactic : undefined,
            };
        }
    }
    return { seed: raw.seed, nextRaceWeek: raw.nextRaceWeek, mayors, history, race };
}

function numericRecord(raw: unknown): Record<string, number> | undefined {
    if (!isRecord(raw)) return undefined;
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(raw)) {
        if (!key || typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
        out[key] = value;
    }
    return out;
}

function numericArray(raw: unknown): number[] | undefined {
    return Array.isArray(raw) && raw.every(value => typeof value === 'number' && Number.isSafeInteger(value))
        ? raw as number[]
        : undefined;
}

function isDistrictResultMode(value: unknown): value is Exclude<ElectionMode, 'national-pr'> {
    return value === 'district-fptp' || value === 'district-pr' || value === 'district-block'
        || value === 'parallel-mixed' || value === 'mixed-member-pr' || value === 'semi-linked-mixed' || value === 'compensatory-pr';
}

function matchesDistrictLayer(raw: unknown, config: ReturnType<typeof getCountryDistrictsForMode>): boolean {
    if (!config || !isRecord(raw) || !Array.isArray(raw.districts)) return false;
    if (raw.districts.length !== config.districts.length) return false;
    const expected = new Set(config.districts.map(district => district.id));
    const seen = new Set<string>();
    for (const entry of raw.districts) {
        if (!isRecord(entry) || typeof entry.districtId !== 'string'
            || !expected.has(entry.districtId) || seen.has(entry.districtId)) return false;
        seen.add(entry.districtId);
    }
    return seen.size === expected.size;
}

function usaDistrictShape(raw: unknown): 'house' | 'state' | undefined {
    if (matchesDistrictLayer(raw, getCountryDistrictsForMode('USA', 'district-fptp'))) return 'house';
    if (matchesDistrictLayer(raw, getCountryDistrictsForMode('USA', 'district-block'))) return 'state';
    return undefined;
}

function usaElectionLayerForRecord(
    raw: Record<string, unknown>,
    totalSeats: number,
): 'house' | 'state' | undefined {
    const state = getCountryDistrictsForMode('USA', 'district-block');
    const house = getCountryDistrictsForMode('USA', 'district-fptp');
    const stateIds = new Set(state?.districts.map(district => district.id) ?? []);
    const houseIds = new Set(house?.districts.map(district => district.id) ?? []);
    const holderIds = isRecord(raw.districtHolders) ? Object.keys(raw.districtHolders) : [];
    if (holderIds.length) {
        if (holderIds.every(id => stateIds.has(id))) return 'state';
        if (holderIds.every(id => houseIds.has(id))) return 'house';
    }
    if (state && totalSeats === state.districts.length) return 'state';
    if (house && totalSeats === house.districts.length) return 'house';
    return undefined;
}

/**
 * Before the USA House moved to real district-fptp semantics, district-pr was
 * the 435-seat House and district-fptp was the 50-state Senate. Detect legacy
 * Senate saves from their 50-state district/holder shape so they can migrate
 * to the new Senate single-seat district-block key instead of the House layer.
 */
function isLegacyUsaSenateSave(raw: Record<string, unknown>, country: string): boolean {
    if (country !== 'USA' || !isRecord(raw.electoralSystem) || raw.electoralSystem.mode !== 'district-fptp') {
        return false;
    }
    const shape = usaDistrictShape(raw.districtResults);
    if (shape) return shape === 'state';
    const seatTotal = (record: Record<string, unknown>, fallbackKey?: string): number => {
        if (fallbackKey && typeof record[fallbackKey] === 'number' && Number.isFinite(record[fallbackKey])) {
            return record[fallbackKey] as number;
        }
        return isRecord(record.seatsByParty)
            ? Object.values(record.seatsByParty).reduce<number>((sum, value) =>
                sum + (typeof value === 'number' && Number.isFinite(value) ? value : 0), 0)
            : 0;
    };
    const previous = isRecord(raw.previousElection) ? raw.previousElection : undefined;
    if (previous && previous.mode === 'district-fptp') {
        return usaElectionLayerForRecord(previous, seatTotal(previous)) === 'state';
    }
    const sitting = isRecord(raw.sittingParliament) ? raw.sittingParliament : undefined;
    if (sitting && sitting.mode === 'district-fptp') {
        return usaElectionLayerForRecord(sitting, seatTotal(sitting, 'totalSeats')) === 'state';
    }
    return false;
}

function migrateUsaElectionMode(
    mode: Exclude<ElectionMode, 'national-pr'>,
    raw: Record<string, unknown>,
    totalSeats: number,
    country: string,
): Exclude<ElectionMode, 'national-pr'> {
    if (country !== 'USA') return mode;
    if (mode === 'district-pr') return 'district-fptp';
    if (mode === 'district-fptp' && usaElectionLayerForRecord(raw, totalSeats) === 'state') {
        return 'district-block';
    }
    return mode;
}

function normalizeDistrictResults(input: unknown, country: string): GameState['districtResults'] {
    if (!isRecord(input)) return undefined;
    let raw: Record<string, unknown> = input;
    if (country === 'USA') {
        const shape = usaDistrictShape(raw);
        if (raw.mode === 'district-pr' && shape === 'house') {
            // Legacy 435-district House result: drop the one-seat PR groups and
            // keep the district winners/votes under the new district-fptp mode.
            raw = { ...raw, mode: 'district-fptp', groups: [] };
        } else if (raw.mode === 'district-fptp' && shape === 'state') {
            // Legacy 50-state Senate result moves to the district-block key.
            raw = { ...raw, mode: 'district-block' };
        }
    }
    if (!isDistrictResultMode(raw.mode)) return undefined;
    if (!availableElectionModes(country).includes(raw.mode)) return undefined;
    const config = getCountryDistrictsForMode(country, raw.mode as Exclude<ElectionMode, 'national-pr'>);
    if (!config || !Array.isArray(raw.districts) || !Array.isArray(raw.groups)) return undefined;
    const seatsByParty = numericRecord(raw.seatsByParty);
    if (!seatsByParty || !Number.isSafeInteger(raw.totalSeats) || (raw.totalSeats as number) <= 0) return undefined;
    const isBlock = raw.mode === 'district-block';
    const isWinnerTakeAll = raw.mode === 'district-fptp' || isBlock;
    const expectedWinnerTakeAllSeats = isBlock
        ? config.districts.reduce((sum, district) => sum + districtSeatsAtStake(district), 0)
        : config.districts.length;

    const districtEntries = new Map<string, Record<string, unknown>>();
    for (const entry of raw.districts) {
        if (!isRecord(entry) || typeof entry.districtId !== 'string'
            || districtEntries.has(entry.districtId)) return undefined;
        districtEntries.set(entry.districtId, entry);
    }
    if (districtEntries.size !== config.districts.length) return undefined;
    const districts: NonNullable<GameState['districtResults']>['districts'] = [];
    for (const definition of config.districts) {
        const entry = districtEntries.get(definition.id);
        if (!entry) return undefined;
        const votes = numericRecord(entry.votes);
        const seats = numericRecord(entry.seats);
        const winners = numericArray(entry.winners);
        const squeezed = numericArray(entry.squeezed);
        const race = numericArray(entry.race);
        const rawVotes = entry.rawVotes === undefined ? undefined : numericRecord(entry.rawVotes);
        const secondVotes = entry.secondVotes === undefined ? undefined : numericRecord(entry.secondVotes);
        const firstVoteWinner = entry.firstVoteWinner === undefined ? undefined : entry.firstVoteWinner;
        if (!votes || !seats || !winners || !squeezed || !race
            || (entry.rawVotes !== undefined && !rawVotes)
            || (entry.secondVotes !== undefined && !secondVotes)
            || (firstVoteWinner !== undefined
                && (typeof firstVoteWinner !== 'number' || !Number.isSafeInteger(firstVoteWinner) || firstVoteWinner < 0))) {
            return undefined;
        }
        const isSntv = definition.method === 'sntv';
        if (isSntv) {
            const seatTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            const seatKeys = Object.keys(seats).filter(key => (seats[key] ?? 0) > 0).sort();
            const winnerKeys = [...new Set(winners.map(String))].sort();
            if (seatTotal > districtSeatsAtStake(definition)
                || Object.values(seats).some(count => !Number.isInteger(count) || count < 0 || count > 1)
                || winners.length !== new Set(winners).size
                || seatKeys.length !== winnerKeys.length
                || seatKeys.some((key, index) => key !== winnerKeys[index])) {
                return undefined;
            }
        } else if (isBlock) {
            const districtSeatTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            const stake = districtSeatsAtStake(definition);
            if (districtSeatTotal !== 0 && districtSeatTotal !== stake) return undefined;
        } else if (raw.mode === 'parallel-mixed' || raw.mode === 'mixed-member-pr') {
            const districtSeatTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            if (districtSeatTotal > districtSeatsAtStake(definition)
                || Object.values(seats).some(count => !Number.isInteger(count) || count < 0)
                || (districtSeatTotal === 1 && (winners.length !== 1 || seats[String(winners[0])] !== 1))) {
                return undefined;
            }
            if (raw.mode === 'mixed-member-pr' && config.mixedMember?.overhang === 'expand') {
                // New Zealand overhang expansion seats every electorate winner.
                if (firstVoteWinner !== undefined) {
                    if (districtSeatTotal !== 1 || winners.length !== 1 || winners[0] !== firstVoteWinner
                        || seats[String(firstVoteWinner)] !== 1) return undefined;
                } else if (districtSeatTotal !== 0 || winners.length !== 0) {
                    return undefined;
                }
            }
        }
        districts.push({
            districtId: definition.id,
            votes,
            ...(rawVotes ? { rawVotes } : {}),
            ...(secondVotes ? { secondVotes } : {}),
            squeezed,
            race,
            winners,
            ...(firstVoteWinner !== undefined ? { firstVoteWinner } : {}),
            seats,
        });
    }

    const groups: NonNullable<GameState['districtResults']>['groups'] = [];
    let nationalListSeatsByParty: Record<string, number> | undefined;
    let levelingSeatsByParty: Record<string, number> | undefined;
    let compensationSeatsByParty: Record<string, number> | undefined;
    if (isWinnerTakeAll) {
        if (raw.groups.length !== 0) return undefined;
        if (raw.totalSeats !== expectedWinnerTakeAllSeats) return undefined;
    } else if (raw.mode === 'compensatory-pr') {
        const compensatory = config.compensatoryPr;
        if (!compensatory || raw.totalSeats !== compensatory.totalSeats) return undefined;
        const expectedRegionalSeats = config.groups.reduce((sum, group) => sum + group.seats, 0);
        if (expectedRegionalSeats + compensatory.nationalListSeats !== compensatory.totalSeats) return undefined;
        const groupEntries = new Map<string, Record<string, unknown>>();
        for (const entry of raw.groups) {
            if (!isRecord(entry) || typeof entry.groupId !== 'string'
                || groupEntries.has(entry.groupId)) return undefined;
            groupEntries.set(entry.groupId, entry);
        }
        if (groupEntries.size !== config.groups.length) return undefined;
        let groupSeatTotal = 0;
        const regionalByParty: Record<string, number> = {};
        for (const definition of config.groups) {
            const entry = groupEntries.get(definition.id);
            if (!entry) return undefined;
            const votes = numericRecord(entry.votes);
            const seats = numericRecord(entry.seats);
            if (!votes || !seats) return undefined;
            const groupTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            if (groupTotal !== definition.seats) return undefined;
            groupSeatTotal += groupTotal;
            for (const [key, count] of Object.entries(seats)) {
                regionalByParty[key] = (regionalByParty[key] ?? 0) + count;
            }
            groups.push({ groupId: definition.id, votes, seats });
        }
        if (groupSeatTotal !== expectedRegionalSeats) return undefined;
        const nationalList = numericRecord(raw.nationalListSeatsByParty);
        if (!nationalList) return undefined;
        const nationalTotal = Object.values(nationalList).reduce((sum, count) => sum + count, 0);
        if (nationalTotal !== compensatory.nationalListSeats) return undefined;
        for (const key of new Set([...Object.keys(seatsByParty), ...Object.keys(regionalByParty), ...Object.keys(nationalList)])) {
            if ((regionalByParty[key] ?? 0) + (nationalList[key] ?? 0) !== (seatsByParty[key] ?? 0)) return undefined;
        }
        nationalListSeatsByParty = nationalList;
    } else if (raw.mode === 'mixed-member-pr') {
        if (!config.mixedMember) return undefined;
        const nominalSeats = config.mixedMember.totalSeats;
        const expand = config.mixedMember.overhang === 'expand';
        const resultTotalSeats = raw.totalSeats as number;
        if (expand
            ? resultTotalSeats < nominalSeats || resultTotalSeats > nominalSeats + config.districts.length
            : resultTotalSeats !== nominalSeats) return undefined;
        const allDistrictsCovered = config.groups.length > 0 && config.districts.every(district =>
            config.groups.filter(group => group.districtIds.includes(district.id)).length === 1);
        const expectedGroupIds = config.mixedMember.regionalLists === false || !allDistrictsCovered
            ? ['national']
            : config.groups.map(group => group.id);
        const groupEntries = new Map<string, Record<string, unknown>>();
        for (const entry of raw.groups) {
            if (!isRecord(entry) || typeof entry.groupId !== 'string'
                || groupEntries.has(entry.groupId)) return undefined;
            groupEntries.set(entry.groupId, entry);
        }
        if (groupEntries.size !== expectedGroupIds.length) return undefined;
        let groupSeatTotal = 0;
        for (const groupId of expectedGroupIds) {
            const entry = groupEntries.get(groupId);
            if (!entry) return undefined;
            const votes = numericRecord(entry.votes);
            const seats = numericRecord(entry.seats);
            if (!votes || !seats) return undefined;
            const listSeats = entry.listSeats === undefined ? undefined : numericRecord(entry.listSeats);
            const constituencySeats = entry.constituencySeats === undefined ? undefined : numericRecord(entry.constituencySeats);
            if ((entry.listSeats !== undefined && !listSeats)
                || (entry.constituencySeats !== undefined && !constituencySeats)) return undefined;
            if (listSeats && constituencySeats) {
                for (const key of new Set([...Object.keys(listSeats), ...Object.keys(constituencySeats)])) {
                    if ((listSeats[key] ?? 0) + (constituencySeats[key] ?? 0) !== (seats[key] ?? 0)) return undefined;
                }
            }
            groupSeatTotal += Object.values(seats).reduce((sum, count) => sum + count, 0);
            groups.push({
                groupId,
                votes,
                seats,
                ...(listSeats ? { listSeats } : {}),
                ...(constituencySeats ? { constituencySeats } : {}),
            });
        }
        if (groupSeatTotal !== raw.totalSeats) return undefined;
    } else if (raw.mode === 'semi-linked-mixed') {
        const rules = config.semiLinked;
        if (!rules) return undefined;
        const expectedPrSeats = Math.max(0, Math.floor(rules.prSeats));
        const expectedTotalSeats = Math.max(0, Math.floor(rules.totalSeats));
        if (raw.totalSeats !== expectedTotalSeats) return undefined;
        if (config.districts.length + expectedPrSeats !== expectedTotalSeats) return undefined;
        if (config.groups.length !== 1) return undefined;
        const nationalGroup = config.groups[0];
        if (nationalGroup.seats !== expectedPrSeats
            || nationalGroup.districtIds.length !== config.districts.length) return undefined;
        for (const entry of districts) {
            const districtSeatTotal = Object.values(entry.seats).reduce((sum, count) => sum + count, 0);
            if (districtSeatTotal > 1) return undefined;
            if (districtSeatTotal === 1) {
                if (entry.winners.length !== 1 || entry.seats[String(entry.winners[0])] !== 1) return undefined;
            } else if (entry.winners.length !== 0) return undefined;
        }
        if (raw.groups.length !== 1) return undefined;
        const entry = raw.groups[0];
        if (!isRecord(entry) || entry.groupId !== nationalGroup.id) return undefined;
        const votes = numericRecord(entry.votes);
        const seats = numericRecord(entry.seats);
        if (!votes || !seats) return undefined;
        const groupSeatTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
        if (groupSeatTotal !== expectedPrSeats) return undefined;
        groups.push({ groupId: nationalGroup.id, votes, seats });
    } else if (raw.mode === 'district-pr' && config.estonian) {
        const rules = config.estonian;
        if (raw.totalSeats !== rules.totalSeats) return undefined;
        if (config.groups.length !== config.districts.length
            || config.groups.some(group => group.districtIds.length !== 1)) return undefined;
        const groupEntries = new Map<string, Record<string, unknown>>();
        for (const entry of raw.groups) {
            if (!isRecord(entry) || typeof entry.groupId !== 'string'
                || groupEntries.has(entry.groupId)) return undefined;
            groupEntries.set(entry.groupId, entry);
        }
        if (groupEntries.size !== config.groups.length) return undefined;
        let groupSeatTotal = 0;
        const districtSeatsAggregate: Record<string, number> = {};
        for (const definition of config.groups) {
            const entry = groupEntries.get(definition.id);
            if (!entry) return undefined;
            const votes = numericRecord(entry.votes);
            const seats = numericRecord(entry.seats);
            if (!votes || !seats) return undefined;
            if (Object.values(seats).some(count => !Number.isInteger(count))) return undefined;
            const groupTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            if (groupTotal > rules.totalSeats) return undefined;
            groupSeatTotal += groupTotal;
            for (const [key, count] of Object.entries(seats)) {
                if (count > 0) districtSeatsAggregate[key] = (districtSeatsAggregate[key] ?? 0) + count;
            }
            groups.push({ groupId: definition.id, votes, seats });
        }
        if (groupSeatTotal > rules.totalSeats) return undefined;
        const constituencies = numericRecord(raw.constituencySeatsByParty);
        const compensation = numericRecord(raw.compensationSeatsByParty);
        if (!constituencies || !compensation) return undefined;
        if (Object.values(constituencies).some(count => !Number.isInteger(count))
            || Object.values(compensation).some(count => !Number.isInteger(count))) return undefined;
        const constituencyKeys = new Set([...Object.keys(constituencies), ...Object.keys(districtSeatsAggregate)]);
        for (const key of constituencyKeys) {
            if ((constituencies[key] ?? 0) !== (districtSeatsAggregate[key] ?? 0)) return undefined;
        }
        const constituencyTotal = Object.values(constituencies).reduce((sum, count) => sum + count, 0);
        const compensationTotal = Object.values(compensation).reduce((sum, count) => sum + count, 0);
        if (constituencyTotal !== groupSeatTotal
            || compensationTotal !== rules.totalSeats - groupSeatTotal) return undefined;
        for (const key of new Set([
            ...Object.keys(seatsByParty), ...Object.keys(constituencies), ...Object.keys(compensation),
        ])) {
            if ((constituencies[key] ?? 0) + (compensation[key] ?? 0) !== (seatsByParty[key] ?? 0)) {
                return undefined;
            }
        }
        compensationSeatsByParty = compensation;
    } else if (raw.mode === 'district-pr' && config.leveling) {
        const leveling = config.leveling;
        if (raw.totalSeats !== leveling.totalSeats) return undefined;
        if (config.groups.length !== config.districts.length
            || config.groups.some(group => group.districtIds.length !== 1)) return undefined;
        const groupEntries = new Map<string, Record<string, unknown>>();
        for (const entry of raw.groups) {
            if (!isRecord(entry) || typeof entry.groupId !== 'string'
                || groupEntries.has(entry.groupId)) return undefined;
            groupEntries.set(entry.groupId, entry);
        }
        if (groupEntries.size !== config.groups.length) return undefined;
        let groupSeatTotal = 0;
        let extraSeatTotal = 0;
        for (const definition of config.groups) {
            const entry = groupEntries.get(definition.id);
            if (!entry) return undefined;
            const votes = numericRecord(entry.votes);
            const seats = numericRecord(entry.seats);
            if (!votes || !seats) return undefined;
            if (Object.values(seats).some(count => !Number.isInteger(count))) return undefined;
            const groupTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            if (groupTotal < definition.seats) return undefined;
            const extra = groupTotal - definition.seats;
            if (leveling.onePerDistrict && extra > 1) return undefined;
            extraSeatTotal += extra;
            groupSeatTotal += groupTotal;
            groups.push({ groupId: definition.id, votes, seats });
        }
        if (extraSeatTotal !== leveling.levelingSeats || groupSeatTotal !== leveling.totalSeats) return undefined;
        const levelingSeats = numericRecord(raw.levelingSeatsByParty);
        if (!levelingSeats || Object.values(levelingSeats).some(count => !Number.isInteger(count))) return undefined;
        if (Object.values(levelingSeats).reduce((sum, count) => sum + count, 0) !== leveling.levelingSeats) {
            return undefined;
        }
        levelingSeatsByParty = levelingSeats;
    } else {
        const expectedGroupSeats = config.groups.reduce((sum, group) => sum + group.seats, 0);
        // Older Israel saves stored one group per district before the Knesset
        // became a single nationwide list. Rebuild that election under the
        // current national-list rules from its saved district votes.
        if (raw.mode === 'district-pr') {
            const national = config.groups.length === 1 ? config.groups[0] : undefined;
            if (national && national.districtIds.length === config.districts.length
                && config.districts.every(district => national.districtIds.includes(district.id))) {
                const legacyGroupIds = new Set<string>();
                const legacyPerDistrict = raw.groups.length === config.districts.length
                    && raw.groups.every(entry => isRecord(entry) && typeof entry.groupId === 'string'
                        && national.districtIds.includes(entry.groupId) && !legacyGroupIds.has(entry.groupId)
                        && (legacyGroupIds.add(entry.groupId), true));
                if (legacyPerDistrict) {
                    const candidateIdSet = new Set<number>();
                    for (const entry of districts) {
                        for (const key of Object.keys(entry.votes)) {
                            const id = Number(key);
                            if (Number.isSafeInteger(id) && id >= 0) candidateIdSet.add(id);
                        }
                    }
                    const candidateIds = [...candidateIdSet].sort((a, b) => a - b);
                    if (candidateIds.length) {
                        const rebuilt = allocateDistrictSeats('district-pr', config,
                            districts.map(entry => ({ districtId: entry.districtId, votes: entry.votes })), candidateIds);
                        if (Object.values(rebuilt.seatsByParty).reduce((sum, count) => sum + count, 0) > 0) {
                            return {
                                mode: 'district-pr',
                                districts: rebuilt.districts,
                                groups: rebuilt.groups,
                                seatsByParty: rebuilt.seatsByParty,
                                totalSeats: rebuilt.totalSeats,
                            };
                        }
                    }
                }
            }
        }
        const groupEntries = new Map<string, Record<string, unknown>>();
        for (const entry of raw.groups) {
            if (!isRecord(entry) || typeof entry.groupId !== 'string'
                || groupEntries.has(entry.groupId)) return undefined;
            groupEntries.set(entry.groupId, entry);
        }
        if (groupEntries.size !== config.groups.length) return undefined;
        let groupSeatTotal = 0;
        for (const definition of config.groups) {
            const entry = groupEntries.get(definition.id);
            if (!entry) return undefined;
            const votes = numericRecord(entry.votes);
            const seats = numericRecord(entry.seats);
            if (!votes || !seats) return undefined;
            const groupTotal = Object.values(seats).reduce((sum, count) => sum + count, 0);
            if (groupTotal !== definition.seats) return undefined;
            groupSeatTotal += groupTotal;
            groups.push({ groupId: definition.id, votes, seats });
        }
        const districtSeatTotal = config.districts.reduce((sum, district) => sum + districtSeatsAtStake(district), 0);
        const vacantDistrictSeats = raw.mode === 'parallel-mixed'
            ? Math.max(0, Math.floor(config.parallelMixed?.vacantDistrictSeats ?? 0))
            : 0;
        const expectedTotal = raw.mode === 'parallel-mixed'
            ? districtSeatTotal + expectedGroupSeats + vacantDistrictSeats
            : expectedGroupSeats;
        if (raw.totalSeats !== expectedTotal || groupSeatTotal !== expectedGroupSeats) return undefined;
    }

    const partySeatTotal = Object.values(seatsByParty).reduce((sum, count) => sum + count, 0);
    const summedDistrictSeats = districts.reduce((sum, entry) =>
        sum + Object.values(entry.seats).reduce((districtSum, count) => districtSum + count, 0), 0);
    const summedGroupSeats = groups.reduce((sum, entry) =>
        sum + Object.values(entry.seats).reduce((groupSum, count) => groupSum + count, 0), 0);
    if (raw.mode === 'district-pr' || raw.mode === 'mixed-member-pr'
        || raw.mode === 'semi-linked-mixed' || raw.mode === 'compensatory-pr') {
        if (partySeatTotal !== raw.totalSeats) return undefined;
    } else if (raw.mode === 'parallel-mixed') {
        // Taiwan's SNTV districts can leave a seat unfilled if fewer candidates
        // receive votes; otherwise every configured seat must be accounted for.
        const hasSntv = config.districts.some(district => district.method === 'sntv');
        if (hasSntv) {
            if (partySeatTotal !== summedDistrictSeats + summedGroupSeats) return undefined;
            if (summedDistrictSeats + summedGroupSeats > raw.totalSeats) return undefined;
        } else if (partySeatTotal + Math.max(0, Math.floor(config.parallelMixed?.vacantDistrictSeats ?? 0)) !== raw.totalSeats) {
            return undefined;
        }
    } else if (partySeatTotal > raw.totalSeats) return undefined;

    const listSeatsByParty = raw.listSeatsByParty === undefined ? undefined : numericRecord(raw.listSeatsByParty);
    const constituencySeatsByParty = raw.constituencySeatsByParty === undefined ? undefined : numericRecord(raw.constituencySeatsByParty);
    if ((raw.listSeatsByParty !== undefined && !listSeatsByParty)
        || (raw.constituencySeatsByParty !== undefined && !constituencySeatsByParty)) return undefined;
    if (raw.mode === 'district-pr' && config.listTier) {
        const hasList = raw.listSeatsByParty !== undefined;
        const hasConstituency = raw.constituencySeatsByParty !== undefined;
        if (hasList !== hasConstituency) return undefined;
        if (hasList) {
            if (!listSeatsByParty || !constituencySeatsByParty) return undefined;
            if (Object.values(listSeatsByParty).some(count => !Number.isInteger(count))
                || Object.values(constituencySeatsByParty).some(count => !Number.isInteger(count))) return undefined;
            const listTotal = Object.values(listSeatsByParty).reduce((sum, count) => sum + count, 0);
            const constituencyTotal = Object.values(constituencySeatsByParty).reduce((sum, count) => sum + count, 0);
            if (listTotal !== config.listTier.seats) return undefined;
            if (constituencyTotal !== config.groups.reduce((sum, group) => sum + group.seats, 0) - config.listTier.seats) {
                return undefined;
            }
        }
    }
    if (levelingSeatsByParty) {
        if (raw.mode !== 'district-pr' || !config.leveling || !constituencySeatsByParty) return undefined;
        if (Object.values(constituencySeatsByParty).some(count => !Number.isInteger(count))) return undefined;
        const constituencyTotal = Object.values(constituencySeatsByParty).reduce((sum, count) => sum + count, 0);
        const fixedTotal = config.groups.reduce((sum, group) => sum + group.seats, 0);
        if (constituencyTotal !== fixedTotal) return undefined;
        for (const key of new Set([
            ...Object.keys(seatsByParty), ...Object.keys(constituencySeatsByParty), ...Object.keys(levelingSeatsByParty),
        ])) {
            if ((constituencySeatsByParty[key] ?? 0) + (levelingSeatsByParty[key] ?? 0) !== (seatsByParty[key] ?? 0)) {
                return undefined;
            }
        }
    }
    if (listSeatsByParty && constituencySeatsByParty) {
        for (const key of new Set([...Object.keys(listSeatsByParty), ...Object.keys(constituencySeatsByParty)])) {
            if ((listSeatsByParty[key] ?? 0) + (constituencySeatsByParty[key] ?? 0) !== (seatsByParty[key] ?? 0)) return undefined;
        }
        if (raw.mode === 'semi-linked-mixed') {
            const listTotal = Object.values(listSeatsByParty).reduce((sum, count) => sum + count, 0);
            const constituencyTotal = Object.values(constituencySeatsByParty).reduce((sum, count) => sum + count, 0);
            const expectedPrSeats = Math.max(0, Math.floor(config.semiLinked?.prSeats ?? 0));
            if (listTotal !== expectedPrSeats || constituencyTotal !== config.districts.length) return undefined;
        }
    }
    return {
        mode: raw.mode,
        districts,
        groups,
        seatsByParty,
        ...(listSeatsByParty ? { listSeatsByParty } : {}),
        ...(constituencySeatsByParty ? { constituencySeatsByParty } : {}),
        ...(levelingSeatsByParty ? { levelingSeatsByParty } : {}),
        ...(compensationSeatsByParty ? { compensationSeatsByParty } : {}),
        ...(nationalListSeatsByParty ? { nationalListSeatsByParty } : {}),
        totalSeats: raw.totalSeats as number,
    };
}

function normalizeDistrictHolders(raw: unknown): Record<string, string> | undefined {
    if (!isRecord(raw)) return undefined;
    const holders: Record<string, string> = {};
    for (const [districtId, party] of Object.entries(raw)) {
        if (typeof districtId === 'string' && districtId.length > 0 && typeof party === 'string' && party.length > 0) {
            holders[districtId] = party;
        }
    }
    return Object.keys(holders).length ? holders : undefined;
}

function normalizePreviousElection(raw: unknown, country: string): PreviousElection | undefined {
    if (!isRecord(raw) || !isDistrictResultMode(raw.mode) || !isRecord(raw.seatsByParty)) {
        return undefined;
    }
    const seatsByParty: Record<string, number> = {};
    for (const [party, seats] of Object.entries(raw.seatsByParty)) {
        if (typeof party !== 'string' || !party || typeof seats !== 'number' || !Number.isFinite(seats) || seats < 0) continue;
        seatsByParty[party] = Math.round(seats);
    }
    const parties = Array.isArray(raw.parties)
        ? raw.parties.filter((party): party is string => typeof party === 'string' && party.length > 0)
        : Object.keys(seatsByParty);
    const partySet = new Set([...parties, ...Object.keys(seatsByParty)]);
    if (partySet.size === 0) return undefined;
    for (const party of partySet) {
        if (!(party in seatsByParty)) seatsByParty[party] = 0;
    }
    const districtHolders = normalizeDistrictHolders(raw.districtHolders);
    const totalSeats = Object.values(seatsByParty).reduce((sum, seats) => sum + seats, 0);
    return {
        seatsByParty,
        parties: [...partySet].sort((a, b) => a.localeCompare(b)),
        mode: migrateUsaElectionMode(raw.mode, raw, totalSeats, country),
        term: typeof raw.term === 'number' && Number.isSafeInteger(raw.term) && raw.term > 0 ? raw.term : undefined,
        ...(districtHolders ? { districtHolders } : {}),
    };
}

function normalizeSittingParliament(raw: unknown, country: string): SittingParliament | undefined {
    if (!isRecord(raw) || !isRecord(raw.seatsByParty)) return undefined;
    if (raw.mode !== 'national-pr' && !isDistrictResultMode(raw.mode)) return undefined;
    const seatsByParty: Record<string, number> = {};
    for (const [party, seats] of Object.entries(raw.seatsByParty)) {
        if (typeof party !== 'string' || !party || typeof seats !== 'number' || !Number.isFinite(seats) || seats < 0) continue;
        seatsByParty[party] = Math.round(seats);
    }
    if (Object.keys(seatsByParty).length === 0) return undefined;
    const sharesByParty = isRecord(raw.sharesByParty)
        ? Object.fromEntries(Object.entries(raw.sharesByParty).filter((entry): entry is [string, number] =>
            typeof entry[0] === 'string' && entry[0].length > 0
            && typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0))
        : undefined;
    const parties = Array.isArray(raw.parties)
        ? raw.parties.filter((party): party is string => typeof party === 'string' && party.length > 0)
        : Object.keys(seatsByParty);
    const awardedSeats = Object.values(seatsByParty).reduce((sum, seats) => sum + seats, 0);
    if (awardedSeats <= 0) return undefined;
    const parallelConfig = raw.mode === 'parallel-mixed' && country
        ? getCountryDistrictsForMode(country, 'parallel-mixed')
        : undefined;
    const vacantDistrictSeats = Math.max(0, Math.floor(parallelConfig?.parallelMixed?.vacantDistrictSeats ?? 0));
    const totalSeats = awardedSeats + vacantDistrictSeats;
    const districtHolders = normalizeDistrictHolders(raw.districtHolders);
    const mode = raw.mode === 'national-pr'
        ? 'national-pr'
        : migrateUsaElectionMode(raw.mode, raw, totalSeats, country);
    return {
        seatsByParty,
        sharesByParty: sharesByParty && Object.keys(sharesByParty).length ? sharesByParty : undefined,
        parties: [...new Set([...parties, ...Object.keys(seatsByParty)])].sort((a, b) => a.localeCompare(b)),
        totalSeats,
        mode,
        term: typeof raw.term === 'number' && Number.isSafeInteger(raw.term) && raw.term > 0 ? raw.term : undefined,
        openingBaseline: raw.openingBaseline === true ? true : undefined,
        ...(districtHolders ? { districtHolders } : {}),
    };
}

function normalizePresidentialDistricts(raw: unknown): PresidentialDistrictBreakdown[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const districts: PresidentialDistrictBreakdown[] = [];
    for (const entry of raw) {
        if (!isRecord(entry) || typeof entry.districtId !== 'string' || !entry.districtId
            || typeof entry.unitKey !== 'string' || !entry.unitKey
            || !isRecord(entry.votes) || !isRecord(entry.shares)
            || typeof entry.totalVotes !== 'number' || !Number.isFinite(entry.totalVotes) || entry.totalVotes <= 0) continue;
        const votes: Record<string, number> = {};
        for (const [id, value] of Object.entries(entry.votes)) {
            if (typeof value === 'number' && Number.isFinite(value) && value >= 0) votes[id] = value;
        }
        if (!Object.keys(votes).length) continue;
        const shares: Record<string, number> = {};
        for (const [id, value] of Object.entries(entry.shares)) {
            if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100.000001) shares[id] = value;
        }
        if (!Object.keys(shares).length) continue;
        const leaderId = typeof entry.leaderId === 'number' && Number.isFinite(entry.leaderId) ? entry.leaderId : null;
        const runnerUpId = typeof entry.runnerUpId === 'number' && Number.isFinite(entry.runnerUpId) ? entry.runnerUpId : undefined;
        districts.push({
            districtId: entry.districtId,
            ...(typeof entry.districtName === 'string' && entry.districtName ? { districtName: entry.districtName } : {}),
            unitKey: entry.unitKey,
            votes,
            shares,
            totalVotes: entry.totalVotes,
            leaderId,
            ...(runnerUpId !== undefined ? { runnerUpId } : {}),
        });
    }
    return districts.length ? districts : undefined;
}

function normalizePresidentialRegions(raw: unknown): PresidentialRegionBreakdown | undefined {
    if (!isRecord(raw) || !isRecord(raw.leaders) || !isRecord(raw.shares)) return undefined;
    const leaders: Record<string, number> = {};
    for (const [region, id] of Object.entries(raw.leaders)) {
        if (typeof id === 'number' && Number.isFinite(id)) leaders[region] = id;
    }
    const shares: Record<string, Record<string, number>> = {};
    for (const [region, value] of Object.entries(raw.shares)) {
        if (!isRecord(value)) continue;
        const clean: Record<string, number> = {};
        for (const [candidateId, share] of Object.entries(value)) {
            if (typeof share === 'number' && Number.isFinite(share)) clean[candidateId] = share;
        }
        shares[region] = clean;
    }
    const districts = normalizePresidentialDistricts(raw.districts);
    return Object.keys(leaders).length
        ? { leaders, shares, ...(districts ? { districts } : {}) }
        : undefined;
}

function normalizePresidentialStates(raw: unknown): PresidentialStateBreakdown | undefined {
    if (!isRecord(raw) || !isRecord(raw.leaders) || !isRecord(raw.shares) || !isRecord(raw.electoralVotes) || !isRecord(raw.totals)) {
        return undefined;
    }
    const unit = raw.unit === 'electoral-votes' || raw.unit === 'state-delegations' ? raw.unit : undefined;
    const totalUnits = positiveInteger(raw.totalUnits);
    const majorityUnits = positiveInteger(raw.majorityUnits);
    if (!unit || !totalUnits || !majorityUnits || majorityUnits > totalUnits) return undefined;
    const leaders: Record<string, number> = {};
    for (const [state, id] of Object.entries(raw.leaders)) {
        if (state && typeof id === 'number' && Number.isFinite(id)) leaders[state] = id;
    }
    const shares: Record<string, Record<string, number>> = {};
    for (const [state, value] of Object.entries(raw.shares)) {
        if (!state || !isRecord(value)) continue;
        const clean: Record<string, number> = {};
        for (const [candidateId, share] of Object.entries(value)) {
            if (typeof share === 'number' && Number.isFinite(share) && share >= 0 && share <= 100.000001) clean[candidateId] = share;
        }
        if (Object.keys(clean).length) shares[state] = clean;
    }
    const electoralVotes: Record<string, number> = {};
    for (const [state, ev] of Object.entries(raw.electoralVotes)) {
        if (state && typeof ev === 'number' && Number.isFinite(ev) && ev >= 0 && Number.isInteger(ev)) electoralVotes[state] = ev;
    }
    const totals: Record<string, number> = {};
    for (const [candidateId, total] of Object.entries(raw.totals)) {
        if (candidateId && typeof total === 'number' && Number.isFinite(total) && total >= 0) totals[candidateId] = total;
    }
    const electoralVoteAllocations: Record<string, Record<string, number>> = {};
    if (isRecord(raw.electoralVoteAllocations)) {
        for (const [state, allocation] of Object.entries(raw.electoralVoteAllocations)) {
            if (!state || !isRecord(allocation)) continue;
            const clean: Record<string, number> = {};
            for (const [candidateId, votes] of Object.entries(allocation)) {
                if (candidateId && typeof votes === 'number' && Number.isFinite(votes) && votes >= 0 && Number.isInteger(votes)) {
                    clean[candidateId] = votes;
                }
            }
            if (Object.keys(clean).length) electoralVoteAllocations[state] = clean;
        }
    }
    if (!Object.keys(leaders).length || !Object.keys(totals).length) return undefined;
    const districts = normalizePresidentialDistricts(raw.districts);
    return {
        unit, leaders, shares, electoralVotes, totals, totalUnits, majorityUnits,
        ...(Object.keys(electoralVoteAllocations).length ? { electoralVoteAllocations } : {}),
        ...(districts ? { districts } : {}),
    };
}

function normalizePresidentialTransfers(raw: unknown): PresidentialTransferEntry[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const entries: PresidentialTransferEntry[] = [];
    for (const entry of raw) {
        if (!isRecord(entry)) continue;
        const from = entry.fromCandidateId;
        const to = entry.toCandidateId;
        const count = entry.count;
        const validId = (value: unknown): value is number | null =>
            value === null || (typeof value === 'number' && Number.isFinite(value));
        if (!validId(from) || !validId(to)) continue;
        if (typeof count !== 'number' || !Number.isFinite(count) || count <= 0) continue;
        entries.push({
            fromCandidateId: from === null ? null : from,
            toCandidateId: to === null ? null : to,
            count: Math.max(1, Math.round(count)),
        });
    }
    return entries.length ? entries : undefined;
}

function normalizePresidentialRound(raw: unknown, round: 1 | 2 | 3): PresidentialRoundResult | undefined {
    if (!isRecord(raw) || raw.round !== round || !Array.isArray(raw.results)) return undefined;
    const results: PresidentialResultRow[] = [];
    for (const entry of raw.results) {
        if (!isRecord(entry)) continue;
        if (typeof entry.candidateId !== 'number' || !Number.isFinite(entry.candidateId)
            || typeof entry.party !== 'string' || typeof entry.leader !== 'string'
            || typeof entry.colour !== 'string' || typeof entry.votes !== 'number'
            || typeof entry.percentage !== 'number') continue;
        const row: PresidentialResultRow = {
            candidateId: entry.candidateId,
            party: entry.party,
            leader: entry.leader,
            colour: entry.colour,
            isPlayer: entry.isPlayer === true,
            votes: entry.votes,
            percentage: entry.percentage,
        };
        if (typeof entry.electoralVotes === 'number' && Number.isFinite(entry.electoralVotes) && entry.electoralVotes >= 0) {
            row.electoralVotes = entry.electoralVotes;
        }
        if (typeof entry.statesWon === 'number' && Number.isFinite(entry.statesWon) && entry.statesWon >= 0) {
            row.statesWon = entry.statesWon;
        }
        results.push(row);
    }
    if (!results.length) return undefined;
    const regions = normalizePresidentialRegions(raw.regions);
    const states = normalizePresidentialStates(raw.states);
    const transfers = round >= 2 ? normalizePresidentialTransfers(raw.transfers) : undefined;
    return {
        round,
        results,
        ...(regions ? { regions } : {}),
        ...(states ? { states } : {}),
        ...(transfers ? { transfers } : {}),
    };
}

function normalizePresidentialSystem(raw: unknown, country: string): PresidentialSystem {
    if (raw === 'electoral-college' || raw === 'two-round' || raw === 'plurality' || raw === 'plurality-spread') return raw;
    return presidentialSystemForCountry(country);
}

function normalizePresidentialState(raw: unknown, country: string): PresidentialElectionState | undefined {
    if (!isRecord(raw)) return undefined;
    const firstRound = normalizePresidentialRound(raw.firstRound, 1);
    if (!firstRound || typeof raw.winnerId !== 'number' || !Number.isFinite(raw.winnerId)) return undefined;
    const secondRound = normalizePresidentialRound(raw.secondRound, 2);
    const thirdRound = normalizePresidentialRound(raw.thirdRound, 3);
    const finalistIds = Array.isArray(raw.finalistIds) && raw.finalistIds.length === 2
        && raw.finalistIds.every(id => typeof id === 'number' && Number.isFinite(id))
        ? [raw.finalistIds[0], raw.finalistIds[1]] as [number, number]
        : undefined;
    const system = normalizePresidentialSystem(raw.system, country);
    const singleRound = system === 'plurality';
    const pluralitySpread = system === 'plurality-spread';
    const keptThirdRound = pluralitySpread && secondRound ? thirdRound : undefined;
    return {
        system,
        firstRound,
        ...(!singleRound && secondRound ? { secondRound } : {}),
        ...(keptThirdRound ? { thirdRound: keptThirdRound } : {}),
        winnerId: raw.winnerId,
        ...(!singleRound && finalistIds ? { finalistIds } : {}),
        runoff: singleRound ? false : raw.runoff === true || !!secondRound || !!keptThirdRound,
    };
}

function normalizePresidentialProjection(raw: unknown, country: string): PresidentialProjection | undefined {
    if (!isRecord(raw)) return undefined;
    const regions = normalizePresidentialRegions(raw.regions);
    const states = normalizePresidentialStates(raw.states);
    if (presidentialSystemForCountry(country) === 'electoral-college') {
        return states ? { states } : undefined;
    }
    return regions ? { regions } : undefined;
}

function normalizePresidentialWithdrawals(raw: unknown): PresidentialWithdrawal[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const entries: PresidentialWithdrawal[] = [];
    for (const entry of raw) {
        if (!isRecord(entry)) continue;
        if (typeof entry.candidateId !== 'number' || !Number.isFinite(entry.candidateId)
            || typeof entry.party !== 'string' || typeof entry.leader !== 'string'
            || typeof entry.colour !== 'string' || typeof entry.week !== 'number' || !Number.isFinite(entry.week)
            || typeof entry.voteShare !== 'number' || !Number.isFinite(entry.voteShare)) continue;
        const endorsement = isRecord(entry.endorsement)
            && typeof entry.endorsement.candidateId === 'number' && Number.isFinite(entry.endorsement.candidateId)
            && typeof entry.endorsement.party === 'string' && typeof entry.endorsement.leader === 'string'
            ? {
                candidateId: entry.endorsement.candidateId,
                party: entry.endorsement.party,
                leader: entry.endorsement.leader,
              }
            : undefined;
        const withdrawal: PresidentialWithdrawal = {
            candidateId: entry.candidateId,
            party: entry.party,
            leader: entry.leader,
            colour: entry.colour,
            week: entry.week,
            voteShare: entry.voteShare,
            ...(typeof entry.lowPolls === 'number' && Number.isFinite(entry.lowPolls) && entry.lowPolls >= 0
                ? { lowPolls: entry.lowPolls } : {}),
            ...(entry.isPlayer === true ? { isPlayer: true } : {}),
            ...(endorsement ? { endorsement } : {}),
        };
        entries.push(withdrawal);
    }
    return entries.length ? entries : undefined;
}

function normalizeCampaignType(raw: unknown): CampaignType {
    return raw === 'presidential' ? 'presidential' : 'parliamentary';
}

export function normalizeGameState(raw: unknown): GameState | null {
    if (!isRecord(raw) || typeof raw.country !== 'string' || !raw.country) return null;

    const countryKey = raw.country;
    const countryData = raw.countryData;
    if (!isRecord(countryData) || !isRecord(countryData.vals)) return null;

    // Presidential campaigns are a separate ruleset: only supported countries
    // keep that type, they always use the national ballot, and they never carry
    // district/presidential residue from a different campaign type.
    const campaignType: CampaignType = normalizeCampaignType(raw.campaignType) === 'presidential'
        && supportsPresidentialCampaign(countryKey) ? 'presidential' : 'parliamentary';

    const candidatesRaw = raw.candidates;
    if (!Array.isArray(candidatesRaw) || candidatesRaw.length === 0) return null;

    const savedCandidates = candidatesRaw.filter((candidate): candidate is Record<string, unknown> => {
        return isRecord(candidate)
            && typeof candidate.id === 'number'
            && typeof candidate.party === 'string'
            && Array.isArray(candidate.vals)
            && candidate.vals.length === 7;
    }) as unknown as Array<GameState['candidates'][number] & { launchPollsRemaining?: unknown }>;
    if (savedCandidates.length !== candidatesRaw.length) return null;
    // Candidate IDs key every engine map and on-disk reference; duplicates make
    // lookups bind to an arbitrary party, so reject malformed saves up front.
    const seenCandidateIds = new Set<number>();
    const seenPartyNames = new Set<string>();
    for (const candidate of savedCandidates) {
        const party = candidate.party.trim();
        if (!Number.isSafeInteger(candidate.id) || candidate.id < 0 || seenCandidateIds.has(candidate.id)
            || !party || seenPartyNames.has(party)) return null;
        seenCandidateIds.add(candidate.id);
        seenPartyNames.add(party);
    }
    const candidates = savedCandidates.map(({ launchPollsRemaining, ...candidate }) => {
        if (typeof launchPollsRemaining === 'number' && Number.isFinite(launchPollsRemaining) && launchPollsRemaining > 0) {
            const remaining = Math.min(8, launchPollsRemaining);
            candidate.nascent_penalty = Math.max(candidate.nascent_penalty ?? 0, Math.round(NEW_PARTY_NASCENT_PENALTY * remaining / 8));
        }
        const scope = sanitizePartyScope(candidate.scope, countryKey, campaignType);
        const coalition = candidate.coalition === true;
        const leaderTrait = isLeaderTrait(candidate.leaderTrait)
            ? candidate.leaderTrait
            : assignLeaderTrait(String(candidate.name ?? ''), String(candidate.party ?? ''));
        const trust = typeof candidate.trust === 'number' && Number.isFinite(candidate.trust)
            ? Math.max(-TRUST_CLAMP, Math.min(TRUST_CLAMP, candidate.trust)) : undefined;
        const record = typeof candidate.record === 'number' && Number.isFinite(candidate.record)
            ? Math.max(-RECORD_CLAMP, Math.min(RECORD_CLAMP, candidate.record)) : undefined;
        const rawHistory = isRecord(candidate.recentAxisHistory) ? candidate.recentAxisHistory : undefined;
        const recentAxisHistory = rawHistory
            ? Object.fromEntries(
                Object.entries(rawHistory).filter(([axis, entry]) =>
                    (VALUES as readonly string[]).includes(axis)
                    && isRecord(entry)
                    && typeof entry.week === 'number' && Number.isFinite(entry.week)
                    && typeof entry.delta === 'number' && Number.isFinite(entry.delta)
                ).map(([axis, entry]) => [axis, { week: (entry as { week: number }).week, delta: (entry as { delta: number }).delta }])
            )
            : undefined;
        const rawOwnership = isRecord(candidate.issueOwnership) ? candidate.issueOwnership : undefined;
        const issueOwnership = rawOwnership
            ? Object.fromEntries(
                Object.entries(rawOwnership).filter(([axis, val]) =>
                    (VALUES as readonly string[]).includes(axis)
                    && typeof val === 'number' && Number.isFinite(val) && Math.abs(val) >= 0.25
                ).map(([axis, val]) => [axis, Math.max(-OWNERSHIP_CLAMP, Math.min(OWNERSHIP_CLAMP, val as number))])
            )
            : undefined;
        const splitCooldownUntil = typeof candidate.splitCooldownUntil === 'number'
            && Number.isSafeInteger(candidate.splitCooldownUntil) && candidate.splitCooldownUntil > 0
            ? candidate.splitCooldownUntil : undefined;
        const { scope: _scope, coalition: _coalition, leaderTrait: _trait, trust: _trust, record: _record, recentAxisHistory: _history, issueOwnership: _ownership, splitCooldownUntil: _splitCooldown, ...rest } = candidate;
        return {
            ...rest,
            leaderTrait,
            ...(scope ? { scope } : {}),
            ...(coalition ? { coalition: true } : {}),
            ...(trust !== undefined ? { trust } : {}),
            ...(record !== undefined ? { record } : {}),
            ...(recentAxisHistory && Object.keys(recentAxisHistory).length > 0 ? { recentAxisHistory } : {}),
            ...(issueOwnership && Object.keys(issueOwnership).length > 0 ? { issueOwnership } : {}),
            ...(splitCooldownUntil !== undefined ? { splitCooldownUntil } : {}),
        };
    });

    // Resolve the player from the normalized roster; never keep the raw copy.
    const rawPlayer = isRecord(raw.playerCandidate) ? raw.playerCandidate : undefined;
    const playerCandidate = (rawPlayer && typeof rawPlayer.id === 'number'
        ? candidates.find(candidate => candidate.id === rawPlayer.id)
        : undefined)
        ?? candidates.find(candidate => candidate.is_player)
        ?? null;

    const totalPolls = Number.isFinite(raw.totalPolls) && (raw.totalPolls as number) > 0
        ? Math.floor(raw.totalPolls as number)
        : 52;
    const currentPoll = Number.isFinite(raw.currentPoll) ? Math.max(0, Math.floor(raw.currentPoll as number)) : 0;
    const phase = VALID_PHASES.includes(raw.phase as GameState['phase'])
        ? raw.phase as GameState['phase']
        : 'setup';

    const base = raw as Record<string, unknown>;
    const recordedShock = base.governmentShockThisWeek;
    const pastPollingTerms = Array.isArray(base.pastPollingTerms)
        ? base.pastPollingTerms.filter(term => isRecord(term) && Array.isArray(term.polls) && term.polls.length
            && (term.blocs === undefined || Array.isArray(term.blocs))).slice(-5).map(term => ({
            ...term,
            term: positiveInteger(term.term),
            startWeek: positiveInteger(term.startWeek),
        })) as NonNullable<GameState['pastPollingTerms']>
        : [];
    const completedCampaignWeeks = typeof base.completedCampaignWeeks === 'number' && Number.isSafeInteger(base.completedCampaignWeeks)
        ? Math.max(0, base.completedCampaignWeeks)
        : pastPollingTerms.reduce((weeks, term) => {
            const origin = term.startWeek === undefined ? weeks : term.startWeek - 1;
            return campaignWeekAt(origin, positiveInteger(term.polls.at(-1)?.week) ?? 0);
        }, 0);
    const normalizedCountryData = {
        ...(countryData as Record<string, unknown>),
        headOfGovernmentTitle: getHeadOfGovernmentTitle(
            countryData as { headOfGovernmentTitle?: string }
        )
    };
    const incumbentGovernment = Array.isArray(base.incumbentGovernment)
        ? base.incumbentGovernment.filter((party): party is string => typeof party === 'string') : undefined;
    const incumbentCabinet = isRecord(base.incumbentCabinet) && incumbentGovernment?.length
        ? Object.fromEntries(Object.entries(base.incumbentCabinet).flatMap(([office, holders]) =>
            Object.hasOwn(CABINET_POSITIONS, office) && Array.isArray(holders)
                ? [[office, holders.filter(party => typeof party === 'string' && incumbentGovernment.includes(party))
                    .slice(0, CABINET_POSITIONS[office].max_slots)]] : [])) : undefined;
    const playerPartyPolitics = normalizePartyPolitics(base.playerPartyPolitics, candidates, phase,
        campaignWeekAt(completedCampaignWeeks, currentPoll));
    const dispute = playerPartyPolitics?.dispute;
    const pendingFaction = playerCandidate && dispute && !dispute.due ? factionEvent(playerCandidate, dispute) : undefined;
    const savedFactionContext = isRecord(base.pendingEventContext) && base.pendingEventContext.source === 'faction'
        ? base.pendingEventContext : undefined;
    const snapElection = normalizeSnapElection(base.snapElection, currentPoll, totalPolls, phase);
    const absoluteWeek = campaignWeekAt(completedCampaignWeeks, currentPoll);
    const savedCall = positiveInteger(base.lastMandateCallWeek);
    const lastMandateCallWeek = savedCall !== undefined && savedCall <= absoluteWeek ? savedCall
        : snapElection?.reason === 'fresh-mandate' ? campaignWeekAt(completedCampaignWeeks, snapElection.calledWeek) : undefined;
    const scores = (value: unknown, max: number, names?: readonly string[]) => isRecord(value)
        ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => {
            const [party, points] = entry;
            return (!names || names.includes(party))
                && typeof points === 'number' && Number.isFinite(points) && points >= 0 && points <= max;
        })) : undefined;
    const confidenceSupport = Array.isArray(base.confidenceSupport) ? [...new Set(base.confidenceSupport.filter(
        (name): name is string => typeof name === 'string' && !incumbentGovernment?.includes(name)
            && candidates.some(candidate => candidate.party === name)))] : undefined;
    const electoralSystem = campaignType === 'presidential'
        ? { mode: 'national-pr' as const }
        : normalizeElectoralSystem(base.electoralSystem, raw.country, isLegacyUsaSenateSave(base, raw.country));
    const presidential = campaignType === 'presidential' ? normalizePresidentialState(base.presidential, raw.country) : undefined;
    const presidentialProjection = campaignType === 'presidential'
        ? normalizePresidentialProjection(base.presidentialProjection, raw.country) : undefined;
    const presidentialWithdrawals = campaignType === 'presidential'
        ? normalizePresidentialWithdrawals(base.presidentialWithdrawals) : undefined;
    const districtResults = campaignType === 'presidential' ? undefined : normalizeDistrictResults(base.districtResults, raw.country);
    return {
        country: raw.country,
        countryData: normalizedCountryData as unknown as GameState['countryData'],
        blocAnchors: normalizeBlocAnchors(base.blocAnchors),
        blocReferences: normalizeBlocReferences(base.blocReferences),
        partyList: typeof base.partyList === 'string' ? base.partyList : '',
        candidates,
        playerCandidate,
        currentPoll,
        totalPolls,
        snapElection,
        lastMandateCallWeek,
        pollResults: Array.isArray(base.pollResults) ? base.pollResults as GameState['pollResults'] : [],
        previousPollResults: isRecord(base.previousPollResults) ? base.previousPollResults as GameState['previousPollResults'] : {},
        initialPollResults: isRecord(base.initialPollResults) ? base.initialPollResults as GameState['initialPollResults'] : {},
        politicalNews: normalizeNews(base.politicalNews, completedCampaignWeeks),
        pendingNews: normalizeNews(base.pendingNews, completedCampaignWeeks),
        playerEventNews: Array.isArray(base.playerEventNews)
            ? (base.playerEventNews as unknown[]).filter((item): item is string => typeof item === 'string')
            : [],
        votingData: Array.isArray(base.votingData) ? base.votingData as number[][] : [],
        pendingParties: Array.isArray(base.pendingParties) ? base.pendingParties : undefined,
        coalitionState: base.coalitionState as GameState['coalitionState'],
        incumbentGovernment,
        incumbentCabinet,
        governmentMandate: scores(base.governmentMandate, 100),
        coalitionTension: scores(base.coalitionTension, COALITION_TENSION_LIMIT, incumbentGovernment?.slice(1) ?? []),
        confidenceSupport,
        phase,
        pollingHistory: Array.isArray(base.pollingHistory) ? base.pollingHistory as GameState['pollingHistory'] : [],
        campaignTerm: positiveInteger(base.campaignTerm) ?? (pastPollingTerms.at(-1)?.term ?? pastPollingTerms.length) + 1,
        completedCampaignWeeks,
        localElections: normalizeLocalElections(base.localElections, raw.country),
        electoralSystem,
        campaignType,
        presidential,
        ...(presidentialProjection ? { presidentialProjection } : {}),
        ...(presidentialWithdrawals ? { presidentialWithdrawals } : {}),
        districtResults,
        previousElection: campaignType === 'presidential' ? undefined : normalizePreviousElection(base.previousElection, raw.country),
        sittingParliament: campaignType === 'presidential' ? undefined : normalizeSittingParliament(base.sittingParliament, raw.country),
        plannedLeaderRetirement: isRecord(base.plannedLeaderRetirement)
          && typeof base.plannedLeaderRetirement.partyId === 'number'
          && Number.isSafeInteger(base.plannedLeaderRetirement.partyId)
          && typeof base.plannedLeaderRetirement.leader === 'string'
          ? { partyId: base.plannedLeaderRetirement.partyId, leader: base.plannedLeaderRetirement.leader }
          : undefined,
        governmentTenures: Array.isArray(base.governmentTenures) ? base.governmentTenures.filter(entry =>
            isRecord(entry) && Number.isSafeInteger(entry.term) && Number.isSafeInteger(entry.week)
            && typeof entry.caretaker === 'boolean'
            && Array.isArray(entry.parties) && entry.parties.every(party => typeof party === 'string')
            && [entry.head, entry.deputy].every(leader => leader === undefined
                || (isRecord(leader) && typeof leader.name === 'string' && typeof leader.party === 'string'))
        ).map(entry => {
            const colours = isRecord(entry.partyColours) ? entry.partyColours : {};
            const parties = entry.parties as string[];
            const partyColours = Object.fromEntries(parties.flatMap(party => {
                const historical = Object.hasOwn(colours, party) ? colours[party] : undefined;
                const colour = typeof historical === 'string' && /^#[0-9a-f]{6}$/i.test(historical)
                    ? historical : candidates.find(candidate => candidate.party === party)?.colour;
                return typeof colour === 'string' && /^#[0-9a-f]{6}$/i.test(colour) ? [[party, colour]] : [];
            }));
            const ideology = Array.isArray(entry.ideology) && entry.ideology.length === VALUES.length
                && entry.ideology.every((value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100)
                ? entry.ideology : undefined;
            const termStartWeek = typeof entry.termStartWeek === 'number' && Number.isSafeInteger(entry.termStartWeek)
                && entry.termStartWeek > 0 ? entry.termStartWeek : undefined;
            const cabinet = isRecord(entry.cabinet) ? Object.fromEntries(Object.entries(entry.cabinet)
                .filter(([office, holders]) => Object.hasOwn(CABINET_POSITIONS, office)
                    && Array.isArray(holders) && holders.every(holder => typeof holder === 'string'))) : undefined;
            return { ...entry, partyColours, ideology, termStartWeek, cabinet,
                playerParty: typeof entry.playerParty === 'string' ? entry.playerParty : undefined,
                departure: typeof entry.departure === 'string' ? entry.departure : undefined,
                mandatePercent: Number.isFinite(entry.mandatePercent) ? entry.mandatePercent : undefined,
                startApproval: normalizeApproval(entry.startApproval, undefined),
                endApproval: normalizeApproval(entry.endApproval, undefined),
            };
        }) as GameState['governmentTenures'] : [],
        ...normalizeLegacy(base, countryKey, campaignType === 'presidential'),
        pastPollingTerms,
        activeTrend: Array.isArray(base.activeTrend) ? base.activeTrend as GameState['activeTrend'] : [],
        trendHistory: Array.isArray(base.trendHistory) ? base.trendHistory as GameState['trendHistory'] : [],
        nextTrendPoll: typeof base.nextTrendPoll === 'number' ? base.nextTrendPoll : null,
        blocStats: Array.isArray(base.blocStats) ? base.blocStats as GameState['blocStats'] : undefined,
        previousBlocStats: Array.isArray(base.previousBlocStats) ? base.previousBlocStats as GameState['previousBlocStats'] : undefined,
        initialBlocStats: Array.isArray(base.initialBlocStats) ? base.initialBlocStats as GameState['initialBlocStats'] : undefined,
        blocStatsHistory: Array.isArray(base.blocStatsHistory) ? base.blocStatsHistory as GameState['blocStatsHistory'] : [],
        postElectionStats: base.postElectionStats as GameState['postElectionStats'],
        eventVariables: base.eventVariables ?? null,
        targetedBlocId: typeof base.targetedBlocId === 'string' ? base.targetedBlocId : null,
        targetingStartWeek: typeof base.targetingStartWeek === 'number' ? base.targetingStartWeek : null,
        targetingWeeksActive: typeof base.targetingWeeksActive === 'number' ? base.targetingWeeksActive : 0,
        pendingPolicyId: phase === 'campaign' && currentPoll > 0 ? getCampaignPolicy(base.pendingPolicyId)?.id : undefined,
        pendingAiPolicies: phase === 'campaign' || phase === 'results' || phase === 'coalition'
            ? normalizeAiPolicies(base.pendingAiPolicies, candidates, campaignWeekAt(completedCampaignWeeks, currentPoll)) : [],
        policyCooldown: typeof base.policyCooldown === 'number' && Number.isSafeInteger(base.policyCooldown)
            ? Math.max(0, Math.min(POLICY_COOLDOWN_POLLS, base.policyCooldown)) : 0,
        pendingPlayerEvent: pendingFaction ?? (savedFactionContext
            ? null : base.pendingPlayerEvent as GameState['pendingPlayerEvent'] ?? null),
        pendingEventContext: pendingFaction ? { source: 'faction',
            paperName: typeof savedFactionContext?.paperName === 'string' ? savedFactionContext.paperName : undefined }
            : savedFactionContext ? null : (base.pendingEventContext as GameState['pendingEventContext']) ?? null,
        recentPartySplit: normalizeRecentPartySplit(base.recentPartySplit, currentPoll),
        playerPartyPolitics,
        lastDecisionWeek: typeof base.lastDecisionWeek === 'number' && base.lastDecisionWeek <= currentPoll
            ? base.lastDecisionWeek : 0,
        lastDecisionFeedback: (() => {
            const raw = base.lastDecisionFeedback as Record<string, unknown> | undefined;
            if (phase !== 'campaign' || !raw || typeof raw !== 'object') return undefined;
            if (raw.week !== currentPoll || (raw.kind !== 'decision' && raw.kind !== 'policy' && raw.kind !== 'strategy')) return undefined;
            if (typeof raw.summary !== 'string' || !Array.isArray(raw.signals)) return undefined;
            const signals = raw.signals.filter((s): s is NonNullable<GameState['lastDecisionFeedback']>['signals'][number] =>
                !!s && typeof s === 'object'
                && typeof (s as { label?: unknown }).label === 'string'
                && ['positive', 'negative', 'neutral'].includes(String((s as { tone?: unknown }).tone)),
            ).slice(0, 4);
            return signals.length ? { week: currentPoll, kind: raw.kind, summary: raw.summary, signals } : undefined;
        })(),
        lastEventWeek: typeof base.lastEventWeek === 'number' ? base.lastEventWeek : currentPoll,
        recentEventTitles: Array.isArray(base.recentEventTitles)
            ? (base.recentEventTitles as unknown[]).filter((t): t is string => typeof t === 'string').slice(-EVENT_TITLE_MEMORY)
            : [],
        trendMomentum: (() => {
            const raw = base.trendMomentum;
            if (!isRecord(raw)) return {};
            const out: Record<string, number> = {};
            for (const [axis, value] of Object.entries(raw)) {
                if (typeof value === 'number' && Number.isFinite(value)) {
                    out[axis] = Math.max(-TREND_MOMENTUM_MAX, Math.min(TREND_MOMENTUM_MAX, value));
                }
            }
            return out;
        })(),
        initialMoodValues: isRecord(base.initialMoodValues)
            ? (base.initialMoodValues as unknown as GameState['initialMoodValues'])
            : undefined,
        activeStories: Array.isArray(base.activeStories)
            ? (base.activeStories as unknown[]).filter((story): story is NonNullable<GameState['activeStories']>[number] => {
                if (!story || typeof story !== 'object') return false;
                const candidate = story as Record<string, unknown>;
                return typeof candidate.id === 'string'
                    && typeof candidate.definitionId === 'string'
                    && isRecord(candidate.variables);
            }).map(story => ({
                ...story,
                variables: Object.fromEntries(Object.entries(story.variables).filter(([, value]) => typeof value === 'string')),
                papersUsed: Array.isArray(story.papersUsed) ? story.papersUsed : [],
                coverage: Array.isArray(story.coverage) ? story.coverage : [],
            }))
            : [],
        nextStoryPoll: typeof base.nextStoryPoll === 'number' ? base.nextStoryPoll : STORY_FIRST_WEEK,
        recentStoryPlaces: Array.isArray(base.recentStoryPlaces)
            ? base.recentStoryPlaces.filter((place): place is string => typeof place === 'string' && !!place.trim()).slice(0, 6) : [],
        recentStoryIds: Array.isArray(base.recentStoryIds)
            ? (base.recentStoryIds as unknown[]).filter((id): id is string => typeof id === 'string')
            : [],
        governmentApproval: normalizeApproval(base.governmentApproval, undefined),
        governmentVoteShare: typeof base.governmentVoteShare === 'number' && Number.isFinite(base.governmentVoteShare)
            ? Math.max(0, Math.min(100, base.governmentVoteShare)) : undefined,
        lowConfidencePolls: base.lowConfidencePolls === 1 ? 1 : 0,
        governmentCollapse: normalizeCollapse(base.governmentCollapse, currentPoll),
        previousApproval: normalizeApproval(base.previousApproval, undefined),
        governmentShockThisWeek: typeof recordedShock === 'number' && Number.isFinite(recordedShock)
            ? Math.max(0, Math.min(MAX_GOVERNMENT_SHOCK_PER_WEEK, recordedShock))
            : 0,
        weeksInGovernment: typeof base.weeksInGovernment === 'number' ? base.weeksInGovernment : 0,
        consecutiveLeadWeeks: typeof base.consecutiveLeadWeeks === 'number' && Number.isFinite(base.consecutiveLeadWeeks) && base.consecutiveLeadWeeks >= 0
            ? base.consecutiveLeadWeeks
            : (typeof base.weeksInGovernment === 'number' && Number.isFinite(base.weeksInGovernment) && base.weeksInGovernment >= 0
                ? base.weeksInGovernment : 0),
        cabinetTenureWeeks: (() => {
            const normalizedWeeks = typeof base.weeksInGovernment === 'number' && Number.isFinite(base.weeksInGovernment) && base.weeksInGovernment >= 0
                ? base.weeksInGovernment : 0;
            const rawTenures = isRecord(base.cabinetTenureWeeks) ? base.cabinetTenureWeeks : undefined;
            const tenures: Record<string, number> = {};
            for (const party of incumbentGovernment ?? []) {
                const raw = rawTenures?.[party];
                tenures[party] = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : normalizedWeeks;
            }
            return Object.keys(tenures).length ? tenures : undefined;
        })(),
        returningGovernmentBounce: typeof base.returningGovernmentBounce === 'number' && Number.isFinite(base.returningGovernmentBounce)
            ? Math.max(0, Math.min(2, base.returningGovernmentBounce)) : 0,
        fundamentals: base.fundamentals ? normalizeFundamentals(base.fundamentals) : undefined,
        previousFundamentals: base.previousFundamentals ? normalizeFundamentals(base.previousFundamentals) : undefined,
        fundamentalsModifiers: normalizeFundamentalsModifiers(base.fundamentalsModifiers),
        regionalEffects: (() => {
            if (!isRecord(base.regionalEffects)) return undefined;
            const out: NonNullable<GameState['regionalEffects']> = {};
            for (const [region, parties] of Object.entries(base.regionalEffects)) {
                if (!region.trim() || !isRecord(parties)) continue;
                const cleanParties: Record<string, { utility: number; turnout?: number; weeks: number; source?: string }> = {};
                for (const [party, eff] of Object.entries(parties)) {
                    if (!party.trim() || !isRecord(eff)) continue;
                    if (typeof eff.utility !== 'number' || !Number.isFinite(eff.utility)) continue;
                    if (typeof eff.weeks !== 'number' || !Number.isSafeInteger(eff.weeks) || eff.weeks <= 0) continue;
                    cleanParties[party] = {
                        utility: Math.max(-600, Math.min(600, eff.utility)),
                        ...(typeof eff.turnout === 'number' && Number.isFinite(eff.turnout)
                            ? { turnout: Math.max(-0.12, Math.min(0.12, eff.turnout)) } : {}),
                        weeks: Math.min(52, eff.weeks),
                        ...(typeof eff.source === 'string' ? { source: eff.source } : {}),
                    };
                }
                if (Object.keys(cleanParties).length > 0) out[region] = cleanParties;
            }
            return Object.keys(out).length > 0 ? out : undefined;
        })(),
        regionalFocus: (() => {
            const rf = base.regionalFocus;
            if (!isRecord(rf) || typeof rf.region !== 'string' || !rf.region.trim()) return null;
            const region = rf.region.trim();
            const eligible = eligibleCampaignRegions({
                country: countryKey,
                campaignType,
                electoralSystem,
                candidates,
                playerCandidate,
            });
            if (eligible.length > 0 && !eligible.includes(region)) return null;
            const weeksActive = typeof rf.weeksActive === 'number' && Number.isSafeInteger(rf.weeksActive) && rf.weeksActive >= 0
                ? rf.weeksActive : 0;
            const committedRegion = typeof rf.committedRegion === 'string' && rf.committedRegion.trim()
                ? rf.committedRegion.trim() : region;
            const committedWeeks = typeof rf.committedWeeks === 'number' && Number.isSafeInteger(rf.committedWeeks) && rf.committedWeeks >= 0
                ? rf.committedWeeks : weeksActive;
            return { region, weeksActive, committedRegion, committedWeeks };
        })(),
        agendaCampaign: (() => {
            const ac = base.agendaCampaign;
            if (!isRecord(ac) || !(VALUES as readonly string[]).includes(String(ac.axis))) return null;
            if (typeof ac.weeksRemaining !== 'number' || !Number.isSafeInteger(ac.weeksRemaining) || ac.weeksRemaining <= 0) return null;
            const totalWeeks = typeof ac.totalWeeks === 'number' && Number.isSafeInteger(ac.totalWeeks) && ac.totalWeeks > 0
                ? Math.min(12, ac.totalWeeks) : AGENDA_DURATION_WEEKS;
            const strength = typeof ac.strength === 'number' && Number.isFinite(ac.strength)
                ? Math.max(0.1, Math.min(0.6, ac.strength)) : 0.5;
            return {
                axis: ac.axis as typeof VALUES[number],
                weeksRemaining: Math.min(totalWeeks, ac.weeksRemaining),
                totalWeeks,
                strength,
            };
        })(),
        agendaCooldown: typeof base.agendaCooldown === 'number' && Number.isSafeInteger(base.agendaCooldown)
            ? Math.max(0, Math.min(AGENDA_COOLDOWN_WEEKS, base.agendaCooldown)) : 0,
        contrastCampaign: (() => {
            const cc = base.contrastCampaign;
            if (!isRecord(cc) || typeof cc.targetId !== 'number' || !Number.isSafeInteger(cc.targetId)) return null;
            if (typeof cc.targetParty !== 'string' || !cc.targetParty.trim()) return null;
            if (!(VALUES as readonly string[]).includes(String(cc.axis))) return null;
            if (typeof cc.weeksRemaining !== 'number' || !Number.isSafeInteger(cc.weeksRemaining) || cc.weeksRemaining <= 0) return null;
            const target = candidates.find(c => c.id === cc.targetId && !c.is_player && !c.withdrawn);
            if (!target) return null;
            const totalWeeks = typeof cc.totalWeeks === 'number' && Number.isSafeInteger(cc.totalWeeks) && cc.totalWeeks > 0
                ? Math.min(12, cc.totalWeeks) : CONTRAST_DURATION_WEEKS;
            return {
                targetId: target.id,
                targetParty: target.party,
                axis: cc.axis as typeof VALUES[number],
                weeksRemaining: Math.min(totalWeeks, cc.weeksRemaining),
                totalWeeks,
            };
        })(),
        contrastCooldown: typeof base.contrastCooldown === 'number' && Number.isSafeInteger(base.contrastCooldown)
            ? Math.max(0, Math.min(CONTRAST_COOLDOWN_WEEKS, base.contrastCooldown)) : 0,
        governingPriority: isGoverningPriority(base.governingPriority) ? base.governingPriority : 'balanced',
        noConfidenceCooldown: typeof base.noConfidenceCooldown === 'number' && Number.isSafeInteger(base.noConfidenceCooldown)
            ? Math.max(0, Math.min(NO_CONFIDENCE_COOLDOWN, base.noConfidenceCooldown)) : 0,
    };
}

function normalizeElectoralSystem(raw: unknown, country: string, legacyUsaSenate = false): GameState['electoralSystem'] {
    if (!isRecord(raw)) return { mode: 'national-pr' };
    let mode = raw.mode;
    if (country === 'USA') {
        if (mode === 'district-pr') mode = 'district-fptp';
        else if (mode === 'district-fptp' && legacyUsaSenate) mode = 'district-block';
    }
    const valid: ElectionMode[] = availableElectionModes(country);
    return { mode: valid.includes(mode as ElectionMode) ? mode as ElectionMode : 'national-pr' };
}

function isEngineState(value: unknown): value is EngineState {
    if (!isRecord(value)) return false;
    const ok = (v: unknown) => v === null || Array.isArray(v);
    return ok(value.lastChoices) && ok(value.initialChoices) && ok(value.voterBlocIds)
        && (value.voterBlocIntentions === undefined || ok(value.voterBlocIntentions))
        && (value.voterDistricts === undefined || value.voterDistricts === null
            || (Array.isArray(value.voterDistricts) && value.voterDistricts.every(entry => typeof entry === 'string' || entry === null)));
}

export function exportSaveGame(gameState: GameState) {
    const save = captureSave(gameState);

    const blob = new Blob([JSON.stringify(save)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const clean = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const countryName = clean(gameState.country) || 'unknown';
    const partyName = clean(gameState.playerCandidate?.party || 'none') || 'none';
    const date = new Date().toISOString().split('T')[0];
    const fileName = `${countryName}-${partyName}-polplayground-${date}.json`;

    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute("href", url);
    dlAnchorElem.setAttribute("download", fileName);
    document.body.appendChild(dlAnchorElem);
    dlAnchorElem.click();
    track('save_export', { country: gameState.country, week: gameState.currentPoll, totalPolls: gameState.totalPolls });
    document.body.removeChild(dlAnchorElem);
    URL.revokeObjectURL(url);
}

export function decodeSave(raw: unknown): LoadedSave | null {
    // Old files may contain a raw GameState without voter memory.
    const wrapped = isRecord(raw) && isRecord(raw.gameState);
    const gameState = normalizeGameState(wrapped ? raw.gameState : raw);
    if (!gameState) return null;
    let engineState = wrapped && isEngineState(raw.engineState) ? raw.engineState : null;
    if (engineState?.voterDistricts) {
        const known = getAllDistrictIds(gameState.country);
        if (known && engineState.voterDistricts.some(id => id !== null && !known.has(id))) {
            engineState = { ...engineState, voterDistricts: undefined };
        }
    }
    const { countryData, votingData } = gameState;
    if (countryData.blocs?.length && gameState.pollResults.length) {
        // The saved ballots and assignments describe the displayed poll. A legacy migration can rebuild assignments for future polls.
        gameState.unaffiliatedVoters = summarizeUnaffiliatedVoters(engineState?.lastChoices, engineState?.voterBlocIds,
            gameState.pollResults.map(result => result.candidate), votingData);
    }
    const anchors = gameState.blocAnchors ?? captureBlocAnchors(countryData);
    if ((!wrapped || raw.version !== SAVE_VERSION) && anchors && countryData.blocs?.length) {
        gameState.blocAnchors = anchors;
        countryData.blocs = countryData.blocs.map(bloc => ({ ...bloc, center: anchors.byBloc[bloc.id] ?? bloc.center }));
        const population = votingData[0]?.length;
        if (population && VALUES.every((_, axis) => Array.isArray(votingData[axis]) && votingData[axis].length === population)) {
            const { blocs, membership, intentions, recentOrigins } = reviewBlocMembership(votingData, countryData.blocs,
                gameState.blocReferences ?? anchors, engineState?.voterBlocIds ?? null, engineState?.voterBlocIntentions ?? null,
                false, engineState?.voterBlocOrigins ?? null);
            countryData.blocs = blocs;
            engineState = { lastChoices: null, initialChoices: null, ...engineState,
                voterBlocIds: membership, voterBlocIntentions: intentions, voterBlocOrigins: recentOrigins };
        }
    }
    if (gameState.blocStats?.length) {
        const memberValues = summarizeBlocMemberValues(gameState.votingData, gameState.countryData.blocs ?? [],
            engineState?.voterBlocIds ?? null);
        gameState.blocStats = gameState.blocStats.map(bloc => ({ ...bloc, memberValues: memberValues.get(bloc.blocId) }));
    }
    return { gameState, engineState };
}

export function importSaveGame(jsonString: string): LoadedSave | null {
    try {
        return decodeSave(JSON.parse(jsonString));
    } catch (e) {
        console.error("Failed to parse save file", e);
    }
    return null;
}

export function restoreSaveMemory(save: LoadedSave) {
    const { gameState, engineState } = save;
    if (engineState) {
        const initialPartyNames = engineState.initialPartyNames ?? Object.fromEntries(gameState.candidates
            .filter(candidate => Object.hasOwn(gameState.initialPollResults, candidate.party))
            .map(candidate => [candidate.id, candidate.party]));
        setEngineState({ ...engineState, initialPartyNames });
    } else {
        resetEngineState();
    }
}
