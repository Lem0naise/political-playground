import { useGame } from '@/contexts/GameContext';
import { NewsItem } from '@/types/game';
import { getPaperStyle, getPriorityBadge, NewsPaperStyle } from '@/lib/newsPaperStyles';
import { mergerOfferNewsId } from '@/lib/playerPartyPolitics';

/**
 * The weekly feed.
 *
 * Renders the newspaper cards. Paper assignment,
 * ordering and caps happen in `newsroom.buildWeeklyFeed`, so this component only
 * paints what the reducer decided — mastheads therefore never reshuffle between
 * weeks or re-renders.
 */

function NewsCard({ item, onReviewMerger }: { item: NewsItem; onReviewMerger?: () => void }) {
  const style: NewsPaperStyle = getPaperStyle(item.paperKey, item.paperName);
  const paperName = item.paperName ?? 'The Daily News';
  const isCritical = item.priority === 'critical';
  const badge = getPriorityBadge(item.priority);
  const isOutcome = item.category === 'outcome';
  const showDetail = item.category === 'local-election' || item.category === 'ambient' || item.category === 'story'
    || item.category === 'dissolution' || item.category === 'formation' || item.category === 'merger'
    || item.category === 'split' || item.category === 'polling' || isOutcome;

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

        {item.dateline && (
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider opacity-75">{item.dateline}</p>
        )}

        <p
          className={`leading-snug ${isCritical ? 'text-sm sm:text-base font-black' : 'text-xs sm:text-sm font-bold'}`}
          style={{ textTransform: style.uppercase ? 'uppercase' : 'none', letterSpacing: style.uppercase ? '0.02em' : 'normal' }}
        >
          {item.text}
        </p>

        {showDetail && item.detail && (
          <p className="mt-1.5 text-[10px] sm:text-[11px] leading-snug opacity-70" style={{ fontFamily: style.bodyFont }}>
            {item.detail}
          </p>
        )}
        {onReviewMerger && <button type="button" onClick={onReviewMerger}
          className="mt-2 rounded border border-current px-2 py-1 text-xs font-bold">Review offer</button>}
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

export default function NewsFeed({ onReviewMerger }: { onReviewMerger?: () => void }) {
  const { state } = useGame();
  const offer = state.playerPartyPolitics?.merger;
  const offerId = offer?.stage === 'offered' ? mergerOfferNewsId(offer) : undefined;
  if (state.politicalNews.length === 0) return null;

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 sm:p-4 relative">
      <div className="absolute -top-2 -left-2 bg-red-600 border border-red-500 text-white px-2 py-0.5 text-[10px] font-bold tracking-widest uppercase rounded shadow-lg transform -rotate-2 z-10">
        NEWS FEED
      </div>

      <div className="news-masonry">
        {state.politicalNews.map(item => (
          <NewsCard key={item.id} item={item} onReviewMerger={item.id === offerId ? onReviewMerger : undefined} />
        ))}
      </div>
    </div>
  );
}
