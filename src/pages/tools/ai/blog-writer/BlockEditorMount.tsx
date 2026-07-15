// BlockEditorMount (Track B4, Tier C) — the ONLY loader for the block editor.
//
// The heavy @blocknote/* surface is code-split behind React.lazy so it lands in
// its own async chunk and never touches the main bundle or the Tier-A markdown
// editor path. This wrapper owns the three states the lazy surface can be in:
//   • loading   → a skeleton (Suspense fallback) while the chunk downloads
//   • failed    → a shadcn error state + a one-click drop to the Markdown editor
//                 (an offline/blocked chunk must NEVER leave a blank screen)
//   • ready     → the mounted BlockEditor
//
// The error boundary is scoped to JUST the lazy import so a chunk-load failure
// (offline, cache-busted deploy, blocked CDN) degrades gracefully instead of
// bubbling to the page/root boundary.

import { Component, Suspense, lazy, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, PenLine } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import type { BlockEditorProps } from './BlockEditor';

// Module-scope lazy import → a single dedicated chunk for the whole BlockNote
// stack. Keeping this at module scope (not inside render) means the chunk is
// requested once and cached by the bundler's module registry.
const LazyBlockEditor = lazy(() => import('./BlockEditor'));

/** Skeleton shown while the block-editor chunk downloads. */
function BlockEditorSkeleton() {
  const { t } = useTranslation('tools');
  return (
    <Card data-testid="blog-block-loading" aria-busy="true">
      <CardHeader>
        <Skeleton className="h-6 w-40" />
      </CardHeader>
      <CardContent className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-48 w-full" />
        <span className="sr-only">
          {t('blog_writer.block_loading', { defaultValue: 'Loading the block editor…' })}
        </span>
      </CardContent>
    </Card>
  );
}

/** Shadcn error state with a fallback to the Markdown editor. */
function BlockEditorLoadError({ onSwitchToMarkdown }: { onSwitchToMarkdown: () => void }) {
  const { t } = useTranslation('tools');
  return (
    <Alert variant="destructive" data-testid="blog-block-load-error">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <AlertTitle>
        {t('blog_writer.block_load_error_title', { defaultValue: "Couldn't load the block editor" })}
      </AlertTitle>
      <AlertDescription className="space-y-3">
        <p className="text-muted-foreground">
          {t('blog_writer.block_load_error_body', {
            defaultValue:
              'The block editor failed to load (you may be offline). Your work is safe — switch to the Markdown editor to keep writing.',
          })}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={onSwitchToMarkdown}
          data-testid="blog-block-load-error-switch"
        >
          <PenLine className="h-4 w-4" aria-hidden="true" />
          {t('blog_writer.block_switch_markdown', { defaultValue: 'Switch to Markdown' })}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

interface BoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}
interface BoundaryState {
  hasError: boolean;
}

/** Minimal error boundary scoped to the lazy chunk (renders the given fallback). */
class LazyLoadBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn('[blog] block editor chunk failed to load:', error, info.componentStack);
  }
  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export function BlockEditorMount(props: BlockEditorProps) {
  return (
    <LazyLoadBoundary fallback={<BlockEditorLoadError onSwitchToMarkdown={props.onSwitchToMarkdown} />}>
      <Suspense fallback={<BlockEditorSkeleton />}>
        <LazyBlockEditor {...props} />
      </Suspense>
    </LazyLoadBoundary>
  );
}
