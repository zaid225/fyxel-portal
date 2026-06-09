// Percentage & Grade Calculator (student.percentage_grade_calculator).
//
// Marks ÷ total → percentage → letter grade across multiple grading systems
// (US, UK, India, Australia). Pure client-side, no library deps.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Percent } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type System = 'us' | 'uk' | 'india' | 'australia';

interface GradeBucket { min: number; letter: string; label: string; cls: string; }

const GRADE_SYSTEMS: Record<System, GradeBucket[]> = {
  us: [
    { min: 90, letter: 'A', label: 'Excellent', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
    { min: 80, letter: 'B', label: 'Good', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
    { min: 70, letter: 'C', label: 'Satisfactory', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
    { min: 60, letter: 'D', label: 'Passing', cls: 'border-orange-500/40 text-orange-700 dark:text-orange-300' },
    { min: 0, letter: 'F', label: 'Fail', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  ],
  uk: [
    { min: 70, letter: '1st', label: 'First-class honours', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
    { min: 60, letter: '2:1', label: 'Upper second-class honours', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
    { min: 50, letter: '2:2', label: 'Lower second-class honours', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
    { min: 40, letter: '3rd', label: 'Third-class honours', cls: 'border-orange-500/40 text-orange-700 dark:text-orange-300' },
    { min: 0, letter: 'Fail', label: 'Fail', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  ],
  india: [
    { min: 90, letter: 'A+', label: 'Outstanding', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
    { min: 80, letter: 'A', label: 'Excellent', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
    { min: 70, letter: 'B+', label: 'Very Good', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
    { min: 60, letter: 'B', label: 'Good', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
    { min: 50, letter: 'C', label: 'Average', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
    { min: 40, letter: 'D', label: 'Pass', cls: 'border-orange-500/40 text-orange-700 dark:text-orange-300' },
    { min: 0, letter: 'F', label: 'Fail', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  ],
  australia: [
    { min: 85, letter: 'HD', label: 'High Distinction', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
    { min: 75, letter: 'D', label: 'Distinction', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
    { min: 65, letter: 'Cr', label: 'Credit', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
    { min: 50, letter: 'P', label: 'Pass', cls: 'border-orange-500/40 text-orange-700 dark:text-orange-300' },
    { min: 0, letter: 'F', label: 'Fail', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  ],
};

function gradeFor(percent: number, system: System): GradeBucket {
  const buckets = GRADE_SYSTEMS[system];
  return buckets.find((b) => percent >= b.min) ?? buckets[buckets.length - 1]!;
}

export interface PercentageGradeCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function PercentageGradeCalculatorPage({ category, tool }: PercentageGradeCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [marks, setMarks] = useState('');
  const [total, setTotal] = useState('100');
  const [system, setSystem] = useState<System>('us');

  const result = useMemo(() => {
    // Treat empty string as no-input — `Number('')` is 0 which would
    // otherwise compute 0%/F and hide the empty state.
    if (marks.trim() === '' || total.trim() === '') return null;
    const m = Number(marks);
    const tot = Number(total);
    if (!Number.isFinite(m) || !Number.isFinite(tot) || tot <= 0 || m < 0) return null;
    const pct = Math.max(0, Math.min(100, (m / tot) * 100));
    const grade = gradeFor(pct, system);
    return { pct, grade, marks: m, total: tot };
  }, [marks, total, system]);

  function handleCopy() {
    if (!result) return;
    const lines = [
      `${t('percentage_grade_calculator.marks_label', { defaultValue: 'Marks' })}: ${result.marks} / ${result.total}`,
      `${t('percentage_grade_calculator.percentage_label', { defaultValue: 'Percentage' })}: ${result.pct.toFixed(2)}%`,
      `${t('percentage_grade_calculator.grade_label', { defaultValue: 'Grade' })}: ${result.grade.letter} (${result.grade.label})`,
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => toast.success(t('shell.copied', { defaultValue: 'Copied' })),
      () => toast.error(t('shell.copy_failed', { defaultValue: 'Copy failed' })),
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Percent className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('percentage_grade_calculator.input_heading', { defaultValue: 'Marks' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pgc-marks">{t('percentage_grade_calculator.marks_label', { defaultValue: 'Marks scored' })}</Label>
              <Input
                id="pgc-marks"
                data-testid="pgc-marks"
                value={marks}
                onChange={(e) => setMarks(e.target.value)}
                inputMode="decimal"
                placeholder="85"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pgc-total">{t('percentage_grade_calculator.total_label', { defaultValue: 'Total marks' })}</Label>
              <Input
                id="pgc-total"
                data-testid="pgc-total"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                inputMode="decimal"
                placeholder="100"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pgc-system">{t('percentage_grade_calculator.system_label', { defaultValue: 'Grading system' })}</Label>
            <Select value={system} onValueChange={(v) => setSystem(v as System)}>
              <SelectTrigger id="pgc-system" data-testid="pgc-system" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="us">{t('percentage_grade_calculator.system_us', { defaultValue: 'US (A–F)' })}</SelectItem>
                <SelectItem value="uk">{t('percentage_grade_calculator.system_uk', { defaultValue: 'UK (1st / 2:1 / 2:2)' })}</SelectItem>
                <SelectItem value="india">{t('percentage_grade_calculator.system_india', { defaultValue: 'India (A+ / A / B+ / B / C)' })}</SelectItem>
                <SelectItem value="australia">{t('percentage_grade_calculator.system_australia', { defaultValue: 'Australia (HD / D / Cr / P)' })}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="pgc-result-card">
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading', { defaultValue: 'Result' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {result ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border p-4">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('percentage_grade_calculator.percentage_label', { defaultValue: 'Percentage' })}
                  </div>
                  <div className="text-3xl font-bold font-mono tabular-nums" data-testid="pgc-result-percentage">
                    {result.pct.toFixed(2)}%
                  </div>
                </div>
                <div className={`rounded-md border p-4 ${result.grade.cls.includes('rose') ? 'bg-rose-500/5' : 'bg-emerald-500/5'}`}>
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('percentage_grade_calculator.grade_label', { defaultValue: 'Grade' })}
                  </div>
                  <div className="text-3xl font-bold" data-testid="pgc-result-grade">{result.grade.letter}</div>
                  <div className="text-xs text-muted-foreground mt-0.5" data-testid="pgc-result-label">{result.grade.label}</div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Badge variant="outline" className={result.grade.cls} data-testid="pgc-grade-badge">
                  {result.grade.letter} · {result.grade.label}
                </Badge>
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopy} data-testid="pgc-copy">
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('shell.copy_output', { defaultValue: 'Copy' })}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="pgc-empty">
              {t('percentage_grade_calculator.empty', { defaultValue: 'Enter marks scored and total marks to compute the percentage and grade.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
