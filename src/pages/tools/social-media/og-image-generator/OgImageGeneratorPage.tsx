// OG Image Generator (social_media.og_image_generator).
//
// Live OG image preview (1200×630) rendered as HTML, then exported to PNG
// via html2canvas. Six built-in templates that map common open-graph layouts:
// dev-tip, announce, quote, podcast, post, minimal.
import { useState, useRef, type ChangeEvent, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type Template = 'gradient' | 'minimal' | 'dev_card' | 'quote' | 'announce' | 'post';

export interface OgImageGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function OgImageGeneratorPage({ category, tool }: OgImageGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>);
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function Body() {
  const { t } = useTranslation('tools');
  const [template, setTemplate] = useState<Template>('gradient');
  const [title, setTitle] = useState('Ship faster, ship better.');
  const [subtitle, setSubtitle] = useState('Free converter tools for files, text, code, and color — all in your browser.');
  const [eyebrow, setEyebrow] = useState('NEXVERT');
  const [author, setAuthor] = useState('@nexvert · nexvert.app');
  const [bg, setBg] = useState('#0f172a');
  const [accent, setAccent] = useState('#3b82f6');
  const [fg, setFg] = useState('#ffffff');
  const [logo, setLogo] = useState('');
  const previewRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  async function onLogo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setLogo(await fileToDataUrl(f));
  }

  async function download() {
    if (!previewRef.current) return;
    setDownloading(true);
    try {
      const mod = await import('html2canvas');
      const html2canvas = mod.default;
      // Render at 2× then export — gives crisp 1200×630 even on hi-DPI.
      const canvas = await html2canvas(previewRef.current, { backgroundColor: bg, useCORS: true, scale: 2, logging: false, width: 1200, height: 630 });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `og-image-${template}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    } finally { setDownloading(false); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('og_image_generator.controls_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="ogi-template" className="text-xs">{t('og_image_generator.template_label')}</Label>
              <Select value={template} onValueChange={(v) => setTemplate(v as Template)}>
                <SelectTrigger id="ogi-template" data-testid="ogi-template"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="gradient">{t('og_image_generator.template_options.gradient')}</SelectItem>
                  <SelectItem value="minimal">{t('og_image_generator.template_options.minimal')}</SelectItem>
                  <SelectItem value="dev_card">{t('og_image_generator.template_options.dev_card')}</SelectItem>
                  <SelectItem value="quote">{t('og_image_generator.template_options.quote')}</SelectItem>
                  <SelectItem value="announce">{t('og_image_generator.template_options.announce')}</SelectItem>
                  <SelectItem value="post">{t('og_image_generator.template_options.post')}</SelectItem>
                </SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label htmlFor="ogi-eyebrow" className="text-xs">{t('og_image_generator.eyebrow_label')}</Label>
              <Input id="ogi-eyebrow" data-testid="ogi-eyebrow" value={eyebrow} onChange={(e) => setEyebrow(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="ogi-author" className="text-xs">{t('og_image_generator.author_label')}</Label>
              <Input id="ogi-author" data-testid="ogi-author" value={author} onChange={(e) => setAuthor(e.target.value)} /></div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ogi-title" className="text-xs">{t('og_image_generator.title_label')}</Label>
            <Textarea id="ogi-title" data-testid="ogi-title" rows={2} value={title} onChange={(e) => setTitle(e.target.value)} className="resize-y" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ogi-subtitle" className="text-xs">{t('og_image_generator.subtitle_label')}</Label>
            <Textarea id="ogi-subtitle" data-testid="ogi-subtitle" rows={2} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="resize-y" />
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5"><Label htmlFor="ogi-bg" className="text-xs">{t('og_image_generator.bg_label')}</Label><ColorInput id="ogi-bg" data-testid="ogi-bg" value={bg} onChange={setBg} /></div>
            <div className="space-y-1.5"><Label htmlFor="ogi-accent" className="text-xs">{t('og_image_generator.accent_label')}</Label><ColorInput id="ogi-accent" data-testid="ogi-accent" value={accent} onChange={setAccent} /></div>
            <div className="space-y-1.5"><Label htmlFor="ogi-fg" className="text-xs">{t('og_image_generator.fg_label')}</Label><ColorInput id="ogi-fg" data-testid="ogi-fg" value={fg} onChange={setFg} /></div>
            <div className="space-y-1.5"><Label htmlFor="ogi-logo" className="text-xs">{t('og_image_generator.logo_label')}</Label>
              <Input id="ogi-logo" data-testid="ogi-logo" type="file" accept="image/*" onChange={onLogo} /></div>
          </div>
          <Button onClick={download} disabled={downloading} size="lg" className="gap-2" data-testid="ogi-download"><Download className="h-4 w-4" />{downloading ? t('og_image_generator.preparing') : t('og_image_generator.download_cta')}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('og_image_generator.preview_heading')}</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-auto rounded-md border bg-muted/20 p-3" data-testid="ogi-preview-wrap">
            {/* Fixed-size preview at the actual OG 1200×630 aspect, scaled via CSS for the page */}
            <div
              ref={previewRef}
              data-testid="ogi-preview"
              className="origin-top-left"
              style={{
                width: 1200, height: 630,
                background: bg, color: fg,
                fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif',
                transform: 'scale(0.5)', transformOrigin: 'top left',
                marginBottom: -315, marginRight: -600,
              }}
            >
              {renderTemplate(template, { title, subtitle, eyebrow, author, bg, accent, fg, logo })}
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t('og_image_generator.preview_note')}</p>
        </CardContent>
      </Card>
    </div>
  );
}

interface TemplateProps { title: string; subtitle: string; eyebrow: string; author: string; bg: string; accent: string; fg: string; logo: string }

function renderTemplate(t: Template, p: TemplateProps): ReactElement {
  if (t === 'minimal') {
    return (
      <div style={{ width: '100%', height: '100%', padding: 80, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div style={{ fontSize: 24, letterSpacing: 4, opacity: 0.7 }}>{p.eyebrow}</div>
        <div style={{ fontSize: 84, fontWeight: 700, lineHeight: 1.05 }}>{p.title}</div>
        <div style={{ fontSize: 28, opacity: 0.7 }}>{p.author}</div>
      </div>
    );
  }
  if (t === 'dev_card') {
    return (
      <div style={{ width: '100%', height: '100%', padding: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 24 }}>
        <div style={{ display: 'inline-block', padding: '8px 20px', borderRadius: 999, background: p.accent, color: '#fff', alignSelf: 'flex-start', fontSize: 22, letterSpacing: 2, fontWeight: 600 }}>{p.eyebrow}</div>
        <div style={{ fontSize: 96, fontWeight: 800, lineHeight: 1.0, letterSpacing: -2 }}>{p.title}</div>
        <div style={{ fontSize: 32, opacity: 0.75, lineHeight: 1.3 }}>{p.subtitle}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 32 }}>
          {p.logo ? <img src={p.logo} alt="" style={{ height: 48, width: 'auto' }} /> : <div />}
          <div style={{ fontSize: 22, opacity: 0.7 }}>{p.author}</div>
        </div>
      </div>
    );
  }
  if (t === 'quote') {
    return (
      <div style={{ width: '100%', height: '100%', padding: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', alignItems: 'center' }}>
        <div style={{ fontSize: 140, color: p.accent, lineHeight: 0.8 }}>"</div>
        <div style={{ fontSize: 60, fontWeight: 600, lineHeight: 1.15, maxWidth: 1000 }}>{p.title}</div>
        <div style={{ marginTop: 48, fontSize: 30, opacity: 0.65 }}>— {p.author}</div>
      </div>
    );
  }
  if (t === 'announce') {
    return (
      <div style={{ width: '100%', height: '100%', padding: 60, display: 'flex' }}>
        <div style={{ background: p.accent, width: 16, marginRight: 60, borderRadius: 8 }} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
          <div style={{ fontSize: 28, color: p.accent, letterSpacing: 3, fontWeight: 700, marginBottom: 28 }}>{p.eyebrow}</div>
          <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1.0, letterSpacing: -1, marginBottom: 32 }}>{p.title}</div>
          <div style={{ fontSize: 30, opacity: 0.75, lineHeight: 1.3 }}>{p.subtitle}</div>
          <div style={{ marginTop: 48, fontSize: 24, opacity: 0.6 }}>{p.author}</div>
        </div>
      </div>
    );
  }
  if (t === 'post') {
    return (
      <div style={{ width: '100%', height: '100%', padding: 80, display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, marginBottom: 40 }}>
          {p.logo ? <img src={p.logo} alt="" style={{ height: 56, width: 56, borderRadius: 999 }} /> : <div style={{ height: 56, width: 56, borderRadius: 999, background: p.accent }} />}
          <div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{p.author.replace(/^@/, '').split('·')[0]?.trim() || 'Author'}</div>
            <div style={{ fontSize: 22, opacity: 0.65 }}>{p.eyebrow}</div>
          </div>
        </div>
        <div style={{ fontSize: 72, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1 }}>{p.title}</div>
        <div style={{ marginTop: 32, fontSize: 30, opacity: 0.75, lineHeight: 1.35 }}>{p.subtitle}</div>
      </div>
    );
  }
  // gradient (default)
  return (
    <div style={{
      width: '100%', height: '100%',
      backgroundImage: `linear-gradient(135deg, ${p.bg} 0%, ${p.accent} 100%)`,
      padding: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 32,
    }}>
      <div style={{ fontSize: 28, letterSpacing: 4, fontWeight: 600, opacity: 0.85 }}>{p.eyebrow}</div>
      <div style={{ fontSize: 100, fontWeight: 800, lineHeight: 1.0, letterSpacing: -2 }}>{p.title}</div>
      <div style={{ fontSize: 32, opacity: 0.85, lineHeight: 1.3 }}>{p.subtitle}</div>
      <div style={{ marginTop: 'auto', fontSize: 24, opacity: 0.85 }}>{p.author}</div>
    </div>
  );
}
