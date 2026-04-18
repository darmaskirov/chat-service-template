import { MediaAttachment } from "#infra/integrations/media/MediaAdapter.js";
import { MediaUploadTicket } from "#infra/integrations/media/MediaAdapter.js";

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  attachments: MediaAttachment[];
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
}

export interface MessageHistoryPage {
  items: MessageDto[];
  nextCursor: string | null;
}

export interface MessageReactionDto {
  id: string;
  messageId: string;
  actorId: string;
  emoji: string;
  createdAt: string;
}

export type AttachmentUploadTicketDto = MediaUploadTicket;
