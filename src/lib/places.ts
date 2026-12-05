import placeData from '@/data/places.json';
import type { PlaceTag } from '@/types/game';

interface Place {
  id: string;
  city: string;
  region?: string;
  tags: readonly string[];
  blocs?: readonly string[];
}

const places: Record<string, readonly Place[]> = placeData;

export const placesIn = (country: string): readonly Place[] => places[country] ?? [];

export function pickLaunchPlace(country: string, blocId: string) {
  const candidates = placesIn(country).filter(place => place.blocs?.includes(blocId));
  if (!candidates.length || Math.random() >= 0.2) return;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function selectCampaignPlace(
  country: string, options: {
    cities?: readonly string[];
    city?: string;
    region?: string;
    paired?: boolean;
    tag?: PlaceTag;
    recent?: readonly string[];
  },
) {
  const curated = placesIn(country);
  const source: readonly (Pick<Place, 'city' | 'region'> & Partial<Pick<Place, 'tags'>>)[] = options.tag || options.paired || options.region
    ? curated
    : [...new Map([...(options.cities ?? []).map(city => [city, { city } as Pick<Place, 'city' | 'region'>] as const),
      ...curated.map(place => [place.city, place] as const)]).values()];
  const eligible = source.filter(place => (!options.city || place.city === options.city)
    && (!options.region || place.region === options.region)
    && (!options.paired || place.region || options.region)
    && (!options.tag || place.tags?.includes(options.tag)));
  const weights = eligible.map(place => (options.recent?.includes(place.city) ? 0.2 : 1)
    * (place.city === options.cities?.[0] ? 0.55 : 1));
  let roll = Math.random() * weights.reduce((sum, value) => sum + value, 0);
  return eligible.find((_, index) => (roll -= weights[index]) < 0);
}
