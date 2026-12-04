const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

// Each quarter has 13 weeks. Keep the existing poll counter as the source of time.
export function campaignDate(week: number) {
  const weekInYear = Math.max(0, week - 1) % 52;
  const weekInQuarter = weekInYear % 13;
  const monthInQuarter = Math.min(2, Math.floor(weekInQuarter / 4));
  const month = MONTHS[Math.floor(weekInYear / 13) * 3 + monthInQuarter];
  return `${month} WK ${weekInQuarter - monthInQuarter * 4 + 1}`;
}


export function datedCampaignWeek(week: number) {
  const year = Math.floor(Math.max(0, week - 1) / 52) + 1;
  return `Year ${year} · ${campaignDate(week)}`;
}
