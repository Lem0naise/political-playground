import { campaignDate } from '@/lib/campaignCalendar';
import type { CampaignSummary } from '@/lib/campaignSaves';

/** One-line context for a saved campaign: country, party, date and phase. */
export function campaignSummaryLabel(campaign: CampaignSummary): string {
  return [
    campaign.country,
    campaign.party,
    campaign.campaignWeek ? campaignDate(campaign.campaignWeek) : null,
    campaign.week === 0 ? 'New term' : null,
    campaign.phase === 'results' ? 'Election results' : campaign.phase === 'coalition' ? 'Coalition talks' : null,
  ].filter(Boolean).join(' · ');
}
