import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  TriangleAlert,
  Users,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type {
  CampaignAction,
  CampaignResponseData,
  CreateNotificationCampaignRequest,
} from '../api/campaigns';
import { ApiError } from '../api';
import { useToast } from '../components/Toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Banner } from '../components/ui';
import { formatDateTime, num } from '../lib/format';
import {
  ACTION_LABEL_MAX,
  BODY_MAX,
  CAMPAIGN_ACTIONS,
  IMAGE_URL_MAX,
  RATE_LIMIT_PER_MINUTE,
  TITLE_MAX,
  actionLabelOf,
  buildCampaignRequest,
  emptyCampaignForm,
  isHttpsUrl,
  mapServerMessages,
  newCampaignId,
  validateCampaign,
} from '../lib/campaigns';
import type { CampaignFieldErrors, CampaignFieldKey, CampaignFormState } from '../lib/campaigns';

/* ------------------------------------------------------------------ */
/* Local helpers                                                       */
/* ------------------------------------------------------------------ */

type LastAttempt = {
  payload: CreateNotificationCampaignRequest;
  result: CampaignResponseData | null;
  error: string | null;
  status: number;
};

function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  return Promise.resolve();
}

function toLocalInputValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function CharCount({ length, max }: { length: number; max: number }) {
  const tone = length > max ? 'char-over' : length >= max * 0.9 ? 'char-near' : '';
  return (
    <span className={`char-counter ${tone}`}>
      {length.toLocaleString()}/{max.toLocaleString()}
    </span>
  );
}

const FIRST_FIELD_ORDER: CampaignFieldKey[] = [
  'campaignId',
  'title',
  'body',
  'actionType',
  'actionLabel',
  'imageUrl',
  'expiresAt',
];

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/**
 * Send a notification campaign.
 *
 * The request carries content only — there is no audience selection. The
 * backend decides who receives the campaign from each user's notification
 * settings. There is no campaign-list or campaign-status endpoint, so this
 * screen composes one campaign, sends it, and shows the processing summary.
 * The same `campaignId` plus identical content is a safe retry for a timeout
 * or a partial run, so a failed attempt stays available to retry.
 */
