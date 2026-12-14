import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
  Users,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type {
  Campaign,
  CampaignActionType,
  CampaignChannel,
  CampaignProcessingResult,
  CreateCampaignRequest,
  EmailTemplate,
} from '../api/campaigns';
import { ApiError } from '../api';
import { useToast } from '../components/Toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Banner } from '../components/ui';
import { MediaLibraryDialog } from '../blog/components/MediaLibraryDialog';
import { copyToClipboard } from '../lib/clipboard';
import { navGuard } from '../lib/nav-guard';
import type { Route } from '../lib/routes';
import { formatDateTime, num } from '../lib/format';
import {
  ACTION_LABEL_MAX,
  BODY_MAX,
  CAMPAIGN_ACTIONS,
  CAMPAIGN_ACTION_MAP,
  CHANNELS,
  CHANNEL_VALUES,
  DEFAULT_CHANNELS,
  EMAIL_COLOR_PATTERN,
  EMAIL_FOOTER_MAX,
  EMAIL_HEADING_MAX,
  IMAGE_URL_MAX,
  RATE_LIMIT_PER_MINUTE,
  TITLE_MAX,
  actionButtonTextOf,
  actionLabelOf,
  buildCampaignRequest,
  campaignFingerprint,
  emailOpenRate,
  emptyCampaignForm,
  formFromCampaign,
  fromLocalInputValue,
  isHttpsUrl,
  localTimezoneLabel,
  mapServerMessages,
  newCampaignId,
  toLocalInputValue,
  validateCampaign,
  validateEmailDesign,
  validateScheduleAt,
} from '../lib/campaigns';
import type { CampaignFieldErrors, CampaignFieldKey, CampaignFormState } from '../lib/campaigns';
import { CharCounter, ChannelIcon } from './components/common';

/* ------------------------------------------------------------------ */

type LastAttempt = {
  payload: CreateCampaignRequest;
  fingerprint: string;
  result: CampaignProcessingResult | null;
  error: string | null;
  status: number;
};

type PreviewChannel = CampaignChannel;

const FIRST_FIELD_ORDER: CampaignFieldKey[] = [
  'campaignId',
  'title',
  'body',
  'channels',
  'actionType',
  'actionLabel',
  'imageUrl',
  'expiresAt',
  'emailHeading',
  'emailFooter',
  'emailColor',
  'scheduleAt',
];

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function snapshot(form: CampaignFormState): string {
  return JSON.stringify({ ...form, channels: CHANNEL_VALUES.filter(c => form.channels.includes(c)) });
}

function focusFirstError(errors: CampaignFieldErrors): void {
  const first = FIRST_FIELD_ORDER.find(key => errors[key]);
  if (!first) return;
  window.setTimeout(() => {
    document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
  }, 0);
}

/* ------------------------------------------------------------------ */
/* Previews                                                            */
/* ------------------------------------------------------------------ */

function ChannelPreviewTabs({
  active,
  onChange,
  channels,
}: {
  active: PreviewChannel;
  onChange: (channel: PreviewChannel) => void;
  channels: CampaignChannel[];
}) {
  const visible = channels.length ? channels : DEFAULT_CHANNELS;
  const current = visible.includes(active) ? active : visible[0];
  return (
    <div className="segmented campaign-preview-tabs" role="tablist" aria-label="Preview channel">
      {visible.map(channel => (
        <button
          key={channel}
          type="button"
          role="tab"
          aria-selected={current === channel}
          className={current === channel ? 'selected' : ''}
          onClick={() => onChange(channel)}
        >
          <ChannelIcon channel={channel} size={13} />
          {CHANNELS.find(item => item.value === channel)?.short ?? channel}
        </button>
      ))}
    </div>
  );
}

