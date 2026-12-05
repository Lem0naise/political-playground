import { campaignWeekAt } from '@/lib/campaignCalendar';
import { useCallback, useRef, useState } from 'react';
import { CAMPAIGN_SAVED, writeCampaign } from '@/lib/campaignSaves';
import { captureSave, type SaveGame } from '@/lib/saveManager';
import type { GameState } from '@/types/game';

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'failed' | 'conflict';

interface SaveSession {
  id: string;
  revision: number;
  writing: boolean;
  conflict: boolean;
  pending?: SaveGame;
  savedElectorate?: GameState['votingData'];
}

export function useCampaignAutosave() {
  const session = useRef<SaveSession | null>(null);
  const writes = useRef(new Set<Promise<void>>());
  const [status, setStatus] = useState<AutosaveStatus>('idle');

  const attach = useCallback((id: string, revision: number) => {
    session.current = { id, revision, writing: false, conflict: false };
    setStatus(revision ? 'saved' : 'idle');
  }, []);

  const detach = useCallback(() => {
    session.current = null;
    setStatus('idle');
  }, []);

  const flush = useCallback(async () => {
    await Promise.all(writes.current);
  }, []);

  const checkpoint = useCallback((state: GameState) => {
    try {
      if (!session.current) attach(crypto.randomUUID(), 0);
      const current = session.current!;
      if (current.conflict) return;
      // Polls replace voter memory and work on copies of the previous game state.
      current.pending = captureSave(state);
      setStatus('saving');
      if (current.writing) return;
      current.writing = true;

      const write = (async () => {
        const report = (next: AutosaveStatus) => {
          if (session.current === current) setStatus(next);
        };
        while (current.pending) {
          const snapshot = current.pending;
          current.pending = undefined;
          const { gameState } = snapshot;
          try {
            const saved = await writeCampaign({
              id: current.id, revision: current.revision + 1,
              country: gameState.country, party: gameState.playerCandidate?.party ?? '',
                week: gameState.currentPoll, campaignWeek: campaignWeekAt(gameState.completedCampaignWeeks, Math.max(1, gameState.currentPoll)),
              phase: gameState.phase, savedAt: Date.now(),
            }, snapshot, current.savedElectorate !== gameState.votingData);
            if (!saved) {
              current.conflict = true;
              current.pending = undefined;
              report('conflict');
              break;
            }
            current.revision++;
            current.savedElectorate = gameState.votingData;
            window.dispatchEvent(new Event(CAMPAIGN_SAVED));
            if (!current.pending) report('saved');
          } catch {
            if (!current.pending) report('failed');
          }
        }
        current.writing = false;
      })();
      writes.current.add(write);
      void write.finally(() => writes.current.delete(write));
    } catch {
      setStatus('failed');
    }
  }, [attach]);

  const getCampaignId = useCallback(() => session.current?.id, []);
  return { status, attach, detach, checkpoint, flush, getCampaignId };
}
