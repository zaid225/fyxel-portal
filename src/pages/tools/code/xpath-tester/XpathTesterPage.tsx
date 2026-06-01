// XPath Tester page (code.xpath_tester).
//
// Runner: { xml, xpath } → { result_type, nodes: string[], scalar: string|number|boolean|null }.
// Uses native DOMParser + document.evaluate (browser only).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE_XML = `<?xml version="1.0"?>
<library>
  <book id="1" lang="en">
    <title>The Pragmatic Programmer</title>
    <author>Andrew Hunt</author>
  </book>
  <book id="2" lang="en">
    <title>Clean Code</title>
    <author>Robert C. Martin</author>
  </book>
</library>`;

export interface XpathTesterPageProps { category: PublicCategory; tool: PublicTool; }
export default function XpathTesterPage({ category, tool }: XpathTesterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  resultType: number | null;
  nodes: string[];
  scalar: string | number | boolean | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', resultType: null, nodes: [], scalar: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function resultTypeName(t: number | null): string {
  // XPathResult enum: 0=ANY, 1=NUMBER, 2=STRING, 3=BOOLEAN, 4=UNORDERED_NODE_ITERATOR,
  // 5=ORDERED_NODE_ITERATOR, 6=UNORDERED_NODE_SNAPSHOT, 7=ORDERED_NODE_SNAPSHOT,
  // 8=ANY_UNORDERED_NODE, 9=FIRST_ORDERED_NODE
  if (t === null) return '—';
  const names: Record<number, string> = {
    0: 'ANY', 1: 'NUMBER', 2: 'STRING', 3: 'BOOLEAN',
    4: 'NODE_ITERATOR', 5: 'ORDERED_NODE_ITERATOR',
    6: 'NODE_SNAPSHOT', 7: 'ORDERED_NODE_SNAPSHOT',
    8: 'ANY_NODE', 9: 'FIRST_ORDERED_NODE',
  };
  return names[t] ?? `TYPE_${t}`;
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [xml, setXml] = useState(SAMPLE_XML);
  const [xpath, setXpath] = useState('//book/title');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.xpath_tester',
      toolSlug: toolFullSlug,
      inputs: { xml, xpath },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        resultType: typeof o.result_type === 'number' ? o.result_type : null,
        nodes: Array.isArray(o.nodes) ? (o.nodes as string[]) : [],
        scalar: (typeof o.scalar === 'string' || typeof o.scalar === 'number' || typeof o.scalar === 'boolean')
          ? o.scalar : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopyAll() {
    if (state.nodes.length === 0) return;
    try { await navigator.clipboard.writeText(state.nodes.join('\n')); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') :
    state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') :
    t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="xpath-tester-xml">{t('xpath_tester.xml_label')}</Label>
            <Textarea
              id="xpath-tester-xml" data-testid="xpath-tester-xml" rows={10} value={xml}
              onChange={(e) => setXml(e.target.value)} placeholder={t('xpath_tester.xml_placeholder')}
              className="resize-y font-mono text-xs" spellCheck={false}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="xpath-tester-xpath">{t('xpath_tester.xpath_label')}</Label>
            <Input
              id="xpath-tester-xpath" data-testid="xpath-tester-xpath" value={xpath}
              onChange={(e) => setXpath(e.target.value)} placeholder={t('xpath_tester.xpath_placeholder')}
              className="font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('xpath_tester.xpath_help')}</p>
          </div>
          <Button data-testid="xpath-tester-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Play className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('xpath_tester.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="xpath-tester-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Badge variant="outline" data-testid="xpath-tester-result-type">
                    {t('xpath_tester.type_chip', { type: resultTypeName(state.resultType) })}
                  </Badge>
                  <Badge variant={state.nodes.length > 0 ? 'default' : 'outline'} data-testid="xpath-tester-nodes-count">
                    {t('xpath_tester.nodes_chip', { count: state.nodes.length })}
                  </Badge>
                </div>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="xpath-tester-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>

              {state.scalar !== null ? (
                <div className="rounded-md border bg-muted/30 p-3 text-sm" data-testid="xpath-tester-scalar">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground mb-1">
                    {t('xpath_tester.scalar_label')}
                  </div>
                  <code className="font-mono break-all">{String(state.scalar)}</code>
                </div>
              ) : null}

              {state.nodes.length > 0 ? (
                <>
                  <div className="flex items-center justify-between">
                    <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t('xpath_tester.nodes_label')}
                    </Label>
                    <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopyAll} data-testid="xpath-tester-copy-all">
                      <Copy className="h-3.5 w-3.5" />
                      {t('shell.copy_output')}
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {state.nodes.map((node, idx) => (
                      <pre
                        key={idx}
                        data-testid={`xpath-tester-node-${idx}`}
                        className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-2 text-xs font-mono"
                      >
                        {node}
                      </pre>
                    ))}
                  </div>
                </>
              ) : state.scalar === null ? (
                <p className="text-sm text-muted-foreground" data-testid="xpath-tester-no-matches">
                  {t('xpath_tester.no_matches')}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="xpath-tester-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
