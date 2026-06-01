// UUID v5 Generator page (TOOL-encoding_security.uuid_v5_generator).
//
// Thin UI on the freshly-promoted `encoding_security-runner.uuidV5Generator`
// handler. Lazy-imports the `uuid` package's v5() (HMAC-SHA1 over namespace+name).
//
// Runner contract:
//   - Required `name: string`. Missing → VALIDATION_FAILED.
//   - Optional `namespace: 'URL'|'DNS'|'OID'|'X500'|<custom UUID>` (default URL).
//   - Optional `count: number` (1..50, default 1). Generates `name#0`, `name#1`, etc.
//   - Output: `{ uuid, uuids[], count, namespace }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Fingerprint } from 'lucide-react';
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
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const NAMESPACE_PRESETS = ['URL', 'DNS', 'OID', 'X500'] as const;
type NamespacePreset = (typeof NAMESPACE_PRESETS)[number];

export interface UuidV5GeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function UuidV5GeneratorPage({ category, tool }: UuidV5GeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UuidV5GeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  uuids: string[] | null;
  namespace: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  uuids: null,
  namespace: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(o: unknown, k: string): string | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : null;
}

function readStringArray(o: unknown, k: string): string[] | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  if (!Array.isArray(v)) return null;
  return v.map((x) => (typeof x === 'string' ? x : String(x)));
}

function UuidV5GeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [name, setName] = useState('');
  const [namespacePreset, setNamespacePreset] = useState<NamespacePreset>('URL');
  const [count, setCount] = useState(1);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.uuid_v5_generator',
      toolSlug: toolFullSlug,
      inputs: { name, namespace: namespacePreset, count },
    });
    if (result.ok) {
      setState({
        status: 'success',
        uuids: readStringArray(result.outputs, 'uuids'),
        namespace: readString(result.outputs, 'namespace'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        uuids: null,
        namespace: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  async function handleCopyAll() {
    if (state.uuids === null) return;
    handleCopy(state.uuids.join('\n'));
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.uuids !== null && state.uuids.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="uuid-v5-name">{t('uuid_v5_generator.name_label')}</Label>
            <Input
              id="uuid-v5-name"
              data-testid="uuid-v5-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('uuid_v5_generator.name_placeholder')}
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              {t('uuid_v5_generator.name_help')}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="uuid-v5-namespace">
                {t('uuid_v5_generator.namespace_label')}
              </Label>
              <Select
                value={namespacePreset}
                onValueChange={(v) => setNamespacePreset(v as NamespacePreset)}
              >
                <SelectTrigger
                  id="uuid-v5-namespace"
                  data-testid="uuid-v5-namespace"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {NAMESPACE_PRESETS.map((ns) => (
                    <SelectItem key={ns} value={ns}>
                      {t(`uuid_v5_generator.namespace_options.${ns}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('uuid_v5_generator.namespace_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="uuid-v5-count">{t('uuid_v5_generator.count_label')}</Label>
              <Input
                id="uuid-v5-count"
                data-testid="uuid-v5-count"
                type="number"
                min={1}
                max={50}
                value={count}
                onChange={(e) => setCount(Number(e.target.value) || 1)}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t('uuid_v5_generator.count_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="uuid-v5-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('uuid_v5_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="uuid-v5-error">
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
          {showOutput && state.uuids !== null ? (
            <>
              <div className="space-y-1.5" data-testid="uuid-v5-output">
                {state.uuids.map((u, i) => (
                  <div
                    key={`${u}-${i}`}
                    className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-1.5"
                    data-testid={`uuid-v5-row-${i}`}
                  >
                    <span className="text-xs text-muted-foreground w-8 tabular-nums">
                      {i + 1}.
                    </span>
                    <code className="flex-1 break-all font-mono text-sm">{u}</code>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => handleCopy(u)}
                      aria-label={`Copy UUID ${i + 1}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="uuid-v5-copy-all"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopyAll}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('uuid_v5_generator.copy_all_cta')}
                </Button>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {state.namespace !== null ? (
                    <Badge
                      variant="outline"
                      className="font-mono"
                      data-testid="uuid-v5-namespace-badge"
                    >
                      {state.namespace}
                    </Badge>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="uuid-v5-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="uuid-v5-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
