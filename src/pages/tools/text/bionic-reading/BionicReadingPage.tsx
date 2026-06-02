// Bionic Reading page (text.bionic_reading).
//
// No-controls page with HTML output. The runner returns pre-escaped HTML
// (it wraps the first ~40% of each word in <b> and escapes &<>"' on the
// raw user text BEFORE wrapping), so it's safe to render via
// dangerouslySetInnerHTML. Two output panels: a rendered preview + the
// raw HTML markup for copy-paste into another doc. Runner: { text } →
// { html }.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';
import DOMPurify, { type Config } from 'dompurify';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Allowlist: the runner only ever emits <b> wrapping pre-escaped text. We
// scope DOMPurify to that exact subset so any future runner regression
// or in-flight tampering cannot inject anything else (script tags, event
// handlers, data:/javascript: URLs, style sinks, etc).
const BIONIC_SANITIZE_OPTS: Config = {
  ALLOWED_TAGS: ['b'],
  ALLOWED_ATTR: [],
};

export interface BionicReadingPageProps { category: PublicCategory; tool: PublicTool; }
export default function BionicReadingPage({ category, tool }: BionicReadingPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  html: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', html: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', html: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.bionic_reading',
      toolSlug: toolFullSlug,
      inputs: { text },
    });
    if (result.ok) {
      const html = typeof result.outputs.html === 'string' ? result.outputs.html : '';
      setState({ status: 'success', html, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', html: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.html === null) return;
    try { await navigator.clipboard.writeText(state.html); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  // Defense in depth: even though the runner pre-escapes user text before
  // wrapping in <b>, sanitize on the page side too. Anything outside the
  // <b>-only allowlist is stripped before injection.
  const safeHtml = useMemo(
    () => (state.html === null ? '' : DOMPurify.sanitize(state.html, BIONIC_SANITIZE_OPTS)),
    [state.html],
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bionic-reading-text">{t('bionic_reading.text_label')}</Label>
            <Textarea id="bionic-reading-text" data-testid="bionic-reading-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('bionic_reading.text_placeholder')}
              className="resize-y" />
            <p className="text-xs text-muted-foreground">{t('bionic_reading.help')}</p>
          </div>
          <div>
            <Button data-testid="bionic-reading-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="bionic-reading-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('bionic_reading.preview_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.html !== null ? (
            <div
              data-testid="bionic-reading-preview"
              className="rounded-md border bg-muted/30 p-4 text-base leading-relaxed whitespace-pre-wrap"
              // eslint-disable-next-line react/no-danger -- runner pre-escapes user text + DOMPurify allowlists <b> only
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="bionic-reading-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
      {state.status === 'success' && state.html !== null ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('bionic_reading.markup_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <pre data-testid="bionic-reading-markup"
              className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-xs font-mono">
              {state.html}
            </pre>
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={handleCopy} data-testid="bionic-reading-copy" className="gap-2">
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t('bionic_reading.copy_html')}
              </Button>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="bionic-reading-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
