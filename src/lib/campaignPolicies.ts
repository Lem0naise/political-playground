import type { GameState, PoliticalValueKey } from '@/types/game';
import { campaignWeekAt } from '@/lib/campaignCalendar';
import { getElectionWeek } from '@/lib/snapElection';

export const POLICY_COOLDOWN_POLLS = 12;

interface CampaignPolicy {
  id: string;
  title: string;
  effect: number;
}

export const CAMPAIGN_POLICY_ISSUES: { axis: PoliticalValueKey; label: string; policies: CampaignPolicy[] }[] = [
  {
    axis: 'prog_cons', label: 'Social policy',
    policies: [
      { id: 'civil-marriage', title: 'Extend civil marriage rights', effect: -15 },
      { id: 'equal-family-rights', title: 'Guarantee equal marriage and adoption rights', effect: -25 },
      { id: 'traditional-curriculum', title: 'Put more emphasis on national traditions in schools', effect: 15 },
      { id: 'traditional-marriage', title: 'Reserve legal marriage for opposite-sex couples', effect: 25 },
      { id: 'equal-parental-leave', title: 'Give each parent an equal entitlement to paid leave, including adoptive parents', effect: -15 },
      { id: 'gender-recognition', title: 'Allow adults to update the gender on official records by statutory declaration', effect: -25 },
      { id: 'inclusive-sex-education', title: 'Teach consent and include same-sex relationships in school sex education', effect: -20 },
      { id: 'conversion-practices-ban', title: 'Ban practices intended to change a person’s sexual orientation', effect: -25 },
      { id: 'married-household-allowance', title: 'Give married households a larger tax allowance than unmarried couples', effect: 15 },
      { id: 'parental-curriculum-opt-out', title: 'Let parents withdraw their children from lessons on sexuality and gender', effect: 20 },
      { id: 'extended-family-care', title: 'Give relatives first consideration when children are placed in foster care', effect: 15 },
      { id: 'social-media-age-limit', title: 'Require under-16s to have parental consent to open social media accounts', effect: 15 },
    ],
  },
  {
    axis: 'nat_glob', label: 'Borders and foreign relations',
    policies: [
      { id: 'work-visas', title: 'Expand routes for foreign workers', effect: 15 },
      { id: 'free-movement', title: 'Seek reciprocal rights to live and work abroad', effect: 25 },
      { id: 'domestic-procurement', title: 'Give local firms preference in public contracts', effect: -15 },
      { id: 'protective-tariffs', title: 'Raise barriers to imports to protect domestic industries', effect: -25 },
      { id: 'recognise-qualifications', title: 'Recognise professional qualifications earned in countries that recognise ours', effect: 15 },
      { id: 'resettlement-places', title: 'Offer more places through international refugee resettlement programmes', effect: 25 },
      { id: 'mutual-standards', title: 'Negotiate shared product standards with trading partners', effect: 20 },
      { id: 'cross-border-infrastructure', title: 'Pool funding with neighbouring countries for cross-border infrastructure', effect: 20 },
      { id: 'strategic-ownership', title: 'Require domestic majority ownership of critical infrastructure', effect: -25 },
      { id: 'residency-language-test', title: 'Require permanent residency applicants to pass a national-language test', effect: -20 },
      { id: 'annual-migration-cap', title: 'Set an annual cap on new long-term work and residency visas', effect: -25 },
      { id: 'domestic-supply-reserve', title: 'Pay domestic suppliers to keep a reserve of essential goods on hand', effect: -15 },
    ],
  },
  {
    axis: 'env_eco', label: 'Environment',
    policies: [
      { id: 'cleaner-air', title: 'Tighten industrial air pollution standards', effect: -15 },
      { id: 'pollution-cap', title: 'Set binding limits on industrial emissions', effect: -25 },
      { id: 'streamlined-permits', title: 'Speed up environmental permits for new factories', effect: 15 },
      { id: 'industry-exemptions', title: 'Exempt strategic industries from emissions limits', effect: 25 },
      { id: 'wetland-recovery', title: 'Pay landowners to restore wetlands and retire drainage systems', effect: -15 },
      { id: 'producer-packaging-costs', title: 'Make producers pay the full cost of collecting and recycling their packaging', effect: -20 },
      { id: 'no-new-coal', title: 'Stop licensing new coal-fired power stations', effect: -25 },
      { id: 'frequent-flyer-levy', title: 'Charge a rising levy on each additional flight a person takes in a year', effect: -20 },
      { id: 'reopen-drilling-leases', title: 'Open more public land to oil and gas exploration', effect: 25 },
      { id: 'scrap-clean-car-mandate', title: 'Drop mandatory clean-car sales targets to keep cheaper models available', effect: 25 },
      { id: 'farm-runoff-grace-period', title: 'Give farms longer to meet new runoff limits', effect: 15 },
      { id: 'industrial-water-priority', title: 'Give factories priority for additional water allocations during droughts', effect: 20 },
    ],
  },
  {
    axis: 'soc_cap', label: 'Economy',
    policies: [
      { id: 'collective-bargaining', title: 'Extend collective bargaining to more workers', effect: -15 },
      { id: 'public-utilities', title: 'Bring essential utilities into public ownership', effect: -25 },
      { id: 'small-business-tax', title: 'Cut taxes on small businesses', effect: 15 },
      { id: 'privatise-enterprises', title: 'Open state-owned industries to private ownership', effect: 25 },
      { id: 'high-wealth-tax', title: 'Tax the largest personal fortunes to fund public services', effect: -25 },
      { id: 'public-housing-builder', title: 'Build publicly owned homes and set rents below local market rates', effect: -25 },
      { id: 'worker-buyout-fund', title: 'Give workers access to public loans to buy businesses their owners are selling', effect: -15 },
      { id: 'minimum-wage-indexation', title: 'Link the minimum wage to median earnings', effect: -20 },
      { id: 'investment-writeoffs', title: 'Let businesses deduct the full cost of new equipment in the year they buy it', effect: 15 },
      { id: 'replace-rent-caps', title: 'Replace rent caps with means-tested housing allowances', effect: 20 },
      { id: 'private-transit-concessions', title: 'Put local public transport operations out to competitive tender', effect: 20 },
      { id: 'capital-gains-tax-cut', title: 'Lower the capital gains tax rate to encourage private investment', effect: 25 },
    ],
  },
  {
    axis: 'pac_mil', label: 'Defence',
    policies: [
      { id: 'deployment-approval', title: 'Require a public vote before sending troops overseas', effect: -15 },
      { id: 'end-offensive-deployments', title: 'End non-defensive overseas deployments', effect: -25 },
      { id: 'military-budget', title: 'Increase the military budget', effect: 15 },
      { id: 'standing-force', title: 'Expand the armed forces and maintain rapid deployment units', effect: 25 },
      { id: 'mediation-service', title: 'Move part of the defence budget into civilian mediation and conflict prevention', effect: -20 },
      { id: 'tighten-arms-exports', title: 'Suspend arms exports to governments engaged in active armed conflicts', effect: -25 },
      { id: 'civilian-service-alternative', title: 'Offer civilian public service as an alternative wherever military service is compulsory', effect: -15 },
      { id: 'military-exercise-observers', title: 'Invite neutral observers to major military exercises and seek reciprocal access', effect: -15 },
      { id: 'expand-reserves', title: 'Expand the military reserve and fund more annual training days', effect: 15 },
      { id: 'defence-spending-floor', title: 'Set a binding minimum for defence spending as a share of the economy', effect: 25 },
      { id: 'joint-deployment-pledge', title: 'Offer troops and equipment for joint deployments with defence partners', effect: 20 },
      { id: 'military-readiness-stockpile', title: 'Build a national stockpile of military supplies for prolonged deployments', effect: 20 },
    ],
  },
  {
    axis: 'auth_ana', label: 'Civil liberties and policing',
    policies: [
      { id: 'search-oversight', title: 'Require independent authorisation for police searches', effect: 15 },
      { id: 'repeal-emergency-powers', title: 'Repeal emergency powers over protests and assembly', effect: 25 },
      { id: 'police-search-powers', title: 'Expand stop and search powers at major events', effect: -15 },
      { id: 'preventive-detention', title: 'Authorise preventive detention during security emergencies', effect: -25 },
      { id: 'protect-encrypted-messages', title: 'Protect private messaging services from mandatory government access', effect: 20 },
      { id: 'ban-live-face-scans', title: 'Ban police from scanning faces in public spaces in real time', effect: 25 },
      { id: 'independent-police-complaints', title: 'Give a civilian body the power to investigate serious police complaints', effect: 15 },
      { id: 'no-peaceful-march-permits', title: 'Let peaceful marches go ahead with public notice alone', effect: 20 },
      { id: 'public-camera-network', title: 'Connect public surveillance cameras to a national police monitoring network', effect: -25 },
      { id: 'telecom-metadata-retention', title: 'Require telecom providers to store connection records for criminal investigations', effect: -20 },
      { id: 'designated-protest-zones', title: 'Restrict demonstrations near key public buildings to designated areas', effect: -20 },
      { id: 'repeat-disorder-sentences', title: 'Set minimum sentences for repeat convictions for violent public disorder', effect: -15 },
    ],
  },
  {
    axis: 'rel_sec', label: 'Religion and the state',
    policies: [
      { id: 'faith-neutral-ceremonies', title: 'Make official ceremonies religiously neutral', effect: 15 },
      { id: 'secular-curriculum', title: 'Keep public school teaching secular', effect: 25 },
      { id: 'faith-school-funding', title: 'Extend public funding for faith schools', effect: -15 },
      { id: 'official-religion', title: 'Give the majority religion formal recognition in public institutions', effect: -25 },
      { id: 'civil-oath-default', title: 'Use a civil affirmation as the standard oath for public office', effect: 15 },
      { id: 'remove-blasphemy-penalties', title: 'Repeal penalties for insulting religious beliefs', effect: 25 },
      { id: 'public-funds-neutrality', title: 'Require publicly funded social services to operate independently of religious instruction', effect: 20 },
      { id: 'nonreligious-hospital-support', title: 'Fund nonreligious pastoral care alongside chaplaincy in public hospitals', effect: 15 },
      { id: 'official-faith-advisers', title: 'Give faith leaders a formal advisory role on national family policy', effect: -20 },
      { id: 'public-school-worship', title: 'Set aside time for collective worship in public schools', effect: -25 },
      { id: 'religious-charity-grants', title: 'Create a public grant programme reserved for religious charities', effect: -20 },
      { id: 'heritage-faith-holidays', title: 'Make more holidays of the country’s historic faith national public holidays', effect: -15 },
    ],
  },
];

