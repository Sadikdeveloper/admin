import type { ReactNode } from 'react';
import { Info, TriangleAlert } from 'lucide-react';
import type { CampaignAnalytics, CampaignChannel, EmailAnalytics, PushAnalytics } from '../../api/campaigns';
import {
  CONVERSION_TOOLTIP,
  EMAIL_ENGAGEMENT_TOOLTIP,
  emailClickRate,
  emailOpenRate,
  formatMetric,
  formatPercentage,
} from '../../lib/campaigns';

/* ------------------------------------------------------------------ */
/* KPI card                                                            */
/* ------------------------------------------------------------------ */

export function MarketingKpi({
  label,
  value,
  secondary,
  icon,
  hint,
  accent,
}: {
  label: string;
  value: string;
  secondary?: string | null;
  icon?: ReactNode;
  hint?: string;
  accent?: 'green' | 'amber' | 'purple' | 'blue' | 'red';
}) {
  return (
    <div className={`kpi mkt-kpi${accent ? ` mkt-kpi-${accent}` : ''}`} title={hint}>
      <div className="kpi-top">
        <span>{label}</span>
        {icon && <div className="kpi-icon">{icon}</div>}
      </div>
      <strong>{value}</strong>
      {secondary && <span className="kpi-secondary">{secondary}</span>}
      {hint && <span className="sr-hint">{hint}</span>}
    </div>
  );
}

export function MarketingKpiSkeleton({ count = 4 }: { count?: number }) {
  return (
    <section className="kpi-grid">
      {Array.from({ length: count }, (_, index) => (
        <div className="kpi skeleton" key={index}>
          <div className="skel-line skel-sm" />
          <div className="skel-line skel-lg" />
          <div className="skel-line skel-xs" />
        </div>
      ))}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Donut chart                                                         */
/* ------------------------------------------------------------------ */

export type DonutSlice = { key: string; label: string; value: number; color: string };

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  ariaLabel,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  ariaLabel: string;
}) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((sum, slice) => sum + Math.max(0, slice.value), 0);
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 120 120" className="donut" role="img" aria-label={ariaLabel}>
        <circle cx="60" cy="60" r={radius} fill="none" stroke="#eeedf1" strokeWidth="14" />
        {total > 0 &&
          slices
            .filter(slice => slice.value > 0)
            .map(slice => {
              const fraction = slice.value / total;
              const dash = fraction * circumference;
              const circle = (
                <circle
                  key={slice.key}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="14"
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                  transform="rotate(-90 60 60)"
                >
                  <title>{`${slice.label}: ${formatMetric(slice.value)}`}</title>
                </circle>
              );
              offset += dash;
              return circle;
            })}
      </svg>
      <div className="donut-center" aria-hidden="true">
        <strong>{centerValue}</strong>
        <span>{centerLabel}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Rate bar & split meter                                              */
/* ------------------------------------------------------------------ */

export function RateBar({
  label,
  rate,
  detail,
  tone = 'accent',
  hint,
}: {
  label: string;
  rate: number | null | undefined;
  detail?: string | null;
  tone?: 'accent' | 'purple' | 'blue' | 'green' | 'amber';
  hint?: string;
}) {
  const available = rate != null && Number.isFinite(rate);
  const width = available ? Math.max(0, Math.min(100, rate)) : 0;
  return (
    <div className="rate-bar" title={hint}>
      <div className="rate-bar-top">
        <span className="rate-bar-label">{label}</span>
        <strong className={`rate-bar-value tone-${tone}`}>{formatPercentage(rate)}</strong>
      </div>
      <div className="rate-bar-track" role="presentation">
        <i className={`tone-bg-${tone}`} style={{ width: `${width}%` }} />
      </div>
      {detail && <span className="rate-bar-detail">{detail}</span>}
      {!available && <span className="rate-bar-detail">Not available for this selection</span>}
    </div>
  );
}

export type SplitSegment = { key: string; label: string; value: number | null; color: string };

