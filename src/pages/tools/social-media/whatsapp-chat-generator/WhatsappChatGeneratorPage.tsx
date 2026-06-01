// WhatsApp Chat Generator page (social_media.whatsapp_chat_generator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Message { sender: string; text: string; }

export interface WhatsappChatGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function WhatsappChatGeneratorPage({ category, tool }: WhatsappChatGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  chat: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', chat: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [messages, setMessages] = useState<Message[]>([
    { sender: 'Alice', text: 'Hey, are you free tomorrow?' },
    { sender: 'Bob', text: 'Yeah, what\'s up?' },
    { sender: 'Alice', text: 'Coffee at 10?' },
  ]);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await socialMediaRunner.run({
      toolId: 'social_media.whatsapp_chat_generator',
      toolSlug: toolFullSlug,
      inputs: { messages },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        chat: typeof o.chat === 'string' ? o.chat : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.chat) return;
    try { await navigator.clipboard.writeText(state.chat); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  function update(i: number, key: keyof Message, v: string) {
    setMessages(messages.map((m, idx) => idx === i ? { ...m, [key]: v } : m));
  }
  function add() { setMessages([...messages, { sender: '', text: '' }]); }
  function remove(i: number) { setMessages(messages.filter((_, idx) => idx !== i)); }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label>{t('whatsapp_chat_generator.messages_label')}</Label>
          {messages.map((m, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[1fr_3fr_auto] items-start" data-testid={`wcg-msg-${i}`}>
              <Input type="text" value={m.sender} placeholder={t('whatsapp_chat_generator.sender_placeholder')}
                onChange={(e) => update(i, 'sender', e.target.value)} className="font-mono" data-testid={`wcg-msg-${i}-sender`} />
              <Textarea rows={1} value={m.text}
                onChange={(e) => update(i, 'text', e.target.value)} className="font-mono"
                placeholder={t('whatsapp_chat_generator.text_placeholder')} data-testid={`wcg-msg-${i}-text`} />
              <Button variant="ghost" size="sm" onClick={() => remove(i)} aria-label={`remove message ${i}`} className="shrink-0">
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={add} className="gap-1" data-testid="wcg-add">
            <Plus className="h-4 w-4" aria-hidden="true" />{t('whatsapp_chat_generator.add_cta')}
          </Button>
          <div>
            <Button data-testid="wcg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="wcg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.chat ? (
            <>
              <pre data-testid="wcg-chat" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.chat}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="wcg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="wcg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="wcg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
