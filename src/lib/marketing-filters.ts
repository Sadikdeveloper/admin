import type { CampaignChannel, CampaignFilters, CampaignStatus } from '../api/campaigns';

/** View state kept while an operator moves between the list and a campaign. */
export type CampaignListView = {
  q: string;
  status: CampaignStatus | '';
  channel: CampaignChannel | '';
  from: string;
  to: string;
  page: number;
};

const STORAGE_KEY = 'rown.marketing.campaigns.view';

export const EMPTY_CAMPAIGN_VIEW: CampaignListView = {
  q: '',
  status: '',
  channel: '',
  from: '',
  to: '',
  page: 1,
};

const STATUSES: CampaignStatus[] = ['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PARTIAL'];
const CHANNELS: CampaignChannel[] = ['IN_APP', 'PUSH', 'EMAIL'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function readStoredCampaignView(): CampaignListView {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY_CAMPAIGN_VIEW };
    const parsed = JSON.parse(raw) as Partial<CampaignListView>;
    return {
      q: typeof parsed.q === 'string' ? parsed.q.slice(0, 150) : '',
      status: STATUSES.includes(parsed.status as CampaignStatus) ? (parsed.status as CampaignStatus) : '',
      channel: CHANNELS.includes(parsed.channel as CampaignChannel) ? (parsed.channel as CampaignChannel) : '',
      from: typeof parsed.from === 'string' && DATE_PATTERN.test(parsed.from) ? parsed.from : '',
      to: typeof parsed.to === 'string' && DATE_PATTERN.test(parsed.to) ? parsed.to : '',
      page: Number.isFinite(parsed.page) && (parsed.page ?? 0) > 0 ? Math.floor(Number(parsed.page)) : 1,
    };
  } catch {
    // Corrupt storage must never stop the console opening.
    return { ...EMPTY_CAMPAIGN_VIEW };
  }
}

export function writeStoredCampaignView(view: CampaignListView): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(view));
  } catch {
    /* private browsing modes can refuse storage; the view simply won't persist */
  }
}

export function clearStoredCampaignView(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Only the documented query parameters, with empty values dropped. */
export function toCampaignFilters(view: Partial<CampaignListView>): CampaignFilters {
  const filters: CampaignFilters = {};
  if (view.q?.trim()) filters.q = view.q.trim().slice(0, 150);
  if (view.status) filters.status = view.status;
  if (view.channel) filters.channel = view.channel;
  if (view.from) filters.from = view.from;
  if (view.to) filters.to = view.to;
  return filters;
}

/** "Last 30 days" → inclusive `from` date and exclusive `to` date (tomorrow). */
export function presetDateRange(days: number, now: Date = new Date()): { from: string; to: string } {
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  const pad = (value: number) => String(value).padStart(2, '0');
  const fmt = (date: Date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return { from: fmt(from), to: fmt(to) };
}
