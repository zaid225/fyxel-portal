// Fraction ↔ Decimal Converter (student.fraction_decimal_converter).
//
// Three modes:
//   1. Fraction → Decimal (e.g. 3/4 → 0.75; supports mixed numbers "1 3/4")
//   2. Decimal → Fraction (e.g. 0.75 → 3/4; finds best low-denominator approximation
//      via the Stern–Brocot tree for repeating decimals)
//   3. Simplify (e.g. 6/8 → 3/4 via GCD reduction)
//
// Pure client-side, no library deps. All math is BigInt for any size that
// fits Number; we keep Number for the decimal display.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightLeft, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return a;
}

interface Fraction { num: number; den: number; }

function simplify(f: Fraction): Fraction {
  if (f.den === 0) return f;
  const g = gcd(f.num, f.den);
  return { num: f.num / g, den: f.den / g };
}

// Parse "3/4" or "1 3/4" or "5" → Fraction.
function parseFraction(input: string): Fraction | null {
  const s = input.trim();
  if (s === '') return null;
  // Mixed: "1 3/4"
  const mixedMatch = /^(-?\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(s);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (!Number.isInteger(whole) || !Number.isInteger(num) || !Number.isInteger(den) || den === 0) return null;
    const sign = whole < 0 ? -1 : 1;
    const absWhole = Math.abs(whole);
    return { num: sign * (absWhole * den + num), den };
  }
  // Simple fraction "3/4"
  const fracMatch = /^(-?\d+)\s*\/\s*(\d+)$/.exec(s);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (!Number.isInteger(num) || !Number.isInteger(den)) return null;
    // Keep den=0 so callers can show the specific "Denominator cannot be zero"
    // message — returning null here made those zero_div branches dead code and
    // "1/0" showed only the generic parse error.
    return { num, den };
  }
  // Plain integer "5"
  const intMatch = /^-?\d+$/.exec(s);
  if (intMatch) {
    const n = Number(s);
    if (Number.isInteger(n)) return { num: n, den: 1 };
  }
  return null;
}

// Decimal → Fraction via Stern–Brocot tree. Finds the best rational
// approximation within `tolerance` (default 1e-9 → exact for terminating
// decimals; tight enough for most repeating ones at typical input lengths).
function decimalToFraction(value: number, tolerance: number = 1e-9): Fraction | null {
  if (!Number.isFinite(value)) return null;
  if (value === 0) return { num: 0, den: 1 };
  const sign = value < 0 ? -1 : 1;
  let x = Math.abs(value);
  // Stern–Brocot search
  let a = 0, b = 1, c = 1, d = 0;
  for (let i = 0; i < 100; i += 1) {
    const mediantNum = a + c;
    const mediantDen = b + d;
    const mediant = mediantNum / mediantDen;
    if (Math.abs(mediant - x) < tolerance) {
      return { num: sign * mediantNum, den: mediantDen };
    }
    if (x > mediant) {
      a = mediantNum;
      b = mediantDen;
    } else {
      c = mediantNum;
      d = mediantDen;
    }
    if (mediantDen > 1e9) break;
  }
  // Fallback: rational with 9-digit denominator
  const den = 1_000_000_000;
  return simplify({ num: sign * Math.round(x * den), den });
}

function formatFraction(f: Fraction): string {
  if (f.den === 1) return String(f.num);
  return `${f.num}/${f.den}`;
}

function formatMixed(f: Fraction): string | null {
  if (f.den === 1) return null;
  const absNum = Math.abs(f.num);
  if (absNum < f.den) return null;
  const whole = Math.trunc(f.num / f.den);
  const rem = absNum - Math.abs(whole) * f.den;
  if (rem === 0) return String(whole);
  return `${whole} ${rem}/${f.den}`;
}

