import type { CampaignStatus } from '../api/campaigns';
import { PAGES } from '../types';
import type { Page } from '../types';

/**
 * Hash routing for the console. The analytics screens keep their original
 * single-segment hashes; the CMS adds nested ones (`#/blog/<id>/edit`) and the
 * marketing module lives under `#/marketing`.
 */
export type MarketingTab = 'overview' | 'channels' | 'recipients' | 'conversions';

export type Route =
  | { name: Page }
  | { name: 'blog' }
  | { name: 'blog-editor'; postId: string | null }
  | { name: 'blog-media' }
  | { name: 'blog-comments' }
  | { name: 'marketing-overview' }
  | { name: 'marketing-campaigns'; status: CampaignStatus | null }
  | { name: 'marketing-new' }
  | { name: 'marketing-edit'; campaignId: string }
  | { name: 'marketing-campaign'; campaignId: string; tab: MarketingTab }
  | { name: 'marketing-templates' }
  | { name: 'marketing-template-editor'; templateName: string | null };

export type RouteName = Route['name'];

export const CONTENT_ROUTES: RouteName[] = ['blog', 'blog-editor', 'blog-media', 'blog-comments'];

export const MARKETING_ROUTES: RouteName[] = [
  'marketing-overview',
  'marketing-campaigns',
  'marketing-new',
  'marketing-edit',
  'marketing-campaign',
  'marketing-templates',
  'marketing-template-editor',
];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_SLUGS: Record<string, CampaignStatus> = {
  draft: 'DRAFT',
  drafts: 'DRAFT',
  scheduled: 'SCHEDULED',
  running: 'RUNNING',
  completed: 'COMPLETED',
  partial: 'PARTIAL',
};

const STATUS_SLUG: Record<CampaignStatus, string> = {
  DRAFT: 'drafts',
  SCHEDULED: 'scheduled',
  RUNNING: 'running',
  COMPLETED: 'completed',
  PARTIAL: 'partial',
};

const MARKETING_TABS: MarketingTab[] = ['overview', 'channels', 'recipients', 'conversions'];

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    // A stray "%" in the hash should never take the console down.
    return segment;
  }
}

function parseMarketingRoute(segments: string[]): Route {
  const section = (segments[1] ?? '').toLowerCase();

  if (!section) return { name: 'marketing-overview' };

  if (section === 'new') return { name: 'marketing-new' };

  if (section === 'templates') {
    if (segments.length === 1) return { name: 'marketing-templates' };
    const second = segments[2] ?? '';
    if (second.toLowerCase() === 'new' && segments.length === 3) {
      return { name: 'marketing-template-editor', templateName: null };
    }
    if (segments.length === 4 && segments[3].toLowerCase() === 'edit' && second) {
      return { name: 'marketing-template-editor', templateName: second };
    }
    return { name: 'marketing-templates' };
  }

  if (section === 'campaigns') {
    if (segments.length === 2) return { name: 'marketing-campaigns', status: null };

    const third = segments[2] ?? '';

    if (segments.length === 3) {
      const status = STATUS_SLUGS[third.toLowerCase()];
      if (status) return { name: 'marketing-campaigns', status };
      if (UUID_PATTERN.test(third)) {
        return { name: 'marketing-campaign', campaignId: third, tab: 'overview' };
      }
      return { name: 'marketing-campaigns', status: null };
    }

    if (UUID_PATTERN.test(third) && segments.length === 4) {
      const tail = segments[3].toLowerCase();
      if (tail === 'edit') return { name: 'marketing-edit', campaignId: third };
      if ((MARKETING_TABS as string[]).includes(tail)) {
        return { name: 'marketing-campaign', campaignId: third, tab: tail as MarketingTab };
      }
    }

    return { name: 'marketing-campaigns', status: null };
  }

  return { name: 'marketing-overview' };
}

export function parseRoute(hash: string): Route {
  const raw = (hash ?? '').replace(/^#\/?/, '').trim();
  if (!raw) return { name: 'overview' };

  const path = raw.split('?')[0];
  const segments = path
    .split('/')
    .filter(Boolean)
    .map(safeDecode);

  /* Hand-typed hashes may vary in case; everything else is generated lowercase. */
  if (segments[0].toLowerCase() === 'blog') {
    if (segments.length === 1) return { name: 'blog' };
    const second = segments[1].toLowerCase();
    if (second === 'media') return { name: 'blog-media' };
    if (second === 'comments') return { name: 'blog-comments' };
    if (second === 'new') return { name: 'blog-editor', postId: null };
    if (UUID_PATTERN.test(segments[1]) && (segments.length === 2 || segments[2]?.toLowerCase() === 'edit')) {
      return { name: 'blog-editor', postId: segments[1] };
    }
    return { name: 'blog' };
  }

  if (segments[0].toLowerCase() === 'marketing') {
    return parseMarketingRoute(segments);
  }

  /* The old single-screen composer lived at #/campaigns; keep the address working. */
  if (segments[0].toLowerCase() === 'campaigns') {
    if (segments.length === 1) return { name: 'marketing-new' };
    if (segments.length === 2 && UUID_PATTERN.test(segments[1])) {
      return { name: 'marketing-campaign', campaignId: segments[1], tab: 'overview' };
    }
    return { name: 'marketing-new' };
  }

  const page = segments[0].toLowerCase() as Page;
  return (PAGES as readonly string[]).includes(page) ? { name: page } : { name: 'overview' };
}

export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'blog':
      return '#/blog';
    case 'blog-editor':
      return route.postId ? `#/blog/${route.postId}/edit` : '#/blog/new';
    case 'blog-media':
      return '#/blog/media';
    case 'blog-comments':
      return '#/blog/comments';
    case 'marketing-overview':
      return '#/marketing';
    case 'marketing-campaigns':
      return route.status ? `#/marketing/campaigns/${STATUS_SLUG[route.status]}` : '#/marketing/campaigns';
    case 'marketing-new':
      return '#/marketing/new';
    case 'marketing-edit':
      return `#/marketing/campaigns/${route.campaignId}/edit`;
    case 'marketing-campaign':
      return route.tab === 'overview'
        ? `#/marketing/campaigns/${route.campaignId}`
        : `#/marketing/campaigns/${route.campaignId}/${route.tab}`;
    case 'marketing-templates':
      return '#/marketing/templates';
    case 'marketing-template-editor':
      return route.templateName
        ? `#/marketing/templates/${encodeURIComponent(route.templateName)}/edit`
        : '#/marketing/templates/new';
    default:
      return `#/${route.name}`;
  }
}

export function routesEqual(a: Route, b: Route): boolean {
  return routeToHash(a) === routeToHash(b);
}

export function isAnalyticsRoute(route: Route): route is { name: Page } {
  return (PAGES as readonly string[]).includes(route.name);
}

export function isMarketingRoute(route: Route): boolean {
  return (MARKETING_ROUTES as string[]).includes(route.name);
}
