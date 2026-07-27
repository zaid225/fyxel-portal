// GPA Calculator page (student.gpa_calculator).
//
// Computes weighted GPA / CGPA across 4 grading scales:
//   - 4.0 (US: A=4.0, B=3.0, C=2.0, D=1.0, F=0.0)
//   - 5.0 (Australia / some Indian universities)
//   - 10.0 (CGPA — India CBSE / many Indian universities)
//   - Percentage (input as raw %)
//
// Pure client-side, no library deps.

import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, GraduationCap, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type Scale = '4.0' | '5.0' | '10.0' | 'percentage';

interface CourseRow {
  id: string;
  name: string;
  credits: string;
  grade: string;
}

const GRADE_LETTER_4_0: Record<string, number> = {
  'A+': 4.0, 'A': 4.0, 'A-': 3.7,
  'B+': 3.3, 'B': 3.0, 'B-': 2.7,
  'C+': 2.3, 'C': 2.0, 'C-': 1.7,
  'D+': 1.3, 'D': 1.0, 'D-': 0.7,
  'F': 0.0,
};

// Keys uppercase so the case-insensitive lookup below works — the natural
// typings "hd" / "cr" / "p" previously missed the mixed-case 'Cr' key and the
// row was silently dropped from the GPA as an unrecognized grade.
const GRADE_LETTER_5_0: Record<string, number> = {
  HD: 5.0, D: 4.0, CR: 3.0, P: 2.0, F: 0.0,
};

const GRADE_LETTER_10_0: Record<string, number> = {
  'A+': 10.0, A: 9.0, 'B+': 8.0, B: 7.0, 'C+': 6.0, C: 5.0, D: 4.0, F: 0.0,
};

function makeRow(): CourseRow {
  return { id: `row-${Math.random().toString(36).slice(2, 8)}`, name: '', credits: '3', grade: '' };
}

function gradeToPoints(grade: string, scale: Scale): number | null {
  const g = grade.trim();
  if (g === '') return null;
  if (scale === 'percentage') {
    const n = Number(g);
    if (!Number.isFinite(n) || n < 0 || n > 100) return null;
    return n;
  }
  if (scale === '4.0') return GRADE_LETTER_4_0[g.toUpperCase()] ?? null;
  if (scale === '5.0') return GRADE_LETTER_5_0[g.toUpperCase()] ?? null;
  if (scale === '10.0') return GRADE_LETTER_10_0[g.toUpperCase()] ?? null;
  return null;
}

