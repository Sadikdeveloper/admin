/**
 * Local mock of the Rown backend, for developing the admin console without the
 * real API (and without a wallet extension).
 *
 *   node tools/mock-blog-api.mjs                     # listens on 0.0.0.0:3000
 *   MOCK_BLOG_MEDIA=off node tools/mock-blog-api.mjs # simulate "storage not configured" (503)
 *   MOCK_BLOG_EMPTY=1 node tools/mock-blog-api.mjs   # start with no posts, media or comments
 *   MOCK_CAMPAIGN_PARTIAL=1 node tools/mock-blog-api.mjs  # make campaigns return partial: true
 *
 * It implements the admin auth handshake plus every /admin/blog route from the
 * backend's docs/blog-module.md and POST /admin/notifications/campaigns from
 * docs/admin-notification-campaigns.md, with in-memory data, the same envelope
 * ({ status, message, data }), and the same failure shapes the console has to
 * handle: 400 with an array of validation messages, 409 on a duplicate slug or
 * a reused campaign ID with changed content, 429 above 15 uploads/minute or 5
 * campaign sends/minute, 404 for missing rows and 503 when media storage is not
 * configured. Uploaded bytes are served back from /mock-media so images render.
 *
 * Dev scaffolding only — the console never imports it. Pair it with
 * VITE_MOCK_WALLET=1 (see src/dev/mock-wallet.ts) to click through the CMS.
 */

import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const MEDIA_ENABLED = (process.env.MOCK_BLOG_MEDIA || 'on').toLowerCase() !== 'off';
/** Relative by default, so the browser resolves it against the dev-server origin. */
const MEDIA_BASE = process.env.MOCK_MEDIA_BASE_URL || '/mock-media';

const ADMIN = {
  address: '0x1111111111111111111111111111111111111111',
  label: 'Mock Operator',
  role: 'SUPER_ADMIN',
};

/* ------------------------------------------------------------------ */
/* Seed data                                                           */
/* ------------------------------------------------------------------ */

const mediaStore = new Map();

