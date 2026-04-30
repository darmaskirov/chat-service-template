import { MongoConnection } from "../db/MongoConnection.js";

import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { MessageService } from "#domain/messages/services/MessageService.js";
import { ReactionService } from "#domain/messages/services/ReactionService.js";
import { EventBus } from "#domain/ports/EventBus.js";
import { ReadStateService } from "#domain/read-state/services/ReadStateService.js";
import {
  MongoConversationMemberRepository,
  MongoConversationRepository,
  MongoMessageRepository,
  MongoMessageReactionRepository,
  MongoReadStateRepository
} from "#infra/db/MongoChatRepositories.js";
import { MongoChatTransactionManager } from "#infra/db/MongoChatTransactionManager.js";
import { MediaAdapter } from "#domain/ports/MediaAdapter.js";
import { NotificationAdapter } from "#domain/ports/NotificationAdapter.js";
import { SocialGraphAdapter } from "#domain/ports/SocialGraphAdapter.js";
import { UserProfileAdapter } from "#domain/ports/UserProfileAdapter.js";
import { MediaAdapterStub } from "#adapters/media/MediaAdapter.stub.js";
import { NotificationAdapterStub } from "#adapters/notifications/NotificationAdapter.stub.js";
import { SocialGraphAdapterStub } from "#adapters/social/SocialGraphAdapter.stub.js";
import { UserProfileAdapterStub } from "#adapters/users/UserProfileAdapter.stub.js";

export interface ServiceGraph {
  conversationService: ConversationService;
  messageService: MessageService;
  reactionService: ReactionService;
  readStateService: ReadStateService;
  mediaAdapter: MediaAdapter;
  notificationAdapter: NotificationAdapter;
  socialGraphAdapter: SocialGraphAdapter;
  userProfileAdapter: UserProfileAdapter;
}

export function createServiceGraph(
  mongo: MongoConnection,
  eventBus: EventBus
): ServiceGraph {
  const conversationRepository = new MongoConversationRepository(mongo.connection);
  const conversationMemberRepository = new MongoConversationMemberRepository(mongo.connection);
  const messageRepository = new MongoMessageRepository(mongo.connection);
  const messageReactionRepository = new MongoMessageReactionRepository(mongo.connection);
  const readStateRepository = new MongoReadStateRepository(mongo.connection);
  const transactionManager = new MongoChatTransactionManager(mongo.connection);

  const userProfileAdapter = new UserProfileAdapterStub();
  const socialGraphAdapter = new SocialGraphAdapterStub();
  const notificationAdapter = new NotificationAdapterStub();
  const mediaAdapter = new MediaAdapterStub();

  const conversationService = new ConversationService(
    conversationRepository,
    conversationMemberRepository,
    readStateRepository,
    messageRepository,
    socialGraphAdapter,
    userProfileAdapter
  );

  const messageService = new MessageService(
    conversationRepository,
    conversationMemberRepository,
    messageRepository,
    readStateRepository,
    conversationService,
    mediaAdapter,
    socialGraphAdapter,
    notificationAdapter,
    eventBus,
    transactionManager
  );
  const reactionService = new ReactionService(
    messageRepository,
    messageReactionRepository,
    conversationService,
    notificationAdapter,
    eventBus
  );

  const readStateService = new ReadStateService(
    conversationMemberRepository,
    readStateRepository,
    messageRepository,
    conversationService,
    eventBus,
    transactionManager
  );

  return {
    conversationService,
    messageService,
    reactionService,
    readStateService,
    mediaAdapter,
    notificationAdapter,
    socialGraphAdapter,
    userProfileAdapter
  };
}
