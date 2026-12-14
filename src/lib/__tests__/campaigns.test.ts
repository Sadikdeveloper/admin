import { describe, expect, it } from 'vitest';
import {
  ACTION_LABEL_MAX,
  BODY_MAX,
  IMAGE_URL_MAX,
  TITLE_MAX,
  buildCampaignRequest,
  campaignFingerprint,
  emptyCampaignForm,
  isHttpsUrl,
  isUuid,
  mapServerMessages,
  newCampaignId,
  validateCampaign,
} from '../campaigns';
import type { CampaignFormState } from '../campaigns';

const U1 = '11111111-1111-4111-8111-111111111111';

function form(overrides: Partial<CampaignFormState> = {}): CampaignFormState {
  return {
    ...emptyCampaignForm(U1),
    title: 'Save on your next airtime top-up',
    body: 'Get 5% cashback this week.',
    ...overrides,
  };
}

function localInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

describe('newCampaignId', () => {
  it('returns a UUID-shaped idempotency key', () => {
    expect(newCampaignId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });
});

describe('buildCampaignRequest', () => {
  it('sends only content fields', () => {
    const payload = buildCampaignRequest(form());
    expect(payload).toEqual({
      campaignId: U1,
      title: 'Save on your next airtime top-up',
      body: 'Get 5% cashback this week.',
      actionType: 'NONE',
    });
    expect(payload).not.toHaveProperty('audience');
    expect(payload).not.toHaveProperty('userIds');
    expect(payload).not.toHaveProperty('confirmAllUsers');
  });

  it('only sends optional fields that have a value', () => {
    const payload = buildCampaignRequest(form());
    expect(payload).not.toHaveProperty('actionLabel');
    expect(payload).not.toHaveProperty('imageUrl');
    expect(payload).not.toHaveProperty('expiresAt');
  });

  it('drops an action label when the action is none', () => {
    const payload = buildCampaignRequest(form({ actionLabel: 'Buy airtime' }));
    expect(payload.actionType).toBe('NONE');
    expect(payload).not.toHaveProperty('actionLabel');
  });

  it('converts the local expiry to ISO-8601', () => {
    const payload = buildCampaignRequest(form({ expiresAt: '2027-01-14T09:00' }));
    expect(payload.expiresAt).toBe(new Date('2027-01-14T09:00').toISOString());
  });
});

describe('validateCampaign', () => {
  it('accepts a complete campaign', () => {
    expect(validateCampaign(form())).toEqual({});
  });

  it('requires a title and body', () => {
    const errors = validateCampaign(form({ title: '   ', body: '' }));
    expect(errors.title).toBeTruthy();
    expect(errors.body).toBeTruthy();
  });

  it('enforces the text limits', () => {
    const errors = validateCampaign(form({ title: 'x'.repeat(TITLE_MAX + 1), body: 'y'.repeat(BODY_MAX + 1) }));
    expect(errors.title).toMatch(/120/);
    expect(errors.body).toMatch(/2000/);
  });

  it('allows an action label only with an action', () => {
    expect(validateCampaign(form({ actionType: 'NONE', actionLabel: 'Buy' })).actionLabel).toBeTruthy();
    expect(
      validateCampaign(form({ actionType: 'OPEN_REFERRALS', actionLabel: 'x'.repeat(ACTION_LABEL_MAX + 1) }))
        .actionLabel,
    ).toBeTruthy();
    expect(validateCampaign(form({ actionType: 'OPEN_REFERRALS', actionLabel: 'Invite' })).actionLabel).toBeUndefined();
  });

  it('requires a public HTTPS image URL within the length limit', () => {
    expect(validateCampaign(form({ imageUrl: 'http://example.com/a.png' })).imageUrl).toBeTruthy();
    expect(validateCampaign(form({ imageUrl: 'https://example.com/a.png' })).imageUrl).toBeUndefined();
    expect(validateCampaign(form({ imageUrl: 'x'.repeat(IMAGE_URL_MAX + 1) })).imageUrl).toBeTruthy();
  });

  it('requires a future expiry no more than a year away', () => {
    expect(validateCampaign(form({ expiresAt: '2000-01-01T00:00' })).expiresAt).toMatch(/future/i);
    expect(
      validateCampaign(form({ expiresAt: localInput(new Date(Date.now() + 400 * 24 * 60 * 60 * 1000)) })).expiresAt,
    ).toMatch(/one year/i);
    expect(
      validateCampaign(form({ expiresAt: localInput(new Date(Date.now() + 24 * 60 * 60 * 1000)) })).expiresAt,
    ).toBeUndefined();
  });

  it('rejects a malformed campaign ID', () => {
    expect(validateCampaign(form({ campaignId: 'not-a-uuid' })).campaignId).toBeTruthy();
  });

  it('accepts values exactly at the documented limits', () => {
    const state = form({
      title: 'x'.repeat(TITLE_MAX),
      body: 'y'.repeat(BODY_MAX),
      actionType: 'OPEN_REFERRALS',
      actionLabel: 'z'.repeat(ACTION_LABEL_MAX),
      imageUrl: `https://example.com/${'a'.repeat(IMAGE_URL_MAX - 20)}`,
      expiresAt: localInput(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000)),
    });
    expect(validateCampaign(state)).toEqual({});
  });

  it('rejects values just past the documented limits', () => {
    expect(validateCampaign(form({ title: 'x'.repeat(TITLE_MAX + 1) })).title).toBeTruthy();
    expect(validateCampaign(form({ body: 'y'.repeat(BODY_MAX + 1) })).body).toBeTruthy();
    expect(
      validateCampaign(form({ actionType: 'OPEN_REFERRALS', actionLabel: 'z'.repeat(ACTION_LABEL_MAX + 1) }))
        .actionLabel,
    ).toBeTruthy();
  });
});

describe('campaignFingerprint', () => {
  it('is stable for the same payload and changes with content', () => {
    const payload = buildCampaignRequest(form());
    expect(campaignFingerprint(payload)).toBe(campaignFingerprint(payload));
    expect(campaignFingerprint({ ...payload, body: 'Different' })).not.toBe(campaignFingerprint(payload));
  });
});

describe('mapServerMessages', () => {
  it('points each server message at the field it names', () => {
    const mapped = mapServerMessages([
      'title must be shorter than or equal to 120 characters',
      'actionLabel must be shorter than or equal to 60 characters',
      'imageUrl must be a valid HTTPS URL',
    ]);
    expect(mapped.title).toMatch(/title/);
    expect(mapped.actionLabel).toMatch(/actionLabel/);
    expect(mapped.imageUrl).toMatch(/imageUrl/);
  });

  it('leaves unnamed messages for the banner', () => {
    expect(mapServerMessages(['Something unexpected happened'])).toEqual({});
  });
});

describe('url and uuid guards', () => {
  it('recognises HTTPS URLs only', () => {
    expect(isHttpsUrl('https://cdn.rown.xyz/a.png')).toBe(true);
    expect(isHttpsUrl('http://cdn.rown.xyz/a.png')).toBe(false);
    expect(isHttpsUrl('not a url')).toBe(false);
  });

  it('recognises UUIDs case-insensitively', () => {
    expect(isUuid(U1)).toBe(true);
    expect(isUuid(U1.toUpperCase())).toBe(true);
    expect(isUuid('11111111-1111-4111-8111-11111111111')).toBe(false);
  });
});
