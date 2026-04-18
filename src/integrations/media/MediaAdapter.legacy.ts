import { MediaAdapter, MediaAttachment, MediaUploadRequest, MediaUploadTicket } from "./MediaAdapter.js";
import { LegacyCoreClient } from "../legacy/LegacyCoreClient.js";

import { ValidationError } from "#shared/errors/ValidationError.js";

export class LegacyMediaAdapter implements MediaAdapter {
  constructor(private readonly legacyCoreClient: LegacyCoreClient) {}

  async normalizeAttachments(actorId: string, input: MediaAttachment[] | undefined): Promise<MediaAttachment[]> {
    if (!input?.length) {
      return [];
    }

    const uniqueById = new Map<string, MediaAttachment>();
    for (const attachment of input) {
      const id = attachment.id?.trim();
      const type = attachment.type?.trim();
      if (!id || !type) {
        throw new ValidationError("attachment id and type are required");
      }

      const size =
        attachment.size === undefined ? undefined : Number(attachment.size);
      if (size !== undefined && (!Number.isFinite(size) || size < 0)) {
        throw new ValidationError("attachment size must be a non-negative number");
      }

      uniqueById.set(id, {
        id,
        type,
        url: attachment.url?.trim() || undefined,
        mimeType: attachment.mimeType?.trim() || undefined,
        fileName: attachment.fileName?.trim() || undefined,
        size,
        thumbnailUrl: attachment.thumbnailUrl?.trim() || undefined
      });
    }

    return this.legacyCoreClient.resolveMediaAttachments(actorId, [...uniqueById.values()]);
  }

  async createUploadTicket(actorId: string, input: MediaUploadRequest): Promise<MediaUploadTicket> {
    if (!input.type.trim() || !input.fileName.trim() || !input.mimeType.trim() || input.size <= 0) {
      throw new ValidationError("valid upload request is required");
    }

    return this.legacyCoreClient.createMediaUploadTicket(actorId, {
      type: input.type.trim(),
      fileName: input.fileName.trim(),
      mimeType: input.mimeType.trim(),
      size: input.size
    });
  }
}
