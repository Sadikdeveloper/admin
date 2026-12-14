import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { CampaignResponseData, CreateNotificationCampaignRequest } from '../../api/campaigns';
import { ApiError } from '../../api';
import { ToastProvider } from '../../components/Toast';
import { CampaignsPage } from '../CampaignsPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return { ...actual, createNotificationCampaign: vi.fn() };
});

const SUMMARY: CampaignResponseData = {
  campaignId: '11111111-1111-4111-8111-111111111111',
  recipientCount: 1200,
  acceptedCount: 1150,
  suppressedCount: 40,
  failedCount: 10,
  partial: false,
};

function renderPage() {
  render(
    <ToastProvider>
      <CampaignsPage />
    </ToastProvider>,
  );
}

function currentCampaignId(): string {
  return (screen.getByLabelText('Campaign ID') as HTMLInputElement).value;
}

function localInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fillMessage(title = 'Save on your next airtime top-up', body = 'Get 5% cashback this week.') {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Body'), { target: { value: body } });
}

async function sendForm() {
  fireEvent.click(screen.getByRole('button', { name: /review & send/i }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: /send campaign/i }));
}

function lastRequest(): CreateNotificationCampaignRequest {
  const calls = vi.mocked(campaignsApi.createNotificationCampaign).mock.calls;
  return calls[calls.length - 1][0];
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(campaignsApi.createNotificationCampaign).mockResolvedValue(SUMMARY);
});

describe('CampaignsPage · composer', () => {
  it('generates a campaign ID and shows a live push preview', () => {
    renderPage();

    expect(currentCampaignId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(screen.getByText('Campaign title')).toBeTruthy();
    expect(screen.getByText('The notification body appears here.')).toBeTruthy();
    expect(screen.getByText('No image')).toBeTruthy();
  });

  it('previews the title, body, action and image as the user would see them', () => {
    renderPage();
    fillMessage();
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'OPEN_AIRTIME_PURCHASE' } });
    fireEvent.change(screen.getByLabelText('Action button label'), { target: { value: 'Buy airtime' } });
    fireEvent.change(screen.getByLabelText(/image url/i), { target: { value: 'https://cdn.rown.xyz/topup.png' } });

    const preview = within(document.querySelector('.push-card-body') as HTMLElement);
    expect(preview.getByText('Save on your next airtime top-up')).toBeTruthy();
    expect(preview.getByText('Get 5% cashback this week.')).toBeTruthy();
    expect(preview.getByText('Buy airtime')).toBeTruthy();
    expect(document.querySelector('.push-image')?.getAttribute('src')).toBe('https://cdn.rown.xyz/topup.png');
  });

  it('regenerates the campaign ID on demand', () => {
    renderPage();
    const before = currentCampaignId();
    fireEvent.click(screen.getByRole('button', { name: /generate a new campaign id/i }));
    expect(currentCampaignId()).not.toBe(before);
  });

  it('explains that the backend decides recipients', () => {
    renderPage();
    expect(screen.getByText(/backend decides recipients/i)).toBeTruthy();
    expect(screen.queryByLabelText('User IDs')).toBeNull();
  });
});

describe('CampaignsPage · validation', () => {
  it('requires a title and body', async () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /review & send/i }));

    expect(await screen.findByText('Give the campaign a title.')).toBeTruthy();
    expect(screen.getByText('Write the notification body.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(campaignsApi.createNotificationCampaign).not.toHaveBeenCalled();
  });

  it('requires a public HTTPS image URL', async () => {
    renderPage();
    fillMessage();
    fireEvent.change(screen.getByLabelText(/image url/i), { target: { value: 'http://cdn.rown.xyz/topup.png' } });
    fireEvent.click(screen.getByRole('button', { name: /review & send/i }));

    expect(await screen.findByText(/https image url/i)).toBeTruthy();
    expect(campaignsApi.createNotificationCampaign).not.toHaveBeenCalled();
  });

  it('requires the expiry to be in the future and within one year', async () => {
    renderPage();
    fillMessage();
    fireEvent.change(screen.getByLabelText(/expires at/i), {
      target: { value: localInput(new Date(Date.now() - 24 * 60 * 60 * 1000)) },
    });
    fireEvent.click(screen.getByRole('button', { name: /review & send/i }));
    expect(await screen.findByText(/expiry must be in the future/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/expires at/i), {
      target: { value: localInput(new Date(Date.now() + 400 * 24 * 60 * 60 * 1000)) },
    });
    fireEvent.click(screen.getByRole('button', { name: /review & send/i }));
    expect(await screen.findByText('The expiry must be within one year.')).toBeTruthy();
    expect(campaignsApi.createNotificationCampaign).not.toHaveBeenCalled();
  });

  it('clears an action label when the action is set back to none', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'OPEN_DATA_PURCHASE' } });
    fireEvent.change(screen.getByLabelText('Action button label'), { target: { value: 'Buy data' } });
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'NONE' } });

    expect((screen.getByLabelText('Action button label') as HTMLInputElement).value).toBe('');
  });
});