export function CampaignsPage() {
  const toast = useToast();

  const [form, setForm] = useState<CampaignFormState>(() => emptyCampaignForm(newCampaignId()));
  const [errors, setErrors] = useState<CampaignFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<CreateNotificationCampaignRequest | null>(null);
  const [lastSent, setLastSent] = useState<LastAttempt | null>(null);
  const [result, setResult] = useState<CampaignResponseData | null>(null);
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rateUsed, setRateUsed] = useState(0);

  const sendTimestamps = useRef<number[]>([]);
  const copyTimer = useRef<number | null>(null);
  /* Guards against a double-click on the confirm button before React re-renders
     and closes the dialog; the API rejects concurrent sends with the same ID. */
  const sendingRef = useRef(false);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const dirty =
    Boolean(form.title.trim() || form.body.trim() || form.actionLabel.trim() || form.imageUrl.trim() || form.expiresAt) ||
    form.actionType !== 'NONE';

  /** Retrying only makes sense while the previous attempt did not fully finish. */
  const retryAvailable = Boolean(
    lastSent &&
      (lastSent.result?.partial ||
        lastSent.status === 0 ||
        lastSent.status === 408 ||
        lastSent.status === 429 ||
        lastSent.status >= 500),
  );

  /* ---- field editing ---- */

  const update = <K extends keyof CampaignFormState>(key: K, value: CampaignFormState[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    setErrors(current => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  function changeActionType(actionType: CampaignAction) {
    setForm(current => ({
      ...current,
      actionType,
      // An action label is only meaningful with an action, so don't leave a
      // stale label sitting in a field the API would reject.
      actionLabel: actionType === 'NONE' ? '' : current.actionLabel,
    }));
    setErrors(current => {
      const next = { ...current };
      delete next.actionType;
      delete next.actionLabel;
      return next;
    });
  }

  function regenerateId() {
    update('campaignId', newCampaignId());
  }

  async function copyCampaignId() {
    await copyToClipboard(form.campaignId);
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
  }

  /* ---- sending ---- */

  const send = useCallback(
    async (request: CreateNotificationCampaignRequest) => {
      if (sendingRef.current) return;
      sendingRef.current = true;
      setSending(true);
      setFormError(null);

      const now = Date.now();
      sendTimestamps.current = [...sendTimestamps.current.filter(stamp => now - stamp < 60_000), now];
      setRateUsed(sendTimestamps.current.length);

      try {
        const data = await campaignsApi.createNotificationCampaign(request);
        setResult(data);
        setLastSent({ payload: request, result: data, error: null, status: 200 });
        if (data.partial) {
          toast.info(
            'Campaign partially sent',
            `${num(data.failedCount)} failed and ${num(data.suppressedCount)} were suppressed. You can retry the same campaign.`,
          );
        } else {
          toast.success('Campaign sent', `${num(data.acceptedCount)} of ${num(data.recipientCount)} recipients accepted.`);
        }
      } catch (e) {
        const apiError = e instanceof ApiError ? e : null;
        const status = apiError?.status ?? 0;
        const message = e instanceof Error ? e.message : 'The campaign could not be sent.';
        setLastSent({ payload: request, result: null, error: message, status });

        if (apiError?.status === 400) {
          const mapped = mapServerMessages(apiError.serverMessages);
          setErrors(mapped);
          if (!Object.keys(mapped).length) setFormError(message);
        } else {
          setFormError(message);
        }
        toast.error('Campaign not sent', message);
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    },
    [toast],
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateCampaign(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      const first = FIRST_FIELD_ORDER.find(key => found[key]);
      if (first) {
        document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      }
      return;
    }
    setPendingPayload(buildCampaignRequest(form));
    setConfirmOpen(true);
  }

  function handleConfirmSend() {
    const request = pendingPayload;
    setConfirmOpen(false);
    setPendingPayload(null);
    if (request) void send(request);
  }

  function handleRetry() {
    if (lastSent) void send(lastSent.payload);
  }

  /* ---- new campaign ---- */

  function requestNewCampaign() {
    if (!dirty) {
      startNewCampaign();
      return;
    }
    setNewCampaignOpen(true);
  }

  function startNewCampaign() {
    setForm(emptyCampaignForm(newCampaignId()));
    setErrors({});
    setFormError(null);
    setResult(null);
    setLastSent(null);
    setPendingPayload(null);
    setImageFailed(false);
    setNewCampaignOpen(false);
    toast.info('Started a new campaign', 'A fresh campaign ID has been generated.');
  }

  /* ---- render ---- */

  const previewImage = form.imageUrl.trim();
  const actionMeta = CAMPAIGN_ACTIONS.find(item => item.value === form.actionType);

  return (
    <>
      <header className="content-head">
        <div>
          <p className="eyebrow">MARKETING / CAMPAIGNS</p>
          <h1>Notification campaigns</h1>
          <p className="subtle">
            Compose a promotional push. The backend decides who receives it from each user&apos;s notification settings,
            sets the type and category, and queues delivery through the notification outbox.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-ghost" onClick={requestNewCampaign} disabled={sending}>
            <RefreshCw size={15} />
            New campaign
          </button>
        </div>
      </header>

      {formError && <Banner tone="error" message={formError} onDismiss={() => setFormError(null)} />}

      <div className="campaigns-layout">
        <section className="panel campaign-panel">
          <form onSubmit={handleSubmit} noValidate>
            {/* Campaign ID */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-id">
                Campaign ID
              </label>
              <div className="campaign-id-row">
                <input
                  id="campaign-id"
                  type="text"
                  value={form.campaignId}
                  readOnly
                  data-field="campaignId"
                  aria-invalid={Boolean(errors.campaignId)}
                  onFocus={event => event.currentTarget.select()}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => void copyCampaignId()}
                  title="Copy campaign ID"
                  aria-label="Copy campaign ID"
                >
                  {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={regenerateId}
                  title="Generate a new campaign ID"
                  aria-label="Generate a new campaign ID"
                >
                  <RefreshCw size={15} />
                </button>
              </div>
              <span className="field-hint">
                Generated once per campaign. Reuse the same ID and content to retry a timeout or a partial run safely.
              </span>
              {errors.campaignId && (
                <span className="field-error" role="alert">
                  {errors.campaignId}
                </span>
              )}
            </div>

            {/* Title */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-title">
                Title
              </label>
              <input
                id="campaign-title"
                type="text"
                value={form.title}
                maxLength={TITLE_MAX + 40}
                onChange={event => update('title', event.target.value)}
                data-field="title"
                aria-invalid={Boolean(errors.title)}
                placeholder="Save on your next top-up"
              />
              <div className="field-hint-row">
                <span className="field-hint">Shown in the push preview. Keep it short.</span>
                <CharCount length={form.title.length} max={TITLE_MAX} />
              </div>
              {errors.title && (
                <span className="field-error" role="alert">
                  {errors.title}
                </span>
              )}
            </div>

            {/* Body */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-body">
                Body
              </label>
              <textarea
                id="campaign-body"
                value={form.body}
                maxLength={BODY_MAX + 200}
                onChange={event => update('body', event.target.value)}
                data-field="body"
                aria-invalid={Boolean(errors.body)}
                placeholder="Get 5% cashback when you buy airtime or data this week."
              />
              <div className="field-hint-row">
                <span className="field-hint">
                  Push previews may truncate long text; the full body is available in-app.
                </span>
                <CharCount length={form.body.length} max={BODY_MAX} />
              </div>
              {errors.body && (
                <span className="field-error" role="alert">
                  {errors.body}
                </span>
              )}
            </div>

            {/* Action */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-action">
                Action
              </label>
              <select
                id="campaign-action"
                value={form.actionType}
                onChange={event => changeActionType(event.target.value as CampaignAction)}
                data-field="actionType"
                aria-invalid={Boolean(errors.actionType)}
              >
                {CAMPAIGN_ACTIONS.map(action => (
                  <option key={action.value} value={action.value}>
                    {action.label}
                  </option>
                ))}
              </select>
              <span className="field-hint">{actionMeta?.hint}</span>
              {errors.actionType && (
                <span className="field-error" role="alert">
                  {errors.actionType}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="campaign-action-label">
                Action button label
              </label>
              <input
                id="campaign-action-label"
                type="text"
                value={form.actionLabel}
                maxLength={ACTION_LABEL_MAX + 20}
                disabled={form.actionType === 'NONE'}
                onChange={event => update('actionLabel', event.target.value)}
                data-field="actionLabel"
                aria-invalid={Boolean(errors.actionLabel)}
                placeholder={form.actionType === 'NONE' ? 'Choose an action to add a button' : 'Buy airtime'}
              />
              <div className="field-hint-row">
                <span className="field-hint">
                  {form.actionType === 'NONE' ? 'Only used with an action.' : 'Shown on the notification button.'}
                </span>
                <CharCount length={form.actionLabel.length} max={ACTION_LABEL_MAX} />
              </div>
              {errors.actionLabel && (
                <span className="field-error" role="alert">
                  {errors.actionLabel}
                </span>
              )}
            </div>

            {/* Image */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-image">
                Image URL <span className="field-optional">optional</span>
              </label>
              <input
                id="campaign-image"
                type="url"
                value={form.imageUrl}
                maxLength={IMAGE_URL_MAX + 40}
                onChange={event => {
                  setImageFailed(false);
                  update('imageUrl', event.target.value);
                }}
                data-field="imageUrl"
                aria-invalid={Boolean(errors.imageUrl)}
                placeholder="https://cdn.rown.xyz/campaigns/topup.png"
              />
              <span className="field-hint">
                Public HTTPS image. Older clients ignore it and show the title and body; iOS needs a Notification
                Service Extension for rich push.
              </span>
              {errors.imageUrl && (
                <span className="field-error" role="alert">
                  {errors.imageUrl}
                </span>
              )}
            </div>

            {/* Expiry */}
            <div className="field">
              <label className="field-label" htmlFor="campaign-expires">
                Expires at <span className="field-optional">optional</span>
              </label>
              <input
                id="campaign-expires"
                type="datetime-local"
                value={form.expiresAt}
                min={toLocalInputValue(new Date())}
                max={toLocalInputValue(new Date(Date.now() + 365 * 24 * 60 * 60 * 1000))}
                onChange={event => update('expiresAt', event.target.value)}
                data-field="expiresAt"
                aria-invalid={Boolean(errors.expiresAt)}
              />
              <span className="field-hint">Must be in the future and within one year.</span>
              {errors.expiresAt && (
                <span className="field-error" role="alert">
                  {errors.expiresAt}
                </span>
              )}
            </div>

            <div className="campaign-actions">
              <button type="submit" className="btn btn-primary" disabled={sending}>
                {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                {sending ? 'Sending…' : 'Review & send'}
              </button>
              {retryAvailable && lastSent && (
                <button type="button" className="btn btn-ghost" onClick={handleRetry} disabled={sending}>
                  <RotateCcw size={15} />
                  Retry same campaign
                </button>
              )}
            </div>
            {retryAvailable && lastSent && (
              <p className="campaign-retry-hint">
                Retrying re-sends the exact content and campaign ID from the last attempt, so it is safe after a
                timeout or a partial run.
              </p>
            )}
          </form>
        </section>

        <aside className="campaign-side">
          <section className="panel preview-panel" aria-label="Notification preview">
            <p className="eyebrow">PREVIEW</p>
            <h2>How it reads</h2>
            <div className="push-preview">
              <div className="push-card">
                {previewImage && isHttpsUrl(previewImage) && !imageFailed ? (
                  <img
                    className="push-image"
                    src={previewImage}
                    alt=""
                    onError={() => setImageFailed(true)}
                  />
                ) : (
                  <div className="push-image-empty">
                    <ImageIcon size={20} />
                    <span>No image</span>
                  </div>
                )}
                <div className="push-card-body">
                  <span className="push-app">
                    <Megaphone size={11} />
                    rown · now
                  </span>
                  <strong>{form.title.trim() || 'Campaign title'}</strong>
                  <p>{form.body.trim() || 'The notification body appears here.'}</p>
                  {form.actionType !== 'NONE' && form.actionLabel.trim() && (
                    <span className="push-action">{form.actionLabel.trim()}</span>
                  )}
                </div>
              </div>
            </div>
            <p className="preview-note">
              Push previews vary by device and may truncate the body. The full text is always available in-app.
            </p>
          </section>

          <section className="panel summary-panel" aria-label="Campaign result">
            {result ? (
              <>
                <p className="eyebrow">RESULT</p>
                <h2>{result.partial ? 'Partially sent' : 'Campaign sent'}</h2>
                <div className="summary-stats">
                  <div className="summary-stat">
                    <span>Recipients</span>
                    <strong>{num(result.recipientCount)}</strong>
                  </div>
                  <div className="summary-stat summary-accepted">
                    <span>Accepted</span>
                    <strong>{num(result.acceptedCount)}</strong>
                  </div>
                  <div className="summary-stat">
                    <span>Suppressed</span>
                    <strong>{num(result.suppressedCount)}</strong>
                  </div>
                  <div className="summary-stat summary-failed">
                    <span>Failed</span>
                    <strong>{num(result.failedCount)}</strong>
                  </div>
                </div>
                {result.partial && (
                  <div className="inline-note inline-note-warn">
                    <TriangleAlert size={14} />
                    <span>
                      Some recipients were skipped or failed. Retry the same campaign ID and content to try again.
                    </span>
                  </div>
                )}
                <p className="summary-note">
                  Accepted means the notification service took it — not that the push was displayed. Delivery continues
                  asynchronously.
                </p>
                <button type="button" className="btn btn-ghost btn-sm" onClick={requestNewCampaign} disabled={sending}>
                  <RefreshCw size={14} />
                  New campaign
                </button>
              </>
            ) : (
              <>
                <p className="eyebrow">DELIVERY NOTES</p>
                <h2>Who receives it</h2>
                <ul className="delivery-list">
                  <li>
                    <Users size={14} />
                    <span>
                      The backend decides recipients from each user&apos;s notification settings — there is no audience
                      selection.
                    </span>
                  </li>
                  <li>
                    <ShieldCheck size={14} />
                    <span>
                      Promotion, in-app and push preferences are respected. Users without a preference row count as
                      promotions allowed. Push also needs an enabled device.
                    </span>
                  </li>
                  <li>
                    <Clock size={14} />
                    <span>
                      Rate limit: {RATE_LIMIT_PER_MINUTE} sends per minute
                      {rateUsed > 0 ? ` · ${rateUsed} used in the last minute` : ''}.
                    </span>
                  </li>
                </ul>
                <p className="summary-note">
                  The campaign endpoint does not send marketing email. The backend sets type{' '}
                  <code>marketing.campaign</code> and category <code>PROMOTION</code> for you.
                </p>
              </>
            )}
          </section>
        </aside>
      </div>

      <p className="cms-footnote">
        <TriangleAlert size={12} />
        Reusing a campaign ID with changed content can return a 409. If the campaign content changes, start a new
        campaign instead of retrying.
      </p>

      <ConfirmDialog
        open={confirmOpen}
        title="Send this campaign?"
        message={
          <div className="confirm-summary">
            <p>The backend will decide who receives this from each user&apos;s notification settings.</p>
            <dl className="confirm-summary-list">
              <div>
                <dt>Title</dt>
                <dd>{pendingPayload?.title}</dd>
              </div>
              <div>
                <dt>Action</dt>
                <dd>{pendingPayload ? actionLabelOf(pendingPayload.actionType ?? 'NONE') : 'None'}</dd>
              </div>
              {pendingPayload?.expiresAt && (
                <div>
                  <dt>Expires</dt>
                  <dd>{formatDateTime(pendingPayload.expiresAt)}</dd>
                </div>
              )}
            </dl>
            <p className="confirm-hint">
              <ShieldCheck size={13} />
              Users who disabled promotions or have no enabled device won&apos;t receive a push.
            </p>
          </div>
        }
        confirmLabel="Send campaign"
        cancelLabel="Keep editing"
        tone="primary"
        busy={sending}
        onConfirm={handleConfirmSend}
        onCancel={() => {
          setConfirmOpen(false);
          setPendingPayload(null);
        }}
      />

      <ConfirmDialog
        open={newCampaignOpen}
        title="Start a new campaign?"
        message={
          <p>
            This generates a fresh campaign ID and clears the current draft. The campaign you already sent is not
            affected.
          </p>
        }
        confirmLabel="Start new campaign"
        cancelLabel="Keep this draft"
        tone="primary"
        onConfirm={startNewCampaign}
        onCancel={() => setNewCampaignOpen(false)}
      />
    </>
  );
}
