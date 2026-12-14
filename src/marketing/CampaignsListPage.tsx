import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarClock,
  CopyPlus,
  Eye,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  TriangleAlert,
  X,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type { Campaign, CampaignChannel, CampaignStatus } from '../api/campaigns';
import { ApiError } from '../api';
import { useToast } from '../components/Toast';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Banner } from '../components/ui';
import { InlineEmpty, Pagination } from '../blog/components/common';
import { formatMetric, hasRecoverableContent, statusMeta } from '../lib/campaigns';
import {
  EMPTY_CAMPAIGN_VIEW,
  readStoredCampaignView,
  toCampaignFilters,
  writeStoredCampaignView,
} from '../lib/marketing-filters';
import type { CampaignListView } from '../lib/marketing-filters';
import type { Route } from '../lib/routes';
import { CampaignStatusPill, ChannelBadges, LegacyBadge } from './components/common';
import { formatDateTime, relativeTime } from '../lib/format';

type StatusTab = '' | CampaignStatus;

const STATUS_TABS: { key: StatusTab; label: string }[] = [
  { key: '', label: 'All Campaigns' },
  { key: 'DRAFT', label: 'Drafts' },
  { key: 'SCHEDULED', label: 'Scheduled' },
  { key: 'RUNNING', label: 'Running' },
  { key: 'COMPLETED', label: 'Completed' },
  { key: 'PARTIAL', label: 'Partial' },
];

const CHANNEL_OPTIONS: { value: '' | CampaignChannel; label: string }[] = [
  { value: '', label: 'All channels' },
  { value: 'IN_APP', label: 'In-App Notification' },
  { value: 'PUSH', label: 'Push Notification' },
  { value: 'EMAIL', label: 'Email' },
];

const PAGE_SIZE = 20;

