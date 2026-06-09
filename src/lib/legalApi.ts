// Legal document client (PRD-18). Public read of the current terms/privacy doc
// from the backend (GET /api/legal/:kind → { data: { kind, version, content_html } }).
import { api } from './api';

export type LegalKind = 'terms' | 'privacy' | 'dpa' | 'cookie-policy';

export interface LegalDoc {
  kind: LegalKind;
  version: string;
  content_html: string;
}

export function getLegalDoc(kind: LegalKind): Promise<{ data: LegalDoc }> {
  // Public endpoint — no auth token.
  return api.get<{ data: LegalDoc }>(`/api/legal/${kind}`);
}
