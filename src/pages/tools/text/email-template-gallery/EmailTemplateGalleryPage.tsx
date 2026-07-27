// Email Template Gallery (text.email_template_gallery).
//
// Pre-built HTML email templates with 12 export formats. Pure client-side:
// templates are inline TS literals, conversion is plain string templating.
//
// Templates (8):
//   transactional, marketing, welcome, invoice, otp,
//   password_reset, announcement, abandoned_cart
//
// Export formats (12):
//   raw_html, mjml, handlebars, sendgrid (substitutions), postmark,
//   mailchimp, jinja2, ejs, thymeleaf, blade, plain_text, react_email

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail, Copy, Download, Eye, Code } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ─────────────────────────────────────────────────────────────────────────
// Templates — each one defines an HTML body + placeholder fields.
// Placeholders use {{var}} (Handlebars) by default and are rewritten on
// export to the chosen format's syntax.
// ─────────────────────────────────────────────────────────────────────────

interface Template {
  id: string;
  title: string;
  description: string;
  vars: { name: string; label: string; default: string }[];
  html: string;
  plain: string;
}

const TEMPLATES: Template[] = [
  {
    id: 'transactional',
    title: 'Transactional',
    description: 'Order confirmation / receipt',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Alex' },
      { name: 'order_id', label: 'Order ID', default: 'ORD-1042' },
      { name: 'total', label: 'Order total', default: '$129.00' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111">
<h2>Thanks for your order, {{name}}</h2>
<p>Your order <strong>{{order_id}}</strong> is confirmed.</p>
<p>Total: <strong>{{total}}</strong></p>
<p>We'll send another email when it ships.</p>
</body></html>`,
    plain: `Thanks for your order, {{name}}\n\nYour order {{order_id}} is confirmed.\nTotal: {{total}}\n\nWe'll send another email when it ships.`,
  },
  {
    id: 'marketing',
    title: 'Marketing',
    description: 'Product announcement',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Friend' },
      { name: 'product', label: 'Product name', default: 'New widget' },
      { name: 'cta_url', label: 'CTA URL', default: 'https://example.com' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h1>Meet {{product}}</h1>
<p>Hi {{name}}, we just launched something we think you'll love.</p>
<a href="{{cta_url}}" style="display:inline-block;background:#0ea5e9;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px">Learn more</a>
</body></html>`,
    plain: `Meet {{product}}\n\nHi {{name}}, we just launched something we think you'll love.\n\nLearn more: {{cta_url}}`,
  },
  {
    id: 'welcome',
    title: 'Welcome',
    description: 'New-user onboarding',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Sam' },
      { name: 'company', label: 'Company name', default: 'Fyxel' },
      { name: 'getting_started_url', label: 'Getting started URL', default: 'https://example.com/start' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h1>Welcome to {{company}}, {{name}} 👋</h1>
<p>We're glad you're here. Let's get you set up.</p>
<a href="{{getting_started_url}}" style="color:#0ea5e9">Get started →</a>
</body></html>`,
    plain: `Welcome to {{company}}, {{name}}\n\nWe're glad you're here. Let's get you set up.\n\n{{getting_started_url}}`,
  },
  {
    id: 'invoice',
    title: 'Invoice',
    description: 'Billing statement',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Alex' },
      { name: 'invoice_number', label: 'Invoice #', default: 'INV-2026-042' },
      { name: 'amount', label: 'Amount due', default: '$2,450.00' },
      { name: 'due_date', label: 'Due date', default: '2026-07-15' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h1>Invoice {{invoice_number}}</h1>
<p>Hi {{name}},</p>
<p>Your invoice for <strong>{{amount}}</strong> is due on <strong>{{due_date}}</strong>.</p>
</body></html>`,
    plain: `Invoice {{invoice_number}}\n\nHi {{name}},\n\nYour invoice for {{amount}} is due on {{due_date}}.`,
  },
  {
    id: 'otp',
    title: 'OTP',
    description: 'One-time passcode',
    vars: [
      { name: 'code', label: 'OTP code', default: '482910' },
      { name: 'expires_in', label: 'Expiry window', default: '10 minutes' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:480px;margin:auto;text-align:center">
<h2>Your verification code</h2>
<div style="font-size:36px;letter-spacing:8px;font-weight:700;font-family:monospace;background:#f1f5f9;padding:16px;border-radius:8px">{{code}}</div>
<p>This code expires in {{expires_in}}.</p>
</body></html>`,
    plain: `Your verification code\n\n{{code}}\n\nThis code expires in {{expires_in}}.`,
  },
  {
    id: 'password_reset',
    title: 'Password Reset',
    description: 'Account recovery',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Sam' },
      { name: 'reset_url', label: 'Reset URL', default: 'https://example.com/reset?t=xxx' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h2>Reset your password</h2>
<p>Hi {{name}}, click below to set a new password.</p>
<a href="{{reset_url}}" style="display:inline-block;background:#dc2626;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px">Reset password</a>
<p style="color:#666;font-size:12px">If you didn't request this, you can ignore this email.</p>
</body></html>`,
    plain: `Reset your password\n\nHi {{name}}, click below to set a new password.\n\n{{reset_url}}\n\nIf you didn't request this, you can ignore this email.`,
  },
  {
    id: 'announcement',
    title: 'Announcement',
    description: 'Company / product update',
    vars: [
      { name: 'headline', label: 'Headline', default: 'Big news!' },
      { name: 'body', label: 'Body copy', default: "We're excited to share what we've been building." },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h1>{{headline}}</h1>
<p>{{body}}</p>
</body></html>`,
    plain: `{{headline}}\n\n{{body}}`,
  },
  {
    id: 'abandoned_cart',
    title: 'Abandoned Cart',
    description: 'Recover an unfinished checkout',
    vars: [
      { name: 'name', label: 'Recipient name', default: 'Alex' },
      { name: 'product', label: 'Product name', default: 'Your item' },
      { name: 'cart_url', label: 'Cart URL', default: 'https://example.com/cart' },
    ],
    html: `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;color:#111;max-width:600px;margin:auto">
<h2>You left {{product}} behind, {{name}}</h2>
<p>Your cart is still waiting. Pick up where you left off.</p>
<a href="{{cart_url}}" style="display:inline-block;background:#10b981;color:#fff;padding:12px 24px;text-decoration:none;border-radius:6px">Resume checkout</a>
</body></html>`,
    plain: `You left {{product}} behind, {{name}}\n\nYour cart is still waiting. Pick up where you left off.\n\n{{cart_url}}`,
  },
];

// ─────────────────────────────────────────────────────────────────────────
// Format conversion — rewrites {{var}} → format-native placeholder syntax
// ─────────────────────────────────────────────────────────────────────────

type FormatId =
  | 'raw_html' | 'mjml' | 'handlebars' | 'sendgrid' | 'postmark' | 'mailchimp'
  | 'jinja2' | 'ejs' | 'thymeleaf' | 'blade' | 'plain_text' | 'react_email';

const FORMATS: { id: FormatId; label: string; ext: string }[] = [
  { id: 'raw_html', label: 'Raw HTML (vars filled)', ext: 'html' },
  { id: 'mjml', label: 'MJML', ext: 'mjml' },
  { id: 'handlebars', label: 'Handlebars / Mustache', ext: 'hbs' },
  { id: 'sendgrid', label: 'SendGrid substitutions', ext: 'html' },
  { id: 'postmark', label: 'Postmark', ext: 'html' },
  { id: 'mailchimp', label: 'Mailchimp merge tags', ext: 'html' },
  { id: 'jinja2', label: 'Jinja2', ext: 'jinja' },
  { id: 'ejs', label: 'EJS', ext: 'ejs' },
  { id: 'thymeleaf', label: 'Thymeleaf', ext: 'html' },
  { id: 'blade', label: 'Laravel Blade', ext: 'blade.php' },
  { id: 'plain_text', label: 'Plain text (vars filled)', ext: 'txt' },
  { id: 'react_email', label: 'React Email JSX', ext: 'tsx' },
];

function fill(html: string, vars: Record<string, string>): string {
  return html.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars[k] ?? '');
}

function toFormat(tpl: Template, format: FormatId, vars: Record<string, string>): string {
  const { html, plain, vars: schema, id, title } = tpl;
  switch (format) {
    case 'raw_html': return fill(html, vars);
    case 'plain_text': return fill(plain, vars);
    case 'handlebars': return html; // already Handlebars-style
    case 'mjml':
      return `<mjml>\n  <mj-body>\n    <mj-section>\n      <mj-column>\n        <mj-raw>\n${html}\n        </mj-raw>\n      </mj-column>\n    </mj-section>\n  </mj-body>\n</mjml>`;
    case 'sendgrid':
      // SendGrid Legacy: -name- ; Dynamic: {{name}} — keep Dynamic style.
      return html;
    case 'postmark':
      // Postmark uses Mustachio syntax `{{ name }}` — same as ours.
      return html;
    case 'mailchimp':
      return html.replace(/\{\{(\w+)\}\}/g, '*|$1|*');
    case 'jinja2':
      return html.replace(/\{\{(\w+)\}\}/g, '{{ $1 }}');
    case 'ejs':
      return html.replace(/\{\{(\w+)\}\}/g, '<%= $1 %>');
    case 'thymeleaf':
      // Thymeleaf INLINE expression syntax — valid as a flat text substitution.
      // The previous attribute-splice ('" th:text="...') produced orphaned
      // attribute fragments inside text nodes (invalid HTML AND Thymeleaf);
      // th:text can't be attached via string replace without reparsing the tag.
      return html.replace(/\{\{(\w+)\}\}/g, '[[${$1}]]');
    case 'blade':
      return html.replace(/\{\{(\w+)\}\}/g, '{{ $$1 }}'.replace('$$', '$'));
    case 'react_email': {
      const propsList = schema.map((s) => s.name).join(', ');
      const filled = html
        .replace(/\{\{(\w+)\}\}/g, '{$1}')
        .replace(/<!DOCTYPE html>/i, '')
        .trim();
      return `// React Email component — ${title}\nimport * as React from 'react';\n\nexport interface ${title.replace(/\s/g, '')}Props { ${schema.map((s) => `${s.name}: string`).join('; ')} }\n\nexport default function ${title.replace(/\s/g, '')}Email({ ${propsList} }: ${title.replace(/\s/g, '')}Props) {\n  return (\n    <>${filled}</>\n  );\n}\n// Source: fyxel.text.email_template_gallery / ${id}\n`;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────

export interface EmailTemplateGalleryPageProps { category: PublicCategory; tool: PublicTool; }
export default function EmailTemplateGalleryPage({ category, tool }: EmailTemplateGalleryPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

function Body() {
  const { t } = useTranslation('tools');
  const [tplId, setTplId] = useState(TEMPLATES[0]!.id);
  const [format, setFormat] = useState<FormatId>('raw_html');
  const tpl = TEMPLATES.find((x) => x.id === tplId)!;
  const [varValues, setVarValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(tpl.vars.map((v) => [v.name, v.default]))
  );
  const [view, setView] = useState<'preview' | 'source'>('preview');

  // Reset var values when switching templates
  function selectTemplate(id: string): void {
    const next = TEMPLATES.find((x) => x.id === id)!;
    setTplId(id);
    setVarValues(Object.fromEntries(next.vars.map((v) => [v.name, v.default])));
  }

  const output = useMemo(() => toFormat(tpl, format, varValues), [tpl, format, varValues]);
  const preview = useMemo(() => fill(tpl.html, varValues), [tpl, varValues]);

  async function copy(): Promise<void> {
    try { await navigator.clipboard.writeText(output); toast.success(t('email_template_gallery.copied', { defaultValue: 'Copied' })); }
    catch { toast.error(t('email_template_gallery.copy_err', { defaultValue: 'Copy failed' })); }
  }

  function download(): void {
    const fmt = FORMATS.find((f) => f.id === format)!;
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${tpl.id}.${fmt.ext}`; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('email_template_gallery.input_heading', { defaultValue: 'Choose template' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="etg-template">{t('email_template_gallery.template_label', { defaultValue: 'Template' })}</Label>
              <Select value={tplId} onValueChange={selectTemplate}>
                <SelectTrigger id="etg-template" data-testid="etg-template"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TEMPLATES.map((x) => (
                    <SelectItem key={x.id} value={x.id}>{x.title} — {x.description}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="etg-format">{t('email_template_gallery.format_label', { defaultValue: 'Export format' })}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as FormatId)}>
                <SelectTrigger id="etg-format" data-testid="etg-format"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FORMATS.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3" data-testid="etg-vars">
            {tpl.vars.map((v) => (
              <div key={v.name} className="space-y-1">
                <Label htmlFor={`etg-var-${v.name}`} className="text-xs">{v.label}</Label>
                <Input
                  id={`etg-var-${v.name}`} data-testid={`etg-var-${v.name}`} value={varValues[v.name] ?? ''}
                  onChange={(e) => setVarValues((s) => ({ ...s, [v.name]: e.target.value }))}
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button variant={view === 'preview' ? 'default' : 'outline'} size="sm" onClick={() => setView('preview')} data-testid="etg-tab-preview" className="gap-1.5">
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              {t('email_template_gallery.tab_preview', { defaultValue: 'Preview' })}
            </Button>
            <Button variant={view === 'source' ? 'default' : 'outline'} size="sm" onClick={() => setView('source')} data-testid="etg-tab-source" className="gap-1.5">
              <Code className="h-3.5 w-3.5" aria-hidden="true" />
              {t('email_template_gallery.tab_source', { defaultValue: 'Source' })}
            </Button>
            <Button variant="outline" size="sm" onClick={copy} data-testid="etg-copy" className="gap-1.5">
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t('email_template_gallery.copy', { defaultValue: 'Copy' })}
            </Button>
            <Button variant="outline" size="sm" onClick={download} data-testid="etg-download" className="gap-1.5">
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('email_template_gallery.download', { defaultValue: 'Download' })}
            </Button>
            <Badge variant="outline">{FORMATS.find((f) => f.id === format)!.label}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {view === 'preview'
              ? t('email_template_gallery.preview_heading', { defaultValue: 'Preview' })
              : t('email_template_gallery.source_heading', { defaultValue: 'Source' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {view === 'preview' ? (
            <iframe
              data-testid="etg-preview"
              srcDoc={preview}
              title={t('email_template_gallery.preview_iframe_title', { defaultValue: 'Email preview' })}
              className="w-full min-h-[420px] border rounded-md bg-white"
              sandbox=""
            />
          ) : (
            <Textarea
              data-testid="etg-source"
              rows={20}
              value={output}
              readOnly
              className="font-mono text-xs"
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
