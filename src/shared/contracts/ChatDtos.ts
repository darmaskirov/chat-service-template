import { MediaAttachment } from "#integrations/media/MediaAdapter.js";
import { MediaUploadTicket } from "#integrations/media/MediaAdapter.js";

export interface ConversationPeerSummary {
  userId: string;
  login: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface ConversationSourceSummary {
  type: "native" | "publication";
  sourceId?: string;
  transitionedAt?: string;
  transitionedBy?: string;
}

export interface ConversationSummary {
  id: string;
  type: "private" | "group";
  title?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt?: string;
  unreadCount: number;
  lastReadMessageId?: string;
  memberIds: string[];
  membersCount: number;
  peer?: ConversationPeerSummary;
  source: ConversationSourceSummary;
}

export interface GroupMembershipMutationResult {
  conversationId: string;
  affectedUserId: string;
  membersCount: number;
}

export interface DeleteConversationResult {
  conversationId: string;
  affectedUserId: string;
  deletedForSelfOnly: boolean;
  hiddenAt: string;
}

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
