import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Mail, RefreshCw, Save, TriangleAlert } from 'lucide-react';
import * as campaignsApi from '../api/campaigns';
import type { EmailTemplate } from '../api/campaigns';
import { ApiError } from '../api';
import { useToast } from '../components/Toast';
import { Banner } from '../components/ui';
import { navGuard } from '../lib/nav-guard';
import {
  EMAIL_COLOR_PATTERN,
  EMAIL_FOOTER_MAX,
  EMAIL_HEADING_MAX,
  TEMPLATE_NAME_MAX,
  validateTemplateForm,
} from '../lib/campaigns';
import { formatDateTime } from '../lib/format';
import type { Route } from '../lib/routes';
import { CharCounter } from './components/common';

type TemplateErrors = Partial<Record<'templateName' | 'emailHeading' | 'emailFooter' | 'emailColor', string>>;

const FIELD_ORDER: (keyof TemplateErrors)[] = ['templateName', 'emailHeading', 'emailFooter', 'emailColor'];

export function EmailTemplateEditorPage({
  templateName,
  onNavigate,
}: {
  templateName: string | null;
  onNavigate: (route: Route) => void;
}) {
  const toast = useToast();
  const editing = Boolean(templateName);

  const [name, setName] = useState(templateName ?? '');
  const [heading, setHeading] = useState('');
  const [footer, setFooter] = useState('');
  const [color, setColor] = useState('#125937');

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [errors, setErrors] = useState<TemplateErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [baseline, setBaseline] = useState('');

  const savingRef = useRef(false);

  const snapshot = useCallback(
    (value: { name: string; heading: string; footer: string; color: string }) => JSON.stringify(value),
    [],
  );

  /* Load the library so we can populate an existing template or warn on name reuse. */
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    campaignsApi
      .getEmailTemplates()
      .then(list => {
        if (!alive) return;
        setTemplates(list);
        if (templateName) {
          const found = list.find(template => template.name.toLowerCase() === templateName.toLowerCase());
          if (!found) {
            setNotFound(true);
            return;
          }
          setName(found.name);
          setHeading(found.design.heading);
          setFooter(found.design.footer);
          setColor(EMAIL_COLOR_PATTERN.test(found.design.color) ? found.design.color : '#125937');
          setBaseline(
            snapshot({ name: found.name, heading: found.design.heading, footer: found.design.footer, color: found.design.color }),
          );
        } else {
          setBaseline(snapshot({ name: '', heading: '', footer: '', color: '#125937' }));
        }
      })
      .catch(e => {
        if (!alive) return;
        if (templateName) {
          // Still allow editing by hand if the list fails but the name is known.
          setLoadError(e instanceof Error ? e.message : 'The template could not be loaded.');
        } else {
          setLoadError(e instanceof Error ? e.message : 'The template library could not be loaded.');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [templateName, snapshot]);

  const dirty = snapshot({ name: name.trim(), heading: heading.trim(), footer: footer.trim(), color: color.trim() }) !== baseline;

  /* Guard against leaving with unsaved template edits. */
  useEffect(() => {
    if (!dirty || loading || notFound) return;
    return navGuard.register(() => 'You have unsaved changes to this email template. They have not been saved to the server.');
  }, [dirty, loading, notFound]);

  const nameMatchesExisting = useMemo(() => {
    const trimmed = name.trim().toLowerCase();
    if (!trimmed) return null;
    const match = templates.find(template => template.name.toLowerCase() === trimmed);
    if (!match) return null;
    if (templateName && match.name.toLowerCase() === templateName.toLowerCase()) return null;
    return match;
  }, [name, templates, templateName]);

  const colorValid = EMAIL_COLOR_PATTERN.test(color.trim());
  const safeSwatch = colorValid ? color.trim() : '#125937';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (savingRef.current) return;
    const found = validateTemplateForm({ name, heading, footer, color });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      const first = FIELD_ORDER.find(key => found[key]);
      if (first) {
        window.setTimeout(() => document.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus(), 0);
      }
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await campaignsApi.saveEmailTemplate({
        name: name.trim(),
        heading: heading.trim(),
        footer: footer.trim(),
        color: color.trim(),
      });
      setTemplates(current => {
        const others = current.filter(template => template.name.toLowerCase() !== saved.name.toLowerCase());
        return [...others, saved].sort((a, b) => a.name.localeCompare(b.name));
      });
      setBaseline(snapshot({ name: saved.name, heading: saved.design.heading, footer: saved.design.footer, color: saved.design.color }));
      toast.success(
        editing ? 'Template updated' : 'Template saved',
        nameMatchesExisting ? 'The existing template with this name was replaced.' : 'It is now available in the campaign composer.',
      );
      if (!editing) {
        navGuard.allowNextChange();
        onNavigate({ name: 'marketing-template-editor', templateName: saved.name });
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'The template could not be saved.';
      if (e instanceof ApiError && e.status === 400) {
        const mapped = mapTemplateErrors(e.serverMessages);
        setErrors(mapped);
        if (!Object.keys(mapped).length) setFormError(message);
      } else {
        setFormError(message);
      }
      toast.error('Template not saved', message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / EMAIL TEMPLATE</p>
            <h1>Loading template…</h1>
          </div>
        </header>
        <div className="panel editor-loading" role="status" aria-live="polite">
          <RefreshCw size={18} className="spin" />
          <span>Fetching the template library.</span>
        </div>
      </>
    );
  }

  if (notFound) {
    return (
      <>
        <header className="content-head">
          <div>
            <p className="eyebrow">MARKETING / EMAIL TEMPLATE</p>
            <h1>Template not found</h1>
            <p className="subtle">No email template has that name.</p>
          </div>
        </header>
        <div className="panel inline-empty">
          <TriangleAlert size={22} />
          <p>There is no template called “{templateName}”.</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate({ name: 'marketing-templates' })}
          >
            <ArrowLeft size={14} /> Back to templates
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="content-head editor-head">
        <div className="editor-head-text">
          <button type="button" className="back-link" onClick={() => onNavigate({ name: 'marketing-templates' })}>
            <ArrowLeft size={14} /> Email templates
          </button>
          <p className="eyebrow">MARKETING / {editing ? 'EDIT TEMPLATE' : 'CREATE TEMPLATE'}</p>
          <h1>{name.trim() || 'New email template'}</h1>
          <p className="subtle">
            A structured email design — heading, footer and accent colour — that can be copied into any campaign that
            uses email delivery.
          </p>
        </div>
      </header>

      {loadError && <Banner tone="error" message={loadError} onDismiss={() => setLoadError(null)} />}
      {formError && <Banner tone="error" message={formError} onDismiss={() => setFormError(null)} />}

      <div className="campaigns-layout">
        <section className="panel campaign-panel">
          <form onSubmit={submit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="template-name">
                Template name
              </label>
              <input
                id="template-name"
                type="text"
                value={name}
                maxLength={TEMPLATE_NAME_MAX + 10}
                onChange={event => {
                  setName(event.target.value);
                  setErrors(current => ({ ...current, templateName: undefined }));
                }}
                data-field="templateName"
                aria-invalid={Boolean(errors.templateName)}
                placeholder="Cashback Promotion"
                autoComplete="off"
              />
              <div className="field-hint-row">
                <span className="field-hint">
                  1–60 characters: letters, numbers, spaces, underscores or hyphens. The name is the unique identifier.
                </span>
                <CharCounter length={name.trim().length} max={TEMPLATE_NAME_MAX} />
              </div>
              {nameMatchesExisting && (
                <p className="inline-note inline-note-warn" role="status">
                  <TriangleAlert size={13} aria-hidden="true" />
                  <span>
                    A template named “{nameMatchesExisting.name}” already exists. Saving will update that template; its
                    last update was {formatDateTime(nameMatchesExisting.updatedAt)}.
                  </span>
                </p>
              )}
              {errors.templateName && (
                <span className="field-error" role="alert">
                  {errors.templateName}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="template-heading">
                Heading
              </label>
              <input
                id="template-heading"
                type="text"
                value={heading}
                maxLength={EMAIL_HEADING_MAX + 20}
                onChange={event => {
                  setHeading(event.target.value);
                  setErrors(current => ({ ...current, emailHeading: undefined }));
                }}
                data-field="emailHeading"
                aria-invalid={Boolean(errors.emailHeading)}
                placeholder="Enjoy More with Rown"
              />
              <div className="field-hint-row">
                <span className="field-hint">Shown at the top of the campaign email.</span>
                <CharCounter length={heading.trim().length} max={EMAIL_HEADING_MAX} />
              </div>
              {errors.emailHeading && (
                <span className="field-error" role="alert">
                  {errors.emailHeading}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="template-color">
                Accent colour
              </label>
              <div className="color-row">
                <input
                  type="color"
                  className="color-swatch"
                  value={safeSwatch}
                  onChange={event => {
                    setColor(event.target.value.toUpperCase());
                    setErrors(current => ({ ...current, emailColor: undefined }));
                  }}
                  aria-label="Pick accent colour"
                />
                <input
                  id="template-color"
                  type="text"
                  value={color}
                  maxLength={9}
                  onChange={event => {
                    setColor(event.target.value);
                    setErrors(current => ({ ...current, emailColor: undefined }));
                  }}
                  data-field="emailColor"
                  aria-invalid={Boolean(errors.emailColor)}
                  placeholder="#125937"
                />
              </div>
              <span className="field-hint">Six-digit HEX colour, for example #125937.</span>
              {errors.emailColor && (
                <span className="field-error" role="alert">
                  {errors.emailColor}
                </span>
              )}
            </div>

            <div className="field">
              <label className="field-label" htmlFor="template-footer">
                Footer
              </label>
              <textarea
                id="template-footer"
                rows={3}
                value={footer}
                maxLength={EMAIL_FOOTER_MAX + 100}
                onChange={event => {
                  setFooter(event.target.value);
                  setErrors(current => ({ ...current, emailFooter: undefined }));
                }}
                data-field="emailFooter"
                aria-invalid={Boolean(errors.emailFooter)}
                placeholder="Thank you for choosing Rown."
              />
              <div className="field-hint-row">
                <span className="field-hint">Plain text only. Shown at the bottom of every email using this template.</span>
                <CharCounter length={footer.trim().length} max={EMAIL_FOOTER_MAX} />
              </div>
              {errors.emailFooter && (
                <span className="field-error" role="alert">
                  {errors.emailFooter}
                </span>
              )}
            </div>

            <div className="campaign-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <RefreshCw size={15} className="spin" /> : <Save size={15} />}
                {saving ? 'Saving…' : 'Save template'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onNavigate({ name: 'marketing-templates' })}
                disabled={saving}
              >
                Cancel
              </button>
            </div>
            {editing && (
              <p className="campaign-retry-hint">
                Changing the template name creates a separate template — the original stays in the library. There is no
                template deletion endpoint.
              </p>
            )}
          </form>
        </section>

        <aside className="campaign-side">
          <section className="panel preview-panel" aria-label="Template preview">
            <p className="eyebrow">LIVE PREVIEW</p>
            <h2>Email preview</h2>
            <div className="email-preview-wrap">
              <div className="email-mock" style={{ borderTopColor: safeSwatch }}>
                <strong style={{ color: safeSwatch }}>{heading.trim() || 'Email heading'}</strong>
                <p>Your campaign message appears here.</p>
                <span className="email-cta" style={{ background: safeSwatch }}>
                  {heading.trim() ? 'Call to action' : 'Buy Airtime'}
                </span>
                <small>{footer.trim() || 'Email footer appears here.'}</small>
              </div>
            </div>
            <p className="preview-note">
              The preview shows the colours and copy customers see. Campaigns that use this template keep a snapshot of
              this design even after the template changes.
            </p>
          </section>

          <section className="panel summary-panel" aria-label="Template notes">
            <p className="eyebrow">EMAIL DESIGN</p>
            <h2>What the backend supports</h2>
            <ul className="delivery-list">
              <li>
                <CheckCircle2 size={14} />
                <span>Structured designs: heading, footer and accent colour.</span>
              </li>
              <li>
                <Mail size={14} />
                <span>Plain text only — no unrestricted HTML or drag-and-drop layouts.</span>
              </li>
              <li>
                <TriangleAlert size={14} />
                <span>
                  The campaign promotional image is for in-app and rich push presentation, not the email template.
                </span>
              </li>
            </ul>
            <p className="summary-note">
              The template name is the unique identifier. Saving with an existing name replaces it; changing the name
              creates a separate template. To apply a template, open a campaign and select it under Email design.
            </p>
          </section>
        </aside>
      </div>
    </>
  );
}

function mapTemplateErrors(messages: string[]): TemplateErrors {
  const errors: TemplateErrors = {};
  for (const message of messages) {
    if (/name/i.test(message)) errors.templateName = message;
    else if (/heading/i.test(message)) errors.emailHeading = message;
    else if (/footer/i.test(message)) errors.emailFooter = message;
    else if (/colou?r/i.test(message)) errors.emailColor = message;
  }
  return errors;
}
