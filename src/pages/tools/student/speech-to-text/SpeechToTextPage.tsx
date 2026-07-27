// Speech to Text (student.speech_to_text).
//
// Uses the browser's Web Speech Recognition API (SpeechRecognition /
// webkitSpeechRecognition). NO third-party SDK, NO upload — the recording
// happens locally in the browser and is sent to the OS/browser's built-in
// recognizer. Chromium-family browsers stream the audio to a vendor cloud
// service for transcription; Safari uses on-device dictation. Either way,
// no third-party SDK is loaded by Fyxel.
//
// Controls: language picker, interim-results toggle, start/stop, append
// vs. replace mode, copy + download.
//
// The page degrades gracefully if the API is absent (Firefox + most
// non-Chromium browsers expose neither).

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic, MicOff, Copy, Download, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Subset of common dictation locales — keeps the picker manageable.
// Browsers accept any BCP-47 language tag the user types into a custom build.
const LANGUAGES: { code: string; label: string }[] = [
  { code: 'en-US', label: 'English (United States)' },
  { code: 'en-GB', label: 'English (United Kingdom)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-MX', label: 'Spanish (Mexico)' },
  { code: 'fr-FR', label: 'French (France)' },
  { code: 'de-DE', label: 'German (Germany)' },
  { code: 'hi-IN', label: 'Hindi (India)' },
  { code: 'ja-JP', label: 'Japanese (Japan)' },
  { code: 'zh-CN', label: 'Chinese (Mandarin)' },
  { code: 'pt-BR', label: 'Portuguese (Brazil)' },
  { code: 'ar-SA', label: 'Arabic (Saudi Arabia)' },
];

// Minimal typings for the Web Speech API — TypeScript's lib.dom doesn't
// ship strict types for these, and we don't want to depend on a 3rd-party
// types package. Marked as `unknown`-erring to keep the call sites safe.
interface RecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }>;
  resultIndex: number;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

