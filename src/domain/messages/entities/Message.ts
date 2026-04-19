import { MediaAttachment } from "#domain/ports/MediaAdapter.js";

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  attachments: MediaAttachment[];
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string;
}
