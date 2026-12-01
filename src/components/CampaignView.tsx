import { useState } from 'react';
import { useGame } from '@/contexts/GameContext';
import { exportSaveGame } from '@/lib/saveManager';
import { EventChoice, VALUES, PoliticalValueKey, STANDING_PER_POINT } from '@/types/game';
import PollResults from './PollResults';
import EventModal from './EventModal';
import PollingGraphModal from './PollingGraphModal';
import IdeologyScatterPlot from './IdeologyScatterPlot';
import NewsFeed from './NewsFeed';
import { getEventDeckStatus } from '@/lib/eventDeck';
import { VERSION } from '@/lib/version';
import { getHeadOfGovernmentTitle } from '@/lib/officeTitles';
import { ROLE_META, getGovernmentParties, getPlayerRole } from '@/lib/roleEngine';
import { getElectionWeek } from '@/lib/snapElection';
import { recordedGovernmentVoteShare } from '@/lib/governmentConfidence';


export default function CampaignView() {
  const { state, actions, autosaveStatus } = useGame();
  const saveStatus: Record<typeof autosaveStatus, string> = {
    idle: '',
    saving: 'Saving campaign…',
    saved: 'Saved on this device',
    failed: 'Autosave could not write to browser storage. Export a save file to keep this progress.',
    conflict: 'This campaign was saved in another tab. Export a save file to keep your progress in this tab.',
  };
  const leaderTitle = getHeadOfGovernmentTitle(state.countryData);
  const electionWeek = getElectionWeek(state);
  const [showPollingGraph, setShowPollingGraph] = useState(false);

  // Events are chosen by the reducer (`calculateNextPollState`) so they survive
  // save/load and stay linked to the story that caused them. The component only
  // renders the queued decision.
  const currentEvent = state.pendingPlayerEvent ?? null;
  const eventContext = state.pendingEventContext ?? null;
  const playerRole = getPlayerRole(state);
  const roleMeta = ROLE_META[playerRole];
  const eventsError = getEventDeckStatus() === 'error'
    ? 'Could not load the event deck. Story decisions still work; filler events are paused.'
    : null;
  const governingParties = getGovernmentParties(state);
  const hasGovernment = governingParties.length > 0;
  const governingVoteShare = recordedGovernmentVoteShare(state, governingParties);
  const approval = state.governmentApproval;
  const approvalDelta = approval !== undefined && state.previousApproval !== undefined
    ? approval - state.previousApproval
    : 0;

  // Standing as an estimated vote-share effect (see STANDING_PER_POINT), plus the
  // single biggest shift in the public mood since launch.
  const standingPoints = (state.playerCandidate?.base_utility_modifier ?? 0) / STANDING_PER_POINT;

  const scrollToTop = () => {
    window.scrollTo({ top: 0 });
  };

  const handleEventChoice = (choice: EventChoice) => {
    if (!currentEvent) return;
    actions.handleEvent(currentEvent, choice);

    if (state.currentPoll === 0) {
      actions.startCampaign();
    } else {
      actions.nextPoll();
    }
    scrollToTop();
  };

  const progressPercent = electionWeek > 1
    ? Math.max(0, Math.min(100, ((state.currentPoll - 1) / (electionWeek - 1)) * 100))
    : 0;
  const canViewPollingGraph = state.pollingHistory.length > 0;

  const AXIS_LABELS: Record<PoliticalValueKey, { label: string; low: string; high: string }> = {
    prog_cons: { label: 'Prog ↔ Cons', low: 'Progressive', high: 'Conservative' },
    nat_glob: { label: 'Nat ↔ Glob', low: 'Nationalist', high: 'Globalist' },
    env_eco: { label: 'Env ↔ Eco', low: 'Environmental', high: 'Economic' },
    soc_cap: { label: 'Soc ↔ Cap', low: 'Socialist', high: 'Capitalist' },
    pac_mil: { label: 'Pac ↔ Mil', low: 'Pacifist', high: 'Militarist' },
    auth_ana: { label: 'Auth ↔ Ana', low: 'Authoritarian', high: 'Anarchist' },
    rel_sec: { label: 'Rel ↔ Sec', low: 'Religious', high: 'Secular' },
  };

  // The single biggest shift in the public mood since launch, as a short label.
  const getMoodShift = (): string | null => {
    const start = state.initialMoodValues;
    if (!start) return null;
    let bestKey: PoliticalValueKey | null = null;
    let bestDelta = 0;
    for (const key of VALUES) {
      const delta = (state.countryData.vals[key] ?? 0) - (start[key] ?? 0);
      if (Math.abs(delta) > Math.abs(bestDelta)) { bestKey = key; bestDelta = delta; }
    }
    if (!bestKey || Math.abs(bestDelta) < 3) return null;
    const axis = AXIS_LABELS[bestKey];
    return `${bestDelta > 0 ? axis.high : axis.low} ${bestDelta > 0 ? '+' : ''}${bestDelta.toFixed(0)}`;
  };
  const moodShift = getMoodShift();

  return (
    <div className="min-h-screen" style={{ background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)' }}>
      {/* Newspaper Header Banner */}
      <div className="bg-slate-900 text-white border-b-2 border-red-700 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-r from-red-900/20 to-blue-900/20"></div>
        <div className="relative max-w-7xl mx-auto px-2 sm:px-4 py-1 sm:py-2">
          <div className="text-center mb-1 sm:mb-2">
            <h1 className="border-b border-red-500 pb-2 newspaper-header text-2xl sm:text-3xl font-black text-white mb-1 tracking-tight inline-block">
              THE POLITICAL PLAYGROUND
            </h1>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-between items-start sm:items-center gap-2 sm:gap-0">
            <div className="campaign-board w-full sm:mr-6 p-3 sm:p-4 rounded-lg text-white">
              <div className="w-full bg-slate-600 rounded-full h-2 mb-2 border border-slate-500">
                <div
                  className="bg-gradient-to-r from-green-500 to-green-400 h-2 rounded-full transition-all duration-500 relative overflow-hidden"
                  style={{ width: `${progressPercent}%` }}
                >
                  <div className="absolute inset-0 bg-white/20"></div>
                </div>
              </div>
              <div className="flex justify-between text-xs text-slate-300 font-mono">
                <span className="bg-slate-700 px-1 py-0.5 rounded">LAUNCH</span>
                <span className="bg-green-600 px-1 py-0.5 rounded font-bold">
                  {state.currentPoll === 0 ? 'PRE-LAUNCH' : `WEEK ${state.currentPoll}`}
                </span>
                <span className="bg-red-600 px-1 py-0.5 rounded">{state.snapElection ? 'SNAP ELECTION' : 'ELECTION DAY'}</span>
              </div>
            </div>
            <div className="campaign-board px-3 sm:px-4 py-2 rounded-lg text-center text-white w-full sm:w-auto">
              <div className="campaign-status text-base sm:text-lg font-bold text-green-400">
                WEEK {state.currentPoll}/{electionWeek}
              </div>
              <div className="text-xs text-slate-300 campaign-status mt-1">
                {state.country.toUpperCase()} • {state.playerCandidate?.party.toUpperCase()} • {state.playerCandidate?.name.toUpperCase()}
              </div>
            </div>
          </div>
        </div>
      </div>


      <div className="max-w-7xl mx-auto px-2 sm:px-4 py-3 sm:py-4">
        {state.governmentCollapse ? (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
            <strong>{state.governmentCollapse.reason === 'confidence-lost' ? 'Government lost confidence.' : 'Government fell.'}</strong>{' '}
            A caretaker administration is in place until the {state.snapElection ? 'snap election' : 'election'} in week {electionWeek}.
          </p>
        ) : state.snapElection && (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
            <strong>Snap election in week {electionWeek}.</strong>{' '}
            {leaderTitle} {state.snapElection.leader} ({state.snapElection.party}){' '}
            {state.snapElection.reason === 'leadership-challenge'
              ? 'called an early election amid a leadership challenge.'
              : 'stepped down, bringing the election forward.'}
          </p>
        )}
        <div className="grid lg:grid-cols-5 gap-3 sm:gap-4">
          {/* Main Content - Newspaper Style */}
          <div className="lg:col-span-3 space-y-3 sm:space-y-4">
            {eventsError && (
              <div role="alert" className="text-xs text-red-300 border border-red-500/40 bg-red-900/20 rounded-lg px-3 py-2">
                {eventsError}
              </div>
            )}

            <NewsFeed />

            {/* Next Poll Button - Campaign HQ Style */}
            {!currentEvent && (
              <div className="campaign-board p-3 sm:p-4 rounded-lg text-center relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-br from-blue-900/20 to-red-900/20"></div>
                <div className="relative">
                  {state.currentPoll === 0 ? (
                    <button
                      onClick={() => {
                        actions.startCampaign();
                        scrollToTop();
                      }}
                      className="px-6 sm:px-8 py-2 bg-gradient-to-r from-green-600 to-green-500 hover:from-green-700 hover:to-green-600 text-white font-bold rounded-lg transition-all duration-300 transform hover:scale-105 campaign-status text-sm sm:text-base shadow-lg w-full sm:w-auto"
                    >
                      LAUNCH CAMPAIGN
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        actions.nextPoll();
                        scrollToTop();
                      }}
                      className="px-6 sm:px-8 py-2 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white font-bold rounded-lg transition-all duration-300 transform hover:scale-105 campaign-status text-sm sm:text-base shadow-lg w-full sm:w-auto"
                    >
                      {state.currentPoll === electionWeek - 1 ? 'FINAL POLLING' : 'CONTINUE >'}
                    </button>
                  )}
                </div>
              </div>)}

            {/* Event Modal - the week's decision, printed as the paper that ran it */}
            {currentEvent && (
              <EventModal
                event={currentEvent}
                context={eventContext}
                role={playerRole}
                onChoice={handleEventChoice}
              />
            )}
          </div>

          {/* Sidebar - Campaign Status Board */}
          <div className="lg:col-span-2">
            <div className="campaign-board p-2 sm:p-3 rounded-lg lg:sticky lg:top-4">
              <div className="campaign-status text-xs sm:text-sm font-bold text-yellow-400 mb-2 text-center border-b border-slate-600 pb-1">
                {hasGovernment ? (
                  <div>
                    <span className="font-bold text-xs truncate mr-2">
                      {leaderTitle}: {state.candidates.find(c => c.party === governingParties[0])?.name || 'Unknown'}
                    </span>
                    <span className="text-slate-400 text-xs truncate">({governingParties[0]})</span>
                  </div>
                ) : (
                  <span className="text-slate-400 uppercase tracking-widest">Campaign Status</span>
                )}
              </div>
              {/* Who you are, and how the government of the day is doing */}
              <div className="mb-2 rounded border border-slate-600 bg-slate-800/50 px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-black uppercase tracking-widest ${
                      playerRole === 'government'
                        ? 'text-green-400'
                        : playerRole === 'opposition'
                          ? 'text-orange-400'
                          : 'text-slate-300'
                    }`}
                  >
                    {roleMeta.label}
                  </span>
                  {hasGovernment && approval !== undefined ? (
                    <span className="font-mono text-[11px] text-slate-200" title="Approval affects the next poll. Low approval can also make some government supporters stay home.">
                      PUBLIC APPROVAL {Math.round(approval)}%
                      {Math.abs(approvalDelta) >= 0.05 && (
                        <span className={approvalDelta > 0 ? 'text-green-400 ml-1' : 'text-red-400 ml-1'}>
                          {approvalDelta > 0 ? '▲' : '▼'}{Math.abs(approvalDelta).toFixed(1)}
                        </span>
                      )}
                    </span>
                  ) : null}
                </div>
                {governingVoteShare !== undefined && (
                  <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[11px] text-slate-300">
                    <span>GOVERNMENT VOTE SHARE</span>
                    <span>{governingVoteShare.toFixed(1)}%</span>
                  </div>
                )}
                {hasGovernment && (state.governmentShockThisWeek ?? 0) > 0 && (
                  <p className="mt-1 text-[11px] text-slate-300">Government turmoil cost {state.governmentShockThisWeek} approval points this week.</p>
                )}
              </div>

              {/* Standing: what this campaign's decisions have earned (or cost) */}
              <div className="mb-2 rounded border border-slate-600 bg-slate-800/50 px-2 py-1.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-300">
                    STANDING
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      standingPoints > 0.15 ? 'text-green-400' : standingPoints < -0.15 ? 'text-red-400' : 'text-slate-300'
                    }`}
                    title="Estimated vote share effect of your campaign's decisions, decaying by about 7% a week"
                  >
                    {standingPoints > 0 ? '+' : ''}{standingPoints.toFixed(1)}
                  </span>
                </div>
                {moodShift && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                      PUBLIC MOOD
                    </span>
                    <span className="font-mono text-[10px] text-slate-300">{moodShift}</span>
                  </div>
                )}
              </div>

              <PollResults
                onViewGraph={() => setShowPollingGraph(true)}
                canViewGraph={canViewPollingGraph}
              />

              <div className="mt-3 border-t border-slate-600 pt-3">
                <div className="text-[10px] sm:text-xs text-slate-400 uppercase tracking-wider mb-2 text-center">
                  Campaign Focus
                </div>
                {state.targetingCooldown && state.targetingCooldown > 0 ? (
                  <div className="text-[10px] sm:text-xs text-slate-500 text-center italic">
                    {state.targetingCooldown} week{state.targetingCooldown !== 1 ? 's' : ''} until available
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-1 justify-center">
                      {VALUES.map(axis => {
                        const ax = AXIS_LABELS[axis];
                        const isTargeted = state.targetedAxis === axis;
                        return (
                          <button
                            key={axis}
                            onClick={() => actions.setTargetedAxis(isTargeted ? null : axis)}
                            aria-pressed={isTargeted}
                            className={`text-[10px] sm:text-xs px-2 py-1 rounded-full border transition-all duration-200 ${
                              isTargeted
                                ? 'border-yellow-400 bg-yellow-900/40 text-yellow-200 font-bold'
                                : 'border-slate-600 bg-slate-800/40 text-slate-400 hover:border-slate-500 hover:text-slate-300'
                            }`}
                            title={isTargeted ? `Targeting: ${ax.low} ↔ ${ax.high}` : `Target ${ax.low} ↔ ${ax.high} events`}
                          >
                            {ax.label}
                          </button>
                        );
                      })}
                    </div>
                    {state.targetedAxis && (
                      <div className="text-[9px] text-yellow-400/70 text-center mt-1.5 italic">
                        Events about {AXIS_LABELS[state.targetedAxis].label} are more likely
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6">
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4">
            <IdeologyScatterPlot
              candidates={state.candidates}
              title="Party Ideology Map"
              publicMood={VALUES.map((key) => state.countryData.vals[key])}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-lg border border-slate-700 bg-slate-900/80 px-4 py-3 text-sm text-slate-300">
          <span role="status">{saveStatus[autosaveStatus]}</span>
          <button type="button" className="setup-secondary px-3 py-1 text-sm" onClick={() => exportSaveGame(state)}>
            Export save file
          </button>
          <a href="https://discord.gg/Chjh4VhpEf" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300">
            Join Discord
          </a>
        </div>

        <div className="text-center text-xs text-slate-400 space-y-1 mt-6">
          <p>Political Playground © 2025-2026</p>
          <p>Fictional election simulator.</p>
          <p>Created by <a href="https://indigo.spot">Indigo Nolan</a></p>
          <p>Version {VERSION}</p>
        </div>

      </div>
      <PollingGraphModal
          open={showPollingGraph}
          onClose={() => setShowPollingGraph(false)}
          state={state}
        />
    </div>
  );
}
