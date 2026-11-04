import { useGame } from '@/contexts/GameContext';
import { NewsItem, RunningStory } from '@/types/game';
import { getPaperStyle, getPriorityBadge, NewsPaperStyle } from '@/lib/newsPaperStyles';

/**
 * The weekly feed.
 *
 * Renders the running stories rail and the newspaper cards. Paper assignment,
 * ordering and caps happen in `newsroom.buildWeeklyFeed`, so this component only
 * paints what the reducer decided — mastheads therefore never reshuffle between
 * weeks or re-renders.
 */

function storyProgress(story: RunningStory, currentPoll: number): { week: number; total: number } {
  const total = Math.max(
    story.resolved && story.resolution
      ? story.resolution.week - story.startWeek + 3
      : story.endWeek - story.startWeek + 1,
    1
  );
  const week = Math.max(1, Math.min(currentPoll - story.startWeek + 1, total));
  return { week, total };
}

function StoryRail({ stories }: { stories: RunningStory[] }) {
  const { state } = useGame();
  if (stories.length === 0) return null;

  return (
    <div className="mt-1 border-b border-slate-600 pb-2" aria-label="Developing stories">
      <div className="text-[9px] font-bold tracking-[0.2em] text-red-400 uppercase mb-1">Developing</div>
      <ul className="space-y-1">
        {stories.map(story => {
          const { week, total } = storyProgress(story, state.currentPoll);
          const latest = state.politicalNews.find(item => item.storyId === story.id);
          const papers = state.politicalNews
            .filter(item => item.storyId === story.id && item.paperName)
            .map(item => item.paperName as string);
          return (
            <li key={story.id} className="flex items-baseline gap-2 text-[10px] sm:text-xs">
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full flex-shrink-0 ${story.resolved ? 'bg-slate-500' : 'bg-red-500'}`}
                aria-hidden="true"
              />
              <span className="font-bold text-slate-100 truncate">{story.title}</span>
              <span className="text-slate-400 font-mono flex-shrink-0">
                {story.resolved ? 'resolved' : `week ${week}/${total}`}
              </span>
              {latest && (
                <span className="text-slate-400 truncate hidden sm:inline">· {latest.text}</span>
              )}
              {papers.length > 0 && (
                <span className="text-[9px] text-slate-500 font-mono flex-shrink-0 ml-auto hidden md:inline">
                  {new Set(papers).size} {new Set(papers).size === 1 ? 'outlet' : 'outlets'}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NewsCard({ item }: { item: NewsItem }) {
  const style: NewsPaperStyle = getPaperStyle(item.paperKey, item.paperName);
  const paperName = item.paperName ?? 'The Daily News';
  const isCritical = item.priority === 'critical';
  const badge = getPriorityBadge(item.priority);
  const isStory = item.category === 'story' || item.category === 'outcome';
  const isOutcome = item.category === 'outcome';

  return (
    <article
      className="overflow-hidden border relative"
      style={{
        backgroundColor: style.cardBg,
        color: style.cardFg,
        borderColor: style.accent,
        fontFamily: style.bodyFont,
      }}
      aria-label={`${paperName}: ${item.text}`}
    >
      {isOutcome && (
        <div className="absolute left-0 top-0 bottom-0 w-1" style={{ backgroundColor: style.accent }} aria-hidden="true" />
      )}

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
          <span className="text-[10px] sm:text-xs font-bold tracking-wider" style={{ color: style.headerFg }}>
            {style.uppercase ? paperName.toUpperCase() : paperName}
          </span>
          {badge && (
            <span
              className="text-[8px] font-black text-white uppercase tracking-widest px-1.5 py-0.5 rounded"
              style={{ backgroundColor: badge.bg }}
            >
              {badge.label}
            </span>
          )}
        </div>
      )}

      {style.headerLayout === 'fullHeader' && (
        <div className="px-3 py-2" style={{ backgroundColor: style.headerBg, color: style.headerFg, fontFamily: style.headerFont }}>
          <div className="flex items-center justify-between">
            <span className="text-[10px] sm:text-xs font-bold tracking-wider">
              {style.uppercase ? paperName.toUpperCase() : paperName}
            </span>
            {badge && (
              <span
                className="text-[8px] font-black text-white uppercase tracking-widest px-1.5 py-0.5 rounded"
                style={{ backgroundColor: badge.bg }}
              >
                {badge.label}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="px-3 py-2.5" style={{ fontFamily: style.headlineFont }}>
        {(style.headerLayout !== 'topBar' && style.headerLayout !== 'fullHeader') && (
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[9px] font-bold tracking-wide opacity-70" style={{ fontFamily: style.headerFont, color: style.accent }}>
              {style.uppercase ? paperName.toUpperCase() : paperName}
            </span>
            {badge && (
              <span
                className="text-[8px] font-black text-white uppercase tracking-widest px-1.5 py-0.5 rounded"
                style={{ backgroundColor: badge.bg }}
              >
                {badge.label}
              </span>
            )}
          </div>
        )}

        {isStory && item.storyTitle && (
          <div className="flex items-center gap-1.5 mb-1">
            <span
              className="text-[8px] font-black uppercase tracking-widest px-1 py-0.5 border"
              style={{ color: style.accent, borderColor: style.accent }}
            >
              {isOutcome ? 'Your decision' : 'Developing story'}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wide opacity-70" style={{ color: style.accent }}>
              {item.storyTitle}
              {item.storyWeek && item.storyTotalWeeks ? ` · ${item.storyWeek}/${item.storyTotalWeeks}` : ''}
            </span>
          </div>
        )}

        <p
          className={`leading-snug ${isCritical ? 'text-sm sm:text-base font-black' : 'text-xs sm:text-sm font-bold'}`}
          style={{ textTransform: style.uppercase ? 'uppercase' : 'none', letterSpacing: style.uppercase ? '0.02em' : 'normal' }}
        >
          {item.text}
        </p>

        {item.detail && (
          <p className="mt-1.5 text-[10px] sm:text-[11px] leading-snug opacity-70" style={{ fontFamily: style.bodyFont }}>
            {item.detail}
          </p>
        )}

        {item.dateline && (
          <div className="mt-1.5 text-[8px] font-mono uppercase tracking-wider opacity-50">
            {item.dateline}
          </div>
        )}
      </div>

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
    </article>
  );
}

export default function NewsFeed() {
  const { state } = useGame();
  const stories = state.activeStories ?? [];

  if (state.politicalNews.length === 0 && stories.length === 0) return null;

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4 relative">
      <div className="absolute -top-2 -left-2 bg-red-600 border border-red-500 text-white px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase rounded shadow-lg transform -rotate-2 z-10">
        NEWS FEED
      </div>

      <StoryRail stories={stories} />

      <div className="mt-3 news-masonry">
        {state.politicalNews.map(item => (
          <NewsCard key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
