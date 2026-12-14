import type { CampaignAction, CreateNotificationCampaignRequest } from '../api/campaigns';

/* ------------------------------------------------------------------ */
/* Limits — kept in one place so the form and its validation agree.    */
/* ------------------------------------------------------------------ */

export const TITLE_MAX = 120;
export const BODY_MAX = 2000;
export const ACTION_LABEL_MAX = 60;
export const IMAGE_URL_MAX = 2048;
export const RATE_LIMIT_PER_MINUTE = 5;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const CAMPAIGN_ACTIONS: { value: CampaignAction; label: string; hint: string }[] = [
  { value: 'NONE', label: 'No action', hint: 'Informational only — no button in the notification.' },
  { value: 'OPEN_AIRTIME_PURCHASE', label: 'Buy airtime', hint: 'Opens the airtime purchase screen.' },
  { value: 'OPEN_DATA_PURCHASE', label: 'Buy data', hint: 'Opens the data purchase screen.' },
  { value: 'OPEN_CRYPTO_PURCHASE', label: 'Buy crypto', hint: 'Opens the crypto purchase screen.' },
  { value: 'OPEN_CRYPTO_DEPOSIT', label: 'Deposit crypto', hint: 'Opens the crypto deposit screen.' },
  { value: 'OPEN_FIAT_DEPOSIT', label: 'Deposit fiat', hint: 'Opens the fiat deposit screen.' },
  { value: 'OPEN_CRYPTO_TRANSFER', label: 'Send crypto', hint: 'Opens the crypto transfer screen.' },
  { value: 'OPEN_FIAT_TRANSFER', label: 'Send fiat', hint: 'Opens the fiat transfer screen.' },
  { value: 'OPEN_ROWN_TRANSFER', label: 'Send to Rown user', hint: 'Opens the Rown transfer screen.' },
  { value: 'OPEN_REFERRALS', label: 'Invite friends', hint: 'Opens the referrals screen.' },
];

export const CAMPAIGN_ACTION_MAP = new Map(CAMPAIGN_ACTIONS.map(action => [action.value, action]));

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

export type CampaignFormState = {
  campaignId: string;
  title: string;
  body: string;
  actionType: CampaignAction;
  actionLabel: string;
  imageUrl: string;
  /** `datetime-local` value, converted to ISO-8601 for the API. */
  expiresAt: string;
};

export type CampaignFieldKey =
  | 'campaignId'
  | 'title'
  | 'body'
  | 'actionType'
  | 'actionLabel'
  | 'imageUrl'
  | 'expiresAt';

export type CampaignFieldErrors = Partial<Record<CampaignFieldKey, string>>;

export function emptyCampaignForm(campaignId: string): CampaignFormState {
  return {
    campaignId,
    title: '',
    body: '',
    actionType: 'NONE',
    actionLabel: '',
    imageUrl: '',
    expiresAt: '',
  };
}

/* ------------------------------------------------------------------ */
/* IDs and URLs                                                        */
/* ------------------------------------------------------------------ */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A v4-shaped UUID for the idempotency key, with a fallback for old browsers. */
export function newCampaignId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Payload building                                                    */
/* ------------------------------------------------------------------ */

/** Builds the exact request body, omitting optional fields that are empty. */
export function buildCampaignRequest(state: CampaignFormState): CreateNotificationCampaignRequest {
  const payload: CreateNotificationCampaignRequest = {
    campaignId: state.campaignId,
    title: state.title.trim(),
    body: state.body.trim(),
    actionType: state.actionType,
  };

  if (state.actionType !== 'NONE' && state.actionLabel.trim()) {
    payload.actionLabel = state.actionLabel.trim();
  }
  const imageUrl = state.imageUrl.trim();
  if (imageUrl) payload.imageUrl = imageUrl;
  if (state.expiresAt) {
    const date = new Date(state.expiresAt);
    if (!Number.isNaN(date.getTime())) payload.expiresAt = date.toISOString();
  }

  return payload;
}

