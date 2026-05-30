// Tailwind Color Picker page (TOOL-color.tailwind_color_picker — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `color-converter-runner.tailwindColorPicker` handler.
// Three modes (auto-selected by which inputs the user touches):
//   - browse: empty form → grid of all 22 hue families w/ 500-shade swatches
//   - by name: pick a hue + shade → full color details (hex / rgb / hsl)
//   - by hex: type/pick a hex → nearest Tailwind shade + distance
//
// Runner contract (`src/lib/runners/color-converter-runner.ts:tailwindColorPicker`):
//   - All inputs optional. Returns palette | per-shade detail | nearest-match
//     depending on which fields are set.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Palette, Search } from 'lucide-react';
import { toast } from 'sonner';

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
import { ColorPicker } from '@/components/ui/color-picker';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TAILWIND_NAMES = [
  'slate', 'gray', 'zinc', 'neutral', 'stone',
  'red', 'orange', 'amber', 'yellow', 'lime',
  'green', 'emerald', 'teal', 'cyan', 'sky',
  'blue', 'indigo', 'violet', 'purple', 'fuchsia',
  'pink', 'rose',
] as const;
type TailwindName = (typeof TAILWIND_NAMES)[number] | '';

const SHADE_OPTIONS = ['', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const;
type Shade = (typeof SHADE_OPTIONS)[number];

export interface TailwindColorPickerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TailwindColorPickerPage({
  category,
  tool,
}: TailwindColorPickerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TailwindColorPickerBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface PaletteRow {
  name: string;
  hex_500: string | null;
}

interface ShadesRow {
  name: string;
  shades: Record<string, string>;
}

interface ExactRow {
  name: string;
  shade: number;
  hex: string;
  rgb: string;
  hsl: string;
}

interface NearestRow {
  input: string;
  nearest: { name: string; shade: number; hex: string; distance: number };
}

type ViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'palette'; palette: PaletteRow[] }
  | { status: 'shades'; row: ShadesRow }
  | { status: 'exact'; row: ExactRow }
  | { status: 'nearest'; row: NearestRow }
  | { status: 'error'; errorMessage: string };

function asPalette(o: unknown): PaletteRow[] | null {
  if (!o || typeof o !== 'object') return null;
  const arr = (o as Record<string, unknown>).palette;
  if (!Array.isArray(arr)) return null;
  return arr.filter((r): r is PaletteRow =>
    !!r && typeof r === 'object' && typeof (r as PaletteRow).name === 'string',
  );
}

function asShades(o: unknown): ShadesRow | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if (typeof r.name === 'string' && r.shades && typeof r.shades === 'object' && r.shade === undefined) {
    return { name: r.name, shades: r.shades as Record<string, string> };
  }
  return null;
}

function asExact(o: unknown): ExactRow | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if (
    typeof r.name === 'string' &&
    typeof r.shade === 'number' &&
    typeof r.hex === 'string' &&
    typeof r.rgb === 'string' &&
    typeof r.hsl === 'string'
  ) {
    return { name: r.name, shade: r.shade, hex: r.hex, rgb: r.rgb, hsl: r.hsl };
  }
  return null;
}

function asNearest(o: unknown): NearestRow | null {
  if (!o || typeof o !== 'object') return null;
  const r = o as Record<string, unknown>;
  if (typeof r.input === 'string' && r.nearest && typeof r.nearest === 'object') {
    const n = r.nearest as Record<string, unknown>;
    if (
      typeof n.name === 'string' &&
      typeof n.shade === 'number' &&
      typeof n.hex === 'string' &&
      typeof n.distance === 'number'
    ) {
      return {
        input: r.input,
        nearest: { name: n.name, shade: n.shade, hex: n.hex, distance: n.distance },
      };
    }
  }
  return null;
}

function TailwindColorPickerBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [name, setName] = useState<TailwindName>('');
  const [shade, setShade] = useState<Shade>('');
  const [hex, setHex] = useState('');
  const [view, setView] = useState<ViewState>({ status: 'idle' });

  async function handleRun() {
    setView({ status: 'loading' });
    const inputs: Record<string, unknown> = {};
    if (name) inputs.name = name;
    if (shade) inputs.shade = Number(shade);
    if (hex) inputs.color = hex;
    const result = await colorConverterRunner.run({
      toolId: 'color.tailwind_color_picker',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (!result.ok) {
      setView({ status: 'error', errorMessage: result.errorMessage });
      return;
    }
    const exact = asExact(result.outputs);
    if (exact) return setView({ status: 'exact', row: exact });
    const shades = asShades(result.outputs);
    if (shades) return setView({ status: 'shades', row: shades });
    const nearest = asNearest(result.outputs);
    if (nearest) return setView({ status: 'nearest', row: nearest });
    const palette = asPalette(result.outputs);
    if (palette) return setView({ status: 'palette', palette });
    setView({ status: 'error', errorMessage: 'Unexpected runner shape' });
  }

  async function handleCopy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('tailwind_color_picker.lookup_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="tailwind-color-name">
                {t('tailwind_color_picker.name_label')}
              </Label>
              <Select value={name} onValueChange={(v) => setName(v as TailwindName)}>
                <SelectTrigger id="tailwind-color-name" data-testid="tailwind-color-name">
                  <SelectValue placeholder={t('tailwind_color_picker.any_name')} />
                </SelectTrigger>
                <SelectContent>
                  {TAILWIND_NAMES.map((opt) => (
                    <SelectItem key={opt} value={opt} className="capitalize">
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tailwind-color-shade">
                {t('tailwind_color_picker.shade_label')}
              </Label>
              <Select value={shade} onValueChange={(v) => setShade(v as Shade)}>
                <SelectTrigger id="tailwind-color-shade" data-testid="tailwind-color-shade">
                  <SelectValue placeholder={t('tailwind_color_picker.any_shade')} />
                </SelectTrigger>
                <SelectContent>
                  {SHADE_OPTIONS.filter((s) => s !== '').map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tailwind-color-hex">
                {t('tailwind_color_picker.hex_label')}
              </Label>
              <div className="flex items-center gap-2">
                <ColorPicker
                  value={hex || '#3b82f6'}
                  onChange={setHex}
                  ariaLabel={t('tailwind_color_picker.hex_label')}
                  data-testid="tailwind-color-hex-picker"
                />
                <Input
                  id="tailwind-color-hex"
                  data-testid="tailwind-color-hex"
                  value={hex}
                  onChange={(e) => setHex(e.target.value)}
                  placeholder="#3b82f6"
                  className="font-mono text-sm"
                />
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('tailwind_color_picker.help')}
          </p>
          <div>
            <Button
              data-testid="tailwind-color-run"
              size="lg"
              onClick={handleRun}
              className="gap-2"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {t('tailwind_color_picker.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {view.status === 'error' ? (
        <Alert variant="destructive" data-testid="tailwind-color-error">
          <AlertTitle>{t('tailwind_color_picker.error_title')}</AlertTitle>
          <AlertDescription>{view.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'exact' ? (
        <Card data-testid="tailwind-color-exact">
          <CardHeader>
            <div className="flex items-center gap-3 flex-wrap">
              <span
                aria-hidden="true"
                className="h-16 w-16 rounded-md border shadow-sm"
                style={{ backgroundColor: view.row.hex }}
              />
              <CardTitle className="text-lg capitalize" data-testid="tailwind-color-exact-name">
                {view.row.name}-{view.row.shade}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 font-mono text-sm">
            {(['hex', 'rgb', 'hsl'] as const).map((key) => (
              <div key={key} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                <span className="text-xs uppercase text-muted-foreground">{key}</span>
                <span className="flex-1 break-all">{view.row[key]}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="gap-1.5"
                  onClick={() => handleCopy(String(view.row[key]))}
                  aria-label={`Copy ${key}`}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'nearest' ? (
        <Card data-testid="tailwind-color-nearest">
          <CardHeader>
            <CardTitle className="text-lg">
              {t('tailwind_color_picker.nearest_heading')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border bg-muted/20 p-3 text-center">
                <p className="text-xs uppercase text-muted-foreground">
                  {t('tailwind_color_picker.your_input')}
                </p>
                <div className="mt-2 mx-auto h-16 w-16 rounded border shadow-sm"
                  style={{ backgroundColor: view.row.input }}
                />
                <p className="mt-2 font-mono text-sm">{view.row.input}</p>
              </div>
              <div className="rounded-md border bg-muted/20 p-3 text-center">
                <p className="text-xs uppercase text-muted-foreground">
                  {t('tailwind_color_picker.nearest_match')}
                </p>
                <div className="mt-2 mx-auto h-16 w-16 rounded border shadow-sm"
                  style={{ backgroundColor: view.row.nearest.hex }}
                />
                <p className="mt-2 font-mono text-sm">
                  <Badge variant="outline" className="capitalize">
                    {view.row.nearest.name}-{view.row.nearest.shade}
                  </Badge>
                </p>
                <p className="mt-1 font-mono text-xs text-muted-foreground" data-testid="tailwind-color-nearest-hex">
                  {view.row.nearest.hex}
                </p>
              </div>
            </div>
            <p className="text-center text-xs text-muted-foreground">
              {t('tailwind_color_picker.distance_chip', { distance: view.row.nearest.distance })}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'shades' ? (
        <Card data-testid="tailwind-color-shades">
          <CardHeader>
            <CardTitle className="text-lg capitalize">
              {view.row.name}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-6 gap-2 md:grid-cols-11">
              {Object.entries(view.row.shades).map(([s, h]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleCopy(h)}
                  className="space-y-1 group"
                  data-testid={`tailwind-color-shade-${s}`}
                  aria-label={`Copy ${view.row.name}-${s} (${h})`}
                >
                  <div
                    className="h-12 w-full rounded border shadow-sm transition-transform group-hover:scale-105"
                    style={{ backgroundColor: h }}
                  />
                  <p className="text-center text-xs font-mono">{s}</p>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {view.status === 'palette' || view.status === 'idle' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Palette className="h-5 w-5" aria-hidden="true" />
              {t('tailwind_color_picker.palette_heading')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {view.status === 'palette' ? (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {view.palette.map((row) => (
                  <button
                    key={row.name}
                    type="button"
                    onClick={() => {
                      setName(row.name as TailwindName);
                      setShade('');
                      setHex('');
                      void handleRun();
                    }}
                    data-testid={`tailwind-color-row-${row.name}`}
                    className="space-y-1 group"
                  >
                    <div
                      className="h-16 w-full rounded-md border shadow-sm transition-transform group-hover:scale-105"
                      style={{ backgroundColor: row.hex_500 ?? '#cccccc' }}
                    />
                    <p className="text-center text-xs font-medium capitalize">{row.name}</p>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="tailwind-color-placeholder">
                {t('tailwind_color_picker.placeholder')}
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