describe('CampaignsPage · payloads', () => {
  it('builds a content-only request', async () => {
    renderPage();
    fillMessage();
    fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'OPEN_AIRTIME_PURCHASE' } });
    fireEvent.change(screen.getByLabelText('Action button label'), { target: { value: 'Buy airtime' } });

    await sendForm();

    await waitFor(() => expect(campaignsApi.createNotificationCampaign).toHaveBeenCalledTimes(1));
    const request = lastRequest();
    expect(request).toEqual({
      campaignId: currentCampaignId(),
      title: 'Save on your next airtime top-up',
      body: 'Get 5% cashback this week.',
      actionType: 'OPEN_AIRTIME_PURCHASE',
      actionLabel: 'Buy airtime',
    });
    expect(request).not.toHaveProperty('audience');
    expect(request).not.toHaveProperty('userIds');
    expect(request).not.toHaveProperty('confirmAllUsers');
  });

  it('converts the local expiry to ISO-8601', async () => {
    renderPage();
    fillMessage();
    const expiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    fireEvent.change(screen.getByLabelText(/expires at/i), { target: { value: localInput(expiry) } });

    await sendForm();

    await waitFor(() => expect(campaignsApi.createNotificationCampaign).toHaveBeenCalledTimes(1));
    const sent = new Date(lastRequest().expiresAt as string);
    expect(Math.abs(sent.getTime() - expiry.getTime())).toBeLessThan(60_000);
  });

  it('ignores a double-click on the send confirmation', async () => {
    renderPage();
    fillMessage();
    fireEvent.click(screen.getByRole('button', { name: /review & send/i }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: /send campaign/i });

    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });

    await waitFor(() => expect(campaignsApi.createNotificationCampaign).toHaveBeenCalledTimes(1));
  });
});

describe('CampaignsPage · results and retries', () => {
  it('shows the processing summary after a send', async () => {
    renderPage();
    fillMessage();
    await sendForm();

    const summary = within(document.querySelector('.summary-panel') as HTMLElement);
    expect(await summary.findByText('Campaign sent')).toBeTruthy();
    expect(summary.getByText('1,200')).toBeTruthy();
    expect(summary.getByText('1,150')).toBeTruthy();
    expect(summary.getByText('40')).toBeTruthy();
    expect(summary.getByText('10')).toBeTruthy();
    expect(summary.getByText(/delivery continues asynchronously/i)).toBeTruthy();
  });

  it('flags a partial run and retries with the same campaign ID and payload', async () => {
    vi.mocked(campaignsApi.createNotificationCampaign).mockResolvedValue({ ...SUMMARY, partial: true });
    renderPage();
    fillMessage();
    await sendForm();

    expect(await screen.findByText('Partially sent')).toBeTruthy();
    const retry = screen.getByRole('button', { name: /retry same campaign/i });
    const first = lastRequest();

    fireEvent.click(retry);

    await waitFor(() => expect(campaignsApi.createNotificationCampaign).toHaveBeenCalledTimes(2));
    expect(lastRequest()).toEqual(first);
    expect(lastRequest().campaignId).toBe(first.campaignId);
  });

  it('keeps a retry available after a network failure', async () => {
    vi.mocked(campaignsApi.createNotificationCampaign)
      .mockRejectedValueOnce(new ApiError("We can't reach the Rown server right now.", 0))
      .mockResolvedValueOnce(SUMMARY);
    renderPage();
    fillMessage();
    await sendForm();

    expect((await screen.findAllByText(/can't reach the rown server/i)).length).toBeGreaterThan(0);
    const first = lastRequest();

    fireEvent.click(screen.getByRole('button', { name: /retry same campaign/i }));

    await waitFor(() => expect(campaignsApi.createNotificationCampaign).toHaveBeenCalledTimes(2));
    expect(lastRequest()).toEqual(first);
    const summary = within(document.querySelector('.summary-panel') as HTMLElement);
    expect(await summary.findByText('Campaign sent')).toBeTruthy();
  });

  it('explains a 409 and starts a fresh campaign instead of retrying', async () => {
    vi.mocked(campaignsApi.createNotificationCampaign).mockRejectedValue(
      new ApiError('This campaign ID was already used with different content.', 409),
    );
    renderPage();
    const before = currentCampaignId();
    fillMessage();
    await sendForm();

    expect((await screen.findAllByText(/already used with different content/i)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /retry same campaign/i })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'New campaign' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /start new campaign/i }));

    await waitFor(() => expect(currentCampaignId()).not.toBe(before));
    expect(screen.queryByDisplayValue('Save on your next airtime top-up')).toBeNull();
  });

  it('points a 400 validation message at the field it describes', async () => {
    vi.mocked(campaignsApi.createNotificationCampaign).mockRejectedValue(
      new ApiError('title must be shorter than or equal to 120 characters', 400, [
        'title must be shorter than or equal to 120 characters',
      ]),
    );
    renderPage();
    fillMessage();
    await sendForm();

    expect(
      (await screen.findAllByText(/title must be shorter than or equal to 120 characters/i)).length,
    ).toBeGreaterThan(0);
    expect(document.querySelector('.page-banner')).toBeNull();
    expect((screen.getByLabelText('Title') as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
  });

  it('shows a rate-limit message from the API', async () => {
    vi.mocked(campaignsApi.createNotificationCampaign).mockRejectedValue(
      new ApiError("You're making requests a bit too quickly. Please wait a moment and try again.", 429),
    );
    renderPage();
    fillMessage();
    await sendForm();

    expect((await screen.findAllByText(/too quickly/i)).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /retry same campaign/i })).toBeTruthy();
  });
});
