import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  LayoutDashboard,
  Mail,
  MousePointerClick,
  Plus,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Target,
  TriangleAlert,
  Users,
  X,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type { Campaign, CampaignChannel, CampaignFilters, CampaignOverview, CampaignStatus } from '../api/campaigns';
import { Banner } from '../components/ui';
import { InlineEmpty } from '../blog/components/common';
import {
  campaignTitleOf,
  formatMetric,
  formatPercentage,
  overviewKpis,
  statusMeta,
  totalCampaigns,
} from '../lib/campaigns';
import { presetDateRange } from '../lib/marketing-filters';
import type { Route } from '../lib/routes';
import {
  ChannelBadges,
  CampaignStatusPill,
  LegacyBadge,
  PanelSkeleton,
} from './components/common';
import {
  ChannelPerformanceRows,
  ConversionSummary,
  DonutChart,
  EmailEngagement,
  InAppEngagement,
  MarketingKpi,
  MarketingKpiSkeleton,
  ProcessingTotals,
  PushEngagement,
  RateBar,
} from './components/AnalyticsPanels';
import { formatDateTime, num } from '../lib/format';

/* ------------------------------------------------------------------ */

type RangePreset = 'all' | '7' | '30' | '90' | 'custom';

const RANGE_PRESETS: { key: RangePreset; label: string }[] = [
  { key: '30', label: 'Last 30 days' },
  { key: '7', label: 'Last 7 days' },
  { key: '90', label: 'Last 90 days' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom range' },
];

const CHANNEL_OPTIONS: { value: '' | CampaignChannel; label: string }[] = [
  { value: '', label: 'All channels' },
  { value: 'IN_APP', label: 'In-App Notification' },
  { value: 'PUSH', label: 'Push Notification' },
  { value: 'EMAIL', label: 'Email' },
];

const STATUS_OPTIONS: { value: '' | CampaignStatus; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'SCHEDULED', label: 'Scheduled' },
  { value: 'RUNNING', label: 'Sending' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'PARTIAL', label: 'Partially Processed' },
];

const STATUS_COLORS: Record<CampaignStatus, string> = {
  COMPLETED: '#27a66c',
  SCHEDULED: '#246bfd',
  DRAFT: '#9b9aa1',
  PARTIAL: '#e0a020',
  RUNNING: '#7c4dff',
};

const STATUS_ORDER: CampaignStatus[] = ['COMPLETED', 'SCHEDULED', 'DRAFT', 'PARTIAL', 'RUNNING'];

const RECENT_LIMIT = 5;

/* ------------------------------------------------------------------ */

