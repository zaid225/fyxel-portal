// iMessage Chat Generator (social_media.imessage_chat_generator).
//
// Renders a faithful iOS Messages thread preview. Lines prefixed with `>`
// are "sent" (blue, right-aligned); everything else is "received" (gray,
// left-aligned). Optional contact name + status time + Apple-style chrome.
// Downloadable as PNG via html2canvas.
import { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ChevronLeft, Video, Phone, Plus } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Bubble { side: 'sent' | 'received'; text: string }

export interface ImessageChatGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImessageChatGeneratorPage({ category, tool }: ImessageChatGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>);
}

function parseScript(raw: string): Bubble[] {
  return raw.split(/\r?\n/).map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('>')) return { side: 'sent' as const, text: trimmed.slice(1).trim() };
    return { side: 'received' as const, text: trimmed };
  }).filter((b): b is Bubble => b !== null);
}

function Body() {
  const { t } = useTranslation('tools');
  const [contact, setContact] = useState('Jordan');
  const [status, setStatus] = useState('iMessage · 2:14 PM');
  const [script, setScript] = useState('Yo did you see the new converter site?\n> the fyxel one? yeah, just signed up\nIt does base64 + json + every pdf thing without a server\n> exactly. no more "trust us bro" tools\nokay sending the link in the group chat now 🚀\n> 💯');
  const [showHeader, setShowHeader] = useState(true);
  const previewRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  const bubbles = parseScript(script);

  async function download() {
    if (!previewRef.current) return;
    setDownloading(true);
    try {
      const mod = await import('html2canvas-pro');
      const html2canvas = mod.default;
      const canvas = await html2canvas(previewRef.current, { backgroundColor: '#ffffff', useCORS: true, scale: 2, logging: false });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `imessage-${contact.toLowerCase() || 'chat'}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    } finally { setDownloading(false); }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('imessage_chat_generator.controls_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="img-contact" className="text-xs">{t('imessage_chat_generator.contact_label')}</Label>
                <Input id="img-contact" data-testid="img-contact" value={contact} onChange={(e) => setContact(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="img-status" className="text-xs">{t('imessage_chat_generator.status_label')}</Label>
                <Input id="img-status" data-testid="img-status" value={status} onChange={(e) => setStatus(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="img-script" className="text-xs">{t('imessage_chat_generator.script_label')}</Label>
              <Textarea id="img-script" data-testid="img-script" rows={10} value={script} onChange={(e) => setScript(e.target.value)} className="resize-y font-mono text-sm" />
              <p className="text-xs text-muted-foreground">{t('imessage_chat_generator.script_help')}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={showHeader} onChange={(e) => setShowHeader(e.target.checked)} data-testid="img-header-toggle" />
              {t('imessage_chat_generator.show_header_label')}
            </label>
            <Button onClick={download} disabled={downloading} size="lg" className="gap-2" data-testid="img-download"><Download className="h-4 w-4" />{downloading ? t('imessage_chat_generator.preparing') : t('imessage_chat_generator.download_cta')}</Button>
          </CardContent>
        </Card>

        {/* iMessage preview */}
        <div className="flex justify-center">
          <div ref={previewRef} className="w-[390px] overflow-hidden rounded-[40px] border-[10px] border-[#1a1a1a] bg-white font-[-apple-system,BlinkMacSystemFont,'SF_Pro_Text','Segoe_UI',sans-serif]" data-testid="img-preview">
            {/* iPhone status bar */}
            <div className="flex items-center justify-between bg-white px-7 pt-2 text-[14px] font-semibold text-black">
              <span>9:41</span>
              <span className="text-[10px]">●●●●● ▮▮▮</span>
            </div>

            {showHeader ? (
              <div className="flex items-center justify-between border-b border-[#e5e5ea] bg-white px-4 py-2 text-black">
                <ChevronLeft className="h-6 w-6 text-[#007aff]" />
                <div className="flex flex-col items-center">
                  <div className="mb-1 h-10 w-10 rounded-full bg-[#c7c7cc] text-center text-[16px] leading-[40px] text-white">{contact.charAt(0).toUpperCase() || '?'}</div>
                  <p className="text-[12px] font-semibold">{contact || 'Contact'}</p>
                </div>
                <div className="flex items-center gap-3 text-[#007aff]">
                  <Video className="h-5 w-5" />
                  <Phone className="h-5 w-5" />
                </div>
              </div>
            ) : null}

            <div className="bg-white px-3 py-3 text-black" style={{ minHeight: 360 }}>
              {status ? <p className="mb-2 text-center text-[11px] text-[#8e8e93]">{status}</p> : null}
              <div className="space-y-1">
                {bubbles.map((b, i) => {
                  const prev = bubbles[i - 1];
                  const isFirst = !prev || prev.side !== b.side;
                  return (
                    <div key={i} className={`flex ${b.side === 'sent' ? 'justify-end' : 'justify-start'} ${isFirst ? 'mt-2' : ''}`}>
                      <div
                        className={
                          b.side === 'sent'
                            ? 'max-w-[75%] rounded-2xl bg-[#007aff] px-3 py-1.5 text-[15px] leading-snug text-white'
                            : 'max-w-[75%] rounded-2xl bg-[#e9e9eb] px-3 py-1.5 text-[15px] leading-snug text-black'
                        }
                        style={{ wordBreak: 'break-word' }}
                      >
                        {b.text}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Input row */}
            <div className="flex items-center gap-2 border-t border-[#e5e5ea] bg-white px-3 py-2 text-black">
              <Plus className="h-7 w-7 rounded-full bg-[#e9e9eb] p-1 text-[#8e8e93]" />
              <div className="flex-1 rounded-full border border-[#e5e5ea] px-3 py-1 text-[14px] text-[#8e8e93]">iMessage</div>
              <span className="text-[14px] text-[#007aff]">●</span>
            </div>

            {/* Home indicator */}
            <div className="flex justify-center py-1.5 bg-white"><div className="h-1 w-32 rounded-full bg-black" /></div>
          </div>
        </div>
      </div>
    </div>
  );
}
