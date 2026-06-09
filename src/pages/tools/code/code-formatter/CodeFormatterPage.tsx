// Code Formatter Hub (code.code_formatter).
//
// Hub page — routes the user to one of the per-language formatters.
// The matching inventory tool is meant to be a navigator, since each
// language has its own dedicated runner + tool that already ships.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Code, FileCode2, Database, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Sub { slug: string; icon: typeof Code; titleKey: string; descKey: string }
const SUBS: Sub[] = [
  { slug: '/tools/code/html-beautify', icon: FileCode2, titleKey: 'code_formatter.html_beautify', descKey: 'code_formatter.html_beautify_desc' },
  { slug: '/tools/code/html-minify', icon: FileCode2, titleKey: 'code_formatter.html_minify', descKey: 'code_formatter.html_minify_desc' },
  { slug: '/tools/code/css-beautify', icon: Sparkles, titleKey: 'code_formatter.css_beautify', descKey: 'code_formatter.css_beautify_desc' },
  { slug: '/tools/code/css-minify', icon: Sparkles, titleKey: 'code_formatter.css_minify', descKey: 'code_formatter.css_minify_desc' },
  { slug: '/tools/code/js-beautify', icon: Code, titleKey: 'code_formatter.js_beautify', descKey: 'code_formatter.js_beautify_desc' },
  { slug: '/tools/code/js-minify', icon: Code, titleKey: 'code_formatter.js_minify', descKey: 'code_formatter.js_minify_desc' },
  { slug: '/tools/code/sql-format', icon: Database, titleKey: 'code_formatter.sql_format', descKey: 'code_formatter.sql_format_desc' },
  { slug: '/tools/code/sql-minify', icon: Database, titleKey: 'code_formatter.sql_minify', descKey: 'code_formatter.sql_minify_desc' },
  { slug: '/tools/code/yaml-formatter', icon: FileCode2, titleKey: 'code_formatter.yaml_formatter', descKey: 'code_formatter.yaml_formatter_desc' },
];

export interface CodeFormatterPageProps { category: PublicCategory; tool: PublicTool; }
export default function CodeFormatterPage({ category, tool }: CodeFormatterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>);
}
function Body() {
  const { t } = useTranslation('tools');
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t('code_formatter.intro')}</p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="code-formatter-list">
        {SUBS.map((s) => {
          const Icon = s.icon;
          return (
            <li key={s.slug}>
              <Link to={s.slug} className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-lg">
                <Card className="h-full transition-colors hover:border-primary/50">
                  <CardHeader className="flex flex-row items-center gap-3 space-y-0">
                    <Icon className="h-5 w-5 text-muted-foreground" />
                    <div><CardTitle className="text-base">{t(s.titleKey)}</CardTitle></div>
                  </CardHeader>
                  <CardContent><CardDescription className="text-xs">{t(s.descKey)}</CardDescription></CardContent>
                </Card>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
