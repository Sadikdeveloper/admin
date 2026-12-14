import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  CalendarClock,
  CalendarX,
  Check,
  Copy,
  CopyPlus,
  Eye,
  Loader2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type { Campaign, CampaignRecipient, CampaignStatus } from '../api/campaigns';
import { ApiError } from '../api';
import { useToast } from '../components/Toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { Banner } from '../components/ui';
import { InlineEmpty } from '../blog/components/common';
import { copyToClipboard } from '../lib/clipboard';
import {
  actionLabelOf,
  campaignTitleOf,
  conversionAttributionNote,
  emailOpenRate,
  formatMetric,
  formatPercentage,
  hasRecoverableContent,
  rebuildCampaignPayload,
} from '../lib/campaigns';
import type { MarketingTab, Route } from '../lib/routes';
import { formatDateTime, formatTime, relativeTime, shortAddress } from '../lib/format';
import {
  CampaignStatusPill,
  ChannelBadges,
  ChannelIcon,
  LegacyBadge,
  YesNo,
} from './components/common';
import {
  ChannelPerformanceRows,
  ConversionSummary,
  EmailEngagement,
  InAppEngagement,
  ProcessingTotals,
  PushEngagement,
} from './components/AnalyticsPanels';
import { RetryConfirm, ScheduleDialog, UnscheduleConfirm } from './components/ActionDialogs';

const TABS: { key: MarketingTab; label: string; icon: typeof BarChart3 }[] = [
  { key: 'overview', label: 'Overview', icon: Eye },
  { key: 'channels', label: 'Channel Performance', icon: BarChart3 },
  { key: 'recipients', label: 'Recipients', icon: Users },
  { key: 'conversions', label: 'Conversions', icon: Send },
];

const RECIPIENTS_PAGE_SIZE = 20;

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

