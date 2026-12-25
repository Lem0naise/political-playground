import { contrastWithPaperText, type AtlasModel } from '@/lib/resultsAtlas';

interface AtlasSeatBarProps {
  model: AtlasModel;
}

export default function AtlasSeatBar({ model }: AtlasSeatBarProps) {
  const { seatParties, totalSeats, majoritySeats } = model;

  const seatSwingText = (party: AtlasModel['seatParties'][number]) => {
    if (!model.previousElection) return '';
    if (party.isNewParty) return ' · New party';
    if (party.seatChange === undefined) return '';
    const change = party.seatChange;
    return change === 0 ? ' · no seat change' : ` · ${change > 0 ? '+' : '−'}${Math.abs(change)} vs last election`;
  };

  const ariaSummary = seatParties.length
    ? `Seats by party: ${seatParties.map(p => `${p.party} ${p.seats}${seatSwingText(p)}`).join(', ')}. ${majoritySeats} of ${totalSeats} seats for a majority.`
    : `No seats recorded yet. ${majoritySeats} of ${totalSeats} seats for a majority.`;

  return (
    <>
      <div className="atlas-seatbar" role="img" aria-label={ariaSummary}>
        {seatParties.map(party => {
          const pct = totalSeats > 0 ? (party.seats / totalSeats) * 100 : 0;
          const label = String(party.seats);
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
              title={`${party.party}: ${party.seats} ${party.seats === 1 ? 'seat' : 'seats'}${seatSwingText(party)}`}
            >
              {showLabel ? label : null}
            </span>
          );
        })}
        <span className="atlas-seat-tick" aria-hidden="true" />
      </div>
      <p className="atlas-majority">
        <strong>{majoritySeats}</strong> of {totalSeats} seats for a majority
      </p>
    </>
  );
}
