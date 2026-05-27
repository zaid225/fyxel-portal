// Error boundaries (T-29).
//
// Adapted from sketch-portal/src/components/ErrorBoundary.tsx. Key Nexvert
// changes:
//   - Removed dependency on shadcn Card/Button (lands in T-24 — can upgrade
//     this file after T-24 to match the source UI).
//   - Removed FontAwesome icons in favor of lucide-react (already installed).
//   - Sentry hook left as a TODO stub — Sentry isn't wired in MVP (Phase 4
//     observability batch).
//
// T-204 (PRD-17): the inline English fallback UI was extracted into a small
// inner functional component (DefaultFallback / AdminFallback) so a class
// component can still consume `useTranslation`. The class still owns the
// catch/lifecycle; the inner FC is the only render surface and reads from
// the `common.error_boundary` namespace.
//
// All section-scoped variants from the source are preserved so layout files
// can drop them in unchanged.

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, RotateCw, RefreshCw, Home, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';

// TODO(Phase 4): replace this stub with real Sentry capture.
const Sentry = {
  captureException(error: Error, ctx?: unknown): void {
    if (typeof console !== 'undefined') {
      console.error('[Sentry stub] captureException:', error, ctx);
    }
  },
};

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  title?: string;
  description?: string;
  /** Page name/context for better error reporting. */
  pageName?: string;
  /** Show Go to Dashboard button. */
  showDashboardButton?: boolean;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

interface DefaultFallbackProps {
  title?: string;
  description?: string;
  pageName?: string;
  showDashboardButton: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  onRetry: () => void;
  onReload: () => void;
  onGoToDashboard: () => void;
}

