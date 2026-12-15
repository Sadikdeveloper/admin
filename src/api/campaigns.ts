import { ApiError, apiFetch, unwrapData } from '../api';

/* ------------------------------------------------------------------ */
/* Types — these mirror the backend marketing campaigns module.        */
/* See docs/admin-notification-campaigns.md for the contract, and      */
/* docs/admin-notification-campaigns.md in the backend repo for the    */
/* full endpoint reference (PR #170).                                  */
/*                                                                     */
/* The request carries content only. There is no audience field: the   */
/* backend derives recipients from each user's notification settings.  */
/* ------------------------------------------------------------------ */

export type CampaignChannel = 'IN_APP' | 'PUSH' | 'EMAIL';

export type CampaignStatus = 'DRAFT' | 'SCHEDULED' | 'RUNNING' | 'COMPLETED' | 'PARTIAL';

/**
 * A semantic intent, not a route string. The recipient app maps it to its
 * own screen, so the console never sends a deep link here. Use `NONE` (or
 * omit it) for informational campaigns.
 */
export type CampaignActionType =
  | 'NONE'
  | 'OPEN_AIRTIME_PURCHASE'
  | 'OPEN_DATA_PURCHASE'
  | 'OPEN_CRYPTO_PURCHASE'
  | 'OPEN_CRYPTO_DEPOSIT'
  | 'OPEN_FIAT_DEPOSIT'
  | 'OPEN_CRYPTO_TRANSFER'
  | 'OPEN_FIAT_TRANSFER'
  | 'OPEN_ROWN_TRANSFER'
  | 'OPEN_REFERRALS';

/** Alias kept for callers that used the earlier single-endpoint module. */
export type CampaignAction = CampaignActionType;

export interface EmailDesign {
  heading: string;
  footer: string;
  color: string;
}

export interface EmailTemplate {
  name: string;
  design: EmailDesign;
  updatedAt: string;
}

export interface SaveEmailTemplateRequest extends EmailDesign {
  name: string;
}

export interface CreateCampaignRequest {
  /** Generated once per campaign; also the idempotency key. */
  campaignId: string;
  title: string;
  body: string;
  channels?: CampaignChannel[];
  actionType?: CampaignActionType;
  actionLabel?: string;
  imageUrl?: string;
  expiresAt?: string;
  emailTemplate?: EmailDesign;
}

export type CreateNotificationCampaignRequest = CreateCampaignRequest;

export interface CampaignContent {
  title: string;
  body: string;
  actionType?: CampaignActionType | null;
  actionLabel?: string | null;
  imageUrl?: string | null;
  expiresAt?: string | null;
  emailTemplate?: EmailDesign | null;
}

export interface InAppAnalytics {
  total: number;
  read: number;
  unread: number;
  readRate: number | null;
  opened: number;
  openRate: number | null;
}

export interface PushAnalytics {
  sent: number;
  failed: number;
  opened: number | null;
  notOpened: number | null;
  openRate: number | null;
}

export interface EmailAnalytics {
  sent: number;
  failed: number;
  opens: number | null;
  clicks: number | null;
}

export interface CampaignAnalytics {
  inApp: InAppAnalytics | null;
  push: PushAnalytics;
  email: EmailAnalytics;
  clicks: number | null;
  conversions: number | null;
  conversionRate: number | null;
}

export interface Campaign {
  id: string;
  content: CampaignContent | null;
  legacy: boolean;
  channels: CampaignChannel[];
  status: CampaignStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByAddress: string;
  recipientCount: number;
  acceptedCount: number;
  suppressedCount: number;
  failedCount: number;
  analytics: CampaignAnalytics;
}

export interface CampaignFilters {
  from?: string;
  to?: string;
  q?: string;
  channel?: CampaignChannel;
  status?: CampaignStatus;
}

export interface CampaignListParams extends CampaignFilters {
  page?: number;
  limit?: number;
}

export interface CampaignListResponse {
  status: boolean;
  page: number;
  limit: number;
  total: number;
  data: Campaign[];
}

export interface CampaignDetailResponse {
  status: boolean;
  data: Campaign;
}

