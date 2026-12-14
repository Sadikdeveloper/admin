import type {
  Campaign,
  CampaignActionType,
  CampaignAnalytics,
  CampaignChannel,
  CampaignContent,
  CampaignOverview,
  CampaignStatus,
  CreateCampaignRequest,
  EmailAnalytics,
  EmailDesign,
} from '../api/campaigns';

/* ------------------------------------------------------------------ */
/* Limits — kept in one place so the form and its validation agree.    */
/* ------------------------------------------------------------------ */

export const TITLE_MAX = 120;
export const BODY_MAX = 2000;
export const ACTION_LABEL_MAX = 60;
export const IMAGE_URL_MAX = 2048;
export const EMAIL_HEADING_MAX = 100;
export const EMAIL_FOOTER_MAX = 500;
export const TEMPLATE_NAME_MAX = 60;
export const SEARCH_MAX = 150;
export const RATE_LIMIT_PER_MINUTE = 5;
export const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;
/** Scheduling needs a small lead so the campaign is not already due. */
export const SCHEDULE_MIN_LEAD_MS = 30_000;

export const EMAIL_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const TEMPLATE_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,59}$/;
export const DEFAULT_EMAIL_COLOR = '#125937';

/* ------------------------------------------------------------------ */
/* Channels                                                            */
/* ------------------------------------------------------------------ */

export const CHANNELS: {
  value: CampaignChannel;
  label: string;
  short: string;
  description: string;
  /** Conversion attribution is only supported for campaigns with a mapped action. */
}[] = [
  {
    value: 'IN_APP',
    label: 'In-App Notification',
    short: 'In-App',
    description: "Display in the customer's notification inbox.",
  },
  {
    value: 'PUSH',
    label: 'Push Notification',
    short: 'Push',
    description: 'Send to eligible registered devices.',
  },
  {
    value: 'EMAIL',
    label: 'Email Notification',
    short: 'Email',
    description: 'Send to eligible verified email addresses.',
  },
];

export const CHANNEL_VALUES: CampaignChannel[] = CHANNELS.map(channel => channel.value);

export const CHANNEL_MAP = new Map(CHANNELS.map(channel => [channel.value, channel]));

/** The backend's documented default when `channels` is omitted. */
export const DEFAULT_CHANNELS: CampaignChannel[] = ['IN_APP', 'PUSH'];

export function channelLabel(channel: CampaignChannel): string {
  return CHANNEL_MAP.get(channel)?.label ?? channel;
}

