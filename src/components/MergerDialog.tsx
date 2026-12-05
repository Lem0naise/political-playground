import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useGame } from '@/contexts/GameContext';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { campaignDate } from '@/lib/campaignCalendar';
import { CAMPAIGN_POLICY_ISSUES } from '@/lib/campaignPolicies';
import { getIdeologyDescriptors, getIdeologyProfile } from '@/lib/ideologyProfiler';
import { formatCabinetPosition, getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { campaignMergerNameSuggestions, mergerNameError, mergerOfferParties, mergerPartners, mergerTerms } from '@/lib/playerPartyPolitics';
import { VALUES } from '@/types/game';
import MergerNameSuggestions from './MergerNameSuggestions';

function CampaignMergerSuggestions({ generate, onSelect }: { generate: () => string[]; onSelect: (name: string) => void }) {
  const [suggestions, setSuggestions] = useState(generate);
  return <MergerNameSuggestions suggestions={suggestions} onSelect={onSelect} onRefresh={() => setSuggestions(generate())} />;
}

export default function MergerDialog({ onClose }: { onClose: () => void }) {
  const { state, actions } = useGame();
  const [selected, setSelected] = useState<number>();
  const [draftName, setDraftName] = useState<string>();
  const dialog = useDialogBehavior(onClose);
  const offer = state.playerPartyPolitics?.merger;
  const partners = offer ? [] : mergerPartners(state);
  const player = state.playerCandidate;
  const partner = offer ? mergerOfferParties(state, offer)?.partner
    : partners.find(entry => entry.partner.id === selected)?.partner;
  const terms = offer ?? (player && partner ? mergerTerms(state, player, partner) : undefined);
  const incoming = offer?.stage === 'offered';
  const canChooseName = incoming || !offer;
  const name = draftName ?? player?.party ?? '';
  const nameError = canChooseName && player ? mergerNameError(state, player, name) : undefined;
  const lead = state.incumbentGovernment?.[0];
  const deputy = state.incumbentCabinet?.['Deputy Prime Minister']?.[0];
  const deputyTitle = formatCabinetPosition('Deputy Prime Minister', getHeadOfGovernmentTitle(state.countryData));
  const inGovernment = !!player && state.incumbentGovernment?.includes(player.party);
  const deputyLeaves = !!player && lead === player.party && deputy === partner?.party;
  const deputyChanges = !!player && lead !== player.party && deputy === partner?.party;
  const originalDescriptors = player && getIdeologyDescriptors(player.vals);
  const proposedDescriptors = terms && getIdeologyDescriptors(terms.platform);
  const changes = CAMPAIGN_POLICY_ISSUES.flatMap(({ axis, label }) => {
    const before = originalDescriptors && originalDescriptors.find(entry => entry.key === axis)?.desc;
    const after = proposedDescriptors && proposedDescriptors.find(entry => entry.key === axis)?.desc;
    const index = VALUES.indexOf(axis);
    return before && after && before !== after && player && terms
      ? [{ label, before, after, difference: Math.abs(terms.platform[index] - player.vals[index]) }] : [];
  }).sort((a, b) => b.difference - a.difference).slice(0, 4);

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-3" onClick={onClose}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="merger-dialog-title"
        onClick={event => event.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-lg overflow-auto rounded-xl border border-slate-600 bg-slate-900 p-4 text-white sm:p-6">
        <h2 id="merger-dialog-title" className="text-xl font-bold">{incoming ? 'Review merger offer' : offer ? 'Merger talks' : 'Explore a merger'}</h2>
        {!offer && partners.length > 0 && (
          <label className="mt-4 block text-sm font-semibold">
            Partner
            <select value={selected ?? ''} onChange={event => { setSelected(Number(event.target.value)); setDraftName(undefined); }}
              className="mt-1 block w-full rounded border border-slate-600 bg-slate-800 p-2">
              <option value="" disabled>Select a party</option>
              {partners.map(({ partner }) => <option key={partner.id} value={partner.id}>{partner.party}</option>)}
            </select>
          </label>
        )}
        {!offer && !partners.length && <p className="mt-3 text-sm text-slate-300">No parties are available for merger talks this week.</p>}
        {terms && player && partner && (
          <div className="mt-4 space-y-2 rounded-lg border border-slate-600 bg-slate-800 p-3 text-sm text-slate-200">
            {!canChooseName && <h3 className="text-base font-semibold text-white">{terms.name}</h3>}
            <p>{player.party} and {partner.party} would stand as one party under {player.name}.</p>
            <div>{getIdeologyProfile(terms.platform, 'inline')}</div>
            {changes.length > 0 && (
              <ul className="space-y-1 text-slate-300">
                {changes.map(({ label, before, after }) =>
                  <li key={label}>{label} <span className="ml-1">{before} → {after}</span></li>)}
              </ul>
            )}
            {inGovernment && (
              <p className="border-t border-slate-600 pt-2">
                The combined party keeps both parties’ ministries. {deputyLeaves
                  ? `The ${deputyTitle} post becomes vacant.`
                  : deputyChanges ? `${player.name} becomes ${deputyTitle}.`
                  : `The ${getHeadOfGovernmentTitle(state.countryData)} stays in office.`}
              </p>
            )}
          </div>
        )}
        {canChooseName && terms && player && partner && (
          <div className="mt-4">
            <label className="block text-sm font-semibold">
              Merged party name
              <input value={name} onChange={event => setDraftName(event.target.value)}
                aria-invalid={!!nameError} aria-describedby={nameError ? 'merger-name-error' : undefined}
                className="setup-input mt-1 block" />
            </label>
            {nameError && <p id="merger-name-error" className="mt-1 text-sm text-amber-300">{nameError}</p>}
            <button type="button" className="setup-secondary mt-3 text-sm" onClick={() => setDraftName(player.party)}>
              Keep {player.party}
            </button>
            <CampaignMergerSuggestions key={partner.id} onSelect={setDraftName}
              generate={() => campaignMergerNameSuggestions(state, player, partner, terms.platform)} />
          </div>
        )}
        {offer && !partner && <p className="mt-3 text-sm text-slate-300">The proposed partner is no longer available.</p>}
        <p className="mt-3 text-sm text-slate-300">
          {incoming ? `Offer open until ${campaignDate(offer.expires)}.`
            : offer?.stage === 'agreed' ? 'The parties will merge at the next poll.'
            : offer ? null
            : partners.length > 0 ? null : null}
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="campaign-secondary" onClick={onClose}>Close</button>
          {offer && (incoming || offer.stage === 'requested') && (
            <button type="button" className="campaign-secondary" onClick={() => {
              actions.negotiateMerger({ type: incoming ? 'decline' : 'withdraw', partnerId: offer.partnerId, week: offer.week });
              onClose();
            }}>{incoming ? 'Decline' : 'Withdraw proposal'}</button>
          )}
          {canChooseName && partner && terms && (
            <button type="button" disabled={!!nameError}
              className="rounded-md bg-yellow-300 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-yellow-200 disabled:opacity-50"
              onClick={() => {
                if (actions.negotiateMerger(incoming
                  ? { type: 'accept', partnerId: offer.partnerId, week: offer.week, name }
                  : { type: 'propose', partnerId: partner.id, name })) onClose();
              }}>{incoming ? 'Accept merger' : 'Propose merger'}</button>
          )}
        </div>
      </section>
    </div>, document.body,
  );
}