export interface CampaignProcessingResult {
  campaignId: string;
  /** Eligible recipients the backend evaluated at send time. */
  recipientCount: number;
  /** Accepted by the notification service — not necessarily displayed. */
  acceptedCount: number;
  suppressedCount: number;
  failedCount: number;
  /** True when some recipients were skipped or failed; safe to retry. */
  partial: boolean;
}

/** Alias kept for the original single-endpoint composer. */
export type CampaignResponseData = CampaignProcessingResult;

export interface SendCampaignResponse {
  status: boolean;
  message: string;
  data: CampaignProcessingResult;
}

export interface CampaignResponse extends SendCampaignResponse {}

export interface DraftResponse {
  status: boolean;
  campaignId: string;
}

export interface ScheduleCampaignRequest {
  scheduledAt: string;
}

export interface StatusResponse {
  status: boolean;
}

export interface CampaignOverview {
  counts: Array<{
    status: CampaignStatus;
    _count: number;
  }>;
  totals: {
    recipientCount: number | null;
    acceptedCount: number | null;
    suppressedCount: number | null;
    failedCount: number | null;
  };
  analytics: CampaignAnalytics;
}

export interface CampaignOverviewResponse {
  status: boolean;
  data: CampaignOverview;
}

export interface CampaignRecipient {
  id: string;
  userId: string;
  createdAt: string;
  readAt: string | null;
  inboxOpenedAt: string | null;
  pushOpenedAt: string | null;
  emailOpenedAt: string | null;
  emailClickedAt: string | null;
  ctaClickedAt: string | null;
  convertedAt: string | null;
  push: boolean | null;
  email: boolean | null;
  pushFailureObserved: boolean | null;
  emailFailureObserved: boolean | null;
}

export interface RecipientParams {
  page?: number;
  limit?: number;
  userId?: string;
}

export interface RecipientResponse {
  status: boolean;
  legacy: boolean;
  page: number;
  limit: number;
  data: CampaignRecipient[];
}

