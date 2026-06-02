// AiScreenshotToCode (image.ai_screenshot_to_code) — server-bound proxy.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

async function readFile(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => reject(new Error('read fail'));
    r.readAsDataURL(f);
  });
}

export interface AiScreenshotToCodePageProps { category: PublicCategory; tool: PublicTool; }
export default function AiScreenshotToCodePage({ category, tool }: AiScreenshotToCodePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <ProxyToolShell toolId="image.ai_screenshot_to_code" toolFullSlug={slug} testidPrefix="ai_screenshot_to_code"
      canRun={!!data} buildInputs={() => ({ image: data, file_name: fileName })}
      inputs={<div className="space-y-2">
        <Label htmlFor="ai_screenshot_to_code-file">{t('ai_screenshot_to_code.file_label')}</Label>
        <div className="flex items-center gap-2">
          <input ref={fileRef} id="ai_screenshot_to_code-file" data-testid="ai_screenshot_to_code-file" type="file" accept={`image/*`} onChange={onFile} className="text-sm" />
          {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="ai_screenshot_to_code-clear"><X className="h-4 w-4" /></Button></>)
            : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('ai_screenshot_to_code.upload_hint')}</span>}
        </div>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="ai_screenshot_to_code-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
