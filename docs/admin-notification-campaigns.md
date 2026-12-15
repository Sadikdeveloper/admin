# Marketing campaigns in the admin console

The console manages promotional campaigns end to end: an overview dashboard, a
campaign list with status tabs, a composer for creating/editing/sending/scheduling,
a campaign detail view with analytics and recipients, and a library of reusable
email templates.

It talks to the backend notification module (see the API's
`docs/admin-notification-campaigns.md`). The requests carry content only — there
is no audience field, no user list, and no confirmation flag. The backend decides
who receives a campaign from each user's own notification settings, creates the
durable notifications, and delivers through the normal delivery outbox.

**Roles.** Only `ADMIN` and `SUPER_ADMIN` can use the module. `ANALYST` does not
see the Marketing group in the sidebar, and opening a marketing URL directly
shows a "Marketing is restricted" panel instead of the page.

---

## Screens

| Route | Screen | What it does |
| --- | --- | --- |
| `#/marketing` | Marketing overview | KPI cards, campaign counts by status, channel performance, engagement, conversion summary and a recent-campaign table for the selected window (7/30/90 days, all time or a custom range), channel, status and search filters. |
| `#/marketing/campaigns` | Campaigns | Paginated campaign list (20 per page) with status tabs (`drafts`, `scheduled`, `running`, `completed`, `partial`), search, channel and date filters, and row actions limited to the actions a campaign's status supports. |
| `#/marketing/new` | Create campaign | Compose a new campaign: title, message, optional image and expiry, channels, action type/label, optional email design, live in-app/push/email previews. Save as draft, send now, or schedule. |
| `#/marketing/campaigns/:id/edit` | Edit draft | Same composer for an existing draft; saves or publishes via the draft endpoints. |
| `#/marketing/campaigns/:id` | Campaign details | Overview, channels, recipients and conversions tabs. Actions depend on status: Edit/Schedule/Publish now for drafts, Unschedule for scheduled, Retry identical send for partial. Duplicate is available for any campaign with recoverable content. |
| `#/marketing/templates` | Email templates | The template library: name, heading, footer, accent colour and preview. |
| `#/marketing/templates/new` | New template | Create a template. |
| `#/marketing/templates/:name/edit` | Edit template | Loads a template by its unique name. |

Legacy hashes `#/campaigns` and `#/campaigns/<id>` still resolve: the first opens
the composer, the second opens the campaign detail page.

The sidebar has a **Marketing** group with **Overview**, **Campaigns** and
**Email Templates**.

---

## Running it

```bash
npm install
npm run dev        # http://localhost:5173  → #/marketing
npm run build      # tsc -b && vite build
npm test           # vitest (jsdom)
```

### Environment

The environment variables are documented in `.env.example`. The marketing screens
use the same API settings as every other screen.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Optional API origin. Empty or unset uses same-origin `/admin` paths; forward those to the backend with a dev or production proxy. It never defaults the browser to localhost. |
| `VITE_DEV_API_PROXY` | Dev server only: forwards the proxy paths (default `/admin`) to this backend. |
| `VITE_DEV_PROXY_PATHS` | Comma-separated paths to proxy (default `/admin`). `/admin/notifications/campaigns` and `/admin/notifications/email-templates` are covered by the default. |
| `VITE_MOCK_WALLET` | Dev only: install a fake injected wallet so sign-in works without a wallet extension. |

### Without the real backend

`tools/mock-blog-api.mjs` implements the auth handshake, the blog module, and all
12 marketing endpoints listed below:

```bash
node tools/mock-blog-api.mjs
VITE_MOCK_WALLET=1 VITE_DEV_API_PROXY=http://127.0.0.1:3000 npm run dev
```

The mock seeds a representative mix of campaigns (drafts, scheduled, running,
completed, partial and one legacy campaign with no content) and two email
templates. Tunables:

| Variable | Effect |
| --- | --- |
| `MOCK_CAMPAIGN_PARTIAL=1` | Every send returns `partial: true` so the retry flow can be exercised. |
| `MOCK_CAMPAIGN_RECIPIENTS=500` | Changes the eligible population for seeded and new sends. |
| `MOCK_ADMIN_ROLE=ANALYST` | Makes the marketing endpoints return 403, to test the restricted view. |

The mock mirrors the API's failure shapes: 400 with an array of validation
messages, 409 when a campaign ID is reused with changed content or an invalid
state transition, and 429 above 5 send/publish/schedule requests per minute.

---

## Endpoints

All requests send an admin access token in `Authorization: Bearer <token>`.
`ADMIN` and `SUPER_ADMIN` are allowed; `ANALYST` receives 403. Sends are
rate-limited to 5 requests per 60 seconds and written to the admin audit log.

