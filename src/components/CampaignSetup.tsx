import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import MainMenu from '@/components/MainMenu';
import PartyEditor from '@/components/PartyEditor';
import PartyMerging from '@/components/PartyMerging';
import PartySelection from '@/components/PartySelection';
import PlayerSelection from '@/components/PlayerSelection';
import { useGame } from '@/contexts/GameContext';
import { useDialogBehavior } from '@/hooks/useDialogBehavior';
import { newAnalyticsId, track } from '@/lib/analytics';
import { generateLeaderName } from '@/lib/leaderNames';
import { ensureUniquePartyNames, mergeParties, type MergeCandidate } from '@/lib/partyMerger';
import { availableElectionModes, availablePartyScopes, getCountryDistricts } from '@/lib/districts';
import { countryDisplayName } from '@/lib/countryMetadata';
import { isHeavySetupWork } from '@/lib/setupWorkload';
import BusyOverlay from '@/components/BusyOverlay';
import type { LoadedSave } from '@/lib/saveManager';
import { PLATFORM_PRESETS, collectSetupParties, prepareCountry, setupPartyFromCandidate, type PartyCatalog, type RosterMode, type SetupParty } from '@/lib/setupParties';
import type { CampaignType, Country, GameState } from '@/types/game';
import type { ElectionMode } from '@/types/districts';
import '../app/setup.css';

type Tool = 'mix' | 'editor' | 'mergers';
type Step = 'country' | 'configure' | 'party';

interface RosterDraft {
  mode: RosterMode;
  parties: SetupParty[];
  lists: string[];
  selectedId: string | null;
  edited: boolean;
}

interface Confirmation {
  title: string;
  description: string;
  label: string;
  onConfirm: () => void | Promise<void>;
}

interface BusyStage {
  message: string;
  run: () => void;
}

interface BusyFeedback {
  country: string;
  message: string;
}

function nextPaint(): Promise<void> {
  return new Promise(resolve => {
    if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
      setTimeout(resolve, 0);
      return;
    }
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function rosterFromSave(state: GameState): RosterDraft {
  const mode = state.partyList === state.country ? 'country' : 'mix';
  return {
    mode,
    parties: state.candidates.map(setupPartyFromCandidate),
    lists: mode === 'country' && state.country ? [state.country] : [],
    selectedId: state.playerCandidate ? `saved-${state.playerCandidate.id}` : null,
    edited: state.candidates.length > 0,
  };
}

function useSetupData<T>(path: string, errorMessage: string) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((value: unknown) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a data object');
        if (!controller.signal.aborted) setData(value as T);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        console.error(`Could not load ${path}`, err);
        setError(errorMessage);
      });
    return () => controller.abort();
  }, [path, errorMessage, attempt]);

  return {
    data,
    error,
    retry: () => {
      setError(null);
      setAttempt(count => count + 1);
    },
  };
}