export interface FractionDecimalConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function FractionDecimalConverterPage({ category, tool }: FractionDecimalConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<'frac2dec' | 'dec2frac' | 'simplify'>('frac2dec');
  const [fracInput, setFracInput] = useState('3/4');
  const [decInput, setDecInput] = useState('0.75');
  const [simplifyInput, setSimplifyInput] = useState('6/8');

  const fracResult = useMemo(() => {
    const f = parseFraction(fracInput);
    if (f === null) return { ok: false as const, error: 'parse' };
    if (f.den === 0) return { ok: false as const, error: 'zero_div' };
    const decimal = f.num / f.den;
    const simplified = simplify(f);
    return { ok: true as const, decimal, simplified, mixed: formatMixed(simplified) };
  }, [fracInput]);

  const decResult = useMemo(() => {
    const n = Number(decInput);
    if (!Number.isFinite(n)) return { ok: false as const, error: 'parse' };
    const f = decimalToFraction(n);
    if (f === null) return { ok: false as const, error: 'parse' };
    const simplified = simplify(f);
    return { ok: true as const, fraction: simplified, mixed: formatMixed(simplified) };
  }, [decInput]);

  const simplifyResult = useMemo(() => {
    const f = parseFraction(simplifyInput);
    if (f === null) return { ok: false as const, error: 'parse' };
    if (f.den === 0) return { ok: false as const, error: 'zero_div' };
    const simplified = simplify(f);
    const reduced = simplified.num !== f.num || simplified.den !== f.den;
    return { ok: true as const, simplified, reduced, mixed: formatMixed(simplified) };
  }, [simplifyInput]);

  function copyText(text: string) {
    navigator.clipboard.writeText(text).then(
      () => toast.success(t('shell.copied', { defaultValue: 'Copied' })),
      () => toast.error(t('shell.copy_failed', { defaultValue: 'Copy failed' })),
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('fraction_decimal_converter.heading', { defaultValue: 'Fraction ↔ Decimal' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
            <TabsList className="grid grid-cols-3 w-full" data-testid="fdc-tabs">
              <TabsTrigger value="frac2dec" data-testid="fdc-tab-frac2dec">
                {t('fraction_decimal_converter.tab_frac2dec', { defaultValue: 'Fraction → Decimal' })}
              </TabsTrigger>
              <TabsTrigger value="dec2frac" data-testid="fdc-tab-dec2frac">
                {t('fraction_decimal_converter.tab_dec2frac', { defaultValue: 'Decimal → Fraction' })}
              </TabsTrigger>
              <TabsTrigger value="simplify" data-testid="fdc-tab-simplify">
                {t('fraction_decimal_converter.tab_simplify', { defaultValue: 'Simplify' })}
              </TabsTrigger>
            </TabsList>

            {/* Fraction → Decimal */}
            <TabsContent value="frac2dec" className="space-y-3 mt-4">
              <div className="space-y-1.5">
                <Label htmlFor="fdc-frac">{t('fraction_decimal_converter.frac_label', { defaultValue: 'Fraction (e.g. 3/4 or 1 3/4)' })}</Label>
                <Input
                  id="fdc-frac"
                  data-testid="fdc-frac-input"
                  value={fracInput}
                  onChange={(e) => setFracInput(e.target.value)}
                  placeholder="3/4"
                />
              </div>
              {fracResult.ok ? (
                <div className="rounded-md border p-4 bg-primary/5" data-testid="fdc-frac-result">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('fraction_decimal_converter.decimal_label', { defaultValue: 'Decimal' })}
                  </div>
                  <div className="text-3xl font-mono tabular-nums" data-testid="fdc-frac-result-value">
                    {fracResult.decimal}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {t('fraction_decimal_converter.simplified', { defaultValue: 'Simplified' })}: {formatFraction(fracResult.simplified)}
                    </Badge>
                    {fracResult.mixed ? (
                      <Badge variant="outline" data-testid="fdc-frac-mixed">
                        {t('fraction_decimal_converter.mixed', { defaultValue: 'Mixed' })}: {fracResult.mixed}
                      </Badge>
                    ) : null}
                    <Button variant="ghost" size="sm" className="ml-auto gap-1.5" onClick={() => copyText(String(fracResult.decimal))} data-testid="fdc-frac-copy">
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('shell.copy_output', { defaultValue: 'Copy' })}
                    </Button>
                  </div>
                </div>
              ) : (
                <Alert variant="destructive" data-testid="fdc-frac-error">
                  <AlertDescription>
                    {fracResult.error === 'zero_div'
                      ? t('fraction_decimal_converter.zero_div', { defaultValue: 'Denominator cannot be zero.' })
                      : t('fraction_decimal_converter.parse_error', { defaultValue: 'Could not parse — use 3/4 or 1 3/4 form.' })}
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>

            {/* Decimal → Fraction */}
            <TabsContent value="dec2frac" className="space-y-3 mt-4">
              <div className="space-y-1.5">
                <Label htmlFor="fdc-dec">{t('fraction_decimal_converter.dec_label', { defaultValue: 'Decimal (e.g. 0.75)' })}</Label>
                <Input
                  id="fdc-dec"
                  data-testid="fdc-dec-input"
                  value={decInput}
                  onChange={(e) => setDecInput(e.target.value)}
                  inputMode="decimal"
                  placeholder="0.75"
                />
              </div>
              {decResult.ok ? (
                <div className="rounded-md border p-4 bg-primary/5" data-testid="fdc-dec-result">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('fraction_decimal_converter.fraction_label', { defaultValue: 'Fraction' })}
                  </div>
                  <div className="text-3xl font-mono tabular-nums" data-testid="fdc-dec-result-value">
                    {formatFraction(decResult.fraction)}
                  </div>
                  {decResult.mixed ? (
                    <div className="mt-2">
                      <Badge variant="outline">
                        {t('fraction_decimal_converter.mixed', { defaultValue: 'Mixed' })}: {decResult.mixed}
                      </Badge>
                    </div>
                  ) : null}
                  <div className="mt-2 flex justify-end">
                    <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => copyText(formatFraction(decResult.fraction))} data-testid="fdc-dec-copy">
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('shell.copy_output', { defaultValue: 'Copy' })}
                    </Button>
                  </div>
                </div>
              ) : (
                <Alert variant="destructive" data-testid="fdc-dec-error">
                  <AlertDescription>
                    {t('fraction_decimal_converter.parse_error_decimal', { defaultValue: 'Enter a valid decimal (e.g. 0.5, -1.25, 3.14).' })}
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>

            {/* Simplify */}
            <TabsContent value="simplify" className="space-y-3 mt-4">
              <div className="space-y-1.5">
                <Label htmlFor="fdc-simplify">{t('fraction_decimal_converter.simplify_label', { defaultValue: 'Fraction to simplify (e.g. 6/8)' })}</Label>
                <Input
                  id="fdc-simplify"
                  data-testid="fdc-simplify-input"
                  value={simplifyInput}
                  onChange={(e) => setSimplifyInput(e.target.value)}
                  placeholder="6/8"
                />
              </div>
              {simplifyResult.ok ? (
                <div className="rounded-md border p-4 bg-primary/5" data-testid="fdc-simplify-result">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('fraction_decimal_converter.simplified', { defaultValue: 'Simplified' })}
                  </div>
                  <div className="text-3xl font-mono tabular-nums" data-testid="fdc-simplify-result-value">
                    {formatFraction(simplifyResult.simplified)}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {!simplifyResult.reduced ? (
                      <Badge variant="outline" data-testid="fdc-already-simplified">
                        {t('fraction_decimal_converter.already_simplified', { defaultValue: 'Already in simplest form' })}
                      </Badge>
                    ) : null}
                    {simplifyResult.mixed ? (
                      <Badge variant="outline">
                        {t('fraction_decimal_converter.mixed', { defaultValue: 'Mixed' })}: {simplifyResult.mixed}
                      </Badge>
                    ) : null}
                    <Button variant="ghost" size="sm" className="ml-auto gap-1.5" onClick={() => copyText(formatFraction(simplifyResult.simplified))} data-testid="fdc-simplify-copy">
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('shell.copy_output', { defaultValue: 'Copy' })}
                    </Button>
                  </div>
                </div>
              ) : (
                <Alert variant="destructive" data-testid="fdc-simplify-error">
                  <AlertDescription>
                    {simplifyResult.error === 'zero_div'
                      ? t('fraction_decimal_converter.zero_div', { defaultValue: 'Denominator cannot be zero.' })
                      : t('fraction_decimal_converter.parse_error', { defaultValue: 'Could not parse — use 3/4 or 1 3/4 form.' })}
                  </AlertDescription>
                </Alert>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
