// useChatUpload — presign → PUT → descriptor for chat attachments.
//
// Mirrors the repo's backend-mediated presign pattern (mediaApi.uploadBytesToR2):
//   1. POST /rooms/:id/attachments/presign { filename, content_type, size_bytes }
//      → { upload_url, r2_key }.
//   2. PUT the raw File bytes to `upload_url` (echo the file's Content-Type).
//   3. Return a MessageAttachmentInput descriptor (the SAME r2_key) for the
//      caller to echo on message-create.
//
// The presign endpoint may answer 501 NOT_IMPLEMENTED in environments where R2
// isn't provisioned; callers surface that as a "coming soon" affordance rather
// than a hard error (per the repo NOT_IMPLEMENTED convention).

import { useCallback, useState } from 'react';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { ApiError } from '@/lib/api';
import * as chatApi from '@/lib/chatApi';
import type { MessageAttachmentInput } from '@/lib/chatApi';

export interface PendingAttachment {
  /** Stable client id for keying + removal before send. */
  tempId: string;
  file: File;
  status: 'uploading' | 'ready' | 'error';
  /** Present once uploaded — what we echo on message-create. */
  descriptor?: MessageAttachmentInput;
  /** Error code (e.g. NOT_IMPLEMENTED, CHAT_ATTACHMENT_TOO_LARGE, NETWORK_ERROR). */
  errorCode?: string;
}

export function useChatUpload(roomId: string) {
  const { getToken } = useClerkAuth();
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);

  const patch = useCallback((tempId: string, next: Partial<PendingAttachment>) => {
    setAttachments((prev) => prev.map((a) => (a.tempId === tempId ? { ...a, ...next } : a)));
  }, []);

  /** Returns the error codes encountered (empty when all uploads succeeded),
   *  so callers can surface a toast without reading post-await stale state. */
  const addFiles = useCallback(
    async (files: File[]): Promise<string[]> => {
      const queued: PendingAttachment[] = files.map((file) => ({
        tempId: crypto.randomUUID(),
        file,
        status: file.size > chatApi.CHAT_ATTACHMENT_MAX_BYTES ? 'error' : 'uploading',
        errorCode: file.size > chatApi.CHAT_ATTACHMENT_MAX_BYTES ? 'CHAT_ATTACHMENT_TOO_LARGE' : undefined,
      }));
      setAttachments((prev) => [...prev, ...queued]);

      const errorCodes: string[] = [];
      for (const item of queued) {
        if (item.status === 'error') {
          if (item.errorCode) errorCodes.push(item.errorCode);
          continue;
        }
        try {
          const token = await getToken();
          const presigned = await chatApi.presignAttachment(
            roomId,
            { filename: item.file.name, content_type: item.file.type || 'application/octet-stream', size_bytes: item.file.size },
            { token },
          );
          await chatApi.uploadAttachmentBytes(presigned.uploadUrl, item.file);
          patch(item.tempId, {
            status: 'ready',
            descriptor: {
              r2_key: presigned.r2Key,
              filename: item.file.name,
              content_type: item.file.type || 'application/octet-stream',
              size_bytes: item.file.size,
            },
          });
        } catch (err) {
          const code = err instanceof ApiError ? err.code : 'NETWORK_ERROR';
          errorCodes.push(code);
          patch(item.tempId, { status: 'error', errorCode: code });
        }
      }
      return errorCodes;
    },
    [roomId, getToken, patch],
  );

  const remove = useCallback((tempId: string) => {
    setAttachments((prev) => prev.filter((a) => a.tempId !== tempId));
  }, []);

  const reset = useCallback(() => setAttachments([]), []);

  const readyDescriptors = attachments
    .filter((a) => a.status === 'ready' && a.descriptor)
    .map((a) => a.descriptor as MessageAttachmentInput);
  const isUploading = attachments.some((a) => a.status === 'uploading');

  return { attachments, addFiles, remove, reset, readyDescriptors, isUploading };
}
