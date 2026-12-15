import { useCallback, useEffect, useState } from 'react';
import {
  Loader2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  TriangleAlert,
} from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type { EmailTemplate } from '../api/campaigns';
import { Banner } from '../components/ui';
import { InlineEmpty } from '../blog/components/common';
import { EMAIL_COLOR_PATTERN } from '../lib/campaigns';
import { formatDateTime } from '../lib/format';
import type { Route } from '../lib/routes';

function EmailTemplatePreview({ design }: { design: EmailTemplate['design'] }) {
  const color = EMAIL_COLOR_PATTERN.test(design.color) ? design.color : '#125937';
  return (
    <div className="email-mock" style={{ borderTopColor: color }}>
      <strong style={{ color }}>{design.heading || 'Email heading'}</strong>
      <p>Your campaign message appears here.</p>
      <small>{design.footer || 'Email footer'}</small>
    </div>
  );
}

export function EmailTemplatesPage({ onNavigate }: { onNavigate: (route: Route) => void }) {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'refresh') setRefreshing(true);
    setLoading(true);
    setError(null);
    try {
      const list = await campaignsApi.getEmailTemplates();
      setTemplates([...list].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      setTemplates([]);
      setError(e instanceof Error ? e.message : 'The email templates could not be loaded.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load('initial');
  }, [load]);

  return (
    <>
      <header className="content-head">
        <div>
          <p className="eyebrow">MARKETING / EMAIL TEMPLATES</p>
          <h1>Email templates</h1>
          <p className="subtle">
            Reusable email designs: a heading, footer and accent colour. Campaigns store a snapshot of the design they
            select, so editing a template never changes an existing campaign.
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            title="Refresh templates"
            aria-label="Refresh templates"
            onClick={() => void load('refresh')}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading || refreshing ? 'spin' : ''} />
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ name: 'marketing-template-editor', templateName: null })}
          >
            <Plus size={15} />
            Create template
          </button>
        </div>
      </header>

      {error && <Banner tone="error" message={error} onDismiss={() => setError(null)} />}

      <section className="panel cms-panel">
        {loading && !templates.length ? (
          <div className="template-grid">
            {Array.from({ length: 3 }, (_, index) => (
              <div className="template-card skeleton" key={index}>
                <span className="skel-line" style={{ width: '60%' }} />
                <span className="skel-line skel-xs" style={{ width: '40%' }} />
                <div className="skel-thumb" style={{ height: 90 }} />
              </div>
            ))}
          </div>
        ) : templates.length ? (
          <div className="template-grid">
            {templates.map(template => (
              <article className="template-card" key={template.name}>
                <div className="template-card-head">
                  <div>
                    <h2>{template.name}</h2>
                    <span className="template-updated">Updated {formatDateTime(template.updatedAt)}</span>
                  </div>
                  <span className="template-color" title={`Accent colour ${template.design.color}`}>
                    <i style={{ background: EMAIL_COLOR_PATTERN.test(template.design.color) ? template.design.color : '#125937' }} />
                    {template.design.color}
                  </span>
                </div>
                <EmailTemplatePreview design={template.design} />
                <div className="template-card-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onNavigate({ name: 'marketing-template-editor', templateName: template.name })}
                  >
                    <Pencil size={14} /> Edit template
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onNavigate({ name: 'marketing-new' })}
                    title="Templates are applied inside the campaign composer"
                  >
                    <Mail size={14} /> Use in a campaign
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <InlineEmpty
            icon={<Mail size={24} />}
            message={
              error
                ? 'Nothing to show because the templates could not be loaded.'
                : 'No email templates yet — create the first reusable design.'
            }
          >
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigate({ name: 'marketing-template-editor', templateName: null })}
            >
              <Plus size={14} /> Create template
            </button>
          </InlineEmpty>
        )}
      </section>

      <p className="cms-footnote">
        <TriangleAlert size={12} />
        Template names are the unique identifier: saving with an existing name updates that template, and changing the
        name creates a separate template. There is no template deletion endpoint. Templates support structured designs
        only — no HTML or drag-and-drop layouts.
      </p>
    </>
  );
}
