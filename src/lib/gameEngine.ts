import { Candidate, Country, VALUES, EVENT_EFFECT_MULTIPLIER, PoliticalValues, DEBUG, TOO_FAR_DISTANCE, BASE_PARTICIPATION, VOTE_MANDATE, ActiveTrend, TrendDefinition, PoliticalValueKey, PROBABILISTIC_VOTING, SOFTMAX_BETA, LOYALTY_UTILITY, VoterBloc, IdeologyDrift, EVENT_DRIFT_WEEKS, Event, PollingSnapshot, AmbientSignals, EVENT_BOOST_TO_UTILITY, STANDING_CLAMP, STANDING_DECAY, STANDING_FLOOR, POLITICAL_DYNAMICS_UTILITY_SCALE, LEADER_RESET_UTILITY, TREND_MAGNITUDE_SCALE, TREND_MOMENTUM_DECAY, TREND_MOMENTUM_ALIGN_WEIGHT, TREND_MOMENTUM_OPPOSE_WEIGHT, TREND_MOMENTUM_MAX, PARTY_NAME_MAX_LENGTH, NEW_PARTY_NASCENT_PENALTY, NEW_PARTY_MAX_LEADING_SHARE, NEW_PARTY_MIN_TURNOUT, SPLIT_WING_OFFSET_MIN, SPLIT_WING_OFFSET_MAX, SPLIT_OTHER_AXIS_NOISE, SPLIT_TREND_WINDOW, SPLIT_CHANCE_MULTIPLIER, MERGER_KEEP_NAME_CHANCE } from '@/types/game';

import {
  BLOC_REACTION_TEMPLATES,
  PARTY_SPLIT_TEMPLATES,
  PARTY_SPLIT_REACTION_TEMPLATES,
  PARTY_BREAKAWAY_TEMPLATES,
  PARTY_BREAKAWAY_REACTION_TEMPLATES,
  PARTY_MERGER_TEMPLATES,
  PARTY_MERGER_REACTION_TEMPLATES,
  PARTY_ABSORPTION_TEMPLATES,
  NEW_PARTY_TEMPLATES,
  NEW_PARTY_REACTION_TEMPLATES,
} from '@/lib/newsTemplates';
import {
  generateMergedPartyNames,
  calculateIdeologySimilarity,
  type Party,
} from '@/lib/partyMerger';
import {
  generateSplitNames,
  generateBreakawayName,
  generateNewPartyName,
  issueLabel,
  generateDistinctColour,
  pickUniqueName,
  resolvePartyNameLexicon,
  type PartyNameContext,
} from '@/lib/partyNames';

import { pickLaunchPlace } from '@/lib/places';
import { findEntrantPlatform, minimumEntrantReach, MIN_ENTRANT_SHARE, normalizedSalienceWeights, POOR_FIT_DISTANCE, weightedIdeologyLoss } from '@/lib/partyPlatform';
import { advanceBlocReferences, BLOC_REVIEW_INTERVAL, reviewBlocMembership, summarizeBlocMemberValues, summarizeUnaffiliatedVoters } from '@/lib/voterBlocs';
import { advanceAttachment, advanceOpening, attachedParty, attachmentStrength, hasDurableOpening, OPENING_WEEKS, transferAttachments, type PartyLoyalty } from '@/lib/voterMemory';
import type { BlocAnchors, BlocReferences, BlocStatistics, VoterGroupStatistics } from '@/types/game';

import { generateLeaderName } from '@/lib/leaderNames';
import { districtAllowsParty, getCountryDistricts, sanitizeScopeForDistricts } from '@/lib/districts';
import { calibrateDistrictBlocShares } from '@/lib/districtProjection';
import { ballotContexts, buildDistrictLocalTables, districtGeographicKeys, participationRank, type BallotContext, type DistrictLocalTables, type PollOptions } from '@/lib/ballotContext';
import { applyAxisHistoryAndUTurn } from '@/lib/fundamentals';
import { assignLeaderTrait, resolveLeaderTrait } from '@/lib/campaignStrategy';
import { mergeOwnership, recordIssueOwnershipAction, scaleOwnership } from '@/lib/governingStrategy';
import type { CountryDistricts, DistrictDefinition, DistrictTacticalTransfers, DistrictTally, ElectionMode } from '@/types/districts';

export type { PollOptions } from '@/lib/ballotContext';

// Generate random normal distribution using Box-Muller transform
function randomNormal(mean: number = 0, std: number = 1): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random(); // Converting [0,1) to (0,1)
  while (v === 0) v = Math.random();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return z * std + mean;
}

export function createCandidate(
  id: number,
  name: string,
  party: string,
  prog_cons: number,
  nat_glob: number,
  env_eco: number,
  soc_cap: number,
  pac_mil: number,
  auth_ana: number,
  rel_sec: number,
  colour?: string,
  swing?: number,
  nascent_penalty?: number,
  scope?: string[],
  coalition?: boolean
): Candidate {
  return {
    id,
    name,
    party,
    leaderTrait: assignLeaderTrait(name, party),
    ...(scope?.length ? { scope: [...scope] } : {}),
    ...(coalition ? { coalition: true } : {}),
    base_utility_modifier: 0,
    poll_percentage: 0,
    vals: [prog_cons, nat_glob, env_eco, soc_cap, pac_mil, auth_ana, rel_sec],
    colour: colour || 'gray',
    swing,
    nascent_penalty,
    is_player: false
  };
}

/** Deep-enough copy of a candidate for one poll transition.
 *  The engine mutates candidates (values, trends, drifts, penalties), so callers
 *  must pass copies rather than objects that are already in React state. */
export function cloneCandidate(candidate: Candidate): Candidate {
  return {
    ...candidate,
    vals: [...candidate.vals],
    trend: candidate.trend ? { ...candidate.trend } : undefined,
    ideologyDrift: candidate.ideologyDrift ? { ...candidate.ideologyDrift } : undefined,
    eventDrifts: candidate.eventDrifts?.map(drift => ({ ...drift })),
    recentAxisHistory: candidate.recentAxisHistory
      ? Object.fromEntries(
        Object.entries(candidate.recentAxisHistory).map(([k, v]) => [k, v ? { ...v } : v])
      )
      : undefined,
    issueOwnership: candidate.issueOwnership ? { ...candidate.issueOwnership } : undefined,
  };
}

interface LeadershipResignation {
  party: string;
  leader: string;
}

interface LeadershipChanges {
  candidates: Candidate[];
  news: string[];
  resignations: LeadershipResignation[];
  retainedLeaders: string[];
  playerCrisisEvent: Event | null;
}

export function checkForLeadershipChanges(
  candidates: Candidate[],
  initialPollResults: Record<string, number>,
  currentResults: Record<string, number>,
  country: string,
  incumbentGovernment?: string[],
  leaderTitle: string = 'Prime Minister',
): LeadershipChanges {
  const news: string[] = [];
  const resignations: LeadershipResignation[] = [];
  const retainedLeaders: string[] = [];
  let playerCrisisEvent: Event | null = null;
  const reservedNames = candidates.map(party => party.name);
  const updatedCandidates = candidates.map(candidate => {

    // Check if the party has recently replaced its leader
    let leaderCooldown = 0;
    if (candidate.leaderCooldown && candidate.leaderCooldown > 0) { leaderCooldown = candidate.leaderCooldown; }
    // instead of immediately returning, make it affect the leadership change probability

    // Must be tracking the party's initial polling
    const initialPolling = candidate.leadershipBaseline ?? initialPollResults[candidate.party];
    if (initialPolling === undefined) return candidate;

    const currentPolling = currentResults[candidate.party];
    if (currentPolling === undefined) return candidate;

    const titleCase = (str: string) => str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');

    // Scaling threshold: chance increases as poll drop increases
    if (initialPolling >= 1 && currentPolling < initialPolling) {
      const dropPercentage = (initialPolling - currentPolling) / initialPolling;

      // Scaling probability every week:
      // Drop 30% -> ~1.539% chance
      // Drop 50% -> ~11.8% chance
      // Drop 70% -> ~45.6% chance
      let leadershipChangeProb = (Math.min(1, 1.9 * Math.pow(dropPercentage, 4)));

      if (leaderCooldown > 5) {
        // Absolute immunity when cooldown is high
        leadershipChangeProb = 0;
      } else if (leaderCooldown > 0) {
        // Tapers off as cooldown drops from 5 to 1
        leadershipChangeProb = leadershipChangeProb * (1 - (leaderCooldown / 5));
      }

      if (Math.random() < leadershipChangeProb) {
        const oldName = candidate.name;
        const newName = generateLeaderName(country, reservedNames);
        reservedNames.push(newName);
        if (newName === oldName) return candidate;


        // Softly reset standing to give the new leader a fresh start without wiping deep scandals to 0
        const baseModifierReset = Math.max(
          -STANDING_CLAMP,
          Math.min(STANDING_CLAMP, (candidate.base_utility_modifier || 0) * 0.5 + LEADER_RESET_UTILITY)
        );

        const isGovLeader = incumbentGovernment && incumbentGovernment.length > 0 && incumbentGovernment[0] === candidate.party;


        if (candidate.is_player) {
          const titles = [
            "Leadership Crisis!",
            "Knives Out!",
            "Polling Collapse!",
            "Party Revolt!"
          ];
          const descriptions = [
            `The latest polls are a disaster, and factions within ${candidate.party} are demanding your resignation. ${newName} has emerged as the prospective new leader. How do you respond?`,
            `Your polling performance has angered party insiders. A prominent backbencher, ${newName}, is courting officials to oust you from the leadership of ${candidate.party}. How do you respond?`,
            `The campaign is in freefall, and the ratings are ugly. Key figures in ${candidate.party} are officially calling for your head, throwing their support behind ${newName}. How do you respond?`,
            `Sensing blood in the water after a bruising week in the polls, ${newName} has launched a formal leadership challenge against you. The mood in ${candidate.party} is mutinous.`
          ];

          const titleSelection = titles[Math.floor(Math.random() * titles.length)];
          const descSelection = descriptions[Math.floor(Math.random() * descriptions.length)];

          // Generate event for player
          playerCrisisEvent = {
            title: titleSelection,
            description: descSelection,
            choices: [
              {
                text: `Step down and let ${newName} lead.`,
                effect: {},
                boost: -10,
                internalAction: {
                  type: 'CHANGE_LEADER',
                  newName: newName,
                  oldName: oldName
                }
              },
              {
                text: "Refuse to stand down.",
                effect: {},
                boost: -30,
                internalAction: {
                  type: 'STAY_LEADER'
                }
              }
            ]
          };
          return candidate; // Don't change name right now, player must choose
        }

        let newsOptions = [
          `Following nosedive in polls, ${oldName} resigns as leader of ${candidate.party}`,
          `${candidate.party} shakeup:  ${oldName} resigns, replaced by ${newName}`,
          `${candidate.party} revolt! ${oldName} out, ${newName} in`,
          `${newName} wins ${candidate.party} leadership election after ${oldName} resigns`,
          `${newName} wins leadership of ${candidate.party} after ${oldName} resigns`,
          `${candidate.party} elects ${newName} as new leader after ${oldName} resigns`,
          `${candidate.party} leadership race ends - ${newName} takes over after ${oldName} resigns`,
          `Leadership crisis in ${candidate.party} - ${newName} replaces ${oldName} after resignation`,
          `${oldName} resigns, ${newName} announced as new leader of ${candidate.party}`
        ];

        if (isGovLeader) {
          newsOptions = [
            `CRISIS: ${leaderTitle} ${oldName} resigns following polling collapse`,
            `${leaderTitle} ${oldName} ousted in ${candidate.party} leadership coup; ${newName} to take over`,
            `BREAKING: ${oldName} steps down as ${leaderTitle} of ${titleCase(country)}`,
            `${newName} replaces ${oldName} as ${leaderTitle} of ${titleCase(country)} following internal revolt`,
            `${candidate.party} elects ${newName} to replace ${oldName} as ${leaderTitle}`,
            `${leaderTitle} ${oldName} is OUT, ${newName} is the new ${leaderTitle}`
          ];
        }

        news.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
        news.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
        news.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);


        resignations.push({ party: candidate.party, leader: oldName });
        return {
          ...candidate,
          name: newName,
          leaderTrait: assignLeaderTrait(newName, candidate.party),
          base_utility_modifier: baseModifierReset,
          leaderCooldown: 10,
          leadershipBaseline: currentPolling * 1.2
        };
      }
      else {

        if (!candidate.is_player && leaderCooldown < 5 && dropPercentage > 0.25 && Math.random() < 0.05) {
          retainedLeaders.push(candidate.party);
          const newsOptions = [
            `${candidate.name} retains leadership of ${candidate.party} despite slipping in the polls`,
            `${candidate.name} survives leadership challenge in ${candidate.party}`,
            `${candidate.party} leader ${candidate.name} resists calls to resign`,
            `${candidate.party} leader ${candidate.name} refuses to step down`,
            `${candidate.party} leader ${candidate.name} digs in as party turmoil continues`,
            `${candidate.name} not resigning`,
            `${candidate.name} refuses to resign`
          ];
          news.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
          news.push(newsOptions[Math.floor(Math.random() * newsOptions.length)]);
        }

      }
    }
    return candidate;
  });

  return { candidates: updatedCandidates, news, resignations, retainedLeaders, playerCrisisEvent };
}

export function checkPostElectionLeadershipChanges(
  candidates: Candidate[],
  initialPollResults: Record<string, number>,
  currentResults: Record<string, number>,
  outgoingGov: string[] | undefined,
  newGov: string[],
  country: string,
  retirement?: { partyId: number; leader: string },
): LeadershipChanges {
  const news: string[] = [];
  const resignations: LeadershipResignation[] = [];
  const retainedLeaders: string[] = [];
  let playerCrisisEvent: Event | null = null;

  const reservedNames = candidates.map(party => party.name);
  const updatedCandidates = candidates.map(candidate => {
    const initialPolling = candidate.leadershipBaseline ?? initialPollResults[candidate.party];
    const currentPolling = currentResults[candidate.party];

    if (!candidate.is_player && candidate.id === retirement?.partyId && candidate.name === retirement.leader) {
      const name = generateLeaderName(country, reservedNames);
      if (name !== candidate.name) {
        reservedNames.push(name);
        news.push(`${name} takes over as leader of ${candidate.party} after ${candidate.name} retires`);
        return { ...candidate, name, leaderTrait: assignLeaderTrait(name, candidate.party), leadershipBaseline: currentPolling, leaderCooldown: 10 };
      }
    }

    if (candidate.party === outgoingGov?.[0] && candidate.party === newGov[0]) {
      // A renewed mandate starts a fresh benchmark for future leadership pressure.
      return currentPolling === undefined ? candidate : { ...candidate, leadershipBaseline: currentPolling };
    }

    if (initialPolling === undefined || currentPolling === undefined) return candidate;

    // Only consider large parties
    if (initialPolling < 1) return candidate;

    const dropPercentage = (initialPolling - currentPolling) / initialPolling;

    // The base chance rises with the square of the drop from the leadership benchmark.
    let resignationProb = Math.min(1, 4.0 * Math.pow(dropPercentage, 2));
    if (dropPercentage < 0) { resignationProb = -resignationProb } // if its an increase in polling, it decreases the chance of a leadership challenge, even if party lost government position, but it doesn't completely eliminate it

    // Penalty for losing government
    const wasInGov = outgoingGov?.includes(candidate.party);
    const isInGov = newGov.includes(candidate.party);
    const lostOffice = wasInGov && !isInGov;
    if (lostOffice) {
      resignationProb += 0.50; // Massive +50% chance
    }
    if (candidate.is_player) {
      resignationProb += 0.25; // player is more likely to face leadership challenges (more fun)
    }

    // Report the election result separately from the internal leadership benchmark.
    const openingShare = initialPollResults[candidate.party];
    const lostVotes = openingShare !== undefined && openingShare - currentPolling >= 0.1;
    const setback = lostOffice ? 'after losing its place in government'
      : lostVotes ? `after its vote share fell from ${openingShare.toFixed(1)}% to ${currentPolling.toFixed(1)}%`
        : 'after the election';
    const officeContext = isInGov ? (wasInGov ? ' The party remains in government.' : ' The party is joining the government.') : '';

    if (Math.random() < resignationProb) {
      // Failed the leadership survival roll
      const oldName = candidate.name;
      const newName = generateLeaderName(country, reservedNames);
      reservedNames.push(newName);
      if (newName === oldName) return candidate;

      if (candidate.is_player) {
        const titles = [
          "Leadership Crisis!",
          "Knives Out!",
          "A Challenge to your Leadership",
          "Party Revolt!"
        ];
        const description = `Factions within ${candidate.party} are demanding a change of leader ${setback}.${officeContext} ${newName} has emerged as the challenger. Do you step down or fight to keep your position?`;

        const titleSelection = titles[Math.floor(Math.random() * titles.length)];

        // Generate event for player
        playerCrisisEvent = {
          title: titleSelection,
          description,
          choices: [
            {
              text: `Step down and let ${newName} lead.`,
              effect: {},
              boost: -10,
              internalAction: {
                type: 'CHANGE_LEADER',
                newName: newName,
                oldName: oldName
              }
            },
            {
              text: "Refuse to stand down.",
              effect: {},
              boost: -30,
              internalAction: { type: 'STAY_LEADER' },
            }
          ]
        };
        return candidate; // Don't change name right now, player must choose
      } else {
        const baseModifierReset = Math.max(
          -STANDING_CLAMP,
          Math.min(STANDING_CLAMP, (candidate.base_utility_modifier || 0) * 0.5 + LEADER_RESET_UTILITY)
        );
        news.push(`${oldName} steps down as leader of ${candidate.party} ${setback}.${officeContext}`);
        news.push(...pickDistinctTemplates([
          `${newName} succeeds ${oldName} as leader of ${candidate.party}`,
          `${candidate.party} turns to ${newName} after ${oldName} steps aside`,
          `${newName} takes charge of ${candidate.party} in post-election leadership change`,
        ], 2));

        resignations.push({ party: candidate.party, leader: oldName });
        return {
          ...candidate,
          name: newName,
          leaderTrait: assignLeaderTrait(newName, candidate.party),
          base_utility_modifier: baseModifierReset,
          leaderCooldown: 10,
          leadershipBaseline: currentPolling
        };
      }
    } else {
      // Passed the survival roll, or chance was too low.
      // If the drop was big or they lost gov, it's newsworthy that they survived.
      if (!candidate.is_player && (dropPercentage > 0.3 || lostOffice)) {
        retainedLeaders.push(candidate.party);
        news.push(
          `${candidate.name} retains the leadership of ${candidate.party} ${setback}.${officeContext}`,
          `${candidate.party} leader ${candidate.name} resists calls to step down`,
        );
      }

        // Preserve the effective baseline explicitly. Without this, after the election
      // initialPollResults is reset to the election result, so a survivor with no
      // leadershipBaseline would have their baseline silently changed to the election
      // result rather than keeping the original pre-election polling.
      return {
        ...candidate,
        leadershipBaseline: initialPolling
      };
    }

    return candidate;
  });

  return { candidates: updatedCandidates, news, resignations, retainedLeaders, playerCrisisEvent };
}

