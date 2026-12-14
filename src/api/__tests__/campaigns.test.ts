import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiBase, isNetworkError } from '../../api';
import { NotificationEndpointError, createNotificationCampaign } from '../campaigns';
import type { CreateNotificationCampaignRequest } from '../campaigns';

type FetchCall = { url: URL; method: string; body: unknown; headers: Headers };

const jsonResponse = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } });

let calls: FetchCall[] = [];

function recordingFetch(handler: (url: URL, init: RequestInit) => Response) {
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input), window.location.origin);
    calls.push({ url, method: init?.method || 'GET', body: init?.body, headers: init?.headers as Headers });
    return handler(url, init ?? {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const REQUEST: CreateNotificationCampaignRequest = {
  campaignId: '11111111-1111-4111-8111-111111111111',
  title: 'Save on your next airtime top-up',
  body: 'Get 5% cashback when you buy airtime this week.',
  actionType: 'OPEN_AIRTIME_PURCHASE',
  actionLabel: 'Buy airtime',
  imageUrl: 'https://cdn.rown.xyz/campaigns/topup.png',
  expiresAt: '2027-01-14T09:00:00.000Z',
};

const SUMMARY = {
  campaignId: '11111111-1111-4111-8111-111111111111',
  recipientCount: 1200,
  acceptedCount: 1150,
  suppressedCount: 40,
  failedCount: 10,
  partial: true,
};

beforeEach(() => {
  calls = [];
  localStorage.clear();
  localStorage.setItem('rown.admin.access', 'access-token');
  localStorage.setItem('rown.admin.refresh', 'refresh-token');
});

describe('createNotificationCampaign', () => {
  it('posts content only and unwraps the envelope', async () => {
    recordingFetch(() => jsonResponse({ status: true, message: 'Campaign accepted', data: SUMMARY }));

    const result = await createNotificationCampaign(REQUEST);

    expect(calls[0].method).toBe('POST');
    expect(calls[0].url.pathname).toBe('/admin/notifications/campaigns');
    expect(calls[0].url.search).toBe('');
    expect(calls[0].headers.get('Authorization')).toBe('Bearer access-token');
    expect(calls[0].headers.get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(calls[0].body))).toEqual(REQUEST);
    expect(result.acceptedCount).toBe(1150);
    expect(result.partial).toBe(true);
  });

  it('never sends audience, userIds or confirmAllUsers', async () => {
    recordingFetch(() => jsonResponse({ data: SUMMARY }));
    await createNotificationCampaign(REQUEST);

    const body = JSON.parse(String(calls[0].body));
    expect(body).not.toHaveProperty('audience');
    expect(body).not.toHaveProperty('userIds');
    expect(body).not.toHaveProperty('confirmAllUsers');
  });

  it('accepts a bare data payload from an older proxy', async () => {
    recordingFetch(() => jsonResponse(SUMMARY));
    const result = await createNotificationCampaign(REQUEST);
    expect(result.campaignId).toBe(SUMMARY.campaignId);
  });

  it('omits optional fields that are empty', async () => {
    recordingFetch(() => jsonResponse({ data: SUMMARY }));
    await createNotificationCampaign({
      campaignId: '22222222-2222-4222-8222-222222222222',
      title: 'A simple note',
      body: 'Just checking in.',
    });

    const body = JSON.parse(String(calls[0].body));
    expect(body).toEqual({
      campaignId: '22222222-2222-4222-8222-222222222222',
      title: 'A simple note',
      body: 'Just checking in.',
    });
    expect(body).not.toHaveProperty('actionLabel');
    expect(body).not.toHaveProperty('imageUrl');
    expect(body).not.toHaveProperty('expiresAt');
  });

  it('uses a relative path by default so a remote browser never calls localhost', async () => {
    const fetchMock = recordingFetch(() => jsonResponse({ data: SUMMARY }));
    await createNotificationCampaign(REQUEST);
    expect(apiBase).toBe('');
    expect(fetchMock.mock.calls[0][0]).toBe('/admin/notifications/campaigns');
  });
});

describe('campaign errors', () => {
  it('passes a 400 validation array through as readable field messages', async () => {
    recordingFetch(() =>
      jsonResponse(
        {
          statusCode: 400,
          message: ['title must be shorter than or equal to 120 characters', 'body must be shorter than or equal to 2000 characters'],
          error: 'Bad Request',
        },
        400,
      ),
    );

    const error = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(400);
    expect(error.serverMessages).toHaveLength(2);
    expect(error.message).toContain('title must be shorter');
    expect(error.message).toContain('body must be shorter');
  });

  it('explains a forbidden role (403) and a rate limit (429)', async () => {
    recordingFetch(() => jsonResponse({ status: false, message: 'Forbidden' }, 403));
    const forbidden = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as ApiError;
    expect(forbidden.status).toBe(403);
    expect(forbidden.message.toLowerCase()).toMatch(/permission|contact your team lead/);

    calls = [];
    recordingFetch(() => jsonResponse({ message: 'Too many requests' }, 429));
    const throttled = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as ApiError;
    expect(throttled.status).toBe(429);
    expect(throttled.message.toLowerCase()).toMatch(/many requests|too many|wait|slow/);
  });

  it('turns a network failure into status 0 with an offline message', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const error = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as ApiError;
    expect(isNetworkError(error)).toBe(true);
    expect(error.message.toLowerCase()).toMatch(/internet|reach|offline|connection/);
  });

  it('explains a missing POST route instead of a refused campaign', async () => {
    recordingFetch(() =>
      jsonResponse({ statusCode: 404, message: 'Cannot POST /admin/notifications/campaigns', error: 'Not Found' }, 404),
    );
    const error = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as NotificationEndpointError;
    expect(error).toBeInstanceOf(NotificationEndpointError);
    expect(error.status).toBe(404);
    expect(error.message).toMatch(/notification campaigns API is unavailable/i);
    expect(error.message).toMatch(/notifications module|proxy/);
  });

  it('leaves an ordinary 404 alone', async () => {
    recordingFetch(() => jsonResponse({ message: 'Not Found' }, 404));
    const error = (await createNotificationCampaign(REQUEST).catch((e: unknown) => e)) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(NotificationEndpointError);
  });
});
