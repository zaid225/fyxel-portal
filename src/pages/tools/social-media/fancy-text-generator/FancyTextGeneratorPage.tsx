// Fancy Text Generator (social_media.fancy_text_generator).
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Variant { id: string; name: string; text: string }

export interface FancyTextGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FancyTextGeneratorPage({ category, tool }: FancyTextGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Nexvert');
  const [variants, setVariants] = useState<Variant[]>([]);

  useEffect(() => {
    if (!text) { setVariants([]); return; }
    let cancelled = false;
    socialMediaRunner.run({ toolId: 'social_media.fancy_text_generator', toolSlug: slug, inputs: { text } }).then((r) => {
      if (cancelled || !r.ok) return;
      const o = r.outputs as Record<string, unknown>;
      setVariants(Array.isArray(o.variants) ? o.variants as Variant[] : []);
    });
    return () => { cancelled = true; };
  }, [text, slug]);

  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('fancy_text_generator.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="ftg-text">{t('fancy_text_generator.text_label')}</Label>
          <Input id="ftg-text" data-testid="ftg-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('fancy_text_generator.text_placeholder')} />
          <p className="text-xs text-muted-foreground">{t('fancy_text_generator.help')}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('fancy_text_generator.variants_heading')}</CardTitle></CardHeader>
        <CardContent>
          {variants.length > 0 ? (
            <ul className="space-y-2" data-testid="ftg-variants">
              {variants.map((v) => (
                <li key={v.id} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs uppercase text-muted-foreground">{v.name}</p>
                    <p className="truncate text-lg" data-testid={`ftg-${v.id}`}>{v.text}</p>
                  </div>
                  <button type="button" onClick={() => copy(v.text)} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t('shell.copy_output')}>
                    <Copy className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t('fancy_text_generator.empty_state')}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
