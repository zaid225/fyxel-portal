// PdfPasswordRemove (pdf.password_remove) — server-bound proxy.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

export interface PdfPasswordRemovePageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfPasswordRemovePage({ category, tool }: PdfPasswordRemovePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [pdf, setPdf] = useState('');
  const [fileName, setFileName] = useState('');
  const [password, setPassword] = useState('');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setPdf(await readFile(f)); setFileName(f.name);
  }
  function clear() { setPdf(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <ProxyToolShell toolId="pdf.password_remove" toolFullSlug={slug} testidPrefix="password_remove"
      canRun={!!pdf && password.length > 0} buildInputs={() => ({ pdf, password, file_name: fileName })}
      inputs={<div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="password_remove-file">{t('password_remove.file_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="password_remove-file" data-testid="password_remove-file" type="file" accept=".pdf,application/pdf" onChange={onFile} className="text-sm" />
            {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="password_remove-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('password_remove.upload_hint')}</span>}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password_remove-pw">{t('password_remove.password_label')}</Label>
          <Input id="password_remove-pw" data-testid="password_remove-pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="password_remove-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
