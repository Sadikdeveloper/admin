import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as campaignsApi from '../../api/campaigns';
import type { EmailTemplate } from '../../api/campaigns';
import { ToastProvider } from '../../components/Toast';
import { EmailTemplatesPage } from '../EmailTemplatesPage';
import { EmailTemplateEditorPage } from '../EmailTemplateEditorPage';

vi.mock('../../api/campaigns', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/campaigns')>();
  return {
    ...actual,
    getEmailTemplates: vi.fn(),
    saveEmailTemplate: vi.fn(),
  };
});

const template = (overrides: Partial<EmailTemplate> = {}): EmailTemplate => ({
  name: 'Cashback Promotion',
  design: { heading: 'Enjoy More with Rown', footer: 'Thank you for choosing Rown.', color: '#125937' },
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...overrides,
});

beforeEach(() => {
  vi.mocked(campaignsApi.getEmailTemplates).mockReset();
  vi.mocked(campaignsApi.saveEmailTemplate).mockReset();
});

describe('EmailTemplatesPage', () => {
  it('lists templates and links to the editor', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([template(), template({ name: 'Product Announcement' })]);
    const onNavigate = vi.fn();
    render(
      <ToastProvider>
        <EmailTemplatesPage onNavigate={onNavigate} />
      </ToastProvider>,
    );
    expect(await screen.findByText('Cashback Promotion')).toBeTruthy();
    expect(screen.getByText('Product Announcement')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /edit template/i })[0]);
    expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-template-editor', templateName: 'Cashback Promotion' });
  });

  it('creates a new template from the header action', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([]);
    const onNavigate = vi.fn();
    render(
      <ToastProvider>
        <EmailTemplatesPage onNavigate={onNavigate} />
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /create template/i }));
    expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-template-editor', templateName: null });
  });

  it('shows an error with retry when loading fails', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockRejectedValue(new Error('Templates unavailable'));
    render(
      <ToastProvider>
        <EmailTemplatesPage onNavigate={vi.fn()} />
      </ToastProvider>,
    );
    expect(await screen.findByText(/Templates unavailable/i)).toBeTruthy();
    expect(screen.getByText(/nothing to show because the templates could not be loaded/i)).toBeTruthy();
  });
});

describe('EmailTemplateEditorPage', () => {
  it('validates the form before saving', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([]);
    render(
      <ToastProvider>
        <EmailTemplateEditorPage templateName={null} onNavigate={vi.fn()} />
      </ToastProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /save template/i }));
    expect(await screen.findByText(/give the template a name/i)).toBeTruthy();
    expect(campaignsApi.saveEmailTemplate).not.toHaveBeenCalled();
  });

  it('saves a new template with the flat design payload', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([]);
    vi.mocked(campaignsApi.saveEmailTemplate).mockResolvedValue(template());
    const onNavigate = vi.fn();
    render(
      <ToastProvider>
        <EmailTemplateEditorPage templateName={null} onNavigate={onNavigate} />
      </ToastProvider>,
    );
    fireEvent.change(await screen.findByLabelText(/template name/i), { target: { value: 'Cashback Promotion' } });
    fireEvent.change(screen.getByLabelText(/^heading$/i), { target: { value: 'Enjoy More with Rown' } });
    fireEvent.change(screen.getByLabelText(/^footer$/i), { target: { value: 'Thank you for choosing Rown.' } });
    fireEvent.change(screen.getByLabelText(/^accent colour$/i), { target: { value: '#125937' } });
    fireEvent.click(screen.getByRole('button', { name: /save template/i }));
    await waitFor(() => expect(campaignsApi.saveEmailTemplate).toHaveBeenCalled());
    expect(vi.mocked(campaignsApi.saveEmailTemplate).mock.calls[0][0]).toEqual({
      name: 'Cashback Promotion',
      heading: 'Enjoy More with Rown',
      footer: 'Thank you for choosing Rown.',
      color: '#125937',
    });
    await waitFor(() =>
      expect(onNavigate).toHaveBeenCalledWith({ name: 'marketing-template-editor', templateName: 'Cashback Promotion' }),
    );
  });

  it('loads an existing template for editing', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([template()]);
    render(
      <ToastProvider>
        <EmailTemplateEditorPage templateName="Cashback Promotion" onNavigate={vi.fn()} />
      </ToastProvider>,
    );
    await waitFor(() =>
      expect((screen.getByLabelText(/template name/i) as HTMLInputElement).value).toBe('Cashback Promotion'),
    );
    expect((screen.getByLabelText(/^heading$/i) as HTMLInputElement).value).toBe('Enjoy More with Rown');
  });

  it('shows not-found when the template does not exist', async () => {
    vi.mocked(campaignsApi.getEmailTemplates).mockResolvedValue([]);
    render(
      <ToastProvider>
        <EmailTemplateEditorPage templateName="Missing" onNavigate={vi.fn()} />
      </ToastProvider>,
    );
    expect(await screen.findByText(/not found|could not be found|no longer exists/i)).toBeTruthy();
  });
});
