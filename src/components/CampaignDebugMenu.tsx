import { useState } from 'react';
import { useGame, type CampaignDebugCommand } from '@/contexts/GameContext';
import { CAMPAIGN_POLICY_ISSUES } from '@/lib/campaignPolicies';
import { getIdeologyDescriptors } from '@/lib/ideologyProfiler';
import { getGovernmentParties } from '@/lib/roleEngine';
import { canCallSnapElection, getElectionWeek } from '@/lib/snapElection';
import { partyPoliticsDiagnostics } from '@/lib/playerPartyPolitics';
import { VALUES, type PoliticalValueKey } from '@/types/game';
import '../app/campaign-desk.css';

const field = 'desk-debug-field';

export default function CampaignDebugMenu() {
  const { state, actions } = useGame();
  const [partyId, setPartyId] = useState(state.playerCandidate?.id);
  const [partnerId, setPartnerId] = useState<number>();
  const [axis, setAxis] = useState<PoliticalValueKey>('soc_cap');
  const [direction, setDirection] = useState<-1 | 1>(-1);
  const [approval, setApproval] = useState('25');
  const [message, setMessage] = useState('');
  const party = state.candidates.find(candidate => candidate.id === partyId) ?? state.playerCandidate;
  const government = getGovernmentParties(state);
  const ready = state.currentPoll > 0 && !state.pendingPlayerEvent;
  const canFracture = ready && !!party && state.currentPoll + 1 < getElectionWeek(state);
  const politicsBusy = !!(state.playerPartyPolitics?.dispute || state.playerPartyPolitics?.merger);
  const partner = state.candidates.find(candidate => candidate.id === partnerId && candidate !== party);
  const { splits, pairs } = partyPoliticsDiagnostics(state);
  const label = (sign: number) => getIdeologyDescriptors(VALUES.map(key => key === axis ? sign * 100 : 0))
    .find(entry => entry.key === axis)?.desc ?? String(sign);

  function run(command: CampaignDebugCommand) {
    setMessage(actions.debug?.(command)
      ? command.type === 'fracture' && party?.is_player ? 'Faction decision opened on the campaign desk.' : 'Applied.'
      : 'Unavailable in the current campaign state.');
  }

  return (
    <details className="desk-debug">
      <summary className="desk-debug-summary">Campaign debug</summary>
      <p className="desk-debug-note">Changes affect this campaign and its autosave. Your party gets a faction decision. AI splits and forced mergers advance one poll.</p>
      {!ready && <p className="desk-debug-note">Launch the campaign or resolve the current decision to use these controls.</p>}
      <div className="flex flex-wrap gap-2">
        <label className="desk-debug-label">Party <select className={field} value={party?.id ?? ''} onChange={event => setPartyId(Number(event.target.value))}>
          {state.candidates.map(candidate => <option key={candidate.id} value={candidate.id}>
            {candidate.party}{candidate.is_player ? ' (your party)' : ''}
          </option>)}
        </select></label>
        <label className="desk-debug-label">Issue <select className={field} value={axis} onChange={event => setAxis(event.target.value as PoliticalValueKey)}>
          {CAMPAIGN_POLICY_ISSUES.map(issue => <option key={issue.axis} value={issue.axis}>{issue.label}</option>)}
        </select></label>
        <label className="desk-debug-label">Rebel direction <select className={field} value={direction} onChange={event => setDirection(event.target.value === '1' ? 1 : -1)}>
          <option value={-1}>{label(-1)}</option><option value={1}>{label(1)}</option>
        </select></label>
      </div>
      <div className="my-2 flex flex-wrap gap-2">
        {[true, false].map(breakaway => (
          <button type="button" className="site-btn-action desk-debug-btn" key={String(breakaway)} disabled={!canFracture || (!!party?.is_player && (politicsBusy
              || state.currentPoll + (breakaway ? 1 : 2) >= getElectionWeek(state)))}
            onClick={() => party && run({ type: 'fracture', partyId: party.id, axis, direction, breakaway })}>
            {party?.is_player ? (breakaway ? 'Start breakaway dispute' : 'Start full-split dispute')
              : (breakaway ? 'Force breakaway' : 'Force full split')}
          </button>
        ))}
        <button type="button" className="site-btn-action desk-debug-btn" disabled={!ready || !government.length || !canCallSnapElection(state)}
          onClick={() => run({ type: 'snap' })}>Call snap election</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="desk-debug-label">Government approval <input className={field + ' w-16'} type="number" min="0" max="100" value={approval}
          onChange={event => setApproval(event.target.value)} /></label>
        <button type="button" className="site-btn-action desk-debug-btn" disabled={!ready || !government.length || !approval}
          onClick={() => run({ type: 'approval', value: Number(approval) })}>Set approval</button>
      </div>
      <div className="my-2 flex flex-wrap items-center gap-2">
        <label className="desk-debug-label">Merge selected party with <select className={field} value={partner?.id ?? ''}
          onChange={event => setPartnerId(Number(event.target.value))}>
          <option value="" disabled>Select a partner</option>
          {state.candidates.filter(candidate => candidate !== party).map(candidate =>
            <option key={candidate.id} value={candidate.id}>{candidate.party}</option>)}
        </select></label>
        <button type="button" className="site-btn-action desk-debug-btn"
          disabled={!canFracture || !partner || politicsBusy || state.candidates.length <= 2}
          onClick={() => party && partner && run({ type: 'merge', firstId: party.id, secondId: partner.id })}>
          Force merger
        </button>
      </div>
      <details className="desk-debug-group">
        <summary>Split risk</summary>
        <p className="desk-debug-note">Weekly odds before timing and roster checks. Player odds also require faction pressure.</p>
        <ol className="desk-debug-list">
          {splits.map(({ party, chance, pressure }) => <li key={party.id}>
            {party.party} · {(chance * 100).toFixed(3)}%
            {pressure !== undefined && (pressure ? ' · Faction pressure present' : ' · No faction pressure')}
          </li>)}
        </ol>
      </details>
      <details className="desk-debug-group">
        <summary>Closest merger pairs</summary>
        <ol className="desk-debug-list max-h-60 overflow-auto">
          {pairs.map(({ first, second, similarity, status }) => <li key={`${first.id}:${second.id}`}>
            {first.party} + {second.party} · {(similarity * 100).toFixed(1)}% ideology fit · {status}
          </li>)}
        </ol>
      </details>
      {message && <p role="status" className="desk-debug-status">{message}</p>}
    </details>
  );
}
