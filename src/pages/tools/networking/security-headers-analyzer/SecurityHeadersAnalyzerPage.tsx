// Security Headers Analyzer (networking.security_headers_analyzer).
//
// Server-side URL tool: posts a URL to the synchronous backend route
// POST /api/tools/url/security-headers-analyzer, which fetches the target
// (through the SSRF-hardened safeFetch chokepoint) and grades the presence /
// quality of common security headers. Anonymous-friendly — the Clerk token is
// attached when available but is not required.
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { api, ApiError } from '@/lib/api';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type Grade = 'pass' | 'warn' | 'fail';

interface HeaderCheck {
  key: string;
  present: boolean;
  grade: Grade;
  detail: string;
}

interface AnalyzerData {
  url: string;
  final_url: string;
  status: number;
  headers: Record<string, string>;
  checks: HeaderCheck[];
  score: number;
  grade: string;
}

interface AnalyzerResponse {
  success: boolean;
  data: AnalyzerData;
}

export interface SecurityHeadersAnalyzerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function SecurityHeadersAnalyzerPage({ category, tool }: SecurityHeadersAnalyzerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

interface State {
  status: 'idle' | 'running' | 'success' | 'error';
  data: AnalyzerData | null;
  errorCode: string | null;
}
const INITIAL: State = { status: 'idle', data: null, errorCode: null };

const GRADE_VARIANT: Record<Grade, 'default' | 'secondary' | 'destructive'> = {
  pass: 'default',
  warn: 'secondary',
  fail: 'destructive',
};

function Body() {
  const { t } = useTranslation('tools');
  const { getToken } = useAuth();
  const [url, setUrl] = useState('');
  const [state, setState] = useState<State>(INITIAL);

  async function run() {
    const trimmed = url.trim();
    if (!trimmed) return;
    setState({ ...INITIAL, status: 'running' });
    try {
      const token = await getToken().catch(() => null);
      const res = await api.post<AnalyzerResponse>(
        '/api/tools/url/security-headers-analyzer',
        { url: trimmed },
        { token },
      );
      setState({ status: 'success', data: res.data, errorCode: null });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      setState({ ...INITIAL, status: 'error', errorCode: code });
    }
  }

  const errorBlurb = state.errorCode
    ? t(`errors.${state.errorCode}`, { defaultValue: t('security_headers_analyzer.error_generic') })
    : '';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sha-url">{t('security_headers_analyzer.url_label')}</Label>
            <Input
              id="sha-url"
              data-testid="sha-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t('security_headers_analyzer.input_placeholder')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void run();
              }}
            />
            <p className="text-xs text-muted-foreground">{t('security_headers_analyzer.input_help')}</p>
          </div>
          <Button
            onClick={() => void run()}
            disabled={!url.trim() || state.status === 'running'}
            size="lg"
            className="gap-2"
            data-testid="sha-run"
          >
            <Play className="h-4 w-4" />
            {state.status === 'running'
              ? t('security_headers_analyzer.running')
              : t('security_headers_analyzer.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sha-error">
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
              <div className="flex flex-wrap items-center gap-4" data-testid="sha-summary">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums" data-testid="sha-score">
                    {state.data.score}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t('security_headers_analyzer.result_score')}
                  </span>
                </div>
                <Badge variant="outline" className="text-base" data-testid="sha-grade">
                  {t('security_headers_analyzer.result_grade')}: {state.data.grade}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {t('security_headers_analyzer.result_status')}: {state.data.status}
                </span>
              </div>
              <p className="break-all text-xs text-muted-foreground">
                {t('security_headers_analyzer.result_final_url')}: {state.data.final_url}
              </p>

              <div>
                <h3 className="mb-2 text-sm font-medium">
                  {t('security_headers_analyzer.result_checks_heading')}
                </h3>
                <div className="overflow-x-auto rounded-md border">
                  <Table data-testid="sha-checks">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('security_headers_analyzer.col_header')}</TableHead>
                        <TableHead>{t('security_headers_analyzer.col_status')}</TableHead>
                        <TableHead>{t('security_headers_analyzer.col_detail')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {state.data.checks.map((check) => (
                        <TableRow key={check.key}>
                          <TableCell className="font-mono text-xs">{check.key}</TableCell>
                          <TableCell>
                            <Badge variant={GRADE_VARIANT[check.grade]}>
                              {t(`security_headers_analyzer.grade_${check.grade}`)}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{check.detail}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="sha-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