export default function CampaignSetup() {
  const { state, actions } = useGame();
  const [step, setStep] = useState<Step>(() => (state.phase === 'setup' ? (state.country ? 'configure' : 'country') : 'party'));
  const [country, setCountry] = useState(state.country);
  const [electoralMode, setElectoralMode] = useState<ElectionMode>(() => (
    state.campaignType === 'presidential'
      ? availableElectionModes(state.country)[0] ?? 'national-pr'
      : state.electoralSystem?.mode ?? 'national-pr'
  ));
  const [campaignType, setCampaignType] = useState<CampaignType>(state.campaignType ?? 'parliamentary');
  const [totalPolls, setTotalPolls] = useState(state.totalPolls);
  const [draft, setDraft] = useState(() => rosterFromSave(state));
  const [checkedLists, setCheckedLists] = useState<string[]>(draft.lists);
  const [tool, setTool] = useState<Tool | null>(null);
  const [editor, setEditor] = useState<SetupParty | null>(null);
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busyFeedback, setBusyFeedback] = useState<BusyFeedback | null>(null);
  const busyRef = useRef(false);
  const mountedRef = useRef(true);
  const busy = Boolean(busyFeedback);
  const heading = useRef<HTMLHeadingElement>(null);
  const localId = useRef(0);
  const setupId = useRef<string | undefined>(undefined);
  const toolTriggerRef = useRef<HTMLElement | null>(null);
  const focusHeadingWhenIdle = useRef(false);
  const prevStepRef = useRef<Step>(step);

  const countries = useSetupData<Record<string, Country>>('/data/countries.json', 'Could not load countries. Try again.');
  const countryEntries = useMemo(() => {
    // MainMenu orders countries by a session-random, popularity-weighted draw.
    return Object.entries(countries.data ?? {})
      .filter(([, data]) => !!data.blocs?.length);
  }, [countries.data]);
  const catalog = useSetupData<PartyCatalog>('/data/parties.json', 'Could not load party rosters. Try again.');
  const hasCountryRoster = Boolean(catalog.data?.[state.country]?.length);

  useEffect(() => {
    if (state.phase === 'setup') {
      setStep(state.country ? 'configure' : 'country');
      setCountry(state.country);
      setElectoralMode(
        state.campaignType === 'presidential'
          ? availableElectionModes(state.country)[0] ?? 'national-pr'
          : state.electoralSystem?.mode ?? 'national-pr',
      );
      setCampaignType(state.campaignType ?? 'parliamentary');
      setTotalPolls(state.totalPolls);
      setDraft(rosterFromSave(state));
      setCheckedLists([]);
      setTool(null);
      setEditor(null);
      setMessage('');
    }
  }, [state.phase]);

  useEffect(() => {
    const stepChanged = prevStepRef.current !== step;
    prevStepRef.current = step;
    if (stepChanged && typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
    if (busyRef.current) {
      focusHeadingWhenIdle.current = true;
      return;
    }
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Run heavy setup work behind the accessible busy overlay. Small countries
   * complete in a frame and skip the overlay entirely to avoid flashing.
   */
  async function runHeavyStages(countryKey: string, pop: number | undefined, stages: BusyStage[]): Promise<void> {
    if (busyRef.current) return;
    busyRef.current = true;
    const heavy = isHeavySetupWork(countryKey, pop);
    if (!heavy) {
      try {
        for (const stage of stages) stage.run();
      } finally {
        busyRef.current = false;
      }
      return;
    }

    const displayCountry = countryDisplayName(countryKey);
    flushSync(() => setBusyFeedback({ country: displayCountry, message: stages[0].message }));
    try {
      await nextPaint();
      for (let index = 0; index < stages.length; index += 1) {
        if (index > 0) {
          flushSync(() => setBusyFeedback({ country: displayCountry, message: stages[index].message }));
          await nextPaint();
        }
        stages[index].run();
      }
    } finally {
      busyRef.current = false;
      if (mountedRef.current) {
        setBusyFeedback(null);
        if (focusHeadingWhenIdle.current) {
          focusHeadingWhenIdle.current = false;
          requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
        }
      }
    }
  }

  function applyRoster(
    parties: SetupParty[],
    lists: string[],
    mode: RosterMode,
    edited: boolean,
    selectedId = draft.selectedId,
    after?: () => void,
  ) {
    const unique = ensureUniquePartyNames(parties);
    const selection = unique.some(party => party.draftId === selectedId) ? selectedId : null;
    void runHeavyStages(state.country, state.countryData.pop, [{
      message: `Updating ${countryDisplayName(state.country)}’s roster and opening poll…`,
      run: () => {
        actions.setPartyList(mode === 'country' ? state.country : 'Mixed rosters', unique);
        setDraft({ parties: unique, lists, mode, edited, selectedId: selection });
        after?.();
      },
    }]);
  }

  function goToPartyStep() {
    if (busyRef.current) return;
    const data = countries.data?.[country];
    const rosters = catalog.data;
    if (!data || !rosters) return;
    const countryModes = availableElectionModes(country);
    const resolvedMode = campaignType === 'presidential'
      ? 'national-pr'
      : countryModes.includes(electoralMode) ? electoralMode : countryModes[0] ?? 'national-pr';
    const displayName = countryDisplayName(country);

    if (country === state.country && state.phase !== 'setup') {
      void runHeavyStages(country, data.pop, [{
        message: `Recounting ${displayName}’s opening poll…`,
        run: () => {
          actions.setCountry(country, data, totalPolls);
          actions.setCampaignType(campaignType);
          actions.setElectoralMode(resolvedMode);
          // Rebuild the opening preview when returning from step 2 so party
          // estimates reflect a changed electoral mode or campaign type.
          actions.setPartyList(draft.mode === 'country' ? country : 'Mixed rosters', draft.parties);
          if (campaignType !== 'presidential') setElectoralMode(resolvedMode);
          setStep('party');
        },
      }]);
      return;
    }

    const changeCountry = () => {
      const lists = rosters[country]?.length ? [country] : [];
      const parties = collectSetupParties(rosters, lists);
      const districts = getCountryDistricts(country);
      const usesDistricts = campaignType !== 'presidential' && resolvedMode !== 'national-pr'
        && !!districts && districts.districts.length > 0;
      const rosterStepMessage = parties.length
        ? usesDistricts
          ? `Setting up ${displayName}’s constituencies and counting the opening poll…`
          : `Counting ${displayName}’s opening poll…`
        : `Setting up ${displayName}’s roster…`;
      return runHeavyStages(country, data.pop, [
        {
          message: `Preparing ${displayName}’s electorate…`,
          run: () => {
            actions.setCountry(country, prepareCountry(data), totalPolls);
            // Switch campaign type before applying the mode: SET_ELECTORAL_MODE is
            // ignored while the previous campaign type is still presidential.
            actions.setCampaignType(campaignType);
            actions.setElectoralMode(resolvedMode);
            if (campaignType !== 'presidential') setElectoralMode(resolvedMode);
          },
        },
        {
          message: rosterStepMessage,
          run: () => {
            if (parties.length) actions.setPartyList(country, parties);
            setDraft({
              mode: lists.length ? 'country' : 'mix',
              parties,
              lists,
              selectedId: null,
              edited: false,
            });
            setCheckedLists(lists);
            setTool(lists.length ? null : 'mix');
            setEditor(null);
            setMessage('');
            setStep('party');
            setupId.current = newAnalyticsId();
            track('campaign_launch', { country, setupId: setupId.current, totalPolls });
          },
        },
      ]);
    };

    if (country !== state.country && (draft.edited || editor)) {
      setConfirmation({
        title: `Change country to ${country}?`,
        description: 'Your current roster, including edits and new parties, will be replaced.',
        label: 'Change country',
        onConfirm: changeCountry,
      });
    } else {
      void changeCountry();
    }
  }

  function replaceRoster(lists: string[], mode: RosterMode) {
    if (busyRef.current || !catalog.data) return;
    const parties = collectSetupParties(catalog.data, lists);
    if (!parties.length) return;
    const sameLists = lists.length === draft.lists.length && lists.every(key => draft.lists.includes(key));
    if (sameLists && !editor) {
      setDraft({ ...draft, mode });
      setCheckedLists(draft.lists);
      setTool(null);
      return;
    }

    const replace = () => {
      applyRoster(parties, lists, mode, false, draft.selectedId, () => {
        setCheckedLists(lists);
        setTool(null);
        setEditor(null);
        setMessage('Roster updated.');
      });
    };
    if (draft.edited || editor) {
      setConfirmation({
        title: 'Replace the current roster?',
        description: 'Your current edits and new parties will be lost.',
        label: 'Replace roster',
        onConfirm: replace,
      });
    } else {
      replace();
    }
  }

  function closeTool(restoreFocus = true) {
    setTool(null);
    setEditor(null);
    if (restoreFocus) {
      requestAnimationFrame(() => toolTriggerRef.current?.focus({ preventScroll: true }));
    }
  }

  function openTool(next: Tool, party?: SetupParty) {
    if (busyRef.current) return;
    const trigger = document.activeElement as HTMLElement | null;
    const open = () => {
      toolTriggerRef.current = trigger;
      const newParty: SetupParty | null = next === 'editor' ? party ?? {
        draftId: `custom-${++localId.current}`,
        party: '',
        name: generateLeaderName(state.country, draft.parties.map(party => party.name)),
        colour: '#e11d48',
        ...PLATFORM_PRESETS[Math.floor(Math.random() * PLATFORM_PRESETS.length)].values,
      } : null;
      if (next === 'mix') setDraft({ ...draft, mode: 'mix' });
      setEditor(newParty);
      setTool(next);
      setMessage('');
    };

    if (editor) {
      setConfirmation({
        title: 'Discard this party?',
        description: 'Unsaved changes will be lost.',
        label: 'Discard changes',
        onConfirm: open,
      });
    } else {
      open();
    }
  }

  function saveParty() {
    if (busyRef.current || !editor?.party.trim() || !editor.name.trim()) return;
    const saved = { ...editor, party: editor.party.trim(), name: editor.name.trim() };
    const editing = draft.parties.some(party => party.draftId === saved.draftId);
    applyRoster(
      editing ? draft.parties.map(party => party.draftId === saved.draftId ? saved : party) : [...draft.parties, saved],
      draft.lists, draft.mode, true, editing ? draft.selectedId : saved.draftId,
      () => {
        setEditor(null);
        setTool(null);
        setMessage(editing ? 'Party updated.' : 'Party added and selected.');
      },
    );
  }

  function removeParty(party: SetupParty) {
    if (busyRef.current || draft.parties.length <= 1) return;
    setConfirmation({
      title: `Remove ${party.party}?`,
      description: 'It will not run in this election.',
      label: 'Remove party',
      onConfirm: () => {
        applyRoster(draft.parties.filter(entry => entry.draftId !== party.draftId), draft.lists, draft.mode, true, draft.selectedId, () => {
          if (editor?.draftId === party.draftId) {
            setEditor(null);
            setTool(null);
          }
          setMessage(draft.selectedId === party.draftId ? 'Party removed. Choose another party to lead.' : 'Party removed.');
        });
      },
    });
  }

  function merge({ party1, party2 }: MergeCandidate<SetupParty>, name: string, leader: SetupParty) {
    if (busyRef.current) return;
    const merged: SetupParty = {
      ...leader,
      ...mergeParties(party1, party2, name, leader),
      draftId: `merged-${++localId.current}`,
    };
    const rest = draft.parties.filter(party => party.draftId !== party1.draftId && party.draftId !== party2.draftId);
    applyRoster([...rest, merged], draft.lists, draft.mode, true, draft.selectedId, () => {
      setMessage(
        [party1.draftId, party2.draftId].includes(draft.selectedId ?? '')
          ? 'Parties merged. Choose a party to lead.'
          : 'Parties merged.'
      );
    });
  }

  function start() {
    if (busyRef.current || tool || !draft.selectedId || !draft.parties.length) return;
    const index = draft.parties.findIndex(party => party.draftId === draft.selectedId);
    const candidate = state.candidates[index];
    if (candidate) {
      const selected = draft.parties[index];
      const preset = collectSetupParties(catalog.data ?? {}, draft.lists)
        .find(entry => entry.draftId === selected.draftId && entry.party === candidate.party);
      const displayName = countryDisplayName(state.country);
      const districts = getCountryDistricts(state.country);
      const usesDistricts = (state.campaignType ?? 'parliamentary') !== 'presidential'
        && (state.electoralSystem?.mode ?? 'national-pr') !== 'national-pr'
        && !!districts && districts.districts.length > 0;
      void runHeavyStages(state.country, state.countryData.pop, [{
        message: usesDistricts
          ? `Setting up ${displayName}’s constituencies and counting the opening poll…`
          : `Counting ${displayName}’s opening poll…`,
        run: () => {
          actions.startCampaign(candidate.id, {
            setupId: setupId.current,
            party: candidate.party,
            customParty: !preset,
          });
        },
      }]);
    }
  }

  function load(save: LoadedSave) {
    if (busyRef.current) return;
    if (!actions.loadState(save)) return;
    const saved = save.gameState;
    if (saved.phase === 'campaign' || saved.phase === 'results' || saved.phase === 'coalition') return;
    const restored = rosterFromSave(saved);
    const restoreUi = () => {
      setStep(saved.phase === 'setup' ? (saved.country ? 'configure' : 'country') : 'party');
      setCountry(saved.country);
      setTotalPolls(saved.totalPolls);
      setElectoralMode(
        saved.campaignType === 'presidential'
          ? availableElectionModes(saved.country)[0] ?? 'national-pr'
          : saved.electoralSystem?.mode ?? 'national-pr',
      );
      setCampaignType(saved.campaignType ?? 'parliamentary');
      setDraft(restored);
      setCheckedLists(restored.lists);
      setTool(null);
      setEditor(null);
      setMessage('');
    };
    if (!restored.parties.length) {
      restoreUi();
      actions.setCampaignType(saved.campaignType ?? 'parliamentary');
      return;
    }
    return runHeavyStages(saved.country, saved.countryData?.pop, [{
      message: `Restoring ${countryDisplayName(saved.country)}’s roster and opening poll…`,
      run: () => {
        restoreUi();
        actions.setPartyList(saved.partyList, restored.parties);
        actions.setCampaignType(saved.campaignType ?? 'parliamentary');
      },
    }]);
  }

  const activeTool = tool === 'mix' ? (
    catalog.data ? (
      <PartySelection
        country={state.country}
        catalog={catalog.data} checkedLists={checkedLists}
        onToggle={key => setCheckedLists(previous => previous.includes(key)
          ? previous.filter(entry => entry !== key) : [...previous, key])}
        onApply={() => replaceRoster(checkedLists, 'mix')}
        onClose={() => closeTool()}
      />
    ) : (
      <div className="site-card-muted flex flex-wrap items-center gap-3 p-4 text-sm">
        <p role={catalog.error ? 'alert' : 'status'}>{catalog.error ?? 'Loading rosters…'}</p>
        {catalog.error && <button type="button" className="site-btn-secondary" onClick={catalog.retry}>Retry party rosters</button>}
        <button type="button" className="site-btn-secondary" onClick={() => closeTool()}>Close</button>
      </div>
    )
  ) : tool === 'editor' && editor ? (
    <div className="site-ink-plate p-4 sm:p-5">
      <PartyEditor
        party={editor} editing={draft.parties.some(party => party.draftId === editor.draftId)}
        scopes={campaignType === 'presidential' ? undefined : availablePartyScopes(state.country, electoralMode)}
        onChange={setEditor}
        onGenerateLeader={() => setEditor({ ...editor, name: generateLeaderName(state.country, [editor.name, ...draft.parties.map(party => party.name)]) })}
        onSave={saveParty}
        onCancel={() => closeTool()}
      />
    </div>
  ) : tool === 'mergers' ? (
    <div className="site-ink-plate p-4 sm:p-5">
      <PartyMerging parties={draft.parties} onMerge={merge} onClose={() => closeTool()} />
    </div>
  ) : null;

  return (
    <div className="min-h-full" aria-busy={busy ? 'true' : undefined}>
      {step !== 'party' ? (
        <MainMenu
          setupStep={step}
          onBackToCountries={() => setStep('country')}
          countries={countries.data} countryEntries={countryEntries} countriesError={countries.error} retryCountries={countries.retry}
          partyCatalogReady={Boolean(catalog.data)} partyCatalogError={catalog.error} retryPartyCatalog={catalog.retry}
          selectedCountry={country}
          onSelectCountry={value => {
            if (value !== country) {
              setCountry(value);
              setElectoralMode(availableElectionModes(value)[0] ?? 'national-pr');
              setCampaignType('parliamentary');
            }
            setStep('configure');
          }}
          electoralMode={electoralMode} onSelectElectoralMode={setElectoralMode}
          campaignType={campaignType}
          onSelectCampaignType={setCampaignType}
          totalPolls={totalPolls} onChangeLength={setTotalPolls}
          onContinue={goToPartyStep} onLoad={load} onResume={actions.resumeSavedCampaign} headingRef={heading}
          busy={busy}
        />
      ) : (
        <PlayerSelection
          country={state.country} totalPolls={state.totalPolls} mode={draft.mode} electoralMode={electoralMode}
          campaignType={campaignType}
          hasCountryRoster={hasCountryRoster} parties={draft.parties} candidates={state.candidates}
          selectedId={draft.selectedId} onChoose={id => setDraft({ ...draft, selectedId: id })}
          onUseCountry={() => replaceRoster([state.country], 'country')}
          onMix={() => openTool('mix')}
          onCreate={() => openTool('editor')}
          onEdit={party => openTool('editor', party)}
          onRemove={removeParty}
          onReviewMergers={() => openTool('mergers')}
          onBack={() => setStep(country ? 'configure' : 'country')} onStart={start} headingRef={heading}
          activeTool={activeTool} message={message} busy={busy}
        />
      )}
      {busyFeedback && <BusyOverlay country={busyFeedback.country} message={busyFeedback.message} />}
      {confirmation && (
        <SetupConfirmation
          confirmation={confirmation}
          onClose={() => setConfirmation(null)}
        />
      )}
    </div>
  );
}

function SetupConfirmation({ confirmation, onClose }: { confirmation: Confirmation; onClose: () => void }) {
  const dialog = useDialogBehavior(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--site-overlay-bg)] p-4 backdrop-blur-[2px]">
      <div
        ref={dialog} role="dialog" aria-modal="true" aria-labelledby="confirm-setup-title" aria-describedby="confirm-setup-description"
        className="site-card w-full max-w-md p-5 sm:p-6"
      >
        <h2 id="confirm-setup-title" className="site-display text-xl">{confirmation.title}</h2>
        <p id="confirm-setup-description" className="site-ink-secondary mt-2 text-sm leading-relaxed">{confirmation.description}</p>
        <div className="setup-confirm-actions">
          <button type="button" className="site-btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="site-btn-primary" onClick={() => { onClose(); void confirmation.onConfirm(); }}>{confirmation.label}</button>
        </div>
      </div>
    </div>
  );
}
