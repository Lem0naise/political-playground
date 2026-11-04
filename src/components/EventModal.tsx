import { Event, EventChoice, PendingEventContext, PlayerRole } from '@/types/game';
import { getPaperAssignment, getPaperStyle, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { displayChoiceText } from '@/lib/roleEngine';
import { useGame } from '@/contexts/GameContext';

interface EventModalProps {
  event: Event;
  onChoice: (choice: EventChoice) => void;
  context?: PendingEventContext | null;
  role: PlayerRole;
}

/**
 * The weekly decision, printed as a newspaper.
 *
 * For a developing story it shows the story so far (the headlines that led here)
 * and the outlet running it, so the event reads as the next chapter rather than
 * a pop-up. It is written as a newspaper: no role narration, no action tags —
 * the words a governing party and an opposition party would use are already the
 * choice text itself.
 */
export default function EventModal({ event, onChoice, context, role }: EventModalProps) {
  const { state } = useGame();

  // Prefer the outlet that carried the story; fall back to a deterministic hash
  // of the event title so the masthead is stable across re-renders.
  const paperName = context?.paperName
    ?? getPaperAssignment(state.eventVariables, state.country, event.title).name;
  const style: NewsPaperStyle = getPaperStyle(undefined, paperName);
  const description = event.description;
  const storySoFar = context?.headlines?.slice(-3) ?? [];

  return (
    <div
      className="w-full relative overflow-hidden mt-4 border shadow-lg"
      style={{
        backgroundColor: style.cardBg,
        color: style.cardFg,
        borderColor: style.accent,
        fontFamily: style.bodyFont,
      }}
    >
      {/* Newspaper Header */}
      {style.headerLayout === 'topBar' && (
        <div
          className="flex items-center justify-between px-3 py-1.5 border-b"
          style={{
            backgroundColor: style.headerBg,
            color: style.headerFg,
            borderColor: style.accent,
            fontFamily: style.headerFont,
          }}
        >
          <div className="flex items-center gap-2">
            <div className="w-2 h-2" style={{ backgroundColor: style.headerFg, borderRadius: '50%' }} />
            <span className="text-[10px] sm:text-xs font-bold tracking-wider" style={{ color: style.headerFg }}>
              {style.uppercase ? paperName.toUpperCase() : paperName} — EXCLUSIVE
            </span>
          </div>
          <span className="text-[9px] italic opacity-70" style={{ color: style.headerFg }}>
            {context?.storyTitle ? context.storyTitle : 'Breaking News'}
          </span>
        </div>
      )}

      {style.headerLayout === 'fullHeader' && (
        <div className="px-3 py-2" style={{ backgroundColor: style.headerBg, color: style.headerFg, fontFamily: style.headerFont }}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-bold tracking-wider">
              {style.uppercase ? paperName.toUpperCase() : paperName} — EXCLUSIVE
            </span>
            <span className="text-[9px] italic opacity-70">
              {context?.storyTitle ? context.storyTitle : 'Breaking News'}
            </span>
          </div>
        </div>
      )}

      {(style.headerLayout !== 'topBar' && style.headerLayout !== 'fullHeader') && (
        <div className="flex items-center gap-2 px-3 pt-2.5 pb-0">
          <span className="text-[10px] font-bold tracking-wide" style={{ color: style.accent, fontFamily: style.headerFont }}>
            {style.uppercase ? paperName.toUpperCase() : paperName} — EXCLUSIVE
          </span>
          <span className="text-[9px] italic opacity-50" style={{ color: style.cardFg }}>
            {context?.storyTitle ?? 'Breaking News'}
          </span>
        </div>
      )}

      {/* Story so far */}
      <div className="px-3 sm:px-5 pt-2 space-y-1.5">
        {context?.source === 'story' && context.storyTitle && (
          <div
            className="text-[9px] font-black uppercase tracking-widest"
            style={{ color: style.accent }}
          >
            {context.storyTitle}
            {context.storyWeek && context.storyTotalWeeks ? ` · week ${context.storyWeek}/${context.storyTotalWeeks}` : ''}
          </div>
        )}

        {storySoFar.length > 0 && (
          <div
            className="border-l-2 pl-2 text-[10px] leading-snug space-y-0.5"
            style={{ borderLeftColor: style.accent, opacity: 0.75 }}
          >
            <div className="font-black uppercase tracking-widest text-[8px]" style={{ color: style.accent }}>
              The story so far
            </div>
            {storySoFar.map((headline, index) => (
              <p key={index}>— {headline}</p>
            ))}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="px-3 sm:px-5 py-3 sm:py-4">
        <div className="text-center mb-4">
          <h2
            className="font-black leading-tight mb-2"
            style={{
              fontFamily: style.headlineFont,
              fontSize: style.uppercase ? '1.1rem' : '1.25rem',
              textTransform: style.uppercase ? 'uppercase' : 'none',
              letterSpacing: style.uppercase ? '0.02em' : 'normal',
              color: style.cardFg,
            }}
          >
            {event.title}
          </h2>
          <div className="w-12 h-0.5 mx-auto" style={{ backgroundColor: style.accent }} />
        </div>

        <div className="max-w-3xl mx-auto">
          <div
            className="p-3 mb-4 border-l-4"
            style={{
              borderLeftColor: style.accent,
              backgroundColor: style.cardBg === '#FFFFFF' ? '#F8F8FA' : `${style.accent}15`,
              color: style.cardFg,
            }}
          >
            <p className="text-sm sm:text-base font-normal leading-relaxed" style={{ fontFamily: style.bodyFont, opacity: 0.9 }}>
              {description}
            </p>
          </div>

          <div className="space-y-2">
            <h3
              className="text-[11px] font-bold uppercase tracking-widest mb-2"
              style={{ color: style.accent, fontFamily: style.headerFont }}
            >
              How will you respond?
            </h3>
            <div className="space-y-2">
              {event.choices.map((choice, index) => (
                <button
                  key={index}
                  onClick={() => onChoice(choice)}
                  className="w-full text-left transition-all duration-200 group relative overflow-hidden border"
                  style={{
                    backgroundColor: style.cardBg === '#FFFFFF' ? '#F0F0F4' : `${style.headerBg}15`,
                    borderColor: style.accent,
                    color: style.cardFg,
                    borderRadius: 0,
                  }}
                >
                  <div className="p-3 flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <p
                        className="font-semibold text-sm sm:text-base leading-snug mb-2"
                        style={{ fontFamily: style.bodyFont, color: style.cardFg }}
                      >
                        {displayChoiceText(choice, role)}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        {choice.boost > 20 && (
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5"
                            style={{ backgroundColor: style.accent, color: style.cardBg, border: `1px solid ${style.accent}` }}
                          >
                            MAJOR COVERAGE
                          </span>
                        )}
                        {choice.boost > 15 && choice.boost <= 20 && (
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5"
                            style={{ backgroundColor: 'transparent', color: style.accent, border: `1px solid ${style.accent}` }}
                          >
                            MODERATE COVERAGE
                          </span>
                        )}
                        {choice.boost < 0 && (
                          <span
                            className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5"
                            style={{ backgroundColor: 'transparent', color: '#b91c1c', border: '1px solid #b91c1c' }}
                          >
                            RISKY
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex-shrink-0 mt-0.5 transition-transform duration-200 group-hover:translate-x-0.5" style={{ color: style.accent }}>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom bar for bottomBar layout */}
      {style.headerLayout === 'bottomBar' && (
        <div
          className="flex items-center justify-end px-3 py-1 border-t"
          style={{
            backgroundColor: style.headerBg,
            color: style.headerFg,
            borderColor: style.accent,
            fontFamily: style.headerFont,
          }}
        >
          <span className="text-[9px] font-bold tracking-wider" style={{ color: style.headerFg }}>
            {style.uppercase ? paperName.toUpperCase() : paperName}
          </span>
        </div>
      )}
    </div>
  );
}
