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
      className="rounded-xl border border-yellow-500/45 bg-slate-950/45 p-4 sm:p-5"
      aria-labelledby="party-editor-heading"
      onSubmit={event => {
        event.preventDefault();
        if (valid) onSave();
      }}
    >
      <h3 id="party-editor-heading" className="text-xl font-bold text-slate-50">{editing ? 'Edit party' : 'Create your own party'}</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-200">
          Party name
          <input
            ref={name} value={party.party} onChange={event => onChange({ ...party, party: event.target.value })}
            className="setup-input mt-1 block" required
          />
        </label>
        <div>
          <label htmlFor="party-leader-name" className="text-sm font-medium text-slate-200">Leader name</label>
          <div className="mt-1 flex gap-2">
            <input
              id="party-leader-name" value={party.name} onChange={event => onChange({ ...party, name: event.target.value })}
              className="setup-input min-w-0" required
            />
            <button type="button" className="setup-secondary shrink-0 text-sm" onClick={onGenerateLeader}>Generate</button>
          </div>
        </div>
        <label className="flex items-center gap-3 text-sm font-medium text-slate-200">
          Party colour
          <input
            type="color" value={party.colour} onChange={event => onChange({ ...party, colour: event.target.value })}
            className="h-10 w-13 rounded border border-slate-600 bg-slate-900 p-1 focus-visible:outline-2 focus-visible:outline-yellow-300"
          />
        </label>
      </div>
      <div className="mt-4 space-y-2">
        <label htmlFor="party-platform" className="block text-sm font-medium text-slate-200">Ideology</label>
        <select
          id="party-platform" value={preset?.label ?? ''} className="setup-input max-w-xs"
          onChange={event => {
            const platform = PLATFORM_PRESETS.find(entry => entry.label === event.target.value);
            if (platform) onChange({ ...party, ...platform.values });
          }}
        >
          <option value="" disabled>Custom platform</option>
          {PLATFORM_PRESETS.map(entry => <option key={entry.label}>{entry.label}</option>)}
        </select>
        <div aria-live="polite">{getIdeologyProfile(VALUES.map(axis => party[axis]), 'inline')}</div>
      </div>
      <details className="mt-4 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200">
        <summary className="cursor-pointer rounded py-1 font-semibold focus-visible:outline-2 focus-visible:outline-yellow-300">Advanced options</summary>
        <p className="mt-2 text-slate-300">These positions help determine which voters are drawn to your party.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {VALUES.map(axis => (
            <label key={axis} className="flex flex-col gap-1">
              <span>{AXIS_LABELS[axis]} <span className="ml-1 tabular-nums text-yellow-200">{party[axis]}</span></span>
              <input
                type="range" min={-100} max={100} value={party[axis]} className="w-full accent-yellow-400"
                onChange={event => onChange({ ...party, [axis]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
        <label className="mt-4 flex cursor-pointer rounded-lg border border-slate-600 p-3 has-checked:border-yellow-400 has-checked:bg-yellow-400/10 has-focus-visible:outline-2 has-focus-visible:outline-yellow-300">
          <input
            type="checkbox" className="sr-only"
            checked={(party.nascent_penalty ?? 0) > 0}
            onChange={event => onChange({ ...party, nascent_penalty: event.target.checked ? 20000 : 0 })}
          />
          <span>Start with low support <span className="text-slate-400">· Voters take time to discover a new party.</span></span>
        </label>
      </details>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="setup-secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="setup-primary" disabled={!valid}>{editing ? 'Save changes' : 'Add party'}</button>
      </div>
    </form>
  );
}