function DefaultFallback({
  title,
  description,
  pageName,
  showDashboardButton,
  error,
  errorInfo,
  onRetry,
  onReload,
  onGoToDashboard,
}: DefaultFallbackProps) {
  const { t } = useTranslation(['common']);
  return (
    <div className="rounded-md border border-red-500/50 bg-red-500/5 m-4">
      <div className="py-12">
        <div className="text-center">
          <div className="w-24 h-24 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-12 h-12 text-red-600" aria-hidden="true" />
          </div>

          <h2 className="text-xl font-semibold text-red-700 mb-2">
            {title || t('common:error_boundary.default_title')}
          </h2>

          {pageName && (
            <p className="text-sm text-neutral-500 mb-2">
              {t('common:error_boundary.error_occurred_on')}{' '}
              <span className="font-medium">{pageName}</span>
            </p>
          )}

          <p className="text-neutral-600 mb-6 max-w-md mx-auto px-4">
            {description || t('common:error_boundary.default_description')}
          </p>

          {error && (
            <details className="mb-6 text-left max-w-lg mx-auto px-4">
              <summary className="text-xs text-neutral-500 cursor-pointer hover:text-neutral-800">
                {t('common:error_boundary.show_details')}
              </summary>
              <div className="mt-2 p-3 bg-neutral-100 rounded text-xs font-mono overflow-auto max-h-40">
                <p className="font-semibold text-red-700">
                  {error.name}: {error.message}
                </p>
                {errorInfo?.componentStack && (
                  <pre className="mt-2 text-neutral-600 whitespace-pre-wrap">
                    {errorInfo.componentStack.slice(0, 500)}
                    {errorInfo.componentStack.length > 500 && '...'}
                  </pre>
                )}
              </div>
            </details>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button onClick={onRetry} className={btnOutlineCls}>
              <RotateCw className="w-4 h-4 mr-2" aria-hidden="true" />
              {t('common:error_boundary.action_try_again')}
            </button>

            <button onClick={onReload} className={btnOutlineCls}>
              <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
              {t('common:error_boundary.action_reload_page')}
            </button>

            {showDashboardButton && (
              <button onClick={onGoToDashboard} className={btnPrimaryCls}>
                <Home className="w-4 h-4 mr-2" aria-hidden="true" />
                {t('common:error_boundary.action_go_to_dashboard')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    this.setState({ errorInfo });
    this.props.onError?.(error, errorInfo);
    Sentry.captureException(error, {
      extra: {
        componentStack: errorInfo.componentStack,
        pageName: this.props.pageName,
      },
    });
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  handleGoToDashboard = () => {
    window.location.href = '/dashboard';
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <DefaultFallback
          title={this.props.title}
          description={this.props.description}
          pageName={this.props.pageName}
          showDashboardButton={this.props.showDashboardButton ?? true}
          error={this.state.error}
          errorInfo={this.state.errorInfo}
          onRetry={this.handleRetry}
          onReload={this.handleReload}
          onGoToDashboard={this.handleGoToDashboard}
        />
      );
    }

    return this.props.children;
  }
}

// Plain-Tailwind button classes — replace with shadcn Button once T-24 lands.
const btnBaseCls =
  'inline-flex items-center justify-center rounded-md text-sm font-medium px-4 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:pointer-events-none disabled:opacity-50';
const btnOutlineCls = cn(btnBaseCls, 'border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800');
const btnPrimaryCls = cn(btnBaseCls, 'bg-neutral-900 text-white hover:bg-neutral-800');

// ---------------------------------------------------------------------------
// Section-scoped variants (preserved from source).
// ---------------------------------------------------------------------------

function PageErrorBoundaryInner({
  children,
  pageName,
}: {
  children: ReactNode;
  pageName: string;
}) {
  const { t } = useTranslation(['common']);
  return (
    <ErrorBoundary
      title={t('common:error_boundary.page_failed_title', { pageName })}
      description={t('common:error_boundary.page_failed_description', {
        pageNameLower: pageName.toLowerCase(),
      })}
      pageName={pageName}
    >
      {children}
    </ErrorBoundary>
  );
}

export function PageErrorBoundary({ children, pageName }: { children: ReactNode; pageName: string }) {
  return <PageErrorBoundaryInner pageName={pageName}>{children}</PageErrorBoundaryInner>;
}

function RootErrorBoundaryInner({ children }: { children: ReactNode }) {
  const { t } = useTranslation(['common']);
  return (
    <ErrorBoundary
      title={t('common:error_boundary.default_title')}
      description={t('common:error_boundary.root_description')}
      showDashboardButton={true}
    >
      {children}
    </ErrorBoundary>
  );
}

export function RootErrorBoundary({ children }: { children: ReactNode }) {
  return <RootErrorBoundaryInner>{children}</RootErrorBoundaryInner>;
}

function AdminFallback() {
  const { t } = useTranslation(['common']);
  return (
    <div className="rounded-md border border-red-500/50 bg-red-500/5 m-4 py-12">
      <div className="text-center">
        <div className="w-24 h-24 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-6">
          <AlertTriangle className="w-12 h-12 text-red-600" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-semibold text-red-700 mb-2">
          {t('common:error_boundary.admin_title')}
        </h2>
        <p className="text-neutral-600 mb-6 max-w-md mx-auto px-4">
          {t('common:error_boundary.admin_description')}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button onClick={() => window.location.reload()} className={btnOutlineCls}>
            <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
            {t('common:error_boundary.action_reload_page')}
          </button>
          <button onClick={() => (window.location.href = '/admin')} className={btnPrimaryCls}>
            <ShieldCheck className="w-4 h-4 mr-2" aria-hidden="true" />
            {t('common:error_boundary.admin_action_dashboard')}
          </button>
        </div>
      </div>
    </div>
  );
}

function AdminSectionErrorBoundaryInner({ children }: { children: ReactNode }) {
  const { t } = useTranslation(['common']);
  return (
    <ErrorBoundary
      title={t('common:error_boundary.admin_title')}
      description={t('common:error_boundary.admin_description')}
      pageName="Admin"
      showDashboardButton={false}
      fallback={<AdminFallback />}
    >
      {children}
    </ErrorBoundary>
  );
}

export function AdminSectionErrorBoundary({ children }: { children: ReactNode }) {
  return <AdminSectionErrorBoundaryInner>{children}</AdminSectionErrorBoundaryInner>;
}

export default ErrorBoundary;
