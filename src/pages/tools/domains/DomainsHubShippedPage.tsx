// Thin wrapper registered in `SHIPPED_TOOL_PAGES['domains.valuation']` so
// the generic per-tool dispatcher (`/tools/<category>/domain-valuation`,
// once the tool is seeded in the public catalog) renders the exact same hub
// as the dedicated `/tools/domains` route in App.tsx. `category`/`tool` are
// intentionally unused — the hub owns its own header/SEO-relevant copy and
// doesn't need the catalog row's breadcrumb chrome (mirrors how `/chat` and
// the other top-level "my X" surfaces bring their own shell rather than
// `ToolPageShell`).
import type { ShippedToolPageProps } from '@/pages/tools/_shipped';
import DomainsHubPage from './DomainsHubPage';

export default function DomainsHubShippedPage(_props: ShippedToolPageProps) {
  return <DomainsHubPage />;
}
