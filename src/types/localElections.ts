export interface LocalNominee {
  id: string;
  name: string;
  party: string;
  colour: string;
  partyId?: number;
}

export type LocalTactic = 'local' | 'visit';

export type LocalCommand =
  | { type: 'nominate' }
  | { type: 'endorse'; nomineeId: string }
  | { type: 'tactic'; tactic: LocalTactic };

export interface LocalRace {
  cityId: string;
  startWeek: number;
  /** The entry week if the opening window was paused by a national election. */
  entryWeek?: number;
  voteWeek: number;
  nominees: LocalNominee[];
  opening: Record<string, number>;
  playerNomineeId?: string;
  entry?: { type: 'nominate' } | { type: 'endorse'; nomineeId: string };
  tactic?: LocalTactic;
}

export interface LocalResult {
  cityId: string;
  week: number;
  turnout: number;
  standings: { nominee: LocalNominee; share: number }[];
}

export interface LocalElectionsState {
  seed: number;
  nextRaceWeek: number;
  mayors: Record<string, LocalNominee>;
  history: LocalResult[];
  race?: LocalRace;
}
