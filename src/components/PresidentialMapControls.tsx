import type { AtlasColorMode } from '@/lib/resultsAtlas';

export interface PresidentialMapPartyOption {
  key: string;
  label: string;
  colour: string;
}

interface PresidentialMapControlsProps {
  mode: AtlasColorMode;
  onModeChange: (mode: AtlasColorMode) => void;
  parties: PresidentialMapPartyOption[];
  partyKey: string | null;
  onPartyKeyChange: (key: string) => void;
}

const MODES: Array<{ id: AtlasColorMode; label: string }> = [
  { id: 'winner', label: 'Winner' },
  { id: 'share', label: 'Party share' },
  { id: 'lead', label: 'Lead' },
];

/** Shared colour-mode controls for live and election-night presidential maps. */
export default function PresidentialMapControls({
  mode,
  onModeChange,
  parties,
  partyKey,
  onPartyKeyChange,
}: PresidentialMapControlsProps) {
  return (
    <>
      <div className="desk-stage-toolbar">
        <div className="desk-stage-mode-group" role="group" aria-label="Map coloring">
          {MODES.map(item => (
            <button
              key={item.id}
              type="button"
              className="desk-stage-chip"
              aria-pressed={mode === item.id}
              onClick={() => onModeChange(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
      {mode === 'share' && parties.length > 0 && (
        <div className="desk-stage-parties" role="group" aria-label="Party for vote share map">
          {parties.map(party => (
            <button
              key={party.key}
              type="button"
              className="desk-stage-party-chip"
              aria-pressed={partyKey === party.key}
              onClick={() => onPartyKeyChange(party.key)}
            >
              <span className="desk-stage-swatch" style={{ backgroundColor: party.colour }} aria-hidden="true" />
              <span>{party.label}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
