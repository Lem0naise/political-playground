import type { GameState } from '@/types/game';
import type { SaveGame } from '@/lib/saveManager';

const DATABASE = 'political-playground-saves';
const SUMMARIES = 'summaries';
const CHECKPOINTS = 'checkpoints';
const ELECTORATES = 'electorates';
export const CAMPAIGN_SAVED = 'political-playground-campaign-saved';

export function isCampaignPhase(phase: GameState['phase']) {
  return phase === 'campaign' || phase === 'results' || phase === 'coalition';
}

export interface CampaignSummary {
  id: string;
  revision: number;
  country: string;
  party: string;
  week: number;
  campaignWeek?: number;
  phase: GameState['phase'];
  savedAt: number;
}

interface CampaignCheckpoint {
  summary: CampaignSummary;
  save: SaveGame;
}

type StoredEngineState = Omit<SaveGame['engineState'], 'lastChoices' | 'initialChoices' | 'voterBlocIds' | 'voterBlocIntentions'
  | 'voterBlocOrigins' | 'voterAttachments' | 'openingStreaks'> & {
  lastChoices: Float64Array | null;
  initialChoices: Float64Array | null;
  voterBlocIds: Float64Array | null;
  voterBlocIntentions: Float64Array | null;
  voterBlocOrigins?: Float64Array | null;
  voterAttachments?: Float64Array | null;
  openingStreaks?: Float64Array | null;
};

interface StoredCheckpoint {
  summary: CampaignSummary;
  save: {
    version: string;
    gameState: Omit<GameState, 'votingData'>;
    engineState: StoredEngineState;
  };
  externalElectorate: true;
}

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 2);
    request.onupgradeneeded = ({ oldVersion }) => {
      if (oldVersion < 1) {
        request.result.createObjectStore(SUMMARIES, { keyPath: 'id' });
        request.result.createObjectStore(CHECKPOINTS);
      }
      request.result.createObjectStore(ELECTORATES);
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        database = undefined;
      };
      resolve(db);
    };
  }).catch(error => {
    database = undefined;
    throw error;
  });
  return database;
}

function readResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listCampaigns(): Promise<CampaignSummary[]> {
  const db = await openDatabase();
  const summaries: CampaignSummary[] = await readResult(db.transaction(SUMMARIES).objectStore(SUMMARIES).getAll());
  return summaries.sort((a, b) => b.savedAt - a.savedAt);
}

export async function readCampaign(id: string): Promise<CampaignCheckpoint | undefined> {
  const db = await openDatabase();
  // Read both records in the same transaction so they describe the same revision.
  const transaction = db.transaction([CHECKPOINTS, ELECTORATES]);
  const [record, electorate]: [CampaignCheckpoint | StoredCheckpoint | undefined, Float64Array[] | undefined] = await Promise.all([
    readResult(transaction.objectStore(CHECKPOINTS).get(id)),
    readResult(transaction.objectStore(ELECTORATES).get(id)),
  ]);
  if (!record || !('externalElectorate' in record)) return record;
  if (!electorate) throw new Error('Missing saved electorate');
  const { gameState, engineState, version } = record.save;
  const unpack = (values?: Float64Array | null) => values ? Array.from(values) : null;
  return { summary: record.summary, save: {
    version,
    gameState: { ...gameState, votingData: electorate.map(row => Array.from(row)) },
    engineState: {
      ...engineState,
      lastChoices: unpack(engineState.lastChoices),
      initialChoices: unpack(engineState.initialChoices),
      voterBlocIds: unpack(engineState.voterBlocIds),
      voterBlocIntentions: unpack(engineState.voterBlocIntentions),
      voterBlocOrigins: unpack(engineState.voterBlocOrigins),
      voterAttachments: unpack(engineState.voterAttachments),
      openingStreaks: unpack(engineState.openingStreaks),
    },
  } };
}

export async function deleteCampaign(id: string): Promise<void> {
  const db = await openDatabase();
  const stores = [SUMMARIES, CHECKPOINTS, ELECTORATES];
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(stores, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Campaign deletion was aborted'));
    for (const store of stores) transaction.objectStore(store).delete(id);
  });
  window.dispatchEvent(new Event(CAMPAIGN_SAVED));
}

/** Compare and write in one transaction so two tabs cannot both advance the same checkpoint. */
export async function writeCampaign(summary: CampaignSummary, save: SaveGame, writeElectorate: boolean): Promise<boolean> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([SUMMARIES, CHECKPOINTS, ELECTORATES], 'readwrite');
    const summaries = transaction.objectStore(SUMMARIES);
    const request = summaries.get(summary.id);
    let accepted = false;
    request.onsuccess = () => {
      const current: CampaignSummary | undefined = request.result;
      if ((current?.revision ?? 0) !== summary.revision - 1) return;
      const { votingData, ...gameState } = save.gameState;
      const engine = save.engineState;
      const pack = (values?: number[] | null) => values ? Float64Array.from(values) : null;
      const record: StoredCheckpoint = { summary, externalElectorate: true, save: {
        version: save.version, gameState,
        engineState: {
          ...engine,
          lastChoices: pack(engine.lastChoices),
          initialChoices: pack(engine.initialChoices),
          voterBlocIds: pack(engine.voterBlocIds),
          voterBlocIntentions: pack(engine.voterBlocIntentions),
          voterBlocOrigins: pack(engine.voterBlocOrigins),
          voterAttachments: pack(engine.voterAttachments),
          openingStreaks: pack(engine.openingStreaks),
        },
      } };
      if (writeElectorate) transaction.objectStore(ELECTORATES).put(votingData.map(row => Float64Array.from(row)), summary.id);
      summaries.put(summary);
      transaction.objectStore(CHECKPOINTS).put(record, summary.id);
      accepted = true;
    };
    transaction.oncomplete = () => resolve(accepted);
    transaction.onabort = () => reject(transaction.error);
  });
}