| Operation | Method & path | Response |
| --- | --- | --- |
| Overview | `GET /admin/notifications/campaigns/overview` | `{status, data:{counts[{status,_count}], totals{recipientCount,acceptedCount,suppressedCount,failedCount}, analytics}}` |
| List | `GET /admin/notifications/campaigns?page&limit&q&status&channel&from&to` | `{status, page, limit, total, data: Campaign[]}` (limit ≤ 50) |
| Detail | `GET /admin/notifications/campaigns/:id` | `{status, data: Campaign}` |
| Recipients | `GET /admin/notifications/campaigns/:id/recipients?page&limit&userId` | `{status, legacy, page, limit, data: CampaignRecipient[]}` (no total; limit ≤ 100) |
| Send immediately | `POST /admin/notifications/campaigns` | `{status, message, data: ProcessingSummary}` |
| Save draft | `POST /admin/notifications/campaigns/drafts` | 201 `{status, campaignId}` |
| Publish draft | `POST /admin/notifications/campaigns/:id/publish` | 201 direct `ProcessingSummary` |
| Schedule | `POST /admin/notifications/campaigns/:id/schedule` body `{scheduledAt}` | 201 `{status}` |
| Unschedule | `POST /admin/notifications/campaigns/:id/unschedule` | 201 `{status}` (SCHEDULED → DRAFT) |
| Duplicate | `POST /admin/notifications/campaigns/:id/duplicate` | 201 `{status, campaignId}` (409 if legacy with no content) |
| List templates | `GET /admin/notifications/email-templates` | direct array of `{name, design:{heading,footer,color}, updatedAt}` |
| Save template | `POST /admin/notifications/email-templates` body `{name, heading, footer, color}` | 201 direct `{name, design, updatedAt}` |

### Campaign content DTO

```ts
type CampaignChannel = 'IN_APP' | 'PUSH' | 'EMAIL';
type CampaignAction =
  | 'NONE'
  | 'OPEN_AIRTIME_PURCHASE'
  | 'OPEN_DATA_PURCHASE'
  | 'OPEN_CRYPTO_PURCHASE'
  | 'OPEN_CRYPTO_DEPOSIT'
  | 'OPEN_FIAT_DEPOSIT'
  | 'OPEN_CRYPTO_TRANSFER'
  | 'OPEN_FIAT_TRANSFER'
  | 'OPEN_ROWN_TRANSFER'
  | 'OPEN_REFERRALS';

interface CreateNotificationCampaignRequest {
  /** Generate once per new campaign, e.g. crypto.randomUUID(). */
  campaignId: string; // UUID; also the idempotency key
  title: string; // 1–120 characters
  body: string; // 1–2,000 characters
  channels?: CampaignChannel[]; // unique, at least one; UI defaults to IN_APP + PUSH
  actionType?: CampaignAction; // defaults to NONE
  actionLabel?: string; // up to 60 characters; only with a non-NONE action
  imageUrl?: string; // public HTTPS URL, up to 2,048 characters
  expiresAt?: string; // ISO-8601; future, at most one year away
  emailTemplate?: { heading: string; footer: string; color: string }; // color: #RRGGBB
}
```

`channels` never includes `ALL`: the UI lets the operator pick `In-App`, `Push`
and/or `Email` individually, or tick **Select all** to select the three. When
`actionType` is `NONE` the action label input is hidden and the field is omitted
from the request.

### Response shapes and semantics

```ts
interface ProcessingSummary {
  campaignId: string;
  recipientCount: number;
  acceptedCount: number;
  suppressedCount: number;
  failedCount: number;
  partial: boolean;
}
```

- `recipientCount` counts eligible recipients the backend evaluated at send time.
- `acceptedCount` means the notification was accepted by the notification service;
  it does **not** mean the notification was displayed.
- `suppressedCount` covers users whose settings or channel state blocked delivery.
- `partial: true` means some recipients were skipped or failed; the same campaign
  can be retried with the identical payload and campaign ID.
- A campaign can be `DRAFT`, `SCHEDULED`, `RUNNING`, `COMPLETED` or `PARTIAL`.
  Status badges: Draft (grey), Scheduled (blue), Sending (purple), Completed
  (green), Partially Processed (amber).

### Email templates

A template is uniquely identified by its `name` (1–60 characters: letters,
numbers, spaces, underscores or hyphens, starting with a letter or number). The
design is structured: `heading` (≤ 100), `footer` (≤ 500) and `color`, a
six-digit HEX value such as `#125937`. Applying a template in the composer copies
`design` into the campaign's `emailTemplate` snapshot — no `templateId` or
`templateName` is sent. There is no template deletion endpoint; saving with an
existing name replaces that template, and changing the name creates a new one.

---

## What the screens do for you

- **Client-side validation** mirrors the API: title 1–120, body 1–2,000, action
  label 0–60 and only with a non-`NONE` action, HTTPS image URL, expiry in the
  future within one year, email heading/footer/color rules, and schedule rules
  (DRAFT only, at least 30 seconds ahead, within one year, before expiry).
- **Server 400s are mapped to fields.** A validation array from the API is
  pointed at the field it names; anything unmapped surfaces in a banner.
