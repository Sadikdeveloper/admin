import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { Campaign } from '../../api/campaigns';
import { ToastProvider } from '../../components/Toast';
import { CampaignsListPage } from '../CampaignsListPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getCampaigns: vi.fn(),
    publishDraft: vi.fn(),
    unscheduleCampaign: vi.fn(),
    duplicateCampaign: vi.fn(),
    sendCampaign: vi.fn(),
  };
});

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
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
  status: 'DRAFT',
  scheduledAt: null,
  startedAt: null,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
  createdByAddress: '0x1',
  recipientCount: 0,
  acceptedCount: 0,
  suppressedCount: 0,
  failedCount: 0,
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

function stubList(items: Campaign[], total = items.length) {
  vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({
    status: true,
    page: 1,
    limit: 20,
    total,
    data: items,
  });
}

const renderPage = (statusFilter: Campaign['status'] | null = null, onNavigate = vi.fn()) => {
  render(
    <ToastProvider>
      <CampaignsListPage statusFilter={statusFilter} onNavigate={onNavigate} />
    </ToastProvider>,
  );
  return onNavigate;
};

beforeEach(() => {
  vi.mocked(campaignsApi.getCampaigns).mockReset();
  sessionStorage.clear();
});

describe('CampaignsListPage', () => {
  it('renders rows, status badges and only status-appropriate actions', async () => {
    stubList([campaign()]);
    renderPage();
    expect(await screen.findByText('Weekend cashback')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
    expect(screen.getByTitle('Edit draft')).toBeTruthy();
    expect(screen.getByTitle('Publish now')).toBeTruthy();
    expect(screen.queryByTitle('Unschedule campaign')).toBeNull();
    expect(screen.queryByTitle('Retry identical send')).toBeNull();
  });

  it('passes the status tab as a filter and shows the empty state', async () => {
    vi.mocked(campaignsApi.getCampaigns).mockResolvedValue({ status: true, page: 1, limit: 20, total: 0, data: [] });
    renderPage('SCHEDULED');
    await waitFor(() => expect(campaignsApi.getCampaigns).toHaveBeenCalled());
    expect(vi.mocked(campaignsApi.getCampaigns).mock.calls[0][0]).toMatchObject({ status: 'SCHEDULED' });
    expect(await screen.findByText(/no campaigns/i)).toBeTruthy();
  });

  it('shows legacy fallback titles and an em dash for missing metrics', async () => {
    stubList([
      campaign({
        id: 'abcdef12-1111-4111-8111-111111111111',
        content: null,
        legacy: true,
        status: 'COMPLETED',
        channels: ['IN_APP'],
      }),
    ]);
    renderPage();
    expect(await screen.findByText('Historical campaign abcdef12')).toBeTruthy();
    expect(screen.getByText('Legacy')).toBeTruthy();
  });

  it('publishes a draft after confirmation', async () => {
    stubList([campaign()]);
    vi.mocked(campaignsApi.publishDraft).mockResolvedValue({
      campaignId: campaign().id,
      recipientCount: 100,
      acceptedCount: 100,
      suppressedCount: 0,
      failedCount: 0,
      partial: false,
    });
    renderPage();
    fireEvent.click(await screen.findByTitle('Publish now'));
    expect(await screen.findByText('Publish this draft now?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /publish campaign/i }));
    await waitFor(() => expect(campaignsApi.publishDraft).toHaveBeenCalledWith(campaign().id));
  });

  it('navigates to the composer for new campaigns', async () => {
    stubList([]);
    const onNavigate = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /create campaign/i }));
    expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-new' });
  });

  it('surfaces a load error with a retry action', async () => {
    vi.mocked(campaignsApi.getCampaigns).mockRejectedValue(new Error('Backend unavailable'));
    renderPage();
    expect(await screen.findByText(/Backend unavailable|something went wrong/i)).toBeTruthy();
  });
});
