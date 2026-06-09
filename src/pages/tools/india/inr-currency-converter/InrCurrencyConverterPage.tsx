// INR Currency Converter (india.inr_currency_converter) — server-bound (forex API).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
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
  return (
    <ProxyToolShell
      toolId="india.inr_currency_converter"
      toolFullSlug={slug}
      testidPrefix="icc"
      canRun={Number(amount) > 0}
      buildInputs={() => ({ amount: Number(amount), from, to })}
      inputs={
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2"><Label htmlFor="icc-a">{t('inr_currency_converter.amount_label')}</Label>
            <Input id="icc-a" data-testid="icc-a" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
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
        return (
          <div className="space-y-3">
            <p className="font-mono text-4xl font-semibold tabular-nums" data-testid="icc-out">
              {converted?.toLocaleString('en-IN', { maximumFractionDigits: 4 })} {to}
            </p>
            {rate ? <p className="text-sm text-muted-foreground">{t('inr_currency_converter.rate_label', { from, to, rate: rate.toFixed(6) })}</p> : null}
            {asOf ? <p className="text-xs text-muted-foreground">{t('inr_currency_converter.as_of_label', { date: asOf })}</p> : null}
          </div>
        );
      }}
    />
  );
}