const TREND_INTERVAL_MIN = 2;
const TREND_INTERVAL_MAX = 4;
const TREND_VOTER_NOISE = 0.35;
export const MAX_ACTIVE_TRENDS = 2;

const TREND_DEFINITIONS: TrendDefinition[] = [
  {
    id: 'border_backlash',
    titles: [
      'Record Border Crossings Spark National Emergency Debate',
      'New Immigration Quotas Trigger Nationwide Protests',
      'Leaked Border Agency Report Reveals Security Failures',
      'Surge in Undocumented Arrivals Strains Frontier Towns',
      'Politicians Clash Over Deportation Policy After High-Profile Case',
    ],
    shortTitles: ['Border Crisis', 'Immigration Debate', 'Border Security', 'Asylum Surge', 'Migration Politics'],
    descriptions: [
      'A wave of incidents along the border has pushed immigration back to the top of the national agenda, with polls showing record concern.',
      'Leaked internal documents reveal the government has lost track of thousands of visa overstayers, reigniting the border debate.',
      'A viral video of overcrowded processing centres has galvanised voters on both sides of the immigration divide.',
      'A high-profile crime linked to an asylum seeker dominates the news cycle, fuelling demands for tougher controls.',
      'Border towns report infrastructure at breaking point, prompting an emergency parliamentary committee inquiry.',
    ],
    valueKey: 'nat_glob',
    direction: -1,
    directionLabel: 'toward stricter borders',
    axisLabel: 'national identity',
    shiftRange: [7, 20],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'National Debate: {title} — the story dominating the week.'
    ],
    completionTemplates: [
      'Analysis: After {duration} weeks, {title} leaves a lasting shift {directionLabel}.',
      'The storm around {title} finally eases, but the electorate has moved decisively {directionLabel}.',
      'As the {shortTitle} fades, it leaves a clear imprint on the national mood.'
    ]
  },
  {
    id: 'global_outreach',
    titles: [
      'Historic Trade Summit Opens New Era of International Partnership',
      'Landmark Free-Trade Agreement Signed With Major Economic Bloc',
      'Cultural Exchange Programme Reaches Record Participation Levels',
      'Government Unveils Ambitious Global Engagement Strategy',
      'Foreign Investment Surge Credited to Open-Border Policies',
    ],
    shortTitles: ['Trade Summit', 'Free-Trade Deal', 'Global outreach', 'Engagement Strategy', 'Foreign Investment'],
    descriptions: [
      'A sweeping new trade deal promises thousands of jobs and lower prices, boosting public appetite for deeper global integration.',
      'A diplomatic charm offensive—including high-profile cultural festivals and student exchanges—has shifted public opinion toward openness.',
      'Record tourism numbers and a booming export sector have voters crediting globalisation with tangible economic benefits.',
      'A series of high-profile international partnerships has reinvigorated optimism about the country\'s place in the world.',
      'Business leaders report a surge in foreign contracts, reinforcing the case for liberal immigration and trade policies.',
    ],
    valueKey: 'nat_glob',
    direction: 1,
    directionLabel: 'toward open borders',
    axisLabel: 'national identity',
    shiftRange: [6, 11],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Economic Shift: {title} lifts optimism {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} wraps after {duration} weeks, anchoring a significant shift {directionLabel}.',
      'The momentum from {title} subsides, but a clear realignment {directionLabel} remains.',
      'The {shortTitle} concludes, having successfully pivoted the country {directionLabel}.'
    ]
  },
  {
    id: 'climate_alarm',
    titles: [
      'Record-Breaking Wildfires Devastate National Parklands',
      'UN Scientists Issue Dire Warning: Country Must Halve Emissions by 2030',
      'Catastrophic Flooding Displaces Thousands in Coastal Regions',
      'Landmark IPCC Report Triggers Emergency Climate Summit',
      'Heatwave Kills Hundreds, Breaking All Historical Temperature Records',
    ],
    shortTitles: ['Climate Crisis', 'Global Warming', 'Wildfire Disaster', 'Flood Crisis', 'Climate Emergency'],
    descriptions: [
      'Footage of charred national parks and flooded towns has triggered a surge in public demand for urgent climate action.',
      'A new UN assessment warning of irreversible tipping points has turned climate policy from a fringe issue into the defining question of the campaign.',
      'After weeks of extreme weather, a majority of voters now say climate change is the most important issue facing the country.',
      'Emergency hearings in parliament have exposed the government\'s inadequate climate preparedness, sending shockwaves through the electorate.',
      'Scientists warn that this summer\'s disasters are a preview of the new normal without radical policy changes.',
    ],
    valueKey: 'env_eco',
    direction: -1,
    directionLabel: 'toward environmental action',
    axisLabel: 'climate-policy',
    shiftRange: [8, 18],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'National Crisis: {title} shifts public focus {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} ends after {duration} weeks having driven a lasting realignment {directionLabel}.',
      'The crisis triggered by {title} slowly fades, but public opinion is now firmly {directionLabel}.',
      'The legacy of the {shortTitle} is a decisive public shift {directionLabel}.'
    ]
  },
  {
    id: 'industrial_push',
    titles: [
      'Major Manufacturers Announce 50,000 New Jobs in Industrial Revival Plan',
      'Government Deregulation Package Sparks Factory Construction Boom',
      'Energy Sector Expansion Promises Economic Lifeline for Working Towns',
      'Mining Giant Unveils Largest Domestic Investment in a Generation',
      'New Industrial Strategy Prioritises Growth Over Environmental Regulation',
    ],
    shortTitles: ['Industrial Boom', 'Revival Plan', 'Manufacturing Surge', 'Factory Boom', 'Mining Investment'],
    descriptions: [
      'A surge in factory openings and manufacturing orders has shifted the national conversation from climate targets to economic output.',
      'A high-profile government deregulation drive has business leaders predicting the fastest industrial growth in decades.',
      'Unemployment figures in manufacturing hubs have dropped sharply, giving economic-growth arguments new political traction.',
      'A multi-billion-dollar investment announcement in heavy industry has reframed the environment-versus-economy debate.',
      'Soaring energy costs have made voters more sympathetic to arguments for expanding domestic fossil fuel production.',
    ],
    valueKey: 'env_eco',
    direction: 1,
    directionLabel: 'toward industrial growth',
    axisLabel: 'climate-policy',
    shiftRange: [6, 10],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Economic Shift: {title} pulls the debate {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} completes its run, leaving a footprint {directionLabel}.',
      'As {title} fades from the headlines, the electorate has shifted measurably {directionLabel}.',
      'The era of the {shortTitle} leaves the country focused more on {directionLabel}.'
    ]
  },
  {
    id: 'workers_wave',
    titles: [
      'Nationwide Strike Wave Halts Key Industries as Workers Demand Living Wages',
      'Wage Gap Report: CEO Pay 400 Times Median Worker — Public Outrage Grows',
      'Landmark Union Victory Forces Minimum Wage Overhaul',
      'Gig Economy Scandal: Millions of Workers Denied Basic Labour Rights',
      'Mass Layoffs at Major Corporation Spark Workers\' Rights Movement',
    ],
    shortTitles: ['Strike Wave', 'Union Victory', 'Labour Scandal', 'Workers\' Rights', 'Wage Stagnation'],
    descriptions: [
      'A series of high-profile strikes across transport, healthcare and education has put workers\' rights at the centre of the political debate.',
      'A damning report on income inequality, widely shared on social media, has fuelled grassroots pressure for redistribution and stronger unions.',
      'Video footage of workers being dismissed for union activity went viral, galvanising public support for labour protections.',
      'A court ruling exposing the exploitation of gig economy workers has made precarious employment a defining issue of the campaign.',
      'After mass redundancies at a household-name employer, polls show a dramatic shift in voter sympathy {directionLabel}.',
    ],
    valueKey: 'soc_cap',
    direction: -1,
    directionLabel: 'toward worker protections',
    axisLabel: 'economic model',
    shiftRange: [7, 13],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Labour Shift: {title} nudges public debate {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} winds down, but a significant shift {directionLabel} has been locked in.',
      'Workers\' movement sparked by {title} settles after {duration} weeks, leaving lasting change {directionLabel}.',
      'The impact of the {shortTitle} has permanently baseline shifted the {axisLabel}.'
    ]
  },
  {
    id: 'market_mania',
    titles: [
      'Stock Market Hits All-Time High as Tech Sector Leads Economic Boom',
      'Startup Unicorn Boom Creates Wave of New Millionaires',
      'Record Low Unemployment Vindicates Free-Market Reforms',
      'Deregulation Drive Unleashes Private Investment Surge',
      'Central Bank Reports Strongest Growth in Two Decades',
    ],
    shortTitles: ['Market Boom', 'Economic Boom', 'Deregulation Surge', 'Investment Surge', 'Tech Boom'],
    descriptions: [
      'A booming stock market and record corporate earnings have strengthened the hand of free-market advocates across the political spectrum.',
      'Headline figures showing falling unemployment and rising wages are credited to recent deregulation, boosting faith in market-led solutions.',
      'A new generation of entrepreneurs, prominently featured in the media, has shifted public aspirations toward private sector dynamism.',
      'A flood of foreign investment, attracted by the country\'s low-tax environment, has given economic liberals a potent electoral argument.',
      'Business confidence surveys show the highest readings in a generation, reinforcing support for capitalist economic models.',
    ],
    valueKey: 'soc_cap',
    direction: 1,
    directionLabel: 'toward free-market reforms',
    axisLabel: 'economic model',
    shiftRange: [6, 11],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Market Shift: {title} drifts sentiment {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: The boom sparked by {title} settles after {duration} weeks, banking a shift {directionLabel}.',
      '{title} fades from the front pages, but voters have moved measurably {directionLabel}.',
      'The {shortTitle} concludes, having firmly anchored the country {directionLabel}.'
    ]
  },
  {
    id: 'security_alert',
    titles: [
      'Cross-Border Incursion Triggers Defence Emergency Review',
      'Major Terror Plot Foiled: Intelligence Chiefs Demand More Powers',
      'Cyberattack Cripples National Infrastructure, Attributed to Foreign State',
      'Leaked Military Report Warns of Critical Security Vulnerabilities',
      'Ambassador Recalled as Neighbour Conducts Provocative Military Exercises',
    ],
    shortTitles: ['Security Crisis', 'Terrror Plot', 'Cyberattack', 'Defence Review', 'Border Tensions'],
    descriptions: [
      'A foreign military incursion, even if brief, has sent shockwaves through the public and hardened attitudes toward national defence.',
      'The foiling of a large-scale terror plot has intensified calls for expanded surveillance powers and higher defence spending.',
      'A devastating state-sponsored cyberattack on power grids and hospitals has made security a paramount election issue.',
      'A leaked defence assessment warning of a dangerously underfunded military has dominated front pages for days.',
      'Escalating aggression from a neighbouring state has driven a sharp rise in public support for rearmament.',
    ],
    valueKey: 'pac_mil',
    direction: 1,
    directionLabel: 'toward hawkish security',
    axisLabel: 'security posture',
    shiftRange: [7, 13],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Security Crisis: {title} drives discourse {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} concludes with a significant and lasting tilt {directionLabel}.',
      'The threat environment described in {title} fades, but voters have shifted {directionLabel}.',
      'The {shortTitle} has left the electorate permanently more {directionLabel}.'
    ]
  },
  {
    id: 'peace_push',
    titles: [
      'Whistleblower Exposes Billion-Dollar Defence Procurement Fraud',
      'War Memorial Protests Draw Largest Crowds in a Generation',
      'Secret Military Casualty Figures Leaked to Press',
      'Veterans\' Group Condemns Government\'s "Endless War" Posture',
      'Defence Budget Scandal: Overruns Cost Taxpayers Twice the Estimate',
    ],
    shortTitles: ['Defence Scandal', 'Peace Protests', 'Casualty Leak', 'War Backlash', 'Procurement Fraud'],
    descriptions: [
      'A major defence procurement fraud scandal has eroded public trust in military spending and boosted support for demilitarisation.',
      'Mass anti-war protests, timed to a controversial overseas deployment, have put the peace movement back at the centre of politics.',
      'Leaked documents showing far higher military casualties than officially admitted have triggered a public backlash against hawkish policies.',
      'A high-profile veterans\' advocacy group turning against government defence policy has dealt a significant blow to militarist arguments.',
      'Mounting evidence of cost overruns and contractor corruption has weakened public appetite for defence spending.',
    ],
    valueKey: 'pac_mil',
    direction: -1,
    directionLabel: 'toward demilitarisation',
    axisLabel: 'security posture',
    shiftRange: [6, 16],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Peace Shift: {title} reorients the security debate {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: The movement sparked by {title} leaves a significant imprint {directionLabel}.',
      '{title} fades after {duration} weeks, but the electorate has moved {directionLabel}.',
      'The {shortTitle} concludes, having left the public decidedly {directionLabel}.'
    ]
  },
  {
    id: 'order_drive',
    titles: [
      'Violent Crime Rate Hits 20-Year High, Sparking Law-and-Order Crisis',
      'Organised Crime Network Exposed in Major Cities',
      'Shocking CCTV Footage of Unprovoked Attack Goes Viral',
      'Police Report Surge in Gang Activity as Resources Stretched',
      'High-Profile Murder Spree Dominates Weeks of News Coverage',
    ],
    shortTitles: ['Crime Crisis', 'Gang Exposure', 'Attack Viral', 'Gang Activity', 'Safety Alert'],
    descriptions: [
      'A spate of violent crimes in major cities, widely covered in the media, has hardened public attitudes in favour of stronger law enforcement.',
      'An exposé of a sophisticated organised crime network with apparent links to officials has driven demands for a crackdown.',
      'Viral footage of violent street crime, watched tens of millions of times, has electrified the law-and-order debate.',
      'A police union report warning of a crime surge linked to understaffing has given authority advocates a compelling electoral argument.',
      'A series of high-profile murders, extensively covered on television, has pushed safety to the top of the political agenda.',
    ],
    valueKey: 'auth_ana',
    direction: -1,
    directionLabel: 'toward law-and-order authority',
    axisLabel: 'civil liberty',
    shiftRange: [6, 14],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Public Safety Crisis: {title} drags sentiment {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} settles after {duration} weeks with a significant move {directionLabel}.',
      'The public safety panic from {title} eases, but voters are now markedly {directionLabel}.',
      'The {shortTitle} concludes, having left the public decidedly more {directionLabel}.'
    ]
  },
  {
    id: 'liberty_swell',
    titles: [
      'Supreme Court Rules Mass Surveillance Programme Unconstitutional',
      'Wrongful Imprisonment Scandal Exposes Deep Flaws in Justice System',
      'Police Brutality Video Sparks Nationwide Civil Rights Protests',
      'Landmark Report: One in Four Citizens Surveilled Without Warrant',
      'Prison Overcrowding Crisis Triggers Emergency Rights Review',
    ],
    shortTitles: ['Rights Ruling', 'Justice Scandal', 'Rights Protests', 'Surveillance Report', 'Rights Review'],
    descriptions: [
      'A landmark court ruling striking down mass surveillance has reignited the civil liberties debate and energised rights advocates.',
      'A major wrongful conviction scandal, involving fabricated police evidence, has shaken public confidence in state authority.',
      'Viral footage of police misconduct has drawn hundreds of thousands onto the streets, placing civil rights at the centre of the election.',
      'A damning official report on warrantless surveillance of citizens has provoked outrage and shifted opinion {directionLabel}.',
      'Harrowing testimonies from prison reform campaigners have reframed the law-and-order debate around rights rather than punishment.',
    ],
    valueKey: 'auth_ana',
    direction: 1,
    directionLabel: 'toward civil liberties',
    axisLabel: 'civil liberty',
    shiftRange: [6, 15],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Rights Shift: {title} turns the spotlight {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} leaves the electorate significantly {directionLabel} after {duration} weeks.',
      'The rights wave from {title} subsides, with a clear and lasting shift {directionLabel}.',
      'The legacy of the {shortTitle} is a decisive move {directionLabel}.'
    ]
  },
  {
    id: 'faith_revival',
    titles: [
      'Megachurch Movement Draws Millions, Reshaping Cultural Conversation',
      'National Moral Panic Over Social Decay Drives Religious Revival',
      'Influential Religious Coalition Launches Major Election Mobilisation',
      'Viral Sermon Condemning Moral Decline Watched 50 Million Times',
      'Growing Church Attendance Signals Shift in National Cultural Identity',
    ],
    shortTitles: ['Faith Revival', 'Moral Debate', 'Faith Mobilisation', 'Faith Viral', 'Church Surge'],
    descriptions: [
      'A sweeping religious revival movement, culminating in mass gatherings broadcast nationally, has moved faith values to the political forefront.',
      'A series of high-profile endorsements from religious leaders for conservative social policies has galvanised faith-based voters.',
      'A viral sermon addressing moral decline, shared widely on social media, has sparked a national conversation about values and tradition.',
      'A well-funded religious coalition has launched a sophisticated voter mobilisation drive targeting churchgoing communities.',
      'Record church attendance figures, combined with prominent religious voices in the media, have bolstered socially conservative sentiment.',
    ],
    valueKey: 'rel_sec',
    direction: -1,
    directionLabel: 'toward religious values',
    axisLabel: 'cultural identity',
    shiftRange: [7, 13],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Cultural Shift: {title} swings public discourse {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} settles with a significant and lasting imprint {directionLabel}.',
      'The revival sparked by {title} fades after {duration} weeks, leaving the electorate {directionLabel}.',
      'The legacy of the {shortTitle} is a decisive tilt {directionLabel}.'
    ]
  },
  {
    id: 'secular_surge',
    titles: [
      'Landmark Separation of Church and State Bill Passes Parliament',
      'Major Scandal Rocks Largest Religious Institution in the Country',
      'Science Funding Boom Triggers National Conversation on Evidence-Based Policy',
      'Abuse Inquiry Delivers Damning Verdict Against Religious Establishment',
      'Youth Survey: Record Numbers Identify as Non-Religious',
    ],
    shortTitles: ['Secular Reform', 'Clerical Scandal', 'Science Boom', 'Inquiry Verdict', 'Secular Surge'],
    descriptions: [
      'A sweeping legislative push to remove religious influence from state institutions has galvanised secular voters and shifted the cultural debate.',
      'A devastating abuse inquiry involving a major religious institution has dramatically eroded public trust in faith-based authority.',
      'A record government investment in scientific research has sparked a national conversation about evidence-based versus faith-based governance.',
      'A viral survey showing the sharpest generational decline in religious identification ever recorded has energised the secular movement.',
      'Prominent intellectuals and scientists have launched a high-profile campaign for secular values, winning significant media traction.',
    ],
    valueKey: 'rel_sec',
    direction: 1,
    directionLabel: 'toward secular values',
    axisLabel: 'cultural identity',
    shiftRange: [6, 12],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Cultural Shift: {title} edges public sentiment {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} winds down after {duration} weeks, cementing a move {directionLabel}.',
      'The secular wave from {title} recedes, but the electorate has shifted measurably {directionLabel}.',
      'The {shortTitle} has anchored a new consensus around {directionLabel}.'
    ]
  },
  {
    id: 'progressive_wave',
    titles: [
      'Landmark Equality Legislation Triggers National Debate on Social Progress',
      'Mass Youth Protests Demand Bold Action on Social Justice',
      'Viral Documentary on Systemic Inequality Breaks Streaming Records',
      'Grassroots Coalition Launches Largest Progressive Policy Push in Decades',
      'Historic Rights Ruling Galvanises Progressive Movement Nationwide',
    ],
    shortTitles: ['Equality Reform', 'Justice Protests', 'Inequality Viral', 'Policy Push', 'Rights Ruling'],
    descriptions: [
      'A wave of grassroots activism, culminating in major street protests, has put progressive social reform back at the top of the political agenda.',
      'A viral documentary exposing deep-seated systemic inequalities has galvanised a new generation of progressive voters.',
      'A landmark court ruling on social rights has energised the left and prompted a nationwide rethink of social policy.',
      'A sweeping new equality bill, drawing massive public support, has shifted the terms of the cultural debate toward progressive ideals.',
      'A generational shift in attitudes, documented in a major polling survey, has given progressive candidates a powerful electoral tailwind.',
    ],
    valueKey: 'prog_cons',
    direction: -1,
    directionLabel: 'toward progressive ideals',
    axisLabel: 'cultural values',
    shiftRange: [7, 13],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Cultural Shift: {title} steers debate {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} caps a significant pivot {directionLabel} after {duration} weeks.',
      'The progressive wave from {title} subsides, leaving the electorate shifted {directionLabel}.',
      'The legacy of the {shortTitle} is a decisive move {directionLabel}.'
    ]
  },
  {
    id: 'heritage_moment',
    titles: [
      'National Identity Crisis: Immigration Backlash Fuels Traditionalist Revival',
      'Controversial Curriculum Overhaul Sparks "History Wars" Debate',
      'Heritage Festivals Draw Record Attendance Amid Cultural Nostalgia Surge',
      'Bestselling Book on National Decline Tops Charts for Twelve Weeks',
      'Constitutional Amendment Proposal to Enshrine Traditional Values Gains Support',
    ],
    shortTitles: ['Heritage Surge', 'History Wars', 'Cultural nostalgia', 'Decline Debate', 'Values Campaign'],
    descriptions: [
      'A fierce backlash against recent social changes has fuelled a powerful traditionalist revival, drawing millions into a debate about national identity.',
      'A controversial school curriculum reform, seen by many as erasing national heritage, has ignited a culture war with electoral consequences.',
      'Record attendance at national heritage events, combined with a nostalgia wave in popular culture, has shifted the mood toward conservative values.',
      'A widely-read book arguing that rapid social change is destroying national cohesion has sparked months of public debate.',
      'A grassroots campaign to enshrine traditional values in the constitution has won surprisingly broad public support.',
    ],
    valueKey: 'prog_cons',
    direction: 1,
    directionLabel: 'toward conservative nostalgia',
    axisLabel: 'cultural values',
    shiftRange: [6, 12],
    durationRange: [3, 15],
    startTemplates: [
      'Breaking: {title} — {description}',
      'Cultural Shift: {title} nudges public conversation {directionLabel}.'
    ],
    completionTemplates: [
      'Analysis: {title} concludes after {duration} weeks, preserving a shift {directionLabel}.',
      'The nostalgia wave from {title} fades, but the electorate has moved measurably {directionLabel}.',
      'The {shortTitle} has anchored a more {directionLabel} outlook in the public.'
    ]
  }
];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomInRange(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function pickTemplate(templates: string[], fallback: string): string {
  if (!templates || templates.length === 0) {
    return fallback;
  }
  return templates[Math.floor(Math.random() * templates.length)];
}

function buildTrendContext(
  trend: ActiveTrend,
  currentValue: number,
  shift: number,
  remainingWeeks: number
): Record<string, string> {
  return {
    title: trend.title,
    shortTitle: trend.shortTitle,
    description: trend.description,
    directionLabel: trend.directionLabel,
    axisLabel: trend.axisLabel,
    duration: String(trend.duration),
    totalShift: trend.totalShift.toFixed(1),
    totalShiftAbs: Math.abs(trend.totalShift).toFixed(1),
    shift: shift.toFixed(1),
    shiftAbs: Math.abs(shift).toFixed(1),
    currentValue: Math.round(currentValue).toString(),
    weeksRemaining: Math.max(0, remainingWeeks).toString(),
    startWeek: trend.startWeek.toString(),
    endWeek: trend.endWeek.toString()
  };
}

function formatTrendTemplate(template: string, context: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key) => context[key] ?? '');
}