function timelineFor(recipient: CampaignRecipient): { at: string; label: string }[] {
  const events: { at: string | null; label: string }[] = [
    { at: recipient.createdAt, label: 'Campaign notification created' },
    { at: recipient.pushOpenedAt, label: 'Push notification opened' },
    { at: recipient.inboxOpenedAt, label: 'In-app campaign opened' },
    { at: recipient.readAt, label: 'Inbox marked as read' },
    { at: recipient.emailOpenedAt, label: 'Estimated email open' },
    { at: recipient.emailClickedAt, label: 'Email link clicked' },
    { at: recipient.ctaClickedAt, label: 'Call-to-action clicked' },
    { at: recipient.convertedAt, label: 'Conversion recorded' },
  ];
  return events
    .filter((event): event is { at: string; label: string } => Boolean(event.at))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

function RecipientDialog({
  recipient,
  campaign,
  onClose,
  onNavigate,
}: {
  recipient: CampaignRecipient | null;
  campaign: Campaign;
  onClose: () => void;
  onNavigate: (route: Route) => void;
}) {
  if (!recipient) return null;
  const events = timelineFor(recipient);
  const channels = campaign.channels ?? [];

  return (
    <Modal
      open
      onClose={onClose}
      title="Recipient engagement"
      description="First recorded event per notification. A missing timestamp means no opening was recorded — it does not mean the customer ignored the notification."
      size="md"
      footer={
        <>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              onClose();
              onNavigate({ name: 'users' });
            }}
          >
            <Users size={14} /> Open customer management
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="recipient-detail">
        <dl className="confirm-summary-list recipient-facts">
          <div>
            <dt>Customer ID</dt>
            <dd className="break-anywhere mono">{recipient.userId}</dd>
          </div>
          <div>
            <dt>Notification ID</dt>
            <dd className="break-anywhere mono">{recipient.id}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{formatDateTime(recipient.createdAt)}</dd>
          </div>
          <div>
            <dt>Channels</dt>
            <dd className="recipient-channel-flags">
              {channels.includes('PUSH') && (
                <span className={`flag${recipient.push ? ' flag-ok' : ''}`}>
                  <Smartphone size={12} /> Push {recipient.push ? 'sent' : 'not sent'}
                  {recipient.pushFailureObserved ? ' · failure observed' : ''}
                </span>
              )}
              {channels.includes('EMAIL') && (
                <span className={`flag${recipient.email ? ' flag-ok' : ''}`}>
                  <Mail size={12} /> Email {recipient.email ? 'sent' : 'not sent'}
                  {recipient.emailFailureObserved ? ' · failure observed' : ''}
                </span>
              )}
              {channels.includes('IN_APP') && (
                <span className="flag">
                  <Bell size={12} /> In-app notification
                </span>
              )}
            </dd>
          </div>
        </dl>

        <h3 className="recipient-timeline-title">Engagement timeline</h3>
        {events.length ? (
          <ol className="timeline">
            {events.map((event, index) => (
              <li key={`${event.label}-${index}`}>
                <span className="timeline-time">{formatTime(event.at)}</span>
                <span className="timeline-dot" aria-hidden="true" />
                <span className="timeline-label">
                  {event.label}
                  <small>{formatDateTime(event.at)}</small>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="panel-note">No engagement events have been recorded for this recipient.</p>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Campaign content preview                                            */
/* ------------------------------------------------------------------ */

function ContentPreview({ campaign }: { campaign: Campaign }) {
  const content = campaign.content;
  const channels = campaign.channels ?? [];
  const email = content?.emailTemplate;
  const hasEmail = channels.includes('EMAIL') && email;

  if (!content) {
    return (
      <div className="campaign-content-preview">
        <InlineEmpty
          icon={<TriangleAlert size={22} />}
          message="This historical campaign has no recoverable content. Delivery records and available analytics are shown instead."
        />
      </div>
    );
  }

  return (
    <div className="campaign-content-preview">
      <div className="campaign-content-grid">
        <div className="campaign-content-card">
          <p className="eyebrow">IN-APP / PUSH</p>
          {content.imageUrl ? (
            <img className="campaign-preview-image" src={content.imageUrl} alt="" loading="lazy" />
          ) : (
            <div className="campaign-preview-image campaign-preview-empty">
              <span>No promotional image</span>
            </div>
          )}
          <h3>{content.title}</h3>
          <p className="campaign-preview-body">{content.body}</p>
          {content.actionType && content.actionType !== 'NONE' && content.actionLabel && (
            <span className="push-action">{content.actionLabel}</span>
          )}
        </div>

        <dl className="campaign-content-meta">
          <div>
            <dt>Call-to-action</dt>
            <dd>{actionLabelOf(content.actionType ?? 'NONE')}</dd>
          </div>
          {content.actionLabel && (
            <div>
              <dt>Button label</dt>
              <dd>{content.actionLabel}</dd>
            </div>
          )}
          <div>
            <dt>Image URL</dt>
            <dd className="break-anywhere mono">{content.imageUrl ?? '—'}</dd>
          </div>
          <div>
            <dt>Expires</dt>
            <dd>{content.expiresAt ? formatDateTime(content.expiresAt) : '—'}</dd>
          </div>
        </dl>
      </div>

      {hasEmail && email && (
        <div className="campaign-email-preview" style={{ borderColor: `${email.color}33` }}>
          <p className="eyebrow">EMAIL DESIGN</p>
          <div className="email-mock" style={{ borderTopColor: email.color }}>
            <strong style={{ color: email.color }}>{email.heading || content.title}</strong>
            <p>{content.body}</p>
            {content.actionLabel && (
              <span className="email-cta" style={{ background: email.color }}>
                {content.actionLabel}
              </span>
            )}
            <small>{email.footer}</small>
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Recipients tab                                                      */
/* ------------------------------------------------------------------ */

function RecipientsPanel({
  campaign,
  legacyFromCampaign,
  onNavigate,
}: {
  campaign: Campaign;
  legacyFromCampaign: boolean;
  onNavigate: (route: Route) => void;
}) {
  const [page, setPage] = useState(1);
  const [userIdDraft, setUserIdDraft] = useState('');
  const [userId, setUserId] = useState('');
  const [recipients, setRecipients] = useState<CampaignRecipient[]>([]);
  const [legacy, setLegacy] = useState(legacyFromCampaign);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CampaignRecipient | null>(null);
  const [loadedPage, setLoadedPage] = useState(1);

  const requestSeq = useRef(0);

  const load = useCallback(
    async (targetPage: number, targetUserId: string) => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError(null);
      try {
        const response = await campaignsApi.getRecipients(campaign.id, {
          page: targetPage,
          limit: RECIPIENTS_PAGE_SIZE,
          userId: targetUserId || undefined,
        });
        if (seq !== requestSeq.current) return;
        setRecipients(response.data);
        setLegacy(response.legacy || legacyFromCampaign);
        setLoadedPage(targetPage);
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setRecipients([]);
        setError(e instanceof Error ? e.message : 'The recipients could not be loaded.');
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [campaign.id, legacyFromCampaign],
  );

  useEffect(() => {
    void load(page, userId);
  }, [load, page, userId]);

  const applyFilter = () => {
    setPage(1);
    setUserId(userIdDraft.trim());
  };

  const clearFilter = () => {
    setUserIdDraft('');
    setUserId('');
    setPage(1);
  };

  return (
    <div className="recipients-panel">
      <div className="recipients-toolbar">
        <form
          className="recipients-filter"
          onSubmit={event => {
            event.preventDefault();
            applyFilter();
          }}
        >
          <label className="field-label" htmlFor="recipient-user-filter">
            Filter by customer ID (UUID)
          </label>
          <div className="search-input search-input-sm">
            <Search size={14} />
            <input
              id="recipient-user-filter"
              value={userIdDraft}
              onChange={event => setUserIdDraft(event.target.value)}
              placeholder="8ac81fd8-85e7-4edf-891b-73f6245933ad"
              autoComplete="off"
              spellCheck={false}
            />
            {userIdDraft && (
              <button type="button" className="search-clear" aria-label="Clear customer filter" onClick={clearFilter}>
                <X size={13} />
              </button>
            )}
          </div>
          <button type="submit" className="btn btn-ghost btn-sm" disabled={loading}>
            Filter
          </button>
        </form>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void load(page, userId)}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Refresh
        </button>
      </div>

      {legacy && (
        <p className="inline-note inline-note-warn">
          <TriangleAlert size={13} aria-hidden="true" />
          <span>
            This is a legacy campaign. Recipient engagement timestamps may be incomplete or unavailable.
          </span>
        </p>
      )}

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {loading && !recipients.length ? (
        <div className="post-list">
          {Array.from({ length: 3 }, (_, index) => (
            <div className="post-row skeleton" key={index}>
              <span className="skel-thumb" />
              <span className="post-row-text">
                <span className="skel-line" style={{ width: '55%' }} />
                <span className="skel-line skel-xs" style={{ width: '30%' }} />
              </span>
            </div>
          ))}
        </div>
      ) : recipients.length ? (
        <>
          <div className="mkt-table-wrap">
            <table className="mkt-table mkt-table-recipients">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Inbox Read</th>
                  <th scope="col">In-App Opened</th>
                  <th scope="col">Push Opened</th>
                  <th scope="col">Email Opened</th>
                  <th scope="col">CTA Clicked</th>
                  <th scope="col">Converted</th>
                </tr>
              </thead>
              <tbody>
                {recipients.map(recipient => (
                  <tr
                    key={recipient.id}
                    className="mkt-table-row clickable"
                    onClick={() => setSelected(recipient)}
                    title="View engagement timeline"
                  >
                    <td data-label="Customer">
                      <span className="mkt-recipient-id mono">{recipient.userId}</span>
                      <span className="mkt-recipient-dates">Created {formatDateTime(recipient.createdAt)}</span>
                    </td>
                    <td data-label="Inbox Read">
                      <YesNo value={recipient.readAt} label="Inbox read" />
                    </td>
                    <td data-label="In-App Opened">
                      <YesNo value={recipient.inboxOpenedAt} label="In-app opened" />
                    </td>
                    <td data-label="Push Opened">
                      <YesNo value={recipient.pushOpenedAt} label="Push opened" />
                    </td>
                    <td data-label="Email Opened">
                      <YesNo value={recipient.emailOpenedAt} label="Email opened" />
                    </td>
                    <td data-label="CTA Clicked">
                      <YesNo value={recipient.ctaClickedAt} label="CTA clicked" />
                    </td>
                    <td data-label="Converted">
                      <YesNo value={recipient.convertedAt} label="Converted" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pager">
            <span className="pager-summary">
              Page <strong>{loadedPage}</strong> · showing <strong>{recipients.length}</strong> recipient
              {recipients.length === 1 ? '' : 's'}
            </span>
            <div className="pager-controls">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPage(current => Math.max(1, current - 1))}
                disabled={loading || loadedPage <= 1}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPage(current => current + 1)}
                disabled={loading || recipients.length < RECIPIENTS_PAGE_SIZE}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : (
        <InlineEmpty
          icon={<Users size={24} />}
          message={
            error
              ? 'Nothing to show because the recipients could not be loaded.'
              : userId
                ? 'No recipient records match that customer ID.'
                : 'No recipient notification records were materialized for this campaign yet.'
          }
        >
          {userId ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilter}>
              Clear customer filter
            </button>
          ) : null}
        </InlineEmpty>
      )}

      {loading && recipients.length > 0 && (
        <p className="list-updating" role="status">
          <Loader2 size={12} className="spin" /> Updating…
        </p>
      )}

      <p className="cms-footnote">
        <TriangleAlert size={12} />
        This endpoint does not return customer names, phone numbers or email addresses, and it does not include a
        total; pagination is next/previous. Suppressed recipients without notification records are not listed. Missing
        timestamps mean no event was recorded — not that the customer ignored the campaign.
      </p>

      {selected && (
        <RecipientDialog
          recipient={selected}
          campaign={campaign}
          onClose={() => setSelected(null)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function CampaignDetailPage({
  campaignId,
  tab,
  onNavigate,
}: {
  campaignId: string;
  tab: MarketingTab;
  onNavigate: (route: Route) => void;
}) {
  const toast = useToast();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [unscheduleOpen, setUnscheduleOpen] = useState(false);
  const [retryOpen, setRetryOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [idCopied, setIdCopied] = useState(false);

  const requestSeq = useRef(0);
  const copyTimer = useRef<number | null>(null);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      const seq = ++requestSeq.current;
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode !== 'silent') setError(null);
      try {
        const data = await campaignsApi.getCampaign(campaignId);
        if (seq !== requestSeq.current) return;
        setCampaign(data);
        setNotFound(false);
      } catch (e) {
        if (seq !== requestSeq.current) return;
        if (e instanceof ApiError && e.status === 404) {
          setNotFound(true);
          setCampaign(null);
        } else if (mode !== 'silent') {
          setError(e instanceof Error ? e.message : 'The campaign could not be loaded.');
        }
      } finally {
        if (seq === requestSeq.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [campaignId],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  /* Refresh cadence from the backend guidance, paused while the tab is hidden. */
  const status = campaign?.status;
  useEffect(() => {
    if (!status) return;
    const intervalMs = status === 'RUNNING' ? 12_000 : status === 'SCHEDULED' ? 45_000 : 60_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load('silent');
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load('silent');
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status, load]);

  useEffect(
    () => () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const retryPayload = useMemo(() => (campaign ? rebuildCampaignPayload(campaign) : null), [campaign]);
  const retryUnavailableReason = useMemo(() => {
    if (!campaign) return null;
    if (retryPayload) return null;
    if (!campaign.content) return 'The original payload cannot be reconstructed because this campaign has no recoverable content.';
    const expiry = campaign.content.expiresAt;
    if (expiry && new Date(expiry).getTime() <= Date.now()) {
      return 'This campaign has expired and can no longer be resumed. Create a new campaign if the offer is still intended.';
    }
    return 'The original payload cannot be reconstructed accurately, so a retry is not offered.';
  }, [campaign, retryPayload]);

  const copyId = async () => {
    if (!campaign) return;
    const ok = await copyToClipboard(campaign.id);
    if (ok) {
      setIdCopied(true);
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setIdCopied(false), 1600);
      toast.success('Campaign ID copied');
    } else {
      toast.error('Copying failed. Your browser blocked clipboard access.');
    }
  };

  /* ---- mutations ---- */

  const duplicate = async () => {
    if (!campaign || busyAction) return;
    setBusyAction('duplicate');
    try {
      const result = await campaignsApi.duplicateCampaign(campaign.id);
      toast.success('Draft created', 'The duplicated campaign is a new draft. Edit it before sending.');
      onNavigate({ name: 'marketing-edit', campaignId: result.campaignId });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.error('This campaign cannot be duplicated', 'Legacy campaigns without recoverable content cannot be copied.');
      } else {
        toast.error(e instanceof Error ? e.message : 'The campaign could not be duplicated.');
        void load('refresh');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const publish = async () => {
    if (!campaign || busyAction) return;
    setBusyAction('publish');
    setPublishOpen(false);
    try {
      const result = await campaignsApi.publishDraft(campaign.id);
      if (result.partial) {
        toast.info(
          'Campaign partially processed',
          `${formatMetric(result.failedCount)} recipient${result.failedCount === 1 ? '' : 's'} failed processing. You can retry with the original campaign details.`,
        );
      } else {
        toast.success(
          'Campaign processed successfully',
          `${formatMetric(result.acceptedCount)} recipient${result.acceptedCount === 1 ? '' : 's'} accepted for processing.`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The draft could not be published.');
    } finally {
      setBusyAction(null);
      void load('refresh');
    }
  };

  const schedule = async (scheduledAtIso: string) => {
    if (!campaign || busyAction) return;
    setBusyAction('schedule');
    try {
      await campaignsApi.scheduleCampaign(campaign.id, scheduledAtIso);
      toast.success('Campaign scheduled', `It will be sent around ${formatDateTime(scheduledAtIso)}.`);
      setScheduleOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The campaign could not be scheduled.');
    } finally {
      setBusyAction(null);
      void load('refresh');
    }
  };

  const unschedule = async () => {
    if (!campaign || busyAction) return;
    setBusyAction('unschedule');
    try {
      await campaignsApi.unscheduleCampaign(campaign.id);
      toast.success('Campaign returned to drafts', 'You can edit it and schedule it again.');
      setUnscheduleOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The campaign could not be unscheduled.');
    } finally {
      setBusyAction(null);
      void load('refresh');
    }
  };

  const retrySend = async () => {
    if (!campaign || busyAction) return;
    if (!retryPayload) {
      toast.error(retryUnavailableReason ?? 'This campaign cannot be retried.');
      return;
    }
    setBusyAction('retry');
    setRetryOpen(false);
    try {
      const result = await campaignsApi.sendCampaign(retryPayload);
      if (result.partial) {
        toast.info(
          'Campaign partially processed',
          `${formatMetric(result.failedCount)} recipient${result.failedCount === 1 ? '' : 's'} still failed processing. You can retry again while the campaign is valid.`,
        );
      } else {
        toast.success(
          'Campaign processed successfully',
          `${formatMetric(result.acceptedCount)} recipient${result.acceptedCount === 1 ? '' : 's'} accepted for processing.`,
        );
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        toast.error('This campaign cannot be retried', 'The campaign ID is already in use with different content or state. Refresh and review before creating a new campaign.');
      } else {
        toast.error(e instanceof Error ? e.message : 'The retry could not be sent.');
      }
    } finally {
      setBusyAction(null);
      void load('refresh');
    }
  };

  /* ---- render ---- */

  if (loading && !campaign) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / CAMPAIGN</p>
            <h1>Loading campaign…</h1>
          </div>
        </header>
        <div className="panel editor-loading" role="status" aria-live="polite">
          <Loader2 size={18} className="spin" />
          <span>Fetching campaign details and analytics.</span>
        </div>
      </>
    );
  }

  if (notFound) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / CAMPAIGN</p>
            <h1>Campaign not found</h1>
            <p className="subtle">This campaign may have been removed, or the campaign ID is not recognised.</p>
          </div>
        </header>
        <div className="panel">
          <div className="inline-empty">
            <TriangleAlert size={22} />
            <p>There is no campaign at this address.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigate({ name: 'marketing-campaigns', status: null })}
            >
              <ArrowLeft size={14} /> Back to all campaigns
            </button>
          </div>
        </div>
      </>
    );
  }

  if (!campaign) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / CAMPAIGN</p>
            <h1>Could not load this campaign</h1>
          </div>
        </header>
        {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}
        <div className="panel inline-empty">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void load('initial')}>
            <RefreshCw size={14} /> Try again
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onNavigate({ name: 'marketing-campaigns', status: null })}
          >
            <ArrowLeft size={14} /> Back to all campaigns
          </button>
        </div>
      </>
    );
  }

  const content = campaign.content;
  const title = campaignTitleOf(campaign);
  const canDuplicate = hasRecoverableContent(campaign);
  const isBusy = Boolean(busyAction);
  const attributionNote = conversionAttributionNote(content);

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
          <p className="eyebrow">MARKETING / CAMPAIGN DETAILS</p>
          <h1>{title}</h1>
          <div className="editor-head-meta campaign-head-meta">
            <CampaignStatusPill status={campaign.status} />
            {campaign.legacy && <LegacyBadge />}
            <ChannelBadges channels={campaign.channels} />
            <span className="muted">Created {formatDateTime(campaign.createdAt)}</span>
            <span className="muted">by {shortAddress(campaign.createdByAddress)}</span>
          </div>
          <div className="campaign-id-row campaign-id-inline">
            <span className="mono campaign-id-text">{campaign.id}</span>
            <button
              type="button"
              className="icon-button"
              onClick={() => void copyId()}
              title="Copy campaign ID"
              aria-label="Copy campaign ID"
            >
              {idCopied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>
        </div>
        <div className="header-actions campaign-head-actions">
          <button
            type="button"
            className="icon-button"
            title="Refresh campaign"
            aria-label="Refresh campaign"
            onClick={() => void load('refresh')}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? 'spin' : ''} />
          </button>
          {campaign.status === 'DRAFT' && (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onNavigate({ name: 'marketing-edit', campaignId: campaign.id })}
                disabled={isBusy}
              >
                <Pencil size={14} /> Edit
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setScheduleOpen(true)} disabled={isBusy}>
                <CalendarClock size={14} /> Schedule
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setPublishOpen(true)} disabled={isBusy}>
                {busyAction === 'publish' ? <Loader2 size={14} className="spin" /> : <Send size={14} />} Publish now
              </button>
            </>
          )}
          {campaign.status === 'SCHEDULED' && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setUnscheduleOpen(true)} disabled={isBusy}>
              {busyAction === 'unschedule' ? <Loader2 size={14} className="spin" /> : <CalendarX size={14} />} Unschedule
            </button>
          )}
          {campaign.status === 'PARTIAL' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setRetryOpen(true)}
              disabled={isBusy || !retryPayload}
              title={retryUnavailableReason ?? 'Retry the identical send'}
            >
              {busyAction === 'retry' ? <Loader2 size={14} className="spin" /> : <RotateCcw size={14} />} Retry identical send
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void duplicate()}
            disabled={isBusy || !canDuplicate}
            title={canDuplicate ? 'Duplicate as a new draft' : 'This campaign has no recoverable content to duplicate'}
          >
            {busyAction === 'duplicate' ? <Loader2 size={14} className="spin" /> : <CopyPlus size={14} />} Duplicate
          </button>
        </div>
      </header>

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {retryUnavailableReason && campaign.status === 'PARTIAL' && (
        <p className="inline-note inline-note-warn">
          <TriangleAlert size={13} aria-hidden="true" />
          <span>{retryUnavailableReason}</span>
        </p>
      )}

      <section className="toolbar cms-toolbar campaign-tabs">
        <div className="range-tabs" role="tablist" aria-label="Campaign sections">
          {TABS.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                role="tab"
                type="button"
                aria-selected={tab === item.key}
                className={tab === item.key ? 'selected' : ''}
                onClick={() =>
                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: item.key })
                }
              >
                <Icon size={13} /> {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {tab === 'overview' && (
        <div className="campaign-detail-grid">
          <div className="mkt-stack">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">CONTENT</p>
                  <h2>Campaign content</h2>
                </div>
              </div>
              <ContentPreview campaign={campaign} />
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">PERFORMANCE</p>
                  <h2>Campaign performance</h2>
                </div>
              </div>
              <ProcessingTotals
                totals={{
                  recipientCount: campaign.recipientCount,
                  acceptedCount: campaign.acceptedCount,
                  suppressedCount: campaign.suppressedCount,
                  failedCount: campaign.failedCount,
                }}
              />
              <div className="engagement-headline campaign-engagement-headline">
                <div>
                  <span className="metric-label">CTA clicks</span>
                  <strong>{formatMetric(campaign.analytics?.clicks)}</strong>
                </div>
                <div>
                  <span className="metric-label">Conversions</span>
                  <strong>{formatMetric(campaign.analytics?.conversions)}</strong>
                </div>
                <div>
                  <span className="metric-label">Conversion rate</span>
                  <strong>{formatPercentage(campaign.analytics?.conversionRate)}</strong>
                </div>
              </div>
              <p className="panel-note">
                Accepted means the notification service took it — not that it was displayed. Do not add in-app, push and
                email counts together to calculate unique recipients.
              </p>
            </section>
          </div>

          <div className="mkt-stack">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">TIMELINE</p>
                  <h2>Campaign dates</h2>
                </div>
              </div>
              <dl className="publish-meta campaign-dates">
                <dt>Created</dt>
                <dd>
                  {formatDateTime(campaign.createdAt)}
                  <span>{relativeTime(campaign.createdAt)}</span>
                </dd>
                <dt>Created by</dt>
                <dd className="break-anywhere mono">{campaign.createdByAddress}</dd>
                <dt>Scheduled</dt>
                <dd>{campaign.scheduledAt ? formatDateTime(campaign.scheduledAt) : '—'}</dd>
                <dt>Started</dt>
                <dd>{campaign.startedAt ? formatDateTime(campaign.startedAt) : '—'}</dd>
                <dt>Last updated</dt>
                <dd>{formatDateTime(campaign.updatedAt)}</dd>
              </dl>
            </section>

            <section className="panel">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">AT A GLANCE</p>
                  <h2>Channel performance</h2>
                </div>
              </div>
              <ChannelPerformanceRows analytics={campaign.analytics} channels={campaign.channels} />
              <button
                type="button"
                className="panel-link"
                onClick={() =>
                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'channels' })
                }
              >
                Full channel breakdown →
              </button>
            </section>
          </div>
        </div>
      )}

      {tab === 'channels' && (
        <div className="mkt-stack">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">PER CHANNEL</p>
                <h2>Channel performance</h2>
              </div>
            </div>
            <ChannelPerformanceRows analytics={campaign.analytics} channels={campaign.channels} />
            <p className="panel-note">
              Only channels relevant to this campaign are shown. Legacy campaigns show observed delivery data even if the
              historical default channel selection differs.
            </p>
          </section>

          <div className="engagement-cards">
            {campaign.channels.includes('IN_APP') && (
              <section className="panel engagement-card">
                <h3>
                  <Bell size={15} aria-hidden="true" /> In-app analytics
                </h3>
                <InAppEngagement inApp={campaign.analytics.inApp} />
              </section>
            )}
            {campaign.channels.includes('PUSH') && (
              <section className="panel engagement-card">
                <h3>
                  <Smartphone size={15} aria-hidden="true" /> Push analytics
                </h3>
                <PushEngagement push={campaign.analytics.push} />
              </section>
            )}
            {campaign.channels.includes('EMAIL') && (
              <section className="panel engagement-card">
                <h3>
                  <Mail size={15} aria-hidden="true" /> Email analytics
                </h3>
                <EmailEngagement email={campaign.analytics.email} />
              </section>
            )}
          </div>
        </div>
      )}

      {tab === 'recipients' && (
        <section className="panel cms-panel recipients-panel-wrap">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">RECIPIENTS</p>
              <h2>Recipient engagement</h2>
            </div>
            <span className="count">{formatMetric(campaign.recipientCount)} evaluated</span>
          </div>
          {['RUNNING', 'COMPLETED', 'PARTIAL'].includes(campaign.status) ? (
            <RecipientsPanel campaign={campaign} legacyFromCampaign={campaign.legacy} onNavigate={onNavigate} />
          ) : (
            <InlineEmpty
              icon={<Users size={24} />}
              message="Recipient engagement becomes available once this campaign starts processing."
            />
          )}
        </section>
      )}

      {tab === 'conversions' && (
        <div className="mkt-stack">
          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">ATTRIBUTION</p>
                <h2>Conversions</h2>
              </div>
            </div>
            <ConversionSummary analytics={campaign.analytics} note={attributionNote} />
          </section>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">ESTIMATED EMAIL</p>
                <h2>Email engagement</h2>
              </div>
            </div>
            {campaign.channels.includes('EMAIL') ? (
              <EmailEngagement email={campaign.analytics.email} />
            ) : (
              <p className="panel-note">Email was not selected for this campaign. Email engagement and estimated open rate are not applicable.</p>
            )}
            <p className="panel-note">
              Estimated email open rate: <strong>{formatPercentage(emailOpenRate(campaign.analytics.email))}</strong>.
              Email tracking requests alone do not qualify as conversions.
            </p>
          </section>
        </div>
      )}

      <ScheduleDialog
        open={scheduleOpen}
        campaign={campaign}
        busy={busyAction === 'schedule'}
        onCancel={() => setScheduleOpen(false)}
        onConfirm={scheduledAt => void schedule(scheduledAt)}
      />
      <UnscheduleConfirm
        open={unscheduleOpen}
        campaign={campaign}
        busy={busyAction === 'unschedule'}
        onCancel={() => setUnscheduleOpen(false)}
        onConfirm={() => void unschedule()}
      />
      <RetryConfirm
        open={retryOpen}
        campaign={campaign}
        busy={busyAction === 'retry'}
        unavailableReason={retryUnavailableReason}
        onCancel={() => setRetryOpen(false)}
        onConfirm={() => void retrySend()}
      />
      <ConfirmDialog
        open={publishOpen}
        busy={busyAction === 'publish'}
        tone="primary"
        title="Publish this draft now?"
        confirmLabel="Publish campaign"
        cancelLabel="Keep as draft"
        message={
          <div className="confirm-summary">
            <p>
              <strong>{title}</strong> will be sent to eligible customers through its selected channels. Once processing
              begins, the campaign cannot be recalled.
            </p>
            <p className="confirm-hint">Customer notification preferences will be respected.</p>
          </div>
        }
        onCancel={() => setPublishOpen(false)}
        onConfirm={() => void publish()}
      />

      <CampaignStatusHint status={campaign.status} />
    </>
  );
}

function CampaignStatusHint({ status }: { status: CampaignStatus }) {
  if (status === 'COMPLETED') {
    return (
      <p className="cms-footnote">
        <TriangleAlert size={12} />
        Completed campaigns cannot be resent or edited. Duplicate the campaign to reuse its content safely.
      </p>
    );
  }
  if (status === 'RUNNING') {
    return (
      <p className="cms-footnote">
        <Plus size={12} />
        This campaign is still sending. Analytics refresh automatically every 12 seconds while this tab is visible.
      </p>
    );
  }
  return null;
}
