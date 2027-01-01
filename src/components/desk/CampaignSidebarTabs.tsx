import { useCallback, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useDeskPreference } from '@/hooks/useDeskPreference';
import { useGame } from '@/contexts/GameContext';
import type { PoliticalValueKey } from '@/types/game';
import { localCities, localRaceOptions } from '@/lib/localElections';
import LocalElectionsPanel from '@/components/LocalElectionsPanel';
import PollingGraphModal, { type GraphView } from '@/components/PollingGraphModal';
import CampaignSidebarPolls from './CampaignSidebarPolls';
import CampaignSidebarBlocs from './CampaignSidebarBlocs';
import PartyTabPanel from './PartyTabPanel';
import '../../app/campaign-sidebar.css';

export type CampaignSidebarTab = 'polls' | 'blocs' | 'party' | 'local';

export interface CampaignSidebarTabsProps {
  /**
   * Opens the shared PollingGraphModal view chosen in the Polls or Blocs tab.
   * When omitted, the sidebar renders its own PollingGraphModal locally.
   */
  onOpenGraph?: (view: GraphView) => void;
  /** Overrides the default graph availability check (polling/government history). */
  canViewGraph?: boolean;
  /** Opens the parent-owned PolicyAnnouncementDialog (Party and Blocs tabs). */
  onOpenPolicyDialog?: (axis?: PoliticalValueKey) => void;
  /** Opens the parent-owned AgendaDialog (Party tab). */
  onOpenAgendaDialog?: () => void;
  /** Opens the parent-owned ContrastDialog (Party tab). */
  onOpenContrastDialog?: () => void;
  /** Opens the parent-owned MergerDialog (Party tab, explore or review offer). */
  onOpenMergerDialog?: () => void;
  /**
   * Invoked by "Call snap election". The parent is responsible for the
   * confirmation prompt and calling actions.callElection().
   */
  onCallSnapElection?: () => void;
  /** Invoked by "Table no-confidence vote" in opposition. */
  onTableNoConfidence?: () => void;
  /** Invoked by "Leave the coalition" as a junior partner. */
  onWalkOutOfCoalition?: () => void;
  /** Jumps to the campaign map to pick a regional ground-game focus interactively. */
  onInspectMap?: () => void;
  /**
   * Invoked by "Withdraw from the race" in a presidential campaign. The parent
   * owns the confirmation prompt and calls actions.withdrawPresidential().
   */
  onWithdrawPresidential?: () => void;
  /** Initial tab; defaults to 'polls' and falls back if the tab is unavailable. */
  initialTab?: CampaignSidebarTab;
  /**
   * Hides the Local tab explicitly. It is also hidden automatically when
   * `state.localElections` is absent or the country has no local cities.
   */
  hideLocal?: boolean;
  /** Optional extra class on the root wrapper. */
  className?: string;
}

interface SidebarTabItem {
  id: CampaignSidebarTab;
  label: string;
  badge: boolean;
}

/**
 * Light editorial tabbed campaign sidebar.
 * Uses the shared GameContext state and exposes parent callbacks for dialogs
 * and confirmations so CampaignView remains the only owner of modals.
 */