export function scheduleNextTrendPoll(currentWeek: number, minGap: number = TREND_INTERVAL_MIN, maxGap: number = TREND_INTERVAL_MAX): number {
  return currentWeek + randomInt(minGap, maxGap);
}

export interface TrendSpawnOptions {
  /**
   * Accumulated public-mood direction per axis. Trends that agree with it are
   * much more likely to spawn, so a campaign's mood compounds instead of
   * oscillating back to where it started.
   */
  momentum?: Partial<Record<PoliticalValueKey, number>>;
  /**
   * Trends already running. A second trend on the same axis is allowed only
   * when it pushes the same way, so the mood can accelerate but never cancel
   * itself inside the same window.
   */
  activeTrends?: Array<{ valueKey: PoliticalValueKey; direction: 1 | -1 }>;
}

/** Decays the accumulated mood direction by one poll. */
export function decayTrendMomentum(
  momentum: Partial<Record<PoliticalValueKey, number>> | undefined
): Partial<Record<PoliticalValueKey, number>> {
  const next: Partial<Record<PoliticalValueKey, number>> = {};
  if (!momentum) return next;
  for (const key of Object.keys(momentum) as PoliticalValueKey[]) {
    const value = (momentum[key] ?? 0) * TREND_MOMENTUM_DECAY;
    if (Math.abs(value) >= 0.005) next[key] = value;
  }
  return next;
}

/** Records that one poll trend pushed an axis in a direction. */
export function bumpTrendMomentum(
  momentum: Partial<Record<PoliticalValueKey, number>> | undefined,
  axis: PoliticalValueKey,
  direction: number
): Partial<Record<PoliticalValueKey, number>> {
  const next = { ...(momentum ?? {}) };
  const current = next[axis] ?? 0;
  // Opposing trends do not just neutralise — they leave a smaller residue,
  // so a one-off counter-trend cannot erase an established mood.
  const bumped = direction === 0
    ? current
    : (Math.sign(current) !== 0 && Math.sign(current) !== Math.sign(direction))
      ? current + direction * 0.5
      : current + direction;
  next[axis] = Math.max(-TREND_MOMENTUM_MAX, Math.min(TREND_MOMENTUM_MAX, bumped));
  return next;
}

export type LifecycleRegime = 'majoritarian' | 'mixed' | 'pr';

/** Electoral-system Duverger friction for AI party lifecycle events. */
export const LIFECYCLE_REGIME_TUNING: Record<LifecycleRegime, {
  splitMultiplier: number;
  foundationMultiplier: number;
  nascentDecayPerWeek: number;
  breakawayChance: number;
  absorptionKeepNameChance: number;
}> = {
  majoritarian: {
    splitMultiplier: 0.45,
    foundationMultiplier: 0.78,
    nascentDecayPerWeek: 575,
    breakawayChance: 0.90,
    absorptionKeepNameChance: 0.85,
  },
  mixed: {
    splitMultiplier: 0.70,
    foundationMultiplier: 0.90,
    nascentDecayPerWeek: 625,
    breakawayChance: 0.85,
    absorptionKeepNameChance: 0.80,
  },
  pr: {
    splitMultiplier: 0.85,
    foundationMultiplier: 1.0,
    nascentDecayPerWeek: 667,
    breakawayChance: 0.82,
    absorptionKeepNameChance: 0.75,
  },
};

export function lifecycleRegime(mode?: ElectionMode): LifecycleRegime {
  if (mode === 'district-fptp' || mode === 'district-block') return 'majoritarian';
  if (mode === 'parallel-mixed' || mode === 'mixed-member-pr' || mode === 'semi-linked-mixed') return 'mixed';
  return 'pr';
}

const SPLIT_PARTY_COOLDOWN_WEEKS = 20;

/**
 * Wlezien thermostatic public-mood pull: over time, the electorate builds counter-pressure
 * against a sitting government's share-weighted ideological distance from the electorate.
 */
export function applyThermostaticMomentum(
  momentum: Partial<Record<PoliticalValueKey, number>> | undefined,
  government: readonly Candidate[],
  electorateVals?: PoliticalValues,
): Partial<Record<PoliticalValueKey, number>> {
  const next: Partial<Record<PoliticalValueKey, number>> = { ...(momentum ?? {}) };
  if (government.length === 0) return next;
  let totalWeight = 0;
  const weights = government.map(party => {
    const w = Math.max(1, party.poll_percentage ?? 0);
    totalWeight += w;
    return w;
  });
  for (let i = 0; i < VALUES.length; i++) {
    const axis = VALUES[i];
    const weightedGov = government.reduce((sum, party, idx) => sum + (party.vals[i] ?? 0) * weights[idx], 0) / totalWeight;
    const offset = weightedGov - (electorateVals?.[axis] ?? 0);
    if (Math.abs(offset) < 12) continue;
    const pull = -Math.sign(offset) * Math.min(0.085, (Math.abs(offset) - 12) / 650);
    const updated = (next[axis] ?? 0) + pull;
    if (Math.abs(updated) >= 0.005) {
      next[axis] = Math.max(-TREND_MOMENTUM_MAX, Math.min(TREND_MOMENTUM_MAX, updated));
    } else {
      delete next[axis];
    }
  }
  return next;
}