export interface GpaCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GpaCalculatorPage({ category, tool }: GpaCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [scale, setScale] = useState<Scale>('4.0');
  const [rows, setRows] = useState<CourseRow[]>([makeRow(), makeRow(), makeRow()]);

  const result = useMemo(() => {
    let totalPoints = 0;
    let totalCredits = 0;
    let validRows = 0;
    let invalidRows = 0;
    for (const row of rows) {
      const credits = Number(row.credits);
      if (!Number.isFinite(credits) || credits <= 0) continue;
      const points = gradeToPoints(row.grade, scale);
      if (points === null) {
        if (row.grade.trim() !== '') invalidRows += 1;
        continue;
      }
      totalPoints += points * credits;
      totalCredits += credits;
      validRows += 1;
    }
    const gpa = totalCredits > 0 ? totalPoints / totalCredits : 0;
    return { gpa, totalCredits, validRows, invalidRows };
  }, [rows, scale]);

  function updateRow(id: string, patch: Partial<CourseRow>) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  function addRow() {
    setRows((rs) => [...rs, makeRow()]);
  }

  function removeRow(id: string) {
    setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : rs));
  }

  function reset() {
    setRows([makeRow(), makeRow(), makeRow()]);
  }

  function handleCopy() {
    const lines = [
      `${t('gpa_calculator.scale_label', { defaultValue: 'Scale' })}: ${scale}`,
      `${t('gpa_calculator.gpa_label', { defaultValue: 'GPA' })}: ${formatGpa(result.gpa, scale)}`,
      `${t('gpa_calculator.credits_label', { defaultValue: 'Total credits' })}: ${result.totalCredits}`,
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => toast.success(t('shell.copied', { defaultValue: 'Copied' })),
      () => toast.error(t('shell.copy_failed', { defaultValue: 'Copy failed' })),
    );
  }

  const gradeHint = useMemo(() => gradeHintFor(scale, t), [scale, t]);
  const isReady = result.validRows > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('gpa_calculator.input_heading', { defaultValue: 'Courses' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="gpa-scale">{t('gpa_calculator.scale_label', { defaultValue: 'Grading scale' })}</Label>
            <Select value={scale} onValueChange={(v) => setScale(v as Scale)}>
              <SelectTrigger id="gpa-scale" data-testid="gpa-scale" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="4.0">4.0 (A, B+, B…)</SelectItem>
                <SelectItem value="5.0">5.0 (HD, D, Cr, P)</SelectItem>
                <SelectItem value="10.0">10.0 (CGPA)</SelectItem>
                <SelectItem value="percentage">% (0–100)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground" data-testid="gpa-grade-hint">{gradeHint}</p>
          </div>

          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wide text-muted-foreground">
              {t('gpa_calculator.rows_label', { defaultValue: 'Add each course' })}
            </Label>
            <ul className="space-y-2" data-testid="gpa-rows">
              {rows.map((row, idx) => (
                <li key={row.id} className="grid grid-cols-[1fr_5rem_5rem_2.25rem] gap-2 items-center" data-testid={`gpa-row-${idx}`}>
                  <Input
                    value={row.name}
                    onChange={(e) => updateRow(row.id, { name: e.target.value })}
                    placeholder={t('gpa_calculator.name_placeholder', { defaultValue: 'Course name (optional)' })}
                    data-testid={`gpa-row-${idx}-name`}
                  />
                  <Input
                    value={row.credits}
                    onChange={(e) => updateRow(row.id, { credits: e.target.value })}
                    placeholder={t('gpa_calculator.credits_placeholder', { defaultValue: 'Credits' })}
                    inputMode="decimal"
                    data-testid={`gpa-row-${idx}-credits`}
                  />
                  <Input
                    value={row.grade}
                    onChange={(e) => updateRow(row.id, { grade: e.target.value })}
                    placeholder={t('gpa_calculator.grade_placeholder', { defaultValue: 'Grade' })}
                    data-testid={`gpa-row-${idx}-grade`}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeRow(row.id)}
                    disabled={rows.length === 1}
                    aria-label={t('gpa_calculator.remove_row', { defaultValue: 'Remove row' })}
                    data-testid={`gpa-row-${idx}-remove`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={addRow} className="gap-1.5" data-testid="gpa-add-row">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('gpa_calculator.add_row', { defaultValue: 'Add course' })}
            </Button>
            <Button variant="ghost" size="sm" onClick={reset} data-testid="gpa-reset">
              {t('gpa_calculator.reset', { defaultValue: 'Reset' })}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="gpa-result-card">
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading', { defaultValue: 'Result' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {isReady ? (
            <>
              <div className="rounded-md border p-4 bg-primary/5">
                <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  {t('gpa_calculator.gpa_label', { defaultValue: 'GPA' })} ({scale})
                </div>
                <div className="text-4xl font-bold font-mono tabular-nums" data-testid="gpa-result-value">
                  {formatGpa(result.gpa, scale)}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline" data-testid="gpa-credits-chip">
                  {t('gpa_calculator.credits_chip', { defaultValue: '{count} credits counted', count: result.totalCredits })}
                </Badge>
                <Badge variant="outline" data-testid="gpa-rows-chip">
                  {t('gpa_calculator.rows_chip', { defaultValue: '{count, plural, one {# course} other {# courses}}', count: result.validRows })}
                </Badge>
                {result.invalidRows > 0 ? (
                  <Badge variant="outline" className="border-amber-500/40 text-amber-700 dark:text-amber-300" data-testid="gpa-invalid-chip">
                    {t('gpa_calculator.invalid_chip', { defaultValue: '{count} row(s) with unrecognized grade', count: result.invalidRows })}
                  </Badge>
                ) : null}
                <Button variant="ghost" size="sm" className="ml-auto gap-1.5" onClick={handleCopy} data-testid="gpa-copy">
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('shell.copy_output', { defaultValue: 'Copy' })}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="gpa-empty">
              {t('gpa_calculator.empty', { defaultValue: 'Enter credits and grades for at least one course to compute the GPA.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function formatGpa(gpa: number, scale: Scale): string {
  if (scale === 'percentage') return `${gpa.toFixed(2)}%`;
  return gpa.toFixed(2);
}

function gradeHintFor(scale: Scale, t: ReturnType<typeof useTranslation>['t']): string {
  if (scale === '4.0') return t('gpa_calculator.hint_4_0', { defaultValue: 'Enter letters: A+, A, A-, B+, B, B-, C+, C, C-, D+, D, F.' });
  if (scale === '5.0') return t('gpa_calculator.hint_5_0', { defaultValue: 'Enter letters: HD (5.0), D (4.0), Cr (3.0), P (2.0), F.' });
  if (scale === '10.0') return t('gpa_calculator.hint_10_0', { defaultValue: 'Enter letters: A+, A, B+, B, C+, C, D, F.' });
  return t('gpa_calculator.hint_pct', { defaultValue: 'Enter percentages 0–100 (e.g. 85, 72.5).' });
}
