import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { Campaign, CampaignOverview } from '../../api/campaigns';
import { ToastProvider } from '../../components/Toast';
import { MarketingOverviewPage } from '../MarketingOverviewPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getOverview: vi.fn(),
    getCampaigns: vi.fn(),
  };
});

const overview = (overrides: Partial<CampaignOverview> = {}): CampaignOverview => ({
  counts: [
    { status: 'DRAFT', _count: 1 },
    { status: 'SCHEDULED', _count: 2 },
    { status: 'RUNNING', _count: 1 },
    { status: 'COMPLETED', _count: 4 },
    { status: 'PARTIAL', _count: 1 },
  ],
  totals: { recipientCount: 900, acceptedCount: 800, suppressedCount: 60, failedCount: 40 },
  analytics: {
    inApp: { total: 500, read: 250, unread: 250, readRate: 50, opened: 200, openRate: 40 },
    push: { sent: 400, failed: 10, opened: 100, notOpened: 290, openRate: 25 },
    email: { sent: 200, failed: 2, opens: 50, clicks: 10 },
    clicks: 60,
    conversions: 12,
    conversionRate: 20,
  },
  ...overrides,
});

const recentCampaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: '11111111-1111-4111-8111-111111111111',
  content: {
    title: 'Weekend cashback',
    body: 'Buy airtime and get 5% back.',
    actionType: 'OPEN_AIRTIME_PURCHASE',
    actionLabel: 'Buy Airtime',
    imageUrl: null,
    expiresAt: null,
    emailTemplate: null,
  },
  legacy: false,
  channels: ['IN_APP', 'PUSH'],
  status: 'COMPLETED',
  scheduledAt: null,
  startedAt: '2026-12-01T09:00:00.000Z',
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T09:05:00.000Z',
  createdByAddress: '0x1111111111111111111111111111111111111111',
  recipientCount: 100,
  acceptedCount: 90,
  suppressedCount: 5,
  failedCount: 5,
  analytics: {
    inApp: null,
    push: { sent: 0, failed: 0, opened: null, notOpened: null, openRate: null },
    email: { sent: 0, failed: 0, opens: null, clicks: null },
    clicks: null,
    conversions: null,
    conversionRate: null,
  },
  ...overrides,
});

const renderPage = (onNavigate = vi.fn()) => {
  render(
    <ToastProvider>
      <MarketingOverviewPage onNavigate={onNavigate} />
    </ToastProvider>,
  );
  return onNavigate;
};

beforeEach(() => {
  vi.mocked(campaignsApi.getOverview).mockReset();
  vi.mocked(campaignsApi.getCampaigns).mockReset();
});

describe('MarketingOverviewPage', () => {
  it('renders KPIs derived from the overview endpoint and recent campaigns', async () => {
    vi.mocked(campaignsApi.getOverview).mockResolvedValue(overview());
    vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({
      status: true,
      page: 1,
      limit: 5,
      total: 1,
      data: [recentCampaign()],
    });
    renderPage();
    expect(await screen.findByText('Total campaigns')).toBeTruthy();
    expect(screen.getAllByText('9').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Recipients').length).toBeGreaterThan(0);
    expect(screen.getAllByText('900').length).toBeGreaterThan(0);
    expect(await screen.findByText('Weekend cashback')).toBeTruthy();
  });

  it('never fabricates a metric: null analytics render as an em dash', async () => {
    vi.mocked(campaignsApi.getOverview).mockResolvedValue(
      overview({
        totals: { recipientCount: null, acceptedCount: null, suppressedCount: null, failedCount: null },
        analytics: {
          inApp: null,
          push: { sent: 0, failed: 0, opened: null, notOpened: null, openRate: null },
          email: { sent: 0, failed: 0, opens: null, clicks: null },
          clicks: null,
          conversions: null,
          conversionRate: null,
        },
      }),
    );
    vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({
      status: true,
      page: 1,
      limit: 5,
      total: 1,
      data: [recentCampaign()],
    });
    renderPage();
    expect(await screen.findByText('Total campaigns')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('shows the empty state with a create action when there are no campaigns', async () => {
    vi.mocked(campaignsApi.getOverview).mockResolvedValue(
      overview({
        counts: [
          { status: 'DRAFT', _count: 0 },
          { status: 'SCHEDULED', _count: 0 },
          { status: 'RUNNING', _count: 0 },
          { status: 'COMPLETED', _count: 0 },
          { status: 'PARTIAL', _count: 0 },
        ],
        totals: { recipientCount: 0, acceptedCount: 0, suppressedCount: 0, failedCount: 0 },
        analytics: {
          inApp: null,
          push: { sent: 0, failed: 0, opened: null, notOpened: null, openRate: null },
          email: { sent: 0, failed: 0, opens: null, clicks: null },
          clicks: null,
          conversions: null,
          conversionRate: null,
        },
      }),
    );
    vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({ status: true, page: 1, limit: 5, total: 0, data: [] });
    const onNavigate = renderPage();
    expect(await screen.findByText(/no campaigns (yet|match these filters)/i)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /create campaign/i })[0]);
    expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-new' });
  });

  it('shows an error state with retry when the overview fails', async () => {
    vi.mocked(campaignsApi.getOverview).mockRejectedValue(new Error('Overview unavailable'));
    vi.mocked(campaignsApi.getCampaigns).mockRejectedValue(new Error('Overview unavailable'));
    renderPage();
    expect(await screen.findByText(/Overview unavailable/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /try again/i })).toBeTruthy();
  });

  it('re-queries the overview with the selected status filter', async () => {
    vi.mocked(campaignsApi.getOverview).mockResolvedValue(overview());
    vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({ status: true, page: 1, limit: 5, total: 0, data: [] });
    renderPage();
    await screen.findByText('Total campaigns');
    const statusSelect = screen.getByLabelText(/status/i, { selector: 'select' });
    fireEvent.change(statusSelect, { target: { value: 'COMPLETED' } });
    await waitFor(() => {
      const calls = vi.mocked(campaignsApi.getOverview).mock.calls;
      expect(calls.some(call => call[0]?.status === 'COMPLETED')).toBe(true);
    });
  });
});
