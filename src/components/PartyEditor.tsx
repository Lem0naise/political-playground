import { useEffect, useRef } from 'react';
import { VALUES, type PoliticalValueKey } from '@/types/game';
import { PLATFORM_PRESETS, type SetupParty } from '@/lib/setupParties';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';

const AXIS_LABELS: Record<PoliticalValueKey, string> = {
  prog_cons: 'Progressive ↔ Conservative',
  nat_glob: 'Nationalist ↔ Globalist',
  env_eco: 'Environmental ↔ Pro-growth',
  soc_cap: 'Socialist ↔ Capitalist',
  pac_mil: 'Pacifist ↔ Militarist',
  auth_ana: 'Authoritarian ↔ Anarchist',
  rel_sec: 'Religious ↔ Secular',
};

interface Props {
  party: SetupParty;
  editing: boolean;
  onChange: (party: SetupParty) => void;
  onGenerateLeader: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export default function PartyEditor({ party, editing, onChange, onGenerateLeader, onSave, onCancel }: Props) {
  const name = useRef<HTMLInputElement>(null);
  const valid = Boolean(party.party.trim() && party.name.trim());

  const preset = PLATFORM_PRESETS.find(entry => VALUES.every(axis => party[axis] === entry.values[axis]));

  useEffect(() => {
    name.current?.focus();
  }, [party.draftId]);

  return (
    <form
      className="setup-editor"
      aria-labelledby="party-editor-heading"
      onSubmit={event => {
        event.preventDefault();
        if (valid) onSave();
      }}
    >
      <div className="setup-panel-head">
        <div className="min-w-0">
          <h3 id="party-editor-heading" className="setup-panel-title">{editing ? 'Edit party' : 'Create your own party'}</h3>
        </div>
      </div>
      <div className="setup-form-grid">
        <label className="setup-field">
          <span className="setup-field-label">Party name</span>
          <input
            ref={name} value={party.party} onChange={event => onChange({ ...party, party: event.target.value })}
            className="site-input" autoComplete="off" required
          />
        </label>
        <div className="setup-field">
          <label htmlFor="party-leader-name" className="setup-field-label">Leader name</label>
          <div className="setup-field-inline">
            <input
              id="party-leader-name" value={party.name} onChange={event => onChange({ ...party, name: event.target.value })}
              className="site-input min-w-0" autoComplete="off" required
            />
            <button type="button" className="site-btn-secondary shrink-0" onClick={onGenerateLeader}>Generate</button>
          </div>
        </div>
        <label className="setup-field">
          <span className="setup-field-label">Party colour</span>
          <span className="setup-colour-control">
            <input
              type="color" value={party.colour} onChange={event => onChange({ ...party, colour: event.target.value })}
              className="setup-colour-input"
            />
            <span className="setup-colour-hex" aria-hidden="true">{party.colour.toUpperCase()}</span>
          </span>
        </label>
        <label className="setup-field">
          <span className="setup-field-label">Ideology preset</span>
          <select
            id="party-platform" value={preset?.label ?? ''} className="site-input"
            onChange={event => {
              const platform = PLATFORM_PRESETS.find(entry => entry.label === event.target.value);
              if (platform) onChange({ ...party, ...platform.values });
            }}
          >
            <option value="" disabled>Custom platform</option>
            {PLATFORM_PRESETS.map(entry => <option key={entry.label}>{entry.label}</option>)}
          </select>
        </label>
      </div>
      <div className="setup-ideology-preview" aria-live="polite">
        {getIdeologyProfile(VALUES.map(axis => party[axis]), 'inline')}
      </div>
      <details className="setup-advanced">
        <summary>Fine-tune positions</summary>
        <div className="setup-slider-grid">
          {VALUES.map(axis => (
            <label key={axis} className="setup-slider-field">
              <span className="setup-slider-head">
                <span>{AXIS_LABELS[axis]}</span>
                <span className="setup-slider-value">{party[axis]}</span>
              </span>
              <input
                type="range" min={-100} max={100} value={party[axis]} className="setup-slider-input"
                onChange={event => onChange({ ...party, [axis]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
        <label className="setup-toggle">
          <input
            type="checkbox" className="setup-checkbox"
            checked={(party.nascent_penalty ?? 0) > 0}
            onChange={event => onChange({ ...party, nascent_penalty: event.target.checked ? 20000 : 0 })}
          />
          <span className="setup-toggle-text">
            <span className="setup-toggle-title">New party</span>
            <span className="setup-field-hint">Starts with lower support while voters discover it.</span>
          </span>
        </label>
      </details>
      <div className="setup-form-actions">
        <button type="button" className="site-btn-secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="site-btn-primary" disabled={!valid}>{editing ? 'Save changes' : 'Add party'}</button>
      </div>
    </form>
  );
}
