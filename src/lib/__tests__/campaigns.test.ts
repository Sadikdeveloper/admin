import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Campaign, CampaignOverview } from '../../api/campaigns';
import {
  ACTION_LABEL_MAX,
  BODY_MAX,
  CAMPAIGN_ACTIONS,
  CHANNEL_VALUES,
  DEFAULT_CHANNELS,
  DEFAULT_EMAIL_COLOR,
  TITLE_MAX,
  buildCampaignRequest,
  campaignFingerprint,
  campaignTitleOf,
  emptyCampaignForm,
  emailClickRate,
  emailOpenRate,
  formatMetric,
  formatPercentage,
  formFromCampaign,
  hasRecoverableContent,
  mapServerMessages,
  newCampaignId,
  overviewKpis,
  processingSummary,
  rebuildCampaignPayload,
  statusMeta,
  totalCampaigns,
  validateCampaign,
  validateEmailDesign,
  validateScheduleAt,
  validateTemplateForm,
} from '../campaigns';
import { canAccessMarketing } from '../roles';

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';

const validForm = () => {
  const form = emptyCampaignForm(CAMPAIGN_ID);
  form.title = 'Weekend cashback';
  form.body = 'Buy airtime and get 5% back.';
  return form;
};

const campaign = (overrides: Partial<Campaign> = {}): Campaign => ({
  id: CAMPAIGN_ID,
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
  status: 'PARTIAL',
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
    inApp: null,
    push: { sent: 0, failed: 0, opened: null, notOpened: null, openRate: null },
    email: { sent: 0, failed: 0, opens: null, clicks: null },
    clicks: null,
    conversions: null,
    conversionRate: null,
  },
  ...overrides,
});

afterEach(() => {
  vi.useRealTimers();
});