export function SplitMeter({
  segments,
  ariaLabel,
  note,
}: {
  segments: SplitSegment[];
  ariaLabel: string;
  note?: string;
}) {
  const known = segments.every(segment => segment.value != null && Number.isFinite(segment.value));
  const total = known ? segments.reduce((sum, segment) => sum + Math.max(0, segment.value ?? 0), 0) : 0;

  return (
    <div className="split-meter">
      <div className="split-track" role="img" aria-label={ariaLabel}>
        {known && total > 0 ? (
          segments
            .filter(segment => (segment.value ?? 0) > 0)
            .map(segment => (
              <i
                key={segment.key}
                style={{ width: `${((segment.value ?? 0) / total) * 100}%`, background: segment.color }}
                title={`${segment.label}: ${formatMetric(segment.value)}`}
              />
            ))
        ) : (
          <i className="split-empty" style={{ width: '100%' }} />
        )}
      </div>
      <ul className="split-legend">
        {segments.map(segment => (
          <li key={segment.key}>
            <span className="legend-dot" style={{ background: segment.color }} />
            <span className="split-legend-label">{segment.label}</span>
            <strong>{formatMetric(segment.value)}</strong>
          </li>
        ))}
      </ul>
      {note && <p className="panel-note">{note}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Channel performance                                                 */
/* ------------------------------------------------------------------ */

const CHANNEL_COLORS: Record<CampaignChannel, string> = {
  IN_APP: '#e98700',
  PUSH: '#7c4dff',
  EMAIL: '#246bfd',
};

export function ChannelPerformanceRows({
  analytics,
  channels,
}: {
  analytics: CampaignAnalytics;
  channels?: CampaignChannel[];
}) {
  const inApp = analytics.inApp;
  const push = analytics.push;
  const email = analytics.email;
  const showInApp = !channels || channels.includes('IN_APP');
  const showPush = !channels || channels.includes('PUSH');
  const showEmail = !channels || channels.includes('EMAIL');

  const rows: {
    key: CampaignChannel;
    label: string;
    reached: number | null;
    rate: number | null;
    rateDetail: string;
    extra: string;
  }[] = [];

  if (showInApp) {
    rows.push({
      key: 'IN_APP',
      label: 'In-App Notification',
      reached: inApp ? inApp.total : null,
      rate: inApp?.openRate ?? null,
      rateDetail: 'Content open rate',
      extra: inApp
        ? `${formatMetric(inApp.opened)} opened · ${formatMetric(inApp.read)} read`
        : 'No in-app analytics recorded',
    });
  }
  if (showPush) {
    rows.push({
      key: 'PUSH',
      label: 'Push Notification',
      reached: push ? push.sent : null,
      rate: push?.openRate ?? null,
      rateDetail: 'Push open rate',
      extra: push
        ? `${formatMetric(push.opened)} opened · ${formatMetric(push.notOpened)} no open recorded`
        : 'No push analytics recorded',
    });
  }
  if (showEmail) {
    const rate = emailOpenRate(email);
    rows.push({
      key: 'EMAIL',
      label: 'Email',
      reached: email ? email.sent : null,
      rate,
      rateDetail: 'Estimated open rate',
      extra: email
        ? `${formatMetric(email.opens)} estimated opens · ${formatMetric(email.clicks)} link clicks`
        : 'No email analytics recorded',
    });
  }

  if (!rows.length) {
    return <p className="panel-note">No channels were selected for this campaign.</p>;
  }

  const max = Math.max(1, ...rows.map(row => row.reached ?? 0));

  return (
    <div className="channel-rows">
      {rows.map(row => (
        <div className="channel-row" key={row.key}>
          <div className="channel-row-head">
            <span className="channel-row-name">
              <span className="channel-row-swatch" style={{ background: CHANNEL_COLORS[row.key] }} />
              {row.label}
            </span>
            <span className="channel-row-value">{formatMetric(row.reached)}</span>
          </div>
          <div className="channel-row-bars">
            <div className="channel-row-track" title="Recipients reached on this channel">
              <i
                style={{
                  width: `${row.reached == null ? 0 : Math.min(100, (row.reached / max) * 100)}%`,
                  background: CHANNEL_COLORS[row.key],
                }}
              />
            </div>
            <span className="channel-row-rate" title={row.rateDetail}>
              {row.rateDetail}: <strong>{formatPercentage(row.rate)}</strong>
            </span>
          </div>
          <span className="channel-row-extra">{row.extra}</span>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Per-channel engagement summaries                                    */
/* ------------------------------------------------------------------ */

export function InAppEngagement({ inApp }: { inApp: CampaignAnalytics['inApp'] }) {
  if (!inApp) {
    return (
      <div className="engagement-body">
        <p className="panel-note">In-app analytics are not available for this campaign.</p>
      </div>
    );
  }
  return (
    <div className="engagement-body">
      <div className="engagement-headline">
        <div>
          <span className="metric-label">Content open rate</span>
          <strong>{formatPercentage(inApp.openRate)}</strong>
        </div>
        <div>
          <span className="metric-label">Opened</span>
          <strong>{formatMetric(inApp.opened)}</strong>
        </div>
        <div>
          <span className="metric-label">Read rate</span>
          <strong>{formatPercentage(inApp.readRate)}</strong>
        </div>
      </div>
      <SplitMeter
        ariaLabel={`In-app notifications: ${formatMetric(inApp.read)} read, ${formatMetric(inApp.unread)} unread`}
        segments={[
          { key: 'read', label: 'Read', value: inApp.read, color: '#27a66c' },
          { key: 'unread', label: 'Unread', value: inApp.unread, color: '#d8d7dd' },
        ]}
        note="Read is inbox state and is tracked separately from opening the content. Opening the content counts as engagement."
      />
      <p className="panel-note">
        Total in-app notifications: <strong>{formatMetric(inApp.total)}</strong>
      </p>
    </div>
  );
}

export function PushEngagement({ push }: { push: PushAnalytics | null | undefined }) {
  if (!push) {
    return (
      <div className="engagement-body">
        <p className="panel-note">Push analytics are not available for this campaign.</p>
      </div>
    );
  }
  return (
    <div className="engagement-body">
      <div className="engagement-headline">
        <div>
          <span className="metric-label">Push open rate</span>
          <strong>{formatPercentage(push.openRate)}</strong>
        </div>
        <div>
          <span className="metric-label">Opened</span>
          <strong>{formatMetric(push.opened)}</strong>
        </div>
        <div>
          <span className="metric-label">Failed</span>
          <strong>{formatMetric(push.failed)}</strong>
        </div>
      </div>
      <SplitMeter
        ariaLabel={`Push notifications: ${formatMetric(push.opened)} opened, ${formatMetric(push.notOpened)} no open recorded`}
        segments={[
          { key: 'opened', label: 'Opened', value: push.opened, color: '#7c4dff' },
          { key: 'notOpened', label: 'No Open Recorded', value: push.notOpened, color: '#d8d7dd' },
        ]}
        note="Provider acceptance does not guarantee a push appeared on the customer's screen. “No Open Recorded” means no tap was reported; it does not prove the notification was ignored."
      />
      <p className="panel-note">
        Sent (provider-accepted): <strong>{formatMetric(push.sent)}</strong>
      </p>
    </div>
  );
}

export function EmailEngagement({ email }: { email: EmailAnalytics | null | undefined }) {
  if (!email) {
    return (
      <div className="engagement-body">
        <p className="panel-note">Email analytics are not available for this campaign.</p>
      </div>
    );
  }
  const openRate = emailOpenRate(email);
  const clickRate = emailClickRate(email);
  return (
    <div className="engagement-body">
      <div className="engagement-headline">
        <div>
          <span className="metric-label">Estimated open rate</span>
          <strong>{formatPercentage(openRate)}</strong>
        </div>
        <div>
          <span className="metric-label">Estimated opens</span>
          <strong>{formatMetric(email.opens)}</strong>
        </div>
        <div>
          <span className="metric-label">Link clicks</span>
          <strong>{formatMetric(email.clicks)}</strong>
        </div>
      </div>
      <RateBar
        label="Estimated open rate"
        rate={openRate}
        tone="blue"
        detail={`${formatMetric(email.opens)} opens from ${formatMetric(email.sent)} sent`}
      />
      <RateBar
        label="Estimated click rate"
        rate={clickRate}
        tone="accent"
        detail={`${formatMetric(email.clicks)} link clicks from ${formatMetric(email.sent)} sent`}
      />
      <p className="panel-note panel-note-tip">
        <Info size={13} aria-hidden="true" /> {EMAIL_ENGAGEMENT_TOOLTIP}
      </p>
      <p className="panel-note">
        Sent: <strong>{formatMetric(email.sent)}</strong> · Failed: <strong>{formatMetric(email.failed)}</strong>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Conversion summary                                                  */
/* ------------------------------------------------------------------ */

export function ConversionSummary({
  analytics,
  note,
}: {
  analytics: Pick<CampaignAnalytics, 'clicks' | 'conversions' | 'conversionRate'>;
  note?: string | null;
}) {
  return (
    <div className="conversion-summary">
      <div className="engagement-headline">
        <div>
          <span className="metric-label">CTA clicks</span>
          <strong>{formatMetric(analytics.clicks)}</strong>
        </div>
        <div>
          <span className="metric-label">Conversions</span>
          <strong>{formatMetric(analytics.conversions)}</strong>
        </div>
        <div>
          <span className="metric-label">Conversion rate</span>
          <strong>{formatPercentage(analytics.conversionRate)}</strong>
        </div>
      </div>
      <RateBar
        label="Conversion rate (of clicked recipients)"
        rate={analytics.conversionRate}
        tone="green"
        detail={
          analytics.clicks != null && analytics.conversions != null
            ? `${formatMetric(analytics.conversions)} converted out of ${formatMetric(analytics.clicks)} who clicked the CTA`
            : undefined
        }
      />
      {note && (
        <p className="inline-note inline-note-warn">
          <TriangleAlert size={13} aria-hidden="true" />
          <span>{note}</span>
        </p>
      )}
      <p className="panel-note panel-note-tip">
        <Info size={13} aria-hidden="true" /> {CONVERSION_TOOLTIP}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Processing totals                                                   */
/* ------------------------------------------------------------------ */

export function ProcessingTotals({
  totals,
}: {
  totals: {
    recipientCount: number | null;
    acceptedCount: number | null;
    suppressedCount: number | null;
    failedCount: number | null;
  };
}) {
  return (
    <div className="processing-grid">
      <div className="processing-cell">
        <span className="metric-label">Recipients evaluated</span>
        <strong>{formatMetric(totals.recipientCount)}</strong>
      </div>
      <div className="processing-cell processing-accepted">
        <span className="metric-label">Accepted</span>
        <strong>{formatMetric(totals.acceptedCount)}</strong>
      </div>
      <div className="processing-cell">
        <span className="metric-label">Suppressed</span>
        <strong>{formatMetric(totals.suppressedCount)}</strong>
      </div>
      <div className="processing-cell processing-failed">
        <span className="metric-label">Failed</span>
        <strong>{formatMetric(totals.failedCount)}</strong>
      </div>
    </div>
  );
}