export function MarketingOverviewPage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const [preset, setPreset] = useState<RangePreset>('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [channel, setChannel] = useState<'' | CampaignChannel>('');
  const [status, setStatus] = useState<'' | CampaignStatus>('');
  const [searchDraft, setSearchDraft] = useState('');
  const [query, setQuery] = useState('');

  const [overview, setOverview] = useState<CampaignOverview | null>(null);
  const [recent, setRecent] = useState<Campaign[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const requestSeq = useRef(0);
  const searchTimer = useRef<number | null>(null);

  /* Debounced search, 400ms per the API guidance. */
  useEffect(() => {
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => setQuery(searchDraft.trim().slice(0, 150)), 400);
    return () => {
      if (searchTimer.current) window.clearTimeout(searchTimer.current);
    };
  }, [searchDraft]);

  const filters: CampaignFilters = useMemo(() => {
    const next: CampaignFilters = {};
    if (preset !== 'all') {
      if (preset === 'custom') {
        if (customFrom) next.from = customFrom;
        if (customTo) next.to = customTo;
      } else {
        const range = presetDateRange(Number(preset));
        next.from = range.from;
        next.to = range.to;
      }
    }
    if (channel) next.channel = channel;
    if (status) next.status = status;
    if (query) next.q = query;
    return next;
  }, [preset, customFrom, customTo, channel, status, query]);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    const seq = ++requestSeq.current;
    if (mode === 'refresh') setRefreshing(true);
    setLoading(true);
    setError(null);
    try {
      const [overviewData, recentData] = await Promise.all([
        campaignsApi.getOverview(filters),
        campaignsApi.getCampaigns({ ...filters, page: 1, limit: RECENT_LIMIT }),
      ]);
      if (seq !== requestSeq.current) return;
      setOverview(overviewData);
      setRecent(recentData.data);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      setOverview(null);
      setRecent(null);
      setError(e instanceof Error ? e.message : 'The marketing overview could not be loaded.');
    } finally {
      if (seq === requestSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [filters]);

  useEffect(() => {
    void load('initial');
  }, [load]);

  const filtersActive = preset !== 'all' || Boolean(channel) || Boolean(status) || Boolean(query);

  const clearFilters = () => {
    setPreset('all');
    setCustomFrom('');
    setCustomTo('');
    setChannel('');
    setStatus('');
    setSearchDraft('');
    setQuery('');
  };

  const kpis = overviewKpis(overview);
  const hasData = Boolean(overview);

  const donutSlices = useMemo(() => {
    const counts = overview?.counts ?? [];
    return STATUS_ORDER.map(key => ({
      key,
      label: statusMeta(key).label,
      value: counts.find(item => item.status === key)?._count ?? 0,
      color: STATUS_COLORS[key],
    }));
  }, [overview]);

  const statusRows = useMemo(() => {
    const counts = overview?.counts ?? [];
    return STATUS_ORDER.map(key => ({
      status: key,
      label: statusMeta(key).label,
      count: counts.find(item => item.status === key)?._count ?? 0,
      color: STATUS_COLORS[key],
    }));
  }, [overview]);

  const totalCount = overview ? totalCampaigns(overview.counts) : 0;
  const emptyOverview = hasData && totalCount === 0 && !overview?.totals.recipientCount && !overview?.analytics.clicks;

  return (
    <>
      <header className="content-head">
        <div>
          <p className="eyebrow">MARKETING / OVERVIEW</p>
          <h1>Marketing overview</h1>
          <p className="subtle">
            Campaign performance across in-app, push and email delivery — counts and engagement for the selected
            window.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            title="Refresh overview"
            aria-label="Refresh overview"
            onClick={() => void load('refresh')}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading || refreshing ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ name: 'marketing-new' })}
          >
            <Plus size={15} />
            Create campaign
          </button>
        </div>
      </header>

      {/* Filter bar */}
      <section className="mkt-filters" aria-label="Overview filters">
        <div className="mkt-filter">
          <label className="field-label" htmlFor="mkt-range">
            Date range
          </label>
          <select
            id="mkt-range"
            value={preset}
            onChange={event => setPreset(event.target.value as RangePreset)}
          >
            {RANGE_PRESETS.map(option => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {preset === 'custom' && (
          <>
            <div className="mkt-filter">
              <label className="field-label" htmlFor="mkt-from">
                From
              </label>
              <input
                id="mkt-from"
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={event => setCustomFrom(event.target.value)}
              />
            </div>
            <div className="mkt-filter">
              <label className="field-label" htmlFor="mkt-to">
                To (exclusive)
              </label>
              <input
                id="mkt-to"
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={event => setCustomTo(event.target.value)}
              />
            </div>
          </>
        )}
        <div className="mkt-filter">
          <label className="field-label" htmlFor="mkt-channel">
            Channel
          </label>
          <select
            id="mkt-channel"
            value={channel}
            onChange={event => setChannel(event.target.value as '' | CampaignChannel)}
          >
            {CHANNEL_OPTIONS.map(option => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mkt-filter">
          <label className="field-label" htmlFor="mkt-status">
            Status
          </label>
          <select
            id="mkt-status"
            value={status}
            onChange={event => setStatus(event.target.value as '' | CampaignStatus)}
          >
            {STATUS_OPTIONS.map(option => (
              <option key={option.value || 'all'} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="mkt-filter mkt-filter-search">
          <label className="field-label" htmlFor="mkt-search">
            Search
          </label>
          <div className="search-input search-input-sm">
            <Search size={14} />
            <input
              id="mkt-search"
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
                onClick={() => {
                  setSearchDraft('');
                  setQuery('');
                }}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
        {filtersActive && (
          <button type="button" className="btn btn-ghost btn-sm mkt-filter-clear" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </section>

      <p className="mkt-filter-note">
        Date ranges apply to campaign creation dates. Search matches campaign titles and bodies.
      </p>

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      {loading && !overview ? (
        <>
          <MarketingKpiSkeleton />
          <div className="dashboard-grid">
            <PanelSkeleton rows={5} />
            <PanelSkeleton rows={5} />
          </div>
        </>
      ) : !overview ? (
        <section className="panel inline-empty">
          <TriangleAlert size={24} />
          <p>{error ? 'The overview could not be loaded.' : 'No marketing data yet.'}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load('initial')}>
            <RefreshCw size={14} /> Try again
          </button>
        </section>
      ) : emptyOverview ? (
        <>
          <section className="panel inline-empty">
            <BarChart3 size={26} />
            <p>
              {filtersActive
                ? 'No campaigns match these filters. Try a wider date range or clear the filters.'
                : 'No campaigns yet. Create your first campaign to see performance here.'}
            </p>
            <div className="empty-actions">
              {filtersActive ? (
                <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                  Clear filters
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate({ name: 'marketing-new' })}
              >
                <Plus size={14} /> Create campaign
              </button>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* Headline cards */}
          <section className="kpi-grid">
            <MarketingKpi
              label="Total campaigns"
              value={num(kpis?.totalCampaigns)}
              secondary={`${num(kpis?.completed)} completed · ${num(kpis?.scheduled)} scheduled · ${num(kpis?.drafts)} drafts`}
              icon={<LayoutDashboard />}
              hint="Sum of campaigns across every status in the selected window."
            />
            <MarketingKpi
              label="Recipients"
              value={formatMetric(kpis?.recipients)}
              secondary={`${formatMetric(kpis?.accepted)} accepted · ${formatMetric(kpis?.suppressed)} suppressed · ${formatMetric(kpis?.failed)} failed`}
              icon={<Users />}
              hint="Recipient-campaign combinations evaluated. Not unique customers across campaigns."
            />
            <MarketingKpi
              label="CTA clicks"
              value={formatMetric(kpis?.clicks)}
              secondary="Unique authenticated CTA interactions"
              icon={<MousePointerClick />}
              hint="Unique authenticated application CTA interactions."
            />
            <MarketingKpi
              label="Conversions"
              value={formatMetric(kpis?.conversions)}
              secondary={`${formatPercentage(kpis?.conversionRate)} of clicked recipients`}
              icon={<Target />}
              hint="Recipients with a matching completed transaction within seven days of a CTA click. Attribution is non-exclusive."
            />
          </section>

          {/* Engagement cards */}
          <section className="kpi-grid mkt-kpi-row">
            <MarketingKpi
              label="In-app open rate"
              value={formatPercentage(kpis?.inAppOpenRate)}
              secondary={`Read rate ${formatPercentage(kpis?.inAppReadRate)}`}
              icon={<Bell />}
              hint="Unique recorded content views divided by in-app campaign notifications."
            />
            <MarketingKpi
              label="Push open rate"
              value={formatPercentage(kpis?.pushOpenRate)}
              secondary="Taps out of provider-accepted pushes"
              icon={<Smartphone />}
              hint="Unique recorded push taps divided by recipients with a provider-accepted push."
            />
            <MarketingKpi
              label="Estimated email open rate"
              value={formatPercentage(kpis?.emailOpenRate)}
              secondary={`Link click rate ${formatPercentage(kpis?.emailClickRate)}`}
              icon={<Mail />}
              hint="Estimated from tracked image loads; scanners and image blocking affect accuracy."
            />
            <MarketingKpi
              label="Conversion rate"
              value={formatPercentage(kpis?.conversionRate)}
              secondary="Converted recipients ÷ clicked recipients"
              icon={<CheckCircle2 />}
              hint="Percentage of clicked recipients who completed a matching transaction within seven days."
            />
          </section>

          {/* Status strip */}
          <div className="mkt-status-strip" role="list" aria-label="Campaign status counts">
            {statusRows.map(row => (
              <button
                type="button"
                role="listitem"
                key={row.status}
                className="mkt-status-chip"
                onClick={() => onNavigate({ name: 'marketing-campaigns', status: row.status })}
                title={`View ${row.label.toLowerCase()} campaigns`}
              >
                <span className="legend-dot" style={{ background: row.color }} />
                <span>{row.label}</span>
                <strong>{num(row.count)}</strong>
              </button>
            ))}
          </div>

          <div className="dashboard-grid">
            <div className="mkt-stack">
              <section className="panel chart-panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">CHANNELS</p>
                    <h2>Channel performance</h2>
                  </div>
                  <span className="count">
                    {formatMetric(kpis?.recipients)} recipients
                  </span>
                </div>
                <ChannelPerformanceRows analytics={overview.analytics} />
                <div className="chart-foot">
                  <span>Reached is the per-channel recipient count for the selected filters.</span>
                  <span>Do not add channels together for unique recipients.</span>
                </div>
              </section>

              <section className="panel chart-panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">ENGAGEMENT</p>
                    <h2>Channel engagement</h2>
                  </div>
                </div>
                <div className="engagement-cards">
                  <div className="engagement-card">
                    <h3>
                      <Bell size={14} aria-hidden="true" /> In-app · read vs unread
                    </h3>
                    <InAppEngagement inApp={overview.analytics.inApp} />
                  </div>
                  <div className="engagement-card">
                    <h3>
                      <Smartphone size={14} aria-hidden="true" /> Push · opened vs no open recorded
                    </h3>
                    <PushEngagement push={overview.analytics.push} />
                  </div>
                  <div className="engagement-card">
                    <h3>
                      <Mail size={14} aria-hidden="true" /> Email · estimated engagement
                    </h3>
                    <EmailEngagement email={overview.analytics.email} />
                  </div>
                </div>
              </section>
            </div>

            <div className="mkt-stack">
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">DISTRIBUTION</p>
                    <h2>Campaign status</h2>
                  </div>
                </div>
                {totalCount > 0 ? (
                  <div className="donut-panel">
                    <DonutChart
                      slices={donutSlices}
                      centerValue={num(totalCount)}
                      centerLabel="Campaigns"
                      ariaLabel={`Campaign status distribution: ${donutSlices
                        .map(slice => `${slice.label} ${slice.value}`)
                        .join(', ')}`}
                    />
                    <ul className="donut-legend">
                      {statusRows.map(row => (
                        <li key={row.status}>
                          <span className="legend-dot" style={{ background: row.color }} />
                          <span>{row.label}</span>
                          <strong>{num(row.count)}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <InlineEmpty icon={<BarChart3 size={22} />} message="No campaigns in this window yet." />
                )}
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">PROCESSING</p>
                    <h2>Delivery totals</h2>
                  </div>
                </div>
                <ProcessingTotals totals={overview.totals} />
                <p className="panel-note">
                  Accepted means the notification service took it — not that it was displayed. Suppressed covers
                  preferences or channel state; failed counts recipient processing errors.
                </p>
              </section>

              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <p className="eyebrow">CONVERSIONS</p>
                    <h2>Conversion summary</h2>
                  </div>
                </div>
                <ConversionSummary analytics={overview.analytics} />
                <RateBar
                  label="Conversions from recipients"
                  rate={
                    overview.totals.recipientCount && overview.totals.recipientCount > 0 && overview.analytics.conversions != null
                      ? Number(((overview.analytics.conversions / overview.totals.recipientCount) * 100).toFixed(2))
                      : null
                  }
                  tone="amber"
                  detail="Conversions as a share of evaluated recipients — for context only; the official rate is of clicked recipients."
                />
              </section>
            </div>
          </div>

          {/* Recent campaigns */}
          <section className="panel cms-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">LATEST</p>
                <h2>Recent campaigns</h2>
              </div>
              <button
                type="button"
                className="panel-link mkt-panel-link"
                onClick={() => onNavigate({ name: 'marketing-campaigns', status: null })}
              >
                View all <ArrowRight size={13} />
              </button>
            </div>
            {recent && recent.length > 0 ? (
              <div className="mkt-table-wrap">
                <table className="mkt-table mkt-table-recent">
                  <thead>
                    <tr>
                      <th scope="col">Campaign</th>
                      <th scope="col">Channels</th>
                      <th scope="col">Status</th>
                      <th scope="col">Recipients</th>
                      <th scope="col">Conversions</th>
                      <th scope="col">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map(campaign => (
                      <tr
                        key={campaign.id}
                        className="mkt-table-row clickable"
                        onClick={() => onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' })}
                      >
                        <td data-label="Campaign">
                          <button
                            type="button"
                            className="mkt-row-title"
                            onClick={event => {
                              event.stopPropagation();
                              onNavigate({ name: 'marketing-campaign', campaignId: campaign.id, tab: 'overview' });
                            }}
                          >
                            {campaignTitleOf(campaign)}
                          </button>
                          {campaign.legacy && <LegacyBadge />}
                        </td>
                        <td data-label="Channels">
                          <ChannelBadges channels={campaign.channels} short limit={2} />
                        </td>
                        <td data-label="Status">
                          <CampaignStatusPill status={campaign.status} />
                        </td>
                        <td data-label="Recipients">{formatMetric(campaign.recipientCount)}</td>
                        <td data-label="Conversions">{formatMetric(campaign.analytics?.conversions)}</td>
                        <td data-label="Created">{formatDateTime(campaign.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <InlineEmpty
                icon={<Send size={22} />}
                message={
                  filtersActive
                    ? 'No campaigns match the current filters.'
                    : 'No campaigns yet. Create your first campaign to see it here.'
                }
              />
            )}
          </section>

          <p className="cms-footnote">
            <TriangleAlert size={12} />
            Overview counts are recipient-campaign combinations, not unique customers across every campaign. Daily
            time-series data and revenue are not returned by the backend, so no trends or revenue are shown. A “—”
            means a metric is unavailable or not measurable; 0 is a measured zero.
          </p>
        </>
      )}
    </>
  );
}