describe('campaign form defaults and payload', () => {
  it('defaults channels to IN_APP + PUSH and never sends ALL', () => {
    const form = emptyCampaignForm(CAMPAIGN_ID);
    expect(form.channels).toEqual(['IN_APP', 'PUSH']);
    expect(form.channels).toEqual(DEFAULT_CHANNELS);
    const payload = buildCampaignRequest(validForm());
    expect(payload.channels).toEqual(['IN_APP', 'PUSH']);
    expect(JSON.stringify(payload)).not.toContain('ALL');
  });

  it('keeps only supported channels in the documented order', () => {
    const form = validForm();
    form.channels = ['EMAIL', 'IN_APP'];
    expect(buildCampaignRequest(form).channels).toEqual(['IN_APP', 'EMAIL']);
    expect(CHANNEL_VALUES).toEqual(['IN_APP', 'PUSH', 'EMAIL']);
  });

  it('omits actionLabel when actionType is NONE', () => {
    const form = validForm();
    form.actionType = 'NONE';
    form.actionLabel = 'Should be dropped';
    const payload = buildCampaignRequest(form);
    expect(payload.actionType).toBe('NONE');
    expect('actionLabel' in payload).toBe(false);
  });

  it('includes actionLabel for a non-NONE action and trims text', () => {
    const form = validForm();
    form.title = '  Weekend cashback  ';
    form.actionType = 'OPEN_DATA_PURCHASE';
    form.actionLabel = '  Buy Data ';
    const payload = buildCampaignRequest(form);
    expect(payload.title).toBe('Weekend cashback');
    expect(payload.actionType).toBe('OPEN_DATA_PURCHASE');
    expect(payload.actionLabel).toBe('Buy Data');
  });

  it('never includes audience selection fields', () => {
    const payload = buildCampaignRequest(validForm()) as unknown as Record<string, unknown>;
    expect(payload.audience).toBeUndefined();
    expect(payload.userIds).toBeUndefined();
    expect(payload.confirmAllUsers).toBeUndefined();
  });

  it('converts expiresAt to ISO and only includes emailTemplate when EMAIL is selected', () => {
    const form = validForm();
    form.expiresAt = '2027-01-02T10:30';
    form.emailTemplate = { heading: 'Hello', footer: 'Bye', color: '#125937' };
    expect(buildCampaignRequest(form).emailTemplate).toBeUndefined();
    expect(buildCampaignRequest(form).expiresAt).toBe(new Date('2027-01-02T10:30').toISOString());

    form.channels = ['IN_APP', 'EMAIL'];
    const payload = buildCampaignRequest(form);
    expect(payload.emailTemplate).toEqual({ heading: 'Hello', footer: 'Bye', color: '#125937' });
    expect('templateId' in payload).toBe(false);
  });

  it('has 10 documented action types', () => {
    expect(CAMPAIGN_ACTIONS).toHaveLength(10);
    expect(CAMPAIGN_ACTIONS.filter(action => action.value !== 'NONE')).toHaveLength(9);
  });

  it('generates a UUID for the idempotency key and validates it', () => {
    const id = newCampaignId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it('fingerprints identical payloads regardless of channel order, but changes when content changes', () => {
    const form = validForm();
    const a = campaignFingerprint(buildCampaignRequest(form));
    const reordered = validForm();
    reordered.channels = ['PUSH', 'IN_APP'];
    const b = campaignFingerprint(buildCampaignRequest(reordered));
    expect(a).toBe(b);

    const changed = validForm();
    changed.body = 'Different copy';
    expect(campaignFingerprint(buildCampaignRequest(changed))).not.toBe(a);
  });
});

describe('campaign validation', () => {
  it('accepts a valid form', () => {
    expect(validateCampaign(validForm())).toEqual({});
  });

  it('requires title and body within limits', () => {
    const form = validForm();
    form.title = ' '.repeat(3);
    form.body = 'x'.repeat(BODY_MAX + 1);
    const errors = validateCampaign(form);
    expect(errors.title).toBeTruthy();
    expect(errors.body).toBeTruthy();

    form.title = 'x'.repeat(TITLE_MAX + 1);
    expect(validateCampaign(form).title).toBeTruthy();
  });

  it('requires at least one channel', () => {
    const form = validForm();
    form.channels = [];
    expect(validateCampaign(form).channels).toBeTruthy();
  });

  it('rejects actionLabel when actionType is NONE and enforces its length', () => {
    const form = validForm();
    form.actionType = 'NONE';
    form.actionLabel = 'Buy';
    expect(validateCampaign(form).actionLabel).toBeTruthy();

    form.actionType = 'OPEN_REFERRALS';
    form.actionLabel = 'x'.repeat(ACTION_LABEL_MAX + 1);
    expect(validateCampaign(form).actionLabel).toBeTruthy();
  });

  it('requires a public HTTPS image URL', () => {
    const form = validForm();
    form.imageUrl = 'http://example.com/image.png';
    expect(validateCampaign(form).imageUrl).toBeTruthy();
    form.imageUrl = 'https://cdn.example.com/image.png';
    expect(validateCampaign(form).imageUrl).toBeUndefined();
  });

  it('requires expiresAt in the future and within one year', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T10:00:00.000Z'));
    const form = validForm();
    form.expiresAt = '2026-12-01T10:00';
    expect(validateCampaign(form).expiresAt).toBeTruthy();
    form.expiresAt = '2028-06-01T10:00';
    expect(validateCampaign(form).expiresAt).toBeTruthy();
    form.expiresAt = '2027-01-01T10:00';
    expect(validateCampaign(form).expiresAt).toBeUndefined();
  });

  it('validates the email design only when EMAIL is selected', () => {
    const form = validForm();
    form.emailTemplate = { heading: 'Hi', footer: '', color: 'not-a-color' };
    expect(validateEmailDesign(form)).toEqual({});

    form.channels = ['EMAIL'];
    const errors = validateEmailDesign(form);
    expect(errors.emailFooter).toBeTruthy();
    expect(errors.emailColor).toBeTruthy();

    form.emailTemplate = { heading: '', footer: '', color: DEFAULT_EMAIL_COLOR };
    expect(validateEmailDesign(form)).toEqual({});
  });

  it('validates schedule time against lead time, one-year cap and expiry', () => {
    const now = new Date('2026-12-14T10:00:00.000Z').getTime();
    const local = (offsetMs: number) => new Date(now + offsetMs);
    const toInput = (date: Date) => {
      const pad = (v: number) => String(v).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };
    expect(validateScheduleAt('', { now })).toBeTruthy();
    expect(validateScheduleAt(toInput(new Date(now + 5_000)), { now })).toBeTruthy();
    expect(validateScheduleAt(toInput(local(2 * 365 * 24 * 3600 * 1000)), { now })).toBeTruthy();
    expect(validateScheduleAt(toInput(local(3600_000)), { now })).toBeNull();
    expect(
      validateScheduleAt(toInput(local(3600_000)), { now, expiresAt: new Date(now + 1800_000).toISOString() }),
    ).toBeTruthy();
  });

  it('maps server messages back to fields', () => {
    const errors = mapServerMessages([
      'title should not be empty',
      'body must be shorter than or equal to 2000 characters',
      'actionLabel must not be provided when actionType is NONE',
    ]);
    expect(errors.title).toContain('title');
    expect(errors.body).toContain('body');
    expect(errors.actionLabel).toContain('actionLabel');
  });

  it('validates template forms: name pattern, heading/footer required, HEX colour', () => {
    const valid = { name: 'Cashback Promotion', heading: 'Hi', footer: 'Bye', color: '#125937' };
    expect(validateTemplateForm(valid)).toEqual({});
    expect(validateTemplateForm({ ...valid, name: '-bad' }).templateName).toBeTruthy();
    expect(validateTemplateForm({ ...valid, name: 'x'.repeat(61) }).templateName).toBeTruthy();
    expect(validateTemplateForm({ ...valid, heading: '' }).emailHeading).toBeTruthy();
    expect(validateTemplateForm({ ...valid, footer: '' }).emailFooter).toBeTruthy();
    expect(validateTemplateForm({ ...valid, color: '#12593' }).emailColor).toBeTruthy();
    expect(validateTemplateForm({ ...valid, color: 'green' }).emailColor).toBeTruthy();
  });
});

describe('status rules and derived values', () => {
  it('exposes labels for every status', () => {
    expect(statusMeta('DRAFT').label).toBe('Draft');
    expect(statusMeta('SCHEDULED').label).toBe('Scheduled');
    expect(statusMeta('COMPLETED').label).toBe('Completed');
    expect(statusMeta('PARTIAL').label).toBe('Partially Processed');
  });

  it('shows null metrics as an em dash and measured zeros as 0', () => {
    expect(formatMetric(null)).toBe('—');
    expect(formatMetric(undefined)).toBe('—');
    expect(formatMetric(0)).toBe('0');
    expect(formatMetric(12840)).toBe('12,840');
    expect(formatPercentage(null)).toBe('—');
    expect(formatPercentage(0)).toBe('0%');
    expect(formatPercentage(33.33)).toBe('33.33%');
  });

  it('computes email rates only when sends exist and values are present', () => {
    expect(emailOpenRate(null)).toBeNull();
    expect(emailOpenRate({ sent: 0, failed: 0, opens: 5, clicks: 1 })).toBeNull();
    expect(emailOpenRate({ sent: 200, failed: 0, opens: null, clicks: 5 })).toBeNull();
    expect(emailOpenRate({ sent: 200, failed: 0, opens: 50, clicks: 10 })).toBe(25);
    expect(emailClickRate({ sent: 200, failed: 0, opens: 50, clicks: 10 })).toBe(5);
    expect(emailClickRate({ sent: 200, failed: 0, opens: 50, clicks: null })).toBeNull();
  });

  it('uses a fallback title for legacy campaigns', () => {
    expect(campaignTitleOf({ id: CAMPAIGN_ID, content: null })).toBe(`Historical campaign ${CAMPAIGN_ID.slice(0, 8)}`);
    expect(campaignTitleOf({ id: CAMPAIGN_ID, content: campaign().content })).toBe('Weekend cashback');
  });

  it('states whether content is recoverable', () => {
    expect(hasRecoverableContent({ content: null })).toBe(false);
    expect(hasRecoverableContent({ content: campaign().content })).toBe(true);
  });

  it('rebuilds the identical payload for a retryable partial campaign', () => {
    const payload = rebuildCampaignPayload(campaign());
    expect(payload).toEqual({
      campaignId: CAMPAIGN_ID,
      title: 'Weekend cashback',
      body: 'Buy airtime and get 5% back.',
      channels: ['IN_APP', 'PUSH'],
      actionType: 'OPEN_AIRTIME_PURCHASE',
      actionLabel: 'Buy Airtime',
    });
  });

  it('returns null when a retry payload cannot be reconstructed (legacy, missing channels or expired)', () => {
    expect(rebuildCampaignPayload(campaign({ content: null }))).toBeNull();
    expect(rebuildCampaignPayload(campaign({ channels: [] }))).toBeNull();
    const expired = campaign({
      content: { ...campaign().content!, expiresAt: '2020-01-01T00:00:00.000Z' },
    });
    expect(rebuildCampaignPayload(expired)).toBeNull();
  });

  it('keeps the same campaignId on rebuild so the retry is idempotent', () => {
    const original = rebuildCampaignPayload(campaign());
    const again = rebuildCampaignPayload(campaign());
    expect(original).not.toBeNull();
    expect(campaignFingerprint(original!)).toBe(campaignFingerprint(again!));
  });

  it('summarises processing results, partial vs complete', () => {
    const partial = processingSummary({ recipientCount: 100, acceptedCount: 90, suppressedCount: 5, failedCount: 5, partial: true });
    expect(partial.title).toMatch(/partially/i);
    expect(partial.detail).toContain('5');
    const complete = processingSummary({ recipientCount: 100, acceptedCount: 100, suppressedCount: 0, failedCount: 0, partial: false });
    expect(complete.title).toMatch(/success/i);
    expect(complete.detail).toContain('100');
  });

  it('derives overview KPIs and totals', () => {
    const overview: CampaignOverview = {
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
    };
    expect(totalCampaigns(overview.counts)).toBe(9);
    const kpis = overviewKpis(overview)!;
    expect(kpis.totalCampaigns).toBe(9);
    expect(kpis.completed).toBe(4);
    expect(kpis.scheduled).toBe(2);
    expect(kpis.partial).toBe(1);
    expect(kpis.recipients).toBe(900);
    expect(kpis.emailOpenRate).toBe(25);
    expect(kpis.emailClickRate).toBe(5);
    expect(kpis.conversions).toBe(12);
    expect(overviewKpis(null)).toBeNull();
  });

  it('fills in a form from a campaign for edit and duplicate', () => {
    const form = formFromCampaign(campaign());
    expect(form.campaignId).toBe(CAMPAIGN_ID);
    expect(form.title).toBe('Weekend cashback');
    expect(form.channels).toEqual(['IN_APP', 'PUSH']);
    expect(form.actionType).toBe('OPEN_AIRTIME_PURCHASE');
    expect(form.actionLabel).toBe('Buy Airtime');
    expect(form.emailTemplate.color).toBe(DEFAULT_EMAIL_COLOR);
  });
});

describe('marketing roles', () => {
  it('allows ADMIN and SUPER_ADMIN only', () => {
    expect(canAccessMarketing('ADMIN')).toBe(true);
    expect(canAccessMarketing('SUPER_ADMIN')).toBe(true);
    expect(canAccessMarketing('ANALYST')).toBe(false);
    expect(canAccessMarketing(null)).toBe(false);
  });
});
