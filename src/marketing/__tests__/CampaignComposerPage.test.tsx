import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { Campaign } from '../../api/campaigns';
import { ApiError } from '../../api';
import { ToastProvider } from '../../components/Toast';
import { CampaignComposerPage } from '../CampaignComposerPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getCampaign: vi.fn(),
    getEmailTemplates: vi.fn(),
    saveDraft: vi.fn(),
    sendCampaign: vi.fn(),
    publishDraft: vi.fn(),
    scheduleCampaign: vi.fn(),
  };
});

const ID = '11111111-1111-4111-8111-111111111111';

const draft = (overrides: Partial<Campaign> = {}): Campaign => ({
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
  status: 'DRAFT',
  scheduledAt: null,
  startedAt: null,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T09:05:00.000Z',
  createdByAddress: '0x1111111111111111111111111111111111111111',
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

const templates = [
  {
    name: 'Cashback Promotion',
    design: { heading: 'Enjoy More with Rown', footer: 'Thank you for choosing Rown.', color: '#125937' },
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
];

const renderComposer = (campaignId: string | null = null, onNavigate = vi.fn()) => {
  render(
    <ToastProvider>
      <CampaignComposerPage campaignId={campaignId} onNavigate={onNavigate} />
    </ToastProvider>,
  );
  return onNavigate;
};

async function fillValidCampaign() {
  fireEvent.change(await screen.findByLabelText('Title'), { target: { value: 'Weekend cashback' } });
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Buy airtime and get 5% back.' } });
}

beforeEach(() => {
  Object.values(campaignsApi).forEach(fn => {
    if (typeof fn === 'function' && 'mockReset' in fn) (fn as unknown as { mockReset: () => void }).mockReset();
  });
  vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue(templates);
});

describe('CampaignComposerPage — new campaign', () => {
  it('defaults to IN_APP + PUSH channels and supports Select All', async () => {
    renderComposer();
    await screen.findByLabelText('Title');
    const inApp = screen.getByRole('checkbox', { name: /in-app/i }) as HTMLInputElement;
    const push = screen.getByRole('checkbox', { name: /push/i }) as HTMLInputElement;
    const email = screen.getByRole('checkbox', { name: /email/i }) as HTMLInputElement;
    expect(inApp.checked).toBe(true);
    expect(push.checked).toBe(true);
    expect(email.checked).toBe(false);

    fireEvent.click(screen.getByRole('checkbox', { name: /select all/i }));
    expect(email.checked).toBe(true);

    fireEvent.click(screen.getByRole('checkbox', { name: /select all/i }));
    expect(inApp.checked).toBe(false);
    expect(push.checked).toBe(false);
    expect(email.checked).toBe(false);
  });

  it('validates required fields before opening the confirmation', async () => {
    renderComposer();
    await screen.findByLabelText('Title');
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));
    expect(await screen.findByText(/give the campaign a title/i)).toBeTruthy();
    expect(campaignsApi.sendCampaign).not.toHaveBeenCalled();
  });

  it('sends the exact documented payload, omitting actionLabel for NONE', async () => {
    vi.mocked(campaignsApi.sendCampaign).mockResolvedValue({
      campaignId: ID,
      recipientCount: 100,
      acceptedCount: 100,
      suppressedCount: 0,
      failedCount: 0,
      partial: false,
    });
    renderComposer();
    await fillValidCampaign();
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/send this campaign/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));

    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(campaignsApi.sendCampaign).mock.calls[0][0];
    expect(payload).toMatchObject({
      title: 'Weekend cashback',
      body: 'Buy airtime and get 5% back.',
      channels: ['IN_APP', 'PUSH'],
      actionType: 'NONE',
    });
    expect(payload.campaignId).toMatch(/^[0-9a-f-]{36}$/);
    expect('actionLabel' in payload).toBe(false);
    expect('audience' in payload).toBe(false);
    expect('confirmAllUsers' in payload).toBe(false);
  });

  it('reuses the same campaignId when retrying after a network failure', async () => {
    vi.mocked(campaignsApi.sendCampaign)
      .mockRejectedValueOnce(new ApiError('Network error', 0))
      .mockResolvedValueOnce({
        campaignId: ID,
        recipientCount: 100,
        acceptedCount: 100,
        suppressedCount: 0,
        failedCount: 0,
        partial: false,
      });
    renderComposer();
    await fillValidCampaign();
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));
    let dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));
    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalledTimes(1));
    const firstId = vi.mocked(campaignsApi.sendCampaign).mock.calls[0][0].campaignId;

    const retry = await screen.findByRole('button', { name: /retry identical send/i });
    fireEvent.click(retry);
    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalledTimes(2));
    expect(vi.mocked(campaignsApi.sendCampaign).mock.calls[1][0].campaignId).toBe(firstId);
  });

  it('saves a draft and navigates to the edit view', async () => {
    vi.mocked(campaignsApi.saveDraft).mockResolvedValue({ status: true, campaignId: ID });
    const onNavigate = renderComposer();
    await fillValidCampaign();
    fireEvent.click(screen.getByRole('button', { name: /save draft/i }));
    await waitFor(() => expect(campaignsApi.saveDraft).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(campaignsApi.saveDraft).mock.calls[0][0];
    expect(payload.title).toBe('Weekend cashback');
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-edit', campaignId: ID }));
  });

  it('applies a template design snapshot instead of sending a template name', async () => {
    renderComposer();
    await fillValidCampaign();
    fireEvent.click(screen.getByRole('checkbox', { name: /email/i }));
    const select = await screen.findByLabelText('Email template');
    fireEvent.change(select, { target: { value: 'Cashback Promotion' } });
    expect((screen.getByLabelText('Email heading') as HTMLInputElement).value).toBe('Enjoy More with Rown');
    expect((screen.getByLabelText('Email footer') as HTMLInputElement).value).toBe('Thank you for choosing Rown.');

    vi.mocked(campaignsApi.sendCampaign).mockResolvedValue({
      campaignId: ID,
      recipientCount: 1,
      acceptedCount: 1,
      suppressedCount: 0,
      failedCount: 0,
      partial: false,
    });
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));
    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalled());
    const payload = vi.mocked(campaignsApi.sendCampaign).mock.calls[0][0];
    expect(payload.emailTemplate).toEqual({
      heading: 'Enjoy More with Rown',
      footer: 'Thank you for choosing Rown.',
      color: '#125937',
    });
    expect('templateId' in payload).toBe(false);
    expect('templateName' in payload).toBe(false);
  });

  it('surfaces a 409 conflict as a recoverable state offering a new campaign ID', async () => {
    vi.mocked(campaignsApi.sendCampaign).mockRejectedValue(
      new ApiError('Campaign already exists with different content', 409),
    );
    renderComposer();
    await fillValidCampaign();
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));
    await waitFor(() => expect(campaignsApi.sendCampaign).toHaveBeenCalled());
    expect(await screen.findByText(/server refused this campaign id/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /use a new campaign id/i })).toBeTruthy();
  });
});

describe('CampaignComposerPage — edit draft', () => {
  it('loads the draft and publishes it via the publish endpoint', async () => {
    vi.mocked(campaignsApi.getCampaign).mockResolvedValue(draft());
    vi.mocked(campaignsApi.saveDraft).mockResolvedValue({ status: true, campaignId: ID });
    vi.mocked(campaignsApi.publishDraft).mockResolvedValue({
      campaignId: ID,
      recipientCount: 100,
      acceptedCount: 100,
      suppressedCount: 0,
      failedCount: 0,
      partial: false,
    });
    renderComposer(ID);
    await waitFor(() => expect(campaignsApi.getCampaign).toHaveBeenCalledWith(ID));
    const title = (await screen.findByLabelText('Title')) as HTMLInputElement;
    expect(title.value).toBe('Weekend cashback');
    fireEvent.click(screen.getByRole('button', { name: /send campaign/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));
    await waitFor(() => expect(campaignsApi.publishDraft).toHaveBeenCalledWith(ID));
  });
});
