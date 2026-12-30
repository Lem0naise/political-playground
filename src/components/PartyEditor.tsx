import { useEffect, useRef } from 'react';
import { VALUES } from '@/types/game';
import { PLATFORM_PRESETS, type SetupParty } from '@/lib/setupParties';
import { getIdeologyProfile } from '@/lib/ideologyProfiler';
import { AXIS_LABELS } from '@/lib/axisLabels';
import type { PartyScopeOptions } from '@/lib/districts';

interface Props {
  party: SetupParty;
  editing: boolean;
  scopes?: PartyScopeOptions;
  onChange: (party: SetupParty) => void;
  onGenerateLeader: () => void;
  onSave: () => void;
  onCancel: () => void;
}

export default function PartyEditor({ party, editing, scopes, onChange, onGenerateLeader, onSave, onCancel }: Props) {
  const name = useRef<HTMLInputElement>(null);
  const valid = Boolean(party.party.trim() && party.name.trim());

  const preset = PLATFORM_PRESETS.find(entry => VALUES.every(axis => party[axis] === entry.values[axis]));
  const nations = scopes?.nations ?? [];
  const regions = scopes?.regions ?? [];
  const hasScopes = nations.length > 0 || regions.length > 0;
  const validPlaces = new Set([...nations, ...regions]);
  const activeScope = (party.scope ?? []).filter(place => validPlaces.has(place));
  const hasSelectedSubRegion = nations.length > 0 && activeScope.some(place => regions.includes(place));

  const toggleScopePlace = (place: string) => {
    const next = activeScope.includes(place)
      ? activeScope.filter(entry => entry !== place)
      : [...activeScope, place];
    onChange({ ...party, scope: next.length ? next : undefined });
  };

  const scopeSummary = !activeScope.length
    ? 'Nationwide'
    : activeScope.length === 1
      ? `${activeScope[0]} only`
      : `${activeScope.length} areas selected`;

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
      {hasScopes && (
        <fieldset className="setup-scope-field">
          <div className="setup-scope-head">
            <legend className="setup-field-label">Ballot scope</legend>
            <span className="setup-scope-summary">{scopeSummary}</span>
          </div>
          <div className={`setup-scope-chips${!nations.length && regions.length > 8 ? ' is-scrollable' : ''}`}>
            <button
              type="button"
              className="setup-scope-chip"
              aria-pressed={activeScope.length === 0}
              onClick={() => onChange({ ...party, scope: undefined })}
            >
              Nationwide
            </button>
            {(nations.length > 0 ? nations : regions).map(place => (
              <button
                key={place}
                type="button"
                className="setup-scope-chip"
                aria-pressed={activeScope.includes(place)}
                onClick={() => toggleScopePlace(place)}
              >
                {place}
              </button>
            ))}
          </div>
          {nations.length > 0 && regions.length > 0 && (
            <details className="setup-scope-more" open={hasSelectedSubRegion || undefined}>
              <summary>Specific regions ({regions.length})</summary>
              <div className={`setup-scope-chips${regions.length > 8 ? ' is-scrollable' : ''}`}>
                {regions.map(region => (
                  <button
                    key={region}
                    type="button"
                    className="setup-scope-chip"
                    aria-pressed={activeScope.includes(region)}
                    onClick={() => toggleScopePlace(region)}
                  >
                    {region}
                  </button>
                ))}
              </div>
            </details>
          )}
        </fieldset>
      )}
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
