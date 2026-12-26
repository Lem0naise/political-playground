import { contrastWithPaperText, type AtlasModel } from '@/lib/resultsAtlas';

interface AtlasSeatBarProps {
  model: AtlasModel;
  /** Live Declaration Night counts. Omit to render the settled final bar. */
  declaredCounts?: Record<string, number>;
  declaredTotal?: number;
  /** Override the live accessible summary for indirect/national-list counts. */
  liveAriaLabel?: string;
  /** `projected` is used by the live Campaign Desk (seats if an election were held today). */
  tense?: 'final' | 'projected';
}

export default function AtlasSeatBar({ model, declaredCounts, declaredTotal, liveAriaLabel, tense = 'final' }: AtlasSeatBarProps) {
  const { seatParties, totalSeats, majoritySeats } = model;
  const live = declaredCounts !== undefined && declaredTotal !== undefined;
  const projected = tense === 'projected';

  const seatSwingText = (party: AtlasModel['seatParties'][number]) => {
    if (!model.previousElection) return '';
    if (party.isNewParty) return ` · New party vs ${model.seatSwingLabel}`;
    if (party.seatChange === undefined) return '';
    const change = party.seatChange;
    return change === 0 ? ' · no seat change' : ` · ${change > 0 ? '+' : '−'}${Math.abs(change)} vs ${model.seatSwingLabel}`;
  };

  const settledAria = seatParties.length
    ? `${projected ? 'Projected seats if an election were held today' : 'Seats'} by party: ${seatParties.map(p => `${p.party} ${p.seats}${seatSwingText(p)}`).join(', ')}. ${majoritySeats} of ${totalSeats} seats for a majority.`
    : `No ${projected ? 'projected ' : ''}seats recorded yet. ${majoritySeats} of ${totalSeats} seats for a majority.`;
  const liveDeclared = live ? Math.max(0, Math.min(totalSeats, Math.round(declaredTotal ?? 0))) : totalSeats;
  const ariaSummary = live
    ? liveAriaLabel ?? `Declaring results: ${liveDeclared} of ${totalSeats} seats declared. ${majoritySeats} of ${totalSeats} seats for a majority.`
    : settledAria;

  const segments = live
    ? seatParties.flatMap(party => {
        const seats = Math.max(0, Math.round(declaredCounts?.[party.key] ?? 0));
        return seats > 0 ? [{ party, seats }] : [];
      })
    : seatParties.map(party => ({ party, seats: party.seats }));
  const remaining = live ? Math.max(0, totalSeats - liveDeclared) : 0;
  const remainingPct = totalSeats > 0 ? (remaining / totalSeats) * 100 : 0;

  return (
    <>
      <div className={`atlas-seatbar${live ? ' is-live' : ''}`} role="img" aria-label={ariaSummary}>
        {segments.map(({ party, seats }) => {
          const pct = totalSeats > 0 ? (seats / totalSeats) * 100 : 0;
          const label = String(seats);
          const contrast = contrastWithPaperText(party.colour);
          const showLabel = pct >= label.length * 1.7 + 2.6 && contrast.ratio >= 4.5;
          return (
            <span
              key={party.key}
              className="atlas-seat-seg"
              style={{
                width: `${pct}%`,
                backgroundColor: party.colour,
                color: contrast.color,
              }}
              title={
                live
                  ? `${party.party}: ${seats} ${seats === 1 ? 'seat' : 'seats'} declared`
                  : `${projected ? 'Projected: ' : ''}${party.party}: ${seats} ${seats === 1 ? 'seat' : 'seats'}${seatSwingText(party)}`
              }
            >
              {showLabel ? label : null}
            </span>
          );
        })}
        {live && remaining > 0 && (
          <span
            className="atlas-seat-rest"
            style={{ width: `${remainingPct}%` }}
            title={`${remaining} ${remaining === 1 ? 'seat' : 'seats'} awaiting declaration`}
          />
        )}
        <span className="atlas-seat-tick" aria-hidden="true" />
      </div>
      <p className="atlas-majority">
        {projected && <span className="atlas-seatbar-projected">Projected seats if an election were held today · </span>}
        <strong>{majoritySeats}</strong> of {totalSeats} seats for a majority
      </p>
    </>
  );
}