export function CampaignsListPage({
  statusFilter,
  onNavigate,
}: {
  statusFilter: CampaignStatus | null;
  onNavigate: (route: Route) => void;
}) {
  const toast = useToast();
  const stored = useMemo(readStoredCampaignView, []);

  const [view, setView] = useState<CampaignListView>(() => {
    const base = { ...stored };
    if (statusFilter) {
      base.status = statusFilter;
      base.page = 1;
    }
    return base;
  });
  const [searchDraft, setSearchDraft] = useState(stored.q);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingPublish, setPendingPublish] = useState<Campaign | null>(null);

  const requestSeq = useRef(0);
  const searchTimer = useRef<number | null>(null);

  /* The tab in the URL wins when an operator clicks a status chip on the overview. */
  useEffect(() => {
    if (!statusFilter) return;
    setView(current => (current.status === statusFilter ? current : { ...current, status: statusFilter, page: 1 }));
  }, [statusFilter]);

  /* Debounced search so typing doesn't fire a request per character. */
  useEffect(() => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      const next = searchDraft.trim().slice(0, 150);
      setView(current => (current.q === next ? current : { ...current, q: next, page: 1 }));
    }, 350);
    return () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [searchDraft]);

  useEffect(() => {
    writeStoredCampaignView(view);
  }, [view]);

  const load = useCallback(async (target: CampaignListView) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const response = await campaignsApi.getCampaigns({
        ...toCampaignFilters(target),
        page: target.page,
        limit: PAGE_SIZE,
      });
      if (seq !== requestSeq.current) return;
      const totalPages = Math.max(1, Math.ceil(response.total / Math.max(1, response.limit)));
      if (target.page > totalPages) {
        setView(current => ({ ...current, page: totalPages }));
        return;
      }
      setCampaigns(response.data);
      setTotal(response.total);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setCampaigns([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : 'The campaigns could not be loaded.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(view);
  }, [load, view]);

  const filtersActive = Boolean(view.q || view.status || view.channel || view.from || view.to);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const setStatusTab = (key: StatusTab) => {
    setView(current => ({ ...current, status: key, page: 1 }));
    onNavigate(key ? { name: 'marketing-campaigns', status: key } : { name: 'marketing-campaigns', status: null });
  };

  const clearFilters = () => {
    setSearchDraft('');
    setView({ ...EMPTY_CAMPAIGN_VIEW });
    onNavigate({ name: 'marketing-campaigns', status: null });
  };

  const refresh = () => void load(view);

  /* ---- row actions ---- */

  const duplicate = useCallback(
    async (campaign: Campaign) => {
      if (!hasRecoverableContent(campaign)) {
        toast.error('This campaign has no recoverable content to duplicate.');
        return;
      }
      setBusyId(campaign.id);
      try {
        const result = await campaignsApi.duplicateCampaign(campaign.id);
        toast.success('Draft created', 'Edit the new draft and schedule or send it when ready.');
        onNavigate({ name: 'marketing-edit', campaignId: result.campaignId });
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          toast.error('This campaign cannot be duplicated', 'Legacy campaigns without recoverable content cannot be copied.');
        } else {
          toast.error(e instanceof Error ? e.message : 'The campaign could not be duplicated.');
        }
        void load(view);
      } finally {
        setBusyId(null);
      }
    },
    [load, onNavigate, toast, view],
  );

  const publishDraft = useCallback(
    async (campaign: Campaign) => {
      if (busyId) return;
      setBusyId(campaign.id);
      setPendingPublish(null);
      try {
        const result = await campaignsApi.publishDraft(campaign.id);
        if (result.partial) {
          toast.info(
            'Campaign partially processed',
            `${formatMetric(result.failedCount)} recipient${result.failedCount === 1 ? '' : 's'} failed processing. Open the campaign to retry with the original details.`,
          );
        } else {
          toast.success(
            'Campaign processed successfully',
            `${formatMetric(result.acceptedCount)} recipient${result.acceptedCount === 1 ? '' : 's'} accepted for processing.`,
          );
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'The campaign could not be published.');
      } finally {
        setBusyId(null);
        void load(view);
      }
    },
    [busyId, load, toast, view],
  );

  return (
    <>
      <header className="content-head">
        <div>
          <p className="eyebrow">MARKETING / CAMPAIGNS</p>
          <h1>Campaigns</h1>
          <p className="subtle">
            Search, filter and manage every promotional campaign — from drafts and scheduled sends to completed runs.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            title="Refresh campaigns"
            aria-label="Refresh campaigns"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? 'spin' : ''} />
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate({ name: 'marketing-new' })}>
            <Plus size={15} />
            Create campaign
          </button>
        </div>
      </header>

      <section className="toolbar cms-toolbar mkt-list-toolbar">
        <div className="range-tabs" role="tablist" aria-label="Campaign status">
          {STATUS_TABS.map(tab => (
            <button
              key={tab.key || 'all'}
              role="tab"
              type="button"
              aria-selected={(view.status || '') === tab.key}
              className={(view.status || '') === tab.key ? 'selected' : ''}
              onClick={() => setStatusTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mkt-filters mkt-filters-list" aria-label="Campaign filters">
        <div className="mkt-filter mkt-filter-search">
          <label className="field-label" htmlFor="camp-list-search">
            Search
          </label>
          <div className="search-input search-input-sm">
            <Search size={14} />
            <input
              id="camp-list-search"
              value={searchDraft}
              onChange={event => setSearchDraft(event.target.value)}
              placeholder="Search campaign title and body"
              maxLength={150}
              autoComplete="off"
            />
            {searchDraft && (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => setSearchDraft('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
        <div className="mkt-filter">
          <label className="field-label" htmlFor="camp-list-channel">
            Channel
          </label>
          <select
            id="camp-list-channel"
            value={view.channel}
            onChange={event =>
              setView(current => ({ ...current, channel: event.target.value as '' | CampaignChannel, page: 1 }))
            }
          >
            {CHANNEL_OPTIONS.map(option => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mkt-filter">
          <label className="field-label" htmlFor="camp-list-from">
            Created from
          </label>
          <input
            id="camp-list-from"
            type="date"
            value={view.from}
            max={view.to || undefined}
            onChange={event => setView(current => ({ ...current, from: event.target.value, page: 1 }))}
          />
        </div>
        <div className="mkt-filter">
          <label className="field-label" htmlFor="camp-list-to">
            Created to (exclusive)
          </label>
          <input
            id="camp-list-to"
            type="date"
            value={view.to}
            min={view.from || undefined}
            onChange={event => setView(current => ({ ...current, to: event.target.value, page: 1 }))}
          />
        </div>
        {filtersActive && (
          <button type="button" className="btn btn-ghost btn-sm mkt-filter-clear" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </section>

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <section className="panel cms-panel">
        {loading && !campaigns.length ? (
          <div className="post-list">
            {Array.from({ length: 4 }, (_, index) => (
              <div className="post-row skeleton" key={index}>
                <span className="skel-thumb" />
                <span className="post-row-text">
                  <span className="skel-line" style={{ width: '55%' }} />
                  <span className="skel-line skel-xs" style={{ width: '30%' }} />
                </span>
              </div>
            ))}
          </div>
        ) : campaigns.length ? (
          <>
            <div className="mkt-table-wrap">
              <table className="mkt-table">
                <thead>
                  <tr>
                    <th scope="col">Campaign</th>
                    <th scope="col">Channels</th>
                    <th scope="col">Status</th>
                    <th scope="col">Recipients</th>
                    <th scope="col">In-app open rate</th>
                    <th scope="col">Push open rate</th>
                    <th scope="col">Email opens</th>
                    <th scope="col">CTA clicks</th>
                    <th scope="col">Conversions</th>
                    <th scope="col">Created</th>
                    <th scope="col">Scheduled</th>
                    <th scope="col" className="mkt-col-actions">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {campaigns.map(campaign => {
                    const busy = busyId === campaign.id;
                    const canDuplicate = hasRecoverableContent(campaign);
                    const completed = campaign.status === 'COMPLETED';
                    return (
                      <tr key={campaign.id} className={`mkt-table-row${busy ? ' is-busy' : ''}`}>
                        <td data-label="Campaign">
                          <button
                            type="button"
                            className="mkt-row-title"
                            onClick={() =>
                              onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' })
                            }
                            title="View campaign details"
                          >
                            {campaign.content?.title?.trim() || `Historical campaign ${campaign.id.slice(0, 8)}`}
                          </button>
                          <div className="mkt-row-sub">
                            {campaign.legacy && <LegacyBadge />}
                            {campaign.scheduledAt && campaign.status === 'SCHEDULED' && (
                              <span className="mkt-row-when">
                                <CalendarClock size={11} /> sends {relativeTime(campaign.scheduledAt)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Channels">
                          <ChannelBadges channels={campaign.channels} short />
                        </td>
                        <td data-label="Status">
                          <CampaignStatusPill status={campaign.status} />
                        </td>
                        <td data-label="Recipients">{formatMetric(campaign.recipientCount)}</td>
                        <td data-label="In-app open rate">{formatPercentMetric(campaign.analytics?.inApp?.openRate)}</td>
                        <td data-label="Push open rate">{formatPercentMetric(campaign.analytics?.push?.openRate)}</td>
                        <td data-label="Email opens">{formatMetric(campaign.analytics?.email?.opens)}</td>
                        <td data-label="CTA clicks">{formatMetric(campaign.analytics?.clicks)}</td>
                        <td data-label="Conversions">{formatMetric(campaign.analytics?.conversions)}</td>
                        <td data-label="Created">{formatDateTime(campaign.createdAt)}</td>
                        <td data-label="Scheduled">{campaign.scheduledAt ? formatDateTime(campaign.scheduledAt) : '—'}</td>
                        <td data-label="Actions" className="mkt-col-actions">
                          <div className="mkt-row-actions">
                            {busy && <Loader2 size={14} className="spin" aria-label="Working" />}
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() =>
                                onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' })
                              }
                              title="View details"
                            >
                              <Eye size={13} />
                              <span className="btn-label">View</span>
                            </button>
                            {campaign.status === 'DRAFT' && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => onNavigate({ name: 'marketing-edit', campaignId: campaign.id })}
                                  disabled={busy}
                                  title="Edit draft"
                                >
                                  <Pencil size={13} />
                                  <span className="btn-label">Edit</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => setPendingPublish(campaign)}
                                  disabled={busy}
                                  title="Publish now"
                                >
                                  <Send size={13} />
                                  <span className="btn-label">Publish</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-xs"
                                  onClick={() => onNavigate({ name: 'marketing-edit', campaignId: campaign.id, })}
                                  disabled={busy}
                                  title="Edit the draft, then schedule it from the composer"
                                >
                                  <CalendarClock size={13} />
                                  <span className="btn-label">Schedule</span>
                                </button>
                              </>
                            )}
                            {campaign.status === 'SCHEDULED' && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' })
                                }
                                disabled={busy}
                                title="Unschedule from the campaign details page"
                              >
                                <CalendarClock size={13} />
                                <span className="btn-label">Unschedule</span>
                              </button>
                            )}
                            {(campaign.status === 'RUNNING' ||
                              campaign.status === 'COMPLETED' ||
                              campaign.status === 'PARTIAL') && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'channels' })
                                }
                                title="View analytics"
                              >
                                <BarChart3 size={13} />
                                <span className="btn-label">Analytics</span>
                              </button>
                            )}
                            {(campaign.status === 'RUNNING' ||
                              campaign.status === 'COMPLETED' ||
                              campaign.status === 'PARTIAL') && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'recipients' })
                                }
                                title="View recipients"
                              >
                                <Megaphone size={13} />
                                <span className="btn-label">Recipients</span>
                              </button>
                            )}
                            {campaign.status === 'PARTIAL' && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() =>
                                  onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' })
                                }
                                disabled={busy}
                                title="Retry identical send"
                              >
                                <RefreshCw size={13} />
                                <span className="btn-label">Retry</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => void duplicate(campaign)}
                              disabled={busy || !canDuplicate}
                              title={canDuplicate ? 'Duplicate as a new draft' : 'No recoverable content to duplicate'}
                            >
                              <CopyPlus size={13} />
                              <span className="btn-label">Duplicate</span>
                            </button>
                            {completed && (
                              <span className="mkt-row-done" title="Completed campaigns cannot be resent">
                                Done
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={view.page}
              limit={PAGE_SIZE}
              total={total}
              totalPages={totalPages}
              onChange={next => {
                setView(current => ({ ...current, page: next }));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              loading={loading}
              noun="campaigns"
            />
          </>
        ) : (
          <InlineEmpty
            icon={<Megaphone size={24} />}
            message={
              error
                ? 'Nothing to show because the campaigns could not be loaded.'
                : filtersActive
                  ? 'No campaigns match these filters yet.'
                  : 'No campaigns yet — compose the first one.'
            }
          >
            {filtersActive ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                Clear filters
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate({ name: 'marketing-new' })}
              >
                <Plus size={14} />
                Create campaign
              </button>
            )}
          </InlineEmpty>
        )}

        {loading && campaigns.length > 0 && (
          <p className="list-updating" role="status">
            <Loader2 size={12} className="spin" /> Updating…
          </p>
        )}
      </section>

      <p className="cms-footnote">
        <TriangleAlert size={12} />
        A missing percentage or count shows “—” because it is unavailable or not measurable — 0 means a measured zero.
        {view.status && statusMeta(view.status) ? ` ${statusMeta(view.status).hint}` : ''}
      </p>

      {pendingPublish && (
        <PublishConfirm
          open
          busy={Boolean(busyId)}
          campaign={pendingPublish}
          onCancel={() => setPendingPublish(null)}
          onConfirm={() => void publishDraft(pendingPublish)}
        />
      )}
    </>
  );
}

function formatPercentMetric(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value}%`;
}

export function PublishConfirm({
  open,
  busy,
  campaign,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  campaign: Campaign;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      busy={busy}
      tone="primary"
      title="Publish this draft now?"
      confirmLabel="Publish campaign"
      cancelLabel="Keep as draft"
      message={
        <div className="confirm-summary">
          <p>
            <strong>{campaign.content?.title?.trim() || `Historical campaign ${campaign.id.slice(0, 8)}`}</strong> will
            be sent to eligible customers through its selected channels. Once processing begins, the campaign cannot be
            recalled.
          </p>
          <dl className="confirm-summary-list">
            <div>
              <dt>Channels</dt>
              <dd>
                <ChannelBadges channels={campaign.channels} short />
              </dd>
            </div>
            {campaign.content?.actionLabel && (
              <div>
                <dt>CTA</dt>
                <dd>{campaign.content.actionLabel}</dd>
              </div>
            )}
          </dl>
          <p className="confirm-hint">Customer notification preferences will be respected.</p>
        </div>
      }
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
