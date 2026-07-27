// Timetable / Schedule Builder (student.timetable_builder).
//
// Build a weekly class schedule, color-code subjects, export as PNG.
// Pure client-side: html2canvas-pro (already in deps) for the PNG export.

import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Plus, Trash2, ImageDown } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DAYS: readonly string[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 8..20

interface Block {
  id: string;
  day: string;
  start: number; // hour, 0-23
  end: number;
  subject: string;
  color: string;
  room?: string;
}

const COLOR_PALETTE = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

function makeId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `b_${Math.random().toString(36).slice(2, 10)}`;
}

export interface TimetableBuilderPageProps { category: PublicCategory; tool: PublicTool; }
export default function TimetableBuilderPage({ category, tool }: TimetableBuilderPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

function Body() {
  const { t } = useTranslation('tools');
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [form, setForm] = useState<Omit<Block, 'id'>>({
    day: 'monday', start: 9, end: 10, subject: '', color: COLOR_PALETTE[0]!, room: '',
  });
  const [busy, setBusy] = useState(false);

  function addBlock(): void {
    if (form.subject.trim().length === 0) {
      toast.error(t('timetable_builder.err_subject', { defaultValue: 'Subject is required' })); return;
    }
    if (form.end <= form.start) {
      toast.error(t('timetable_builder.err_time', { defaultValue: 'End time must be after start' })); return;
    }
    setBlocks((b) => [...b, { ...form, id: makeId() }]);
    setForm((f) => ({ ...f, subject: '', room: '' }));
  }
  function removeBlock(id: string): void { setBlocks((b) => b.filter((x) => x.id !== id)); }

  function blocksForCell(day: string, hour: number): Block[] {
    return blocks.filter((b) => b.day === day && b.start <= hour && b.end > hour);
  }

  const subjects = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of blocks) if (!m.has(b.subject)) m.set(b.subject, b.color);
    return Array.from(m, ([subject, color]) => ({ subject, color }));
  }, [blocks]);

  async function exportPng(): Promise<void> {
    const node = gridRef.current; if (!node) return;
    setBusy(true);
    try {
      const { default: html2canvas } = await import('html2canvas-pro');
      const canvas = await html2canvas(node, { backgroundColor: '#ffffff', scale: 2 });
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url; a.download = 'timetable.png'; a.click();
      toast.success(t('timetable_builder.png_ok', { defaultValue: 'Exported PNG' }));
    } catch (e) {
      toast.error(t('timetable_builder.png_err', { defaultValue: 'Export failed' }));
      console.error(e); // eslint-disable-line no-console
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('timetable_builder.add_heading', { defaultValue: 'Add a class block' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-6">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="tb-subject">{t('timetable_builder.subject', { defaultValue: 'Subject' })}</Label>
              <Input
                id="tb-subject" data-testid="tb-subject" value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="Math"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tb-day">{t('timetable_builder.day', { defaultValue: 'Day' })}</Label>
              <Select value={form.day} onValueChange={(v) => setForm({ ...form, day: v })}>
                <SelectTrigger id="tb-day" data-testid="tb-day"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DAYS.map((d) => (
                    <SelectItem key={d} value={d}>{t(`timetable_builder.day_${d}`, { defaultValue: d })}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="tb-start">{t('timetable_builder.start', { defaultValue: 'Start' })}</Label>
              {/* Clamped to the grid's visible window (HOURS = 8..20) — an
                  out-of-window block previously saved fine but never rendered
                  in the grid or the PNG export, and with no clear-all it was
                  unremovable orphaned state. */}
              <Input id="tb-start" data-testid="tb-start" type="number" min={8} max={20} step={1}
                value={form.start}
                onChange={(e) => setForm({ ...form, start: Math.max(8, Math.min(20, Number(e.target.value) || 8)) })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tb-end">{t('timetable_builder.end', { defaultValue: 'End' })}</Label>
              <Input id="tb-end" data-testid="tb-end" type="number" min={9} max={21} step={1}
                value={form.end}
                onChange={(e) => setForm({ ...form, end: Math.max(9, Math.min(21, Number(e.target.value) || 9)) })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="tb-room">{t('timetable_builder.room', { defaultValue: 'Room' })}</Label>
              <Input id="tb-room" data-testid="tb-room" value={form.room ?? ''}
                onChange={(e) => setForm({ ...form, room: e.target.value })}
                placeholder="—"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1">
              {COLOR_PALETTE.map((c) => (
                <button key={c} type="button"
                  onClick={() => setForm({ ...form, color: c })}
                  className={`h-6 w-6 rounded-full border-2 ${form.color === c ? 'border-zinc-900 dark:border-zinc-100' : 'border-transparent'}`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                  data-testid={`tb-color-${c}`}
                />
              ))}
            </div>
            <Button onClick={addBlock} data-testid="tb-add" className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('timetable_builder.add', { defaultValue: 'Add' })}
            </Button>
            <Button variant="outline" onClick={exportPng} disabled={busy || blocks.length === 0} data-testid="tb-export" className="gap-1.5">
              <ImageDown className="h-4 w-4" aria-hidden="true" />
              {t('timetable_builder.export_png', { defaultValue: 'Export PNG' })}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('timetable_builder.grid_heading', { defaultValue: 'Weekly schedule' })}</CardTitle>
        </CardHeader>
        <CardContent>
          {subjects.length > 0 ? (
            <div className="flex flex-wrap gap-2 mb-3" data-testid="tb-legend">
              {subjects.map((s) => (
                <Badge key={s.subject} variant="outline" className="gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.subject}
                </Badge>
              ))}
            </div>
          ) : null}

          <div ref={gridRef} className="overflow-auto rounded-md border bg-white dark:bg-zinc-950" data-testid="tb-grid">
            <table className="min-w-full text-xs">
              <thead className="bg-muted/40">
                <tr>
                  <th className="px-2 py-1.5 text-left font-medium w-16">{t('timetable_builder.time', { defaultValue: 'Time' })}</th>
                  {DAYS.map((d) => (
                    <th key={d} className="px-2 py-1.5 text-left font-medium capitalize" data-testid={`tb-h-${d}`}>
                      {t(`timetable_builder.day_${d}`, { defaultValue: d })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HOURS.map((h) => (
                  <tr key={h} className="border-t">
                    <td className="px-2 py-1.5 text-muted-foreground tabular-nums">{h.toString().padStart(2, '0')}:00</td>
                    {DAYS.map((d) => {
                      const cellBlocks = blocksForCell(d, h);
                      return (
                        <td key={d} className="px-1 py-0.5 align-top h-12">
                          {cellBlocks.map((b) => (
                            <div
                              key={b.id}
                              className="rounded px-1.5 py-0.5 text-white text-[10px] flex items-center justify-between gap-1 group"
                              style={{ backgroundColor: b.color }}
                              data-testid={`tb-block-${b.id}`}
                            >
                              <span className="truncate font-medium">
                                {b.subject}{b.room ? ` · ${b.room}` : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeBlock(b.id)}
                                className="opacity-0 group-hover:opacity-100 transition-opacity"
                                aria-label={t('timetable_builder.remove', { defaultValue: 'Remove' })}
                                data-testid={`tb-remove-${b.id}`}
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {blocks.length === 0 ? (
            <p className="text-sm text-muted-foreground mt-3" data-testid="tb-empty">
              {t('timetable_builder.empty', { defaultValue: 'Add a class block to start building your schedule.' })}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
