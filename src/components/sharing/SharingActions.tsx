// SharingActions — universal share-link primitive UI (SHARING-01 portal
// slice). Renders the row of share-channel buttons described in
// `ui-architecture-prd.md §34.5`:
//
//   [Copy link] [Twitter] [LinkedIn] [WhatsApp] [Facebook] [Reddit] [Email] [Embed]
//
// Activation contract
// -------------------
// `<SharingActions>` is purely presentational — it expects the caller to
// have already created a share (via the future `/api/shares` POST that
// `prd-NN-shareable-runs.md` will spec) and to pass back the resulting
// `shortCode` + the canonical share URL via `canonicalUrl`. The component
// never mutates state on the server; it only handles channel-intent URLs,
// the copy-link clipboard action, and the embed-snippet modal.
//
// This split keeps the component reusable across:
//   - Tool-runner result cards (the primary call site once tool runners
//     land — Batch 04 / Phase 5).
//   - The future `/s/<short_code>` viewer page (re-share button).
//   - Future bulk-share surfaces in `/history` / `/drafts` (when share
//     batch creation lands).
//
// Channel filtering
// -----------------
// Each tool's TOOLS_INVENTORY.json entry picks a subset of channels via
// `meta.platform_capabilities.sharing.social_buttons[]`. The caller
// forwards that subset as the `channels` prop; everything else is
// hidden. Callers that want every channel can omit the prop — the
// `ALL_SHARE_CHANNELS` default renders all eight in the canonical
// ui-arch §34.5 order.
//
// What this component intentionally does NOT do
// ---------------------------------------------
//   - Create the share (no POST to /api/shares — that's the caller's job).
//   - Render the share page content (`<ResultCard>` is a sibling, not a
//     child). The share page composes this component below its content.
//   - Decide whether sharing is *allowed* for the tool (the runtime
//     guard in ui-arch §34.7 fires inside the create-share endpoint;
//     callers should never even mount this component when sharing is
//     disabled at the tool level).
//   - Implement Web Share API (`navigator.share`). Future enhancement —
//     gated behind a feature flag because the surface is mobile-only,
//     loses analytics granularity, and conflicts with the per-channel
//     `share.opened_on_channel` event the analytics dashboards depend on.

import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Copy,
  Twitter,
  Linkedin,
  MessageCircle,
  Facebook,
  AtSign,
  Mail,
  Code2,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { telemetry } from '@/lib/telemetry';
import {
  ALL_SHARE_CHANNELS,
  buildEmbedSnippet,
  buildShareIntentUrl,
  copyToClipboard,
  emitChannelOpened,
  type ShareChannel,
} from '@/lib/sharing';

export interface SharingActionsProps {
  /**
   * 8-char base62 short code returned by the future `/api/shares` POST.
   * Used to build the canonical URL (if `canonicalUrl` is omitted), the
   * embed iframe snippet, and every emitted telemetry event payload.
   */
  shortCode: string;

  /**
   * Tool id (database PK) — required by `share.copied` telemetry per
   * PRD-09 §143. Forwarded to every copy event so dashboards can slice
   * share-copy volume by tool without re-resolving the shortCode.
   */
  toolId: string;

  /**
   * Canonical share URL — what gets put into the clipboard on
   * `copy_link` and into every intent URL's `?url=` parameter. Caller
   * typically passes `buildCanonicalShareUrl(shortCode)`, but the prop
   * exists so the `/tools/<cat>/<slug>?share=<code>` tool-anchored
   * variant (ui-arch §34.1) can be passed instead.
   */
  canonicalUrl: string;

  /**
   * Short, human-friendly title used as the share intent's text
   * payload (Twitter tweet text, email subject, etc.). Typically
   * generated server-side from `sharing.og_title_template` at share
   * creation time and passed back to the FE alongside `shortCode`.
   */
  ogTitle: string;

  /**
   * Channels to render, in display order. Defaults to all eight
   * channels in ui-arch §34.5 canonical order. Tool-anchored callers
   * should forward `tool.sharing.social_buttons` from
   * TOOLS_INVENTORY.json.
   */
  channels?: readonly ShareChannel[];

  /**
   * Optional className passthrough for layout-only overrides. Layout
   * may shrink to a `<Share>` pill on mobile — control via a wrapping
   * `md:` Tailwind class on the caller's container.
   */
  className?: string;
}

interface ChannelMeta {
  icon: ReactElement;
  /** i18n key under the `sharing.channels` namespace for the aria-label. */
  ariaKey: string;
}

const CHANNEL_META: Record<Exclude<ShareChannel, 'copy_link' | 'embed_iframe'>, ChannelMeta> = {
  twitter: { icon: <Twitter className="h-4 w-4" />, ariaKey: 'channels.twitter' },
  linkedin: { icon: <Linkedin className="h-4 w-4" />, ariaKey: 'channels.linkedin' },
  whatsapp: { icon: <MessageCircle className="h-4 w-4" />, ariaKey: 'channels.whatsapp' },
  facebook: { icon: <Facebook className="h-4 w-4" />, ariaKey: 'channels.facebook' },
  reddit: { icon: <AtSign className="h-4 w-4" />, ariaKey: 'channels.reddit' },
  email: { icon: <Mail className="h-4 w-4" />, ariaKey: 'channels.email' },
};

