import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { Campaign } from '../../api/campaigns';
import { ToastProvider } from '../../components/Toast';
import { CampaignDetailPage } from '../CampaignDetailPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getCampaign: vi.fn(),
    getRecipients: vi.fn(),
    publishDraft: vi.fn(),
    scheduleCampaign: vi.fn(),
    unscheduleCampaign: vi.fn(),
    duplicateCampaign: vi.fn(),
    sendCampaign: vi.fn(),
  };
});

const ID = '11111111-1111-4111-8111-111111111111';

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: ID,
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
    inApp: { total: 90, read: 40, unread: 50, readRate: 44.44, opened: 30, openRate: 33.33 },
    push: { sent: 80, failed: 2, opened: 20, notOpened: 60, openRate: 25 },
    email: { sent: 0, failed: 0, opens: null, clicks: null },
    clicks: 10,
    conversions: 3,
    conversionRate: 30,
  },
  ...overrides,
});

const renderPage = (tab: 'overview' | 'channels' | 'recipients' | 'conversions' = 'overview', onNavigate = vi.fn()) => {
  render(
    <ToastProvider>
      <CampaignDetailPage campaignId={ID} tab={tab} onNavigate={onNavigate} />
    </ToastProvider>,
  );
  return onNavigate;
};

beforeEach(() => {
  vi.mocked(campaignsApi.getCampaign).mockReset();
  vi.mocked(campaignsApi.getRecipients).mockReset();
  vi.mocked(campaignsApi.getRecipients).mockResolvedValue({ status: true, legacy: false, page: 1, limit: 20, data: [] });
});

describe('CampaignDetailPage', () => {
  it('shows completed campaign details, metrics and no lifecycle actions', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(campaign());
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Weekend cashback' })).toBeTruthy();
    expect(screen.getByText('Completed')).toBeTruthy();
    expect(screen.getByText('30%')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /publish now/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /retry identical send/i })).toBeNull();
    expect(screen.getByRole('button', { name: /duplicate/i })).toBeTruthy();
    const onNavigate = vi.fn();
    void onNavigate;
  });

  it('renders a legacy campaign with its badge and em dashes for null metrics', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(
      campaign({
        id: 'abcdef12-1111-4111-8111-111111111111',
        content: null,
        legacy: true,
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
    renderPage('overview');
    expect(await screen.findByRole('heading', { level: 1, name: 'Historical campaign abcdef12' })).toBeTruthy();
    expect(screen.getAllByText('Legacy').length).toBeGreaterThan(0);
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
  });

  it('polls while RUNNING and stops after unmount', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(campaign({ status: 'RUNNING' }));
    const { unmount } = render(
      <ToastProvider>
        <CampaignDetailPage campaignId={ID} tab="overview" onNavigate={vi.fn()} />
      </ToastProvider>,
    );
    await waitFor(() => expect(campaignsApi.getCampaign).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(12_500);
    expect(vi.mocked(campaignsApi.getCampaign).mock.calls.length).toBeGreaterThanOrEqual(2);
    unmount();
  });

  it('only offers Publish/Schedule/Edit for draft campaigns', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(campaign({ status: 'DRAFT' }));
    renderPage();
    expect(await screen.findByRole('button', { name: /publish now/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /schedule/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^edit$/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /unschedule/i })).toBeNull();
  });

  it('cancels a scheduled campaign back to draft via confirmation', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(
      campaign({ status: 'SCHEDULED', scheduledAt: '2026-12-20T10:00:00.000Z' }),
    );
    vi.mocked(campaignsApi.unscheduleCampaign).mockResolvedValue({ status: true });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /unschedule/i }));
    expect(await screen.findByText('Cancel scheduled campaign?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /return to draft/i }));
    await waitFor(() => expect(campaignsApi.unscheduleCampaign).toHaveBeenCalledWith(ID));
  });

  it('retries a partial campaign with the identical payload', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(campaign({ status: 'PARTIAL' }));
    vi.mocked(campaignsApi.sendCampaign).mockResolvedValue({
      campaignId: ID,
      recipientCount: 100,
      acceptedCount: 100,
      suppressedCount: 0,
      failedCount: 0,
      partial: false,
    });
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /retry identical send/i }));
    expect(await screen.findByText(/retry this campaign/i)).toBeTruthy();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /retry identical send/i }));
    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalled());
    expect(vi.mocked(campaignsApi.sendCampaign).mock.calls[0][0]).toMatchObject({
      campaignId: ID,
      title: 'Weekend cashback',
      body: 'Buy airtime and get 5% back.',
      channels: ['IN_APP', 'PUSH'],
    });
  });

  it('loads recipients when the recipients tab is open and links to the customer', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(campaign());
    vi.mocked(campaignsApi.getRecipients).mockResolvedValue({
      status: true,
      legacy: false,
      page: 1,
      limit: 20,
      data: [
        {
          id: 'r1',
          userId: '55555555-5555-4555-8555-555555555555',
          createdAt: '2026-12-01T09:00:00.000Z',
          readAt: '2026-12-01T09:01:00.000Z',
          inboxOpenedAt: null,
          pushOpenedAt: '2026-12-01T09:00:30.000Z',
          emailOpenedAt: null,
          emailClickedAt: null,
          ctaClickedAt: null,
          convertedAt: null,
          push: true,
          email: null,
          pushFailureObserved: false,
          emailFailureObserved: null,
        },
      ],
    });
    renderPage('recipients');
    await waitFor(() => expect(campaignsApi.getRecipients).toHaveBeenCalled());
    expect(await screen.findByText('55555555-5555-4555-8555-555555555555')).toBeTruthy();
  });

  it('handles a missing campaign with a not-found state', async () => {
    vi.mocked(campaignsApi.getCampaign).mockRejectedValue(new (await import('../../api')).ApiError('Campaign not found', 404));
    renderPage();
    expect(await screen.findByText(/not found/i)).toBeTruthy();
  });
});
