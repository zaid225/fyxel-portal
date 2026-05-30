// QR Code Generator page (TOOL-generators.qr_code_generator — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST shipped page on the `generators-runner` family. The runner's
// `qrCodeGenerator` handler lazy-imports the `qrcode` library (~50 KB)
// inside the dispatch path, mirroring the lazy-import contract js_beautify
// established for code-formatter. This page proves the runner's async-
// handler widening end-to-end: the dispatcher `await`s the handler return
// value so every other generators-runner handler (list_randomizer,
// lorem_picsum, etc.) still works through the same code path.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`text`) for the QR payload (URL / plain text / vCard / WIFI
//     config-string / any UTF-8 — the qrcode library handles segmentation).
//   - Size <Select> (128 / 256 / 512 / 1024 px) — exposes the four common
//     export sizes. Runner accepts up to 2048; future tasks can widen.
//   - Error-correction <Select> (L / M / Q / H, default M).
//   - <Input> for foreground (color_dark, default '#000000') and background
//     (color_light, default '#ffffff') hex colors.
//   - Run button → dispatches to `generatorsRunner`.
//   - Output card: rendered `<img>` preview (the runner returns a PNG data
//     URL so the preview is a pure `src` swap), a Download button, and chips
//     for size, ECC level, byte size, duration.
//   - Inline `<Alert>` for VALIDATION_FAILED / HANDLER_THREW. NOT for
//     NOT_IMPLEMENTED — the runner's qr_code_generator handler is LIVE
//     post-ship.
//
// Runner contract pins (`src/lib/runners/generators-runner.ts:qrCodeGenerator`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. Missing / empty → VALIDATION_FAILED.
//   2. `size` defaults to 256, clamped to [64, 2048]. UI exposes 128/256/
//      512/1024; runner accepts numeric strings too (`asNumber`).
//   3. `error_correction` defaults to 'M'; allowlist is L / M / Q / H
//      (case-insensitive in the runner). Anything else is silently snapped
//      back to 'M' rather than rejected — a deliberate UX choice so the
//      tool always renders SOMETHING the user can validate visually.
//   4. `color_dark` / `color_light` default to '#000000' / '#ffffff'.
//      Invalid hex inputs fall back to defaults; valid 3/4/6/8-digit hex
//      passes through to qrcode's renderer.
//   5. Output shape: { png_data_url, size, error_correction, margin,
//      color_dark, color_light, byte_size }. Seven fields; the page reads
//      png_data_url + size + error_correction + byte_size.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, QrCode } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ColorPicker } from '@/components/ui/color-picker';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SIZE_OPTIONS = ['128', '256', '512', '1024'] as const;
type SizeOption = (typeof SIZE_OPTIONS)[number];
const DEFAULT_SIZE: SizeOption = '256';

const ECC_OPTIONS = ['L', 'M', 'Q', 'H'] as const;
type EccOption = (typeof ECC_OPTIONS)[number];
const DEFAULT_ECC: EccOption = 'M';

export interface QrCodeGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function QrCodeGeneratorPage({ category, tool }: QrCodeGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <QrCodeGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  pngDataUrl: string | null;
  size: number | null;
  errorCorrection: string | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  pngDataUrl: null,
  size: null,
  errorCorrection: null,
  byteSize: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function QrCodeGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [size, setSize] = useState<SizeOption>(DEFAULT_SIZE);
  const [ecc, setEcc] = useState<EccOption>(DEFAULT_ECC);
  const [colorDark, setColorDark] = useState('#000000');
  const [colorLight, setColorLight] = useState('#ffffff');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await generatorsRunner.run({
      toolId: 'generators.qr_code_generator',
      toolSlug: toolFullSlug,
      inputs: {
        text,
        size: Number(size),
        error_correction: ecc,
        color_dark: colorDark.trim() || '#000000',
        color_light: colorLight.trim() || '#ffffff',
      },
    });

    if (result.ok) {
      setState({
        status: 'success',
        pngDataUrl: readString(result.outputs, 'png_data_url'),
        size: readNumber(result.outputs, 'size'),
        errorCorrection: readString(result.outputs, 'error_correction'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        pngDataUrl: null,
        size: null,
        errorCorrection: null,
        byteSize: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const showOutput =
    state.status === 'success' && state.pngDataUrl !== null && state.pngDataUrl.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="qr-code-input">{t('qr_code_generator.text_label')}</Label>
            <Textarea
              id="qr-code-input"
              data-testid="qr-code-input"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('qr_code_generator.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('qr_code_generator.text_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="qr-code-size">{t('qr_code_generator.size_label')}</Label>
              <Select value={size} onValueChange={(v) => setSize(v as SizeOption)}>
                <SelectTrigger
                  id="qr-code-size"
                  data-testid="qr-code-size"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SIZE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`qr_code_generator.size_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('qr_code_generator.size_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="qr-code-ecc">{t('qr_code_generator.ecc_label')}</Label>
              <Select value={ecc} onValueChange={(v) => setEcc(v as EccOption)}>
                <SelectTrigger
                  id="qr-code-ecc"
                  data-testid="qr-code-ecc"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ECC_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`qr_code_generator.ecc_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('qr_code_generator.ecc_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="qr-code-color-dark">
                {t('qr_code_generator.color_dark_label')}
              </Label>
              <div className="flex items-center gap-2">
                <ColorPicker
                  value={colorDark}
                  onChange={setColorDark}
                  ariaLabel={t('qr_code_generator.color_dark_label')}
                  data-testid="qr-code-color-dark-picker"
                />
                <Input
                  id="qr-code-color-dark"
                  data-testid="qr-code-color-dark"
                  value={colorDark}
                  onChange={(e) => setColorDark(e.target.value)}
                  placeholder="#000000"
                  className="font-mono text-sm"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {t('qr_code_generator.color_dark_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="qr-code-color-light">
                {t('qr_code_generator.color_light_label')}
              </Label>
              <div className="flex items-center gap-2">
                <ColorPicker
                  value={colorLight}
                  onChange={setColorLight}
                  ariaLabel={t('qr_code_generator.color_light_label')}
                  data-testid="qr-code-color-light-picker"
                />
                <Input
                  id="qr-code-color-light"
                  data-testid="qr-code-color-light"
                  value={colorLight}
                  onChange={(e) => setColorLight(e.target.value)}
                  placeholder="#ffffff"
                  className="font-mono text-sm"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {t('qr_code_generator.color_light_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="qr-code-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('qr_code_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="qr-code-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {showOutput && state.pngDataUrl !== null ? (
            <div className="space-y-3">
              <div className="flex justify-center rounded-md border bg-muted/30 p-4">
                <img
                  data-testid="qr-code-preview"
                  src={state.pngDataUrl}
                  alt={t('qr_code_generator.preview_aria', {
                    size: state.size ?? 0,
                  })}
                  className="max-h-[24rem] max-w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2">
                  <a
                    data-testid="qr-code-download"
                    href={state.pngDataUrl}
                    download="qr-code.png"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t('qr_code_generator.download_cta')}
                  </a>
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.size !== null ? (
                    <span data-testid="qr-code-size-chip">
                      {t('qr_code_generator.size_chip', { size: state.size })}
                    </span>
                  ) : null}
                  {state.errorCorrection !== null ? (
                    <span data-testid="qr-code-ecc-chip">
                      {t('qr_code_generator.ecc_chip', { level: state.errorCorrection })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="qr-code-bytes">
                      {t('qr_code_generator.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="qr-code-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="qr-code-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
