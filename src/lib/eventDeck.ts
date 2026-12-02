import { Event } from '@/types/game';

/**
 * Module-level cache for the 425 KB deck of generic events in
 * `public/data/events.json`.
 *
 * Deliberately NOT part of `GameState`: it would multiply save-file size and be
 * duplicated on every state update. The deck is loaded once on mount (see
 * `GameProvider`), and the reducer reads it synchronously through
 * `getEventDeck()`. Follows the same pattern as `gameEngine`'s voter memory:
 * module state exposed only through accessors.
 */

let deck: Event[] = [];
let status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';

export function getEventDeck(): Event[] {
  return deck;
}

export function getEventDeckStatus(): typeof status {
  return status;
}

export function setEventDeck(events: Event[]): void {
  deck = Array.isArray(events) ? events : [];
  status = deck.length > 0 ? 'ready' : 'error';
}

export function resetEventDeck(): void {
  deck = [];
  status = 'idle';
}

export async function loadEventDeck(path: string = '/data/events.json'): Promise<Event[]> {
  if (status === 'ready') return deck;
  status = 'loading';
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    setEventDeck(Array.isArray(data) ? data : []);
    return deck;
  } catch (error) {
    status = 'error';
    console.error('Failed to load the event deck:', error);
    return [];
  }
}
