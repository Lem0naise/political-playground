import { getEngineState } from '@/lib/gameEngine';
import type { VoterBloc } from '@/types/game';

/**
 * Current voter-bloc composition of each local district, computed from the
 * live simulated electorate rather than the curated district.blocs baseline.
 * Returns undefined until both voters and live capacity/district assignments
 * exist, in which case callers fall back to the curated baseline.
 */
export function liveDistrictBlocShares(
  blocs: readonly VoterBloc[] | undefined,
): Record<string, Record<string, number>> | undefined {
  if (!blocs?.length) return undefined;
  const engine = getEngineState();
  const districts = engine.voterDistricts;
  const membership = engine.voterBlocIds;
  if (!districts?.length || !membership?.length || membership.length !== districts.length) return undefined;

  const counts = new Map<string, { total: number; unaffiliated: number; blocs: Float64Array }>();
  for (let voter = 0; voter < districts.length; voter++) {
    const districtId = districts[voter];
    if (!districtId) continue;
    let entry = counts.get(districtId);
    if (!entry) {
      entry = { total: 0, unaffiliated: 0, blocs: new Float64Array(blocs.length) };
      counts.set(districtId, entry);
    }
    entry.total++;
    const blocIndex = membership[voter];
    if (blocIndex >= 0 && blocIndex < blocs.length) entry.blocs[blocIndex]++;
    else entry.unaffiliated++;
  }

  const sharesByDistrict: Record<string, Record<string, number>> = {};
  for (const [districtId, entry] of counts) {
    if (entry.total <= 0) continue;
    const profile: Record<string, number> = {};
    blocs.forEach((bloc, index) => {
      const share = entry.blocs[index] / entry.total;
      if (share > 0) profile[bloc.id] = share;
    });
    if (entry.unaffiliated > 0) profile.unaffiliated = entry.unaffiliated / entry.total;
    sharesByDistrict[districtId] = profile;
  }
  return Object.keys(sharesByDistrict).length ? sharesByDistrict : undefined;
}