function CampaignPreview({
  form,
  activeChannel,
  onChannelChange,
  imageFailed,
  onImageFailed,
}: {
  form: CampaignFormState;
  activeChannel: PreviewChannel;
  onChannelChange: (channel: PreviewChannel) => void;
  imageFailed: boolean;
  onImageFailed: () => void;
}) {
  const channels = CHANNEL_VALUES.filter(channel => form.channels.includes(channel));
  const visible = channels.length ? channels : DEFAULT_CHANNELS;
  const current = visible.includes(activeChannel) ? activeChannel : visible[0];

  const title = form.title.trim() || 'Campaign title';
  const body = form.body.trim() || 'The campaign message appears here.';
  const actionText = form.actionType !== 'NONE' ? form.actionLabel.trim() || actionButtonTextOf(form.actionType) : '';
  const image = form.imageUrl.trim();
  const hasImage = Boolean(image) && isHttpsUrl(image) && !imageFailed;

  const email = form.emailTemplate;
  const emailColor = EMAIL_COLOR_PATTERN.test(email.color.trim()) ? email.color.trim() : '#125937';

  return (
    <section className="panel preview-panel campaign-preview" aria-label="Campaign preview">
      <p className="eyebrow">LIVE PREVIEW</p>
      <h2>How it reads</h2>
      <ChannelPreviewTabs active={current} onChange={onChannelChange} channels={channels} />

      {current === 'EMAIL' ? (
        <div className="email-preview-wrap">
          <div className="email-mock" style={{ borderTopColor: emailColor }}>
            <strong style={{ color: emailColor }}>{email.heading.trim() || title}</strong>
            <p>{body}</p>
            {actionText && (
              <span className="email-cta" style={{ background: emailColor }}>
                {actionText}
              </span>
            )}
            <small>{email.footer.trim() || 'Email footer appears here.'}</small>
          </div>
          <p className="preview-note">
            The email uses the structured template design — plain text heading, footer and accent colour. The
            promotional image is not part of the email template.
          </p>
        </div>
      ) : (
        <div className={`push-preview${current === 'PUSH' ? ' is-push' : ''}`}>
          <div className="push-card">
            {hasImage ? (
              <img className="push-image" src={image} alt="" onError={onImageFailed} />
            ) : (
              <div className="push-image-empty">
                <ImageIcon size={20} />
                <span>{image && isHttpsUrl(image) ? 'Image unavailable' : 'No image'}</span>
              </div>
            )}
            <div className="push-card-body">
              <span className="push-app">
                {current === 'PUSH' ? <Smartphone size={11} /> : <Bell size={11} />}
                rown · {current === 'PUSH' ? 'push notification' : 'in-app notification'}
              </span>
              <strong>{title}</strong>
              <p>{body}</p>
              {actionText && <span className="push-action">{actionText}</span>}
            </div>
          </div>
        </div>
      )}

      <p className="preview-note">
        {current === 'PUSH'
          ? 'Push previews vary by device and may truncate the body. The full text is always available in-app.'
          : current === 'IN_APP'
            ? 'In-app campaigns appear in the customer’s notification inbox with the promotional image.'
            : 'Email engagement is estimated from tracked image loads and link requests.'}
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

/**
 * Compose a marketing campaign.
 *
 * - New campaign mode (`campaignId` null): a fresh UUID is generated once and
 *   reused for every action so the backend can treat retries as idempotent.
 * - Edit mode (`campaignId` set): loads the draft, reuses its UUID and saves
 *   or publishes through the draft endpoints.
 */
export function CampaignComposerPage({
  campaignId,
  onNavigate,
}: {
  campaignId: string | null;
  onNavigate: (route: Route) => void;
}) {
  const toast = useToast();
  const editing = Boolean(campaignId);

  const [form, setForm] = useState<CampaignFormState>(() => emptyCampaignForm(campaignId ?? newCampaignId()));
  const [baseline, setBaseline] = useState<string>(() => snapshot(form));
  const [errors, setErrors] = useState<CampaignFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notEditable, setNotEditable] = useState<Campaign | null>(null);

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [selectedTemplateName, setSelectedTemplateName] = useState('');

  const [busyAction, setBusyAction] = useState<'draft' | 'send' | 'schedule' | null>(null);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [confirmScheduleOpen, setConfirmScheduleOpen] = useState(false);
  const [pendingSendPayload, setPendingSendPayload] = useState<CreateCampaignRequest | null>(null);

  const [deliveryMode, setDeliveryMode] = useState<'now' | 'later'>('now');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');

  const [lastAttempt, setLastAttempt] = useState<LastAttempt | null>(null);
  const [result, setResult] = useState<CampaignProcessingResult | null>(null);
  const [sentCampaignId, setSentCampaignId] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);

  const [activePreview, setActivePreview] = useState<PreviewChannel>('IN_APP');
  const [imageFailed, setImageFailed] = useState(false);
  const [mediaLibraryOpen, setMediaLibraryOpen] = useState(false);
  const [idCopied, setIdCopied] = useState(false);
  const [rateUsed, setRateUsed] = useState(0);

  const busyRef = useRef(false);
  const copyTimer = useRef<number | null>(null);
  const sendTimestamps = useRef<number[]>([]);
  const dirtyRef = useRef(false);

  const dirty = snapshot(form) !== baseline;
  dirtyRef.current = dirty;

  const formRef = useRef(form);
  formRef.current = form;

  /* ---- initial load ---- */

  useEffect(() => {
    if (!campaignId) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);
    campaignsApi
      .getCampaign(campaignId)
      .then(campaign => {
        if (!alive) return;
        if (campaign.status !== 'DRAFT') {
          setNotEditable(campaign);
          return;
        }
        const next = formFromCampaign(campaign);
        setForm(next);
        setBaseline(snapshot(next));
        setImageFailed(false);
      })
      .catch(e => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : 'The draft could not be loaded.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [campaignId]);

  /* Email templates power the design selector. A failure here must not block composing. */
  useEffect(() => {
    let alive = true;
    campaignsApi
      .getEmailTemplates()
      .then(list => {
        if (alive) setTemplates(list);
      })
      .catch(() => {
        /* optional convenience — the design fields remain editable */
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  /* Unsaved-work navigation guard, matching the blog editor's behaviour. */
  useEffect(() => {
    if (!dirty || loading || result || notEditable) return;
    return navGuard.register(() =>
      editing
        ? 'You have unsaved changes to this draft. They have not been saved to the server.'
        : 'This new campaign has not been saved yet. Saving it as a draft keeps your work.',
    );
  }, [dirty, loading, result, editing, notEditable]);

  useEffect(() => {
    if (!dirty || loading || result) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, loading, result]);

  /* ---- field editing ---- */

  const clearError = (key: CampaignFieldKey) => {
    setErrors(current => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  };

  const update = <K extends keyof CampaignFormState>(key: K, value: CampaignFormState[K]) => {
    setForm(current => ({ ...current, [key]: value }));
    if (key === 'title' || key === 'body') clearError(key);
  };

  function toggleChannel(channel: CampaignChannel, checked: boolean) {
    setForm(current => {
      const next = checked
        ? CHANNEL_VALUES.filter(item => current.channels.includes(item) || item === channel)
        : current.channels.filter(item => item !== channel);
      return { ...current, channels: next };
    });
    clearError('channels');
  }

  function toggleAllChannels(checked: boolean) {
    setForm(current => ({ ...current, channels: checked ? [...CHANNEL_VALUES] : [] }));
    clearError('channels');
  }

  function changeActionType(actionType: CampaignActionType) {
    setForm(current => {
      const previousSuggested = actionButtonTextOf(current.actionType);
      const currentLabel = current.actionLabel.trim();
      let nextLabel = current.actionLabel;
      if (actionType === 'NONE') {
        nextLabel = '';
      } else if (!currentLabel || currentLabel === previousSuggested) {
        nextLabel = actionButtonTextOf(actionType);
      }
      return { ...current, actionType, actionLabel: nextLabel };
    });
    setErrors(current => {
      const next = { ...current };
      delete next.actionType;
      delete next.actionLabel;
      return next;
    });
  }

  function updateEmailField(key: 'heading' | 'footer' | 'color', value: string) {
    setForm(current => ({ ...current, emailTemplate: { ...current.emailTemplate, [key]: value } }));
    clearError(key === 'heading' ? 'emailHeading' : key === 'footer' ? 'emailFooter' : 'emailColor');
  }

  function applyTemplate(name: string) {
    setSelectedTemplateName(name);
    const template = templates.find(item => item.name === name);
    if (!template) return;
    setForm(current => ({
      ...current,
      emailTemplate: {
        heading: template.design.heading,
        footer: template.design.footer,
        color: template.design.color || current.emailTemplate.color,
      },
    }));
    setErrors(current => {
      const next = { ...current };
      delete next.emailHeading;
      delete next.emailFooter;
      delete next.emailColor;
      return next;
    });
  }

  async function copyCampaignId() {
    const ok = await copyToClipboard(form.campaignId);
    if (!ok) {
      toast.error('Copying failed. Your browser blocked clipboard access.');
      return;
    }
    setIdCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setIdCopied(false), 1600);
  }

  function regenerateId() {
    if (editing) return;
    update('campaignId', newCampaignId());
    setLastAttempt(null);
    setConflict(null);
  }

  const emailSelected = form.channels.includes('EMAIL');
  const scheduleCombined = scheduleDate && scheduleTime ? `${scheduleDate}T${scheduleTime}` : '';
  const scheduleProblem = deliveryMode === 'later' ? validateScheduleAt(scheduleCombined, { expiresAt: form.expiresAt || null }) : null;

  /* ---- validation ---- */

  function validateFor(action: 'draft' | 'send' | 'schedule'): CampaignFieldErrors {
    const found = validateCampaign(formRef.current);
    if (action !== 'draft' && deliveryMode === 'later') {
      const problem = validateScheduleAt(scheduleCombined, { expiresAt: formRef.current.expiresAt || null });
      if (problem) found.scheduleAt = problem;
    }
    return found;
  }

  function reportValidation(found: CampaignFieldErrors): boolean {
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      focusFirstError(found);
      return true;
    }
    return false;
  }

  /* ---- shared error handling ---- */

  const handleFailure = useCallback(
    (e: unknown, fallback: string) => {
      const apiError = e instanceof ApiError ? e : null;
      const message = e instanceof Error ? e.message : fallback;
      if (apiError?.status === 400) {
        const mapped = mapServerMessages(apiError.serverMessages);
        setErrors(mapped);
        if (!Object.keys(mapped).length) setFormError(message);
      } else if (apiError?.status === 409) {
        setConflict(message);
        setFormError(message);
      } else {
        setFormError(message);
      }
      toast.error('Campaign not saved', message);
    },
    [toast],
  );

  /* ---- save draft ---- */

  const saveDraft = useCallback(
    async (options: { quiet?: boolean; navigateAfter?: boolean } = {}): Promise<string | null> => {
      if (busyRef.current) return null;
      const current = formRef.current;
      const found = validateFor('draft');
      if (options.navigateAfter && reportValidation(found)) return null;
      if (Object.keys(found).length) {
        if (!options.navigateAfter) reportValidation(found);
        return null;
      }

      busyRef.current = true;
      setBusyAction('draft');
      setFormError(null);
      setConflict(null);
      const payload = buildCampaignRequest(current);

      try {
        const response = await campaignsApi.saveDraft(payload);
        const savedId = response.campaignId || payload.campaignId;
        const nextForm = { ...current, campaignId: savedId };
        if (savedId !== current.campaignId) setForm(nextForm);
        setBaseline(snapshot(nextForm));
        setErrors({});
        setLastAttempt(null);
        if (!options.quiet) toast.success('Draft saved', 'No notifications were sent.');
        if (options.navigateAfter) {
          navGuard.allowNextChange();
          onNavigate({ name: 'marketing-edit', campaignId: savedId });
        }
        return savedId;
      } catch (e) {
        handleFailure(e, 'The draft could not be saved.');
        return null;
      } finally {
        busyRef.current = false;
        setBusyAction(null);
      }
    },
    // reportValidation reads refs/state setters only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [campaignId, editing, handleFailure, onNavigate, toast],
  );

  /* ---- send ---- */

  const send = useCallback(
    async (payload: CreateCampaignRequest) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusyAction('send');
      setFormError(null);
      setConflict(null);

      const now = Date.now();
      sendTimestamps.current = [...sendTimestamps.current.filter(stamp => now - stamp < 60_000), now];
      setRateUsed(sendTimestamps.current.length);

      try {
        const data = await campaignsApi.sendCampaign(payload);
        setResult(data);
        setSentCampaignId(payload.campaignId);
        setLastAttempt({
          payload,
          fingerprint: campaignFingerprint(payload),
          result: data,
          error: null,
          status: 200,
        });
        if (data.partial) {
          toast.info(
            'Campaign partially processed',
            `${num(data.failedCount)} failed and ${num(data.suppressedCount)} were suppressed. You can retry with the identical campaign details.`,
          );
        } else {
          toast.success(
            'Campaign processed successfully',
            `${num(data.acceptedCount)} recipients accepted for processing.`,
          );
        }
      } catch (e) {
        const apiError = e instanceof ApiError ? e : null;
        const status = apiError?.status ?? 0;
        const message = e instanceof Error ? e.message : 'The campaign could not be sent.';
        setLastAttempt({ payload, fingerprint: campaignFingerprint(payload), result: null, error: message, status });
        if (apiError?.status === 400) {
          const mapped = mapServerMessages(apiError.serverMessages);
          setErrors(mapped);
          if (!Object.keys(mapped).length) setFormError(message);
        } else {
          setFormError(message);
        }
        if (apiError?.status === 409) setConflict(message);
        toast.error('Campaign not sent', message);
      } finally {
        busyRef.current = false;
        setBusyAction(null);
      }
    },
    [toast],
  );

  function requestSubmit(event: FormEvent) {
    event.preventDefault();
    if (busyRef.current) return;
    const found = validateFor('send');
    if (reportValidation(found)) return;

    if (deliveryMode === 'later') {
      setConfirmScheduleOpen(true);
      return;
    }
    setPendingSendPayload(buildCampaignRequest(formRef.current));
    setConfirmSendOpen(true);
  }

  async function handleConfirmSend() {
    const request = pendingSendPayload;
    setConfirmSendOpen(false);
    setPendingSendPayload(null);
    if (!request || busyRef.current) return;

    /*
     * Editing an existing draft before publishing must save the updated
     * draft first, then publish through the draft endpoint.
     */
    if (editing) {
      const savedId = await saveDraft({ quiet: true });
      if (!savedId) return;
      if (busyRef.current) return;
      busyRef.current = true;
      setBusyAction('send');
      setFormError(null);
      setConflict(null);
      const now = Date.now();
      sendTimestamps.current = [...sendTimestamps.current.filter(stamp => now - stamp < 60_000), now];
      setRateUsed(sendTimestamps.current.length);
      try {
        const data = await campaignsApi.publishDraft(savedId);
        setResult(data);
        setSentCampaignId(savedId);
        setLastAttempt({ payload: request, fingerprint: campaignFingerprint(request), result: data, error: null, status: 201 });
        if (data.partial) {
          toast.info(
            'Campaign partially processed',
            `${num(data.failedCount)} failed and ${num(data.suppressedCount)} were suppressed.`,
          );
        } else {
          toast.success('Campaign processed successfully', `${num(data.acceptedCount)} recipients accepted for processing.`);
        }
      } catch (e) {
        const message = e instanceof Error ? e.message : 'The draft could not be published.';
        setFormError(message);
        if (e instanceof ApiError && e.status === 409) setConflict(message);
        toast.error('Campaign not sent', message);
      } finally {
        busyRef.current = false;
        setBusyAction(null);
      }
      return;
    }

    await send(request);
  }

  /* ---- schedule ---- */

  async function handleConfirmSchedule() {
    setConfirmScheduleOpen(false);
    if (busyRef.current) return;
    const found = validateFor('schedule');
    if (reportValidation(found)) return;
    const parsed = fromLocalInputValue(scheduleCombined);
    if (!parsed) return;

    const savedId = await saveDraft({ quiet: true });
    if (!savedId) return;
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyAction('schedule');
    setFormError(null);
    setConflict(null);
    try {
      await campaignsApi.scheduleCampaign(savedId, parsed.toISOString());
      setBaseline(snapshot({ ...formRef.current, campaignId: savedId }));
      toast.success(
        'Campaign scheduled',
        `It will be sent around ${formatDateTime(parsed.toISOString())}. The backend checks due campaigns about every 30 seconds.`,
      );
      navGuard.allowNextChange();
      onNavigate({ name: 'marketing-campaign', campaignId: savedId, tab: 'overview' });
    } catch (e) {
      const apiError = e instanceof ApiError ? e : null;
      const message = e instanceof Error ? e.message : 'The campaign could not be scheduled.';
      if (apiError?.status === 400) {
        const mapped = mapServerMessages(apiError.serverMessages);
        setErrors(mapped);
        if (!Object.keys(mapped).length) setFormError(message);
      } else {
        setFormError(message);
      }
      if (apiError?.status === 409) setConflict(message);
      toast.error('Campaign not scheduled', message);
    } finally {
      busyRef.current = false;
      setBusyAction(null);
    }
  }

  /* ---- retry identical ---- */

  /** Retrying only makes sense while the previous attempt did not fully finish. */
  const retryAvailable = Boolean(
    lastAttempt &&
      (lastAttempt.result?.partial ||
        lastAttempt.status === 0 ||
        lastAttempt.status === 408 ||
        lastAttempt.status === 429 ||
        lastAttempt.status >= 500),
  );

  const retryPayload = lastAttempt?.payload ?? null;
  const formDivergedFromRetry = Boolean(
    retryPayload && campaignFingerprint(buildCampaignRequest(form)) !== lastAttempt?.fingerprint,
  );

  function handleRetry() {
    if (!lastAttempt || busyRef.current) return;
    void send(lastAttempt.payload);
  }

  /* ---- new campaign / reset ---- */

  function startFresh(withNewId: boolean) {
    const next = emptyCampaignForm(withNewId ? newCampaignId() : form.campaignId);
    setForm(next);
    setBaseline(snapshot(next));
    setErrors({});
    setFormError(null);
    setConflict(null);
    setResult(null);
    setSentCampaignId(null);
    setLastAttempt(null);
    setImageFailed(false);
    setSelectedTemplateName('');
    setDeliveryMode('now');
    setScheduleDate('');
    setScheduleTime('');
    toast.info('Started a new campaign', 'A fresh campaign ID has been generated.');
  }

  function useNewIdForSameContent() {
    // Keeps the composed content but changes the idempotency key, for sending
    // the same offer as a genuinely new campaign after a 409.
    const next = { ...form, campaignId: newCampaignId() };
    setForm(next);
    setBaseline(snapshot(next));
    setConflict(null);
    setFormError(null);
    setLastAttempt(null);
    toast.info('New campaign ID generated', 'Review and send again — this will be a separate campaign.');
  }

  /* ---- render guards ---- */

  if (loading) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / EDIT DRAFT</p>
            <h1>Loading draft…</h1>
          </div>
        </header>
        <div className="panel editor-loading" role="status" aria-live="polite">
          <Loader2 size={18} className="spin" />
          <span>Fetching the draft content.</span>
        </div>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / EDIT DRAFT</p>
            <h1>Could not load this draft</h1>
          </div>
        </header>
        <Banner tone="error" message={loadError} onDismiss={() => setLoadError(null)} />
        <div className="panel inline-empty">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate({ name: 'marketing-campaigns', status: 'DRAFT' })}
          >
            <ArrowLeft size={14} /> Back to drafts
          </button>
        </div>
      </>
    );
  }

  if (notEditable) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / EDIT DRAFT</p>
            <h1>This campaign can no longer be edited</h1>
            <p className="subtle">
              Campaigns can only be edited while they are drafts. This one is{' '}
              {notEditable.status === 'SCHEDULED'
                ? 'scheduled — unschedule it first to edit it.'
                : `already ${notEditable.status.toLowerCase()}${notEditable.status === 'COMPLETED' ? 'd' : 'ing'}.`}
            </p>
          </div>
        </header>
        <div className="panel inline-empty">
          <TriangleAlert size={22} />
          <p>Only draft campaigns can be edited. Duplicate the campaign to reuse its content safely.</p>
          <div className="empty-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() =>
                onNavigate({ name: 'marketing-campaign', campaignId: notEditable.id, tab: 'overview' })
              }
            >
              View campaign
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onNavigate({ name: 'marketing-campaigns', status: null })}
            >
              <ArrowLeft size={14} /> All campaigns
            </button>
          </div>
        </div>
      </>
    );
  }

  /* ---- main render ---- */

  const previewImage = form.imageUrl.trim();
  const actionMeta = CAMPAIGN_ACTION_MAP.get(form.actionType);
  const emailErrors = validateEmailDesign(form);
  const sending = busyAction === 'send';
  const savingDraft = busyAction === 'draft';
  const scheduling = busyAction === 'schedule';
  const busy = Boolean(busyAction);
  const allChannelsSelected = form.channels.length === CHANNEL_VALUES.length;

  return (
    <>
      <header className="content-head editor-head">
        <div className="editor-head-text">
          <button
            type="button"
            className="back-link"
            onClick={() => onNavigate({ name: 'marketing-campaigns', status: null })}
          >
            <ArrowLeft size={14} /> All campaigns
          </button>
          <p className="eyebrow">MARKETING / {editing ? 'EDIT DRAFT' : 'CREATE CAMPAIGN'}</p>
          <h1>{form.title.trim() || (editing ? 'Edit draft' : 'Create campaign')}</h1>
          <p className="subtle">
            Compose the campaign, choose delivery channels and a call-to-action. The backend decides who receives it
            from each customer&apos;s notification settings.
          </p>
        </div>
        <div className="header-actions editor-actions">
          {editing ? (
            <span className="stat-chip">
              <b>Draft</b> {form.campaignId.slice(0, 8)}
            </span>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void copyCampaignId()}
              title="Copy campaign ID"
            >
              {idCopied ? <CheckCircle2 size={14} /> : <Copy size={14} />}
              {idCopied ? 'Copied' : 'Copy ID'}
            </button>
          )}
        </div>
      </header>

      {formError && <Banner tone="error" message={formError} onDismiss={() => setFormError(null)} />}

      {conflict && (
        <div className="restore-bar restore-bar-warn" role="alert">
          <TriangleAlert size={15} />
          <span>
            The server refused this campaign ID: {conflict} A campaign ID can only be reused with identical content.
            {editing ? ' Reload the draft to see its latest saved state.' : ' Start a new campaign or use a fresh campaign ID for the same content.'}
          </span>
          <div className="restore-actions">
            {editing ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onNavigate({ name: 'marketing-campaign', campaignId: form.campaignId, tab: 'overview' })}
              >
                Open campaign
              </button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={useNewIdForSameContent}>
                <RefreshCw size={14} /> Use a new campaign ID
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => startFresh(true)}>
              Start a new campaign
            </button>
          </div>
        </div>
      )}

      <div className="campaigns-layout">
        <section className="panel campaign-panel">
          <form onSubmit={requestSubmit} noValidate>
            {/* Campaign ID */}
            {!editing && (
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
                    {idCopied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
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
            )}

            {/* Section A — content */}
            <h2 className="composer-section-title">
              <span>1</span> Campaign content
            </h2>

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
                <CharCounter length={form.title.length} max={TITLE_MAX} />
              </div>
              {errors.title && (
                <span className="field-error" role="alert">
                  {errors.title}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="campaign-body">
                Message
              </label>
              <textarea
                id="campaign-body"
                rows={5}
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
                <CharCounter length={form.body.length} max={BODY_MAX} />
              </div>
              {errors.body && (
                <span className="field-error" role="alert">
                  {errors.body}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="campaign-image">
                Promotional image URL <span className="field-optional">optional</span>
              </label>
              <div className="campaign-image-row">
                <input
                  id="campaign-image"
                  type="url"
                  value={form.imageUrl}
                  maxLength={IMAGE_URL_MAX + 40}
                  onChange={event => {
                    setImageFailed(false);
                    update('imageUrl', event.target.value);
                    clearError('imageUrl');
                  }}
                  data-field="imageUrl"
                  aria-invalid={Boolean(errors.imageUrl)}
                  placeholder="https://cdn.rown.xyz/campaigns/topup.jpg"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setMediaLibraryOpen(true)}
                  title="Choose or upload an image from the media library"
                >
                  <ImageIcon size={14} /> Media library
                </button>
              </div>
              <span className="field-hint">
                Public HTTPS image URL. Used for in-app and rich push. Older clients ignore it and show the title and
                body; iOS needs a Notification Service Extension for rich push. It is not rendered in the email template.
              </span>
              {errors.imageUrl && (
                <span className="field-error" role="alert">
                  {errors.imageUrl}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="campaign-expires">
                Expiry <span className="field-optional">optional</span>
              </label>
              <input
                id="campaign-expires"
                type="datetime-local"
                value={form.expiresAt}
                min={toLocalInputValue(new Date())}
                max={toLocalInputValue(new Date(Date.now() + ONE_YEAR_MS))}
                onChange={event => {
                  update('expiresAt', event.target.value);
                  clearError('expiresAt');
                }}
                data-field="expiresAt"
                aria-invalid={Boolean(errors.expiresAt)}
              />
              <span className="field-hint">
                Must be in the future and within one year. For scheduled campaigns, expiry must be after the send time.
              </span>
              {errors.expiresAt && (
                <span className="field-error" role="alert">
                  {errors.expiresAt}
                </span>
              )}
            </div>

            {/* Section B — channels */}
            <h2 className="composer-section-title">
              <span>2</span> Delivery channels
            </h2>
            <div className="field" data-field="channels">
              <label className="check-row check-row-all">
                <input
                  type="checkbox"
                  checked={allChannelsSelected}
                  onChange={event => toggleAllChannels(event.target.checked)}
                />
                <span>Select All Channels</span>
              </label>
              <div className="channel-options" role="group" aria-label="Delivery channels">
                {CHANNELS.map(channel => {
                  const checked = form.channels.includes(channel.value);
                  return (
                    <label
                      key={channel.value}
                      className={`channel-option${checked ? ' selected' : ''} channel-option-${channel.value.toLowerCase()}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={event => toggleChannel(channel.value, event.target.checked)}
                      />
                      <span className="channel-option-icon">
                        <ChannelIcon channel={channel.value} size={16} />
                      </span>
                      <span className="channel-option-text">
                        <strong>{channel.label}</strong>
                        <small>{channel.description}</small>
                      </span>
                    </label>
                  );
                })}
              </div>
              <span className="field-hint">
                Omit or select one or more channels. At least one delivery channel must be selected.
                {emailSelected ? ' Email requires verified addresses and an explicit opt-in.' : ''}
              </span>
              {errors.channels && (
                <span className="field-error" role="alert">
                  {errors.channels}
                </span>
              )}
            </div>

            {/* Section C — call to action */}
            <h2 className="composer-section-title">
              <span>3</span> Call to action
            </h2>
            <div className="field">
              <label className="field-label" htmlFor="campaign-action">
                Action destination
              </label>
              <select
                id="campaign-action"
                value={form.actionType}
                onChange={event => changeActionType(event.target.value as CampaignActionType)}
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

            {form.actionType !== 'NONE' && (
              <div className="field">
                <label className="field-label" htmlFor="campaign-action-label">
                  Button label
                </label>
                <input
                  id="campaign-action-label"
                  type="text"
                  value={form.actionLabel}
                  maxLength={ACTION_LABEL_MAX + 20}
                  onChange={event => {
                    update('actionLabel', event.target.value);
                    clearError('actionLabel');
                  }}
                  data-field="actionLabel"
                  aria-invalid={Boolean(errors.actionLabel)}
                  placeholder={actionButtonTextOf(form.actionType) || 'Buy Airtime'}
                />
                <div className="field-hint-row">
                  <span className="field-hint">Shown on the notification button.</span>
                  <CharCounter length={form.actionLabel.length} max={ACTION_LABEL_MAX} />
                </div>
                {errors.actionLabel && (
                  <span className="field-error" role="alert">
                    {errors.actionLabel}
                  </span>
                )}
              </div>
            )}

            {/* Section D — email design */}
            {emailSelected && (
              <>
                <h2 className="composer-section-title">
                  <span>4</span> Email design
                </h2>
                <div className="email-design-panel">
                  <div className="field">
                    <label className="field-label" htmlFor="campaign-email-template">
                      Email template
                    </label>
                    <select
                      id="campaign-email-template"
                      value={selectedTemplateName}
                      onChange={event => applyTemplate(event.target.value)}
                    >
                      <option value="">No template — enter the design below</option>
                      {templates.map(template => (
                        <option key={template.name} value={template.name}>
                          {template.name}
                        </option>
                      ))}
                    </select>
                    <span className="field-hint">
                      Copies the template&apos;s heading, footer and colour into this campaign. The campaign stores a
                      snapshot — later template changes do not affect it.
                    </span>
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="campaign-email-heading">
                      Email heading
                    </label>
                    <input
                      id="campaign-email-heading"
                      type="text"
                      value={form.emailTemplate.heading}
                      maxLength={EMAIL_HEADING_MAX + 20}
                      onChange={event => updateEmailField('heading', event.target.value)}
                      data-field="emailHeading"
                      aria-invalid={Boolean(errors.emailHeading)}
                      placeholder="Enjoy More with Rown"
                    />
                    <div className="field-hint-row">
                      <span className="field-hint">Optional. If you add an email design, heading and footer are required.</span>
                      <CharCounter length={form.emailTemplate.heading.length} max={EMAIL_HEADING_MAX} />
                    </div>
                    {errors.emailHeading && (
                      <span className="field-error" role="alert">
                        {errors.emailHeading}
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="campaign-email-color">
                      Accent colour
                    </label>
                    <div className="color-row">
                      <input
                        type="color"
                        className="color-swatch"
                        value={EMAIL_COLOR_PATTERN.test(form.emailTemplate.color) ? form.emailTemplate.color : '#125937'}
                        onChange={event => updateEmailField('color', event.target.value)}
                        aria-label="Pick email accent colour"
                      />
                      <input
                        id="campaign-email-color"
                        type="text"
                        value={form.emailTemplate.color}
                        maxLength={9}
                        onChange={event => updateEmailField('color', event.target.value)}
                        data-field="emailColor"
                        aria-invalid={Boolean(errors.emailColor)}
                        placeholder="#125937"
                      />
                    </div>
                    {errors.emailColor && (
                      <span className="field-error" role="alert">
                        {errors.emailColor}
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="campaign-email-footer">
                      Email footer
                    </label>
                    <textarea
                      id="campaign-email-footer"
                      rows={2}
                      value={form.emailTemplate.footer}
                      maxLength={EMAIL_FOOTER_MAX + 100}
                      onChange={event => updateEmailField('footer', event.target.value)}
                      data-field="emailFooter"
                      aria-invalid={Boolean(errors.emailFooter)}
                      placeholder="Thank you for choosing Rown."
                    />
                    <div className="field-hint-row">
                      <span className="field-hint">Plain text only — the backend supports structured designs, not HTML.</span>
                      <CharCounter length={form.emailTemplate.footer.length} max={EMAIL_FOOTER_MAX} />
                    </div>
                    {errors.emailFooter && (
                      <span className="field-error" role="alert">
                        {errors.emailFooter}
                      </span>
                    )}
                  </div>
                  {Object.keys(emailErrors).length > 0 && (
                    <p className="field-hint">
                      Leave all three fields empty to send the email without a custom design.
                    </p>
                  )}
                </div>
              </>
            )}

            {/* Section E — delivery */}
            <h2 className="composer-section-title">
              <span>{emailSelected ? 5 : 4}</span> Delivery
            </h2>
            <div className="delivery-options" role="radiogroup" aria-label="Delivery timing">
              <label className={`delivery-option${deliveryMode === 'now' ? ' selected' : ''}`}>
                <input
                  type="radio"
                  name="delivery-mode"
                  checked={deliveryMode === 'now'}
                  onChange={() => setDeliveryMode('now')}
                />
                <span>
                  <strong>Send immediately</strong>
                  <small>Processing starts as soon as you confirm.</small>
                </span>
              </label>
              <label className={`delivery-option${deliveryMode === 'later' ? ' selected' : ''}`}>
                <input
                  type="radio"
                  name="delivery-mode"
                  checked={deliveryMode === 'later'}
                  onChange={() => setDeliveryMode('later')}
                />
                <span>
                  <strong>Schedule for later</strong>
                  <small>Saved as a draft, then scheduled for the chosen time.</small>
                </span>
              </label>
            </div>

            {deliveryMode === 'later' && (
              <div className="schedule-fields" data-field="scheduleAt">
                <label className="field">
                  <span className="field-label">Send date</span>
                  <input
                    type="date"
                    value={scheduleDate}
                    min={toLocalInputValue(new Date()).split('T')[0]}
                    onChange={event => {
                      setScheduleDate(event.target.value);
                      clearError('scheduleAt');
                    }}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Send time</span>
                  <input
                    type="time"
                    value={scheduleTime}
                    onChange={event => {
                      setScheduleTime(event.target.value);
                      clearError('scheduleAt');
                    }}
                  />
                </label>
                <p className="schedule-timezone">
                  <Clock size={14} aria-hidden="true" />
                  <span>
                    Timezone: <strong>{localTimezoneLabel()}</strong>
                    {scheduleCombined && fromLocalInputValue(scheduleCombined)
                      ? ` · sends at ${formatDateTime(
                          fromLocalInputValue(scheduleCombined)!.toISOString(),
                        )} local time`
                      : ''}
                  </span>
                </p>
                {(errors.scheduleAt || scheduleProblem) && (
                  <p className="field-error" role="alert">
                    {errors.scheduleAt ?? scheduleProblem}
                  </p>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="campaign-actions">
              {deliveryMode === 'now' ? (
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {sending ? <Loader2 size={15} className="spin" /> : <Send size={15} />}
                  {sending ? 'Sending…' : 'Send Campaign'}
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {scheduling ? <Loader2 size={15} className="spin" /> : <CalendarClock size={15} />}
                  {scheduling ? 'Scheduling…' : 'Schedule Campaign'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void saveDraft({ navigateAfter: !editing })}
                disabled={busy}
              >
                {savingDraft ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                {savingDraft ? 'Saving…' : 'Save Draft'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  if (!dirty) {
                    onNavigate({ name: 'marketing-campaigns', status: null });
                    return;
                  }
                  if (window.confirm('Discard your unsaved campaign changes?')) {
                    setBaseline(snapshot(form));
                    onNavigate({ name: 'marketing-campaigns', status: null });
                  }
                }}
                disabled={busy}
              >
                Cancel
              </button>
              {retryAvailable && lastAttempt && (
                <button type="button" className="btn btn-ghost" onClick={handleRetry} disabled={busy}>
                  <RotateCcw size={15} />
                  Retry identical send
                </button>
              )}
            </div>

            {retryAvailable && lastAttempt && (
              <p className="campaign-retry-hint">
                Retrying re-sends the exact payload and campaign ID from the last attempt, so it is safe after a timeout
                or a partial run.
                {formDivergedFromRetry
                  ? ' The form has changed since that attempt; the original payload is what gets sent.'
                  : ''}
              </p>
            )}
          </form>
        </section>

        <aside className="campaign-side">
          <CampaignPreview
            form={form}
            activeChannel={activePreview}
            onChannelChange={setActivePreview}
            imageFailed={imageFailed}
            onImageFailed={() => setImageFailed(true)}
          />

          <section className="panel summary-panel" aria-label="Campaign result">
            {result ? (
              <>
                <p className="eyebrow">RESULT</p>
                <h2>{result.partial ? 'Partially processed' : 'Campaign processed'}</h2>
                {result.partial ? (
                  <div className="inline-note inline-note-warn">
                    <TriangleAlert size={14} />
                    <span>
                      Your campaign was partially processed. {num(result.failedCount)} recipient
                      {result.failedCount === 1 ? '' : 's'} failed processing. You can retry using the original campaign
                      details.
                    </span>
                  </div>
                ) : (
                  <div className="inline-note inline-note-ok">
                    <CheckCircle2 size={14} />
                    <span>Campaign processed successfully. {num(result.acceptedCount)} recipients accepted for processing.</span>
                  </div>
                )}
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
                <p className="summary-note">
                  Accepted means the notification service took it — not that it was delivered or displayed. Delivery
                  continues asynchronously.
                </p>
                <div className="campaign-result-actions">
                  {sentCampaignId && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        onNavigate({ name: 'marketing-campaign', campaignId: sentCampaignId, tab: 'overview' })
                      }
                    >
                      View campaign
                    </button>
                  )}
                  {result.partial && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleRetry}
                      disabled={busy}
                    >
                      <RotateCcw size={14} /> Retry identical send
                    </button>
                  )}
                  {!result.partial && (
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => startFresh(true)} disabled={busy}>
                      <RefreshCw size={14} /> New campaign
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="eyebrow">AUDIENCE</p>
                <h2>Who receives it</h2>
                <ul className="delivery-list">
                  <li>
                    <Users size={14} />
                    <span>
                      Eligible customers will receive this campaign through their enabled notification channels. Customer
                      communication preferences are automatically respected.
                    </span>
                  </li>
                  <li>
                    <ShieldCheck size={14} />
                    <span>
                      There is no audience selection. Promotion, in-app, push and email preferences decide delivery;
                      missing preference rows count as promotions allowed. Push also needs an enabled device.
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
                  Email is only sent when <code>EMAIL</code> is selected, the customer allows email, and the address is
                  verified. Expiry is optional; a campaign cannot be recalled once processing begins.
                </p>
              </>
            )}
          </section>
        </aside>
      </div>

      <p className="cms-footnote">
        <TriangleAlert size={12} />
        Reusing a campaign ID with changed content or channels returns a 409. If the campaign content changes after
        processing, create a new campaign or duplicate it instead of retrying.
      </p>

      {/* Send confirmation */}
      <ConfirmDialog
        open={confirmSendOpen}
        busy={sending}
        tone="primary"
        title="Send this campaign?"
        confirmLabel="Send Campaign"
        cancelLabel="Cancel"
        message={
          <div className="confirm-summary">
            <p>
              This campaign will be sent to eligible customers through the selected channels. Customer notification
              preferences will be respected. Once processing begins, the campaign cannot be recalled.
            </p>
            <dl className="confirm-summary-list">
              <div>
                <dt>Title</dt>
                <dd>{pendingSendPayload?.title}</dd>
              </div>
              <div>
                <dt>Channels</dt>
                <dd>
                  {(pendingSendPayload?.channels ?? []).join(', ') || DEFAULT_CHANNELS.join(', ')}
                </dd>
              </div>
              <div>
                <dt>CTA</dt>
                <dd>{actionLabelOf(pendingSendPayload?.actionType ?? 'NONE')}</dd>
              </div>
              <div>
                <dt>Expiry</dt>
                <dd>{pendingSendPayload?.expiresAt ? formatDateTime(pendingSendPayload.expiresAt) : 'None'}</dd>
              </div>
              <div>
                <dt>Send time</dt>
                <dd>Immediately after confirmation</dd>
              </div>
            </dl>
            <p className="confirm-hint">
              <ShieldCheck size={13} /> Accepted recipients are not confirmed deliveries; push delivery continues
              asynchronously.
            </p>
          </div>
        }
        onCancel={() => {
          setConfirmSendOpen(false);
          setPendingSendPayload(null);
        }}
        onConfirm={() => void handleConfirmSend()}
      />

      {/* Schedule confirmation */}
      <ConfirmDialog
        open={confirmScheduleOpen}
        busy={scheduling}
        tone="primary"
        title="Schedule this campaign?"
        confirmLabel="Schedule Campaign"
        cancelLabel="Cancel"
        message={
          <div className="confirm-summary">
            <p>
              The campaign is saved as a draft first, then scheduled to be sent at{' '}
              <strong>
                {scheduleCombined && fromLocalInputValue(scheduleCombined)
                  ? formatDateTime(fromLocalInputValue(scheduleCombined)!.toISOString())
                  : '—'}
              </strong>{' '}
              ({localTimezoneLabel()}).
            </p>
            <dl className="confirm-summary-list">
              <div>
                <dt>Title</dt>
                <dd>{form.title.trim()}</dd>
              </div>
              <div>
                <dt>Channels</dt>
                <dd>{CHANNEL_VALUES.filter(channel => form.channels.includes(channel)).join(', ')}</dd>
              </div>
              <div>
                <dt>Timezone</dt>
                <dd>{localTimezoneLabel()}</dd>
              </div>
              <div>
                <dt>UTC time</dt>
                <dd>
                  {scheduleCombined && fromLocalInputValue(scheduleCombined)
                    ? fromLocalInputValue(scheduleCombined)!.toISOString()
                    : '—'}
                </dd>
              </div>
            </dl>
            <p className="confirm-hint">
              <Clock size={13} /> The backend checks due campaigns about every 30 seconds, so dispatch may happen shortly
              after this time. You can unschedule before processing starts.
            </p>
          </div>
        }
        onCancel={() => setConfirmScheduleOpen(false)}
        onConfirm={() => void handleConfirmSchedule()}
      />

      <MediaLibraryDialog
        open={mediaLibraryOpen}
        onClose={() => setMediaLibraryOpen(false)}
        title="Choose a promotional image"
        description="Pick an image from the blog media library, upload a new one, or link a public HTTPS image."
        onSelect={image => {
          setImageFailed(false);
          update('imageUrl', image.src);
          clearError('imageUrl');
        }}
      />
    </>
  );
}
