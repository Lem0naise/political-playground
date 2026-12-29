import type { PoliticalValueKey } from '@/types/game';

export const AXIS_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'Progressive ↔ Conservative',
  nat_glob: 'Nationalist ↔ Globalist',
  env_eco: 'Environmental ↔ Pro-growth',
  soc_cap: 'Socialist ↔ Capitalist',
  pac_mil: 'Pacifist ↔ Militarist',
  auth_ana: 'Authoritarian ↔ Anarchist',
  rel_sec: 'Religious ↔ Secular',
};
