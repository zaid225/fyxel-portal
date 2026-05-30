// JSON Tree Viewer page (TOOL-json_data.json_tree_view — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `json_data-runner.jsonTreeView` handler. Renders any
// JSON value as an interactive expandable tree — objects + arrays are
// collapsible, scalar leaves show inline with type-coloured pills.
//
// Runner contract:
//   - Required `json: string`. Invalid JSON → VALIDATION_FAILED.
//   - Output: `{ tree: TreeNode }` where each node has { key, type, path, value?, children? }.

import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Copy, TreePine } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type ScalarType = 'string' | 'number' | 'boolean' | 'null';

interface ContainerNode {
  key: string;
  path: string;
  type: 'object' | 'array';
  childCount: number;
  children: TreeNode[];
}

interface ScalarNode {
  key: string;
  path: string;
  type: ScalarType;
  value: string | number | boolean | null;
}

type TreeNode = ContainerNode | ScalarNode;

export interface JsonTreeViewPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonTreeViewPage({ category, tool }: JsonTreeViewPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonTreeViewBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  tree: TreeNode | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  tree: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function isContainer(node: TreeNode): node is ContainerNode {
  return node.type === 'object' || node.type === 'array';
}

function typePill(type: TreeNode['type']) {
  const cls: Record<TreeNode['type'], string> = {
    object: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    array: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    string: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    number: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    boolean: 'bg-purple-500/10 text-purple-700 dark:text-purple-300',
    null: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
  };
  return cls[type];
}

interface TreeRowProps {
  node: TreeNode;
  depth: number;
  expanded: Set<string>;
  toggle: (path: string) => void;
  copyPath: (path: string) => void;
}

function TreeRow({ node, depth, expanded, toggle, copyPath }: TreeRowProps): ReactElement {
  const isOpen = expanded.has(node.path);
  return (
    <div data-testid={`json-tree-node-${node.path}`}>
      <div
        className="flex items-center gap-1.5 rounded px-2 py-0.5 hover:bg-muted/40 font-mono text-xs"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
      >
        {isContainer(node) ? (
          <button
            type="button"
            onClick={() => toggle(node.path)}
            className="rounded p-0.5 hover:bg-muted text-muted-foreground"
            aria-label={isOpen ? 'Collapse' : 'Expand'}
          >
            {isOpen ? (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className="w-4" aria-hidden="true" />
        )}
        <span className="font-semibold">{node.key}</span>
        <Badge variant="outline" className={`text-[10px] py-0 px-1.5 ${typePill(node.type)}`}>
          {node.type}
        </Badge>
        {isContainer(node) ? (
          <span className="text-muted-foreground">
            {node.type === 'array' ? `[${node.childCount}]` : `{${node.childCount}}`}
          </span>
        ) : (
          <span className="break-all text-foreground">
            {node.value === null
              ? 'null'
              : node.type === 'string'
                ? `"${node.value}"`
                : String(node.value)}
          </span>
        )}
        <button
          type="button"
          onClick={() => copyPath(node.path)}
          aria-label={`Copy path ${node.path}`}
          className="ml-auto rounded p-0.5 opacity-0 hover:bg-muted text-muted-foreground group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Copy className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
      {isContainer(node) && isOpen
        ? node.children.map((child) => (
            <TreeRow
              key={child.path}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              toggle={toggle}
              copyPath={copyPath}
            />
          ))
        : null}
    </div>
  );
}

function collectPaths(node: TreeNode, into: Set<string>): void {
  into.add(node.path);
  if (isContainer(node)) {
    for (const child of node.children) collectPaths(child, into);
  }
}

function JsonTreeViewBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['$']));

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_tree_view',
      toolSlug: toolFullSlug,
      inputs: { json },
    });
    if (result.ok) {
      const tree = (result.outputs as { tree?: TreeNode }).tree;
      setState({
        status: 'success',
        tree: tree ?? null,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
      // Expand root by default; let user click to drill in.
      setExpanded(new Set(['$']));
    } else {
      setState({
        status: 'error',
        tree: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  function toggle(path: string): void {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  async function copyPath(path: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(path);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  function expandAll(): void {
    if (state.tree === null) return;
    const all = new Set<string>();
    collectPaths(state.tree, all);
    setExpanded(all);
  }

  function collapseAll(): void {
    setExpanded(new Set(['$']));
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.tree !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-tree-view-json">{t('json_tree_view.json_label')}</Label>
            <Textarea
              id="json-tree-view-json"
              data-testid="json-tree-view-json"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_tree_view.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-xs"
            />
          </div>
          <div>
            <Button
              data-testid="json-tree-view-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <TreePine className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_tree_view.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-tree-view-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {showOutput && state.tree !== null ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={expandAll}
                  data-testid="json-tree-view-expand-all"
                >
                  {t('json_tree_view.expand_all')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={collapseAll}
                  data-testid="json-tree-view-collapse-all"
                >
                  {t('json_tree_view.collapse_all')}
                </Button>
                {state.durationMs !== null ? (
                  <span
                    className="ml-auto text-xs text-muted-foreground"
                    data-testid="json-tree-view-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
              <div
                data-testid="json-tree-view-output"
                className="rounded-md border bg-muted/20 p-2 group"
              >
                <TreeRow
                  node={state.tree}
                  depth={0}
                  expanded={expanded}
                  toggle={toggle}
                  copyPath={copyPath}
                />
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-tree-view-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
