import { useMemo, useState } from 'react';
import { findMergeCandidates, generateMergedPartyNames, type MergeCandidate } from '@/lib/partyMerger';
import type { SetupParty } from '@/lib/setupParties';

type Suggestion = MergeCandidate<SetupParty>;

interface Props {
  parties: SetupParty[];
  onMerge: (pair: Suggestion, name: string, leader: SetupParty) => void;
  onClose: () => void;
}

function pairKey({ party1, party2 }: Suggestion) {
  return JSON.stringify([party1.draftId, party2.draftId].sort());
}

export default function PartyMerging({ parties, onMerge, onClose }: Props) {
  const [skipped, setSkipped] = useState(() => new Set<string>());
  const suggestions = useMemo(() => findMergeCandidates(parties), [parties]);
  const next = suggestions.find(pair => !skipped.has(pairKey(pair)));

  return (
    <section aria-labelledby="mergers-heading" className="rounded-xl border border-slate-600 bg-slate-950/45 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="mergers-heading" className="text-xl font-bold text-slate-50">Suggested mergers</h3>
        <button type="button" className="setup-secondary" onClick={onClose}>Done</button>
      </div>
      <p className="mt-1 text-sm text-slate-300">Combine parties with similar platforms into one party before the campaign begins.</p>
      {next ? (
        <MergeSuggestion
          key={pairKey(next)}
          pair={next}
          onMerge={(name, leader) => onMerge(next, name, leader)}
          onSkip={() => setSkipped(previous => new Set(previous).add(pairKey(next)))}
        />
      ) : (
        <p role="status" className="mt-4 text-sm text-slate-300">No more merger suggestions for this roster.</p>
      )}
    </section>
  );
}

function MergeSuggestion({ pair, onMerge, onSkip }: {
  pair: Suggestion;
  onMerge: (name: string, leader: SetupParty) => void;
  onSkip: () => void;
}) {
  const { party1, party2, similarityScore } = pair;
  const [suggestions, setSuggestions] = useState(() => generateMergedPartyNames(party1, party2));
  const [name, setName] = useState(suggestions[2] ?? party1.party);
  const [leaderId, setLeaderId] = useState(party1.draftId);

  return (
    <form className="mt-4 border-t border-slate-700 pt-4" onSubmit={event => {
      event.preventDefault();
      if (name.trim()) onMerge(name.trim(), leaderId === party1.draftId ? party1 : party2);
    }}>
      <p className="font-semibold text-slate-100">{party1.party} and {party2.party}</p>
      <p className="mt-1 text-sm text-yellow-200">{Math.round(similarityScore * 100)}% platform similarity</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-slate-200">
          Merged party name
          <input value={name} onChange={event => setName(event.target.value)} className="setup-input mt-1 block" required />
        </label>
        <label className="text-sm text-slate-200">
          Leader
          <select value={leaderId} onChange={event => setLeaderId(event.target.value)} className="setup-input mt-1 block">
            {[party1, party2].map(party => <option key={party.draftId} value={party.draftId}>{party.name} ({party.party})</option>)}
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[...suggestions.slice(2, 7), ...suggestions.slice(0, 2)].map(suggestion => (
          <button key={suggestion} type="button" className="setup-secondary text-sm" onClick={() => setName(suggestion)}>{suggestion}</button>
        ))}
        <button type="button" className="setup-secondary text-sm" onClick={() => setSuggestions(generateMergedPartyNames(party1, party2))}>
          More names
        </button>
      </div>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className="setup-secondary" onClick={onSkip}>Skip suggestion</button>
        <button type="submit" className="setup-primary" disabled={!name.trim()}>Merge parties</button>
      </div>
    </form>
  );
}
