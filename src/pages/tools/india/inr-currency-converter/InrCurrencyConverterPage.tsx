// INR Currency Converter (india.inr_currency_converter) — server-bound (forex API).
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { amountSchema } from '@/lib/schemas/tool-input';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'CNY', 'CHF', 'NZD', 'SAR'];

export interface InrCurrencyConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function InrCurrencyConverterPage({ category, tool }: InrCurrencyConverterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [amount, setAmount] = useState('1000');
  const [from, setFrom] = useState('INR');
  const [to, setTo] = useState('USD');
  // `amount` is a coerced number (amountSchema outputs `number`), which
  // doesn't fit useToolTextForm's `T extends Record<string, string>`
  // constraint — validated separately via a plain `amountSchema.safeParse`
  // on local state, same pattern as port-checker's `port` field.
  const amountResult = useMemo(() => amountSchema.safeParse(amount), [amount]);
  const amountErrorKey = amountResult.success ? undefined : (amountResult.error.issues[0]?.message as string | undefined);

  return (
    <ProxyToolShell
      toolId="india.inr_currency_converter"
      toolFullSlug={slug}
      testidPrefix="icc"
      canRun={amountResult.success}
      buildInputs={() => ({ amount: amountResult.success ? amountResult.data : Number(amount), from, to })}
      inputs={
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="icc-a" className={cn(amountErrorKey && 'text-destructive')}>{t('inr_currency_converter.amount_label')}</Label>
            <Input
              id="icc-a"
              data-testid="icc-a"
              type="number"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={Boolean(amountErrorKey) || undefined}
            />
            {amountErrorKey ? (
              <p className="text-[0.8rem] font-medium text-destructive" role="alert" data-testid="icc-a-error">
                {t(`shell.validation_${amountErrorKey}`)}
              </p>
            ) : null}
          </div>
          <div className="space-y-2"><Label htmlFor="icc-f">{t('inr_currency_converter.from_label')}</Label>
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger id="icc-f" data-testid="icc-f"><SelectValue /></SelectTrigger>
              <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-2"><Label htmlFor="icc-t">{t('inr_currency_converter.to_label')}</Label>
            <Select value={to} onValueChange={setTo}>
              <SelectTrigger id="icc-t" data-testid="icc-t"><SelectValue /></SelectTrigger>
              <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select></div>
        </div>
      }
      renderOutputs={(outputs) => {
        const converted = outputs.converted as number | undefined;
        const rate = outputs.rate as number | undefined;
        const asOf = outputs.as_of as string | undefined;
        const outTo = (outputs.to as string | undefined) ?? to;
        const outFrom = (outputs.from as string | undefined) ?? from;
        return (
          <div className="space-y-3">
            <p className="font-mono text-4xl font-semibold tabular-nums" data-testid="icc-out">
              {converted?.toLocaleString('en-IN', { maximumFractionDigits: 4 })} {outTo}
            </p>
            {rate !== undefined ? (
              <p className="text-sm text-muted-foreground" data-testid="icc-rate">
                {t('inr_currency_converter.rate_label', { from: outFrom, to: outTo, rate: rate.toFixed(6) })}
              </p>
            ) : null}
            {asOf ? (
              <p className="text-xs text-muted-foreground" data-testid="icc-as-of">
                {t('inr_currency_converter.as_of_label', { date: asOf })}
              </p>
            ) : null}
          </div>
        );
      }}
    />
  );
}
