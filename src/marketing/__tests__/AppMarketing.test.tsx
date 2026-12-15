import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import * as api from '../../api';

vi.mock('../../api', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api')>();
  return {
    ...actual,
    getMe: vi.fn(),
  };
});

vi.mock('../../api/blog', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/blog')>();
  return {
    ...actual,
    listPosts: vi.fn(async () => ({ items: [], pagination: { page: 1, limit: 12, total: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false } })),
    listComments: vi.fn(async () => ({ items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false } })),
    listMedia: vi.fn(async () => ({ items: [], pagination: { page: 1, limit: 24, total: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: false } })),
  };
});

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getOverview: vi.fn(async () => ({
      counts: [],
      totals: { recipientCount: 0, acceptedCount: 0, suppressedCount: 0, failedCount: 0 },
      analytics: { inApp: null, push: null, email: null, clicks: null, conversions: null, conversionRate: null },
    })),
    getCampaigns: vi.fn(async () => ({ status: true, page: 1, limit: 20, total: 0, data: [] })),
    getEmailTemplates: vi.fn(async () => []),
  };
});

import App from '../../App';

const admin = (role: string) => ({
  address: '0x1111111111111111111111111111111111111111',
  label: 'Operator',
  role,
});

function renderAt(hash: string, role: string) {
  localStorage.setItem('rown.admin.access', 'access-token');
  localStorage.setItem('rown.admin.refresh', 'refresh-token');
  window.location.hash = hash;
  vi.mocked(api.getMe).mockResolvedValue({ status: true, data: admin(role) } as never);
  return render(<App />);
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(api.getMe).mockReset();
  document.body.innerHTML = '';
  window.location.hash = '';
});

describe('App marketing role gate', () => {
  it('shows the Marketing nav for ADMIN and renders the overview', async () => {
    renderAt('#/marketing', 'ADMIN');
    expect(await screen.findByRole('heading', { name: /marketing overview/i })).toBeTruthy();
    expect(screen.getAllByText('Email Templates').length).toBeGreaterThan(0);
  });

  it('hides the Marketing nav for ANALYST and blocks direct access', async () => {
    renderAt('#/marketing', 'ANALYST');
    expect(await screen.findByText(/marketing is restricted/i)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /email templates/i })).toBeNull();
  });

  it('routes a legacy #/campaigns hash into the new composer', async () => {
    localStorage.clear();
    document.body.innerHTML = '';
    renderAt('#/campaigns', 'SUPER_ADMIN');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/create campaign/i);
  });
});