const policiesById = new Map(CAMPAIGN_POLICY_ISSUES.flatMap(({ axis, policies }) =>
  policies.map(policy => [policy.id, { ...policy, axis }] as const)));

export function getCampaignPolicy(id: unknown) {
  return typeof id === 'string' ? policiesById.get(id) : undefined;
}

type PolicyDrawState = Pick<GameState, 'country' | 'initialPollResults' | 'completedCampaignWeeks' | 'currentPoll'>;

export function campaignPolicyOptions(state: PolicyDrawState, axis: PoliticalValueKey): CampaignPolicy[] {
  const issue = CAMPAIGN_POLICY_ISSUES.find(entry => entry.axis === axis);
  if (!issue) return [];

  const week = campaignWeekAt(state.completedCampaignWeeks, state.currentPoll + 1);
  // Keep each term's weekly draw stable through rerenders, reopening and save reloads.
  const openingPoll = JSON.stringify(Object.entries(state.initialPollResults).sort(([a], [b]) => a.localeCompare(b)));
  const key = JSON.stringify([state.country, openingPoll, week, axis]);
  let seed = 0x811c9dc5;
  for (let index = 0; index < key.length; index++) {
    seed = Math.imul(seed ^ key.charCodeAt(index), 0x01000193);
  }

  function shuffle(policies: CampaignPolicy[]) {
    for (let index = policies.length - 1; index > 0; index--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const swap = Math.floor(seed / 0x100000000 * (index + 1));
      [policies[index], policies[swap]] = [policies[swap], policies[index]];
    }
    return policies;
  }

  const negative = shuffle(issue.policies.filter(policy => policy.effect < 0)).slice(0, 2);
  const positive = shuffle(issue.policies.filter(policy => policy.effect > 0)).slice(0, 2);
  return shuffle([...negative, ...positive]);
}

export function canQueueCampaignPolicy(state: GameState): boolean {
  return state.phase === 'campaign' && state.currentPoll > 0 && state.currentPoll < getElectionWeek(state)
    && state.candidates.some(party => party.is_player) && !state.pendingPolicyId && !state.policyCooldown;
}

export function tickPolicyCooldown(remaining = 0): number {
  return Math.max(0, remaining - 1);
}