/**
 * A stable fingerprint of the payload. The backend treats the same
 * `campaignId` plus identical content as a safe retry; changing anything
 * returns a 409.
 */
export function campaignFingerprint(payload: CreateNotificationCampaignRequest): string {
  return JSON.stringify({
    campaignId: payload.campaignId,
    title: payload.title,
    body: payload.body,
    actionType: payload.actionType ?? 'NONE',
    actionLabel: payload.actionLabel ?? null,
    imageUrl: payload.imageUrl ?? null,
    expiresAt: payload.expiresAt ?? null,
  });
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function validateCampaign(state: CampaignFormState): CampaignFieldErrors {
  const errors: CampaignFieldErrors = {};

  if (!isUuid(state.campaignId)) {
    errors.campaignId = 'Generate a fresh campaign ID before sending.';
  }

  const title = state.title.trim();
  if (!title) errors.title = 'Give the campaign a title.';
  else if (title.length > TITLE_MAX) errors.title = `Keep the title to ${TITLE_MAX} characters or fewer.`;

  const body = state.body.trim();
  if (!body) errors.body = 'Write the notification body.';
  else if (body.length > BODY_MAX) errors.body = `Keep the body to ${BODY_MAX} characters or fewer.`;

  if (!CAMPAIGN_ACTION_MAP.has(state.actionType)) {
    errors.actionType = 'Choose a valid action type.';
  }

  const label = state.actionLabel.trim();
  if (state.actionType === 'NONE') {
    if (label) errors.actionLabel = 'Remove the action label, or choose an action type.';
  } else if (label.length > ACTION_LABEL_MAX) {
    errors.actionLabel = `Keep the action label to ${ACTION_LABEL_MAX} characters or fewer.`;
  }

  const imageUrl = state.imageUrl.trim();
  if (imageUrl) {
    if (imageUrl.length > IMAGE_URL_MAX) {
      errors.imageUrl = `Keep the image URL to ${IMAGE_URL_MAX} characters or fewer.`;
    } else if (!isHttpsUrl(imageUrl)) {
      errors.imageUrl = 'Use a public HTTPS image URL.';
    }
  }

  if (state.expiresAt) {
    const date = new Date(state.expiresAt);
    if (Number.isNaN(date.getTime())) {
      errors.expiresAt = 'Enter a valid date and time.';
    } else if (date.getTime() <= Date.now()) {
      errors.expiresAt = 'The expiry must be in the future.';
    } else if (date.getTime() > Date.now() + ONE_YEAR_MS) {
      errors.expiresAt = 'The expiry must be within one year.';
    }
  }

  return errors;
}

/* ------------------------------------------------------------------ */
/* Server messages                                                     */
/* ------------------------------------------------------------------ */

const FIELD_PATTERNS: [RegExp, CampaignFieldKey][] = [
  [/campaign\s?id/i, 'campaignId'],
  [/action\s*label/i, 'actionLabel'],
  [/action\s*type/i, 'actionType'],
  [/image\s*url/i, 'imageUrl'],
  [/expir/i, 'expiresAt'],
  [/title/i, 'title'],
  [/body/i, 'body'],
];

/**
 * Points a 400's validation messages at the field they describe, so the
 * operator sees the problem next to the input rather than only in a banner.
 */
export function mapServerMessages(messages: string[]): CampaignFieldErrors {
  const errors: CampaignFieldErrors = {};
  for (const message of messages) {
    const match = FIELD_PATTERNS.find(([pattern]) => pattern.test(message));
    if (match) errors[match[1]] = message;
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Display helpers                                                     */
/* ------------------------------------------------------------------ */

export function actionLabelOf(actionType: CampaignAction): string {
  return CAMPAIGN_ACTION_MAP.get(actionType)?.label ?? 'None';
}
