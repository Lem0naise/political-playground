import { VERSION } from './version';

/**
 * Privacy-preserving, fire-and-forget gameplay analytics.
 *
 * The endpoint is optional: if `VITE_ANALYTICS_URL` is unset the module is a
 * no-op. Visitor IDs are random and stored in localStorage; session IDs live
 * in sessionStorage. No IP address, user agent, leader name, save file, or game
 * state is sent. DNT and the local opt-out flag stop analytics event submissions.
 */

const VISITOR_KEY = 'pp.analytics.visitor';
const SESSION_KEY = 'pp.analytics.session';
const OPT_OUT_KEY = 'pp.analytics.optout';
const ENDPOINT = (import.meta.env.VITE_ANALYTICS_URL ?? '').trim().replace(/\/+$/, '');

export const DISCORD_INVITE = 'https://discord.gg/Chjh4VhpEf';

export interface ActivitySummary {
  /** Election results recorded in the trailing 7 days. */
  elections?: number;
  /** Campaign starts by country key in the trailing 30 days. */
  countries?: Record<string, number>;
}

export async function getActivity(signal: AbortSignal): Promise<ActivitySummary | undefined> {
  if (!ENDPOINT) return;
  const response = await fetch(`${ENDPOINT}/v1/activity`, { signal, credentials: 'omit' });
  if (!response.ok) return;
  const body: unknown = await response.json();
  if (!body || typeof body !== 'object') return;
  const raw = body as Record<string, unknown>;
  const activity: ActivitySummary = {};
  if (typeof raw.elections === 'number' && Number.isSafeInteger(raw.elections) && raw.elections >= 0) {
    activity.elections = raw.elections;
  }
  if (Array.isArray(raw.countries)) {
    const countries: Record<string, number> = {};
    for (const entry of raw.countries) {
      if (!entry || typeof entry !== 'object') continue;
      const row = entry as Record<string, unknown>;
      if (typeof row.country === 'string' && row.country.trim()
        && typeof row.starts === 'number' && Number.isSafeInteger(row.starts) && row.starts > 0) {
        countries[row.country.trim().toUpperCase()] = row.starts;
      }
    }
    activity.countries = countries;
  }
  return activity.elections !== undefined || activity.countries !== undefined ? activity : undefined;
}

export async function getWeeklyElections(signal: AbortSignal): Promise<number | undefined> {
  return (await getActivity(signal))?.elections;
}

export async function getCountryPopularity(signal: AbortSignal): Promise<Record<string, number> | undefined> {
  return (await getActivity(signal))?.countries;
}

export type AnalyticsEventName =
  | 'campaign_launch'
  | 'campaign_start'
  | 'save_export'
  | 'save_import'
  | 'campaign_resume'
  | 'campaign_played'
  | 'save'
  | 'save_load'
  | 'term_start'
  | 'session_start'
  | 'election_result'
  | 'discord_click_home'
  | 'discord_click_results'
  | 'discord_click_footer';

export interface AnalyticsProperties {
  country?: string;
  party?: string;
  partyList?: string;
  week?: number;
  totalPolls?: number;
  phase?: string;
  customParty?: boolean;
  campaignId?: string;
  setupId?: string;
  term?: number;
  electionType?: 'scheduled' | 'snap';
}

function readStorage(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(storage: Storage | undefined, key: string, value: string) {
  try {
    storage?.setItem(key, value);
  } catch {
    // Private mode or a full quota; analytics must never break the game.
  }
}

export function newAnalyticsId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

function getVisitorId(): string {
  const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
  const existing = readStorage(storage, VISITOR_KEY);
  if (existing) return existing;
  const id = newAnalyticsId();
  writeStorage(storage, VISITOR_KEY, id);
  return id;
}

function getSessionId(): string {
  const storage = typeof window !== 'undefined' ? window.sessionStorage : undefined;
  const existing = readStorage(storage, SESSION_KEY);
  if (existing) return existing;
  const id = newAnalyticsId();
  writeStorage(storage, SESSION_KEY, id);
  return id;
}

export function analyticsBlockedByDnt(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { msDoNotTrack?: string };
  return nav.doNotTrack === '1' || nav.msDoNotTrack === '1';
}

export function analyticsOptedOut(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return readStorage(window.localStorage, OPT_OUT_KEY) === '1';
  } catch {
    return true;
  }
}

export function setAnalyticsOptedOut(optedOut: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (optedOut) {
      window.localStorage.setItem(OPT_OUT_KEY, '1');
    } else {
      window.localStorage.removeItem(OPT_OUT_KEY);
    }
  } catch {
    // Ignore storage failures.
  }
}

export function isAnalyticsConfigured(): boolean {
  return Boolean(ENDPOINT);
}

export function isAnalyticsEnabled(): boolean {
  return isAnalyticsConfigured() && !analyticsOptedOut() && !analyticsBlockedByDnt();
}

/** Send one gameplay event. Never throws and never blocks the caller. */
export function track(event: AnalyticsEventName, properties: AnalyticsProperties = {}) {
  if (!isAnalyticsEnabled()) return;

  try {
    const sessionId = getSessionId();
    const eventId = properties.campaignId && (
      event === 'campaign_played' ? [event, properties.campaignId, sessionId].join(':')
        : ['campaign_start', 'election_result', 'term_start'].includes(event) && properties.term
          ? [event, properties.campaignId, properties.term].join(':') : undefined
    );
    const payload = {
      v: 1,
      event,
      visitorId: getVisitorId(),
      sessionId,
      eventId,
      version: VERSION,
      ...properties,
    };
    void fetch(`${ENDPOINT}/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      credentials: 'omit',
      keepalive: true,
    }).catch(() => {
      // Analytics is best-effort; network failures are intentionally silent.
    });
  } catch {
    // Ignore serialization/storage errors.
  }
}