export function SharingActions({
  shortCode,
  toolId,
  canonicalUrl,
  ogTitle,
  channels = ALL_SHARE_CHANNELS,
  className,
}: SharingActionsProps): ReactElement {
  const { t } = useTranslation('sharing');
  const [embedOpen, setEmbedOpen] = useState(false);
  const [copyLinkSucceeded, setCopyLinkSucceeded] = useState(false);

  async function handleCopyLink(): Promise<void> {
    const result = await copyToClipboard(canonicalUrl);
    if (result.ok) {
      telemetry.shareCopied({ shortCode, toolId });
      toast.success(t('toast.copied'));
      setCopyLinkSucceeded(true);
      // Reset the inline check icon back to the copy icon after a beat
      // so a second copy (e.g. user pastes wrong, then re-copies) shows
      // the same affordance. 1.6s matches the sonner success toast dwell
      // so the icon and the toast clear together.
      window.setTimeout(() => setCopyLinkSucceeded(false), 1600);
      return;
    }
    const reasonKey =
      result.reason === 'no-clipboard'
        ? 'toast.copy_failed_no_clipboard'
        : result.reason === 'denied'
          ? 'toast.copy_failed_denied'
          : 'toast.copy_failed_unknown';
    toast.error(t(reasonKey));
  }

  function handleChannelClick(channel: ShareChannel): void {
    const intent = buildShareIntentUrl(channel, { canonicalUrl, ogTitle });
    if (!intent) return;
    emitChannelOpened(channel, shortCode);
    // `noopener,noreferrer` is required — without `noopener` the target
    // page can use `window.opener` to navigate the Nexvert tab via
    // `window.opener.location = ...`. `noreferrer` is the same intent
    // for older Safari. Width/height omitted so the platforms render
    // their own intent dialog size.
    window.open(intent, '_blank', 'noopener,noreferrer');
  }

  function handleEmbedClick(): void {
    emitChannelOpened('embed_iframe', shortCode);
    setEmbedOpen(true);
  }

  async function handleCopyEmbedSnippet(snippet: string): Promise<void> {
    const result = await copyToClipboard(snippet);
    if (result.ok) {
      toast.success(t('toast.copied_snippet'));
      return;
    }
    const reasonKey =
      result.reason === 'no-clipboard'
        ? 'toast.copy_failed_no_clipboard'
        : result.reason === 'denied'
          ? 'toast.copy_failed_denied'
          : 'toast.copy_failed_unknown';
    toast.error(t(reasonKey));
  }

  const embedSnippet = buildEmbedSnippet(shortCode);

  return (
    <>
      <TooltipProvider delayDuration={400}>
        <div
          data-testid="sharing-actions"
          role="group"
          aria-label={t('actions.share')}
          className={cn('flex flex-wrap items-center gap-1.5', className)}
        >
          {channels.map((channel) => {
            if (channel === 'copy_link') {
              return (
                <Tooltip key="copy_link">
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleCopyLink}
                      aria-label={t('actions.copy_link')}
                      data-testid="sharing-actions-copy-link"
                    >
                      {copyLinkSucceeded ? (
                        <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{t('actions.copy_link_short')}</span>
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('actions.copy_link')}</TooltipContent>
                </Tooltip>
              );
            }

            if (channel === 'embed_iframe') {
              return (
                <Tooltip key="embed_iframe">
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={handleEmbedClick}
                      aria-label={t('channels.embed_iframe')}
                      data-testid="sharing-actions-embed"
                    >
                      <Code2 className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('channels.embed_iframe')}</TooltipContent>
                </Tooltip>
              );
            }

            const meta = CHANNEL_META[channel];
            const ariaLabel = t(meta.ariaKey);
            return (
              <Tooltip key={channel}>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleChannelClick(channel)}
                    aria-label={ariaLabel}
                    data-testid={`sharing-actions-channel-${channel}`}
                  >
                    {meta.icon}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">{ariaLabel}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </TooltipProvider>

      <Dialog open={embedOpen} onOpenChange={setEmbedOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('embed_modal.title')}</DialogTitle>
            <DialogDescription>{t('embed_modal.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label
              htmlFor="sharing-embed-snippet"
              className="text-sm font-medium text-foreground"
            >
              {t('embed_modal.snippet_label')}
            </label>
            <textarea
              id="sharing-embed-snippet"
              readOnly
              value={embedSnippet}
              data-testid="sharing-actions-embed-snippet"
              className="w-full rounded-md border border-input bg-muted/40 p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              rows={3}
              onFocus={(e) => e.currentTarget.select()}
            />
            <div className="flex justify-end">
              <Button
                onClick={() => handleCopyEmbedSnippet(embedSnippet)}
                data-testid="sharing-actions-embed-copy"
              >
                <Copy className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {t('actions.copy_snippet')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
