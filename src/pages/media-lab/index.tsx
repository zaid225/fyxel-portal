// Media Lab (node-processor-app integration).
//
// A self-contained, auth-gated page that runs server-side FFmpeg conversions
// via the standalone Node media platform. Pick a tool, choose a file + params,
// and the page handles upload→job→poll→download through `useMediaConvert`.
//
// Lives outside the inventory tool-catalog dispatcher on purpose (no backend
// tool_id coupling); registered as a protected route `/media-lab` in App.tsx.
//
// i18n: all display copy comes from the `media-lab` namespace (PRD-19). Option
// values (mp3, mp4, fast, …) are format identifiers shown verbatim, not prose.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Progress } from '@/components/ui/progress';
import type { DriveImportPayload } from '@/components/drive/DriveImportButton';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMediaConvert } from '@/hooks/useMediaConvert';
import type { MediaTool } from '@/lib/mediaApi';
import { DriveImportButton } from '@/components/drive/DriveImportButton';
import { SaveToDriveButton } from '@/components/drive/SaveToDriveButton';
import { toolSupportsDrive } from '@/features/drive/toolSupportsDrive';

// ── Declarative tool config: drives the param form per tool. ──────────────────
// `labelKey` references the `media-lab:fields.*` namespace; option values are
// technical format ids (not translated).
type Field =
  | { key: string; labelKey: string; type: 'select'; options: string[]; default: string }
  | { key: string; labelKey: string; type: 'number'; default: number; min?: number; max?: number };

interface ToolConfig {
  tool: MediaTool;
  accept: string; // <input accept="">
  fields: Field[];
  buildParams: (v: Record<string, string>) => Record<string, unknown>;
}

// All Media Lab tools are file-bearing `media.*` inventory tools, so the
// Drive-import gating id derives directly from the selected MediaTool.
const inventoryIdFor = (tool: MediaTool): string => `media.${tool}`;

const num = (v: Record<string, string>, k: string, d: number) => {
  const n = Number(v[k]);
  return Number.isFinite(n) ? n : d;
};

const TOOLS: ToolConfig[] = [
  {
    tool: 'extract_audio',
    accept: 'video/*',
    fields: [{ key: 'target', labelKey: 'fields.format', type: 'select', options: ['mp3', 'aac', 'wav'], default: 'mp3' }],
    buildParams: (v) => ({ target: v.target ?? 'mp3' }),
  },
  {
    tool: 'audio_convert',
    accept: 'audio/*',
    fields: [{ key: 'target', labelKey: 'fields.format', type: 'select', options: ['mp3', 'aac', 'flac', 'wav', 'ogg'], default: 'mp3' }],
    buildParams: (v) => ({ target: v.target ?? 'mp3' }),
  },
  {
    tool: 'video_format_convert',
    accept: 'video/*',
    fields: [{ key: 'target', labelKey: 'fields.container', type: 'select', options: ['mp4', 'avi', 'mov', 'mkv', 'webm'], default: 'mp4' }],
    buildParams: (v) => ({ target: v.target ?? 'mp4', mode: 'auto' }),
  },
  {
    tool: 'video_compress',
    accept: 'video/*',
    fields: [{ key: 'quality', labelKey: 'fields.quality', type: 'select', options: ['high', 'balanced', 'small', 'tiny'], default: 'balanced' }],
    buildParams: (v) => ({ quality: v.quality ?? 'balanced' }),
  },
  {
    tool: 'video_to_gif',
    accept: 'video/*',
    fields: [
      { key: 'fps', labelKey: 'fields.fps', type: 'number', default: 15, min: 5, max: 30 },
      { key: 'width', labelKey: 'fields.width', type: 'number', default: 480, min: 64, max: 1280 },
    ],
    buildParams: (v) => ({ fps: num(v, 'fps', 15), width: num(v, 'width', 480), highQuality: true }),
  },
  {
    tool: 'gif_to_video',
    accept: 'image/gif',
    fields: [{ key: 'target', labelKey: 'fields.output', type: 'select', options: ['mp4', 'webm'], default: 'mp4' }],
    buildParams: (v) => ({ target: v.target ?? 'mp4', silent: true }),
  },
  {
    tool: 'video_trim',
    accept: 'video/*',
    fields: [
      { key: 'start', labelKey: 'fields.start', type: 'number', default: 0, min: 0 },
      { key: 'end', labelKey: 'fields.end', type: 'number', default: 10, min: 0 },
      { key: 'mode', labelKey: 'fields.mode', type: 'select', options: ['fast', 'precise'], default: 'fast' },
    ],
    buildParams: (v) => ({ start: num(v, 'start', 0), end: num(v, 'end', 10), mode: v.mode ?? 'fast' }),
  },
  {
    tool: 'audio_cut_merge',
    accept: 'audio/*',
    fields: [
      { key: 'start', labelKey: 'fields.start', type: 'number', default: 0, min: 0 },
      { key: 'end', labelKey: 'fields.end', type: 'number', default: 30, min: 0 },
      { key: 'target', labelKey: 'fields.format', type: 'select', options: ['mp3', 'aac', 'flac', 'wav', 'ogg'], default: 'mp3' },
    ],
    buildParams: (v) => ({
      operation: 'cut',
      trim: { start: num(v, 'start', 0), end: num(v, 'end', 30) },
      target: v.target ?? 'mp3',
    }),
  },
];

