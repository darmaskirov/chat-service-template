import mongoose, { Schema } from "mongoose";

export const conversationSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ["private", "group"], required: true, index: true },
    title: { type: String },
    source: {
      type: {
        type: String,
        enum: ["native", "publication"],
        default: "native"
      },
      sourceId: { type: String },
      transitionedAt: { type: Date },
      transitionedBy: { type: String }
    },
    createdBy: { type: String, required: true, index: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true, index: true },
    lastMessageAt: { type: Date, index: true }
  },
  { versionKey: false }
);

export const conversationMemberSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    conversationId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ["owner", "member"], required: true },
    joinedAt: { type: Date, required: true },
    lastReadMessageId: { type: String },
    hiddenAt: { type: Date, index: true }
  },
  { versionKey: false }
);

conversationMemberSchema.index({ conversationId: 1, userId: 1 }, { unique: true });

export const messageSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    conversationId: { type: String, required: true, index: true },
    senderId: { type: String, required: true, index: true },
    text: { type: String, required: true },
    attachments: {
      type: [
        {
          id: { type: String, required: true },
          type: { type: String, required: true },
          url: { type: String },
          mimeType: { type: String },
          fileName: { type: String },
          size: { type: Number },
          thumbnailUrl: { type: String }
        }
      ],
      default: []
    },
    createdAt: { type: Date, required: true, index: true },
    updatedAt: { type: Date },
    deletedAt: { type: Date }
  },
  { versionKey: false }
);

messageSchema.index({ conversationId: 1, createdAt: -1 });

export const readStateSchema = new Schema(
  {
    conversationId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    lastReadMessageId: { type: String },
    updatedAt: { type: Date, required: true }
  },
  { versionKey: false }
);

readStateSchema.index({ conversationId: 1, userId: 1 }, { unique: true });

export const messageReactionSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    messageId: { type: String, required: true, index: true },
    actorId: { type: String, required: true, index: true },
    emoji: { type: String, required: true },
    createdAt: { type: Date, required: true }
  },
  { versionKey: false }
);

messageReactionSchema.index({ messageId: 1, actorId: 1, emoji: 1 }, { unique: true });

export const ConversationModel =
  mongoose.models.ChatConversation || mongoose.model("ChatConversation", conversationSchema);

export const ConversationMemberModel =
  mongoose.models.ChatConversationMember ||
  mongoose.model("ChatConversationMember", conversationMemberSchema);

export const MessageModel =
  mongoose.models.ChatMessage || mongoose.model("ChatMessage", messageSchema);

export const ReadStateModel =
  mongoose.models.ChatReadState || mongoose.model("ChatReadState", readStateSchema);

export const MessageReactionModel =
  mongoose.models.ChatMessageReaction || mongoose.model("ChatMessageReaction", messageReactionSchema);
