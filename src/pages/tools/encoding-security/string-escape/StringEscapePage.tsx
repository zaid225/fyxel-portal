// String Escape page (TOOL-encoding_security.string_escape — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `encoding_security-runner.stringEscape` handler.
// Escape/unescape strings in JSON, HTML, or URL formats.
//
// Runner contract: { text: string, format: 'json'|'html'|'url' (default 'json'),
// mode: 'escape'|'unescape' (default 'escape') } → { text }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['json', 'html', 'url'] as const;
const MODES = ['escape', 'unescape'] as const;
type FormatOption = (typeof FORMATS)[number];
type ModeOption = (typeof MODES)[number];

export interface StringEscapePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function StringEscapePage({ category, tool }: StringEscapePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [format, setFormat] = useState<FormatOption>('json');
  const [mode, setMode] = useState<ModeOption>('escape');
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true);
    setOutput(null);
    setError(null);
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.string_escape',
      toolSlug: toolFullSlug,
      inputs: { text, format, mode },
    });
    setRunning(false);
    setDurationMs(result.durationMs);
    if (result.ok) {
      const out = (result.outputs as Record<string, unknown>).text;
      setOutput(typeof out === 'string' ? out : null);
    } else {
      setError(result.errorMessage || t('shell.error_unknown'));
    }
  }

  async function handleCopy() {
    if (output === null) return;
    try {
      await navigator.clipboard.writeText(output);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="string-escape-text">{t('string_escape.text_label')}</Label>
            <Textarea
              id="string-escape-text"
              data-testid="string-escape-text"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('string_escape.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="string-escape-format">{t('string_escape.format_label')}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as FormatOption)}>
                <SelectTrigger id="string-escape-format" data-testid="string-escape-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMATS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {t(`string_escape.format_options.${f}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="string-escape-mode">{t('string_escape.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as ModeOption)}>
                <SelectTrigger id="string-escape-mode" data-testid="string-escape-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODES.map((m) => (
                    <SelectItem key={m} value={m}>
                      {t(`string_escape.mode_options.${m}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button
              data-testid="string-escape-run"
              size="lg"
              onClick={handleRun}
              disabled={running}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {running ? t('shell.running_cta') : t('string_escape.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error !== null ? (
        <Alert variant="destructive" data-testid="string-escape-error">
          <AlertTitle>{t('shell.error_validation')}</AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {output !== null ? (
            <>
              <pre
                data-testid="string-escape-output"
                className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button data-testid="string-escape-copy" variant="outline" size="sm" className="gap-2" onClick={handleCopy}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="string-escape-duration">
                    {t('shell.duration_ms', { ms: Math.round(durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="string-escape-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