- **Previews** show in-app, push and email renderings as a recipient would see
  them, with a note that push previews may truncate. A media-library picker
  fills the promotional image URL.
- **Review before send.** A confirmation dialog summarises the title, channels,
  CTA, expiry and send time (immediate or scheduled, in the operator's timezone).
- **Retries.** A network failure, timeout, 429 or `partial` result keeps a
  **Retry identical send** action that re-sends the exact stored payload with the
  same campaign ID. A completed campaign does not offer a retry. A 409 (ID reused
  with changed content) offers **Use a new campaign ID** / **Start a new
  campaign** instead.
- **Drafts and scheduling.** A new campaign can be saved as a draft, which can
  then be edited, published, scheduled, unscheduled (back to DRAFT) or duplicated.
  Scheduling shows the operator's timezone and warns that the backend checks due
  campaigns about every 30 seconds, so dispatch may happen slightly after the
  chosen time.
- **Status-appropriate actions only.** Draft: Edit, Publish now, Schedule.
  Scheduled: Unschedule. Partial: Retry identical send. Any campaign with
  recoverable content: Duplicate. There are no delete, pause, test-send or
  cancel-send actions, because the API does not offer them.
- **Refresh strategy.** The detail page polls: every 12 s while `RUNNING`, every
  45 s while `SCHEDULED`, and on demand otherwise; polling pauses while the tab is
  hidden. There is no WebSocket.
- **No fabricated data.** Missing percentages and counts show `—`; `0` means a
  measured zero. Legacy campaigns carry a **Legacy** badge, show `—` for `null`
  metrics, and fall back to the title `Historical campaign <first 8 of id>`.
- **No audience UI.** The screens deliberately have no audience control: the
  backend derives recipients from user notification settings, and the delivery
  notes explain that.
- **Mobile responsive.** Tables collapse into stacked cards below 960 px, the
  composer and detail layouts stack into a single column, and toolbars, filters
  and dialogs adapt to small screens.

---

## Important client behaviour

- The backend sets `type: "marketing.campaign"` and `category: "PROMOTION"`.
  They are not request fields.
- Do not send route strings. `actionType` is a semantic intent and the navigation
  contract; each client maps it to its own screen. Use `NONE` (or omit it) for
  informational campaigns, or for recipients whose app version does not support
  the intended action.
- Reading a notification is not the same as opening it; in-app read counts and
  open counts are separate. Push `notOpened` is shown as "No Open Recorded" —
  missing evidence is not proof the recipient ignored it.
- Email open/click figures are **estimated** from tracked image loads and link
  requests; privacy protections, scanners and image blocking affect accuracy.
- Conversions are recipients who completed a matching transaction within seven
  days of an authenticated campaign CTA interaction (non-exclusive attribution).
  Only CTA actions that map to a transaction (`OPEN_AIRTIME_PURCHASE`,
  `OPEN_DATA_PURCHASE`, `OPEN_FIAT_TRANSFER`, `OPEN_CRYPTO_TRANSFER`,
  `OPEN_ROWN_TRANSFER`) can have conversion attribution; for other actions the
  conversion figures are shown as `—` with an explanatory note.
- The backend respects promotion, in-app, push and email preferences. Push also
  requires an enabled device.
- `imageUrl` is optional. Older clients can ignore it and show title/body.
  Android supports rich push images; iOS needs a Notification Service Extension.
  Keep text useful without the image.
- Mobile push previews may truncate the body after roughly 100–150 characters;
  keep the opening sentence short. The full body is available in-app.

## Edge cases and retries

- Any audience-related field (`audience`, `confirmAllUsers`, `userIds`) is
  rejected by request validation; the request carries content only.
- Validation errors, blank text, invalid actions or channels, or invalid expiry
  return `400`. An unauthorized role returns `403`; rate limiting returns `429`.
- Reuse the **same `campaignId` and identical payload** to retry a timeout or a
  partial run. A completed retry returns its stored summary without resending.
- Reusing an ID with different content returns `409`. Concurrent sends with the
  same ID are rejected; a run abandoned by a process crash can be retried after
  its 15-minute lease expires. If the content changes, start a new campaign.
- An expired partial campaign cannot be resumed; the retry button is disabled
  with an explanation, and a new campaign ID is needed if the offer is still
  intended.
- Publishing a draft is DRAFT-only; unscheduling is SCHEDULED-only; a legacy
  campaign without recoverable content returns 409 on duplicate.
- If the backend does not expose these endpoints (older deployment), a 404 such
  as `Cannot POST /admin/notifications/...` is shown as an endpoint-error message
  rather than a generic failure.

## Testing

```bash
npm test                  # vitest: API client, lib validators/payloads, routes, pages, role gate
npx tsc -b                # type-check
npm run build             # production build
```

Mock-backed smoke test:

```bash
node tools/mock-blog-api.mjs &
VITE_MOCK_WALLET=1 VITE_DEV_API_PROXY=http://127.0.0.1:3000 npm run dev
# open http://localhost:5173/#/marketing
```
