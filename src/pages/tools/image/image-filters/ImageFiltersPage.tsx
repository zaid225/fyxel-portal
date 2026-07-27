// Image Filters (image.image_filters).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Each control: [i18n key, min, max, default, unit-suffix for the readout].
const CONTROLS = [
  { key: 'brightness', min: 0, max: 300, def: 100, unit: '%' },
  { key: 'contrast', min: 0, max: 300, def: 100, unit: '%' },
  { key: 'saturate', min: 0, max: 300, def: 100, unit: '%' },
  { key: 'grayscale', min: 0, max: 100, def: 0, unit: '%' },
  { key: 'sepia', min: 0, max: 100, def: 0, unit: '%' },
  { key: 'invert', min: 0, max: 100, def: 0, unit: '%' },
  { key: 'hue_rotate', min: 0, max: 360, def: 0, unit: '°' },
  { key: 'blur', min: 0, max: 50, def: 0, unit: 'px' },
] as const;

type FilterKey = (typeof CONTROLS)[number]['key'];
type FilterState = Record<FilterKey, number>;
const DEFAULTS: FilterState = CONTROLS.reduce(
  (acc, c) => ({ ...acc, [c.key]: c.def }),
  {} as FilterState,
);

export interface ImageFiltersPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageFiltersPage({ category, tool }: ImageFiltersPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

// Mirror the runner's filter string so the input preview matches the output.
function cssFilter(f: FilterState): string {
  return [
    `brightness(${f.brightness}%)`,
    `contrast(${f.contrast}%)`,
    `saturate(${f.saturate}%)`,
    `grayscale(${f.grayscale}%)`,
    `sepia(${f.sepia}%)`,
    `invert(${f.invert}%)`,
    `hue-rotate(${f.hue_rotate}deg)`,
    `blur(${f.blur}px)`,
  ].join(' ');
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [filters, setFilters] = useState<FilterState>(DEFAULTS);
  const [state, setState] = useState<S>(I);

  function setOne(key: FilterKey, value: number) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_filters', toolSlug: slug, inputs: { image, ...filters } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="ifilt" label={t('image_filters.image_label')} />
          {image ? (
            <img
              src={image}
              alt={t('image_filters.preview_alt')}
              data-testid="ifilt-live-preview"
              className="mx-auto max-h-72 rounded-md border bg-muted/20"
              style={{ filter: cssFilter(filters) }}
            />
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            {CONTROLS.map((c) => (
              <div key={c.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`ifilt-${c.key}`}>{t(`image_filters.controls.${c.key}`)}</Label>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground" data-testid={`ifilt-val-${c.key}`}>{filters[c.key]}{c.unit}</span>
                </div>
                <Slider
                  id={`ifilt-${c.key}`}
                  data-testid={`ifilt-${c.key}`}
                  min={c.min}
                  max={c.max}
                  step={1}
                  value={[filters[c.key]]}
                  onValueChange={(v) => setOne(c.key, v[0] ?? c.def)}
                  aria-label={t(`image_filters.controls.${c.key}`)}
                />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="ifilt-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
            <Button onClick={() => setFilters(DEFAULTS)} variant="outline" size="lg" className="gap-2" data-testid="ifilt-reset"><RotateCcw className="h-4 w-4" />{t('image_filters.reset')}</Button>
          </div>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ifilt-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt={t('image_filters.output_alt')} data-testid="ifilt-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="filtered.png" data-testid="ifilt-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="ifilt-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ifilt-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