export function createTrend(
  currentWeek: number,
  excludeValueKeys?: PoliticalValueKey[],
  options: TrendSpawnOptions = {}
): ActiveTrend {
  let available: TrendDefinition[] = TREND_DEFINITIONS;
  if (excludeValueKeys && excludeValueKeys.length > 0) {
    const filtered = TREND_DEFINITIONS.filter(def => !excludeValueKeys.includes(def.valueKey));
    if (filtered.length > 0) {
      available = filtered;
    }
  }

  // Compounding: an axis already trending is excluded unless the new trend
  // pushes in the same direction.
  if (options.activeTrends && options.activeTrends.length > 0) {
    const allowed = available.filter(def => !options.activeTrends!.some(
      active => active.valueKey === def.valueKey && active.direction !== def.direction
    ));
    if (allowed.length > 0) available = allowed;
  }

  const momentum = options.momentum ?? {};
  const weights = available.map(def => {
    const value = momentum[def.valueKey] ?? 0;
    const strength = Math.min(1, Math.abs(value) / 1.6);
    if (strength < 0.02) return 1;
    const target = Math.sign(value) === def.direction
      ? TREND_MOMENTUM_ALIGN_WEIGHT
      : TREND_MOMENTUM_OPPOSE_WEIGHT;
    return 1 + (target - 1) * strength;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let pick = Math.random() * totalWeight;
  let definition = available[available.length - 1];
  for (let i = 0; i < available.length; i++) {
    pick -= weights[i];
    if (pick <= 0) { definition = available[i]; break; }
  }

  const duration = randomInt(definition.durationRange[0], definition.durationRange[1]);
  const totalShiftMagnitude = randomInRange(definition.shiftRange[0], definition.shiftRange[1]) * TREND_MAGNITUDE_SCALE;
  const totalShift = parseFloat((totalShiftMagnitude * definition.direction).toFixed(2));

  // Randomly resolve a title, shortTitle, and description from the arrays at spawn time
  const title = definition.titles[Math.floor(Math.random() * definition.titles.length)];
  const shortTitle = definition.shortTitles[Math.floor(Math.random() * definition.shortTitles.length)];
  const description = definition.descriptions[Math.floor(Math.random() * definition.descriptions.length)];

  // Spread the definition (omitting titles/shortTitles/descriptions arrays) then add resolved singular values
  const { titles: _t, shortTitles: _st, descriptions: _d, ...rest } = definition;

  return {
    ...rest,
    title,
    shortTitle,
    description,
    totalShift,
    weeklyShift: parseFloat((totalShift / duration).toFixed(2)),
    duration,
    remainingWeeks: duration,
    appliedShift: 0,
    startWeek: currentWeek,
    endWeek: currentWeek + duration - 1
  };
}

export function formatTrendStartHeadline(trend: ActiveTrend): string {
  const context = buildTrendContext(trend, 0, 0, trend.remainingWeeks);
  const template = pickTemplate(
    trend.startTemplates,
    `TREND ALERT: ${trend.title} shifts sentiment ${trend.directionLabel}.`
  );
  // Some trend descriptions themselves contain tokens ({directionLabel}); the
  // first pass fills the template, the second fills anything it inserted.
  return formatTrendTemplate(formatTrendTemplate(template, context), context);
}

export interface TrendStepResult {
  trend: ActiveTrend | null;
  values: PoliticalValues;
  completionNews?: string;
  completedTrend?: ActiveTrend;
}

export function applyTrendStep(
  trend: ActiveTrend,
  countryValues: PoliticalValues,
  votingData: number[][],
): TrendStepResult {
  const axisIndex = VALUES.indexOf(trend.valueKey as typeof VALUES[number]);
  const expectedShift = trend.remainingWeeks <= 1
    ? trend.totalShift - trend.appliedShift
    : trend.weeklyShift;
  const currentValue = countryValues[trend.valueKey];
  const nextValueRaw = currentValue + expectedShift;
  const clampedValue = Math.max(-100, Math.min(100, nextValueRaw));
  const actualShift = clampedValue - currentValue;

  const newValues: PoliticalValues = {
    ...countryValues,
    [trend.valueKey]: clampedValue
  };

  if (axisIndex !== -1 && votingData[axisIndex]) {
    const axisData = votingData[axisIndex];
    for (let i = 0; i < axisData.length; i++) {
      const noise = actualShift === 0 ? 0 : (Math.random() - 0.5) * Math.abs(actualShift) * TREND_VOTER_NOISE;
      const newVal = axisData[i] + actualShift + noise;
      axisData[i] = Math.max(-100, Math.min(100, newVal));
    }
  }

  const appliedShift = trend.appliedShift + actualShift;
  const remainingWeeks = trend.remainingWeeks - 1;

  if (remainingWeeks > 0) {
    const updatedTrend: ActiveTrend = {
      ...trend,
      remainingWeeks,
      appliedShift
    };
    return {
      trend: updatedTrend,
      values: newValues
    };
  }

  const completionTemplate = pickTemplate(
    trend.completionTemplates,
    `Trend Cools: ${trend.title} leaves a ${Math.abs(appliedShift).toFixed(1)}-point mark ${trend.directionLabel}.`
  );
  const context = buildTrendContext(trend, clampedValue, actualShift, remainingWeeks);
  const completionNews = formatTrendTemplate(completionTemplate, context);
  const completedTrend: ActiveTrend = {
    ...trend,
    remainingWeeks: 0,
    appliedShift
  };

  return {
    trend: null,
    values: newValues,
    completionNews,
    completedTrend
  };
}

// Track last choices across polls to provide loyalty inertia
let LAST_CHOICES: number[] | null = null;
let voterAttachments: number[] | null = null;
let openingStreaks: number[] | null = null;
// Snapshot of voter choices at poll 1 (for transfer flow analysis)
let INITIAL_CHOICES: number[] | null = null;
let initialPartyNames: Record<number, string> = {};
let highestCandidateId = 0;
// Track each voter's bloc assignment (index into country.blocs), -1 for independents
let VOTER_BLOC_IDS: number[] | null = null;
let VOTER_BLOC_INTENTIONS: number[] | null = null;
let voterBlocOrigins: number[] | null = null;
// District assignment for district electoral modes, stored by stable district ID.
let VOTER_DISTRICTS: (string | null)[] | null = null;

export interface EngineState {
  lastChoices: number[] | null;
  initialChoices: number[] | null;
  voterBlocIds: number[] | null;
  voterBlocIntentions?: number[] | null;
  voterBlocOrigins?: number[] | null;
  voterDistricts?: (string | null)[] | null;
  voterAttachments?: number[] | null;
  openingStreaks?: number[] | null;
  initialPartyNames?: Record<number, string>;
  highestCandidateId?: number;
}

export function getEngineState(): EngineState {
  return {
    lastChoices: LAST_CHOICES,
    initialChoices: INITIAL_CHOICES,
    voterBlocIds: VOTER_BLOC_IDS,
    voterBlocIntentions: VOTER_BLOC_INTENTIONS,
    voterBlocOrigins,
    voterDistricts: VOTER_DISTRICTS,
    voterAttachments,
    openingStreaks,
    initialPartyNames,
    highestCandidateId,
  };
}

export function setEngineState(state: EngineState): void {
  LAST_CHOICES = state.lastChoices;
  INITIAL_CHOICES = state.initialChoices;
  VOTER_BLOC_IDS = state.voterBlocIds;
  VOTER_BLOC_INTENTIONS = state.voterBlocIntentions ?? null;
  voterBlocOrigins = state.voterBlocOrigins ?? null;
  VOTER_DISTRICTS = Array.isArray(state.voterDistricts)
    ? state.voterDistricts.map(value => typeof value === 'string' ? value : null)
    : null;
  const validVoterMemory = (values?: number[] | null): values is number[] => Array.isArray(values) && values.length === LAST_CHOICES?.length
    && values.every(value => Number.isSafeInteger(value) && value >= 0);
  voterAttachments = validVoterMemory(state.voterAttachments) && state.voterAttachments.every(value => attachmentStrength(value) <= 100) ? state.voterAttachments
    : LAST_CHOICES?.map(vote => Number.isSafeInteger(vote) ? advanceAttachment(0, vote) : 0) ?? null;
  openingStreaks = validVoterMemory(state.openingStreaks) ? state.openingStreaks : null;
  initialPartyNames = state.initialPartyNames ?? {};
  const savedHighestId = state.highestCandidateId;
  highestCandidateId = typeof savedHighestId === 'number' && Number.isSafeInteger(savedHighestId)
    ? Math.max(0, savedHighestId) : 0;
  // Old saves lack a counter. Reserve IDs still present in their voter memory.
  if (!highestCandidateId) {
    for (const choices of [LAST_CHOICES, INITIAL_CHOICES]) {
      for (const id of choices ?? []) {
        if (Number.isSafeInteger(id)) highestCandidateId = Math.max(highestCandidateId, id);
      }
    }
    for (const attachment of voterAttachments ?? []) highestCandidateId = Math.max(highestCandidateId, attachedParty(attachment));
  }
}

/** Clear all voter memory. Call when starting a brand-new game so loyalty and
 *  transfer baselines cannot leak from the previous run. */
export function resetEngineState(): void {
  LAST_CHOICES = null;
  voterAttachments = null;
  openingStreaks = null;
  INITIAL_CHOICES = null;
  VOTER_BLOC_IDS = null;
  VOTER_BLOC_INTENTIONS = null;
  voterBlocOrigins = null;
  VOTER_DISTRICTS = null;
  initialPartyNames = {};
  highestCandidateId = 0;
}

function reserveCandidateIds(candidates: Candidate[]): void {
  for (const candidate of candidates) highestCandidateId = Math.max(highestCandidateId, candidate.id);
}

function allocateCandidateId(candidates: Candidate[]): number {
  reserveCandidateIds(candidates);
  return ++highestCandidateId;
}

export function partySupporterValues(data: number[][] | undefined, country: Country | undefined, partyId: number) {
  return summarizeBlocMemberValues(data ?? [], country?.blocs ?? [], VOTER_BLOC_IDS,
    voter => LAST_CHOICES?.[voter] === partyId);
}

export function refreshVoterBlocs(
  data: number[][], country: Country, anchors: BlocAnchors | undefined, week: number, references?: BlocReferences,
) {
  if (!country.blocs?.length || !anchors) return { country, references };
  const review = week % BLOC_REVIEW_INTERVAL === 0;
  const update = reviewBlocMembership(data, country.blocs, references ?? anchors,
    VOTER_BLOC_IDS, VOTER_BLOC_INTENTIONS, review, voterBlocOrigins);
  VOTER_BLOC_IDS = update.membership;
  VOTER_BLOC_INTENTIONS = update.intentions;
  voterBlocOrigins = update.recentOrigins;
  return {
    country: { ...country, blocs: update.blocs },
    references: review ? advanceBlocReferences(data, country, anchors, references, update.membership, update.recentOrigins) : references,
  };
}

function ensureLastChoices(length: number): void {
  if (!LAST_CHOICES || LAST_CHOICES.length !== length) {
    LAST_CHOICES = new Array(length).fill(-1);
    voterAttachments = null;
    openingStreaks = null;
    INITIAL_CHOICES = null; // Reset initial snapshot when electorate changes
    initialPartyNames = {};
  }
}

/** Call once after the first poll to lock in the baseline voter preferences. */
export function snapshotInitialChoices(candidates: Candidate[]): void {
  INITIAL_CHOICES = LAST_CHOICES;
  initialPartyNames = Object.fromEntries(candidates.map(party => [party.id, party.party]));
}

/** Build a voter-transfer matrix comparing poll-1 choices to final choices.
 *  Returns a list of {from, to, count, fromTotal, percentage} entries, sorted by count desc.
 *  `percentage` = share of the FROM-party's original voters who moved to that destination.
 *  The opening roster supplies historical names. A ballot of -1 means abstention.
 */
export function getVoterTransferMatrix(
  candidates: Candidate[]
): Array<{ from: string; to: string; count: number; fromTotal: number; percentage: number }> {
  if (!INITIAL_CHOICES || !LAST_CHOICES || INITIAL_CHOICES.length === 0) return [];

  const finalPartyNames = new Map(candidates.map(party => [party.id, party.party]));
  const transfers = new Map<number, Map<number, number>>();
  for (let voter = 0; voter < INITIAL_CHOICES.length; voter++) {
    const from = INITIAL_CHOICES[voter];
    const to = LAST_CHOICES[voter];
    let destinations = transfers.get(from);
    if (!destinations) {
      destinations = new Map();
      transfers.set(from, destinations);
    }
    destinations.set(to, (destinations.get(to) ?? 0) + 1);
  }

  return [...transfers].flatMap(([fromId, destinations]) => {
    const from = fromId < 0 ? 'Abstain' : initialPartyNames[fromId] ?? `Former party #${fromId}`;
    const fromTotal = [...destinations.values()].reduce((sum, count) => sum + count, 0);
    return [...destinations].map(([toId, count]) => {
      const to = toId < 0 ? 'Abstain' : finalPartyNames.get(toId) ?? `Former party #${toId}`;
      return { from, to, count, fromTotal, percentage: (count / fromTotal) * 100 };
    });
  }).sort((a, b) => b.count - a.count);
}

function softmaxPick(utilities: number[], beta: number): number {
  let maxU = -Infinity;
  for (let i = 0; i < utilities.length; i++) {
    if (utilities[i] > maxU) maxU = utilities[i];
  }

  const exps = new Array(utilities.length);
  let sum = 0;
  for (let i = 0; i < utilities.length; i++) {
    const value = Math.exp(beta * (utilities[i] - maxU));
    exps[i] = value;
    sum += value;
  }

  let r = Math.random() * sum;
  for (let i = 0; i < exps.length; i++) {
    r -= exps[i];
    if (r <= 0) return i;
  }
  return exps.length - 1;
}


/**
 * Assign each voter to a district using stratified largest-remainder (Hamilton)
 * allocation per `(district, bloc)` cell, with within-bloc shuffling so voter
 * coordinates and district identity stay uncorrelated while hitting exact local
 * demographic targets.
 */
export function assignVoterDistricts(countryKey: string, country: Country, configOverride?: CountryDistricts): void {
  const config = configOverride ?? getCountryDistricts(countryKey);
  const pop = Math.max(Math.max(0, country.pop | 0), VOTER_BLOC_IDS?.length ?? 0);
  if (!config || !pop) { VOTER_DISTRICTS = null; return; }
  const districts = config.districts;
  const dCount = districts.length;
  if (dCount === 0) { VOTER_DISTRICTS = null; return; }

  // Group voters by their bloc index (-1 for unaffiliated)
  const blocGroups = new Map<number, number[]>();
  for (let voter = 0; voter < pop; voter++) {
    const blocIndex = VOTER_BLOC_IDS?.[voter] ?? -1;
    let group = blocGroups.get(blocIndex);
    if (!group) {
      group = [];
      blocGroups.set(blocIndex, group);
    }
    group.push(voter);
  }

  const assigned: string[] = new Array(pop);
  const districtWeights = districts.map(d => (Number.isFinite(d.weight) && d.weight > 0 ? d.weight : 1));
  const totalDistrictWeight = districtWeights.reduce((sum, w) => sum + w, 0) || 1;
  const remainders: Array<{ d: number; rem: number }> = new Array(dCount);

  for (const [blocIndex, voters] of blocGroups) {
    // Fisher-Yates shuffle within the bloc so individual voter traits are well-mixed across districts
    for (let i = voters.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = voters[i];
      voters[i] = voters[j];
      voters[j] = tmp;
    }

    const bloc = blocIndex >= 0 ? country.blocs?.[blocIndex] : undefined;
    const weights = new Float64Array(dCount);
    let weightSum = 0;
    if (bloc) {
      for (let d = 0; d < dCount; d++) {
        const localShare = Math.max(0, districts[d].blocs?.[bloc.id] ?? 0);
        const w = districtWeights[d] * localShare;
        weights[d] = w;
        weightSum += w;
      }
    }
    if (weightSum <= 0) {
      for (let d = 0; d < dCount; d++) weights[d] = districtWeights[d];
      weightSum = totalDistrictWeight;
    }

    // Hamilton / largest-remainder integer allocation for this bloc
    let allocated = 0;
    const counts = new Int32Array(dCount);
    for (let d = 0; d < dCount; d++) {
      const exact = (voters.length * weights[d]) / weightSum;
      const whole = Math.floor(exact);
      counts[d] = whole;
      allocated += whole;
      remainders[d] = { d, rem: (exact - whole) + Math.random() * 1e-6 };
    }
    const leftover = voters.length - allocated;
    if (leftover > 0) {
      remainders.sort((a, b) => b.rem - a.rem);
      for (let k = 0; k < leftover; k++) {
        counts[remainders[k].d]++;
      }
    }

    let cursor = 0;
    for (let d = 0; d < dCount; d++) {
      const count = counts[d];
      const id = districts[d].id;
      for (let k = 0; k < count; k++) {
        assigned[voters[cursor++]] = id;
      }
    }
  }

  // Safeguard: guarantee every district has at least 1 voter when pop >= dCount
  if (pop >= dCount) {
    const counts = new Map<string, number>();
    for (const id of assigned) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const district of districts) {
      if ((counts.get(district.id) ?? 0) > 0) continue;
      const donor = [...counts.entries()].filter(([, count]) => count > 1)
        .sort((a, b) => b[1] - a[1])[0];
      if (!donor) break;
      const donorIndex = assigned.lastIndexOf(donor[0]);
      if (donorIndex < 0) continue;
      assigned[donorIndex] = district.id;
      counts.set(donor[0], donor[1] - 1);
      counts.set(district.id, 1);
    }
  }
  VOTER_DISTRICTS = assigned;
}

export function ensureVoterDistricts(countryKey: string, country: Country, configOverride?: CountryDistricts): void {
  const pop = VOTER_BLOC_IDS?.length ?? Math.max(0, country.pop | 0);
  if (!pop) return;
  const config = configOverride ?? getCountryDistricts(countryKey);
  const known = config ? new Set(config.districts.map(district => district.id)) : undefined;
  const invalid = !!known && !!VOTER_DISTRICTS
    && VOTER_DISTRICTS.some(id => id !== null && !known.has(id));
  if (!VOTER_DISTRICTS || VOTER_DISTRICTS.length !== pop || invalid) assignVoterDistricts(countryKey, country, config);
}

export function generateVotingData(country: Country): number[][] {
  const stdDefault = 45;
  const blocs = country.blocs || [];
  const axes = VALUES; // e.g., ['prog_cons','nat_glob',...]
  const axisCount = axes.length;
  const pop = Math.max(0, country.pop | 0);

  // Prepare arrays per axis
  const data: number[][] = Array.from({ length: axisCount }, () => new Array<number>(pop));
  // Prepare bloc assignment memory
  VOTER_BLOC_IDS = new Array(pop).fill(-1);
  VOTER_BLOC_INTENTIONS = null;
  voterBlocOrigins = null;
  VOTER_DISTRICTS = null;

  const countryMeans = new Array(axisCount);
  for (let a = 0; a < axisCount; a++) {
    const key = axes[a];
    countryMeans[a] = country.vals[key] ?? 0;
  }

  if (!blocs.length) {
    // Unimodal fallback
    for (let i = 0; i < pop; i++) {
      for (let a = 0; a < axisCount; a++) {
        const v = randomNormal(countryMeans[a], stdDefault);
        data[a][i] = Math.max(-100, Math.min(100, v));
      }
    }
    return data;
  }

  const blocWeights = blocs.map(b => Math.max(0, Math.min(1, b.weight ?? 0)));
  const weightSum = blocWeights.reduce((s, w) => s + w, 0);

  const blocMeans: number[][] = [];
  const blocStds: number[][] = [];
  for (let i = 0; i < blocs.length; i++) {
    const bloc = blocs[i];
    const means = new Array(axisCount);
    const stds = new Array(axisCount);
    const center = bloc.center ?? ({} as PoliticalValues);
    const variance = bloc.variance;
    const varianceByAxis = variance && typeof variance === 'object' ? (variance as any) : null;
    const varianceScalar = typeof variance === 'number' ? variance : undefined;

    for (let a = 0; a < axisCount; a++) {
      const key = axes[a];
      const meanValue = (center as any)[key];
      const rawStd = varianceByAxis && varianceByAxis[key] !== undefined ? varianceByAxis[key] : varianceScalar ?? stdDefault;
      means[a] = meanValue !== undefined ? meanValue : countryMeans[a];
      stds[a] = Math.max(5, Math.min(100, Number(rawStd)));
    }

    blocMeans.push(means);
    blocStds.push(stds);
  }

  function pickBloc(): number | null {
    const r = Math.random();
    if (r > weightSum) return null; // independents
    let acc = 0;
    for (let i = 0; i < blocWeights.length; i++) {
      acc += blocWeights[i];
      if (r <= acc) return i;
    }
    return null;
  }

  // Sample full vectors per voter from one bloc, with a modest shared ideological
  // factor (r = 0.28) that preserves marginal mean/std while giving voters realistic
  // cross-axis ideological coherence.
  const sharedCorr = 0.28;
  const indepCorr = Math.sqrt(1 - sharedCorr * sharedCorr);
  for (let i = 0; i < pop; i++) {
    const bi = pickBloc();
    const means = bi !== null ? blocMeans[bi] : countryMeans;
    const stds = bi !== null ? blocStds[bi] : null;
    if (bi !== null) VOTER_BLOC_IDS[i] = bi;
    const zShared = bi !== null ? randomNormal(0, 1) : 0;
    for (let a = 0; a < axisCount; a++) {
      const std = stds ? stds[a] : stdDefault;
      const z = bi !== null
        ? sharedCorr * zShared * (means[a] >= 0 ? 1 : -1) + indepCorr * randomNormal(0, 1)
        : randomNormal(0, 1);
      const v = means[a] + z * std;
      data[a][i] = Math.max(-100, Math.min(100, v));
    }
  }

  return data;
}

export type { PartyLoyalty } from '@/lib/voterMemory';

export function carryVoterAttachments(loyalty: PartyLoyalty): void {
  if (voterAttachments) voterAttachments = transferAttachments(voterAttachments, loyalty);
}

const DIRECTIONAL_WEIGHT = 0.015;
const DIRECTIONAL_CLAMP = 180;

function voteForCandidate(
  voterIndex: number,
  candidates: Candidate[],
  data: number[][],
  context: BallotContext,
  participation: number,
  applyLoyalty = true,
  utilityAdjustments?: ReadonlyMap<number, number>,
  turnoutPenalties?: ReadonlyMap<number, number>,
  partyLoyalty?: PartyLoyalty,
  allowed?: readonly boolean[],
  localUtility?: Float64Array,
  localTurnout?: Float64Array,
  localBase = -1,
  utilitiesBuffer?: Float64Array,
  probsBuffer?: Float64Array,
) {
  const cCount = candidates.length;
  const utilities = utilitiesBuffer ?? new Float64Array(cCount);
  const probs = probsBuffer ?? new Float64Array(cCount);
  const weights = context.weights;

  const values = data.map(row => row[voterIndex]);
  const lastId = applyLoyalty ? LAST_CHOICES?.[voterIndex] : undefined;
  const inheritedLoyalty = lastId === undefined ? undefined : partyLoyalty?.get(lastId);
  const attachment = applyLoyalty ? voterAttachments?.[voterIndex] ?? 0 : 0;
  const attachmentId = attachedParty(attachment);
  const strength = attachmentStrength(attachment) / 100;

  let minIdeologyLoss = Infinity;
  let nearest: Candidate | undefined;
  let worstLoss = 0;
  let minWeightedSq = Infinity; // salience-weighted best distance, for turnout gating
  let maxUtility = -Infinity;
  let maxIndex = 0;

  for (let i = 0; i < cCount; i++) {
    const cand = candidates[i];
    if (allowed && !allowed[i]) {
      utilities[i] = -Infinity;
      continue;
    }
    const weightedLoss = weightedIdeologyLoss(values, cand.vals, weights);
    if (weightedLoss < minIdeologyLoss) {
      minIdeologyLoss = weightedLoss;
      nearest = cand;
    }

    // Add nascent_penalty to the weighted loss so new parties are considered "far away"
    // preventing them from instantly dropping apathy to 0 and gaining 100% turnout
    const effectiveLoss = weightedLoss + (cand.nascent_penalty || 0);
    if (effectiveLoss > worstLoss) worstLoss = effectiveLoss;
    if (effectiveLoss < minWeightedSq) minWeightedSq = effectiveLoss;

    // Hybrid directional bonus (Rabinowitz-Macdonald), bounded so proximity remains primary
    let dot = 0;
    for (let axis = 0; axis < VALUES.length; axis++) {
      dot += weights[axis] * values[axis] * cand.vals[axis];
    }
    const directional = Math.max(-DIRECTIONAL_CLAMP, Math.min(DIRECTIONAL_CLAMP, dot * DIRECTIONAL_WEIGHT));

    // Utility: proximity + directional + standing + slow valence (trust/record) + local + loyalty
    let u = -weightedLoss + directional + (cand.base_utility_modifier || 0) - (cand.nascent_penalty || 0);
    const perception = context.parties[i];
    const partisan = cand.id === attachmentId ? strength : 0;
    u += perception.utility + perception.ownership + perception.credibility * (perception.credibility < 0 ? 1 - 0.3 * partisan : 1);
    // Bounded negative partisanship: loyalists resist ideologically distant rivals
    if (!partisan) u -= strength * Math.min(150, weightedLoss / 100);
    if (localUtility && localBase >= 0) u += localUtility[localBase + i];
    u += utilityAdjustments?.get(cand.id) ?? 0;
    if (cand.swing) {
      u += (cand.swing * 5) * Math.abs(cand.swing * 5);
    }
    // Loyalty inertia: bonus if voter previously chose this candidate (by ID)
    const loyalty = inheritedLoyalty ? inheritedLoyalty.get(cand.id) ?? 0 : cand.id === lastId ? 1 : 0;
    u += LOYALTY_UTILITY * (0.60 * loyalty + (cand.id === attachmentId ? 1.40 * strength : 0));
    utilities[i] = u;
    if (u > maxUtility) {
      maxUtility = u;
      maxIndex = i;
    }
  }

  // Turnout gating: use salience-weighted distance so voters only abstain based on axes they care about.
  const poorFit = minIdeologyLoss >= POOR_FIT_DISTANCE ** 2;
  let issue = 0;
  const bloc = VOTER_BLOC_IDS?.[voterIndex] ?? -1;
  if (poorFit && nearest && bloc >= 0) {
    let gap = 0;
    for (let axis = 0; axis < VALUES.length; axis++) {
      const difference = values[axis] - nearest.vals[axis];
      const weightedGap = weights[axis] * difference ** 2;
      if (weightedGap > gap) {
        gap = weightedGap;
        // A change of bloc, issue, or direction restarts this voter's opening.
        issue = 1 + (bloc * VALUES.length + axis) * 2 + Number(difference > 0);
      }
    }
  }
  const abstention = { choice: null, poorFit, issue, hasExpected: false };
  if (cCount === 0 || maxUtility === -Infinity) {
    probs.fill(0);
    return abstention;
  }

  // Compute choice probability distribution (used for both discrete draw and Rao-Blackwellized district tallies)
  let choice = maxIndex;
  if (PROBABILISTIC_VOTING) {
    let sum = 0;
    for (let i = 0; i < cCount; i++) {
      const val = utilities[i] === -Infinity ? 0 : Math.exp(SOFTMAX_BETA * (utilities[i] - maxUtility));
      probs[i] = val;
      sum += val;
    }
    if (sum > 0) {
      let r = Math.random();
      let picked = false;
      for (let i = 0; i < cCount; i++) {
        const p = probs[i] / sum;
        probs[i] = p;
        if (!picked && p > 0) {
          r -= p;
          if (r <= 0) {
            choice = i;
            picked = true;
          }
        }
      }
      if (!picked) choice = maxIndex;
    } else {
      probs.fill(0);
      probs[maxIndex] = 1;
    }
  } else {
    probs.fill(0);
    probs[maxIndex] = 1;
  }

  if (VOTE_MANDATE) {
    return { choice, poorFit, issue, hasExpected: true };
  }

  // A large contrast between finalists can mobilize voters alienated by both.
  if (context.runoff) {
    minWeightedSq = Math.max(0, minWeightedSq - Math.min(22000, (worstLoss - minWeightedSq) * 0.65));
  }

  // Baseline civic participation sets the turnout ceiling; mobilization lifts it
  // (so ground game and bloc outreach turn out even ideologically close voters),
  // while ideological distance applies a smooth, continuous alienation tail
  // with no sudden cliff discontinuity.
  const minDist = Math.sqrt(Math.max(0, minWeightedSq));
  const apathyStartDistance = TOO_FAR_DISTANCE * 0.55;
  let baseApathyChance = 0;
  if (minDist > apathyStartDistance) {
    const excess = (minDist - apathyStartDistance) / 85;
    baseApathyChance = 0.65 * ((excess * excess) / (1 + excess * excess));
  }
  const pRank = participationRank(voterIndex);
  let chosenAbstain = 0;
  for (let i = 0; i < cCount; i++) {
    const p = probs[i];
    if (p <= 0 && i !== choice) continue;
    const cand = candidates[i];
    const localMob = localTurnout && localBase >= 0 ? localTurnout[localBase + i] : 0;
    const mobilization = context.parties[i].mobilization + localMob;
    const baseTurnout = Math.max(0.05, Math.min(0.98, participation + mobilization));
    let turnoutProb = baseTurnout * (1 - baseApathyChance);
    if (turnoutPenalties) {
      const rawRisk = turnoutPenalties.get(cand.id) ?? 0;
      const loyaltyFactor = applyLoyalty && LAST_CHOICES?.[voterIndex] === cand.id ? 0.8 : 1;
      const risk = Math.max(0, Math.min(0.95, rawRisk * loyaltyFactor));
      turnoutProb *= (1 - risk);
    }
    probs[i] = p * turnoutProb;
    if (i === choice) chosenAbstain = 1 - turnoutProb;
  }

  if (chosenAbstain > 0 && pRank < chosenAbstain) {
    return { choice: null, poorFit, issue, hasExpected: true };
  }

  return { choice, poorFit, issue, hasExpected: true };
}

/**
 * Applies per-poll party dynamics. It no longer produces headline strings: the
 * momentum commentary that used to live here ("X gains momentum as their message
 * resonates with voters") asserted movement without a number and was dropped in
 * 4.3 — the newsroom now derives polling coverage from the actual results.
 */
export function applyPoliticalDynamics(
  candidates: Candidate[],
  pollIteration: number,
  governmentParties?: readonly string[],
  electoralMode?: ElectionMode,
): void {
  const nascentDecay = LIFECYCLE_REGIME_TUNING[lifecycleRegime(electoralMode)].nascentDecayPerWeek;
  for (const candidate of candidates) {
    if (candidate.nascent_penalty) candidate.nascent_penalty = Math.max(0, candidate.nascent_penalty - nascentDecay);
  }
  if (pollIteration === 1) {
    // First poll - modest scaled variation to establish baseline
    for (const candidate of candidates) {
      const baselineVariation = (Math.random() - 0.5) * 0.4 * POLITICAL_DYNAMICS_UTILITY_SCALE;
      candidate.base_utility_modifier = Math.max(
        -STANDING_CLAMP,
        Math.min(STANDING_CLAMP, (candidate.base_utility_modifier || 0) + baselineVariation)
      );

      // Initialize momentum tracking
      if (!candidate.momentum) candidate.momentum = 0;
      candidate.previous_popularity = candidate.poll_percentage || 0;
    }
    return;
  }

  // Calculate current standings for bandwagon effects
  const currentStandings = [...candidates].sort((a, b) => (b.poll_percentage || 0) - (a.poll_percentage || 0));
  const leader = currentStandings[0];
  const govSet = governmentParties && governmentParties.length > 0 ? new Set(governmentParties) : null;

  // Market volatility - occasional larger political shifts
  const isVolatileMarket = Math.random() < 0.15;
  if (isVolatileMarket && DEBUG) {
    console.log(`DEBUG: Market is experiencing high volatility.`);
  }

  for (const candidate of candidates) {
    const pop = candidate.poll_percentage || 0;
    const oldPop = candidate.previous_popularity || 0;

    // Standing decays geometrically: an action fades over roughly a quarter
    if (candidate.base_utility_modifier) {
      candidate.base_utility_modifier *= STANDING_DECAY;
      if (Math.abs(candidate.base_utility_modifier) < STANDING_FLOOR) {
        candidate.base_utility_modifier = 0;
      }
    } else {
      candidate.base_utility_modifier = 0;
    }

    // Calculate momentum from recent performance
    const momentumChange = pop - oldPop;
    candidate.momentum = (candidate.momentum || 0) * 0.7 + momentumChange * 0.3;

    // Incumbency fatigue only applies to actual governing parties (or largest party if no government list)
    let incumbencyEffect = 0;
    const isIncumbent = govSet ? govSet.has(candidate.party) : pop > 10;
    if (isIncumbent && pop > 10) {
      incumbencyEffect = -0.08 * Math.pow(pop / 20, 2);
    } else if (pop < 2) {
      incumbencyEffect = 0.05 + Math.abs(pop - 2) * 0.01;
    }

    // Bandwagon effect - dominant leaders get a modest boost
    let bandwagonEffect = 0;
    if (candidate === leader && pop > 15) {
      bandwagonEffect = 0.1 + (pop / 100) * 0.3;
    }

    // Apply momentum with decay
    const momentumEffect = (candidate.momentum || 0) * 0.3; // 30% of momentum carries forward
    if (candidate.momentum) candidate.momentum *= 0.85; // Momentum decays over time

    // Natural political variation
    const naturalVariation = (Math.random() - 0.5) * 0.6; // -0.3 to 0.3

    // Apply market volatility per party independently if the market is volatile
    let marketVolatility = 0.0;
    if (isVolatileMarket) {
      marketVolatility = (Math.random() - 0.5) * 3; // -1.5 to 1.5
    }

    const totalChange = (incumbencyEffect + bandwagonEffect + momentumEffect + naturalVariation + marketVolatility)
      * POLITICAL_DYNAMICS_UTILITY_SCALE;

    candidate.base_utility_modifier = Math.max(
      -STANDING_CLAMP,
      Math.min(STANDING_CLAMP, candidate.base_utility_modifier + totalChange)
    );

    // Store previous popularity for next iteration
    candidate.previous_popularity = pop;

    if (DEBUG && Math.abs(totalChange) > 0.5) {
      console.log(`DEBUG: ${candidate.party} change: ${totalChange.toFixed(2)}`);
    }
  }

}

/**
 * Evolves voter opinion and reports the ambient mood.
 *
 * Historically this function printed random flavour headlines ("Recession fears
 * mount…"), which read as noise because nothing in the simulation backed them.
 * The rolls are still made, but they now surface as `signals` that weight which
 * developing story breaks next — a real link instead of a decorative headline.
 */
export function applyVoterDynamics(
  data: number[][],
  pollIteration: number
): { signals: AmbientSignals } {
  if (pollIteration === 1) {
    return { signals: { economicAnxiety: 1, polarization: false } };
  }

  // Economic anxiety factor - affects economic issues more
  let economicAnxiety = 0.8 + Math.random() * 0.4; // 0.8 to 1.2
  if (Math.random() < 0.1) { // 10% chance of significant economic uncertainty
    economicAnxiety = 0.5 + Math.random() * 1.3; // 0.5 to 1.8
  }

  // Social polarization events
  const polarizationEvent = Math.random() < 0.08; // 8% chance

  // Apply small random changes to voter opinions
  const voterCount = data[0].length;
  const axisCount = VALUES.length;
  for (let voterIndex = 0; voterIndex < voterCount; voterIndex++) {
    for (let i = 0; i < axisCount; i++) {
      if (Math.random() < 0.010) { // 1.0% chance per voter per issue
        const change = (Math.random() - 0.5) * 3;
        const newValue = data[i][voterIndex] + change;
        data[i][voterIndex] = Math.max(-100, Math.min(100, newValue));
      }
    }
  }

  return { signals: { economicAnxiety, polarization: polarizationEvent } };
}

export function conductPoll(
  data: number[][],
  candidates: Candidate[],
  pollIteration: number = 0,
  country?: Country,
  isMock = false,
  utilityAdjustments?: ReadonlyMap<number, number>,
  turnoutPenalties?: ReadonlyMap<number, number>,
  partyLoyalty?: PartyLoyalty,
  districtConfig?: CountryDistricts,
  options?: PollOptions,
): {
  results: Array<{ candidate: Candidate; votes: number; percentage: number }>;
  blocStats?: BlocStatistics[];
  unaffiliatedVoters?: VoterGroupStatistics;
  signals: AmbientSignals;
  districtVotes?: DistrictTally[];
  /** Per-voter candidate id (-1 for abstention) when options.recordChoices is true. */
  voterChoices?: number[];
} {
  const cCount = candidates.length;
  // Reset results for this poll
  const pollResults: number[] = new Array(cCount).fill(0);
  let notVoted = 0;
  const voterCount = data[0]?.length || 0;
  const recordedChoices = options?.recordChoices ? new Array<number>(voterCount).fill(-1) : undefined;
  // Ensure loyalty memory exists for current electorate size
  ensureLastChoices(voterCount);
  if (!isMock) {
    reserveCandidateIds(candidates);
    if (partyLoyalty) carryVoterAttachments(partyLoyalty);
  }
  // Polls publish a new memory array. Pending checkpoints can safely hold the previous one.
  const nextChoices = isMock ? undefined : new Array<number>(voterCount);

  // Apply political dynamics to parties
  if (!isMock) applyPoliticalDynamics(candidates, pollIteration, options?.government, options?.electoralMode);

  // Apply voter opinion evolution
  const voterDynamics = isMock
    ? { signals: { economicAnxiety: 1, polarization: false } }
    : applyVoterDynamics(data, pollIteration);

  // Bloc-level tallies (always calculate if blocs exist)
  const blocTallies: Record<string, number[]> = {};
  const blocSizes: Record<string, number> = {};
  const blocPoorFit: Record<string, number> = {};
  const blocTotalVoters: Record<string, number> = {}; // Total voters in each bloc (voted + abstained)
  const blocs = country?.blocs ?? [];
  const hasBlocs = blocs.length > 0 && !!VOTER_BLOC_IDS;
  const openingIssues = !isMock && hasBlocs ? new Array<number>(voterCount) : undefined;
  const blocIds = hasBlocs ? blocs.map(b => b.id) : [];
  if (hasBlocs) {
    blocs.forEach(b => {
      blocTallies[b.id] = new Array(cCount).fill(0);
      blocSizes[b.id] = 0;
      blocPoorFit[b.id] = 0;
      blocTotalVoters[b.id] = 0;
    });
  }

  const districtById = districtConfig && VOTER_DISTRICTS && VOTER_DISTRICTS.length === voterCount
    ? new Map(districtConfig.districts.map(district => [district.id, district])) : undefined;
  const districtIndexById = districtConfig && districtById
    ? new Map(districtConfig.districts.map((district, idx) => [district.id, idx])) : undefined;
  const localTables: DistrictLocalTables | undefined = districtConfig && districtById
    ? buildDistrictLocalTables(districtConfig, candidates, options?.regionalEffects, isMock)
    : undefined;

  // Parties may be scoped to a nation or region (e.g. SNP, Plaid Cymru,
  // Northern Ireland parties). Build the allowed-candidate list per district,
  // ignoring scopes that name no place in this country's district config.
  const scopeByCandidate = districtConfig
    ? candidates.map(candidate => sanitizeScopeForDistricts(candidate.scope, districtConfig))
    : [];
  const hasScopedCandidate = scopeByCandidate.some(scope => !!scope?.length);
  const allowedByDistrict = districtConfig && districtById && hasScopedCandidate
    ? new Map(districtConfig.districts.map(district => {
      const allowed = scopeByCandidate.map(scope => districtAllowsParty(district, { scope }, districtConfig));
      return [district.id, allowed.some(Boolean) ? allowed : candidates.map(() => true)];
    }))
    : undefined;
  const districtGroupKeys = districtById
    ? new Map([...districtById.values()].map(district => {
      const allowed = allowedByDistrict?.get(district.id);
      return [district.id, allowed ? allowed.map(flag => flag ? '1' : '0').join('') : 'all'];
    }))
    : undefined;

  const districtProjection = districtById && districtGroupKeys && hasBlocs;
  const groupMembers = districtProjection ? new Map<string, number[]>() : undefined;
  const groupVotes = districtProjection ? new Map<string, number[][]>() : undefined;
  const blocTotalMembers = districtProjection ? new Array<number>(blocs.length).fill(0) : undefined;
  const blocTotalVotes = districtProjection ? blocs.map(() => new Array<number>(cCount).fill(0)) : undefined;

  // Rao-Blackwellized per-district expected vote accumulators (individual voters!)
  const dCount = districtConfig && districtIndexById ? districtConfig.districts.length : 0;
  const districtVoterCounts = dCount > 0 ? new Int32Array(dCount) : undefined;
  const districtExpectedVotes = dCount > 0 ? new Float64Array(dCount * cCount) : undefined;
  // Reconcile within (scopeGroup x region) cells so regional boosts never leak
  // into unaffected regions sharing the same ballot scope, and pre-seed every
  // cell with zeros so zero-turnout cells never keep phantom votes.
  const geoKeys = districtById && districtConfig ? districtGeographicKeys(districtConfig) : undefined;
  const districtReconcileKeys = districtById && districtConfig
    ? new Map(districtConfig.districts.map(district => {
      const scopeKey = districtGroupKeys?.get(district.id) ?? 'all';
      const regionKey = district.region || geoKeys?.get(district.id) || district.nation || '__all__';
      return [district.id, `${scopeKey}\0${regionKey}`];
    }))
    : undefined;
  const groupActualVotes = districtReconcileKeys
    ? new Map([...new Set(districtReconcileKeys.values())].map(key => [key, new Float64Array(cCount)]))
    : undefined;

  // Build per-bloc ballot contexts (dynamic salience + 3-channel valence + pre-ballot correlated noise)
  const contexts = ballotContexts(country, candidates, options ?? {}, isMock);
  const participation = typeof country?.participation === 'number' && Number.isFinite(country.participation)
    ? Math.max(0.35, Math.min(0.98, country.participation))
    : BASE_PARTICIPATION;
  const blocSalienceWeights = blocs.map((_, idx) => contexts[idx + 1]?.weights ?? normalizedSalienceWeights());
  const applyLoyaltyFlag = options?.applyLoyalty ?? (!isMock && pollIteration > 0);
  const utilitiesBuffer = new Float64Array(cCount);
  const probsBuffer = new Float64Array(cCount);

  // Poll the entire electorate
  for (let voterIndex = 0; voterIndex < voterCount; voterIndex++) {
    const districtId = VOTER_DISTRICTS?.[voterIndex];
    const allowed = allowedByDistrict && districtId ? allowedByDistrict.get(districtId) : undefined;
    const dIdx = districtIndexById && districtId ? (districtIndexById.get(districtId) ?? -1) : -1;
    const localBase = dIdx >= 0 ? dIdx * cCount : -1;
    const rawBloc = VOTER_BLOC_IDS?.[voterIndex] ?? -1;
    const context = contexts[rawBloc >= 0 && rawBloc < blocs.length ? rawBloc + 1 : 0];
    const { choice, poorFit, issue, hasExpected } = voteForCandidate(
      voterIndex,
      candidates,
      data,
      context,
      participation,
      applyLoyaltyFlag,
      utilityAdjustments,
      turnoutPenalties,
      partyLoyalty,
      allowed,
      localTables?.utility,
      localTables?.turnout,
      localBase,
      utilitiesBuffer,
      probsBuffer,
    );
    if (openingIssues) openingIssues[voterIndex] = issue;

    if (dIdx >= 0 && districtVoterCounts && districtExpectedVotes) {
      districtVoterCounts[dIdx]++;
      if (hasExpected) {
        const base = dIdx * cCount;
        for (let c = 0; c < cCount; c++) {
          districtExpectedVotes[base + c] += probsBuffer[c];
        }
      }
    }

    // Track bloc membership regardless of vote
    if (hasBlocs) {
      const blocId = VOTER_BLOC_IDS![voterIndex];
      if (blocId >= 0 && blocId < blocIds.length) {
        const blocKey = blocIds[blocId];
        if (poorFit) blocPoorFit[blocKey]++;
        blocTotalVoters[blocKey]++; // Count all voters in this bloc

        if (choice !== null) {
          blocTallies[blocKey][choice]++;
          blocSizes[blocKey]++; // Count only those who actually voted
        }
      }
    }

    if (districtProjection && districtId) {
      const district = districtById!.get(districtId);
      const group = district ? districtGroupKeys?.get(district.id) ?? 'all' : 'all';
      const blocIndex = VOTER_BLOC_IDS?.[voterIndex] ?? -1;
      if (district && blocIndex >= 0 && blocIndex < blocs.length) {
        let members = groupMembers!.get(group);
        let votes = groupVotes!.get(group);
        if (!members || !votes) {
          members = new Array(blocs.length).fill(0);
          votes = blocs.map(() => new Array<number>(cCount).fill(0));
          groupMembers!.set(group, members);
          groupVotes!.set(group, votes);
        }
        members[blocIndex]++;
        blocTotalMembers![blocIndex]++;
        if (choice !== null) {
          votes[blocIndex][choice]++;
          blocTotalVotes![blocIndex][choice]++;
        }
      }
    }

    if (choice !== null) {
      pollResults[choice]++;
      if (groupActualVotes && districtId && districtReconcileKeys) {
        const rKey = districtReconcileKeys.get(districtId);
        const arr = rKey ? groupActualVotes.get(rKey) : undefined;
        if (arr) arr[choice]++;
      }
      if (nextChoices) nextChoices[voterIndex] = candidates[choice].id;
      if (recordedChoices) recordedChoices[voterIndex] = candidates[choice].id;
    } else {
      notVoted++;
      if (nextChoices) nextChoices[voterIndex] = -1;
      if (recordedChoices) recordedChoices[voterIndex] = -1;
    }
  }

  if (nextChoices) {
    voterAttachments = nextChoices.map((vote, voter) => advanceAttachment(voterAttachments?.[voter] ?? 0, vote));
    LAST_CHOICES = nextChoices;
  }

  // Calculate total votes and percentages (pre-ballot correlated noise in ballotContexts replaces scalar noise)
  const totalVotes = pollResults.reduce((sum, votes) => sum + votes, 0);

  // Return results as array of objects with percentages
  const results = candidates.map((candidate, index) => ({
    candidate,
    votes: Math.round(pollResults[index]), // Round to whole votes
    percentage: totalVotes > 0 ? (pollResults[index] / totalVotes) * 100 : 0
  }));

  // Ensure percentages add up to 100% (handle rounding errors)
  if (totalVotes > 0) {
    const totalPercentage = results.reduce((sum, result) => sum + result.percentage, 0);
    if (Math.abs(totalPercentage - 100) > 0.01) {
      // Find the candidate with the most votes and adjust their percentage
      let maxIndex = -1;
      let maxVotes = -Infinity;
      for (let i = 0; i < results.length; i++) {
        if (results[i].votes > maxVotes) {
          maxVotes = results[i].votes;
          maxIndex = i;
        }
      }
      if (maxIndex !== -1) {
        results[maxIndex].percentage += (100 - totalPercentage);
      }
    }
  }

  // Calculate bloc statistics
  const memberValueAverages = country?.blocs?.length
    ? summarizeBlocMemberValues(data, country.blocs, VOTER_BLOC_IDS)
    : undefined;
  const blocStats: BlocStatistics[] = [];
  if (country?.blocs) {
    const memberValues = memberValueAverages ?? new Map<string, VoterBloc['center']>();
    for (const bloc of country.blocs) {
      const tallies = blocTallies[bloc.id] || [];
      const actualVoters = blocSizes[bloc.id] || 0; // Voters who actually voted
      const totalBlocVoters = blocTotalVoters[bloc.id] ?? 0;
      const expectedVoters = Math.round(data[0].length * bloc.weight); // Expected based on weight
      const turnout = totalBlocVoters > 0 ? actualVoters / totalBlocVoters : 0;

      if (totalBlocVoters > 0) {
        const percentages: Record<string, number> = {};
        let maxPct = 0;
        let leadingParty = '';

        candidates.forEach((c, i) => {
          // Calculate percentage of entire bloc (including non-voters)
          const pct = totalBlocVoters > 0 ? (tallies[i] / totalBlocVoters) * 100 : 0;
          percentages[c.party] = pct;
          if (pct > maxPct) {
            maxPct = pct;
            leadingParty = c.party;
          }
        });

        // Convert bloc ID to display name (e.g., "urban_progressives" -> "Urban Progressives")
        const blocName = bloc.id
          .split('_')
          .map(word => word.charAt(0).toUpperCase() + word.slice(1))
          .join(' ');

        blocStats.push({
          week: pollIteration,
          blocId: bloc.id,
          blocName,
          size: actualVoters,
          weight: totalBlocVoters / voterCount,
          percentages,
          leadingParty,
          leadingPercentage: maxPct,
          turnout,
          expectedVoters,
          actualVoters,
          electorate: totalBlocVoters,
          memberValues: memberValues.get(bloc.id),
          poorFitShare: blocPoorFit[bloc.id] / totalBlocVoters,
        });
      }
    }
  }

  if (openingIssues) {
    const eligibleBlocs = new Set(blocStats.filter(blocHasOpening).map(bloc => bloc.blocId));
    openingStreaks = openingIssues.map((issue, voter) => advanceOpening(openingStreaks?.[voter] ?? 0,
      issue && eligibleBlocs.has(blocs[VOTER_BLOC_IDS![voter]]?.id) ? issue : 0));
  }

  // DEBUG: bloc-level shares (only when DEBUG)
  if (DEBUG && country?.blocs) {
    console.log('Bloc shares:');
    for (const stats of blocStats) {
      console.log(stats.blocId, stats.percentages);
    }
  }

  const unaffiliatedVoters = hasBlocs ? summarizeUnaffiliatedVoters(nextChoices, VOTER_BLOC_IDS, candidates, data) : undefined;
  let districtVotes: DistrictTally[] | undefined;
  if (districtById && districtConfig && districtVoterCounts && districtExpectedVotes) {
    // Combine real individual district voters (Rao-Blackwellized expected votes)
    // with an IPF-calibrated, locally-shifted empirical-Bayes prior for tiny
    // constituencies (alpha = n / (n + 10)). Standard seats (60-260 voters) are
    // 86-96% pure individual voters while micro-districts stay smooth and
    // regional effects stay strictly isolated to their region.
    const blocIds = blocs.map(bloc => bloc.id);
    const districtWeight = (district: DistrictDefinition) => {
      const weight = Number(district.weight);
      return Number.isFinite(weight) && weight > 0 ? weight : 1;
    };
    const districtsByGroup = new Map<string, DistrictDefinition[]>();
    for (const district of districtConfig.districts) {
      const groupKey = districtGroupKeys?.get(district.id) ?? 'all';
      const list = districtsByGroup.get(groupKey) ?? [];
      list.push(district);
      districtsByGroup.set(groupKey, list);
    }
    const profilesByDistrict = new Map<string, {
      shares?: number[];
      members?: number[];
      votesByBloc?: number[][];
      scale: number;
    }>();
    for (const [groupKey, groupDistricts] of districtsByGroup) {
      const groupWeight = groupDistricts.reduce((sum, district) => sum + districtWeight(district), 0) || 1;
      if (districtProjection) {
        const groupMemberRows = groupMembers?.get(groupKey);
        const groupVoteRows = groupVotes?.get(groupKey);
        const members = groupMemberRows ?? blocTotalMembers!;
        const groupMemberTotal = members.reduce((sum, count) => sum + count, 0);
        if (groupMemberTotal <= 0) continue;
        const targetShares = members.map(count => count / groupMemberTotal);
        const calibrated = calibrateDistrictBlocShares(groupDistricts, blocIds, targetShares);
        const groupScale = groupMemberTotal / groupWeight;
        for (const district of groupDistricts) {
          const shares = calibrated.sharesByDistrictId.get(district.id)
            ?? blocIds.map(blocId => district.blocs?.[blocId] ?? 0);
          profilesByDistrict.set(district.id, {
            shares,
            members,
            votesByBloc: groupVoteRows,
            scale: groupScale,
          });
        }
      } else {
        const groupCount = groupDistricts.reduce(
          (sum, district) => sum + districtVoterCounts[districtIndexById!.get(district.id) ?? 0],
          0,
        );
        const groupScale = (groupCount > 0 ? groupCount : voterCount) / groupWeight;
        for (const district of groupDistricts) {
          profilesByDistrict.set(district.id, { scale: groupScale });
        }
      }
    }

    const EMPIRICAL_PRIOR_K = 10;
    const rawDistrictMatrix = new Float64Array(dCount * cCount);
    const groupProjectedTotals = new Map<string, Float64Array>();
    const districtBlendedRates: number[][] = new Array(dCount);

    for (let dIdx = 0; dIdx < dCount; dIdx++) {
      const district = districtConfig.districts[dIdx];
      const profile = profilesByDistrict.get(district.id);
      const n = districtVoterCounts[dIdx];
      const base = dIdx * cCount;
      const allowed = allowedByDistrict?.get(district.id);
      const priorRates = new Float64Array(cCount);
      let hasPrior = false;

      if (profile?.shares && profile.members) {
        const { shares, members, votesByBloc } = profile;
        let priorSum = 0;
        let shiftedSum = 0;
        const shifted = new Float64Array(cCount);
        for (let blocIndex = 0; blocIndex < blocIds.length; blocIndex++) {
          const share = shares[blocIndex] ?? 0;
          if (share <= 0) continue;
          const memberCount = members[blocIndex] ?? 0;
          if (memberCount <= 0) continue;
          const sourceVotes = votesByBloc?.[blocIndex] ?? blocTotalVotes![blocIndex];
          if (!sourceVotes) continue;
          for (let c = 0; c < cCount; c++) {
            if (allowed && !allowed[c]) continue;
            priorRates[c] += share * (sourceVotes[c] / memberCount);
          }
        }
        // Shift prior by local utility/turnout so even small-n prior respects regional effects
        for (let c = 0; c < cCount; c++) {
          priorSum += priorRates[c];
          if (priorRates[c] > 0) {
            const locU = localTables ? localTables.utility[base + c] : 0;
            const locT = localTables ? localTables.turnout[base + c] : 0;
            const factor = Math.exp(Math.max(-2, Math.min(2, SOFTMAX_BETA * locU))) * Math.max(0.5, 1 + locT);
            shifted[c] = priorRates[c] * factor;
            shiftedSum += shifted[c];
          }
        }
        if (priorSum > 0 && shiftedSum > 0) {
          const scaleBack = priorSum / shiftedSum;
          for (let c = 0; c < cCount; c++) {
            priorRates[c] = shifted[c] * scaleBack;
          }
          hasPrior = true;
        }
      }

      const blended = new Array<number>(cCount).fill(0);
      const alpha = hasPrior ? n / (n + EMPIRICAL_PRIOR_K) : 1;
      const effectiveWeight = districtWeight(district) * (profile?.scale ?? 1);
      const reconcileKey = districtReconcileKeys?.get(district.id) ?? 'all';
      let projTotals = groupProjectedTotals.get(reconcileKey);
      if (!projTotals) {
        projTotals = new Float64Array(cCount);
        groupProjectedTotals.set(reconcileKey, projTotals);
      }
      for (let c = 0; c < cCount; c++) {
        if (allowed && !allowed[c]) continue;
        const emp = n > 0 ? districtExpectedVotes[base + c] / n : 0;
        const rate = hasPrior ? alpha * emp + (1 - alpha) * priorRates[c] : emp;
        blended[c] = rate;
        const weighted = rate * effectiveWeight;
        rawDistrictMatrix[base + c] = weighted;
        projTotals[c] += weighted;
      }
      districtBlendedRates[dIdx] = blended;
    }

    // Reconcile each (scopeGroup x region) cell's district vote sum to the exact
    // live poll votes cast in that cell so national and district shares agree
    // while keeping regional effects 100% isolated from other regions.
    const groupScaleFactors = new Map<string, Float64Array>();
    for (const [reconcileKey, projTotals] of groupProjectedTotals) {
      const actual = groupActualVotes?.get(reconcileKey);
      const factors = new Float64Array(cCount).fill(0);
      if (actual) {
        for (let c = 0; c < cCount; c++) {
          if (projTotals[c] > 0) {
            factors[c] = actual[c] / projTotals[c];
          }
        }
      }
      groupScaleFactors.set(reconcileKey, factors);
    }

    districtVotes = districtConfig.districts.map((district, dIdx) => {
      const profile = profilesByDistrict.get(district.id);
      const base = dIdx * cCount;
      const allowed = allowedByDistrict?.get(district.id);
      const reconcileKey = districtReconcileKeys?.get(district.id) ?? 'all';
      const factors = groupScaleFactors.get(reconcileKey);
      const blended = districtBlendedRates[dIdx];

      const reconciled = new Array<number>(cCount).fill(0);
      const votes: Record<string, number> = {};
      for (let c = 0; c < cCount; c++) {
        const val = rawDistrictMatrix[base + c] * (factors ? factors[c] : 0);
        reconciled[c] = val;
        if (val > 0) votes[String(candidates[c].id)] = val;
      }
      const ranked = candidates
        .map((candidate, index) => ({ candidate, index, votes: reconciled[index] ?? 0 }))
        .filter(entry => entry.votes > 0)
        .sort((a, b) => b.votes - a.votes || a.candidate.id - b.candidate.id);
      let tacticalTransfers: DistrictTacticalTransfers | undefined;
      if (ranked.length >= 3 && profile?.shares && profile.members) {
        const { shares, members, votesByBloc } = profile;
        const leader = ranked[0];
        const runnerUp = ranked[1];
        const leaderLocal = localTables ? localTables.utility[base + leader.index] : 0;
        const runnerLocal = localTables ? localTables.utility[base + runnerUp.index] : 0;
        const blocPreference = new Array<number>(blocIds.length).fill(0.5);
        for (let blocIndex = 0; blocIndex < blocIds.length; blocIndex++) {
          const bloc = blocs[blocIndex];
          const average = memberValueAverages?.get(bloc.id) ?? bloc.center;
          const averageValues = VALUES.map(axis => average[axis] ?? 0);
          const weights = blocSalienceWeights[blocIndex];
          const leaderUtility = -weightedIdeologyLoss(averageValues, leader.candidate.vals, weights)
            + (leader.candidate.base_utility_modifier || 0)
            + (leader.candidate.trust || 0)
            + (leader.candidate.record || 0)
            + leaderLocal
            + (utilityAdjustments?.get(leader.candidate.id) ?? 0);
          const runnerUtility = -weightedIdeologyLoss(averageValues, runnerUp.candidate.vals, weights)
            + (runnerUp.candidate.base_utility_modifier || 0)
            + (runnerUp.candidate.trust || 0)
            + (runnerUp.candidate.record || 0)
            + runnerLocal
            + (utilityAdjustments?.get(runnerUp.candidate.id) ?? 0);
          const delta = Math.max(-50, Math.min(50, SOFTMAX_BETA * (leaderUtility - runnerUtility)));
          blocPreference[blocIndex] = 1 / (1 + Math.exp(-delta));
        }
        const toLeader: Record<string, number> = {};
        for (let candidateIndex = 0; candidateIndex < cCount; candidateIndex++) {
          if (candidateIndex === leader.index || candidateIndex === runnerUp.index) continue;
          if (allowed && !allowed[candidateIndex]) continue;
          if ((blended[candidateIndex] ?? 0) <= 0) continue;
          let totalWeight = 0;
          let leaderWeight = 0;
          for (let blocIndex = 0; blocIndex < blocIds.length; blocIndex++) {
            const share = shares[blocIndex] ?? 0;
            if (share <= 0) continue;
            const memberCount = members[blocIndex] ?? 0;
            if (memberCount <= 0) continue;
            const sourceVotes = votesByBloc?.[blocIndex] ?? blocTotalVotes?.[blocIndex];
            const support = sourceVotes ? (sourceVotes[candidateIndex] ?? 0) / memberCount : 0;
            if (support <= 0) continue;
            const weight = share * support;
            totalWeight += weight;
            leaderWeight += weight * blocPreference[blocIndex];
          }
          if (totalWeight > 0) toLeader[String(candidates[candidateIndex].id)] = leaderWeight / totalWeight;
        }
        if (Object.keys(toLeader).length > 0) {
          tacticalTransfers = {
            leaderId: String(leader.candidate.id),
            runnerUpId: String(runnerUp.candidate.id),
            toLeader,
          };
        }
      }
      return {
        districtId: district.id,
        votes,
        ...(tacticalTransfers ? { tacticalTransfers } : {}),
      };
    });
  }
  return {
    results,
    blocStats,
    unaffiliatedVoters,
    signals: voterDynamics.signals,
    districtVotes,
    ...(recordedChoices ? { voterChoices: recordedChoices } : {}),
  };
}

// Helper to initialize electorate once at game start
export function initElectorate(country: Country): number[][] {
  const data = generateVotingData(country);
  ensureLastChoices(data[0]?.length || 0);
  return data;
}

const VOTE_FORMATTER = new Intl.NumberFormat();

export function formatVotes(votes: number, scaleFactor: number): string {
  return VOTE_FORMATTER.format(Math.round(Math.abs(votes * scaleFactor)));
}

export function applyEventEffect(
  playerCandidate: Candidate,
  effect: Partial<PoliticalValues>,
  boost: number,
  reactionBlocs: VoterBloc[],
  /** Best boost available in the same event, so a weak answer is judged against its alternatives. */
  bestBoost?: number,
  currentWeek?: number,
): { pollingChange: number; newsEvents: string[]; trustPenalty: number } {
  // Convert the choice's `boost` into standing. Answers are also lightly judged
  // against the alternatives on offer (0.25 shortfall weight, down from 0.75 so
  // moderate choices aren't punished more harshly than weak ones).
  const shortfall = typeof bestBoost === 'number' ? Math.min(0, boost - bestBoost) : 0;
  const effectiveBoost = boost + shortfall * 0.25;
  const baseChange = effectiveBoost * EVENT_BOOST_TO_UTILITY;

  // Coverage quality varies: a well-received answer can land harder or softer.
  const trait = resolveLeaderTrait(playerCandidate);
  const randomFactor = baseChange * (Math.random() - 0.5) * 0.5;
  let pollingChange = (baseChange + randomFactor) * trait.eventStanding;

  // Cap the single-decision swing at a little over a point and a half.
  pollingChange = Math.max(-600, Math.min(600, pollingChange));

  // Apply the standing change with proper bounds checking
  const oldPopularity = playerCandidate.base_utility_modifier || 0;
  playerCandidate.base_utility_modifier = Math.max(
    -STANDING_CLAMP,
    Math.min(STANDING_CLAMP, oldPopularity + pollingChange)
  );

  // Track recent axis shifts, apply credibility penalty on U-turns, and update durable issue ownership
  const trustPenalty = typeof currentWeek === 'number'
    ? applyAxisHistoryAndUTurn(playerCandidate, effect, currentWeek, trait.trustResilience)
    : 0;
  recordIssueOwnershipAction(playerCandidate, effect, trustPenalty);

  const newsEvents = scheduleIdeologyEffects(playerCandidate, effect, reactionBlocs);

  if (DEBUG) {
    console.log(`DEBUG: Boost: ${boost}`);
    console.log(`DEBUG: Final polling change: ${pollingChange.toFixed(2)}`);
    console.log(`DEBUG: Party popularity changed from ${oldPopularity.toFixed(2)} to ${(playerCandidate.base_utility_modifier || 0).toFixed(2)}`);
  }

  return { pollingChange, newsEvents, trustPenalty };
}

/** Combine each axis's active shifts before applying the platform bounds. */
export function advanceIdeologyEffects(candidate: Candidate) {
  if (!candidate.eventDrifts?.length) return;
  const shifts = VALUES.map(() => 0);
  const remaining: IdeologyDrift[] = [];
  for (const drift of candidate.eventDrifts) {
    const axisIndex = VALUES.indexOf(drift.axisKey);
    if (drift.weeksRemaining <= 0 || axisIndex < 0) continue;
    const weight = drift.decelerates ? 2 * drift.weeksRemaining / (drift.totalWeeks + 1) : 1;
    shifts[axisIndex] += drift.weeklyShift * weight;
    if (drift.weeksRemaining > 1) {
      remaining.push({ ...drift, axisIndex, weeksRemaining: drift.weeksRemaining - 1 });
    }
  }
  shifts.forEach((shift, i) => {
    if (shift) candidate.vals[i] = Math.max(-100, Math.min(100, candidate.vals[i] + shift));
  });
  candidate.eventDrifts = remaining.length ? remaining : undefined;
}

export function scheduleIdeologyEffects(
  playerCandidate: Candidate,
  effect: Partial<PoliticalValues>,
  reactionBlocs?: VoterBloc[],
): string[] {
  const newsEvents: string[] = [];
  // Schedule gradual ideology drifts instead of applying changes instantly.
  // Each affected axis gets an IdeologyDrift spread over EVENT_DRIFT_WEEKS polls.
  const scheduledDrifts: IdeologyDrift[] = [];
  const blocReactions: { axis: string; text: string; impact: number }[] = [];

  for (let i = 0; i < VALUES.length; i++) {
    const valueKey = VALUES[i];
    if (valueKey in effect && effect[valueKey] !== undefined) {
      const effectValue = effect[valueKey]!;
      const totalShift = effectValue * EVENT_EFFECT_MULTIPLIER;
      if (Math.abs(totalShift) < 0.01) continue; // skip negligible shifts

      // --- Bloc Reaction News Generation ---
      // We want to find the bloc that loved this shift the most, and the one that hated it the most.
      if (reactionBlocs?.length) {
        let bestPositiveBloc: VoterBloc | null = null;
        let maxPositiveImpact = 0;
        let worstNegativeBloc: VoterBloc | null = null;
        let maxNegativeImpact = 0;

        const playerValueBefore = playerCandidate.vals[i];
        const playerValueAfter = playerValueBefore + totalShift;

        for (const bloc of reactionBlocs) {
          const blocValue = bloc.center[valueKey] as number;
          // Calculate if the shift brought the player closer to or further from the bloc
          const distanceBefore = Math.abs(playerValueBefore - blocValue);
          const distanceAfter = Math.abs(playerValueAfter - blocValue);
          const alignmentChange = distanceBefore - distanceAfter; // Positive means grew closer

          // Weight the impact by the bloc's size and salient importance
          const salience = bloc.salience?.[valueKey] ?? 1;
          const impact = alignmentChange * bloc.weight * salience;

          if (impact > maxPositiveImpact) {
            maxPositiveImpact = impact;
            bestPositiveBloc = bloc;
          } else if (impact < maxNegativeImpact) { // impact < 0
            maxNegativeImpact = impact;
            worstNegativeBloc = bloc;
          }
        }

        const addReactionNews = (bloc: VoterBloc, isPositive: boolean) => {
          const shiftRight = totalShift > 0;
          let category: 'rightShiftPositive' | 'leftShiftNegative' | 'leftShiftPositive' | 'rightShiftNegative';

          if (shiftRight) {
            category = isPositive ? 'rightShiftPositive' : 'rightShiftNegative';
          } else {
            category = isPositive ? 'leftShiftPositive' : 'leftShiftNegative';
          }

          const templates = BLOC_REACTION_TEMPLATES[valueKey]?.[category];
          if (templates && templates.length > 0) {
            const template = templates[Math.floor(Math.random() * templates.length)];
            const blocName = bloc.id
              .split('_')
              .map(word => word.charAt(0).toUpperCase() + word.slice(1))
              .join(' ');

            const text = template
              .replace(/{blocName}/g, blocName)
              .replace(/{nameChoice}/g, playerCandidate.name);

            blocReactions.push({ axis: valueKey, text, impact: Math.abs(isPositive ? maxPositiveImpact : maxNegativeImpact) });
          }
        };

        if (bestPositiveBloc && maxPositiveImpact > 0.05) { // Threshold so small shifts don't always trigger
          addReactionNews(bestPositiveBloc, true);
        }
        if (worstNegativeBloc && maxNegativeImpact < -0.05) {
          addReactionNews(worstNegativeBloc, false);
        }
      }
      // --- End Bloc Reaction News ---

      scheduledDrifts.push({
        axisKey: valueKey,
        axisIndex: i,
        weeklyShift: totalShift / EVENT_DRIFT_WEEKS,
        weeksRemaining: EVENT_DRIFT_WEEKS,
        totalWeeks: EVENT_DRIFT_WEEKS,
        decelerates: true,
      });

      if (DEBUG) {
        console.log(`DEBUG: Scheduled drift for ${valueKey}: total=${totalShift.toFixed(2)} over ${EVENT_DRIFT_WEEKS} weeks (${(totalShift / EVENT_DRIFT_WEEKS).toFixed(2)}/week)`);
      }
    }
  }

  // Append generated bloc reaction news (max 2 distinct events)
  if (blocReactions.length > 0) {
    blocReactions.sort((a, b) => b.impact - a.impact);
    newsEvents.push(...blocReactions.slice(0, 2).map(r => r.text));
  }

  // Append new drifts to the candidate's existing event drifts
  const existingDrifts = playerCandidate.eventDrifts || [];
  playerCandidate.eventDrifts = [...existingDrifts.filter(d => d.weeksRemaining > 0), ...scheduledDrifts];

  return newsEvents;
}

export interface PartyDissolutionNotice {
  party: string;
  leader: string;
  id: number;
  voteShare: number;
  lowPolls: number;
  dissolved: boolean;
  /** Current projected seats when dissolution is seat-gated (district modes). */
  seats?: number;
  seatMode?: boolean;
}

export interface PartyDissolutionContext {
  /** Candidate ID -> current projected seats. */
  seatsByParty?: Record<string, number>;
  /** In district modes, a party needs both low polling and less than one seat. */
  seatMode?: boolean;
}

export function checkForPartyDissolution(
  candidates: Candidate[],
  pollingHistory: PollingSnapshot[],
  currentResults: Record<string, number>,
  governingParties: readonly string[] = [],
  context: PartyDissolutionContext = {},
): { candidates: Candidate[]; notices: PartyDissolutionNotice[] } {
  let survivingCandidates = [...candidates];
  const notices: PartyDissolutionNotice[] = [];
  if (pollingHistory.length < 14) return { candidates: survivingCandidates, notices };

  const recentHistory = pollingHistory.slice(-14);
  for (const candidate of candidates) {
    if (survivingCandidates.length <= 2) break;
    if (candidate.is_player || governingParties.includes(candidate.party)) continue;
    // Shield newly founded parties and breakaways while their launch penalty is still expiring.
    if ((candidate.nascent_penalty ?? 0) > 0) continue;

    const voteShare = currentResults[candidate.party];
    if (voteShare === undefined || voteShare >= 3) continue;

    // District elections have many regional parties that poll below 3%
    // nationally while still holding seats. A party with at least one seat is
    // not a failing party and must not enter the dissolution gate.
    const seats = context.seatMode
      ? context.seatsByParty?.[String(candidate.id)] ?? 0
      : undefined;
    if (context.seatMode && (seats ?? 0) >= 1) continue;

    let lowPolls = 1;
    for (let i = recentHistory.length - 1; i >= 0; i--) {
      const share = recentHistory[i].percentages[candidate.party];
      if (share === undefined || share >= 3) break;
      lowPolls++;
    }

    if (lowPolls < 10) continue;
    const dissolved = lowPolls >= 15;
    // Seat-gated systems should be cautious: only seatless parties are at
    // risk, and even then dissolution happens less often than in national PR.
    const chance = context.seatMode ? (dissolved ? 0.04 : 0.06) : (dissolved ? 0.10 : 0.15);
    if (Math.random() >= chance) continue;
    if (dissolved) survivingCandidates = survivingCandidates.filter(party => party.id !== candidate.id);
    notices.push({
      party: candidate.party, leader: candidate.name, id: candidate.id, voteShare, lowPolls, dissolved,
      ...(context.seatMode ? { seats: seats ?? 0, seatMode: true } : {}),
    });
  }

  return { candidates: survivingCandidates, notices };
}

/**
 * Picks the issue a party splits over. A split is about something: the leader's
 * recent ideological move, a gap inside the party's own coalition of voters, or
 * the axis that most defines the party.
 */
export type PartyFracture = { axisKey: PoliticalValueKey; direction: 1 | -1 };

export function chooseFractureAxis(
  candidate: Candidate,
  blocStats?: BlocStatistics[],
  countryData?: Country,
  votingData?: number[][],
): { axisKey: PoliticalValueKey; direction: 1 | -1 } {
  const asDirection = (value: number): 1 | -1 => (value >= 0 ? 1 : -1);

  // 1) The leader's recent move — the rebels are the wing that objected to it.
  if (candidate.ideologyDrift) {
    const moved = Math.sign((candidate.ideologyDrift.weeklyShift || 0) * (candidate.ideologyDrift.totalWeeks || 1));
    if (moved !== 0) {
      return { axisKey: candidate.ideologyDrift.axisKey, direction: asDirection(-moved) };
    }
  }

  // 2) The party's voters disagree: split on the axis where its supporting blocs
  // are furthest apart, with the rebels siding with the strongest bloc.
  const values = partySupporterValues(votingData, countryData, candidate.id);
  const supporting = (blocStats ?? []).flatMap(stats => {
    const centre = values.get(stats.blocId);
    return centre ? [{ centre, support: stats.weight * (stats.percentages[candidate.party] ?? 0) }] : [];
  });
  const totalSupport = supporting.reduce((sum, bloc) => sum + bloc.support, 0);
  const wings = supporting.filter(bloc => bloc.support > 0 && bloc.support >= 0.10 * totalSupport);
  const strongest = wings.sort((a, b) => b.support - a.support)[0];
  if (strongest && wings.length >= 2) {
    const spreads = VALUES.map(axis => {
      const positions = wings.map(bloc => bloc.centre[axis]);
      return Math.max(...positions) - Math.min(...positions);
    });
    const spread = Math.max(...spreads);
    const index = spreads.indexOf(spread);
    if (spread >= 6) return { axisKey: VALUES[index], direction: asDirection(strongest.centre[VALUES[index]] - candidate.vals[index]) };
  }

  // 3) The axis that most defines the party; the rebels take the other pole.
  let definingIndex = 0;
  for (let i = 0; i < VALUES.length; i++) {
    if (Math.abs(candidate.vals[i]) > Math.abs(candidate.vals[definingIndex])) definingIndex = i;
  }
  return { axisKey: VALUES[definingIndex], direction: asDirection(-candidate.vals[definingIndex]) };
}

/**
 * Plans the two wings of a split on the fracture axis. Values are clamped to
 * ±100, so a party sitting near a wall can have very little room on one side;
 * this widens the other side to keep a visible gap (≥15 points) or reports that
 * the axis is unusable.
 */
function planSplitWings(
  vals: number[],
  fracture: { axisKey: PoliticalValueKey; direction: 1 | -1 }
): { rebelShift: number; mantleShift: number; separation: number } | null {
  const axisIndex = VALUES.indexOf(fracture.axisKey);
  const value = vals[axisIndex] ?? 0;
  const direction = fracture.direction;
  const roomRebel = direction > 0 ? 100 - value : value + 100;
  const roomMantle = direction > 0 ? value + 100 : 100 - value;
  if (roomRebel < 4 || roomMantle < 4) return null;

  const offset = SPLIT_WING_OFFSET_MIN + Math.random() * (SPLIT_WING_OFFSET_MAX - SPLIT_WING_OFFSET_MIN);
  const rebelShift = Math.min(offset, roomRebel);
  const mantleShift = Math.min(Math.max(offset * 0.4, SPLIT_WING_OFFSET_MIN + 4 - rebelShift), roomMantle);
  // Check the rounded values, because the wings are rounded when built.
  const separation = Math.round(value + rebelShift) - Math.round(value - mantleShift);
  if (separation < 16) return null;
  return { rebelShift, mantleShift, separation };
}

/** Fills {token} placeholders in a headline template. */
function fillHeadlineTemplate(template: string, vars: Record<string, string>): string {
  return template
    .replace(/\{(\w+)\}/g, (_match, key: string) => vars[key] ?? '')
    // Party names may already start with an article ("The Republicans"), so a
    // template's own "the" would read "the The Republicans".
    .replace(/\bthe\s+the\b/gi, 'the')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Samples up to `count` distinct entries from a template pool. */
export function pickDistinctTemplates(pool: string[], count: number): string[] {
  const remaining = [...new Set(pool)];
  return Array.from({ length: Math.min(count, remaining.length) }, () =>
    remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0]);
}

type PartySplitInfo = { oldParty: string; newParties: string[] } & (
  | { isBreakaway: true }
  | { isBreakaway: false; successorParty: string }
);

export interface AiSplitProfile {
  chance: number;
  declining: boolean;
  severeCollapse: boolean;
}

/**
 * AI-only split probability with electoral-system friction, a smoothed 6-8 poll
 * decline filter (so single-week noise doesn't trigger splits), and per-party cooldowns.
 * Player faction politics continues to use `partySplitChance` independently.
 */
export function aiPartySplitProfile(
  candidate: Candidate,
  history: PollingSnapshot[],
  share: number,
  mode?: ElectionMode,
  campaignWeek?: number,
): AiSplitProfile {
  if (share < 8) return { chance: 0, declining: false, severeCollapse: false };
  if (campaignWeek !== undefined && (candidate.splitCooldownUntil ?? 0) > campaignWeek) {
    return { chance: 0, declining: false, severeCollapse: false };
  }
  const series = history
    .slice(-8)
    .map(poll => poll.percentages[candidate.party])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  series.push(share);
  let relChange = 0;
  let absDrop = 0;
  if (series.length >= 6) {
    const half = Math.min(3, Math.floor(series.length / 2));
    const early = series.slice(0, half);
    const recent = series.slice(-half);
    const earlyAvg = early.reduce((s, v) => s + v, 0) / early.length;
    const recentAvg = recent.reduce((s, v) => s + v, 0) / recent.length;
    absDrop = earlyAvg - recentAvg;
    relChange = earlyAvg > 0 ? (recentAvg - earlyAvg) / earlyAvg : 0;
  }
  const declining = relChange <= -0.08 && absDrop >= 1.2;
  const severeCollapse = relChange <= -0.20 && absDrop >= 3.0;
  const base = share > 30
    ? (declining ? 0.0015 : 0.00005)
    : share > 15
      ? (declining ? 0.0045 : 0.0007)
      : (declining ? 0.0075 : 0.0012);
  const regime = LIFECYCLE_REGIME_TUNING[lifecycleRegime(mode)];
  const chance = base * (severeCollapse ? 1.6 : 1) * SPLIT_CHANCE_MULTIPLIER * regime.splitMultiplier;
  return { chance, declining, severeCollapse };
}

export function checkForPartySplit(
  candidates: Candidate[],
  pollingHistory: PollingSnapshot[],
  currentResults: Record<string, number>,
  country: string,
  blocStats?: BlocStatistics[],
  countryData?: Country,
  votingData?: number[][],
  options?: { mode?: ElectionMode; campaignWeek?: number },
): { candidates: Candidate[]; news: string[]; splitInfo?: PartySplitInfo } {
  for (let i = candidates.length - 1; i >= 0; i--) {
    const candidate = candidates[i];
    if (candidate.is_player) continue;

    const currentPct = currentResults[candidate.party] || 0;
    if (currentPct < 8.0) continue;

    const profile = aiPartySplitProfile(candidate, pollingHistory, currentPct, options?.mode, options?.campaignWeek);
    if (Math.random() >= profile.chance) continue;
    const split = executePartySplit(
      candidates, candidate, currentPct, country, blocStats, countryData, votingData,
      undefined,
      { mode: options?.mode, campaignWeek: options?.campaignWeek, severeCollapse: profile.severeCollapse },
    );
    if (split.splitInfo) return split;
  }
  return { candidates, news: [] };
}

export function partySplitChance(candidate: Candidate, history: PollingSnapshot[], share: number): number {
  if (share < 8) return 0;
  const baseline = history.slice(-SPLIT_TREND_WINDOW)
    .find(poll => poll.percentages[candidate.party] !== undefined)?.percentages[candidate.party] ?? share;
  const change = baseline > 0 ? (share - baseline) / baseline : 0;
  const declining = change < -0.02;
  const chance = share > 30 ? (declining ? 0.002 : 0.0001)
    : share > 15 ? (declining ? 0.006 : 0.003) : (declining ? 0.01 : 0.005);
  return chance * (change < -0.12 ? 1.6 : 1) * SPLIT_CHANCE_MULTIPLIER;
}

export function executePartySplit(
  candidates: Candidate[], candidate: Candidate, currentPct: number,
  country: string, blocStats?: BlocStatistics[], countryData?: Country, votingData?: number[][],
  playerSplit?: { fracture: PartyFracture; breakaway: boolean; reservedNames: readonly string[]; debug?: boolean },
  splitOptions?: { mode?: ElectionMode; campaignWeek?: number; severeCollapse?: boolean },
): { candidates: Candidate[]; news: string[]; splitInfo?: PartySplitInfo } {
  const updatedCandidates = [...candidates];
  const news: string[] = [];
  const i = updatedCandidates.indexOf(candidate);
  if (i < 0 || (candidate.is_player && !playerSplit)) return { candidates, news };
  const originalLeader = candidate.name;
  const existingLeaders = candidates.map(party => party.name);
  const newLeader = generateLeaderName(country, existingLeaders);
  if (existingLeaders.includes(newLeader)) return { candidates, news };

  // Prefer the semantic fracture (drift / voter split / defining axis), but skip
  // to the next-best axis if the party sits too close to a value wall to show a
  // visible split there.
  let fracture = playerSplit?.fracture ?? chooseFractureAxis(candidate, blocStats, countryData, votingData);
  const pivot = [...candidate.vals];
  if (playerSplit?.debug) {
    const index = VALUES.indexOf(fracture.axisKey);
    pivot[index] = Math.max(-92, Math.min(92, pivot[index]));
  }
  let wingPlan = planSplitWings(pivot, fracture);
  if (!wingPlan && !playerSplit) {
    const alternativeAxes = VALUES
      .filter(key => key !== fracture.axisKey)
      .sort((a, b) => Math.abs(candidate.vals[VALUES.indexOf(b)]) - Math.abs(candidate.vals[VALUES.indexOf(a)]));
    for (const key of alternativeAxes) {
      const axisValue = candidate.vals[VALUES.indexOf(key)] ?? 0;
      const candidateFracture = { axisKey: key, direction: (axisValue >= 0 ? -1 : 1) as 1 | -1 };
      const plan = planSplitWings(candidate.vals, candidateFracture);
      if (plan) {
        fracture = candidateFracture;
        wingPlan = plan;
        break;
      }
    }
  }
  if (!wingPlan) return { candidates, news };

  const fractureIndex = VALUES.indexOf(fracture.axisKey);
  const buildWing = (displacement: number): number[] =>
    pivot.map((value, index) => {
      const next = index === fractureIndex
        ? value + displacement
        : value + (Math.random() - 0.5) * 2 * SPLIT_OTHER_AXIS_NOISE;
      return Math.max(-100, Math.min(100, Math.round(next)));
    });
  // Rebels take the new pole; the mainstream holds the party's position, pushed
  // the other way so the two halves are visibly distinct.
  const rebelVals = buildWing(fracture.direction * wingPlan.rebelShift);
  const mantleVals = buildWing(-fracture.direction * wingPlan.mantleShift);
  const usedColours = updatedCandidates.map(c => c.colour);

  const nameContext: PartyNameContext = {
    country,
    used: new Set([...updatedCandidates.map(c => c.party), ...(playerSplit?.reservedNames ?? [])].map(name => name.toLowerCase())),
    parentName: candidate.party,
  };

  const regime = LIFECYCLE_REGIME_TUNING[lifecycleRegime(splitOptions?.mode)];
  const allowFullSplit = !!splitOptions?.severeCollapse && currentPct < 25;
  const isBreakaway = playerSplit?.breakaway ?? (!allowFullSplit || Math.random() < regime.breakawayChance);
  const splitCooldownUntil = splitOptions?.campaignWeek !== undefined
    ? splitOptions.campaignWeek + SPLIT_PARTY_COOLDOWN_WEEKS
    : candidate.splitCooldownUntil;

  if (isBreakaway) {
    // --- BREAKAWAY FACTION ---
    // Parent stays intact; a wing that objected to the leader's course leaves.
    const { name: breakawayName, issue, wing } = generateBreakawayName(nameContext, candidate.party, fracture);
    const factionShare = 0.1 + Math.random() * 0.2; // 10-30% of parent's polling
    const newId = allocateCandidateId(candidates);

    const factionCandidate: Candidate = {
      id: newId, name: newLeader, party: breakawayName,
      ...(candidate.scope?.length ? { scope: [...candidate.scope] } : {}),
      colour: generateDistinctColour(usedColours), is_player: false, vals: rebelVals,
      poll_percentage: currentPct * factionShare,
      swing: candidate.swing ? candidate.swing * 0.3 : 0,
      leaderTrait: assignLeaderTrait(newLeader, breakawayName),
      issueOwnership: scaleOwnership(candidate.issueOwnership, 0.35),
      record: candidate.record ? candidate.record * 0.2 : undefined,
      base_utility_modifier: ((candidate.base_utility_modifier || 0) * factionShare * 0.3),
      nascent_penalty: playerSplit ? 3500 : 12000,
      ...(splitCooldownUntil !== undefined ? { splitCooldownUntil } : {}),
    };

    updatedCandidates[i] = {
      ...candidate,
      vals: playerSplit?.debug ? pivot : candidate.vals,
      poll_percentage: currentPct * (1 - factionShare),
      base_utility_modifier: (candidate.base_utility_modifier || 0) * (1 - factionShare * 0.5),
      ...(splitCooldownUntil !== undefined ? { splitCooldownUntil } : {}),
    };

    updatedCandidates.push(factionCandidate);

    const templateVars = {
      oldParty: candidate.party,
      breakaway: breakawayName,
      leader: newLeader,
      leadPartyLeader: originalLeader,
      issue,
      wing,
    };
    news.push(fillHeadlineTemplate(
      PARTY_BREAKAWAY_TEMPLATES[Math.floor(Math.random() * PARTY_BREAKAWAY_TEMPLATES.length)],
      templateVars
    ));
    for (const reaction of pickDistinctTemplates(PARTY_BREAKAWAY_REACTION_TEMPLATES, 2)) {
      news.push(fillHeadlineTemplate(reaction, templateVars));
    }

    return {
      candidates: updatedCandidates,
      news,
      splitInfo: { oldParty: candidate.party, newParties: [breakawayName], isBreakaway: true }
    };
  }

  // --- FULL SPLIT ---
  // The mantle wing retains the old leader. The rebel founds the rival party.
  const { mantle, rebel, issue, wing } = generateSplitNames(nameContext, candidate.party, fracture);

  const splitShare = 0.3 + Math.random() * 0.4;
  const newId1 = playerSplit ? candidate.id : allocateCandidateId(candidates);
  const newId2 = allocateCandidateId(candidates);
  const firstColour = playerSplit ? candidate.colour : generateDistinctColour(usedColours);
  const secondColour = generateDistinctColour([...usedColours, firstColour]);

  const splinter1: Candidate = {
    ...(playerSplit ? cloneCandidate(candidate) : {}),
    ...(candidate.scope?.length ? { scope: [...candidate.scope] } : {}),
    id: newId1, name: originalLeader, party: mantle,
    leaderTrait: candidate.leaderTrait ?? assignLeaderTrait(originalLeader, mantle),
    colour: firstColour, is_player: candidate.is_player, vals: mantleVals,
    poll_percentage: currentPct * splitShare,
    swing: candidate.swing || 0,
    approvalVoteEffect: candidate.approvalVoteEffect,
    approvalTurnoutEffect: candidate.approvalTurnoutEffect,
    trust: candidate.trust ? candidate.trust * 0.7 : undefined,
    record: candidate.record ? candidate.record * 0.8 : undefined,
    issueOwnership: scaleOwnership(candidate.issueOwnership, 0.8),
    base_utility_modifier: ((candidate.base_utility_modifier || 0) * splitShare * 0.5),
    nascent_penalty: playerSplit ? candidate.nascent_penalty : 1500,
    ...(splitCooldownUntil !== undefined ? { splitCooldownUntil } : {}),
  };
  const splinter2: Candidate = {
    id: newId2, name: newLeader, party: rebel,
    leaderTrait: assignLeaderTrait(newLeader, rebel),
    ...(candidate.scope?.length ? { scope: [...candidate.scope] } : {}),
    colour: secondColour, is_player: false, vals: rebelVals,
    poll_percentage: currentPct * (1 - splitShare),
    swing: candidate.swing || 0,
    approvalVoteEffect: candidate.approvalVoteEffect,
    approvalTurnoutEffect: candidate.approvalTurnoutEffect,
    record: candidate.record ? candidate.record * 0.2 : undefined,
    issueOwnership: scaleOwnership(candidate.issueOwnership, 0.35),
    base_utility_modifier: ((candidate.base_utility_modifier || 0) * (1 - splitShare) * 0.5),
    nascent_penalty: playerSplit ? 1500 : 6500,
    ...(splitCooldownUntil !== undefined ? { splitCooldownUntil } : {}),
  };

  updatedCandidates.splice(i, 1);
  updatedCandidates.push(splinter1, splinter2);

  const templateVars = {
    oldParty: candidate.party,
    splinter1: splinter1.party,
    splinter2: splinter2.party,
    leader1: splinter1.name,
    leader2: splinter2.name,
    issue,
    wing,
  };
  news.push(fillHeadlineTemplate(
    PARTY_SPLIT_TEMPLATES[Math.floor(Math.random() * PARTY_SPLIT_TEMPLATES.length)],
    templateVars
  ));
  for (const reaction of pickDistinctTemplates(PARTY_SPLIT_REACTION_TEMPLATES, 2)) {
    news.push(fillHeadlineTemplate(reaction, templateVars));
  }

  return {
    candidates: updatedCandidates,
    news,
    splitInfo: {
      oldParty: candidate.party,
      newParties: [splinter1.party, splinter2.party],
      isBreakaway: false,
      successorParty: mantle,
    },
  };
}

export function checkForPartyMerger(
  candidates: Candidate[],
  currentResults: Record<string, number>,
  country: string,
  mode?: ElectionMode,
): { candidates: Candidate[]; news: string[]; mergerInfo?: { oldParties: string[]; newParty: string } } {
  const updatedCandidates = [...candidates];
  const news: string[] = [];
  if (updatedCandidates.length <= 2) return { candidates: updatedCandidates, news };

  // Only consider merging once per call — find the single most similar, non-player pair
  let bestPair: { i: number; j: number; score: number } | null = null;

  for (let i = 0; i < updatedCandidates.length; i++) {
    for (let j = i + 1; j < updatedCandidates.length; j++) {
      const p1 = updatedCandidates[i];
      const p2 = updatedCandidates[j];
      if (p1.is_player || p2.is_player) continue;

      const p1Poll = currentResults[p1.party] || p1.poll_percentage || 0;
      const p2Poll = currentResults[p2.party] || p2.poll_percentage || 0;

      // Both must have at least some presence
      if (p1Poll < 2.0 || p2Poll < 2.0) continue;
      // Do not fuse two major national rivals into a super-majority monopoly,
      // and do not merge a regional-scope party with an incompatible/national party.
      if (p1Poll >= 20 && p2Poll >= 20) continue;
      if (p1Poll + p2Poll > 42) continue;
      const scope1 = p1.scope?.length ? [...p1.scope].sort().join('|') : '';
      const scope2 = p2.scope?.length ? [...p2.scope].sort().join('|') : '';
      if (scope1 !== scope2) continue;

      const similarity = calculateIdeologySimilarity(p1 as unknown as Party, p2 as unknown as Party);

      if (similarity > 0.92) {
        if (!bestPair || similarity > bestPair.score) {
          bestPair = { i, j, score: similarity };
        }
      }
    }
  }

  if (!bestPair) return { candidates: updatedCandidates, news };

  // Very low chance per week (1.5%)
  if (Math.random() >= 0.015) return { candidates: updatedCandidates, news };

  const p1 = updatedCandidates[bestPair.i];
  const p2 = updatedCandidates[bestPair.j];
  const p1Poll = currentResults[p1.party] || p1.poll_percentage || 0;
  const p2Poll = currentResults[p2.party] || p2.poll_percentage || 0;

  const lexicon = resolvePartyNameLexicon(country);
  const survivingLeader = p1Poll >= p2Poll ? p1 : p2;
  const used = new Set(updatedCandidates.map(party => party.party.toLowerCase()));
  const generated = generateMergedPartyNames(p1, p2, lexicon.nouns).find(name =>
    name.length <= PARTY_NAME_MAX_LENGTH && !used.has(name.toLowerCase()));
  const absorption = Math.max(p1Poll, p2Poll) >= 1.4 * Math.min(p1Poll, p2Poll);
  const keepChance = mode
    ? LIFECYCLE_REGIME_TUNING[lifecycleRegime(mode)].absorptionKeepNameChance
    : MERGER_KEEP_NAME_CHANCE;
  const mergedName = absorption && Math.random() < keepChance
    ? survivingLeader.party : generated ?? survivingLeader.party;
  return executePartyMerger(candidates, survivingLeader, survivingLeader === p1 ? p2 : p1,
    survivingLeader === p1 ? p1Poll : p2Poll, survivingLeader === p1 ? p2Poll : p1Poll, mergedName);
}

export function executePartyMerger(
  candidates: Candidate[], survivingLeader: Candidate, partner: Candidate, leaderShare: number, partnerShare: number,
  mergedName: string, agreedValues?: number[],
): { candidates: Candidate[]; news: string[]; mergerInfo: { oldParties: string[]; newParty: string } } {
  const news: string[] = [];
  const player = survivingLeader.is_player;
  const total = leaderShare + partnerShare;
  const weighted = (a = 0, b = 0) => total > 0 ? (a * leaderShare + b * partnerShare) / total : (a + b) / 2;
  const mergedScope = survivingLeader.scope?.length && partner.scope?.length
    ? [...new Set([...survivingLeader.scope, ...partner.scope])]
    : undefined;
  const mergedCandidate: Candidate = {
    ...(player ? cloneCandidate(survivingLeader) : {}),
    id: player ? survivingLeader.id : allocateCandidateId(candidates),
    name: survivingLeader.name,
    party: mergedName,
    leaderTrait: survivingLeader.leaderTrait ?? assignLeaderTrait(survivingLeader.name, mergedName),
    ...(mergedScope ? { scope: mergedScope } : { scope: undefined }),
    colour: survivingLeader.colour,
    is_player: player,
    vals: agreedValues ? [...agreedValues] : VALUES.map((_, index) => Math.round(
      ((survivingLeader.vals[index] ?? 0) + (partner.vals[index] ?? 0)) / 2)),
    poll_percentage: total,
    swing: survivingLeader.swing || 0,
    approvalVoteEffect: weighted(survivingLeader.approvalVoteEffect, partner.approvalVoteEffect),
    approvalTurnoutEffect: weighted(survivingLeader.approvalTurnoutEffect, partner.approvalTurnoutEffect),
    trust: weighted(survivingLeader.trust, partner.trust) || undefined,
    record: weighted(survivingLeader.record, partner.record) || undefined,
    issueOwnership: mergeOwnership(survivingLeader.issueOwnership, leaderShare, partner.issueOwnership, partnerShare),
    base_utility_modifier: player ? weighted(survivingLeader.base_utility_modifier, partner.base_utility_modifier)
      : ((survivingLeader.base_utility_modifier || 0) + (partner.base_utility_modifier || 0)) * 0.7,
    nascent_penalty: 0,
  };
  const updatedCandidates = candidates.filter(party => party.id !== survivingLeader.id && party.id !== partner.id);
  updatedCandidates.push(mergedCandidate);
  const templateVars = {
    party1: survivingLeader.party,
    party2: partner.party,
    merged: mergedName,
    leader: survivingLeader.name,
  };
  const mergerPool = mergedName === survivingLeader.party || mergedName === partner.party
    ? PARTY_ABSORPTION_TEMPLATES : PARTY_MERGER_TEMPLATES;
  news.push(fillHeadlineTemplate(mergerPool[Math.floor(Math.random() * mergerPool.length)], templateVars));
  for (const reaction of pickDistinctTemplates(PARTY_MERGER_REACTION_TEMPLATES, 2)) {
    news.push(fillHeadlineTemplate(reaction, templateVars));
  }
  return { candidates: updatedCandidates, news,
    mergerInfo: { oldParties: [survivingLeader.party, partner.party], newParty: mergedName } };
}


function blocHasOpening(bloc: BlocStatistics): boolean {
  return (bloc.poorFitShare ?? 0) >= MIN_ENTRANT_SHARE
    && (bloc.leadingPercentage < NEW_PARTY_MAX_LEADING_SHARE || bloc.turnout < NEW_PARTY_MIN_TURNOUT);
}

export function checkForNewPartyFormation(
  blocStats: BlocStatistics[], candidates: Candidate[], country: string, countryData: Country,
  votingData: number[][],
  options?: { mode?: ElectionMode; campaignWeek?: number },
): { newCandidate?: Candidate; news: string[]; dateline?: string; detail?: string } {
  const news: string[] = [];
  const membership = VOTER_BLOC_IDS;
  if (!membership || !openingStreaks) return { news };

  const matureMembers = countryData.blocs?.map(() => [] as number[]) ?? [];
  openingStreaks.forEach((streak, voter) => {
    if (hasDurableOpening(streak)) matureMembers[membership[voter]]?.push(voter);
  });
  const opportunities = (countryData.blocs ?? []).flatMap((profile, index) => {
    const bloc = blocStats.find(row => row.blocId === profile.id);
    const voters = matureMembers[index];
    const electorate = bloc?.electorate ?? bloc?.expectedVoters ?? 0;
    return bloc && voters.length >= minimumEntrantReach(electorate)
      ? [{ bloc, profile, index, voters, electorate }] : [];
  }).sort((a, b) => b.voters.length - a.voters.length);
  const leading = opportunities[0];
  const regime = LIFECYCLE_REGIME_TUNING[lifecycleRegime(options?.mode)];
  if (!leading || Math.random() >= (0.0075 + leading.bloc.weight * 0.0125) * regime.foundationMultiplier) return { news };
  let plan;
  for (const opening of opportunities) {
    const members = opening.voters.map(voter => votingData.map(row => row[voter]));
    const platform = findEntrantPlatform(members, opening.electorate, candidates, opening.profile.salience);
    if (!platform) continue;
    plan = { ...opening, ...platform };
    break;
  }
  if (!plan) return { news };
  const { bloc, index, electorate, values: newVals, reach, issues } = plan;
  // A launch uses up the evidence on its own issues. A distinct faction can still qualify.
  openingStreaks = openingStreaks.map((streak, voter) => membership[voter] === index
    && issues.includes((Math.floor(streak / OPENING_WEEKS) - 1) % (VALUES.length * 2)) ? 0 : streak);

  const nameContext: PartyNameContext = {
    country,
    used: new Set(candidates.map(c => c.party.toLowerCase())),
  };
  const axis = Math.floor(issues[0] / 2);
  const foundingIssue = { axisKey: VALUES[axis], direction: (newVals[axis] >= 0 ? 1 : -1) as 1 | -1 };
  const launch = pickLaunchPlace(country, bloc.blocId);
  const regional = /regional|autonom|separat|sovereignt/i.test(bloc.blocId);
  const place = regional ? launch?.region ?? launch?.city : launch?.city;
  const districtConfig = getCountryDistricts(country);
  const allLayerDistricts = [
    ...(districtConfig?.districts ?? []),
    ...Object.values(districtConfig?.modeLayers ?? {}).flatMap(layer => layer.districts),
  ];
  const knownPlaces = new Set(allLayerDistricts.flatMap(district =>
    [district.nation, district.region].filter((value): value is string => !!value)));
  const regionalPlace = /scottish/i.test(bloc.blocId) ? 'Scotland'
    : /welsh/i.test(bloc.blocId) ? 'Wales'
      : /ulster|irish/i.test(bloc.blocId) ? 'Northern Ireland'
        : regional ? launch?.region : undefined;
  const scope = regionalPlace && knownPlaces.has(regionalPlace) ? [regionalPlace] : undefined;
  const localCause = regional ? 'Local Voice' : launch?.tags.includes('housing') ? 'Housing'
    : launch?.tags.includes('industry') ? 'Jobs' : launch?.tags.includes('port') ? 'Harbour' : 'Civic';
  const newPartyName = pickUniqueName(nameContext, attempt => attempt < 4
    ? generateNewPartyName(nameContext, foundingIssue, place, localCause)
    : generateNewPartyName(nameContext, foundingIssue));

  const newLeaderName = generateLeaderName(country, candidates.map(party => party.name));

  const newId = allocateCandidateId(candidates);

  const newCandidate: Candidate = {
    id: newId,
    name: newLeaderName,
    party: newPartyName,
    leaderTrait: assignLeaderTrait(newLeaderName, newPartyName),
    base_utility_modifier: 0,
    nascent_penalty: NEW_PARTY_NASCENT_PENALTY,
    poll_percentage: 0,
    vals: newVals,
    colour: generateDistinctColour(candidates.map(c => c.colour)),
    swing: 0,
    is_player: false,
    ...(options?.campaignWeek !== undefined ? { splitCooldownUntil: options.campaignWeek + SPLIT_PARTY_COOLDOWN_WEEKS } : {}),
    ...(scope ? { scope } : {}),
  };

  const templateVars = {
    newPartyName,
    newLeaderName,
    blocName: bloc.blocName,
  };
  news.push(launch
    ? `${newLeaderName} launches ${newPartyName} in ${launch.city}`
    : fillHeadlineTemplate(NEW_PARTY_TEMPLATES[Math.floor(Math.random() * NEW_PARTY_TEMPLATES.length)], templateVars));
  for (const reaction of pickDistinctTemplates(NEW_PARTY_REACTION_TEMPLATES, 2)) {
    news.push(fillHeadlineTemplate(reaction, templateVars));
  }
  const reason = `Its platform offers a closer fit for about ${Math.round(100 * reach / electorate)}% of ${bloc.blocName} members.`;
  const localDetail = launch
    ? regional ? `Local organisers in ${launch.city} are calling for more say over regional services.`
      : localCause === 'Housing' ? `Housing campaigners in ${launch.city} want rents and new homes on the national agenda.`
      : localCause === 'Jobs' ? `Workplace organisers in ${launch.city} want investment and secure jobs on the national agenda.`
      : localCause === 'Harbour' ? `Dockworkers in ${launch.city} want a say in decisions over their waterfront.`
      : `Local organisers in ${launch.city} want a seat at the national table.`
    : `The new party is campaigning on ${issueLabel(foundingIssue.axisKey)}.`;
  return { newCandidate, news, detail: `${localDetail} ${reason}`,
    dateline: launch?.city };
}
