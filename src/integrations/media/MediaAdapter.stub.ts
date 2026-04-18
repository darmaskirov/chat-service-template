import { MediaAdapter, MediaAttachment, MediaUploadRequest, MediaUploadTicket } from "./MediaAdapter.js";

import { ValidationError } from "#shared/errors/ValidationError.js";

export class MediaAdapterStub implements MediaAdapter {
  async normalizeAttachments(_actorId: string, input: MediaAttachment[] | undefined): Promise<MediaAttachment[]> {
    if (!input?.length) {
      return [];
    }

    const uniqueById = new Map<string, MediaAttachment>();
    for (const attachment of input) {
      if (!attachment.id?.trim() || !attachment.type?.trim()) {
        throw new ValidationError("attachment id and type are required");
      }

      uniqueById.set(attachment.id, {
        id: attachment.id.trim(),
        type: attachment.type.trim(),
        url: attachment.url?.trim() || undefined,
        mimeType: attachment.mimeType?.trim() || undefined,
        fileName: attachment.fileName?.trim() || undefined,
        size: typeof attachment.size === "number" ? attachment.size : undefined,
        thumbnailUrl: attachment.thumbnailUrl?.trim() || undefined
      });
    }

    // TODO: Resolve media ids against legacy upload/media infrastructure.
    return [...uniqueById.values()];
  }

  async createUploadTicket(actorId: string, input: MediaUploadRequest): Promise<MediaUploadTicket> {
    if (!input.fileName.trim() || !input.mimeType.trim() || !input.type.trim() || input.size <= 0) {
      throw new ValidationError("valid upload request is required");
    }

    const attachmentId = `upload_${actorId}_${Date.now()}`;
    return {
      attachment: {
        id: attachmentId,
        type: input.type.trim(),
        mimeType: input.mimeType.trim(),
        fileName: input.fileName.trim(),
        size: input.size,
        url: `https://media.local/${attachmentId}`
      },
      uploadUrl: `https://uploads.local/${attachmentId}`,
      uploadMethod: "PUT",
      uploadHeaders: {
        "content-type": input.mimeType.trim()
      },
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
    };
  }
}
