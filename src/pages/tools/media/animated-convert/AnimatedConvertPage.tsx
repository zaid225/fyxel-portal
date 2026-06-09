// AnimatedConvert (media.animated_convert) — server-bound proxy.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

export interface AnimatedConvertPageProps { category: PublicCategory; tool: PublicTool; }
export default function AnimatedConvertPage({ category, tool }: AnimatedConvertPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState('gif');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <ProxyToolShell toolId="media.animated_convert" toolFullSlug={slug} testidPrefix="animated_convert"
      canRun={!!data} buildInputs={() => ({ file: data, format, file_name: fileName })}
      inputs={<div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="animated_convert-file">{t('animated_convert.file_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="animated_convert-file" data-testid="animated_convert-file" type="file" accept="image/*,video/*" onChange={onFile} className="text-sm" />
            {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="animated_convert-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('animated_convert.upload_hint')}</span>}
          </div>
        </div>
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="animated_convert-fmt">{t('animated_convert.format_label')}</Label>
          <Select value={format} onValueChange={setFormat}>
            <SelectTrigger id="animated_convert-fmt" data-testid="animated_convert-fmt"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="gif">GIF</SelectItem>, <SelectItem value="webp">WEBP</SelectItem>, <SelectItem value="mp4">MP4</SelectItem>, <SelectItem value="webm">WEBM</SelectItem></SelectContent>
          </Select>
        </div>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="animated_convert-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
