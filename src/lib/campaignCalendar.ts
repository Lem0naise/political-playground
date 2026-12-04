const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export const WEEKS_PER_CAMPAIGN_YEAR = 52;

export function campaignWeekAt(completedCampaignWeeks: number | undefined, termWeek: number) {
  return (completedCampaignWeeks ?? 0) + termWeek;
}

// Each quarter has 13 weeks. The first playable poll is campaign week 1.
export function campaignDate(week: number) {
  const elapsed = Math.max(0, week - 1);
  const year = Math.floor(elapsed / WEEKS_PER_CAMPAIGN_YEAR) + 1;
  const weekInYear = elapsed % WEEKS_PER_CAMPAIGN_YEAR;
  const weekInQuarter = weekInYear % 13;
  const monthInQuarter = Math.min(2, Math.floor(weekInQuarter / 4));
  const month = MONTHS[Math.floor(weekInYear / 13) * 3 + monthInQuarter];
  return `Y${year} ${month} W${weekInQuarter - monthInQuarter * 4 + 1}`;
}
