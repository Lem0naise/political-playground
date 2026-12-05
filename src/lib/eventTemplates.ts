import { Event } from '@/types/game';
import { selectCampaignPlace } from '@/lib/places';

export interface EventVariables {
  generic: Record<string, string[]>;
  countrySpecific: Record<string, Record<string, string[]>>;
}

/**
 * Picks a random element from an array
 */
function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Resolves a single variable key to a concrete value
 * Prefers country-specific variables (60% chance) if available, otherwise uses generic
 */
export function resolveVariable(
  key: string,
  variables: EventVariables,
  country: string
): string {
  const countryVars = variables.countrySpecific?.[country];
  const hasCountrySpecific = countryVars && countryVars[key] && countryVars[key].length > 0;
  const hasGeneric = variables.generic?.[key] && variables.generic[key].length > 0;

  // 60% chance to use country-specific if available
  if (hasCountrySpecific && Math.random() < 0.6) {
    return pickRandom(countryVars[key]);
  }

  // Fallback to country-specific if no generic, or use generic
  if (hasCountrySpecific && !hasGeneric) {
    return pickRandom(countryVars[key]);
  }

  if (hasGeneric) {
    return pickRandom(variables.generic[key]);
  }

  // If neither exists, return placeholder
  return `{${key}}`;
}

/**
 * Resolves a variable with a strict preference for the country-specific list.
 *
 * Stories freeze their cast once (one city, one company) and then refer to it for
 * weeks, so a generic "Industrial Towns" landing in a Czech story reads as a bug.
 * Story variables therefore take the country list whenever it exists.
 */
export function resolveCountryVariable(
  key: string,
  variables: EventVariables,
  country: string
): string {
  const countryVars = variables.countrySpecific?.[country]?.[key];
  if (countryVars && countryVars.length > 0) {
    return pickRandom(countryVars);
  }
  const generic = variables.generic?.[key];
  if (generic && generic.length > 0) {
    return pickRandom(generic);
  }
  return `{${key}}`;
}

/**
 * Resolves each variable once so the same place, outlet or party is used throughout an event.
 */
export function instantiateEvent(
  event: Event,
  variables: EventVariables | null,
  country: string,
  runtimeVariables: Record<string, string> = {}
): Event {
  const resolved = new Map(Object.entries(runtimeVariables));
  const fields = [event.title, event.description, ...event.choices.flatMap(choice =>
    [choice.text, choice.governmentText, choice.oppositionText, choice.challengerText])];
  const hasCity = fields.some(field => field?.includes('{city}'));
  if (hasCity) {
    const place = selectCampaignPlace(country, { cities: variables?.countrySpecific?.[country]?.city,
      city: resolved.get('city'), region: resolved.get('region'), paired: fields.some(field => field?.includes('{region}')) });
    if (place && !resolved.has('city')) resolved.set('city', place.city);
    if (place?.region && !resolved.has('region')) resolved.set('region', place.region);
  }
  const substitute = (text: string) => text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const existing = resolved.get(key);
    if (existing !== undefined) return existing;
    if (!variables) return match;
    const value = key === 'city' || key === 'region' || key === 'newspaper'
      ? resolveCountryVariable(key, variables, country)
      : resolveVariable(key, variables, country);
    resolved.set(key, value);
    return value;
  });

  return {
    ...event,
    title: substitute(event.title),
    description: substitute(event.description),
    choices: event.choices.map(choice => ({
      ...choice,
      text: substitute(choice.text),
      governmentText: choice.governmentText ? substitute(choice.governmentText) : undefined,
      oppositionText: choice.oppositionText ? substitute(choice.oppositionText) : undefined,
      challengerText: choice.challengerText ? substitute(choice.challengerText) : undefined,
    }))
  };
}

/**
 * Loads event variables from a JSON file
 */
export async function loadEventVariables(path: string = '/data/event_variables.json'): Promise<EventVariables> {
  try {
    const response = await fetch(path);
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Failed to load event variables:', error);
    return {
      generic: {},
      countrySpecific: {}
    };
  }
}
