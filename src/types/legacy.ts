import type { ElectionMode } from './districts';
import type { PresidentialElectionState, VoterTransferEntry } from './game';

export interface ArchivedParty {
  id: number;
  party: string;
  leader: string;
  colour: string;
  votes: number;
  percentage: number;
  seats?: number;
  isPlayer: boolean;
  ideology?: number[];
}

export interface ArchivedElection {
  term: number;
  week: number; // campaign-wide
  country: string;
  mode: ElectionMode;
  early: boolean;
  scale: number;
  electorate: number;
  turnout: number; // percent
  parties: ArchivedParty[]; // presidential first round, otherwise final result
  totalSeats?: number;
  presidential?: PresidentialElectionState;
  holders?: Record<string, number>; // district id -> leading party id, ties omitted
  closest?: { name: string; margin: number; winner: string; runnerUp: string }[];
  regions?: { name: string; shares: Record<string, number> }[]; // party name -> percent
  transfers?: VoterTransferEntry[];
  blocs?: { name: string; percentages: Record<string, number> }[];
  mood?: number[];
  incumbents: string[];
}

export interface PoliticalEvent {
  week: number;
  term: number;
  kind: 'leadership' | 'foundation' | 'dissolution' | 'merger' | 'split' | 'breakaway' | 'collapse' | 'snap';
  title: string;
  before?: string[];
  after?: string[];
}
