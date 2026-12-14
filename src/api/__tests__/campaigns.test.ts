import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, isNetworkError } from '../../api';
import {
  duplicateCampaign,
  getCampaign,
  getCampaigns,
  getEmailTemplates,
  getOverview,
  getRecipients,
  marketingApi,
  NotificationEndpointError,
  publishDraft,
  saveDraft,
  saveEmailTemplate,
  scheduleCampaign,
  sendCampaign,
  unscheduleCampaign,
} from '../campaigns';

type FetchCall = { url: URL; method: string; body: unknown };

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });

let calls: FetchCall[] = [];

function recordingFetch(handler: (url: URL, init: RequestInit) => Response) {
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin);
    calls.push({ url, method: init?.method || 'GET', body: init?.body });
    return handler(url, init ?? {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const JSON_HEADERS = { 'content-type': 'application/json' };

beforeEach(() => {
  calls = [];
  localStorage.clear();
  localStorage.setItem('rown.admin.access', 'access-token');
  localStorage.setItem('rown.admin.refresh', 'refresh-token');
});

const campaign = {
  id: '11111111-1111-4111-8111-111111111111',
  content: {
    title: 'Cashback',
    body: 'Buy airtime',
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
  startedAt: '2026-10-01T09:00:00.000Z',
  createdAt: '2026-10-01T08:00:00.000Z',
  updatedAt: '2026-10-01T09:05:00.000Z',
  createdByAddress: '0x1',
  recipientCount: 100,
  acceptedCount: 90,
  suppressedCount: 5,
  failedCount: 5,
  analytics: {
    inApp: { total: 90, read: 40, unread: 50, readRate: 44.44, opened: 30, openRate: 33.33 },
    push: { sent: 80, failed: 2, opened: 20, notOpened: 60, openRate: 25 },
    email: null,
    clicks: 10,
    conversions: 3,
    conversionRate: 30,
  },
};

describe('marketing campaigns API', () => {
  it('GET /overview unwraps data and passes filters as query params', async () => {
    const body = {
      status: true,
      data: {
        counts: [{ status: 'DRAFT', _count: 2 }],
        totals: { recipientCount: 100, acceptedCount: 90, suppressedCount: 5, failedCount: 5 },
        analytics: { inApp: null, push: { sent: 80, failed: 2, opened: 20, notOpened: 60, openRate: 25 }, email: null, clicks: null, conversions: null, conversionRate: null },
      },
    };
    recordingFetch(() => jsonResponse(body));
    const result = await getOverview({ from: '2026-10-01T00:00:00.000Z', status: 'COMPLETED', channel: 'PUSH', q: 'cash' });
    expect(result.counts).toEqual([{ status: 'DRAFT', _count: 2 }]);
    expect(result.totals.recipientCount).toBe(100);
    expect(calls[0].url.pathname).toBe('/admin/notifications/campaigns/overview');
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url.searchParams.get('from')).toBe('2026-10-01T00:00:00.000Z');
    expect(calls[0].url.searchParams.get('status')).toBe('COMPLETED');
    expect(calls[0].url.searchParams.get('channel')).toBe('PUSH');
    expect(calls[0].url.searchParams.get('q')).toBe('cash');
  });

  it('GET /campaigns returns the flat wrapper {page, limit, total, data}', async () => {
    recordingFetch(() => jsonResponse({ status: true, page: 2, limit: 20, total: 30, data: [campaign] }));
    const result = await getCampaigns({ page: 2, limit: 20, status: 'PARTIAL' });
    expect(result.total).toBe(30);
    expect(result.page).toBe(2);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].id).toBe(campaign.id);
    expect(calls[0].url.searchParams.get('limit')).toBe('20');
    expect(calls[0].url.searchParams.get('page')).toBe('2');
    expect(calls[0].url.searchParams.get('status')).toBe('PARTIAL');
  });

  it('GET /campaigns/:id unwraps {status, data}', async () => {
    recordingFetch(() => jsonResponse({ status: true, data: campaign }));
    const result = await getCampaign(campaign.id);
    expect(result).toEqual(campaign);
    expect(calls[0].url.pathname).toBe(`/admin/notifications/campaigns/${campaign.id}`);
  });

  it('GET /recipients returns the wrapper without a total and supports userId filter', async () => {
    recordingFetch(() =>
      jsonResponse({
        status: true,
        legacy: false,
        page: 1,
        limit: 20,
        data: [{ id: 'r1', userId: '55555555-5555-4555-8555-555555555555', createdAt: '2026-10-01T09:00:00.000Z' }],
      }),
    );
    const result = await getRecipients(campaign.id, { page: 1, limit: 20, userId: '55555555-5555-4555-8555-555555555555' });
    expect(result.legacy).toBe(false);
    expect(result.data).toHaveLength(1);
    expect(result.data[0].userId).toBe('55555555-5555-4555-8555-555555555555');
    expect('total' in result).toBe(false);
    expect(calls[0].url.searchParams.get('userId')).toBe('55555555-5555-4555-8555-555555555555');
  });

  it('POST /campaigns unwraps data processing result', async () => {
    recordingFetch(() =>
      jsonResponse({
        status: true,
        message: 'Campaign processed',
        data: { campaignId: campaign.id, recipientCount: 100, acceptedCount: 90, suppressedCount: 5, failedCount: 5, partial: true },
      }),
    );
    const payload = { campaignId: campaign.id, title: 'Title', body: 'Body', channels: ['IN_APP'] as const };
    const result = await sendCampaign({ ...payload, channels: ['IN_APP'] });
    expect(result.partial).toBe(true);
    expect(result.campaignId).toBe(campaign.id);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/admin/notifications/campaigns');
    expect(JSON.parse(String(calls[0].body))).toEqual({ campaignId: campaign.id, title: 'Title', body: 'Body', channels: ['IN_APP'] });
  });

  it('POST /drafts returns {campaignId} and a 201', async () => {
    recordingFetch(() => jsonResponse({ status: true, campaignId: campaign.id }, 201));
    const result = await saveDraft({ campaignId: campaign.id, title: 'T', body: 'B', channels: ['IN_APP'] });
    expect(result.campaignId).toBe(campaign.id);
    expect(calls[0].url.pathname).toBe('/admin/notifications/campaigns/drafts');
  });

  it('POST /:id/publish unwraps the DIRECT response body', async () => {
    recordingFetch(() =>
      jsonResponse({ campaignId: campaign.id, recipientCount: 100, acceptedCount: 90, suppressedCount: 5, failedCount: 5, partial: false }, 201),
    );
    const result = await publishDraft(campaign.id);
    expect(result.campaignId).toBe(campaign.id);
    expect(result.recipientCount).toBe(100);
    expect(calls[0].url.pathname).toBe(`/admin/notifications/campaigns/${campaign.id}/publish`);
    expect(calls[0].method).toBe('POST');
  });

  it('POST /:id/schedule sends scheduledAt and unschedule posts empty body', async () => {
    recordingFetch(() => jsonResponse({ status: true }, 201));
    await scheduleCampaign(campaign.id, '2026-12-20T10:00:00.000Z');
    expect(calls[0].url.pathname).toBe(`/admin/notifications/campaigns/${campaign.id}/schedule`);
    expect(JSON.parse(String(calls[0].body))).toEqual({ scheduledAt: '2026-12-20T10:00:00.000Z' });

    await unscheduleCampaign(campaign.id);
    expect(calls[1].url.pathname).toBe(`/admin/notifications/campaigns/${campaign.id}/unschedule`);
  });

  it('POST /:id/duplicate returns the new draft campaignId', async () => {
    recordingFetch(() => jsonResponse({ status: true, campaignId: '22222222-2222-4222-8222-222222222222' }, 201));
    const result = await duplicateCampaign(campaign.id);
    expect(result.campaignId).toBe('22222222-2222-4222-8222-222222222222');
  });

  it('GET /email-templates returns the direct array', async () => {
    recordingFetch(() =>
      jsonResponse([{ name: 'Cashback', design: { heading: 'H', footer: 'F', color: '#125937' }, updatedAt: '2026-10-01T09:00:00.000Z' }]),
    );
    const result = await getEmailTemplates();
    expect(result).toHaveLength(1);
    expect(result[0].design.color).toBe('#125937');
    expect(calls[0].url.pathname).toBe('/admin/notifications/email-templates');
  });

  it('POST /email-templates sends flat design fields and returns the direct template', async () => {
    recordingFetch(() =>
      jsonResponse({ name: 'Cashback', design: { heading: 'H', footer: 'F', color: '#125937' }, updatedAt: '2026-10-01T09:00:00.000Z' }, 201),
    );
    const result = await saveEmailTemplate({ name: 'Cashback', heading: 'H', footer: 'F', color: '#125937' });
    expect(result.name).toBe('Cashback');
    expect(JSON.parse(String(calls[0].body))).toEqual({ name: 'Cashback', heading: 'H', footer: 'F', color: '#125937' });
  });

  it('surfaces server validation messages and 409 conflicts as ApiError', async () => {
    recordingFetch(() => jsonResponse({ status: false, message: ['title should not be empty', 'body should not be empty'] }, 400));
    await expect(sendCampaign({ campaignId: campaign.id, title: '', body: '', channels: ['IN_APP'] })).rejects.toMatchObject({
      status: 400,
      serverMessages: ['title should not be empty', 'body should not be empty'],
    });

    recordingFetch(() => jsonResponse({ status: false, message: 'Campaign already exists with different content' }, 409));
    await expect(sendCampaign({ campaignId: campaign.id, title: 'T', body: 'B', channels: ['IN_APP'] })).rejects.toMatchObject({
      status: 409,
    });
  });

  it('turns network failures into a network error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    try {
      await getOverview();
      throw new Error('expected rejection');
    } catch (error) {
      expect(isNetworkError(error)).toBe(true);
    }
  });

  it('flags 404 responses that mean the endpoint is missing on an older backend', async () => {
    recordingFetch(() => jsonResponse({ status: false, message: 'Cannot POST /admin/notifications/campaigns' }, 404));
    const error = await scheduleCampaign(campaign.id, '2026-12-20T10:00:00.000Z').catch(e => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toBeInstanceOf(NotificationEndpointError);
  });

  it('exposes the same client through marketingApi', () => {
    expect(marketingApi.getCampaigns).toBe(getCampaigns);
    expect(marketingApi.sendCampaign).toBe(sendCampaign);
    expect(marketingApi.saveEmailTemplate).toBe(saveEmailTemplate);
  });
});
