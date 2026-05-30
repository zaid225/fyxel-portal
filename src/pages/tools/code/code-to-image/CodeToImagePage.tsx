// Code to Image page (TOOL-code.code_to_image — phase-5-tool-builds-p1).
//
// Thin UI on the freshly-promoted `code-runner.codeToImage` handler. The
// runner builds an offscreen styled `<pre><code>` element, lazy-imports
// html2canvas (~50 KB), rasterises it, and returns a PNG dataURL.
//
// Runner contract (`src/lib/runners/code-runner.ts:codeToImage`):
//   - Required `code: string`. Missing → VALIDATION_FAILED.
//   - Optional `theme: 'dark'|'light'` (default 'dark').
//   - Optional `language: string` (display-only Badge, default 'javascript').
//   - Optional `font_size: number` (clamped 10..28, default 14).
//   - Optional `padding: number` (clamped 8..64, default 32).
//   - Optional `background: string` (CSS color or 'transparent', defaults
//     to theme-appropriate).
//   - Output: { png_data_url, width, height, byte_size, theme, language,
//     font_size }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Download } from 'lucide-react';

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
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// 2026-05-30: theme expanded from dark/light to 5 syntax-highlighting themes
// (github-dark, github-light, monokai, dracula, nord). Legacy 'dark'/'light'
// values are still accepted by the runner so URLs / saved drafts don't break.
const THEME_OPTIONS = ['github-dark', 'github-light', 'monokai', 'dracula', 'nord'] as const;
type ThemeOption = (typeof THEME_OPTIONS)[number];

const LANGUAGE_OPTIONS = [
  'javascript',
  'typescript',
  'python',
  'go',
  'rust',
  'java',
  'csharp',
  'ruby',
  'php',
  'swift',
  'html',
  'css',
  'json',
  'bash',
  'sql',
  'yaml',
  'markdown',
  'other',
] as const;
type LanguageOption = (typeof LANGUAGE_OPTIONS)[number];

export interface CodeToImagePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CodeToImagePage({ category, tool }: CodeToImagePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CodeToImageBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  pngDataUrl: string | null;
  width: number | null;
  height: number | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  pngDataUrl: null,
  width: null,
  height: null,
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

function CodeToImageBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [code, setCode] = useState('');
  const [theme, setTheme] = useState<ThemeOption>('github-dark');
  const [language, setLanguage] = useState<LanguageOption>('javascript');
  const [fontSize, setFontSize] = useState(14);
  const [padding, setPadding] = useState(32);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.code_to_image',
      toolSlug: toolFullSlug,
      inputs: {
        code,
        theme,
        language,
        font_size: fontSize,
        padding,
      },
    });
    if (result.ok) {
      setState({
        status: 'success',
        pngDataUrl: readString(result.outputs, 'png_data_url'),
        width: readNumber(result.outputs, 'width'),
        height: readNumber(result.outputs, 'height'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        pngDataUrl: null,
        width: null,
        height: null,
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
    state.status === 'success' &&
    state.pngDataUrl !== null &&
    state.pngDataUrl.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code-to-image-code">
              {t('code_to_image.code_label')}
            </Label>
            <Textarea
              id="code-to-image-code"
              data-testid="code-to-image-code"
              rows={10}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('code_to_image.code_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('code_to_image.code_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="code-to-image-theme">
                {t('code_to_image.theme_label')}
              </Label>
              <Select value={theme} onValueChange={(v) => setTheme(v as ThemeOption)}>
                <SelectTrigger id="code-to-image-theme" data-testid="code-to-image-theme">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THEME_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`code_to_image.theme_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-to-image-language">
                {t('code_to_image.language_label')}
              </Label>
              <Select
                value={language}
                onValueChange={(v) => setLanguage(v as LanguageOption)}
              >
                <SelectTrigger
                  id="code-to-image-language"
                  data-testid="code-to-image-language"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-to-image-font-size">
                {t('code_to_image.font_size_label')}
              </Label>
              <Input
                id="code-to-image-font-size"
                data-testid="code-to-image-font-size"
                type="number"
                min={10}
                max={28}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value) || 14)}
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-to-image-padding">
                {t('code_to_image.padding_label')}
              </Label>
              <Input
                id="code-to-image-padding"
                data-testid="code-to-image-padding"
                type="number"
                min={8}
                max={64}
                value={padding}
                onChange={(e) => setPadding(Number(e.target.value) || 32)}
                className="font-mono"
              />
            </div>
          </div>
          <div>
            <Button
              data-testid="code-to-image-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('code_to_image.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="code-to-image-error">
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
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" data-testid="code-to-image-lang-badge">
                  {language}
                </Badge>
                <Badge
                  variant="outline"
                  className="bg-slate-900/10 text-slate-700 dark:text-slate-300"
                  data-testid="code-to-image-theme-badge"
                >
                  {theme}
                </Badge>
              </div>
              <div className="flex justify-center rounded-md border bg-muted/20 p-4">
                <img
                  data-testid="code-to-image-preview"
                  src={state.pngDataUrl}
                  alt={t('code_to_image.preview_aria', {
                    width: state.width ?? 0,
                    height: state.height ?? 0,
                  })}
                  className="max-h-[32rem] max-w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2">
                  <a
                    data-testid="code-to-image-download"
                    href={state.pngDataUrl}
                    download="code.png"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t('code_to_image.download_cta')}
                  </a>
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.width !== null && state.height !== null ? (
                    <span data-testid="code-to-image-dimensions">
                      {t('code_to_image.dimensions_chip', {
                        width: state.width,
                        height: state.height,
                      })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="code-to-image-bytes">
                      {t('code_to_image.bytes_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="code-to-image-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="code-to-image-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

