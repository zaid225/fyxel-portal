// ImageObjectRemover (image.image_object_remover) — server-bound proxy.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload } from 'lucide-react';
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

export interface ImageObjectRemoverPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageObjectRemoverPage({ category, tool }: ImageObjectRemoverPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const imgRef = useRef<HTMLInputElement>(null);
  const maskRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState('');
  const [mask, setMask] = useState('');
  async function onImg(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (f) setImage(await readFile(f));
  }
  async function onMask(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (f) setMask(await readFile(f));
  }
  return (
    <ProxyToolShell toolId="image.image_object_remover" toolFullSlug={slug} testidPrefix="image_object_remover"
      canRun={!!image && !!mask} buildInputs={() => ({ image, mask })}
      inputs={<div className="space-y-3">
        <div className="space-y-2"><Label htmlFor="image_object_remover-img">{t('image_object_remover.image_label')}</Label>
          <input ref={imgRef} id="image_object_remover-img" data-testid="image_object_remover-img" type="file" accept="image/*" onChange={onImg} className="text-sm" />
        </div>
        <div className="space-y-2"><Label htmlFor="image_object_remover-mask">{t('image_object_remover.mask_label')}</Label>
          <input ref={maskRef} id="image_object_remover-mask" data-testid="image_object_remover-mask" type="file" accept="image/*" onChange={onMask} className="text-sm" />
          <p className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('image_object_remover.mask_help')}</p>
        </div>
      </div>}
      renderOutputs={(outputs) => {
        const url = (outputs as Record<string, unknown>).output_image as string | undefined;
        return url ? <img src={url} alt="" className="mx-auto max-w-full rounded-md border" data-testid="image_object_remover-out-img" />
          : <pre className="rounded-md border bg-muted/20 p-3 text-xs">{JSON.stringify(outputs, null, 2)}</pre>;
      }}
    />
  );
}