function getRecognitionCtor(): { new (): SpeechRecognitionLike } | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: { new (): SpeechRecognitionLike };
    webkitSpeechRecognition?: { new (): SpeechRecognitionLike };
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface SpeechToTextPageProps { category: PublicCategory; tool: PublicTool; }
export default function SpeechToTextPage({ category, tool }: SpeechToTextPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const RecognitionCtor = getRecognitionCtor();
  const supported = RecognitionCtor !== null;

  const [lang, setLang] = useState('en-US');
  const [interim, setInterim] = useState(true);
  const [appendMode, setAppendMode] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [interimText, setInterimText] = useState('');
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  // The onresult closure captures state at start() time — reading appendMode
  // through a ref keeps the "Append to existing text" toggle live during a
  // recording session (it's the one knob NOT disabled while recording).
  const appendModeRef = useRef(appendMode);
  appendModeRef.current = appendMode;

  // Clean up on unmount.
  useEffect(() => {
    return () => {
      try {
        recRef.current?.abort();
      } catch {
        /* noop */
      }
    };
  }, []);

  function start() {
    if (!supported || !RecognitionCtor) return;
    setError(null);
    const rec = new RecognitionCtor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = interim;
    rec.onresult = (e) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const result = e.results[i]!;
        const text = result[0]?.transcript ?? '';
        if (result.isFinal) finalChunk += text;
        else interimChunk += text;
      }
      if (finalChunk) {
        setTranscript((prev) => (appendModeRef.current ? prev + finalChunk : finalChunk));
        setInterimText('');
      } else {
        setInterimText(interimChunk);
      }
    };
    rec.onerror = (e) => {
      setError(e.error);
      setRecording(false);
    };
    rec.onend = () => {
      setRecording(false);
      setInterimText('');
    };
    try {
      rec.start();
      recRef.current = rec;
      setRecording(true);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function stop() {
    try {
      recRef.current?.stop();
    } catch {
      /* noop */
    }
    setRecording(false);
  }

  function clear() {
    setTranscript('');
    setInterimText('');
  }

  function handleCopy() {
    if (transcript.length === 0) return;
    navigator.clipboard.writeText(transcript).then(
      () => toast.success(t('shell.copied', { defaultValue: 'Copied' })),
      () => toast.error(t('shell.copy_failed', { defaultValue: 'Copy failed' })),
    );
  }

  function handleDownload() {
    if (transcript.length === 0) return;
    const blob = new Blob([transcript], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transcript-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Mic className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('speech_to_text.input_heading', { defaultValue: 'Speech to text' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!supported ? (
            <Alert variant="destructive" data-testid="stt-unsupported">
              <AlertDescription>
                {t('speech_to_text.unsupported', { defaultValue: 'Your browser does not expose the Speech Recognition API. Try Chrome, Edge, or Safari on a desktop OS.' })}
              </AlertDescription>
            </Alert>
          ) : null}

          {error ? (
            <Alert variant="destructive" data-testid="stt-error">
              <AlertDescription>
                {t('speech_to_text.error_prefix', { defaultValue: 'Recognition error' })}: {error}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="space-y-1.5 sm:col-span-1">
              <Label htmlFor="stt-lang">{t('speech_to_text.lang_label', { defaultValue: 'Language' })}</Label>
              <Select value={lang} onValueChange={setLang} disabled={!supported || recording}>
                <SelectTrigger id="stt-lang" data-testid="stt-lang">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => (
                    <SelectItem key={l.code} value={l.code}>{l.label} ({l.code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="stt-interim"
                data-testid="stt-interim"
                checked={interim}
                onCheckedChange={setInterim}
                disabled={!supported || recording}
              />
              <Label htmlFor="stt-interim" className="text-sm font-normal cursor-pointer">
                {t('speech_to_text.interim_label', { defaultValue: 'Show interim results' })}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="stt-append"
                data-testid="stt-append"
                checked={appendMode}
                onCheckedChange={setAppendMode}
                disabled={!supported}
              />
              <Label htmlFor="stt-append" className="text-sm font-normal cursor-pointer">
                {t('speech_to_text.append_label', { defaultValue: 'Append to existing text' })}
              </Label>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {recording ? (
              <Button onClick={stop} variant="destructive" className="gap-1.5" data-testid="stt-stop">
                <MicOff className="h-4 w-4" aria-hidden="true" />
                {t('speech_to_text.stop', { defaultValue: 'Stop recording' })}
              </Button>
            ) : (
              <Button onClick={start} disabled={!supported} className="gap-1.5" data-testid="stt-start">
                <Mic className="h-4 w-4" aria-hidden="true" />
                {t('speech_to_text.start', { defaultValue: 'Start recording' })}
              </Button>
            )}
            <Badge variant="outline" className={`text-[10px] ${recording ? 'border-rose-500/40 text-rose-700 dark:text-rose-300' : ''}`} data-testid="stt-state">
              {recording
                ? t('speech_to_text.state_recording', { defaultValue: 'Recording' })
                : t('speech_to_text.state_idle', { defaultValue: 'Idle' })}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="stt-output-card">
        <CardHeader>
          <CardTitle className="text-lg flex items-center justify-between gap-2">
            <span>{t('shell.output_heading', { defaultValue: 'Transcript' })}</span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopy} disabled={transcript.length === 0} data-testid="stt-copy">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('shell.copy_output', { defaultValue: 'Copy' })}
              </Button>
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleDownload} disabled={transcript.length === 0} data-testid="stt-download">
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('speech_to_text.download', { defaultValue: 'Download .txt' })}
              </Button>
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={clear} disabled={transcript.length === 0 && interimText.length === 0} data-testid="stt-clear">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('speech_to_text.clear', { defaultValue: 'Clear' })}
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            data-testid="stt-transcript"
            value={transcript + (interimText ? `\n${interimText}` : '')}
            onChange={(e) => setTranscript(e.target.value)}
            // While recording, the value blends `transcript + interim`; a manual
            // edit would bake interim words into `transcript` and the next final
            // result would append them AGAIN (duplicated text). Read-only during
            // capture; editable the moment recording stops.
            readOnly={recording}
            rows={10}
            placeholder={t('speech_to_text.empty_placeholder', { defaultValue: 'Click "Start recording" and speak. Transcript appears here.' })}
            className="font-sans text-sm resize-y"
          />
        </CardContent>
      </Card>
    </div>
  );
}
