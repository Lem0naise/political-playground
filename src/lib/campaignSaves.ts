import type { GameState } from '@/types/game';
import type { SaveGame } from '@/lib/saveManager';

const DATABASE = 'political-playground-saves';
const SUMMARIES = 'summaries';
const CHECKPOINTS = 'checkpoints';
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
  phase: GameState['phase'];
  savedAt: number;
}

interface CampaignCheckpoint {
  summary: CampaignSummary;
  save: SaveGame;
}

let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SUMMARIES, { keyPath: 'id' });
      request.result.createObjectStore(CHECKPOINTS);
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
  return readResult(db.transaction(CHECKPOINTS).objectStore(CHECKPOINTS).get(id));
}

/** Compare and write in one transaction so two tabs cannot both advance the same checkpoint. */
export async function writeCampaign(summary: CampaignSummary, save: SaveGame): Promise<boolean> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([SUMMARIES, CHECKPOINTS], 'readwrite');
    const summaries = transaction.objectStore(SUMMARIES);
    const request = summaries.get(summary.id);
    let accepted = false;
    request.onsuccess = () => {
      const current: CampaignSummary | undefined = request.result;
      if ((current?.revision ?? 0) !== summary.revision - 1) return;
      summaries.put(summary);
      transaction.objectStore(CHECKPOINTS).put({ summary, save }, summary.id);
      accepted = true;
    };
    transaction.oncomplete = () => resolve(accepted);
    transaction.onabort = () => reject(transaction.error);
  });
}
