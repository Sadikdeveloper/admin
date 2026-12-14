import { ApiError, apiFetch, unwrapData } from '../api';

/* ------------------------------------------------------------------ */
/* Types — these mirror the backend notification campaigns module.     */
/* See docs/admin-notification-campaigns.md for the contract.          */
/*                                                                     */
/* The request carries content only. There is no audience field: the   */
/* backend derives recipients from each user's notification settings.  */
/* ------------------------------------------------------------------ */

/**
 * A semantic intent, not a route string. The recipient app maps it to its
 * own screen, so the console never sends a deep link here. Use `NONE` (or
 * omit it) for informational campaigns.
 */
export type CampaignAction =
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

export interface CreateNotificationCampaignRequest {
  /** Generated once per campaign; also the idempotency key. */
  campaignId: string;
  title: string;
  body: string;
  actionType?: CampaignAction;
  actionLabel?: string;
  imageUrl?: string;
  expiresAt?: string;
}

export interface CampaignResponseData {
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

export interface CampaignResponse {
  status: true;
  message: string;
  data: CampaignResponseData;
}

/** A missing route is a setup problem, not a refused campaign. */
export class NotificationEndpointError extends ApiError {
  constructor(path: string, serverMessages: string[] = []) {
    super(
      `The notification campaigns API is unavailable on this server (${path}). Check that the notifications module is deployed and the API URL or /admin proxy points to the backend. This does not mean your campaign was sent.`,
      404,
      serverMessages,
    );
    this.name = 'NotificationEndpointError';
  }
}

/**
 * Sends a campaign. The endpoint is rate-limited and returns a processing
 * summary; the backend decides who receives it and push delivery continues
 * asynchronously through the notification outbox.
 */
export async function createNotificationCampaign(
  input: CreateNotificationCampaignRequest,
): Promise<CampaignResponseData> {
  try {
    return unwrapData<CampaignResponseData>(
      await apiFetch<{ data?: CampaignResponseData } | CampaignResponseData>('/admin/notifications/campaigns', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    );
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 404 &&
      error.serverMessages.some(message => /^Cannot POST\b/i.test(message))
    ) {
      throw new NotificationEndpointError('/admin/notifications/campaigns', error.serverMessages);
    }
    throw error;
  }
}
