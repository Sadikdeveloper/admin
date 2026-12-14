import type { ReactNode } from 'react';
import { Bell, Check, History, Mail, Smartphone } from 'lucide-react';
import type { CampaignChannel, CampaignStatus } from '../../api/campaigns';
import { CHANNEL_MAP, statusMeta } from '../../lib/campaigns';

/* ------------------------------------------------------------------ */
/* Channel badges                                                      */
/* ------------------------------------------------------------------ */

export function ChannelIcon({ channel, size = 14 }: { channel: CampaignChannel; size?: number }) {
  if (channel === 'PUSH') return <Smartphone size={size} aria-hidden="true" />;
  if (channel === 'EMAIL') return <Mail size={size} aria-hidden="true" />;
  return <Bell size={size} aria-hidden="true" />;
}

export function ChannelBadges({
  channels,
  short = false,
  limit,
}: {
  channels: CampaignChannel[] | null | undefined;
  short?: boolean;
  limit?: number;
}) {
  const list = channels ?? [];
  if (!list.length) return <span className="muted">—</span>;
  const shown = typeof limit === 'number' ? list.slice(0, limit) : list;
  const rest = list.length - shown.length;
  return (
    <span className="channel-badges">
      {shown.map(channel => {
        const meta = CHANNEL_MAP.get(channel);
        const label = short ? meta?.short ?? channel : meta?.label ?? channel;
        return (
          <span className={`channel-badge channel-${channel.toLowerCase()}`} key={channel} title={meta?.label ?? channel}>
            <ChannelIcon channel={channel} size={12} />
            {label}
          </span>
        );
      })}
      {rest > 0 && <span className="channel-badge channel-more">+{rest}</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Status & legacy badges                                              */
/* ------------------------------------------------------------------ */

export function CampaignStatusPill({ status, title }: { status: CampaignStatus | string | null | undefined; title?: string }) {
  const meta = statusMeta(status);
  return (
    <span className={`state-pill ${meta.className}`} title={title ?? meta.hint}>
      <i aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export function LegacyBadge({ title }: { title?: string }) {
  return (
    <span
      className="state-pill cstate-legacy"
      title={
        title ??
        'Historical campaign created before the campaign tracking upgrade. Some analytics and content may be unavailable.'
      }
    >
      <History size={11} aria-hidden="true" />
      Legacy
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Counters & meters                                                   */
/* ------------------------------------------------------------------ */

export function CharCounter({ length, max }: { length: number; max: number }) {
  const tone = length > max ? 'char-over' : length >= max * 0.9 ? 'char-near' : '';
  return (
    <span className={`char-counter ${tone}`} aria-live="off">
      {length.toLocaleString()}/{max.toLocaleString()}
    </span>
  );
}

export function YesNo({ value, label }: { value: unknown; label?: string }) {
  const yes = Boolean(value);
  return (
    <span className={`yes-no${yes ? ' yes' : ''}`} aria-label={label ? `${label}: ${yes ? 'yes' : 'no'}` : undefined}>
      {yes ? <Check size={14} aria-hidden="true" /> : <span aria-hidden="true">—</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Small layout helpers                                                */
/* ------------------------------------------------------------------ */

export function MarketingBackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="back-link" onClick={onClick}>
      <span aria-hidden="true">←</span>
      {label}
    </button>
  );
}

export function InlineNotice({
  tone = 'info',
  icon,
  children,
}: {
  tone?: 'info' | 'warn' | 'bad' | 'ok';
  icon?: ReactNode;
  children: ReactNode;
}) {
  const cls = tone === 'warn' ? 'inline-note-warn' : tone === 'bad' ? 'inline-note-bad' : tone === 'ok' ? 'inline-note-ok' : '';
  return (
    <p className={`inline-note ${cls}`} role={tone === 'bad' ? 'alert' : undefined}>
      {icon}
      <span>{children}</span>
    </p>
  );
}

export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="panel-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="panel-skeleton-row" key={index}>
          <span className="skel-line" style={{ width: `${58 - index * 8}%` }} />
          <span className="skel-line skel-xs" style={{ width: '32%' }} />
        </div>
      ))}
    </div>
  );
}

export { Check };
