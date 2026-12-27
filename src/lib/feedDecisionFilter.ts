import type { Event, NewsItem, PendingEventContext } from '@/types/game';

/** Normalize a headline for exact duplicate matching without fuzzy suppression. */
export function normalizeDecisionHeadline(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/g, '')
    .trim();
}

/**
 * True when a feed item is the active decision's own headline rather than
 * secondary coverage of the same story. Deck events create an `event-<title>`
 * feed item; story climaxes can print the same headline as a story beat. Exact
 * normalized-title equality keeps other outlets' distinct angles intact.
 */
export function isActiveDecisionHeadline(
  item: NewsItem,
  event: Event | null | undefined,
  context?: PendingEventContext | null,
): boolean {
  if (!event) return false;
  const title = normalizeDecisionHeadline(event.title);
  if (!title) return false;
  const itemText = normalizeDecisionHeadline(item.text);
  if (itemText === title) return true;
  // Explicit event coverage id (used by buildEventCoverage) for the same title,
  // even if punctuation/casing differs between the card and feed copy.
  if (item.id.startsWith('event-') && normalizeDecisionHeadline(item.id.slice(6)) === title) return true;
  // Story climax headlines are tied to their running story.
  if (context?.source === 'story' && context.storyId && item.storyId === context.storyId
    && item.category === 'story' && itemText === title) return true;
  return false;
}

/**
 * Presentation-only filter for the weekly edition. Returns a new array and
 * never mutates `state.politicalNews`; when the active decision duplicates a
 * feed item, the next secondary item naturally becomes the lead. The caller
 * still slices to `MAX_FEED_ITEMS`, so the cap is respected.
 */
export function filterDecisionHeadline(
  items: readonly NewsItem[],
  event: Event | null | undefined,
  context?: PendingEventContext | null,
): NewsItem[] {
  if (!event) return [...items];
  return items.filter(item => !isActiveDecisionHeadline(item, event, context));
}
