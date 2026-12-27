import { getCountryDistricts } from '@/lib/districts';

/**
 * Setup and campaign-launch work scales with the synthetic electorate and with
 * district projection work. Small countries finish inside a frame, so showing a
 * full-screen overlay for them would only flash; larger ones visibly block the
 * main thread and get the busy overlay before the synchronous work starts.
 */
export const HEAVY_SETUP_VOTERS = 20_000;
export const HEAVY_SETUP_DISTRICTS = 150;

export interface WorkloadInput {
  pop?: number;
  districtCount?: number;
}

export function countryWorkload(country: string, pop?: number): WorkloadInput {
  const districtCount = getCountryDistricts(country)?.districts.length ?? 0;
  return { pop: Math.max(0, pop ?? 0), districtCount };
}

export function isHeavySetupWork(country: string, pop?: number): boolean {
  const workload = countryWorkload(country, pop);
  return (workload.pop ?? 0) >= HEAVY_SETUP_VOTERS || (workload.districtCount ?? 0) >= HEAVY_SETUP_DISTRICTS;
}