const placeholder = (label, from, to) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/><stop offset="100%" stop-color="${to}"/>
    </linearGradient></defs>
    <rect width="1200" height="675" fill="url(#g)"/>
    <text x="60" y="600" font-family="system-ui, sans-serif" font-size="54" font-weight="700" fill="rgba(255,255,255,.92)">${label}</text>
  </svg>`;

function storeMedia(key, body, contentType) {
  mediaStore.set(key, { body: Buffer.from(body), contentType });
  return `${MEDIA_BASE}/${key}`;
}

const coverA = storeMedia('seed-launch.svg', placeholder('Rown Pay launches', '#ff9700', '#c2560a'), 'image/svg+xml');
const coverB = storeMedia('seed-security.svg', placeholder('Security first', '#191a1c', '#4a4d55'), 'image/svg+xml');

const now = Date.now();
const iso = offsetMs => new Date(now + offsetMs).toISOString();
const HOUR = 3_600_000;

/** Mirrors the backend slugifier, so generated slugs match production. */
function slugify(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 180)
    .replace(/-+$/g, '');
}

const posts = [
  {
    id: randomUUID(),
    title: 'Rown Pay is live in three new countries',
    slug: 'rown-pay-live-in-three-new-countries',
    excerpt: 'Dollar cards, instant settlement and local payouts — now available in Kenya, Ghana and South Africa.',
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Today we are opening Rown Pay to three new markets.' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'What changes' }] },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Local bank payouts' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dollar cards in minutes' }] }] },
          ],
        },
      ],
    },
    contentHtml:
      '<p>Today we are opening Rown Pay to three new markets.</p><h2>What changes</h2><ul><li><p>Local bank payouts</p></li><li><p>Dollar cards in minutes</p></li></ul>',
    coverImageUrl: coverA,
    coverImageAlt: 'Rown Pay launch graphic',
    category: 'Product updates',
    tags: ['product', 'payments', 'expansion'],
    authorName: 'Rown Team',
    canonicalUrl: null,
    seoTitle: 'Rown Pay is live in three new countries | Rown',
    seoDescription: 'Dollar cards, instant settlement and local payouts are now available in Kenya, Ghana and South Africa.',
    status: 'PUBLISHED',
    publishedAt: iso(-26 * HOUR),
    createdByAdminAddress: ADMIN.address,
    updatedByAdminAddress: ADMIN.address,
    createdAt: iso(-30 * HOUR),
    updatedAt: iso(-26 * HOUR),
  },
  {
    id: randomUUID(),
    title: 'How we keep your keys safe',
    slug: 'how-we-keep-your-keys-safe',
    excerpt: 'A plain-English tour of the guardian model, device binding and recovery.',
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Security is a product feature.' }] }] },
    contentHtml:
      '<p>Security is a product feature.</p><blockquote><p>If a wallet is hard to recover, it is easy to lose.</p></blockquote>',
    coverImageUrl: coverB,
    coverImageAlt: 'Security illustration',
    category: 'Security',
    tags: ['security'],
    authorName: 'Rown Team',
    canonicalUrl: null,
    seoTitle: null,
    seoDescription: null,
    status: 'PUBLISHED',
    publishedAt: iso(52 * HOUR), // scheduled: published with a future date
    createdByAdminAddress: ADMIN.address,
    updatedByAdminAddress: ADMIN.address,
    createdAt: iso(-5 * HOUR),
    updatedAt: iso(-2 * HOUR),
  },
  {
    id: randomUUID(),
    title: 'Draft: Q4 roadmap notes',
    slug: 'draft-q4-roadmap-notes',
    excerpt: null,
    content: null,
    contentHtml: '<p>Rough notes for the next quarter.</p>',
    coverImageUrl: null,
    coverImageAlt: null,
    category: null,
    tags: [],
    authorName: 'Rown Team',
    canonicalUrl: null,
    seoTitle: null,
    seoDescription: null,
    status: 'DRAFT',
    publishedAt: null,
    createdByAdminAddress: ADMIN.address,
    updatedByAdminAddress: ADMIN.address,
    createdAt: iso(-40 * 60_000),
    updatedAt: iso(-40 * 60_000),
  },
  {
    id: randomUUID(),
    title: 'Draft: nothing written yet',
    slug: 'draft-nothing-written-yet',
    excerpt: null,
    content: null,
    contentHtml: null,
    coverImageUrl: null,
    coverImageAlt: null,
    category: null,
    tags: [],
    authorName: 'Rown Team',
    canonicalUrl: null,
    seoTitle: null,
    seoDescription: null,
    status: 'DRAFT',
    publishedAt: null,
    createdByAdminAddress: ADMIN.address,
    updatedByAdminAddress: ADMIN.address,
    createdAt: iso(-10 * 60_000),
    updatedAt: iso(-10 * 60_000),
  },
];

const comments = [
  {
    id: randomUUID(),
    postId: posts[0].id,
    displayName: 'Adaeze',
    body: 'Finally! Does this work with a Rown dollar card in Ghana from day one?',
    status: 'PENDING',
    moderatedAt: null,
    moderatedByAdminAddress: null,
    createdAt: iso(-3 * HOUR),
    updatedAt: iso(-3 * HOUR),
  },
  {
    id: randomUUID(),
    postId: posts[0].id,
    displayName: 'Anonymous',
    body: 'Buy cheap crypto here >>> http://spam.example.com <<< message me on telegram',
    status: 'PENDING',
    moderatedAt: null,
    moderatedByAdminAddress: null,
    createdAt: iso(-90 * 60_000),
    updatedAt: iso(-90 * 60_000),
  },
  {
    id: randomUUID(),
    postId: posts[1].id,
    displayName: 'Tunde',
    body: 'The guardian explanation is the clearest I have read. Thank you.',
    status: 'APPROVED',
    moderatedAt: iso(-1 * HOUR),
    moderatedByAdminAddress: ADMIN.address,
    createdAt: iso(-20 * HOUR),
    updatedAt: iso(-1 * HOUR),
  },
  {
    id: randomUUID(),
    postId: posts[1].id,
    displayName: 'Anonymous',
    body: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    status: 'REJECTED',
    moderatedAt: iso(-30 * 60_000),
    moderatedByAdminAddress: ADMIN.address,
    createdAt: iso(-4 * HOUR),
    updatedAt: iso(-30 * 60_000),
  },
];

const mediaAssets = [
  {
    id: randomUUID(),
    storageKey: 'blog/2026-10/seed-launch.svg',
    publicUrl: coverA,
    contentType: 'image/svg+xml',
    sizeBytes: 700,
    uploadedByAdminAddress: ADMIN.address,
    createdAt: iso(-28 * HOUR),
  },
  {
    id: randomUUID(),
    storageKey: 'blog/2026-10/seed-security.svg',
    publicUrl: coverB,
    contentType: 'image/svg+xml',
    sizeBytes: 690,
    uploadedByAdminAddress: ADMIN.address,
    createdAt: iso(-6 * HOUR),
  },
];

// First-use testing must not rely on seeded content existing.
if (process.env.MOCK_BLOG_EMPTY === '1') {
  posts.length = 0;
  comments.length = 0;
  mediaAssets.length = 0;
  mediaStore.clear();
}

/* ------------------------------------------------------------------ */
/* HTTP plumbing                                                       */
/* ------------------------------------------------------------------ */

function send(res, status, payload, headers = {}) {
  const body = typeof payload === 'string' || Buffer.isBuffer(payload) ? payload : JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': typeof payload === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

const ok = (res, message, data, status = 200) => send(res, status, { status: true, message, data });
const fail = (res, status, message) => send(res, status, { status: false, message, error: 'Error' });

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 12 * 1024 * 1024) {
        reject(new Error('payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function jsonOf(buffer) {
  if (!buffer.length) return {};
  try {
    return JSON.parse(buffer.toString());
  } catch {
    return null;
  }
}

function paginate(items, page, limit) {
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: {
      page,
      limit,
      total: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / limit)),
      hasNextPage: start + limit < items.length,
      hasPreviousPage: page > 1,
    },
  };
}

function intParam(value, fallback, max) {
  const parsed = Number.parseInt(value ?? '', 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
}

/** Minimal multipart reader: enough for a single `file` part. */
function readMultipartFile(buffer, contentType) {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!boundary) return null;
  const delimiter = Buffer.from(`--${boundary[1] || boundary[2]}`);
  let start = buffer.indexOf(delimiter);
  if (start < 0) return null;
  start += delimiter.length;
  if (buffer.subarray(start, start + 2).toString() === '\r\n') start += 2;
  let end = buffer.indexOf(delimiter, start);
  if (end < 0) end = buffer.length;
  const part = buffer.subarray(start, end);
  const headerEnd = part.indexOf('\r\n\r\n');
  if (headerEnd < 0) return null;
  const headers = part.subarray(0, headerEnd).toString('utf8');
  let body = part.subarray(headerEnd + 4);
  if (body.subarray(-2).toString() === '\r\n') body = body.subarray(0, -2);
  return {
    name: /name="([^"]*)"/i.exec(headers)?.[1] ?? '',
    filename: /filename="([^"]*)"/i.exec(headers)?.[1] ?? '',
    type: /content-type:\s*([^\r\n;]+)/i.exec(headers)?.[1]?.trim() ?? '',
    body,
  };
}

/** The API sniffs magic bytes, so a renamed file is still caught. */
function sniffImage(bytes, declaredType = '') {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    return { ext: 'png', type: 'image/png' };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  const head = bytes.subarray(0, 6).toString('ascii');
  if (head === 'GIF87a' || head === 'GIF89a') return { ext: 'gif', type: 'image/gif' };
  if (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP')
    return { ext: 'webp', type: 'image/webp' };
  if (declaredType.startsWith('image/')) return { ext: declaredType.split('/')[1] || 'bin', type: declaredType };
  return null;
}

const uploadTimes = [];

/* ------------------------------------------------------------------ */
/* Marketing campaigns                                                 */
/*                                                                     */
/* Mirrors the 12 admin endpoints from the backend marketing module   */
/* (PR #170): overview, list, detail, recipients, immediate send,      */
/* drafts, publish, schedule, unschedule, duplicate and email          */
/* templates. In-memory only; restarting resets everything.            */
/* ------------------------------------------------------------------ */

const CAMPAIGN_ACTIONS = [
  'NONE',
  'OPEN_AIRTIME_PURCHASE',
  'OPEN_DATA_PURCHASE',
  'OPEN_CRYPTO_PURCHASE',
  'OPEN_CRYPTO_DEPOSIT',
  'OPEN_FIAT_DEPOSIT',
  'OPEN_CRYPTO_TRANSFER',
  'OPEN_FIAT_TRANSFER',
  'OPEN_ROWN_TRANSFER',
  'OPEN_REFERRALS',
];
const CAMPAIGN_CHANNELS = ['IN_APP', 'PUSH', 'EMAIL'];
const CAMPAIGN_STATUSES = ['DRAFT', 'SCHEDULED', 'RUNNING', 'COMPLETED', 'PARTIAL'];
const CONVERSION_ACTIONS = new Set([
  'OPEN_AIRTIME_PURCHASE',
  'OPEN_DATA_PURCHASE',
  'OPEN_FIAT_TRANSFER',
  'OPEN_CRYPTO_TRANSFER',
  'OPEN_ROWN_TRANSFER',
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const TEMPLATE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,59}$/;

/** campaignId -> campaign record. */
const campaignStore = new Map();
/** campaignId -> { signature, summary } for idempotent immediate sends. */
const campaignRuns = new Map();
/** name -> { name, design, updatedAt } */
const emailTemplates = new Map();
const campaignSendTimes = [];

/** Deterministic pseudo-random in [0, 1) from a string seed. */
function seeded(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 10000) / 10000;
}

function campaignSignature(body) {
  const channels = Array.isArray(body.channels) ? [...body.channels].sort() : ['IN_APP', 'PUSH'];
  return JSON.stringify({
    title: body.title,
    body: body.body,
    channels,
    actionType: body.actionType ?? 'NONE',
    actionLabel: body.actionLabel ?? null,
    imageUrl: body.imageUrl ?? null,
    expiresAt: body.expiresAt ?? null,
    emailTemplate: body.emailTemplate
      ? {
          heading: body.emailTemplate.heading,
          footer: body.emailTemplate.footer,
          color: body.emailTemplate.color,
        }
      : null,
  });
}

function validateCampaign(body, { forDraft = false } = {}) {
  const errors = [];

  /* The request carries content only: the backend derives recipients from each
     user's notification settings, so any audience field is rejected. */
  for (const field of ['audience', 'userIds', 'recipientIds', 'emails', 'phoneNumbers', 'confirmAllUsers']) {
    if (body[field] !== undefined) {
      errors.push(`${field} is not allowed; recipients are derived from user notification settings`);
    }
  }

  if (typeof body.campaignId !== 'string' || !UUID_RE.test(body.campaignId)) {
    errors.push('campaignId must be a valid UUID');
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) errors.push('title should not be empty');
  else if (title.length > 120) errors.push('title must be shorter than or equal to 120 characters');

  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text) errors.push('body should not be empty');
  else if (text.length > 2000) errors.push('body must be shorter than or equal to 2000 characters');

  if (body.channels !== undefined) {
    if (!Array.isArray(body.channels) || body.channels.length === 0) {
      errors.push('channels must contain at least one supported channel');
    } else if (new Set(body.channels).size !== body.channels.length) {
      errors.push('channels must contain unique values');
    } else if (body.channels.some(channel => !CAMPAIGN_CHANNELS.includes(channel))) {
      errors.push('channels must be one of: IN_APP, PUSH, EMAIL');
    }
  }

  if (body.actionType !== undefined && !CAMPAIGN_ACTIONS.includes(body.actionType)) {
    errors.push('actionType must be one of the following values: ' + CAMPAIGN_ACTIONS.join(', '));
  }
  if (body.actionLabel !== undefined && body.actionLabel !== null && body.actionLabel !== '') {
    if (typeof body.actionLabel !== 'string') errors.push('actionLabel must be a string');
    else if (body.actionLabel.length > 60) errors.push('actionLabel must be shorter than or equal to 60 characters');
    else if ((body.actionType || 'NONE') === 'NONE') errors.push('actionLabel must not be provided when actionType is NONE');
  }

  if (body.imageUrl !== undefined && body.imageUrl !== null && body.imageUrl !== '') {
    if (typeof body.imageUrl !== 'string') errors.push('imageUrl must be a string');
    else if (body.imageUrl.length > 2048) errors.push('imageUrl must be shorter than or equal to 2048 characters');
    else if (!/^https:\/\//i.test(body.imageUrl)) errors.push('imageUrl must be a valid HTTPS URL');
  }

  if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== '') {
    const date = new Date(body.expiresAt);
    if (Number.isNaN(date.getTime())) errors.push('expiresAt must be a valid ISO-8601 date');
    else if (date.getTime() <= Date.now()) errors.push('expiresAt must be in the future');
    else if (date.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) errors.push('expiresAt must be within one year');
  }

  if (body.emailTemplate !== undefined && body.emailTemplate !== null) {
    const tpl = body.emailTemplate;
    if (typeof tpl !== 'object' || Array.isArray(tpl)) {
      errors.push('emailTemplate must be an object');
    } else {
      if (typeof tpl.heading !== 'string' || !tpl.heading.trim()) errors.push('emailTemplate.heading should not be empty');
      else if (tpl.heading.trim().length > 100) errors.push('emailTemplate.heading must be shorter than or equal to 100 characters');
      if (typeof tpl.footer !== 'string' || !tpl.footer.trim()) errors.push('emailTemplate.footer should not be empty');
      else if (tpl.footer.trim().length > 500) errors.push('emailTemplate.footer must be shorter than or equal to 500 characters');
      if (typeof tpl.color !== 'string' || !HEX_RE.test(tpl.color)) errors.push('emailTemplate.color must be a six-digit HEX colour');
    }
  }

  return errors;
}

function zeroAnalytics() {
  return {
    inApp: { total: 0, read: 0, unread: 0, readRate: null, opened: 0, openRate: null },
    push: { sent: 0, failed: 0, opened: null, notOpened: null, openRate: null },
    email: { sent: 0, failed: 0, opens: null, clicks: null },
    clicks: null,
    conversions: null,
    conversionRate: null,
  };
}

function syntheticAnalytics(campaign, { recipientCount, acceptedCount }) {
  if (campaign.legacy) {
    return {
      inApp: campaign.channels.includes('IN_APP')
        ? { total: Math.round(acceptedCount * 0.9), read: Math.round(acceptedCount * 0.5), unread: Math.round(acceptedCount * 0.4), readRate: 55.56, opened: 0, openRate: null }
        : null,
      push: { sent: Math.round(acceptedCount * 0.7), failed: Math.max(0, Math.round(recipientCount * 0.01)), opened: null, notOpened: null, openRate: null },
      email: { sent: Math.round(acceptedCount * 0.3), failed: Math.max(0, Math.round(recipientCount * 0.005)), opens: null, clicks: null },
      clicks: null,
      conversions: null,
      conversionRate: null,
    };
  }
  const r = key => seeded(`${campaign.id}:${key}`);
  const result = zeroAnalytics();

  if (campaign.channels.includes('IN_APP')) {
    const total = Math.max(1, Math.round(acceptedCount * (0.85 + r('in-app') * 0.1)));
    const read = Math.round(total * (0.55 + r('read') * 0.25));
    const opened = Math.round(total * (0.35 + r('open') * 0.3));
    result.inApp = {
      total,
      read,
      unread: total - read,
      readRate: total > 0 ? Number(((read / total) * 100).toFixed(2)) : null,
      opened,
      openRate: total > 0 ? Number(((opened / total) * 100).toFixed(2)) : null,
    };
  } else {
    result.inApp = null;
  }

  if (campaign.channels.includes('PUSH')) {
    const sent = Math.max(1, Math.round(recipientCount * (0.55 + r('push') * 0.2)));
    const opened = Math.round(sent * (0.2 + r('push-open') * 0.2));
    result.push = {
      sent,
      failed: Math.max(0, Math.round(recipientCount * 0.01)),
      opened,
      notOpened: sent - opened,
      openRate: sent > 0 ? Number(((opened / sent) * 100).toFixed(2)) : null,
    };
  }

  if (campaign.channels.includes('EMAIL')) {
    const sent = Math.max(1, Math.round(recipientCount * (0.4 + r('email') * 0.15)));
    result.email = {
      sent,
      failed: Math.max(0, Math.round(recipientCount * 0.005)),
      opens: Math.round(sent * (0.3 + r('email-open') * 0.2)),
      clicks: Math.round(sent * (0.05 + r('email-click') * 0.08)),
    };
  }

  const ctaSupports = CONVERSION_ACTIONS.has(campaign.content?.actionType || 'NONE');
  if (ctaSupports) {
    const clicked = Math.max(1, Math.round(recipientCount * (0.05 + r('cta') * 0.08)));
    const conversions = Math.max(0, Math.round(clicked * (0.15 + r('conv') * 0.2)));
    result.clicks = clicked;
    result.conversions = conversions;
    result.conversionRate = clicked > 0 ? Number(((conversions / clicked) * 100).toFixed(2)) : null;
  } else {
    result.clicks = Math.round(recipientCount * (0.02 + r('cta-none') * 0.03));
    result.conversions = null;
    result.conversionRate = null;
  }

  return result;
}

function materializeRecipients(campaign) {
  if (!campaign.recipients) {
    const count = Math.min(60, Math.max(0, campaign.acceptedCount));
    const created = campaign.startedAt || campaign.createdAt;
    campaign.recipients = Array.from({ length: count }, (_, index) => {
      const r = key => seeded(`${campaign.id}:recip:${index}:${key}`);
      const base = new Date(created).getTime();
      const at = offsetMinutes => (r(offsetMinutes) > 0.45 ? new Date(base + offsetMinutes * 60_000).toISOString() : null);
      const userId = `${Math.floor(r('u1') * 0xffff).toString(16).padStart(4, '0')}${index.toString(16).padStart(4, '0')}-85e7-4edf-891b-73f6245933ad`;
      return {
        id: `${campaign.id.slice(0, 8)}-${index.toString(16).padStart(4, '0')}-4914-8bad-886d266b8b20`,
        userId,
        createdAt: created,
        readAt: at(5),
        inboxOpenedAt: campaign.channels.includes('IN_APP') ? at(7) : null,
        pushOpenedAt: campaign.channels.includes('PUSH') ? at(3) : null,
        emailOpenedAt: campaign.channels.includes('EMAIL') ? at(12) : null,
        emailClickedAt: campaign.channels.includes('EMAIL') && r('ec') > 0.75 ? at(14) : null,
        ctaClickedAt: r('cta') > 0.55 ? at(9) : null,
        convertedAt: r('conv') > 0.8 ? at(16) : null,
        push: campaign.channels.includes('PUSH') ? r('push-sent') > 0.1 : null,
        email: campaign.channels.includes('EMAIL') ? r('email-sent') > 0.08 : null,
        pushFailureObserved: campaign.channels.includes('PUSH') ? r('push-fail') > 0.93 : null,
        emailFailureObserved: campaign.channels.includes('EMAIL') ? r('email-fail') > 0.95 : null,
      };
    });
  }
  return campaign.recipients;
}

function buildCampaignRecord(body, status, { legacy = false } = {}) {
  const channels = Array.isArray(body.channels) && body.channels.length
    ? CAMPAIGN_CHANNELS.filter(channel => body.channels.includes(channel))
    : ['IN_APP', 'PUSH'];
  const content = legacy
    ? null
    : {
        title: String(body.title || '').trim(),
        body: String(body.body || '').trim(),
        actionType: body.actionType ?? 'NONE',
        actionLabel: body.actionType && body.actionType !== 'NONE' ? body.actionLabel ?? null : null,
        imageUrl: body.imageUrl ?? null,
        expiresAt: body.expiresAt ?? null,
        emailTemplate: body.emailTemplate ?? null,
      };
  const now = new Date().toISOString();
  return {
    id: body.campaignId,
    content,
    legacy,
    channels,
    status,
    scheduledAt: null,
    startedAt: null,
    createdAt: now,
    updatedAt: now,
    createdByAddress: ADMIN.address,
    recipientCount: 0,
    acceptedCount: 0,
    suppressedCount: 0,
    failedCount: 0,
    analytics: zeroAnalytics(),
    recipients: null,
  };
}

function processCampaignRun(campaign, body) {
  const stored = campaignRuns.get(campaign.id);
  const signature = campaignSignature(body ?? campaign.content ?? {});
  if (stored) {
    if (stored.signature === signature) return { summary: stored.summary, repeated: true };
    return { conflict: 'Campaign already exists with different content' };
  }

  const recipientCount = Number(process.env.MOCK_CAMPAIGN_RECIPIENTS || 12840);
  const suppressedCount = Math.round(recipientCount * 0.07);
  const failedCount = process.env.MOCK_CAMPAIGN_PARTIAL === '1' ? Math.ceil(recipientCount * 0.02) : 0;
  const acceptedCount = Math.max(0, recipientCount - suppressedCount - failedCount);
  const summary = {
    campaignId: campaign.id,
    recipientCount,
    acceptedCount,
    suppressedCount,
    failedCount,
    partial: failedCount > 0,
  };
  campaignRuns.set(campaign.id, { signature, summary });

  const now = new Date().toISOString();
  campaign.status = summary.partial ? 'PARTIAL' : 'COMPLETED';
  campaign.startedAt = campaign.startedAt || now;
  campaign.updatedAt = now;
  campaign.recipientCount = recipientCount;
  campaign.acceptedCount = acceptedCount;
  campaign.suppressedCount = suppressedCount;
  campaign.failedCount = failedCount;
  campaign.analytics = syntheticAnalytics(campaign, { recipientCount, acceptedCount });
  campaign.recipients = null;
  return { summary, repeated: false };
}

function publicCampaign(campaign) {
  const { recipients, ...rest } = campaign;
  return rest;
}

/* Seed a representative mix so the dashboards are explorable without sending. */
(function seedCampaigns() {
  const now = Date.now();
  const HOUR_MS = 3_600_000;
  const seed = (offsetHours, status, overrides) => {
    const id = randomUUID();
    const createdAt = new Date(now + offsetHours * HOUR_MS).toISOString();
    const base = buildCampaignRecord(
      {
        campaignId: id,
        title: overrides.title,
        body: overrides.body,
        channels: overrides.channels ?? ['IN_APP', 'PUSH'],
        actionType: overrides.actionType ?? 'OPEN_AIRTIME_PURCHASE',
        actionLabel: overrides.actionLabel ?? 'Buy Airtime',
        imageUrl: overrides.imageUrl ?? null,
        expiresAt: overrides.expiresAt ?? null,
        emailTemplate: overrides.emailTemplate ?? null,
      },
      status,
      { legacy: Boolean(overrides.legacy) },
    );
    base.createdAt = createdAt;
    base.updatedAt = new Date(now + (offsetHours + 1) * HOUR_MS).toISOString();
    base.createdByAddress = ADMIN.address;
    base.legacy = Boolean(overrides.legacy);
    if (status === 'DRAFT' || status === 'SCHEDULED') {
      if (status === 'SCHEDULED') base.scheduledAt = new Date(now + 48 * HOUR_MS).toISOString();
    } else {
      const recipientCount = Number(process.env.MOCK_CAMPAIGN_RECIPIENTS || 12840);
      const suppressedCount = Math.round(recipientCount * 0.07);
      const failedCount = status === 'PARTIAL' ? Math.ceil(recipientCount * 0.02) : 0;
      const acceptedCount = Math.max(0, recipientCount - suppressedCount - failedCount);
      base.recipientCount = recipientCount;
      base.acceptedCount = acceptedCount;
      base.suppressedCount = suppressedCount;
      base.failedCount = failedCount;
      base.startedAt = new Date(new Date(createdAt).getTime() + 120_000).toISOString();
      base.analytics = syntheticAnalytics(base, { recipientCount, acceptedCount });
      if (overrides.legacy) {
        base.content = null;
        base.channels = ['IN_APP', 'PUSH'];
      }
      campaignRuns.set(id, {
        signature: campaignSignature(base.content ?? {}),
        summary: { campaignId: id, recipientCount, acceptedCount, suppressedCount, failedCount, partial: failedCount > 0 },
      });
    }
    campaignStore.set(id, base);
  };

  seed(-26 * 24, 'COMPLETED', {
    title: 'Christmas Airtime Cashback',
    body: 'Buy airtime and enjoy instant cashback.',
  });
  seed(-14 * 24, 'COMPLETED', {
    title: "What's New at Rown",
    body: 'Discover the latest updates available on Rown.',
    channels: ['EMAIL'],
    actionType: 'NONE',
    emailTemplate: { heading: "What's New at Rown", footer: 'Thank you for being part of Rown.', color: '#246BFD' },
  });
  seed(-7 * 24, 'PARTIAL', {
    title: 'Weekend Data Offer',
    body: 'Enjoy cashback when you purchase data this weekend.',
    channels: ['PUSH'],
    actionType: 'OPEN_DATA_PURCHASE',
    actionLabel: 'Buy Data',
  });
  seed(-2 * 24, 'COMPLETED', {
    title: 'Invite Friends and Earn',
    body: 'Share Rown with friends and earn rewards.',
    channels: ['IN_APP', 'PUSH', 'EMAIL'],
    actionType: 'OPEN_REFERRALS',
    actionLabel: 'Invite Friends',
    emailTemplate: { heading: 'Enjoy More with Rown', footer: 'Thank you for choosing Rown.', color: '#125937' },
  });
  seed(-5, 'RUNNING', {
    title: 'Exclusive Cashback Offer',
    body: 'Purchase airtime and enjoy instant cashback.',
    channels: ['IN_APP', 'PUSH'],
    actionType: 'OPEN_AIRTIME_PURCHASE',
    actionLabel: 'Buy Airtime',
  });
  seed(-3, 'SCHEDULED', {
    title: 'New Year Bonus',
    body: 'Start the new year with a bonus on your first top-up.',
    channels: ['IN_APP', 'PUSH'],
    actionType: 'OPEN_AIRTIME_PURCHASE',
    actionLabel: 'Buy Airtime',
  });
  seed(-1, 'DRAFT', {
    title: 'Draft: January Referrals Push',
    body: 'Draft copy for the January referrals promotion.',
    channels: ['IN_APP'],
    actionType: 'OPEN_REFERRALS',
    actionLabel: 'Invite Friends',
  });
  seed(-40 * 24, 'COMPLETED', {
    title: 'Legacy launch announcement',
    body: 'Historical campaign',
    legacy: true,
  });
})();

/* Seed email templates. */
(function seedTemplates() {
  const now = new Date().toISOString();
  emailTemplates.set('Cashback Promotion', {
    name: 'Cashback Promotion',
    design: { heading: 'Enjoy More with Rown', footer: 'Thank you for choosing Rown.', color: '#125937' },
    updatedAt: now,
  });
  emailTemplates.set('Product Announcement', {
    name: 'Product Announcement',
    design: { heading: "What's New at Rown", footer: 'The Rown Team', color: '#246BFD' },
    updatedAt: now,
  });
})();

/* ------------------------------------------------------------------ */
/* Validation (the same rules, and the same message shapes)            */
/* ------------------------------------------------------------------ */

function normalizePostInput(body, { partial = false } = {}) {
  const errors = [];
  const out = {};

  const text = (value, max, field) => {
    if (value === undefined || value === null) return null;
    if (typeof value !== 'string') {
      errors.push(`${field} must be a string`);
      return null;
    }
    const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
    if (clean.length > max) errors.push(`${field} must be shorter than or equal to ${max} characters`);
    return clean || null;
  };

  if (!partial || body.title !== undefined) {
    const title = text(body.title, 200, 'title');
    if (!title && !partial) errors.push('title should not be empty');
    if (title) out.title = title;
  }
  if (body.slug !== undefined) {
    const slug = text(body.slug, 180, 'slug');
    if (slug && !/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(slug)) {
      errors.push('slug may contain only letters, numbers, and hyphens');
    } else if (slug) {
      out.slug = slug;
    }
  }
  for (const [field, max] of [
    ['excerpt', 500],
    ['coverImageAlt', 250],
    ['category', 80],
    ['authorName', 120],
    ['seoTitle', 200],
    ['seoDescription', 320],
  ]) {
    if (body[field] !== undefined) out[field] = text(body[field], max, field);
  }
  for (const field of ['coverImageUrl', 'canonicalUrl']) {
    if (body[field] === undefined) continue;
    const value = text(body[field], 2048, field);
    if (value && !value.startsWith('/') && !/^https:\/\//i.test(value)) {
      errors.push(`${field} must be a valid HTTPS URL`);
      continue;
    }
    out[field] = value;
  }
  if (body.content !== undefined) out.content = body.content && typeof body.content === 'object' ? body.content : null;
  if (body.contentHtml !== undefined) out.contentHtml = typeof body.contentHtml === 'string' ? body.contentHtml : null;
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags)) errors.push('tags must be an array');
    else if (body.tags.length > 20) errors.push('tags must contain no more than 20 elements');
    else out.tags = [...new Set(body.tags.map(tag => String(tag).trim().toLowerCase()).filter(Boolean))];
  }
  return { out, errors };
}

/** The publish guard: is there anything a reader would actually see? */
function hasContent(post) {
  if (post.contentHtml && post.contentHtml.trim()) return true;
  const walk = node => {
    if (Array.isArray(node)) return node.some(walk);
    if (!node || typeof node !== 'object') return false;
    if (typeof node.text === 'string' && node.text.trim()) return true;
    if (typeof node.html === 'string' && node.html.trim()) return true;
    return walk(node.content) || walk(node.children);
  };
  return walk(post.content);
}

function uniqueSlug(base, ignoreId) {
  const safe = String(base).slice(0, 180).replace(/-+$/g, '') || 'post';
  let candidate = safe;
  let suffix = 2;
  while (posts.some(post => post.slug === candidate && post.id !== ignoreId)) {
    const part = `-${suffix++}`;
    candidate = `${safe.slice(0, 180 - part.length)}${part}`;
  }
  return candidate;
}

function withPostMeta(comment) {
  const post = posts.find(item => item.id === comment.postId);
  return post ? { ...comment, post: { id: post.id, title: post.title, slug: post.slug } } : comment;
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    });
    res.end();
    return;
  }

  try {
    /* Serve uploaded (and seeded) images back to the browser. */
    if (path.startsWith('/mock-media/')) {
      const key = decodeURIComponent(path.slice('/mock-media/'.length));
      const stored = mediaStore.get(key);
      if (!stored) return send(res, 404, 'not found');
      return send(res, 200, stored.body, { 'Content-Type': stored.contentType, 'Cache-Control': 'public, max-age=60' });
    }

    /* ---- auth ---- */
    if (path === '/admin/auth/nonce' && method === 'POST') {
      const body = jsonOf(await readBody(req)) || {};
      return ok(res, 'Sign this message to continue', {
        message: `Sign in to the Rown admin console as ${body.address || 'an operator'}.\n\nNonce: ${randomUUID()}`,
      });
    }
    if (path === '/admin/auth/verify' && method === 'POST') {
      await readBody(req);
      const token = Buffer.from(JSON.stringify({ ...ADMIN, iat: Date.now() })).toString('base64url');
      return ok(res, 'Signed in', { accessToken: `mock.${token}`, refreshToken: `mock-refresh.${token}`, admin: ADMIN });
    }
    if (path === '/admin/auth/me') return ok(res, 'Operator profile', ADMIN);
    if (path === '/admin/auth/refresh' && method === 'POST') {
      const token = Buffer.from(JSON.stringify({ ...ADMIN, iat: Date.now() })).toString('base64url');
      return ok(res, 'Session refreshed', { accessToken: `mock.${token}`, refreshToken: `mock-refresh.${token}` });
    }
    if (path === '/admin/auth/logout' && method === 'POST') return ok(res, 'Signed out', { ok: true });

    const needsMockAuth = path.startsWith('/admin/blog') || path.startsWith('/admin/notifications');
    if (needsMockAuth && !(req.headers.authorization || '').startsWith('Bearer mock.')) {
      return fail(res, 401, 'Missing or invalid admin token');
    }

    /* ---- posts ---- */
    if (path === '/admin/blog/posts' && method === 'GET') {
      const status = url.searchParams.get('status');
      const search = (url.searchParams.get('search') || '').trim().toLowerCase();
      let items = [...posts].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      if (status === 'DRAFT' || status === 'PUBLISHED') items = items.filter(post => post.status === status);
      if (search) {
        items = items.filter(post => `${post.title} ${post.slug} ${post.excerpt ?? ''}`.toLowerCase().includes(search));
      }
      return ok(
        res,
        'Blog posts retrieved',
        paginate(
          items,
          intParam(url.searchParams.get('page'), 1, 100_000),
          intParam(url.searchParams.get('limit'), 20, 100),
        ),
      );
    }

    if (path === '/admin/blog/posts' && method === 'POST') {
      const body = jsonOf(await readBody(req));
      if (body === null) return fail(res, 400, ['Body must be valid JSON']);
      const { out, errors } = normalizePostInput(body);
      if (errors.length) return fail(res, 400, errors);

      /* An explicit slug must be unique; a generated one gets a suffix. */
      let slug;
      if (out.slug) {
        if (posts.some(item => item.slug === out.slug)) {
          return fail(res, 409, 'A blog post with this slug already exists');
        }
        slug = out.slug;
      } else {
        slug = uniqueSlug(slugify(out.title || `post-${randomUUID().slice(0, 8)}`));
      }

      const post = {
        id: randomUUID(),
        title: out.title,
        slug,
        excerpt: out.excerpt ?? null,
        content: out.content ?? null,
        contentHtml: out.contentHtml ?? null,
        coverImageUrl: out.coverImageUrl ?? null,
        coverImageAlt: out.coverImageAlt ?? null,
        category: out.category ?? null,
        tags: out.tags ?? [],
        authorName: out.authorName || ADMIN.label || 'Rown Team',
        canonicalUrl: out.canonicalUrl ?? null,
        seoTitle: out.seoTitle ?? null,
        seoDescription: out.seoDescription ?? null,
        status: 'DRAFT',
        publishedAt: null,
        createdByAdminAddress: ADMIN.address,
        updatedByAdminAddress: ADMIN.address,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      posts.unshift(post);
      return ok(res, 'Blog draft created', post, 201);
    }

    const postMatch = /^\/admin\/blog\/posts\/([^/]+)(\/publish|\/draft)?$/.exec(path);
    if (postMatch) {
      const id = postMatch[1];
      const action = postMatch[2];
      const post = posts.find(item => item.id === id);
      if (!post) return fail(res, 404, 'Blog post not found');

      if (!action && method === 'GET') return ok(res, 'Blog post retrieved', post);

      if (!action && method === 'PATCH') {
        const body = jsonOf(await readBody(req));
        if (body === null) return fail(res, 400, ['Body must be valid JSON']);
        if (!Object.keys(body).length) return fail(res, 400, ['Provide at least one field to update']);
        const { out, errors } = normalizePostInput(body, { partial: true });
        if (errors.length) return fail(res, 400, errors);
        if (out.slug && out.slug !== post.slug && posts.some(other => other.slug === out.slug && other.id !== post.id)) {
          return fail(res, 409, 'A blog post with this slug already exists');
        }
        Object.assign(post, out, { updatedByAdminAddress: ADMIN.address, updatedAt: new Date().toISOString() });
        return ok(res, 'Blog post updated', post);
      }

      if (action === '/publish' && method === 'POST') {
        if (!hasContent(post)) return fail(res, 400, 'Add rich text or HTML content before publishing this post');
        const body = jsonOf(await readBody(req)) ?? {};
        if (body.publishAt && Number.isNaN(new Date(body.publishAt).getTime())) {
          return fail(res, 400, ['publishAt must be a valid ISO-8601 date']);
        }
        post.status = 'PUBLISHED';
        post.publishedAt = body.publishAt ? new Date(body.publishAt).toISOString() : new Date().toISOString();
        post.updatedByAdminAddress = ADMIN.address;
        post.updatedAt = new Date().toISOString();
        return ok(res, 'Blog post published', post);
      }

      if (action === '/draft' && method === 'POST') {
        post.status = 'DRAFT';
        post.publishedAt = null;
        post.updatedByAdminAddress = ADMIN.address;
        post.updatedAt = new Date().toISOString();
        return ok(res, 'Blog post moved to draft', post);
      }

      if (!action && method === 'DELETE') {
        posts.splice(posts.findIndex(item => item.id === id), 1);
        for (let i = comments.length - 1; i >= 0; i -= 1) if (comments[i].postId === id) comments.splice(i, 1);
        return ok(res, 'Blog post deleted', { id, slug: post.slug });
      }
    }

    /* ---- media ---- */
    if (path === '/admin/blog/media' && method === 'GET') {
      return ok(
        res,
        'Blog media retrieved',
        paginate(
          [...mediaAssets].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
          intParam(url.searchParams.get('page'), 1, 100_000),
          intParam(url.searchParams.get('limit'), 20, 100),
        ),
      );
    }

    if (path === '/admin/blog/media' && method === 'POST') {
      if (!MEDIA_ENABLED) {
        return fail(res, 503, 'Blog image uploads are not configured. Set the BLOG_MEDIA_* storage settings.');
      }
      const file = readMultipartFile(await readBody(req), req.headers['content-type'] || '');
      if (!file || file.name !== 'file' || !file.body.length) {
        return fail(res, 400, ['Upload a JPEG, PNG, GIF, or WebP image in the file field']);
      }
      if (file.body.length > 5 * 1024 * 1024) return fail(res, 400, ['Image must be 5 MB or smaller']);

      const kind = sniffImage(file.body, file.type);
      if (!kind) return fail(res, 400, ['Only valid JPEG, PNG, GIF, and WebP images can be uploaded']);

      uploadTimes.push(Date.now());
      while (uploadTimes.length && uploadTimes[0] < Date.now() - 60_000) uploadTimes.shift();
      if (uploadTimes.length > 15) return fail(res, 429, 'Too many uploads. Please wait a minute and try again.');

      const key = `blog/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${kind.ext}`;
      mediaStore.set(key, { body: file.body, contentType: kind.type });
      const asset = {
        id: randomUUID(),
        storageKey: key,
        publicUrl: `${MEDIA_BASE}/${key}`,
        contentType: kind.type,
        sizeBytes: file.body.length,
        uploadedByAdminAddress: ADMIN.address,
        createdAt: new Date().toISOString(),
      };
      mediaAssets.unshift(asset);
      return ok(res, 'Blog image uploaded', asset, 201);
    }

    /* ---- comments ---- */
    if (path === '/admin/blog/comments' && method === 'GET') {
      const status = url.searchParams.get('status');
      let items = [...comments]
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .map(withPostMeta);
      if (status) items = items.filter(comment => comment.status === status);
      return ok(
        res,
        'Blog comments retrieved',
        paginate(
          items,
          intParam(url.searchParams.get('page'), 1, 100_000),
          intParam(url.searchParams.get('limit'), 20, 100),
        ),
      );
    }

    const commentMatch = /^\/admin\/blog\/comments\/([^/]+)$/.exec(path);
    if (commentMatch) {
      const comment = comments.find(item => item.id === commentMatch[1]);
      if (!comment) return fail(res, 404, 'Blog comment not found');

      if (method === 'PATCH') {
        const body = jsonOf(await readBody(req)) ?? {};
        if (!['PENDING', 'APPROVED', 'REJECTED'].includes(body.status)) {
          return fail(res, 400, ['status must be one of the following values: PENDING, APPROVED, REJECTED']);
        }
        comment.status = body.status;
        comment.moderatedAt = body.status === 'PENDING' ? null : new Date().toISOString();
        comment.moderatedByAdminAddress = body.status === 'PENDING' ? null : ADMIN.address;
        comment.updatedAt = new Date().toISOString();
        return ok(res, 'Blog comment moderated', withPostMeta(comment));
      }
      if (method === 'DELETE') {
        comments.splice(comments.findIndex(item => item.id === comment.id), 1);
        return ok(res, 'Blog comment deleted', { id: comment.id });
      }
    }

    /* ---- marketing campaigns ---- */
    if (path.startsWith('/admin/notifications/')) {
      if (process.env.MOCK_ADMIN_ROLE === 'ANALYST') {
        return fail(res, 403, 'Only ADMIN and SUPER_ADMIN roles can manage marketing campaigns');
      }

      /* Immediate send and draft save */
      if (path === '/admin/notifications/campaigns' && method === 'POST') {
        const body = jsonOf(await readBody(req));
        if (body === null) return fail(res, 400, ['Body must be valid JSON']);
        const errors = validateCampaign(body);
        if (errors.length) return fail(res, 400, errors);

        campaignSendTimes.push(Date.now());
        while (campaignSendTimes.length && campaignSendTimes[0] < Date.now() - 60_000) campaignSendTimes.shift();
        if (campaignSendTimes.length > 5) {
          return fail(res, 429, 'Too many campaign requests. Please wait a minute and try again.');
        }

        const existing = campaignStore.get(body.campaignId);
        if (existing && existing.status === 'DRAFT') {
          return fail(res, 409, 'Campaign already exists as a draft; publish or replace the draft instead');
        }
        if (existing) {
          const result = processCampaignRun(existing, body);
          if (result.conflict) return fail(res, 409, result.conflict);
          return ok(res, 'Campaign processed', result.summary);
        }

        const campaign = buildCampaignRecord(body, 'RUNNING');
        campaignStore.set(campaign.id, campaign);
        const result = processCampaignRun(campaign, body);
        if (result.conflict) return fail(res, 409, result.conflict);
        return ok(
          res,
          result.summary.partial
            ? 'Campaign partially processed; retry with the same campaignId and payload'
            : 'Campaign processed',
          result.summary,
        );
      }

      if (path === '/admin/notifications/campaigns/drafts' && method === 'POST') {
        const body = jsonOf(await readBody(req));
        if (body === null) return fail(res, 400, ['Body must be valid JSON']);
        const errors = validateCampaign(body, { forDraft: true });
        if (errors.length) return fail(res, 400, errors);

        const existing = campaignStore.get(body.campaignId);
        if (existing && existing.status !== 'DRAFT') {
          return fail(res, 409, 'A non-draft campaign cannot be overwritten');
        }
        if (existing) {
          const channels = Array.isArray(body.channels) && body.channels.length
            ? CAMPAIGN_CHANNELS.filter(channel => body.channels.includes(channel))
            : existing.channels;
          existing.content = {
            title: String(body.title).trim(),
            body: String(body.body).trim(),
            actionType: body.actionType ?? 'NONE',
            actionLabel: body.actionType && body.actionType !== 'NONE' ? body.actionLabel ?? null : null,
            imageUrl: body.imageUrl ?? null,
            expiresAt: body.expiresAt ?? null,
            emailTemplate: body.emailTemplate ?? null,
          };
          existing.channels = channels;
          existing.updatedAt = new Date().toISOString();
        } else {
          const campaign = buildCampaignRecord(body, 'DRAFT');
          campaign.createdAt = new Date().toISOString();
          campaign.updatedAt = campaign.createdAt;
          campaignStore.set(campaign.id, campaign);
        }
        return send(res, 201, { status: true, campaignId: body.campaignId });
      }

      if (path === '/admin/notifications/campaigns/overview' && method === 'GET') {
        const filters = parseCampaignFilters(url.searchParams);
        const matching = filterCampaigns(filters);
        const counts = CAMPAIGN_STATUSES.map(status => ({
          status,
          _count: matching.filter(campaign => campaign.status === status).length,
        }));
        const processed = matching.filter(campaign => ['RUNNING', 'COMPLETED', 'PARTIAL'].includes(campaign.status));
        const totals = {
          recipientCount: processed.reduce((sum, c) => sum + c.recipientCount, 0),
          acceptedCount: processed.reduce((sum, c) => sum + c.acceptedCount, 0),
          suppressedCount: processed.reduce((sum, c) => sum + c.suppressedCount, 0),
          failedCount: processed.reduce((sum, c) => sum + c.failedCount, 0),
        };
        return send(res, 200, {
          status: true,
          data: { counts, totals, analytics: aggregateAnalytics(processed) },
        });
      }

      if (path === '/admin/notifications/campaigns' && method === 'GET') {
        const filters = parseCampaignFilters(url.searchParams);
        const limit = intParam(url.searchParams.get('limit'), 20, 50);
        const page = intParam(url.searchParams.get('page'), 1, 100_000);
        const matching = filterCampaigns(filters).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        const start = (page - 1) * limit;
        return send(res, 200, {
          status: true,
          page,
          limit,
          total: matching.length,
          data: matching.slice(start, start + limit).map(publicCampaign),
        });
      }

      const recipientMatch = /^\/admin\/notifications\/campaigns\/([^/]+)\/recipients$/.exec(path);
      if (recipientMatch && method === 'GET') {
        const campaign = campaignStore.get(recipientMatch[1]);
        if (!campaign) return fail(res, 404, 'Campaign not found');
        const page = intParam(url.searchParams.get('page'), 1, 100_000);
        const limit = intParam(url.searchParams.get('limit'), 20, 100);
        const userId = (url.searchParams.get('userId') || '').trim();
        const all = materializeRecipients(campaign).filter(r => (userId ? r.userId === userId : true));
        const start = (page - 1) * limit;
        return send(res, 200, {
          status: true,
          legacy: campaign.legacy,
          page,
          limit,
          data: all.slice(start, start + limit),
        });
      }

      const actionMatch = /^\/admin\/notifications\/campaigns\/([^/]+)\/(publish|schedule|unschedule|duplicate)$/.exec(path);
      if (actionMatch && method === 'POST') {
        const campaign = campaignStore.get(actionMatch[1]);
        if (!campaign) return fail(res, 404, 'Campaign not found');
        const action = actionMatch[2];

        if (action === 'publish') {
          if (campaign.status !== 'DRAFT') return fail(res, 409, 'Only draft campaigns can be published');
          campaignSendTimes.push(Date.now());
          while (campaignSendTimes.length && campaignSendTimes[0] < Date.now() - 60_000) campaignSendTimes.shift();
          if (campaignSendTimes.length > 5) {
            return fail(res, 429, 'Too many campaign requests. Please wait a minute and try again.');
          }
          campaign.status = 'RUNNING';
          const result = processCampaignRun(campaign, campaign.content);
          if (result.conflict) return fail(res, 409, result.conflict);
          return send(res, 201, result.summary);
        }

        if (action === 'schedule') {
          const body = jsonOf(await readBody(req));
          if (body === null) return fail(res, 400, ['Body must be valid JSON']);
          if (campaign.status !== 'DRAFT') return fail(res, 409, 'Only draft campaigns can be scheduled');
          const when = typeof body.scheduledAt === 'string' ? new Date(body.scheduledAt) : null;
          if (!body.scheduledAt || !when || Number.isNaN(when.getTime())) {
            return fail(res, 400, ['scheduledAt must be a valid ISO-8601 date with a timezone']);
          }
          if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(body.scheduledAt)) {
            return fail(res, 400, ['scheduledAt must contain Z or a timezone offset']);
          }
          if (when.getTime() <= Date.now()) return fail(res, 400, ['scheduledAt must be in the future']);
          const expiresAt = campaign.content?.expiresAt ? new Date(campaign.content.expiresAt) : null;
          if (expiresAt && expiresAt.getTime() <= when.getTime()) {
            return fail(res, 400, ['Campaign expiry must be after the scheduled time']);
          }
          if (when.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) {
            return fail(res, 400, ['scheduledAt must be within one year']);
          }
          campaign.status = 'SCHEDULED';
          campaign.scheduledAt = when.toISOString();
          campaign.updatedAt = new Date().toISOString();
          return send(res, 201, { status: true });
        }

        if (action === 'unschedule') {
          if (campaign.status !== 'SCHEDULED') return fail(res, 409, 'Only scheduled campaigns can be unscheduled');
          campaign.status = 'DRAFT';
          campaign.scheduledAt = null;
          campaign.updatedAt = new Date().toISOString();
          return send(res, 201, { status: true });
        }

        if (action === 'duplicate') {
          if (!campaign.content) return fail(res, 409, 'Legacy campaign has no recoverable content to duplicate');
          const newId = randomUUID();
          const now = new Date().toISOString();
          const duplicate = {
            ...campaign,
            id: newId,
            content: {
              ...campaign.content,
              expiresAt: null,
            },
            status: 'DRAFT',
            scheduledAt: null,
            startedAt: null,
            createdAt: now,
            updatedAt: now,
            createdByAddress: ADMIN.address,
            recipientCount: 0,
            acceptedCount: 0,
            suppressedCount: 0,
            failedCount: 0,
            analytics: zeroAnalytics(),
            recipients: null,
          };
          campaignStore.set(newId, duplicate);
          return send(res, 201, { status: true, campaignId: newId });
        }
      }

      const detailMatch = /^\/admin\/notifications\/campaigns\/([^/]+)$/.exec(path);
      if (detailMatch && method === 'GET') {
        const campaign = campaignStore.get(detailMatch[1]);
        if (!campaign) return fail(res, 404, 'Campaign not found');
        return send(res, 200, { status: true, data: publicCampaign(campaign) });
      }

      /* ---- email templates ---- */
      if (path === '/admin/notifications/email-templates' && method === 'GET') {
        const list = [...emailTemplates.values()].sort((a, b) => a.name.localeCompare(b.name));
        return send(res, 200, list);
      }

      if (path === '/admin/notifications/email-templates' && method === 'POST') {
        const body = jsonOf(await readBody(req));
        if (body === null) return fail(res, 400, ['Body must be valid JSON']);
        const errors = [];
        if (typeof body.name !== 'string' || !TEMPLATE_NAME_RE.test(body.name.trim())) {
          errors.push('name must be 1–60 letters, numbers, spaces, underscores or hyphens, starting with a letter or number');
        }
        if (typeof body.heading !== 'string' || !body.heading.trim()) errors.push('heading should not be empty');
        else if (body.heading.trim().length > 100) errors.push('heading must be shorter than or equal to 100 characters');
        if (typeof body.footer !== 'string' || !body.footer.trim()) errors.push('footer should not be empty');
        else if (body.footer.trim().length > 500) errors.push('footer must be shorter than or equal to 500 characters');
        if (typeof body.color !== 'string' || !HEX_RE.test(body.color)) errors.push('color must be a six-digit HEX colour');
        if (errors.length) return fail(res, 400, errors);

        const template = {
          name: body.name.trim(),
          design: { heading: body.heading.trim(), footer: body.footer.trim(), color: body.color },
          updatedAt: new Date().toISOString(),
        };
        emailTemplates.set(template.name, template);
        return send(res, 201, template);
      }

      return fail(res, 404, `No mock handler for ${method} ${path}`);
    }

    function parseCampaignFilters(searchParams) {
      const filters = {};
      const q = (searchParams.get('q') || '').trim();
      if (q) filters.q = q.slice(0, 150);
      const status = (searchParams.get('status') || '').trim();
      if (CAMPAIGN_STATUSES.includes(status)) filters.status = status;
      const channel = (searchParams.get('channel') || '').trim();
      if (CAMPAIGN_CHANNELS.includes(channel)) filters.channel = channel;
      const from = (searchParams.get('from') || '').trim();
      const to = (searchParams.get('to') || '').trim();
      if (from) filters.from = new Date(from).getTime();
      if (to) filters.to = new Date(to).getTime();
      return filters;
    }

    function filterCampaigns(filters) {
      return [...campaignStore.values()].filter(campaign => {
        if (filters.status && campaign.status !== filters.status) return false;
        if (filters.channel && !campaign.channels.includes(filters.channel)) return false;
        if (filters.q) {
          const haystack = `${campaign.content?.title || ''} ${campaign.content?.body || ''}`.toLowerCase();
          if (!haystack.includes(filters.q.toLowerCase())) return false;
        }
        const created = new Date(campaign.createdAt).getTime();
        if (filters.from !== undefined && Number.isFinite(filters.from) && created < filters.from) return false;
        if (filters.to !== undefined && Number.isFinite(filters.to) && created >= filters.to) return false;
        return true;
      });
    }

    function aggregateAnalytics(campaigns) {
      const totals = {
        inAppTotal: 0,
        inAppRead: 0,
        inAppOpened: 0,
        inAppTracked: false,
        pushSent: 0,
        pushFailed: 0,
        pushOpened: 0,
        pushNotOpened: 0,
        pushTracked: false,
        emailSent: 0,
        emailFailed: 0,
        emailOpens: 0,
        emailClicks: 0,
        emailTracked: false,
        clicks: 0,
        clicksTracked: false,
        conversions: 0,
        conversionsTracked: false,
      };
      for (const campaign of campaigns) {
        const a = campaign.analytics;
        if (a?.inApp) {
          totals.inAppTotal += a.inApp.total;
          totals.inAppRead += a.inApp.read;
          totals.inAppOpened += a.inApp.opened;
          if (a.inApp.openRate != null) totals.inAppTracked = true;
        }
        if (a?.push) {
          totals.pushSent += a.push.sent;
          totals.pushFailed += a.push.failed;
          if (a.push.opened != null) {
            totals.pushOpened += a.push.opened;
            totals.pushTracked = true;
          }
          if (a.push.notOpened != null) totals.pushNotOpened += a.push.notOpened;
        }
        if (a?.email) {
          totals.emailSent += a.email.sent;
          totals.emailFailed += a.email.failed;
          if (a.email.opens != null) {
            totals.emailOpens += a.email.opens;
            totals.emailTracked = true;
          }
          if (a.email.clicks != null) totals.emailClicks += a.email.clicks;
        }
        if (a?.clicks != null) {
          totals.clicks += a.clicks;
          totals.clicksTracked = true;
        }
        if (a?.conversions != null) {
          totals.conversions += a.conversions;
          totals.conversionsTracked = true;
        }
      }
      const pct = (part, whole) => (whole > 0 ? Number(((part / whole) * 100).toFixed(2)) : null);
      return {
        inApp:
          totals.inAppTotal > 0
            ? {
                total: totals.inAppTotal,
                read: totals.inAppRead,
                unread: totals.inAppTotal - totals.inAppRead,
                readRate: pct(totals.inAppRead, totals.inAppTotal),
                opened: totals.inAppOpened,
                openRate: totals.inAppTracked ? pct(totals.inAppOpened, totals.inAppTotal) : null,
              }
            : null,
        push: {
          sent: totals.pushSent,
          failed: totals.pushFailed,
          opened: totals.pushTracked ? totals.pushOpened : null,
          notOpened: totals.pushTracked ? totals.pushNotOpened : null,
          openRate: totals.pushTracked ? pct(totals.pushOpened, totals.pushSent) : null,
        },
        email: {
          sent: totals.emailSent,
          failed: totals.emailFailed,
          opens: totals.emailSent > 0 ? (totals.emailTracked ? totals.emailOpens : null) : null,
          clicks: totals.emailSent > 0 ? (totals.emailTracked ? totals.emailClicks : null) : null,
        },
        clicks: totals.clicksTracked ? totals.clicks : null,
        conversions: totals.conversionsTracked ? totals.conversions : null,
        conversionRate:
          totals.clicksTracked && totals.conversionsTracked ? pct(totals.conversions, totals.clicks) : null,
      };
    }

    /* The analytics screens need the real backend; say so instead of 404ing. */
    if (path.startsWith('/admin/analytics') || path.startsWith('/admin/transactions')) {
      return fail(
        res,
        501,
        'The mock backend only implements auth and the blog module. Point VITE_DEV_API_PROXY at the real API for analytics.',
      );
    }

    return fail(res, 404, `No mock handler for ${method} ${path}`);
  } catch (error) {
    if (String(error?.message || '').includes('payload too large')) {
      return fail(res, 413, 'Image must be 5 MB or smaller');
    }
    return fail(res, 500, `Mock backend error: ${error?.message || error}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[mock-api] listening on http://${HOST}:${PORT}`);
  console.log(`[mock-api] media uploads ${MEDIA_ENABLED ? 'enabled' : 'DISABLED (returns 503)'}`);
  console.log(`[mock-api] seeded ${posts.length} posts, ${comments.length} comments, ${mediaAssets.length} media assets`);
});
