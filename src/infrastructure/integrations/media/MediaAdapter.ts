export interface MediaAttachment {
  id: string;
  type: string;
  url?: string;
  mimeType?: string;
  fileName?: string;
  size?: number;
  thumbnailUrl?: string;
}

export interface MediaUploadRequest {
  type: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export interface MediaUploadTicket {
  attachment: MediaAttachment;
  uploadUrl: string;
  uploadMethod: "PUT" | "POST";
  uploadHeaders?: Record<string, string>;
  expiresAt?: string;
}

export interface MediaAdapter {
  normalizeAttachments(actorId: string, input: MediaAttachment[] | undefined): Promise<MediaAttachment[]>;
  createUploadTicket(actorId: string, input: MediaUploadRequest): Promise<MediaUploadTicket>;
}