export default function CampaignSidebarTabs({
  onOpenGraph,
  canViewGraph,
  onOpenPolicyDialog,
  onOpenAgendaDialog,
  onOpenContrastDialog,
  onOpenMergerDialog,
  onCallSnapElection,
  onTableNoConfidence,
  onWalkOutOfCoalition,
  onInspectMap,
  onWithdrawPresidential,
  initialTab = 'polls',
  hideLocal = false,
  className,
}: CampaignSidebarTabsProps) {
  const { state } = useGame();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [active, setActive] = useDeskPreference<CampaignSidebarTab>('sidebar', ['polls', 'blocs', 'party', 'local'], initialTab);
  const [internalGraphView, setInternalGraphView] = useState<GraphView>();
  const tabRefs = useRef<Partial<Record<CampaignSidebarTab, HTMLButtonElement | null>>>({});

  const merger = state.playerPartyPolitics?.merger;
  const partyActionable = merger?.stage === 'offered' || !!state.pendingPolicyId;

  const showLocal = !hideLocal && !!state.localElections && localCities(state.country).length > 0;
  const localActionable = useMemo(() => {
    const race = state.localElections?.race;
    if (!race) return false;
    const options = localRaceOptions(state, race);
    return options.canEnter || options.canCampaign;
  }, [state]);

  const tabs = useMemo<SidebarTabItem[]>(() => {
    const items: SidebarTabItem[] = [
      { id: 'polls', label: 'Polls', badge: false },
      { id: 'blocs', label: 'Blocs', badge: false },
      { id: 'party', label: 'Party', badge: partyActionable },
    ];
    if (showLocal) items.push({ id: 'local', label: 'Local', badge: localActionable });
    return items;
  }, [partyActionable, showLocal, localActionable]);

  const current: CampaignSidebarTab = tabs.some(tab => tab.id === active) ? active : 'polls';
  const graphsEnabled = canViewGraph ?? (state.pollingHistory.length > 0 || !!state.governmentTenures?.length);

  const openGraph = useCallback((view: GraphView) => {
    if (onOpenGraph) onOpenGraph(view);
    else setInternalGraphView(view);
  }, [onOpenGraph]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex(tab => tab.id === current);
    if (index < 0) return;

    let nextIndex = -1;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === -1) return;

    event.preventDefault();
    const nextTab = tabs[nextIndex].id;
    setActive(nextTab);
    requestAnimationFrame(() => tabRefs.current[nextTab]?.focus());
  };

  return (
    <div className={`desk-sidebar${className ? ` ${className}` : ''}`}>
      <div
        className="desk-sidebar-tabs"
        role="tablist"
        aria-label="Campaign desk sections"
        onKeyDown={handleTabKeyDown}
      >
        {tabs.map(tab => {
          const selected = current === tab.id;
          const tabId = `desk-tab-${uid}-${tab.id}`;
          const panelId = `desk-panel-${uid}-${tab.id}`;
          return (
            <button
              key={tab.id}
              ref={element => { tabRefs.current[tab.id] = element; }}
              id={tabId}
              type="button"
              role="tab"
              className="desk-tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(tab.id)}
            >
              <span className="desk-tab-label">{tab.label}</span>
              {tab.badge && (
                <>
                  <span className="desk-tab-dot" aria-hidden="true" />
                  <span className="desk-sidebar-sr-only"> action needed</span>
                </>
              )}
            </button>
          );
        })}
      </div>

      <div
        id={`desk-panel-${uid}-polls`}
        role="tabpanel"
        aria-labelledby={`desk-tab-${uid}-polls`}
        tabIndex={0}
        hidden={current !== 'polls'}
        className="desk-sidebar-panel"
      >
        {current === 'polls' && <CampaignSidebarPolls onOpenGraph={openGraph} canViewGraph={graphsEnabled} />}
      </div>

      <div
        id={`desk-panel-${uid}-blocs`}
        role="tabpanel"
        aria-labelledby={`desk-tab-${uid}-blocs`}
        tabIndex={0}
        hidden={current !== 'blocs'}
        className="desk-sidebar-panel"
      >
        {current === 'blocs' && (
          <CampaignSidebarBlocs
            onOpenGraph={openGraph}
            onOpenPolicyDialog={onOpenPolicyDialog}
            canViewGraph={graphsEnabled}
          />
        )}
      </div>

      <div
        id={`desk-panel-${uid}-party`}
        role="tabpanel"
        aria-labelledby={`desk-tab-${uid}-party`}
        tabIndex={0}
        hidden={current !== 'party'}
        className="desk-sidebar-panel"
      >
        <PartyTabPanel
          onOpenPolicyDialog={onOpenPolicyDialog}
          onOpenAgendaDialog={onOpenAgendaDialog}
          onOpenContrastDialog={onOpenContrastDialog}
          onOpenMergerDialog={onOpenMergerDialog}
          onCallSnapElection={onCallSnapElection}
          onTableNoConfidence={onTableNoConfidence}
          onWalkOutOfCoalition={onWalkOutOfCoalition}
          onInspectMap={onInspectMap}
          onWithdrawPresidential={onWithdrawPresidential}
          onOpenGraph={openGraph}
        />
      </div>

      {showLocal && (
        <div
          id={`desk-panel-${uid}-local`}
          role="tabpanel"
          aria-labelledby={`desk-tab-${uid}-local`}
          tabIndex={0}
          hidden={current !== 'local'}
          className="desk-sidebar-panel"
        >
          <LocalElectionsPanel />
        </div>
      )}

      {!onOpenGraph && (
        <PollingGraphModal
          open={!!internalGraphView}
          initialView={internalGraphView}
          onClose={() => setInternalGraphView(undefined)}
          state={state}
        />
      )}
    </div>
  );
}
