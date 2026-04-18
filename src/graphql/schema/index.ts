import { gql } from "apollo-server-express";

export const typeDefs = gql`
  type Actor {
    id: ID!
    userId: ID!
    login: String!
    displayName: String
    sessionIndex: String!
    ip: String
  }

  type ConversationPeer {
    userId: ID!
    login: String!
    displayName: String!
    avatarUrl: String
  }

  type ConversationSource {
    type: String!
    sourceId: ID
    transitionedAt: String
    transitionedBy: ID
  }

  type Conversation {
    id: ID!
    type: String!
    memberIds: [ID!]!
    membersCount: Int!
    createdBy: ID!
    createdAt: String!
    updatedAt: String!
    title: String
    lastMessageAt: String
    unreadCount: Int!
    lastReadMessageId: ID
    peer: ConversationPeer
    source: ConversationSource!
  }

  type MessageAttachment {
    id: ID!
    type: String!
    url: String
    mimeType: String
    fileName: String
    size: Int
    thumbnailUrl: String
  }

  type MessageReaction {
    id: ID!
    messageId: ID!
    actorId: ID!
    emoji: String!
    createdAt: String!
  }

  type AttachmentUploadTicket {
    uploadUrl: String!
    uploadMethod: String!
    expiresAt: String
    attachment: MessageAttachment!
  }

  type Message {
    id: ID!
    conversationId: ID!
    senderId: ID!
    text: String!
    attachments: [MessageAttachment!]!
    createdAt: String!
    updatedAt: String
    deletedAt: String
  }

  type ReadState {
    conversationId: ID!
    userId: ID!
    lastReadMessageId: ID
    updatedAt: String!
  }

  type GroupMembershipMutationResult {
    conversationId: ID!
    affectedUserId: ID!
    membersCount: Int!
  }

  type DeleteConversationResult {
    conversationId: ID!
    affectedUserId: ID!
    deletedForSelfOnly: Boolean!
    hiddenAt: String!
  }

  type MessageConnection {
    items: [Message!]!
    nextCursor: String
  }

  input MessageAttachmentInput {
    id: ID!
    type: String!
    url: String
    mimeType: String
    fileName: String
    size: Int
    thumbnailUrl: String
  }

  input CreateGroupConversationInput {
    title: String!
    memberUserIds: [ID!]
    memberIds: [ID!]
  }

  input SendMessageInput {
    conversationId: ID!
    text: String!
    attachments: [MessageAttachmentInput!]
  }

  input MessageReactionInput {
    messageId: ID!
    emoji: String!
  }

  input CreateMessageAttachmentUploadInput {
    type: String!
    fileName: String!
    mimeType: String!
    size: Int!
  }

  input UpdateGroupConversationInput {
    conversationId: ID!
    title: String!
  }

  input TransitionConversationToPublicationInput {
    conversationId: ID!
    publicationId: ID!
  }

  type Query {
    conversations: [Conversation!]!
    conversation(id: ID!): Conversation
    messages(conversationId: ID!, cursor: String, limit: Int = 20): MessageConnection!
    messageReactions(messageId: ID!): [MessageReaction!]!
  }

  type Mutation {
    createDirectConversation(participantId: ID!): Conversation!
    createGroupConversation(input: CreateGroupConversationInput!): Conversation!
    updateGroupConversation(input: UpdateGroupConversationInput!): Conversation!
    deleteConversation(conversationId: ID!): DeleteConversationResult!
    transitionConversationToPublication(
      input: TransitionConversationToPublicationInput!
    ): Conversation!
    leaveGroupConversation(conversationId: ID!): GroupMembershipMutationResult!
    removeGroupMember(conversationId: ID!, targetUserId: ID!): GroupMembershipMutationResult!
    addMessageReaction(input: MessageReactionInput!): MessageReaction!
    removeMessageReaction(input: MessageReactionInput!): Boolean!
    createMessageAttachmentUpload(input: CreateMessageAttachmentUploadInput!): AttachmentUploadTicket!
    sendMessage(input: SendMessageInput!): Message!
    markConversationRead(conversationId: ID!, messageId: ID): ReadState!
  }
`;
