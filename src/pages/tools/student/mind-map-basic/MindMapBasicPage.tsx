// Mind Map Builder (student.mind_map_basic).
//
// Radial SVG mind map. Central root + first-level children radiating
// around it. Click a child to add a sub-child (single-level deep — kept
// simple per spec). Export as SVG / PNG.
//
// Pure client-side, no third-party graph lib.

import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Brain, Download, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Node { id: string; label: string; children: Node[]; }

function makeId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `n_${Math.random().toString(36).slice(2, 10)}`;
}

function makeNode(label: string): Node { return { id: makeId(), label, children: [] }; }

export interface MindMapBasicPageProps { category: PublicCategory; tool: PublicTool; }
export default function MindMapBasicPage({ category, tool }: MindMapBasicPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16'];

function Body() {
  const { t } = useTranslation('tools');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [root, setRoot] = useState<Node>(() => ({
    id: makeId(), label: 'My idea', children: [makeNode('Why'), makeNode('How'), makeNode('When')],
  }));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  function addBranch(): void {
    if (draft.trim().length === 0) return;
    setRoot((r) => ({ ...r, children: [...r.children, makeNode(draft.trim())] }));
    setDraft('');
  }

  function addChildOf(parentId: string, label: string): void {
    if (label.trim().length === 0) return;
    setRoot((r) => ({
      ...r,
      children: r.children.map((c) => c.id === parentId ? { ...c, children: [...c.children, makeNode(label.trim())] } : c),
    }));
  }

  function removeNode(id: string): void {
    if (id === root.id) return;
    setRoot((r) => ({
      ...r,
      children: r.children.flatMap((c) => {
        if (c.id === id) return [];
        return [{ ...c, children: c.children.filter((g) => g.id !== id) }];
      }),
    }));
  }

  function setRootLabel(label: string): void {
    setRoot((r) => ({ ...r, label }));
  }

  function exportSvg(): void {
    const node = svgRef.current; if (!node) return;
    const xml = new XMLSerializer().serializeToString(node);
    const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'mindmap.svg'; a.click();
    URL.revokeObjectURL(url);
    toast.success(t('mind_map_basic.svg_ok', { defaultValue: 'Exported SVG' }));
  }

  async function exportPng(): Promise<void> {
    const node = svgRef.current; if (!node) return;
    const xml = new XMLSerializer().serializeToString(node);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    try {
      const img = new Image();
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('img load')); img.src = url; });
      const canvas = document.createElement('canvas');
      canvas.width = 1200; canvas.height = 900;
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('no ctx');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a'); a.href = pngUrl; a.download = 'mindmap.png'; a.click();
      toast.success(t('mind_map_basic.png_ok', { defaultValue: 'Exported PNG' }));
    } catch (e) {
      toast.error(t('mind_map_basic.png_err', { defaultValue: 'PNG export failed' }));
      console.error(e); // eslint-disable-line no-console
    } finally { URL.revokeObjectURL(url); }
  }

  // Layout
  const layout = useMemo(() => {
    const cx = 600, cy = 450, r1 = 220, r2 = 130;
    const positions = new Map<string, { x: number; y: number; color: string; label: string }>();
    positions.set(root.id, { x: cx, y: cy, color: '#0f172a', label: root.label });
    root.children.forEach((c, i) => {
      const total = root.children.length;
      const ang = -Math.PI / 2 + (i / total) * Math.PI * 2;
      const x = cx + r1 * Math.cos(ang);
      const y = cy + r1 * Math.sin(ang);
      const color = COLORS[i % COLORS.length]!;
      positions.set(c.id, { x, y, color, label: c.label });
      c.children.forEach((g, j) => {
        const total2 = c.children.length;
        const ang2 = ang + (j - (total2 - 1) / 2) * 0.4;
        positions.set(g.id, {
          x: x + r2 * Math.cos(ang2),
          y: y + r2 * Math.sin(ang2),
          color, label: g.label,
        });
      });
    });
    return positions;
  }, [root]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Brain className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('mind_map_basic.input_heading', { defaultValue: 'Build your map' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="mm-root">{t('mind_map_basic.root_label', { defaultValue: 'Central idea' })}</Label>
            <Input id="mm-root" data-testid="mm-root" value={root.label} onChange={(e) => setRootLabel(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Input
              data-testid="mm-branch-input" value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') addBranch(); }}
              placeholder={t('mind_map_basic.branch_placeholder', { defaultValue: 'New branch…' })}
              className="flex-1 min-w-[160px]"
            />
            <Button onClick={addBranch} data-testid="mm-add-branch" className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('mind_map_basic.add_branch', { defaultValue: 'Add branch' })}
            </Button>
            <Button variant="outline" onClick={exportSvg} data-testid="mm-export-svg" className="gap-1.5">
              <Download className="h-4 w-4" aria-hidden="true" />SVG
            </Button>
            <Button variant="outline" onClick={exportPng} data-testid="mm-export-png" className="gap-1.5">
              <Download className="h-4 w-4" aria-hidden="true" />PNG
            </Button>
          </div>

          {selectedId !== null && selectedId !== root.id ? (
            <BranchEditor
              selected={root.children.find((c) => c.id === selectedId) ?? null}
              onAddChild={(label) => addChildOf(selectedId, label)}
              onRemove={() => { removeNode(selectedId); setSelectedId(null); }}
              t={t}
            />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('mind_map_basic.canvas_heading', { defaultValue: 'Mind map' })}</CardTitle>
        </CardHeader>
        <CardContent>
          <svg ref={svgRef} viewBox="0 0 1200 900" className="w-full bg-white dark:bg-zinc-950 rounded-md border" data-testid="mm-svg">
            {/* Connectors */}
            {root.children.map((c) => {
              const a = layout.get(root.id)!; const b = layout.get(c.id);
              if (!b) return null;
              return (
                <g key={`l-${c.id}`}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={b.color} strokeWidth={3} />
                  {c.children.map((g) => {
                    const p = layout.get(g.id); if (!p) return null;
                    return <line key={`gl-${g.id}`} x1={b.x} y1={b.y} x2={p.x} y2={p.y} stroke={b.color} strokeWidth={2} strokeDasharray="4,4" />;
                  })}
                </g>
              );
            })}
            {/* Nodes */}
            {Array.from(layout.entries()).map(([id, p]) => {
              const isRoot = id === root.id;
              const isSel = id === selectedId;
              return (
                <g key={id} onClick={() => setSelectedId(isRoot ? null : id)} style={{ cursor: 'pointer' }} data-testid={`mm-node-${id}`}>
                  <ellipse
                    cx={p.x} cy={p.y}
                    rx={isRoot ? 110 : 80} ry={isRoot ? 50 : 36}
                    fill={isRoot ? '#1e293b' : p.color}
                    stroke={isSel ? '#000' : 'transparent'}
                    strokeWidth={isSel ? 3 : 0}
                  />
                  <text
                    x={p.x} y={p.y + 5}
                    textAnchor="middle"
                    fontSize={isRoot ? 18 : 14}
                    fontWeight={isRoot ? 'bold' : 'normal'}
                    fill="#ffffff"
                    style={{ pointerEvents: 'none' }}
                  >
                    {p.label.length > 18 ? `${p.label.slice(0, 17)}…` : p.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </CardContent>
      </Card>
    </div>
  );
}

function BranchEditor({ selected, onAddChild, onRemove, t }: {
  selected: Node | null;
  onAddChild: (label: string) => void;
  onRemove: () => void;
  t: (key: string, opts?: { defaultValue?: string }) => string;
}) {
  const [draft, setDraft] = useState('');
  if (selected === null) return null;
  return (
    <div className="rounded-md border bg-muted/30 p-3 space-y-2" data-testid="mm-branch-editor">
      <div className="text-xs text-muted-foreground">
        {t('mind_map_basic.editing', { defaultValue: 'Editing branch' })} · <span className="font-medium">{selected.label}</span>
      </div>
      <div className="flex gap-2">
        <Input
          data-testid="mm-child-input" value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { onAddChild(draft); setDraft(''); } }}
          placeholder={t('mind_map_basic.child_placeholder', { defaultValue: 'Sub-idea…' })}
          className="flex-1"
        />
        <Button onClick={() => { onAddChild(draft); setDraft(''); }} data-testid="mm-add-child" className="gap-1.5">
          <Plus className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button variant="destructive" onClick={onRemove} data-testid="mm-remove" className="gap-1.5">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('mind_map_basic.remove', { defaultValue: 'Remove branch' })}
        </Button>
      </div>
    </div>
  );
}
