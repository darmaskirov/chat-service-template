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
import { LegacyCoreClient } from "#integrations/legacy/LegacyCoreClient.js";
import { LegacyMediaAdapter } from "#integrations/media/MediaAdapter.legacy.js";
import { LegacyNotificationAdapter } from "#integrations/notifications/NotificationAdapter.legacy.js";
import { LegacyPublicationAdapter } from "#integrations/publications/PublicationAdapter.legacy.js";
import { LegacySocialGraphAdapter } from "#integrations/social/SocialGraphAdapter.legacy.js";
import { LegacyUserProfileAdapter } from "#integrations/users/UserProfileAdapter.legacy.js";

export interface ServiceGraph {
  conversationService: ConversationService;
  messageService: MessageService;
  reactionService: ReactionService;
  readStateService: ReadStateService;
  mediaAdapter: LegacyMediaAdapter;
  notificationAdapter: LegacyNotificationAdapter;
  publicationAdapter: LegacyPublicationAdapter;
  socialGraphAdapter: LegacySocialGraphAdapter;
  userProfileAdapter: LegacyUserProfileAdapter;
  legacyCoreClient: LegacyCoreClient;
}

export function createServiceGraph(
  appEnv: typeof import("#config/env.js").env,
  mongo: MongoConnection,
  eventBus: EventBus
): ServiceGraph {
  const conversationRepository = new MongoConversationRepository(mongo.connection);
  const conversationMemberRepository = new MongoConversationMemberRepository(mongo.connection);
  const messageRepository = new MongoMessageRepository(mongo.connection);
  const messageReactionRepository = new MongoMessageReactionRepository(mongo.connection);
  const readStateRepository = new MongoReadStateRepository(mongo.connection);
  const transactionManager = new MongoChatTransactionManager(mongo.connection);

  const legacyCoreClient = new LegacyCoreClient({
    baseUrl: appEnv.legacyCoreBaseUrl,
    authToken: appEnv.legacyCoreAuthToken,
    timeoutMs: appEnv.legacyCoreTimeoutMs,
    strictSocialChecks: appEnv.legacyCoreStrictSocialChecks,
    strictProfileLookup: appEnv.legacyCoreStrictProfileLookup,
    strictMediaLookup: appEnv.legacyCoreStrictMediaLookup,
    strictSessionValidation: appEnv.legacyCoreStrictSessionValidation
  });
  const userProfileAdapter = new LegacyUserProfileAdapter(legacyCoreClient);
  const socialGraphAdapter = new LegacySocialGraphAdapter(legacyCoreClient);
  const publicationAdapter = new LegacyPublicationAdapter(legacyCoreClient);
  const notificationAdapter = new LegacyNotificationAdapter(legacyCoreClient);
  const mediaAdapter = new LegacyMediaAdapter(legacyCoreClient);

  const conversationService = new ConversationService(
    conversationRepository,
    conversationMemberRepository,
    readStateRepository,
    messageRepository,
    socialGraphAdapter,
    userProfileAdapter,
    publicationAdapter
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
    publicationAdapter,
    socialGraphAdapter,
    userProfileAdapter,
    legacyCoreClient
  };
}