export default function MediaLabPage() {
  const { t } = useTranslation('media-lab');
  const [toolId, setToolId] = useState<MediaTool>(TOOLS[0]!.tool);
  const [file, setFile] = useState<File | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const { state, run, startFromDrive, reset } = useMediaConvert();

  const config = useMemo(() => TOOLS.find((tc) => tc.tool === toolId)!, [toolId]);

  /** Merge the current field values with each field's default, then build the
   *  tool params. Shared by the device-upload submit and the Drive flow so both
   *  send identical params for the same tool. */
  function buildParams(): Record<string, unknown> {
    const merged: Record<string, string> = {};
    for (const f of config.fields) merged[f.key] = values[f.key] ?? String(f.default);
    return config.buildParams(merged);
  }
  const busy =
    state.phase === 'uploading' ||
    state.phase === 'queued' ||
    state.phase === 'processing';

  function selectTool(tool: MediaTool) {
    setToolId(tool);
    setFile(null);
    setValues({});
    reset();
  }

  const driveSupported = toolSupportsDrive(inventoryIdFor(config.tool));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    void run(file, config.tool, buildParams());
  }

  // Drive import now feeds the REAL media pipeline: node ingests the file
  // Drive→R2 server-side, then the SAME `useMediaConvert` state machine drives
  // the progress + download UI below — identical to a device upload.
  function onDriveImport(payload: DriveImportPayload) {
    void startFromDrive({
      tool: config.tool,
      params: buildParams(),
      drive: {
        fileId: payload.fileId,
        accessToken: payload.accessToken,
        filename: payload.name,
        contentType: payload.mimeType,
        sizeBytes: payload.sizeBytes || undefined,
      },
    });
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground text-sm">{t('subtitle')}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{t(`tools.${config.tool}.label`)}</CardTitle>
          <CardDescription>{t(`tools.${config.tool}.description`)}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-5">
            {/* Tool picker */}
            <div className="space-y-2">
              <Label>{t('tool_label')}</Label>
              <Select value={toolId} onValueChange={(v) => selectTool(v as MediaTool)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TOOLS.map((tc) => (
                    <SelectItem key={tc.tool} value={tc.tool}>
                      {t(`tools.${tc.tool}.label`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* File picker */}
            <div className="space-y-2">
              <Label htmlFor="media-file">{t('file_label')}</Label>
              <Input
                id="media-file"
                type="file"
                accept={config.accept}
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              {file ? (
                <p className="text-muted-foreground text-xs">
                  {t('file_meta', { name: file.name, size: (file.size / 1024 / 1024).toFixed(1) })}
                </p>
              ) : null}

              {/* Drive import — server-side alternative to the device upload.
                  Gated by category (file-bearing) + the Phase 1 connection
                  (the button self-gates and renders a Connect deep-link when
                  Drive isn't connected). On pick it feeds the SAME
                  `useMediaConvert` pipeline as the device upload (node ingests
                  Drive→R2, runs the job), so the progress + download UI below
                  lights up identically. */}
              {driveSupported ? (
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-muted-foreground text-xs">{t('drive_import.or_label')}</span>
                  <DriveImportButton
                    mimeTypes={config.accept.endsWith('/*') ? [config.accept] : undefined}
                    variant="outline"
                    onDriveImport={onDriveImport}
                  />
                </div>
              ) : null}
            </div>

            {/* Per-tool params */}
            <div className="grid grid-cols-2 gap-3">
              {config.fields.map((f) => (
                <div key={f.key} className="space-y-2">
                  <Label htmlFor={`f-${f.key}`}>{t(f.labelKey)}</Label>
                  {f.type === 'select' ? (
                    <Select
                      value={values[f.key] ?? f.default}
                      onValueChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
                    >
                      <SelectTrigger id={`f-${f.key}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {f.options.map((o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={`f-${f.key}`}
                      type="number"
                      min={f.min}
                      max={f.max}
                      value={values[f.key] ?? String(f.default)}
                      disabled={busy}
                      onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!file || busy}>
                {busy ? t('working_cta') : t('convert_cta')}
              </Button>
              {state.phase !== 'idle' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={reset}
                  disabled={busy && state.phase === 'uploading'}
                >
                  {t('reset_cta')}
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Progress / result */}
      {state.phase !== 'idle' ? (
        <Card>
          <CardContent className="space-y-4 pt-6">
            {busy ? (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{t(`status.${state.phase}`)}</span>
                  <span className="text-muted-foreground">
                    {t('status.percent', { value: state.progress })}
                  </span>
                </div>
                <Progress value={state.progress} />
              </div>
            ) : null}

            {state.phase === 'completed' && state.downloadUrl ? (
              <Alert>
                <AlertTitle>{t('result.done_title')}</AlertTitle>
                <AlertDescription className="space-y-3">
                  <span>{t('result.done_desc')}</span>
                  {/* Download + (when an output asset id is available) Save to
                      Drive. SaveToDriveButton self-gates on the Phase 1 Drive
                      connection, so we render it whenever there's an output. */}
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={state.downloadUrl} download={state.downloadName}>
                      <Button type="button">
                        {t('result.download_cta', { name: state.downloadName })}
                      </Button>
                    </a>
                    {state.outputAssetId ? (
                      <SaveToDriveButton
                        assetId={state.outputAssetId}
                        filename={state.downloadName}
                      />
                    ) : null}
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            {state.phase === 'failed' ? (
              <Alert variant="destructive">
                <AlertTitle>{t('result.failed_title')}</AlertTitle>
                <AlertDescription>{state.error ?? t('result.unknown_error')}</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
