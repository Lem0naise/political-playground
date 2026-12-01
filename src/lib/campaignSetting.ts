const HISTORICAL_OR_DYSTOPIAN = new Set([
  'ROMAN EMPIRE 117 AD', 'SOVIET UNION 1925', 'SOVIET UNION 1991', 'YUGOSLAVIA 1990', 'AIRSTRIP ONE',
]);

export function matchesCampaignSetting(
  content: { modern?: boolean; countries?: string[] }, country: string,
) {
  return (!content.modern || !HISTORICAL_OR_DYSTOPIAN.has(country))
    && (!content.countries || content.countries.includes(country));
}
