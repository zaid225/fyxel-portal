// Google Fonts Pair Finder page (TOOL-color.font_pair_finder — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `color-converter-runner.fontPairFinder` handler.
// Curated dataset of headline+body Google Fonts combos with style + vibe
// tags. Browse all pairs OR filter by style/font.
//
// Runner contract:
//   - All inputs optional. `style` ∈ {serif, sans, display, mono} narrows
//     to a single category. `font` is a free-text substring match against
//     either heading or body font names. Returns `{ count, pairs: [...] }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Type } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const STYLE_OPTIONS = ['', 'serif', 'sans', 'display', 'mono'] as const;
type StyleOption = (typeof STYLE_OPTIONS)[number];

interface FontPair {
  heading: string;
  body: string;
  style: string;
  vibe: string;
}

export interface FontPairFinderPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function FontPairFinderPage({ category, tool }: FontPairFinderPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <FontPairFinderBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

type ViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; pairs: FontPair[]; count: number }
  | { status: 'error'; errorMessage: string };

function asPairs(o: unknown): FontPair[] | null {
  if (!o || typeof o !== 'object') return null;
  const arr = (o as Record<string, unknown>).pairs;
  if (!Array.isArray(arr)) return null;
  return arr.filter(
    (p): p is FontPair =>
      !!p &&
      typeof p === 'object' &&
      typeof (p as FontPair).heading === 'string' &&
      typeof (p as FontPair).body === 'string',
  );
}

function FontPairFinderBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [style, setStyle] = useState<StyleOption>('');
  const [font, setFont] = useState('');
  const [view, setView] = useState<ViewState>({ status: 'idle' });

  async function handleRun() {
    setView({ status: 'loading' });
    const inputs: Record<string, unknown> = {};
    if (style) inputs.style = style;
    if (font.trim()) inputs.font = font.trim();
    const result = await colorConverterRunner.run({
      toolId: 'color.font_pair_finder',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (!result.ok) {
      setView({ status: 'error', errorMessage: result.errorMessage });
      return;
    }
    const pairs = asPairs(result.outputs);
    const count = typeof result.outputs.count === 'number' ? result.outputs.count : pairs?.length ?? 0;
    if (pairs) setView({ status: 'success', pairs, count });
    else setView({ status: 'error', errorMessage: 'Unexpected runner shape' });
  }

  // Auto-load on first paint so users see the full catalog without clicking.
  // Avoids the "blank slate" UX problem.
  if (view.status === 'idle') {
    void handleRun();
    return null;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Type className="h-5 w-5" aria-hidden="true" />
            {t('font_pair_finder.filter_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="font-pair-style">
                {t('font_pair_finder.style_label')}
              </Label>
              <Select value={style} onValueChange={(v) => setStyle(v as StyleOption)}>
                <SelectTrigger id="font-pair-style" data-testid="font-pair-style">
                  <SelectValue placeholder={t('font_pair_finder.any_style')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="serif">{t('font_pair_finder.style_options.serif')}</SelectItem>
                  <SelectItem value="sans">{t('font_pair_finder.style_options.sans')}</SelectItem>
                  <SelectItem value="display">{t('font_pair_finder.style_options.display')}</SelectItem>
                  <SelectItem value="mono">{t('font_pair_finder.style_options.mono')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="font-pair-font">
                {t('font_pair_finder.font_label')}
              </Label>
              <Input
                id="font-pair-font"
                data-testid="font-pair-font"
                value={font}
                onChange={(e) => setFont(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleRun();
                  }
                }}
                placeholder={t('font_pair_finder.font_placeholder')}
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button data-testid="font-pair-run" onClick={handleRun}>
              {t('font_pair_finder.run_cta')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStyle('');
                setFont('');
                void handleRun();
              }}
            >
              {t('font_pair_finder.reset_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {view.status === 'error' ? (
        <Alert variant="destructive" data-testid="font-pair-error">
          <AlertTitle>{t('font_pair_finder.error_title')}</AlertTitle>
          <AlertDescription>{view.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {view.status === 'success'
              ? t('font_pair_finder.results_heading', { count: view.count })
              : t('font_pair_finder.results_heading', { count: 0 })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {view.status === 'success' && view.pairs.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {view.pairs.map((pair, idx) => (
                <div
                  key={`${pair.heading}-${pair.body}-${idx}`}
                  className="rounded-md border bg-card p-4 transition-colors hover:border-primary/50"
                  data-testid={`font-pair-row-${idx}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="capitalize">
                        {pair.style}
                      </Badge>
                      <Badge variant="secondary" className="capitalize">
                        {pair.vibe}
                      </Badge>
                    </div>
                  </div>
                  <div
                    className="text-3xl font-bold leading-tight"
                    style={{ fontFamily: `"${pair.heading}", system-ui, sans-serif` }}
                    data-testid={`font-pair-heading-${idx}`}
                  >
                    {pair.heading}
                  </div>
                  <div
                    className="mt-2 text-sm leading-relaxed text-muted-foreground"
                    style={{ fontFamily: `"${pair.body}", system-ui, sans-serif` }}
                    data-testid={`font-pair-body-${idx}`}
                  >
                    Pair preview — the quick brown fox jumps over the lazy dog. Body in <strong>{pair.body}</strong>, headline in <strong>{pair.heading}</strong>.{/* lint-i18n-ignore */}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    <a
                      className="text-primary hover:underline"
                      href={`https://fonts.google.com/specimen/${pair.heading.replace(/\s+/g, '+')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {pair.heading} →
                    </a>
                    <a
                      className="text-primary hover:underline"
                      href={`https://fonts.google.com/specimen/${pair.body.replace(/\s+/g, '+')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {pair.body} →
                    </a>
                  </div>
                </div>
              ))}
            </div>
          ) : view.status === 'success' ? (
            <p className="text-sm text-muted-foreground" data-testid="font-pair-empty">
              {t('font_pair_finder.no_results')}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="font-pair-loading">
              {t('shell.running_cta')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
