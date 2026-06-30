// nexvert-portal/src/pages/tools/writing/argument-mapper/ArgumentMapperPage.tsx
//
// Argument Mapper — LOCATE/EXPLAIN only, no rewrite affordance.
// Renders the AI's structured ArgumentMapSchema output as a ReactFlow graph.
// Unsupported claims and dangling evidence are marked with red borders.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ReactFlow, Background, Controls, type Node, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { StructuredToolShell } from '@/components/tools/StructuredToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type NodeType = 'thesis' | 'claim' | 'sub_claim' | 'evidence';
interface GNode { id: string; type: NodeType; text: string }
interface GEdge { from: string; to: string; relation: 'supports' | 'rebuts' }
interface ArgMap {
  nodes: GNode[];
  edges: GEdge[];
  unsupported_claims: string[];
  dangling_evidence: string[];
}

const ROW: Record<NodeType, number> = { thesis: 0, claim: 140, sub_claim: 280, evidence: 420 };
const COLOR: Record<NodeType, string> = {
  thesis: '#6366f1', claim: '#0ea5e9', sub_claim: '#14b8a6', evidence: '#f59e0b',
};

function ArgumentGraph({ data }: { data: unknown }) {
  const map = (data as ArgMap) ?? { nodes: [], edges: [], unsupported_claims: [], dangling_evidence: [] };
  const { nodes, edges } = useMemo(() => {
    const flagged = new Set([...(map.unsupported_claims ?? []), ...(map.dangling_evidence ?? [])]);
    const perRow: Record<NodeType, number> = { thesis: 0, claim: 0, sub_claim: 0, evidence: 0 };
    const rfNodes: Node[] = (map.nodes ?? []).map((n) => {
      const col = n.type in perRow ? perRow[n.type]++ : 0;
      const y = ROW[n.type] ?? 560;
      const isFlagged = flagged.has(n.id);
      return {
        id: n.id,
        position: { x: col * 240, y },
        data: { label: n.text },
        style: {
          width: 210, fontSize: 12, borderRadius: 8, padding: 8,
          border: `2px solid ${isFlagged ? '#ef4444' : COLOR[n.type]}`,
          background: isFlagged ? 'rgba(239,68,68,0.06)' : 'var(--card, #fff)',
        },
      };
    });
    const rfEdges: Edge[] = (map.edges ?? []).map((e, i) => ({
      id: `e${i}`, source: e.from, target: e.to,
      label: e.relation, animated: e.relation === 'rebuts',
      style: e.relation === 'rebuts' ? { stroke: '#ef4444', strokeDasharray: '4 4' } : undefined,
    }));
    return { nodes: rfNodes, edges: rfEdges };
  }, [data]); // data is the stable state.data reference

  return (
    <div style={{ height: 460 }} className="rounded-md border">
      <ReactFlow nodes={nodes} edges={edges} fitView proOptions={{ hideAttribution: true }}>
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

export interface ArgumentMapperPageProps { category: PublicCategory; tool: PublicTool }

export default function ArgumentMapperPage({ category, tool }: ArgumentMapperPageProps) {
  const { t } = useTranslation('tools');
  return (
    <ToolPageShell category={category} tool={tool}>
      <StructuredToolShell
        toolId="writing.argument_mapper"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        testidPrefix="am"
        inputLabel={t('argument_mapper.text_label')}
        inputPlaceholder={t('argument_mapper.text_placeholder')}
        inputHelp={t('argument_mapper.text_help')}
      >
        {(data) => <ArgumentGraph data={data} />}
      </StructuredToolShell>
    </ToolPageShell>
  );
}