export function channelShort(channel: CampaignChannel): string {
  return CHANNEL_MAP.get(channel)?.short ?? channel;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

export const CAMPAIGN_ACTIONS: {
  value: CampaignActionType;
  label: string;
  buttonText: string;
  hint: string;
  conversion: boolean;
}[] = [
  {
    value: 'NONE',
    label: 'No Action',
    buttonText: '',
    hint: 'Informational only — no button in the notification.',
    conversion: false,
  },
  {
    value: 'OPEN_AIRTIME_PURCHASE',
    label: 'Airtime Purchase',
    buttonText: 'Buy Airtime',
    hint: 'Opens the airtime purchase screen.',
    conversion: true,
  },
  {
    value: 'OPEN_DATA_PURCHASE',
    label: 'Data Purchase',
    buttonText: 'Buy Data',
    hint: 'Opens the data purchase screen.',
    conversion: true,
  },
  {
    value: 'OPEN_CRYPTO_PURCHASE',
    label: 'Crypto Purchase',
    buttonText: 'Buy Crypto',
    hint: 'Opens the crypto purchase screen.',
    conversion: false,
  },
  {
    value: 'OPEN_CRYPTO_DEPOSIT',
    label: 'Crypto Deposit',
    buttonText: 'Deposit Crypto',
    hint: 'Opens the crypto deposit screen.',
    conversion: false,
  },
  {
    value: 'OPEN_FIAT_DEPOSIT',
    label: 'Fiat Deposit',
    buttonText: 'Add Money',
    hint: 'Opens the fiat deposit screen.',
    conversion: false,
  },
  {
    value: 'OPEN_CRYPTO_TRANSFER',
    label: 'Crypto Transfer',
    buttonText: 'Send Crypto',
    hint: 'Opens the crypto transfer screen.',
    conversion: true,
  },
  {
    value: 'OPEN_FIAT_TRANSFER',
    label: 'Fiat Transfer',
    buttonText: 'Send Money',
    hint: 'Opens the fiat transfer screen.',
    conversion: true,
  },
  {
    value: 'OPEN_ROWN_TRANSFER',
    label: 'Rown Transfer',
    buttonText: 'Send to Rown User',
    hint: 'Opens the Rown transfer screen.',
    conversion: true,
  },
  {
    value: 'OPEN_REFERRALS',
    label: 'Referrals',
    buttonText: 'Invite Friends',
    hint: 'Opens the referrals screen.',
    conversion: false,
  },
];

export const CAMPAIGN_ACTION_MAP = new Map(CAMPAIGN_ACTIONS.map(action => [action.value, action]));

export function actionLabelOf(actionType: CampaignActionType | null | undefined): string {
  if (!actionType) return 'None';
  return CAMPAIGN_ACTION_MAP.get(actionType)?.label ?? 'None';
}

export function actionButtonTextOf(actionType: CampaignActionType | null | undefined): string {
  if (!actionType) return '';
  return CAMPAIGN_ACTION_MAP.get(actionType)?.buttonText ?? '';
}

export function actionSupportsConversion(actionType: CampaignActionType | null | undefined): boolean {
  return Boolean(actionType && CAMPAIGN_ACTION_MAP.get(actionType)?.conversion);
}

/* ------------------------------------------------------------------ */
/* Statuses                                                            */
/* ------------------------------------------------------------------ */

export const CAMPAIGN_STATUSES: CampaignStatus[] = ['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PARTIAL'];

export const STATUS_META: Record<
  CampaignStatus,
  { label: string; className: string; hint: string; tone: 'grey' | 'blue' | 'purple' | 'green' | 'amber' }
> = {
  DRAFT: {
    label: 'Draft',
    className: 'cstate-draft',
    hint: 'Saved, not yet sent or scheduled.',
    tone: 'grey',
  },
  SCHEDULED: {
    label: 'Scheduled',
    className: 'cstate-scheduled',
    hint: 'Queued for a future send time. Return it to draft to edit it.',
    tone: 'blue',
  },
  RUNNING: {
    label: 'Sending',
    className: 'cstate-running',
    hint: 'Currently being processed by the notification pipeline.',
    tone: 'purple',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'cstate-completed',
    hint: 'All eligible recipients were processed.',
    tone: 'green',
  },
  PARTIAL: {
    label: 'Partially Processed',
    className: 'cstate-partial',
    hint: 'Some recipients failed processing. The identical send can be retried.',
    tone: 'amber',
  },
};

export function statusMeta(status: CampaignStatus | string | null | undefined) {
  return STATUS_META[(status ?? 'DRAFT') as CampaignStatus] ?? STATUS_META.DRAFT;
}

/** The campaign action matrix from the backend documentation (section 19). */
export const CAMPAIGN_CAPABILITIES: Record<
  CampaignStatus,
  {
    edit: boolean;
    publish: boolean;
    schedule: boolean;
    unschedule: boolean;
    duplicate: boolean;
    analytics: boolean;
    recipients: boolean;
    retry: boolean;
  }
> = {
  DRAFT: { edit: true, publish: true, schedule: true, unschedule: false, duplicate: true, analytics: false, recipients: false, retry: false },
  SCHEDULED: { edit: false, publish: false, schedule: false, unschedule: true, duplicate: true, analytics: false, recipients: false, retry: false },
  RUNNING: { edit: false, publish: false, schedule: false, unschedule: false, duplicate: true, analytics: true, recipients: true, retry: false },
  COMPLETED: { edit: false, publish: false, schedule: false, unschedule: false, duplicate: true, analytics: true, recipients: true, retry: false },
  PARTIAL: { edit: false, publish: false, schedule: false, unschedule: false, duplicate: true, analytics: true, recipients: true, retry: true },
};

/* ------------------------------------------------------------------ */
/* Form state                                                          */
/* ------------------------------------------------------------------ */

export type EmailDesignForm = {
  heading: string;
  footer: string;
  color: string;
};

export type CampaignFormState = {
  campaignId: string;
  title: string;
  body: string;
  channels: CampaignChannel[];
  actionType: CampaignActionType;
  actionLabel: string;
  imageUrl: string;
  /** `datetime-local` value, converted to ISO-8601 for the API. */
  expiresAt: string;
  /** Email design; only sent when EMAIL is selected and a heading/footer is set. */
  emailTemplate: EmailDesignForm;
};

export type CampaignFieldKey =
  | 'campaignId'
  | 'title'
  | 'body'
  | 'channels'
  | 'actionType'
  | 'actionLabel'
  | 'imageUrl'
  | 'expiresAt'
  | 'emailHeading'
  | 'emailFooter'
  | 'emailColor'
  | 'scheduleAt';

export type CampaignFieldErrors = Partial<Record<CampaignFieldKey, string>>;

export function emptyCampaignForm(campaignId: string): CampaignFormState {
  return {
    campaignId,
    title: '',
    body: '',
    channels: [...DEFAULT_CHANNELS],
    actionType: 'NONE',
    actionLabel: '',
    imageUrl: '',
    expiresAt: '',
    emailTemplate: { heading: '', footer: '', color: DEFAULT_EMAIL_COLOR },
  };
}

/** Populates the composer from a campaign detail payload (edit / duplicate). */
export function formFromCampaign(campaign: Campaign): CampaignFormState {
  const content = campaign.content;
  const channels = campaign.channels?.length
    ? campaign.channels.filter((channel): channel is CampaignChannel => CHANNEL_MAP.has(channel))
    : [...DEFAULT_CHANNELS];
  const actionType = (content?.actionType ?? 'NONE') as CampaignActionType;
  return {
    campaignId: campaign.id,
    title: content?.title ?? '',
    body: content?.body ?? '',
    channels: channels.length ? channels : [...DEFAULT_CHANNELS],
    actionType: CAMPAIGN_ACTION_MAP.has(actionType) ? actionType : 'NONE',
    actionLabel: content?.actionLabel ?? '',
    imageUrl: content?.imageUrl ?? '',
    expiresAt: content?.expiresAt ? toLocalInputValue(new Date(content.expiresAt)) : '',
    emailTemplate: {
      heading: content?.emailTemplate?.heading ?? '',
      footer: content?.emailTemplate?.footer ?? '',
      color: content?.emailTemplate?.color ?? DEFAULT_EMAIL_COLOR,
    },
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
/* Time helpers (timezone-aware)                                       */
/* ------------------------------------------------------------------ */

/** Value for an `<input type="datetime-local">` in the operator's timezone. */
export function toLocalInputValue(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInputValue(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** e.g. "West Africa Standard Time (UTC+01:00)" — shown before confirming a schedule. */
export function localTimezoneLabel(date: Date = new Date()): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
    const offset = -date.getTimezoneOffset();
    const sign = offset >= 0 ? '+' : '-';
    const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
    const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
    return `${zone} (UTC${sign}${hours}:${minutes})`;
  } catch {
    return 'your local timezone';
  }
}

/* ------------------------------------------------------------------ */
/* Payload building                                                    */
/* ------------------------------------------------------------------ */

function trimmedEmailDesign(state: CampaignFormState): EmailDesign | null {
  const heading = state.emailTemplate.heading.trim();
  const footer = state.emailTemplate.footer.trim();
  const color = state.emailTemplate.color.trim();
  if (!heading && !footer) return null;
  return { heading, footer, color };
}

/** Builds the exact request body, omitting optional fields that are empty. */
export function buildCampaignRequest(state: CampaignFormState): CreateCampaignRequest {
  const payload: CreateCampaignRequest = {
    campaignId: state.campaignId,
    title: state.title.trim(),
    body: state.body.trim(),
  };

  // The backend accepts unique supported channels; keep the documented order.
  const channels = CHANNEL_VALUES.filter(channel => state.channels.includes(channel));
  if (channels.length) payload.channels = channels;

  payload.actionType = state.actionType;

  if (state.actionType !== 'NONE' && state.actionLabel.trim()) {
    payload.actionLabel = state.actionLabel.trim();
  }
  const imageUrl = state.imageUrl.trim();
  if (imageUrl) payload.imageUrl = imageUrl;
  if (state.expiresAt) {
    const date = new Date(state.expiresAt);
    if (!Number.isNaN(date.getTime())) payload.expiresAt = date.toISOString();
  }
  if (channels.includes('EMAIL')) {
    const design = trimmedEmailDesign(state);
    if (design) payload.emailTemplate = design;
  }

  return payload;
}

/**
 * A stable fingerprint of the payload. The backend treats the same
 * `campaignId` plus identical content as a safe retry; changing anything
 * returns a 409.
 */
export function campaignFingerprint(payload: CreateCampaignRequest): string {
  const channels = [...(payload.channels ?? [])].sort();
  return JSON.stringify({
    campaignId: payload.campaignId,
    title: payload.title,
    body: payload.body,
    channels,
    actionType: payload.actionType ?? 'NONE',
    actionLabel: payload.actionLabel ?? null,
    imageUrl: payload.imageUrl ?? null,
    expiresAt: payload.expiresAt ?? null,
    emailTemplate: payload.emailTemplate
      ? {
          heading: payload.emailTemplate.heading,
          footer: payload.emailTemplate.footer,
          color: payload.emailTemplate.color,
        }
      : null,
  });
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export function validateEmailDesign(state: CampaignFormState): CampaignFieldErrors {
  const errors: CampaignFieldErrors = {};
  if (!state.channels.includes('EMAIL')) return errors;

  const heading = state.emailTemplate.heading.trim();
  const footer = state.emailTemplate.footer.trim();
  const color = state.emailTemplate.color.trim();
  const hasAny = Boolean(heading || footer);

  if (hasAny) {
    if (!heading) errors.emailHeading = 'Add a heading, or leave the whole email design empty.';
    else if (heading.length > EMAIL_HEADING_MAX) {
      errors.emailHeading = `Keep the heading to ${EMAIL_HEADING_MAX} characters or fewer.`;
    }
    if (!footer) errors.emailFooter = 'Add a footer, or leave the whole email design empty.';
    else if (footer.length > EMAIL_FOOTER_MAX) {
      errors.emailFooter = `Keep the footer to ${EMAIL_FOOTER_MAX} characters or fewer.`;
    }
  }
  if (color && !EMAIL_COLOR_PATTERN.test(color)) {
    errors.emailColor = 'Use a six-digit HEX colour such as #125937.';
  }
  return errors;
}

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

  const channels = state.channels.filter(channel => CHANNEL_MAP.has(channel));
  if (!channels.length) errors.channels = 'Select at least one delivery channel.';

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

  Object.assign(errors, validateEmailDesign(state));

  return errors;
}

/** Validates a `datetime-local` schedule value against the documented rules. */
export function validateScheduleAt(
  value: string,
  options: { expiresAt?: string | null; now?: number } = {},
): string | null {
  const now = options.now ?? Date.now();
  const date = fromLocalInputValue(value);
  if (!date) return 'Pick the date and time this campaign should be sent.';
  if (date.getTime() <= now + SCHEDULE_MIN_LEAD_MS) {
    return 'Choose a time at least a minute from now, or send immediately instead.';
  }
  if (date.getTime() > now + ONE_YEAR_MS) {
    return 'That is more than a year away — please double-check the year.';
  }
  if (options.expiresAt) {
    const expiry = new Date(options.expiresAt);
    if (!Number.isNaN(expiry.getTime()) && expiry.getTime() <= date.getTime()) {
      return 'The campaign expiry must be after the scheduled send time.';
    }
  }
  return null;
}

export function validateTemplateForm(input: {
  name: string;
  heading: string;
  footer: string;
  color: string;
}): Partial<Record<'templateName' | 'emailHeading' | 'emailFooter' | 'emailColor', string>> {
  const errors: Partial<Record<'templateName' | 'emailHeading' | 'emailFooter' | 'emailColor', string>> = {};
  const name = input.name.trim();
  if (!name) errors.templateName = 'Give the template a name.';
  else if (!TEMPLATE_NAME_PATTERN.test(name)) {
    errors.templateName =
      'Use 1–60 letters, numbers, spaces, underscores or hyphens, starting with a letter or number.';
  }
  const heading = input.heading.trim();
  if (!heading) errors.emailHeading = 'Add the email heading.';
  else if (heading.length > EMAIL_HEADING_MAX) {
    errors.emailHeading = `Keep the heading to ${EMAIL_HEADING_MAX} characters or fewer.`;
  }
  const footer = input.footer.trim();
  if (!footer) errors.emailFooter = 'Add the email footer.';
  else if (footer.length > EMAIL_FOOTER_MAX) {
    errors.emailFooter = `Keep the footer to ${EMAIL_FOOTER_MAX} characters or fewer.`;
  }
  if (!EMAIL_COLOR_PATTERN.test(input.color.trim())) {
    errors.emailColor = 'Use a six-digit HEX colour such as #125937.';
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Server messages                                                     */
/* ------------------------------------------------------------------ */

const FIELD_PATTERNS: [RegExp, CampaignFieldKey][] = [
  [/campaign\s?id/i, 'campaignId'],
  [/email\s?template|emailTemplate/i, 'emailHeading'],
  [/heading/i, 'emailHeading'],
  [/footer/i, 'emailFooter'],
  [/\bcolor\b|\bcolour\b/i, 'emailColor'],
  [/channels?/i, 'channels'],
  [/action\s*label/i, 'actionLabel'],
  [/action\s*type/i, 'actionType'],
  [/image\s*url/i, 'imageUrl'],
  [/expir/i, 'expiresAt'],
  [/scheduled/i, 'scheduleAt'],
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
    if (match && !errors[match[1]]) errors[match[1]] = message;
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Campaign rules & derived values                                     */
/* ------------------------------------------------------------------ */

export function totalCampaigns(counts: CampaignOverview['counts'] | null | undefined): number {
  return (counts ?? []).reduce((total, item) => total + (item._count || 0), 0);
}

export function statusCount(
  counts: CampaignOverview['counts'] | null | undefined,
  status: CampaignStatus,
): number {
  return (counts ?? []).find(item => item.status === status)?._count ?? 0;
}

/** Fallback title for legacy campaigns without recoverable content. */
export function campaignTitleOf(campaign: Pick<Campaign, 'id' | 'content'>): string {
  return campaign.content?.title?.trim() || `Historical campaign ${campaign.id.slice(0, 8)}`;
}

export function emailOpenRate(email: EmailAnalytics | null | undefined): number | null {
  if (!email || email.sent <= 0 || email.opens == null) return null;
  return Number(((email.opens / email.sent) * 100).toFixed(2));
}

export function emailClickRate(email: EmailAnalytics | null | undefined): number | null {
  if (!email || email.sent <= 0 || email.clicks == null) return null;
  return Number(((email.clicks / email.sent) * 100).toFixed(2));
}

/** Number formatting per the API docs: `null` is unavailable, `0` is a measured zero. */
export function formatMetric(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-NG').format(value);
}

export function formatPercentage(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value}%`;
}

/** Whether a campaign's content is recoverable enough to duplicate or reload. */
export function hasRecoverableContent(campaign: Pick<Campaign, 'content'>): boolean {
  return Boolean(campaign.content?.title?.trim() && campaign.content?.body?.trim());
}

/**
 * Reconstructs the original immediate-send payload for a partial campaign so
 * the operator can retry with the identical campaign ID and content.
 *
 * Returns `null` when the payload cannot be reconstructed accurately or the
 * campaign has expired — in those cases a retry must not be offered.
 */
export function rebuildCampaignPayload(campaign: Campaign, now: number = Date.now()): CreateCampaignRequest | null {
  const content = campaign.content;
  if (!content || !content.title?.trim() || !content.body?.trim()) return null;
  if (content.expiresAt) {
    const expiry = new Date(content.expiresAt);
    if (!Number.isNaN(expiry.getTime()) && expiry.getTime() <= now) return null;
  }
  if (!campaign.channels?.length) return null;

  const payload: CreateCampaignRequest = {
    campaignId: campaign.id,
    title: content.title.trim(),
    body: content.body.trim(),
    channels: CHANNEL_VALUES.filter(channel => campaign.channels.includes(channel)),
  };

  const actionType = content.actionType ?? undefined;
  if (actionType) payload.actionType = actionType;
  if (actionType && actionType !== 'NONE' && content.actionLabel?.trim()) {
    payload.actionLabel = content.actionLabel.trim();
  }
  if (content.imageUrl?.trim()) payload.imageUrl = content.imageUrl.trim();
  if (content.expiresAt) payload.expiresAt = content.expiresAt;
  if (content.emailTemplate) {
    payload.emailTemplate = {
      heading: content.emailTemplate.heading,
      footer: content.emailTemplate.footer,
      color: content.emailTemplate.color,
    };
  }

  return payload;
}

/** The sender summary shown in the composer's result panel. */
export function processingSummary(result: {
  recipientCount: number;
  acceptedCount: number;
  suppressedCount: number;
  failedCount: number;
  partial: boolean;
}): { title: string; detail: string } {
  if (result.partial) {
    return {
      title: 'Campaign partially processed',
      detail: `Your campaign was partially processed. ${formatMetric(result.failedCount)} recipient${
        result.failedCount === 1 ? '' : 's'
      } failed processing. You can retry using the original campaign details.`,
    };
  }
  return {
    title: 'Campaign processed successfully',
    detail: `${formatMetric(result.acceptedCount)} recipient${result.acceptedCount === 1 ? '' : 's'} accepted for processing.`,
  };
}

/* ------------------------------------------------------------------ */
/* Overview / detail analytics helpers                                 */
/* ------------------------------------------------------------------ */

/** Reading for the conversion summary so unsupported actions don't look broken. */
export function conversionAttributionNote(content: CampaignContent | null | undefined): string | null {
  const actionType = content?.actionType ?? 'NONE';
  if (actionType === 'NONE') return 'No call-to-action was configured, so no conversions can be attributed.';
  if (!actionSupportsConversion(actionType)) {
    return `${actionLabelOf(actionType)} has no matching transaction, so conversion attribution is unavailable for this campaign.`;
  }
  return null;
}

export const CONVERSION_TOOLTIP =
  'Conversions represent recipients who completed a matching transaction within seven days of an authenticated campaign CTA interaction. Attribution is non-exclusive.';

export const EMAIL_ENGAGEMENT_TOOLTIP =
  'Email engagement is estimated from tracked image loads and link requests. Email privacy protections, automated scanners and image blocking can affect accuracy.';

export function overviewKpis(data: CampaignOverview | null) {
  if (!data) return null;
  const counts = data.counts ?? [];
  const totals = data.totals ?? {
    recipientCount: null,
    acceptedCount: null,
    suppressedCount: null,
    failedCount: null,
  };
  const analytics: CampaignAnalytics = data.analytics;
  return {
    totalCampaigns: totalCampaigns(counts),
    completed: statusCount(counts, 'COMPLETED'),
    scheduled: statusCount(counts, 'SCHEDULED'),
    drafts: statusCount(counts, 'DRAFT'),
    running: statusCount(counts, 'RUNNING'),
    partial: statusCount(counts, 'PARTIAL'),
    recipients: totals.recipientCount,
    accepted: totals.acceptedCount,
    suppressed: totals.suppressedCount,
    failed: totals.failedCount,
    inAppOpenRate: analytics.inApp?.openRate ?? null,
    inAppReadRate: analytics.inApp?.readRate ?? null,
    pushOpenRate: analytics.push?.openRate ?? null,
    emailOpenRate: emailOpenRate(analytics.email),
    emailClickRate: emailClickRate(analytics.email),
    clicks: analytics.clicks,
    conversions: analytics.conversions,
    conversionRate: analytics.conversionRate,
  };
}
