# Notification campaigns in the admin console

The console can send a marketing push campaign. It talks to the backend
notification module (`POST /admin/notifications/campaigns`, see the API's
`docs/admin-notification-campaigns.md`).

**Scope.** This is the admin side only. The request carries content only — there
is no audience field, no user list, and no confirmation flag. The backend decides
who receives the campaign from each user's own notification settings, creates the
durable `PROMOTION` notification, emits the in-app stream event, and uses the
normal delivery outbox for push.

---

## Screen

| Route | Screen | What it does |
| --- | --- | --- |
| `#/campaigns` | Notification campaigns | Compose one campaign, preview it as a push, review it, send it, and read the processing summary. A failed or partial attempt stays available to retry with the same campaign ID and content. |

The sidebar has a **Marketing** group with **Campaigns**.

There is no campaign-list or campaign-status endpoint in this API, so the screen
is a composer rather than a dashboard. The endpoint sends immediately and returns
a summary; push delivery itself continues asynchronously through the notification
outbox.

---

## Running it

```bash
npm install
npm run dev        # http://localhost:5173  → #/campaigns
npm run build      # tsc -b && vite build
npm test           # vitest (jsdom)
```

### Environment

The environment variables are documented in `.env.example`. The campaigns screen
uses the same API settings as every other screen.

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Optional API origin. Empty or unset uses same-origin `/admin` paths; forward those to the backend with a dev or production proxy. It never defaults the browser to localhost. |
| `VITE_DEV_API_PROXY` | Dev server only: forwards the proxy paths (default `/admin`) to this backend. |
| `VITE_DEV_PROXY_PATHS` | Comma-separated paths to proxy (default `/admin`). `/admin/notifications/campaigns` is covered by the default. |
| `VITE_MOCK_WALLET` | Dev only: install a fake injected wallet so sign-in works without a wallet extension. |

### Without the real backend

`tools/mock-blog-api.mjs` implements the auth handshake, the blog module, and
`POST /admin/notifications/campaigns`:

```bash
node tools/mock-blog-api.mjs
VITE_MOCK_WALLET=1 VITE_DEV_API_PROXY=http://127.0.0.1:3000 npm run dev
```

Set `MOCK_CAMPAIGN_PARTIAL=1` to make every campaign return `partial: true`, so
the retry flow can be exercised, or `MOCK_CAMPAIGN_RECIPIENTS=500` to change the
eligible population. The mock mirrors the API's failure shapes: 400 with an array
of validation messages, 409 when a campaign ID is reused with changed content,
and 429 above 5 campaign sends per minute.

---

## API

`POST /admin/notifications/campaigns`

Send an admin access token in `Authorization: Bearer <token>`. Only `ADMIN` and
`SUPER_ADMIN` roles can send campaigns; `ANALYST` is not permitted. Campaign
sends are rate-limited and written to the admin audit log.

### Request DTO

```ts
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
  actionType?: CampaignAction; // defaults to NONE
  actionLabel?: string; // up to 60 characters; only with a non-NONE action
  imageUrl?: string; // public HTTPS URL, up to 2,048 characters
  expiresAt?: string; // ISO-8601; future, at most one year away
}
```

Example:

```ts
const request: CreateNotificationCampaignRequest = {
  campaignId: crypto.randomUUID(),
  title: 'Save on your next airtime top-up',
  body: 'Get 5% cashback when you buy airtime this week.',
  actionType: 'OPEN_AIRTIME_PURCHASE',
  actionLabel: 'Buy airtime',
};
```

The screen generates the campaign ID once per campaign and shows it read-only
with a copy button. The ID is the idempotency key, so it is not regenerated when
the form is edited.

### Response

The endpoint returns a processing summary:

```ts
interface CampaignResponseData {
  campaignId: string;
  recipientCount: number;
  acceptedCount: number;
  suppressedCount: number;
  failedCount: number;
  partial: boolean;
}
```

`recipientCount` counts eligible recipients the backend evaluated at send time.
`acceptedCount` means the notification was accepted by the notification service;
it does **not** mean the push has been displayed. `suppressedCount` covers users
whose settings or channel state blocked delivery. `partial: true` means some
recipients were skipped or failed; the same campaign can be retried. Push
delivery continues asynchronously through the notification outbox.

---

## What the screen does for you

- **Client-side validation** mirrors the API: title 1–120, body 1–2,000, action
  label 0–60 and only with a non-`NONE` action, HTTPS image URL, and an expiry in
  the future within one year.
- **Push preview** shows the title, body, image and action button as a recipient
  would see them, with a note that previews may truncate.
- **Review before send.** A confirmation dialog summarises the title, action and
  expiry. Sending is rate-limited to 5 requests per minute, and the screen shows
  how many sends were used in the last minute.
- **Server 400s are mapped to fields.** A validation array from the API is
  pointed at the field it names; anything unmapped surfaces in a banner.
- **Retries.** A network failure, timeout, 429 or a `partial` result keeps a
  **Retry same campaign** action, which re-sends the exact stored payload with
  the same campaign ID. A completed campaign does not offer a retry. A 409
  (campaign ID reused with changed content) offers **New campaign** instead,
  which generates a fresh ID and clears the draft.
- **New campaign** generates a fresh campaign ID and clears the draft after a
  confirmation if there is unsaved work.
- **No audience UI.** The screen deliberately has no audience control: the
  backend derives recipients from user notification settings, and the delivery
  notes explain that.

---

## Important client behaviour

- The backend sets `type: "marketing.campaign"` and `category: "PROMOTION"`.
  They are not request fields.
- Do not send route strings. `actionType` is a semantic intent and the navigation
  contract; each client maps it to its own screen. Use `NONE` (or omit it) for
  informational campaigns, or for recipients whose app version does not support
  the intended action.
- The backend respects promotion, in-app, and push preferences. Push also
  requires an enabled device. The campaign endpoint does not send marketing
  email.
- `imageUrl` is optional. Older clients can ignore it and show title/body.
  Android supports rich push images; iOS needs a Notification Service
  Extension. Keep text useful without the image.
- Mobile push previews may truncate the body after roughly 100–150 characters;
  keep the opening sentence short. The full body is available in-app.

## Edge cases and retries

- Any audience-related field (`audience`, `confirmAllUsers`, `userIds`) is
  rejected by request validation; the request carries content only.
- Validation errors, blank text, invalid actions, or invalid expiry return
  `400`. An unauthorized role returns `403`; rate limiting may return `429`.
- Reuse the **same `campaignId` and identical payload** to retry a timeout or a
  partial run. A completed retry returns its stored summary without resending.
- Reusing an ID with different content returns `409`. Concurrent sends with the
  same ID are rejected; a run abandoned by a process crash can be retried after
  its 15-minute lease expires. If the content changes, start a new campaign.
- An expired partial campaign cannot be resumed; create a new campaign ID only
  if the offer is still intended.
