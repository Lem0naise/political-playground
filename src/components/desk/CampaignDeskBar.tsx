import type { ReactNode } from 'react';
import type { GameState } from '@/types/game';
import { campaignDate, campaignWeekAt } from '@/lib/campaignCalendar';
import { getElectionWeek } from '@/lib/snapElection';
import '../../app/campaign-desk.css';

export interface CampaignDeskBarProps {
  /** Current game state; supplies poll week, election week, campaign dates and snap status. */
  state: GameState;
  /** True when `state.pendingPlayerEvent` is waiting for a decision this week. */
  currentEvent: boolean;
  /** Launch campaign (week 0) or advance to the next poll. */
  onPrimaryAction: () => void;
  /** Scroll/focus the weekly Decision Card; used while `currentEvent` is true. */
  onJumpToDecision?: () => void;
  /** Optional extra lock for the primary CTA (e.g. while a transition is in flight). */
  primaryDisabled?: boolean;
  /** Mobile-only News / Map switcher rendered under the sticky Desk Strip. */
  mobileTabs?: ReactNode;
  className?: string;
}

/**
 * Slim sticky Desk Strip + fixed mobile bottom bar.
 *
 * Shows the campaign date, progress toward election day, countdown and the one
 * primary action for the week (`LAUNCH CAMPAIGN`, `CONTINUE >`, `FINAL POLLING`,
 * or a `DECISION PENDING` jump action while a decision is waiting). Notices are
 * rendered by CampaignView, not here.
 */
export default function CampaignDeskBar({
  state,
  currentEvent,
  onPrimaryAction,
  onJumpToDecision,
  primaryDisabled = false,
  mobileTabs,
  className,
}: CampaignDeskBarProps) {
  const electionWeek = getElectionWeek(state);
  const currentPoll = state.currentPoll;
  const preCampaign = currentPoll === 0;
  const finalPoll = currentPoll > 0 && currentPoll === electionWeek - 1;
  const progressPercent = electionWeek > 1
    ? Math.max(0, Math.min(100, ((currentPoll - 1) / (electionWeek - 1)) * 100))
    : 0;
  const progressRounded = Math.round(progressPercent);
  const weeksUntilElection = Math.max(0, electionWeek - currentPoll);
  const weeksText = weeksUntilElection === 1 ? '1 week' : `${weeksUntilElection} weeks`;
  const countdownText = weeksUntilElection === 0 ? 'Election day' : `Election in ${weeksText}`;
  const compactCountdown = weeksUntilElection === 0 ? 'Election day' : `${weeksText} to election`;
  const dateLabel = campaignDate(campaignWeekAt(state.completedCampaignWeeks, Math.max(1, currentPoll)));

  const ctaClass = currentEvent
    ? 'desk-cta desk-cta-jump'
    : finalPoll
      ? 'desk-cta desk-cta-final'
      : preCampaign
        ? 'desk-cta desk-cta-launch'
        : 'desk-cta desk-cta-continue';

  const cta = currentEvent ? (
    <button
      type="button"
      className={ctaClass}
      onClick={onJumpToDecision}
      disabled={!onJumpToDecision}
      aria-label="Decision pending — jump to this week's decision"
    >
      DECISION PENDING <span aria-hidden="true">↓</span>
    </button>
  ) : (
    <button
      type="button"
      className={ctaClass}
      onClick={onPrimaryAction}
      disabled={primaryDisabled}
      aria-keyshortcuts="c Space"
      title="Advance with Space or C"
    >
      {preCampaign ? 'LAUNCH CAMPAIGN' : finalPoll ? 'FINAL POLLING' : (
        <>CONTINUE <span aria-hidden="true">&gt;</span></>
      )}
    </button>
  );

  return (
    <>
      <div className={`desk-strip-wrap${className ? ` ${className}` : ''}`}>
        <div className="desk-strip">
          <div className="desk-strip-inner">
            <div className="desk-strip-date">
              <span className="desk-date-pill site-tabular">{dateLabel}</span>
              {!preCampaign && <span className="desk-week site-tabular">Week {currentPoll} of {electionWeek}</span>}
              {preCampaign && <span className="desk-pre-chip">PRE-CAMPAIGN</span>}
              {state.snapElection && <span className="desk-snap-chip">SNAP</span>}
            </div>

            <div
              className="desk-progress"
              role="progressbar"
              aria-label="Campaign progress toward election day"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressRounded}
              aria-valuetext={`${progressRounded}% complete · ${countdownText}`}
            >
              <span className="desk-progress-fill" style={{ width: `${progressPercent}%` }} />
            </div>

            <span className="desk-countdown site-tabular">{countdownText}</span>
            {cta}
          </div>
        </div>
        {mobileTabs}
      </div>

      <div className="desk-mobile-bar">
        <div className="desk-mobile-meta">
          <span className="desk-mobile-date site-tabular">{dateLabel}</span>
          <span className="desk-mobile-weeks site-tabular">{compactCountdown}</span>
        </div>
        {cta}
      </div>
    </>
  );
}
