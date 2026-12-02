import type { GameState, PoliticalValueKey } from '@/types/game';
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
    ],
  },
  {
    axis: 'nat_glob', label: 'Borders and foreign relations',
    policies: [
      { id: 'work-visas', title: 'Expand routes for foreign workers', effect: 15 },
      { id: 'free-movement', title: 'Seek reciprocal rights to live and work abroad', effect: 25 },
      { id: 'domestic-procurement', title: 'Give local firms preference in public contracts', effect: -15 },
      { id: 'protective-tariffs', title: 'Raise barriers to imports to protect domestic industries', effect: -25 },
    ],
  },
  {
    axis: 'env_eco', label: 'Environment',
    policies: [
      { id: 'cleaner-air', title: 'Tighten industrial air pollution standards', effect: -15 },
      { id: 'pollution-cap', title: 'Set binding limits on industrial emissions', effect: -25 },
      { id: 'streamlined-permits', title: 'Speed up environmental permits for new factories', effect: 15 },
      { id: 'industry-exemptions', title: 'Exempt strategic industries from emissions limits', effect: 25 },
    ],
  },
  {
    axis: 'soc_cap', label: 'Economy',
    policies: [
      { id: 'collective-bargaining', title: 'Extend collective bargaining to more workers', effect: -15 },
      { id: 'public-utilities', title: 'Bring essential utilities into public ownership', effect: -25 },
      { id: 'small-business-tax', title: 'Cut taxes on small businesses', effect: 15 },
      { id: 'privatise-enterprises', title: 'Open state-owned industries to private ownership', effect: 25 },
    ],
  },
  {
    axis: 'pac_mil', label: 'Defence',
    policies: [
      { id: 'deployment-approval', title: 'Require a public vote before sending troops overseas', effect: -15 },
      { id: 'end-offensive-deployments', title: 'End non-defensive overseas deployments', effect: -25 },
      { id: 'military-budget', title: 'Increase the military budget', effect: 15 },
      { id: 'standing-force', title: 'Expand the armed forces and maintain rapid deployment units', effect: 25 },
    ],
  },
  {
    axis: 'auth_ana', label: 'Civil liberties and policing',
    policies: [
      { id: 'search-oversight', title: 'Require independent authorisation for police searches', effect: 15 },
      { id: 'repeal-emergency-powers', title: 'Repeal emergency powers over protests and assembly', effect: 25 },
      { id: 'police-search-powers', title: 'Expand stop and search powers at major events', effect: -15 },
      { id: 'preventive-detention', title: 'Authorise preventive detention during security emergencies', effect: -25 },
    ],
  },
  {
    axis: 'rel_sec', label: 'Religion and the state',
    policies: [
      { id: 'faith-neutral-ceremonies', title: 'Make official ceremonies religiously neutral', effect: 15 },
      { id: 'secular-curriculum', title: 'Keep public school teaching secular', effect: 25 },
      { id: 'faith-school-funding', title: 'Extend public funding for faith schools', effect: -15 },
      { id: 'official-religion', title: 'Give the majority religion formal recognition in public institutions', effect: -25 },
    ],
  },
];

const policiesById = new Map(CAMPAIGN_POLICY_ISSUES.flatMap(({ axis, policies }) =>
  policies.map(policy => [policy.id, { ...policy, axis }] as const)));

export function getCampaignPolicy(id: unknown) {
  return typeof id === 'string' ? policiesById.get(id) : undefined;
}

export function canQueueCampaignPolicy(state: GameState): boolean {
  return state.phase === 'campaign' && state.currentPoll > 0 && state.currentPoll < getElectionWeek(state)
    && state.candidates.some(party => party.is_player) && !state.pendingPolicyId && !state.policyCooldown;
}

export function tickPolicyCooldown(remaining = 0): number {
  return Math.max(0, remaining - 1);
}
