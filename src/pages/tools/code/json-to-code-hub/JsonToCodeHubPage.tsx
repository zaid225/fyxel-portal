// JSON to Code Hub (code.json_to_code_hub).
//
// Hub page — routes the user to one of the per-language JSON-to-code
// generators that already ship as standalone tools.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Code } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Sub { slug: string; titleKey: string; descKey: string }
const SUBS: Sub[] = [
  { slug: '/tools/code/json-to-typescript', titleKey: 'json_to_code_hub.typescript', descKey: 'json_to_code_hub.typescript_desc' },
  { slug: '/tools/code/json-to-go', titleKey: 'json_to_code_hub.go', descKey: 'json_to_code_hub.go_desc' },
  { slug: '/tools/code/json-to-python', titleKey: 'json_to_code_hub.python', descKey: 'json_to_code_hub.python_desc' },
];

export interface JsonToCodeHubPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToCodeHubPage({ category, tool }: JsonToCodeHubPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>);
}
function Body() {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t('json_to_code_hub.intro')}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="json-to-code-hub-list">
        {SUBS.map((s) => (
          <li key={s.slug}>
            <Link to={s.slug} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg">
              <Card className="h-full transition-colors hover:border-primary/50">
                <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                  <Code className="h-5 w-5 text-muted-foreground" />
                  <CardTitle className="text-base">{t(s.titleKey)}</CardTitle>
                </CardHeader>
                <CardContent><CardDescription className="text-xs">{t(s.descKey)}</CardDescription></CardContent>
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
