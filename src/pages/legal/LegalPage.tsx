// Legal document page (PRD-18). Renders the current terms/privacy doc fetched
// from the backend. Public. The content_html is admin-authored + server-stored
// (trusted), rendered in a prose container. Handles loading / not-published yet.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import DOMPurify from 'dompurify';
import { getLegalDoc, type LegalKind } from '@/lib/legalApi';

export default function LegalPage({ kind }: { kind: LegalKind }) {
  const { t } = useTranslation('legal');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['legal', kind],
    queryFn: () => getLegalDoc(kind),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

  const doc = data?.data;
  // Sanitize even though it's admin-authored (defense-in-depth vs stored XSS).
  const safeHtml = useMemo(() => (doc ? DOMPurify.sanitize(doc.content_html) : ''), [doc]);
  const title = t(`title.${kind}`, { defaultValue: kind === 'terms' ? 'Terms of Service' : 'Privacy Policy' });

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>

      {isLoading ? (
        <p className="text-muted-foreground mt-6">{t('loading', { defaultValue: 'Loading…' })}</p>
      ) : isError || !doc ? (
        <p className="text-muted-foreground mt-6">
          {t('not_published', { defaultValue: 'This document has not been published yet. Please check back soon.' })}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground mt-2 text-sm">
            {t('version', { defaultValue: 'Version {{v}}', v: doc.version })}
          </p>
          <article
            className="prose prose-sm dark:prose-invert mt-8 max-w-none"
            // Admin-authored legal HTML, DOMPurify-sanitized above.
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        </>
      )}
    </div>
  );
}
