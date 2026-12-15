import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Clock, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { Campaign } from '../../api/campaigns';
import { Modal } from '../../components/Modal';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import {
  actionLabelOf,
  campaignTitleOf,
  formatMetric,
  fromLocalInputValue,
  localTimezoneLabel,
  toLocalInputValue,
  validateScheduleAt,
} from '../../lib/campaigns';
import { formatDateTime } from '../../lib/format';
import { ChannelBadges } from './common';

/* ------------------------------------------------------------------ */
/* Schedule                                                            */
/* ------------------------------------------------------------------ */

function defaultScheduleLocal(now: Date = new Date()): { date: string; time: string } {
  // Round up to the next hour, at least an hour ahead.
  const target = new Date(now.getTime() + 60 * 60 * 1000);
  target.setMinutes(0, 0, 0);
  const local = toLocalInputValue(target);
  const [date, time] = local.split('T');
  return { date: date ?? '', time: time ?? '' };
}

export function ScheduleDialog({
  open,
  campaign,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  campaign: Campaign | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (scheduledAtIso: string) => void;
}) {
  const initial = useMemo(() => defaultScheduleLocal(), []);
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const next = defaultScheduleLocal();
    setDate(next.date);
    setTime(next.time);
    setError(null);
  }, [open]);

  if (!campaign) return null;

  const combined = date && time ? `${date}T${time}` : '';
  const parsed = fromLocalInputValue(combined);
  const expiry = campaign.content?.expiresAt ?? null;
  const problem = combined
    ? validateScheduleAt(combined, { expiresAt: expiry })
    : 'Pick the date and time this campaign should be sent.';

  const submit = () => {
    if (problem || !parsed) {
      setError(problem ?? 'Pick a valid date and time.');
      return;
    }
    onConfirm(parsed.toISOString());
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onCancel}
      dismissible={!busy}
      title="Schedule this campaign"
      description="The campaign must already be saved as a draft. The backend checks due campaigns about every 30 seconds, so dispatch may happen shortly after this time."
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || Boolean(problem)}>
            {busy ? 'Scheduling…' : 'Schedule campaign'}
          </button>
        </>
      }
    >
      <div className="schedule-dialog">
        <p className="schedule-target">
          <strong>{campaignTitleOf(campaign)}</strong>
        </p>
        <div className="schedule-fields">
          <label className="field">
            <span className="field-label">Send date</span>
            <input
              type="date"
              value={date}
              min={toLocalInputValue(new Date()).split('T')[0]}
              onChange={event => {
                setDate(event.target.value);
                setError(null);
              }}
              disabled={busy}
            />
          </label>
          <label className="field">
            <span className="field-label">Send time</span>
            <input
              type="time"
              value={time}
              onChange={event => {
                setTime(event.target.value);
                setError(null);
              }}
              disabled={busy}
            />
          </label>
        </div>

        <p className="schedule-timezone">
          <Clock size={14} aria-hidden="true" />
          <span>
            Timezone: <strong>{localTimezoneLabel()}</strong>
            {parsed ? (
              <>
                {' '}
                · sends at <strong>{formatDateTime(parsed.toISOString())}</strong> local time (
                {parsed.toISOString()})
              </>
            ) : null}
          </span>
        </p>

        {expiry && (
          <p className="schedule-timezone">
            <CalendarClock size={14} aria-hidden="true" />
            <span>
              Campaign expiry: <strong>{formatDateTime(expiry)}</strong> — the send time must be before it.
            </span>
          </p>
        )}

        {(error || (combined && problem)) && (
          <p className="inline-note inline-note-warn" role="alert">
            <TriangleAlert size={13} aria-hidden="true" />
            <span>{error ?? problem}</span>
          </p>
        )}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Unschedule                                                          */
/* ------------------------------------------------------------------ */

export function UnscheduleConfirm({
  open,
  campaign,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  campaign: Campaign | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!campaign) return null;
  return (
    <ConfirmDialog
      open={open}
      busy={busy}
      tone="primary"
      title="Cancel scheduled campaign?"
      confirmLabel="Return to Draft"
      cancelLabel="Keep Scheduled"
      message={
        <div className="confirm-summary">
          <p>
            <strong>{campaignTitleOf(campaign)}</strong> will return to drafts and will not be sent at the scheduled
            time{campaign.scheduledAt ? ` (${formatDateTime(campaign.scheduledAt)})` : ''}. You can edit it and schedule
            it again afterwards.
          </p>
          <p className="confirm-hint">
            <ShieldCheck size={13} /> Campaigns that have already started processing cannot be unscheduled.
          </p>
        </div>
      }
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Retry identical send (partial campaigns)                            */
/* ------------------------------------------------------------------ */

export function RetryConfirm({
  open,
  campaign,
  busy,
  unavailableReason,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  campaign: Campaign | null;
  busy: boolean;
  unavailableReason?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!campaign) return null;
  const content = campaign.content;
  return (
    <ConfirmDialog
      open={open}
      busy={busy}
      tone="primary"
      title="Retry this campaign?"
      confirmLabel="Retry identical send"
      cancelLabel="Cancel"
      message={
        <div className="confirm-summary">
          {unavailableReason ? (
            <p className="inline-note inline-note-warn" role="alert">
              <TriangleAlert size={13} aria-hidden="true" />
              <span>{unavailableReason}</span>
            </p>
          ) : (
            <>
              <p>
                Rown will retry <strong>{campaignTitleOf(campaign)}</strong> using the original campaign ID and
                identical content. Recipients already processed successfully are not sent again.
              </p>
              <dl className="confirm-summary-list">
                <div>
                  <dt>Campaign ID</dt>
                  <dd className="break-anywhere mono">{campaign.id}</dd>
                </div>
                <div>
                  <dt>Channels</dt>
                  <dd>
                    <ChannelBadges channels={campaign.channels} short />
                  </dd>
                </div>
                <div>
                  <dt>Action</dt>
                  <dd>{actionLabelOf(content?.actionType ?? 'NONE')}</dd>
                </div>
                <div>
                  <dt>Failed</dt>
                  <dd>{formatMetric(campaign.failedCount)} recipients not processed</dd>
                </div>
              </dl>
              <p className="confirm-hint">
                <RefreshCw size={13} /> Only retry when the offer is still intended — an expired campaign cannot be
                resumed.
              </p>
            </>
          )}
        </div>
      }
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
