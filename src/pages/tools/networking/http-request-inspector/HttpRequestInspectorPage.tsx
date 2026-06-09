// HTTP Request Inspector (networking.http_request_inspector).
//
// Server-side URL tool: posts a URL (+ optional method) to the synchronous
// backend route POST /api/tools/url/http-request-inspector, which issues the
// request through the SSRF-hardened safeFetch chokepoint, follows + records the
// redirect chain, and returns status + headers + timing. Anonymous-friendly —
// the Clerk token is attached when available but is not required.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { useAuth } from '@clerk/clerk-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { api, ApiError } from '@/lib/api';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const METHODS = ['GET', 'HEAD'] as const;
type Method = (typeof METHODS)[number];

interface RedirectHop {
  url: string;
  status: number;
}

interface InspectorData {
  url: string;
  method: string;
  final_url: string;
  status: number;
  status_text: string;
  redirect_chain: RedirectHop[];
  response_headers: Record<string, string>;
  content_type: string | null;
  content_length: number | null;
  timing_ms: number;
}

interface InspectorResponse {
  success: boolean;
  data: InspectorData;
}

export interface HttpRequestInspectorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HttpRequestInspectorPage({ category, tool }: HttpRequestInspectorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

interface State {
  status: 'idle' | 'running' | 'success' | 'error';
  data: InspectorData | null;
  errorCode: string | null;
}
const INITIAL: State = { status: 'idle', data: null, errorCode: null };

function Body() {
  const { t } = useTranslation('tools');
  const { getToken } = useAuth();
  const [url, setUrl] = useState('');
  const [method, setMethod] = useState<Method>('GET');
  const [state, setState] = useState<State>(INITIAL);

  async function run() {
    const trimmed = url.trim();
    if (!trimmed) return;
    setState({ ...INITIAL, status: 'running' });
    try {
      const token = await getToken().catch(() => null);
      const res = await api.post<InspectorResponse>(
        '/api/tools/url/http-request-inspector',
        { url: trimmed, method },
        { token },
      );
      setState({ status: 'success', data: res.data, errorCode: null });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setState({ ...INITIAL, status: 'error', errorCode: code });
    }
  }

  const errorBlurb = state.errorCode
    ? t(`errors.${state.errorCode}`, { defaultValue: t('http_request_inspector.error_generic') })
    : '';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hri-url">{t('http_request_inspector.url_label')}</Label>
            <Input
              id="hri-url"
              data-testid="hri-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t('http_request_inspector.input_placeholder')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void run();
              }}
            />
            <p className="text-xs text-muted-foreground">{t('http_request_inspector.input_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="hri-method">{t('http_request_inspector.method_label')}</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as Method)}>
              <SelectTrigger id="hri-method" data-testid="hri-method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={() => void run()}
            disabled={!url.trim() || state.status === 'running'}
            size="lg"
            className="gap-2"
            data-testid="hri-run"
          >
            <Play className="h-4 w-4" />
            {state.status === 'running'
              ? t('http_request_inspector.running')
              : t('http_request_inspector.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="hri-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          <AlertDescription className="break-words text-xs">{state.errorCode}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.data ? (
            <>
              <div className="flex flex-wrap items-center gap-3" data-testid="hri-summary">
                <Badge variant="outline" className="text-base" data-testid="hri-status">
                  {state.data.status} {state.data.status_text}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {t('http_request_inspector.result_timing')}: {state.data.timing_ms}
                </span>
              </div>
              <dl className="grid grid-cols-1 gap-1 text-xs sm:grid-cols-2">
                <div className="break-all">
                  <dt className="inline font-medium text-muted-foreground">
                    {t('http_request_inspector.result_final_url')}:{' '}
                  </dt>
                  <dd className="inline">{state.data.final_url}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-muted-foreground">
                    {t('http_request_inspector.result_content_type')}:{' '}
                  </dt>
                  <dd className="inline">{state.data.content_type ?? '—'}</dd>
                </div>
                <div>
                  <dt className="inline font-medium text-muted-foreground">
                    {t('http_request_inspector.result_content_length')}:{' '}
                  </dt>
                  <dd className="inline">{state.data.content_length ?? '—'}</dd>
                </div>
              </dl>

              {state.data.redirect_chain.length > 0 ? (
                <div>
                  <h3 className="mb-2 text-sm font-medium">
                    {t('http_request_inspector.result_redirect_heading')}
                  </h3>
                  <div className="overflow-x-auto rounded-md border">
                    <Table data-testid="hri-redirects">
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('http_request_inspector.col_url')}</TableHead>
                          <TableHead>{t('http_request_inspector.col_status')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {state.data.redirect_chain.map((hop, i) => (
                          <TableRow key={`${hop.url}-${i}`}>
                            <TableCell className="break-all font-mono text-xs">{hop.url}</TableCell>
                            <TableCell className="text-xs">{hop.status}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : null}

              <div>
                <h3 className="mb-2 text-sm font-medium">
                  {t('http_request_inspector.result_headers_heading')}
                </h3>
                <div className="overflow-x-auto rounded-md border">
                  <Table data-testid="hri-headers">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('http_request_inspector.col_header')}</TableHead>
                        <TableHead>{t('http_request_inspector.col_value')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.entries(state.data.response_headers).map(([k, v]) => (
                        <TableRow key={k}>
                          <TableCell className="font-mono text-xs">{k}</TableCell>
                          <TableCell className="break-all text-xs text-muted-foreground">{v}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="hri-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