export interface CampaignApiError {
  statusCode: number;
  message: string | string[];
  error?: string;
  timestamp?: string;
  path?: string;
  requestId?: string;
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

const CAMPAIGNS = '/admin/notifications/campaigns';
const TEMPLATES = '/admin/notifications/email-templates';

const SUPPORTED_CHANNELS: CampaignChannel[] = ['IN_APP', 'PUSH', 'EMAIL'];
const SUPPORTED_STATUSES: CampaignStatus[] = ['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PARTIAL'];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Drops empty values so the server never sees `q=undefined`. */
function queryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (!text) continue;
    search.set(key, text);
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : '';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function positiveInt(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : value;
  return typeof parsed === 'number' && Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

function isChannel(value: unknown): value is CampaignChannel {
  return typeof value === 'string' && (SUPPORTED_CHANNELS as string[]).includes(value);
}

function isStatus(value: unknown): value is CampaignStatus {
  return typeof value === 'string' && (SUPPORTED_STATUSES as string[]).includes(value);
}

function normalizeProcessingResult(raw: unknown): CampaignProcessingResult {
  const record = isRecord(raw) ? raw : {};
  return {
    campaignId: typeof record.campaignId === 'string' ? record.campaignId : '',
    recipientCount: numberOrZero(record.recipientCount),
    acceptedCount: numberOrZero(record.acceptedCount),
    suppressedCount: numberOrZero(record.suppressedCount),
    failedCount: numberOrZero(record.failedCount),
    partial: Boolean(record.partial),
  };
}

function normalizeTemplate(raw: unknown): EmailTemplate {
  const record = isRecord(raw) ? raw : {};
  const designRecord = isRecord(record.design) ? record.design : record;
  return {
    name: typeof record.name === 'string' ? record.name : '',
    design: {
      heading: typeof designRecord.heading === 'string' ? designRecord.heading : '',
      footer: typeof designRecord.footer === 'string' ? designRecord.footer : '',
      color: typeof designRecord.color === 'string' ? designRecord.color : '',
    },
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
  };
}

function normalizeCampaign(raw: unknown): Campaign {
  const record = isRecord(raw) ? raw : {};
  const channels = Array.isArray(record.channels) ? record.channels.filter(isChannel) : [];
  return {
    ...(record as unknown as Campaign),
    channels,
  };
}

function normalizeRecipient(raw: unknown): CampaignRecipient {
  const record = isRecord(raw) ? raw : {};
  const textOrNull = (value: unknown) => (typeof value === 'string' ? value : null);
  const boolOrNull = (value: unknown) => (typeof value === 'boolean' ? value : null);
  return {
    id: typeof record.id === 'string' ? record.id : '',
    userId: typeof record.userId === 'string' ? record.userId : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
    readAt: textOrNull(record.readAt),
    inboxOpenedAt: textOrNull(record.inboxOpenedAt),
    pushOpenedAt: textOrNull(record.pushOpenedAt),
    emailOpenedAt: textOrNull(record.emailOpenedAt),
    emailClickedAt: textOrNull(record.emailClickedAt),
    ctaClickedAt: textOrNull(record.ctaClickedAt),
    convertedAt: textOrNull(record.convertedAt),
    push: boolOrNull(record.push),
    email: boolOrNull(record.email),
    pushFailureObserved: boolOrNull(record.pushFailureObserved),
    emailFailureObserved: boolOrNull(record.emailFailureObserved),
  };
}

function normalizeAnalytics(raw: unknown): CampaignAnalytics {
  const record = isRecord(raw) ? raw : {};
  const inAppRaw = isRecord(record.inApp) ? record.inApp : null;
  const pushRaw = isRecord(record.push) ? record.push : {};
  const emailRaw = isRecord(record.email) ? record.email : {};
  return {
    inApp: inAppRaw
      ? {
          total: numberOrZero(inAppRaw.total),
          read: numberOrZero(inAppRaw.read),
          unread: numberOrZero(inAppRaw.unread),
          readRate: numberOrNull(inAppRaw.readRate),
          opened: numberOrZero(inAppRaw.opened),
          openRate: numberOrNull(inAppRaw.openRate),
        }
      : null,
    push: {
      sent: numberOrZero(pushRaw.sent),
      failed: numberOrZero(pushRaw.failed),
      opened: numberOrNull(pushRaw.opened),
      notOpened: numberOrNull(pushRaw.notOpened),
      openRate: numberOrNull(pushRaw.openRate),
    },
    email: {
      sent: numberOrZero(emailRaw.sent),
      failed: numberOrZero(emailRaw.failed),
      opens: numberOrNull(emailRaw.opens),
      clicks: numberOrNull(emailRaw.clicks),
    },
    clicks: numberOrNull(record.clicks),
    conversions: numberOrNull(record.conversions),
    conversionRate: numberOrNull(record.conversionRate),
  };
}

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

/** A missing route is a setup problem, not a refused campaign. */
export class NotificationEndpointError extends ApiError {
  constructor(
    path: string,
    serverMessages: string[] = [],
    consequence = 'This does not mean your campaign was sent.',
  ) {
    super(
      `The notification campaigns API is unavailable on this server (${path}). Check that the notifications module is deployed and the API URL or /admin proxy points to the backend. ${consequence}`,
      404,
      serverMessages,
    );
    this.name = 'NotificationEndpointError';
  }
}

const MISSING_ROUTE = /^Cannot (?:GET|POST|PATCH|PUT|DELETE)\b/i;

async function marketingFetch<T>(
  path: string,
  init: RequestInit = {},
  consequence = 'No campaign data was changed.',
): Promise<T> {
  try {
    return await apiFetch<T>(path, init);
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 404 &&
      error.serverMessages.some(message => MISSING_ROUTE.test(message))
    ) {
      throw new NotificationEndpointError(path.split('?')[0], error.serverMessages, consequence);
    }
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Marketing overview, list, details                                   */
/* ------------------------------------------------------------------ */

/** GET /admin/notifications/campaigns/overview */
export async function getOverview(params: CampaignFilters = {}): Promise<CampaignOverview> {
  const body = await marketingFetch<CampaignOverviewResponse | CampaignOverview>(
    `${CAMPAIGNS}/overview${queryString({
      from: params.from,
      to: params.to,
      q: params.q,
      channel: params.channel,
      status: params.status,
    })}`,
  );
  const data: unknown = unwrapData<unknown>(body);
  const record = isRecord(data) ? data : {};
  const countsRaw = Array.isArray(record.counts) ? record.counts : [];
  const totalsRaw = isRecord(record.totals) ? record.totals : {};
  return {
    counts: countsRaw
      .filter((entry): entry is { status: CampaignStatus; _count: number } =>
        isRecord(entry) && isStatus(entry.status),
      )
      .map(entry => ({ status: entry.status, _count: numberOrZero(entry._count) })),
    totals: {
      recipientCount: numberOrNull((totalsRaw as Record<string, unknown>).recipientCount),
      acceptedCount: numberOrNull((totalsRaw as Record<string, unknown>).acceptedCount),
      suppressedCount: numberOrNull((totalsRaw as Record<string, unknown>).suppressedCount),
      failedCount: numberOrNull((totalsRaw as Record<string, unknown>).failedCount),
    },
    analytics: normalizeAnalytics((record as Record<string, unknown>).analytics),
  };
}

/** GET /admin/notifications/campaigns */
export async function getCampaigns(params: CampaignListParams = {}): Promise<CampaignListResponse> {
  const body = await marketingFetch<unknown>(
    `${CAMPAIGNS}${queryString({
      page: params.page,
      limit: params.limit,
      q: params.q,
      status: params.status,
      channel: params.channel,
      from: params.from,
      to: params.to,
    })}`,
  );
  const record = isRecord(body) ? body : {};
  const rawData = Array.isArray(record.data) ? record.data : Array.isArray(body) ? body : [];
  const limit = positiveInt(record.limit) ?? params.limit ?? 20;
  const page = positiveInt(record.page) ?? params.page ?? 1;
  const data = rawData.map(normalizeCampaign);
  const total = typeof record.total === 'number' && Number.isFinite(record.total) ? record.total : data.length;
  return {
    status: record.status !== false,
    page,
    limit,
    total,
    data,
  };
}

/** GET /admin/notifications/campaigns/:id */
export async function getCampaign(id: string): Promise<Campaign> {
  const body = await marketingFetch<CampaignDetailResponse | Campaign>(
    `${CAMPAIGNS}/${encodeURIComponent(id)}`,
  );
  const data = unwrapData<Campaign>(body);
  if (!isRecord(data) || typeof data.id !== 'string') {
    throw new ApiError('The campaign details could not be read from the server response.', 500);
  }
  return normalizeCampaign(data);
}

/* ------------------------------------------------------------------ */
/* Recipients                                                          */
/* ------------------------------------------------------------------ */

/** GET /admin/notifications/campaigns/:id/recipients */
export async function getRecipients(
  id: string,
  params: RecipientParams = {},
): Promise<RecipientResponse> {
  const body = await marketingFetch<unknown>(
    `${CAMPAIGNS}/${encodeURIComponent(id)}/recipients${queryString({
      page: params.page,
      limit: params.limit,
      userId: params.userId,
    })}`,
  );
  const record = isRecord(body) ? body : {};
  const rawData = Array.isArray(record.data) ? record.data : Array.isArray(body) ? body : [];
  return {
    status: record.status !== false,
    legacy: Boolean(record.legacy),
    page: positiveInt(record.page) ?? params.page ?? 1,
    limit: positiveInt(record.limit) ?? params.limit ?? 20,
    data: rawData.map(normalizeRecipient),
  };
}

/* ------------------------------------------------------------------ */
/* Sending, drafts, lifecycle                                          */
/* ------------------------------------------------------------------ */

/**
 * POST /admin/notifications/campaigns — create and send immediately.
 * The endpoint is rate-limited and returns a processing summary; the backend
 * decides who receives it and push delivery continues asynchronously.
 */
export async function sendCampaign(payload: CreateCampaignRequest): Promise<CampaignProcessingResult> {
  try {
    const body = await apiFetch<{ data?: unknown } | unknown>(CAMPAIGNS, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeProcessingResult(unwrapData<unknown>(body));
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 404 &&
      error.serverMessages.some(message => /^Cannot POST\b/i.test(message))
    ) {
      throw new NotificationEndpointError(CAMPAIGNS, error.serverMessages, 'This does not mean your campaign was sent.');
    }
    throw error;
  }
}

/** Backwards-compatible name for the composer's immediate-send call. */
export async function createNotificationCampaign(
  input: CreateNotificationCampaignRequest,
): Promise<CampaignProcessingResult> {
  return sendCampaign(input);
}

/** POST /admin/notifications/campaigns/drafts — save or replace a draft. */
export async function saveDraft(payload: CreateCampaignRequest): Promise<DraftResponse> {
  const body = await marketingFetch<unknown>(`${CAMPAIGNS}/drafts`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const record = isRecord(body) ? body : {};
  const inner = isRecord(record.data) ? record.data : null;
  const campaignId =
    typeof record.campaignId === 'string'
      ? record.campaignId
      : typeof inner?.campaignId === 'string'
        ? inner.campaignId
        : payload.campaignId;
  return { status: record.status !== false, campaignId };
}

/**
 * POST /admin/notifications/campaigns/:id/publish — publish a draft.
 * This endpoint returns the processing result directly (no envelope).
 */
export async function publishDraft(id: string): Promise<CampaignProcessingResult> {
  const body = await marketingFetch<unknown>(`${CAMPAIGNS}/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
  });
  const record = isRecord(body) ? body : {};
  const inner = isRecord(record.data) && 'campaignId' in record.data ? record.data : body;
  const result = normalizeProcessingResult(inner);
  return { ...result, campaignId: result.campaignId || id };
}

/** POST /admin/notifications/campaigns/:id/schedule */
export async function scheduleCampaign(id: string, scheduledAt: string): Promise<StatusResponse> {
  const body = await marketingFetch<unknown>(`${CAMPAIGNS}/${encodeURIComponent(id)}/schedule`, {
    method: 'POST',
    body: JSON.stringify({ scheduledAt }),
  });
  const record = isRecord(body) ? body : {};
  return { status: record.status !== false };
}

/** POST /admin/notifications/campaigns/:id/unschedule */
export async function unscheduleCampaign(id: string): Promise<StatusResponse> {
  const body = await marketingFetch<unknown>(`${CAMPAIGNS}/${encodeURIComponent(id)}/unschedule`, {
    method: 'POST',
  });
  const record = isRecord(body) ? body : {};
  return { status: record.status !== false };
}

/** POST /admin/notifications/campaigns/:id/duplicate — creates a new draft. */
export async function duplicateCampaign(id: string): Promise<DraftResponse> {
  const body = await marketingFetch<unknown>(`${CAMPAIGNS}/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
  });
  const record = isRecord(body) ? body : {};
  const inner = isRecord(record.data) ? record.data : null;
  const campaignId =
    typeof record.campaignId === 'string'
      ? record.campaignId
      : typeof inner?.campaignId === 'string'
        ? inner.campaignId
        : '';
  if (!campaignId) {
    throw new ApiError('The server did not return the new draft campaign ID.', 500);
  }
  return { status: record.status !== false, campaignId };
}

/* ------------------------------------------------------------------ */
/* Email templates                                                     */
/* ------------------------------------------------------------------ */

/** GET /admin/notifications/email-templates — returns an array directly. */
export async function getEmailTemplates(): Promise<EmailTemplate[]> {
  const body = await marketingFetch<unknown>(TEMPLATES);
  const record = isRecord(body) ? body : null;
  const rawList = Array.isArray(body)
    ? body
    : record && Array.isArray(record.data)
      ? (record.data as unknown[])
      : [];
  return rawList.map(normalizeTemplate).filter(template => template.name.length > 0);
}

/** POST /admin/notifications/email-templates — returns the template directly. */
export async function saveEmailTemplate(payload: SaveEmailTemplateRequest): Promise<EmailTemplate> {
  const body = await marketingFetch<unknown>(TEMPLATES, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const record = isRecord(body) ? body : {};
  const inner = isRecord(record.data) ? record.data : body;
  return normalizeTemplate(inner);
}

/** The documented API service shape, kept together for easier reuse. */
export const marketingApi = {
  getOverview,
  getCampaigns,
  getCampaign,
  getRecipients,
  sendCampaign,
  saveDraft,
  publishDraft,
  scheduleCampaign,
  unscheduleCampaign,
  duplicateCampaign,
  getEmailTemplates,
  saveEmailTemplate,
};
