#!/usr/bin/env node

require("dotenv").config();
const assert = require("node:assert/strict");
const http = require("node:http");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const WebSocket = require("ws");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 4100);
const SECONDARY_PORT = PORT + 1;
const GRAPHQL_PATH = process.env.GRAPHQL_PATH || "/graphql";
const WS_PATH = process.env.WS_PATH || "/ws";
const JWT_SECRET = process.env.JWT_SECRET || "change-me";
const JWT_ISSUER = process.env.JWT_ISSUER || "youzayoubackend-main";
const JWT_AUDIENCE = process.env.JWT_AUDIENCE || "youzayou-client";
const WS_WAIT_MS = Number(process.env.SMOKE_WAIT_MS || 5000);
let legacyServer;
let appRuntime;
let secondaryAppRuntime;

function sign(userId, login, sId) {
  return jwt.sign(
    {
      user: {
        userId,
        login,
        sId
      }
    },
    JWT_SECRET,
    {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: "1h"
    }
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeoutMs, label) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = fn();
    if (value) {
      return value;
    }
    await delay(20);
  }

  throw new Error(`Timeout waiting for ${label}`);
}

async function main() {
  const legacyProfiles = {
    "1001": {
      userId: "1001",
      login: "user1",
      displayName: "User One",
      avatarUrl: "https://cdn.example.test/u1.jpg"
    },
    "1002": {
      userId: "1002",
      login: "user2",
      displayName: "User Two",
      avatarUrl: "https://cdn.example.test/u2.jpg"
    },
    "1003": {
      userId: "1003",
      login: "user3",
      displayName: "User Three",
      avatarUrl: null
    },
    "1004": {
      userId: "1004",
      login: "user4",
      displayName: "User Four",
      avatarUrl: null
    },
    "2000": {
      userId: "2000",
      login: "blocked-user",
      displayName: "Blocked User",
      avatarUrl: null
    }
  };

  function publicationPolicyFor(publicationId) {
    switch (publicationId) {
      case "pub-post-denied":
        return {
          publicationId,
          access: "members_only",
          canRead: true,
          canPost: false,
          isArchived: false
        };
      case "pub-read-denied":
        return {
          publicationId,
          access: "disabled",
          canRead: false,
          canPost: false,
          isArchived: false
        };
      case "pub-public-read":
        return {
          publicationId,
          access: "public_read",
          canRead: true,
          canPost: false,
          isArchived: false,
          audienceUserIds: []
        };
      case "pub-audience":
        return {
          publicationId,
          access: "publication_audience",
          canRead: true,
          canPost: false,
          isArchived: false,
          audienceUserIds: ["1004"]
        };
      default:
        return {
          publicationId,
          access: "members_only",
          canRead: true,
          canPost: true,
          isArchived: false
        };
    }
  }

  legacyServer = http.createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      const payload = body ? JSON.parse(body) : {};

      if (req.method === "POST" && req.url === "/internal/chat/users/profiles/compact") {
        const profiles = (payload.userIds || [])
          .map((userId) => legacyProfiles[userId])
          .filter(Boolean);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ profiles }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/social/direct-access") {
        const denied = payload.actorId === "1001" && payload.targetUserId === "2000";
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(
          denied
            ? { allowed: false, reason: "Target user blocks direct messages", code: "BLOCKED" }
            : { allowed: true }
        ));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/social/message-access") {
        const members = payload.conversationMemberIds || [];
        const denied = payload.actorId === "1001" && members.includes("3000");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(
          denied
            ? { allowed: false, reason: "Message send denied by privacy rules", code: "PRIVACY_DENIED" }
            : { allowed: true }
        ));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/media/attachments/resolve") {
        if (
          payload.actorId === "1002" &&
          (payload.attachments || []).some((attachment) => attachment.id === "forbidden-attachment")
        ) {
          res.writeHead(403, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "attachment_access_denied" }));
          return;
        }

        const attachments = (payload.attachments || []).map((attachment) => ({
          id: attachment.id,
          type: attachment.type,
          url: attachment.url || `https://cdn.example.test/media/${attachment.id}`,
          mimeType: attachment.mimeType || "application/octet-stream",
          fileName: attachment.fileName || `${attachment.id}.bin`,
          size: attachment.size || 1024,
          thumbnailUrl:
            attachment.thumbnailUrl ||
            (attachment.type === "image" ? `https://cdn.example.test/media/${attachment.id}-thumb` : undefined)
        }));
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ attachments }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/media/uploads/create") {
        const attachmentId = `upload-${payload.actorId}-${Date.now()}`;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          attachment: {
            id: attachmentId,
            type: payload.type,
            url: `https://cdn.example.test/uploads/${attachmentId}`,
            mimeType: payload.mimeType,
            fileName: payload.fileName,
            size: payload.size
          },
          uploadUrl: `https://uploads.example.test/${attachmentId}`,
          uploadMethod: "PUT",
          uploadHeaders: {
            "content-type": payload.mimeType
          },
          expiresAt: new Date(Date.now() + 900000).toISOString()
        }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/publications/transition-access") {
        if (payload.publicationId === "pub-bind-denied") {
          res.writeHead(403, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "transition_denied" }));
          return;
        }

        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/publications/policy") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ policy: publicationPolicyFor(payload.publicationId) }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/auth/validate-session") {
        const valid =
          typeof payload.token === "string" &&
          payload.userId !== "9999" &&
          String(payload.sessionIndex || "").startsWith("sid-");
        res.writeHead(valid ? 200 : 401, { "content-type": "application/json" });
        res.end(JSON.stringify({ valid }));
        return;
      }

      if (req.method === "POST" && req.url === "/internal/chat/notifications/publish") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
    });
  });

  await new Promise((resolve, reject) => {
    legacyServer.once("error", reject);
    legacyServer.listen(4199, "127.0.0.1", resolve);
  });

  process.env.LEGACY_CORE_BASE_URL = "http://127.0.0.1:4199";
  process.env.LEGACY_CORE_STRICT_SOCIAL_CHECKS = "true";
  process.env.LEGACY_CORE_STRICT_PROFILE_LOOKUP = "true";
  process.env.LEGACY_CORE_STRICT_MEDIA_LOOKUP = "true";
  process.env.LEGACY_CORE_STRICT_SESSION_VALIDATION = "true";
  process.env.REDIS_ENABLED = process.env.REDIS_ENABLED || "true";
  process.env.REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6380";

  const { createApplication } = await import("../dist/app.js");
  const {
    ConversationModel,
    ConversationMemberModel,
    MessageModel,
    ReadStateModel
  } = await import("../dist/infrastructure/db/mongoModels.js");

  const user1Token = sign("1001", "user1", "sid-1001");
  const user2Token = sign("1002", "user2", "sid-1002");
  const user3Token = sign("1003", "user3", "sid-1003");
  const user4Token = sign("1004", "user4", "sid-1004");

  appRuntime = await createApplication({ port: PORT });
  await mongoose.connection.db.dropDatabase();

  await new Promise((resolve, reject) => {
    appRuntime.httpServer.once("error", reject);
    appRuntime.httpServer.listen(PORT, HOST, resolve);
  });

  secondaryAppRuntime = await createApplication({ port: SECONDARY_PORT });
  await new Promise((resolve, reject) => {
    secondaryAppRuntime.httpServer.once("error", reject);
    secondaryAppRuntime.httpServer.listen(SECONDARY_PORT, HOST, resolve);
  });

  const baseUrl = `http://${HOST}:${PORT}`;
  const graphQlUrl = `${baseUrl}${GRAPHQL_PATH}`;
  const wsUrl = `ws://${HOST}:${PORT}${WS_PATH}`;
  const secondaryBaseUrl = `http://${HOST}:${SECONDARY_PORT}`;
  const secondaryGraphQlUrl = `${secondaryBaseUrl}${GRAPHQL_PATH}`;
  const secondaryWsUrl = `ws://${HOST}:${SECONDARY_PORT}${WS_PATH}`;

  const results = [];

  async function gql(token, query, variables) {
    return gqlAgainst(graphQlUrl, token, query, variables);
  }

  async function gqlSecondary(token, query, variables) {
    return gqlAgainst(secondaryGraphQlUrl, token, query, variables);
  }

  async function gqlAgainst(url, token, query, variables) {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ query, variables })
    });

    return response.json();
  }

  async function expectGraphQlError(label, token, query, variables) {
    const payload = await gql(token, query, variables);
    assert.ok(payload.errors?.length, `${label}: expected GraphQL error`);
    results.push(`${label}: ok`);
    return payload.errors[0];
  }

  async function expectGraphQlData(label, token, query, variables, pick) {
    const payload = await gql(token, query, variables);
    assert.equal(payload.errors, undefined, `${label}: unexpected GraphQL errors ${JSON.stringify(payload.errors)}`);
    const value = pick(payload.data);
    assert.ok(value !== undefined, `${label}: missing expected data`);
    results.push(`${label}: ok`);
    return value;
  }

  const healthResponse = await fetch(`${baseUrl}/health`);
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.status, "ok");
  results.push("health: ok");

  const secondaryHealthResponse = await fetch(`${secondaryBaseUrl}/health`);
  assert.equal(secondaryHealthResponse.status, 200);
  const secondaryHealth = await secondaryHealthResponse.json();
  assert.equal(secondaryHealth.status, "ok");
  results.push("health secondary instance: ok");

  await expectGraphQlError(
    "graphql unauthorized",
    null,
    "query { conversations { id } }"
  );

  await expectGraphQlError(
    "self dm forbidden",
    user1Token,
    "mutation($participantId: ID!) { createDirectConversation(participantId: $participantId) { id } }",
    { participantId: "1001" }
  );

  const firstConversation = await expectGraphQlData(
    "create direct conversation",
    user1Token,
    "mutation($participantId: ID!) { createDirectConversation(participantId: $participantId) { id type memberIds unreadCount peer { userId login displayName avatarUrl } } }",
    { participantId: "1002" },
    (data) => data.createDirectConversation
  );
  assert.equal(firstConversation.type, "private");
  assert.deepEqual([...firstConversation.memberIds].sort(), ["1001", "1002"]);
  assert.equal(firstConversation.peer.userId, "1002");
  assert.equal(firstConversation.peer.login, "user2");
  assert.equal(firstConversation.peer.displayName, "User Two");

  const deniedCreate = await expectGraphQlError(
    "social deny seam on direct conversation",
    user1Token,
    "mutation($participantId: ID!) { createDirectConversation(participantId: $participantId) { id } }",
    { participantId: "2000" }
  );
  assert.match(deniedCreate.message, /blocks direct messages|denied/i);

  const secondConversation = await expectGraphQlData(
    "duplicate direct conversation reuses existing",
    user1Token,
    "mutation($participantId: ID!) { createDirectConversation(participantId: $participantId) { id } }",
    { participantId: "1002" },
    (data) => data.createDirectConversation
  );
  assert.equal(secondConversation.id, firstConversation.id);

  const deletedConversation = await expectGraphQlData(
    "delete conversation self only",
    user1Token,
    "mutation($conversationId: ID!) { deleteConversation(conversationId: $conversationId) { conversationId affectedUserId deletedForSelfOnly hiddenAt } }",
    { conversationId: firstConversation.id },
    (data) => data.deleteConversation
  );
  assert.equal(deletedConversation.conversationId, firstConversation.id);
  assert.equal(deletedConversation.affectedUserId, "1001");
  assert.equal(deletedConversation.deletedForSelfOnly, true);

  const hiddenConversationList = await expectGraphQlData(
    "deleted conversation hidden from actor list",
    user1Token,
    "query { conversations { id } }",
    undefined,
    (data) => data.conversations
  );
  assert.ok(!hiddenConversationList.find((conversation) => conversation.id === firstConversation.id));

  const recreatedDirectConversation = await expectGraphQlData(
    "reopen hidden direct conversation",
    user1Token,
    "mutation($participantId: ID!) { createDirectConversation(participantId: $participantId) { id } }",
    { participantId: "1002" },
    (data) => data.createDirectConversation
  );
  assert.equal(recreatedDirectConversation.id, firstConversation.id);

  const groupConversation = await expectGraphQlData(
    "create group conversation",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id type title membersCount memberIds unreadCount peer { userId } } }",
    { input: { title: "Core Group", memberUserIds: ["1002", "1003", "1001", "1002"] } },
    (data) => data.createGroupConversation
  );
  assert.equal(groupConversation.type, "group");
  assert.equal(groupConversation.title, "Core Group");
  assert.equal(groupConversation.membersCount, 3);
  assert.deepEqual([...groupConversation.memberIds].sort(), ["1001", "1002", "1003"]);
  assert.equal(groupConversation.peer, null);

  const renamedGroup = await expectGraphQlData(
    "update group conversation title",
    user1Token,
    "mutation($input: UpdateGroupConversationInput!) { updateGroupConversation(input: $input) { id title membersCount type } }",
    { input: { conversationId: groupConversation.id, title: "Renamed Core Group" } },
    (data) => data.updateGroupConversation
  );
  assert.equal(renamedGroup.id, groupConversation.id);
  assert.equal(renamedGroup.title, "Renamed Core Group");
  groupConversation.title = renamedGroup.title;

  const nonOwnerRename = await expectGraphQlError(
    "non-owner group rename reject",
    user2Token,
    "mutation($input: UpdateGroupConversationInput!) { updateGroupConversation(input: $input) { id } }",
    { input: { conversationId: groupConversation.id, title: "Nope" } }
  );
  assert.match(nonOwnerRename.message, /owner permissions required|forbidden/i);

  const nonOwnerTransition = await expectGraphQlError(
    "non-owner publication transition reject",
    user2Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id } }",
    { input: { conversationId: groupConversation.id, publicationId: "publication-core" } }
  );
  assert.match(nonOwnerTransition.message, /owner permissions required|forbidden/i);

  const transitionedGroup = await expectGraphQlData(
    "transition conversation to publication",
    user1Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id source { type sourceId transitionedAt transitionedBy } } }",
    { input: { conversationId: groupConversation.id, publicationId: "publication-core" } },
    (data) => data.transitionConversationToPublication
  );
  assert.equal(transitionedGroup.id, groupConversation.id);
  assert.equal(transitionedGroup.source.type, "publication");
  assert.equal(transitionedGroup.source.sourceId, "publication-core");
  assert.equal(transitionedGroup.source.transitionedBy, "1001");

  const listUser1 = await expectGraphQlData(
    "list conversations user1",
    user1Token,
    "query { conversations { id type title membersCount unreadCount source { type sourceId transitionedBy } peer { userId login displayName avatarUrl } } }",
    undefined,
    (data) => data.conversations
  );
  assert.equal(listUser1.length, 2);
  assert.ok(listUser1.find((conversation) => conversation.id === firstConversation.id && conversation.peer.login === "user2"));
  assert.ok(listUser1.find((conversation) => conversation.id === groupConversation.id && conversation.membersCount === 3 && conversation.title === "Renamed Core Group" && conversation.source.type === "publication" && conversation.source.sourceId === "publication-core"));

  const listUser2 = await expectGraphQlData(
    "list conversations user2",
    user2Token,
    "query { conversations { id type title membersCount unreadCount source { type sourceId } peer { userId login displayName avatarUrl } } }",
    undefined,
    (data) => data.conversations
  );
  assert.equal(listUser2.length, 2);
  assert.ok(listUser2.find((conversation) => conversation.id === firstConversation.id && conversation.peer.login === "user1"));
  assert.ok(listUser2.find((conversation) => conversation.id === groupConversation.id && conversation.membersCount === 3 && conversation.source.type === "publication"));

  const listUser3 = await expectGraphQlData(
    "list conversations user3",
    user3Token,
    "query { conversations { id type title membersCount unreadCount source { type sourceId } peer { userId login } } }",
    undefined,
    (data) => data.conversations
  );
  assert.equal(listUser3.length, 1);
  assert.equal(listUser3[0].id, groupConversation.id);
  assert.equal(listUser3[0].type, "group");
  assert.equal(listUser3[0].source.type, "publication");

  const publicReadGroup = await expectGraphQlData(
    "create public read publication group",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id } }",
    { input: { title: "Public Read Publication", memberUserIds: ["1002", "1003"] } },
    (data) => data.createGroupConversation
  );
  await expectGraphQlData(
    "transition public read publication group",
    user1Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id source { sourceId } } }",
    { input: { conversationId: publicReadGroup.id, publicationId: "pub-public-read" } },
    (data) => data.transitionConversationToPublication
  );
  const audiencePublicationGroup = await expectGraphQlData(
    "create audience publication group",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id } }",
    { input: { title: "Audience Publication", memberUserIds: ["1002", "1003"] } },
    (data) => data.createGroupConversation
  );
  await expectGraphQlData(
    "transition audience publication group",
    user1Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id source { sourceId } } }",
    { input: { conversationId: audiencePublicationGroup.id, publicationId: "pub-audience" } },
    (data) => data.transitionConversationToPublication
  );

  const listUser4 = await expectGraphQlData(
    "list conversations user4 with publication expansion",
    user4Token,
    "query { conversations { id source { sourceId type } } }",
    undefined,
    (data) => data.conversations
  );
  assert.ok(listUser4.find((conversation) => conversation.id === publicReadGroup.id));
  assert.ok(listUser4.find((conversation) => conversation.id === audiencePublicationGroup.id));

  const publicReadMessagesForUser4 = await expectGraphQlData(
    "public read publication allows outsider messages query",
    user4Token,
    "query($conversationId: ID!) { messages(conversationId: $conversationId) { items { id } } }",
    { conversationId: publicReadGroup.id },
    (data) => data.messages
  );
  assert.ok(Array.isArray(publicReadMessagesForUser4.items));

  const outsiderWriteDenied = await expectGraphQlError(
    "publication expansion remains read only for outsider",
    user4Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id } }",
    { input: { conversationId: publicReadGroup.id, text: "outsider write should fail" } }
  );
  assert.match(outsiderWriteDenied.message, /conversation member/i);

  const graphQlMessage = await expectGraphQlData(
    "graphql sendMessage",
    user1Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id conversationId senderId text createdAt } }",
    { input: { conversationId: firstConversation.id, text: "hello from graphql" } },
    (data) => data.sendMessage
  );
  assert.equal(graphQlMessage.conversationId, firstConversation.id);
  assert.equal(graphQlMessage.senderId, "1001");

  const uploadTicket = await expectGraphQlData(
    "create attachment upload ticket",
    user1Token,
    "mutation($input: CreateMessageAttachmentUploadInput!) { createMessageAttachmentUpload(input: $input) { uploadUrl uploadMethod expiresAt attachment { id type url fileName mimeType size } } }",
    {
      input: {
        type: "image",
        fileName: "client-photo.jpg",
        mimeType: "image/jpeg",
        size: 1111
      }
    },
    (data) => data.createMessageAttachmentUpload
  );
  assert.equal(uploadTicket.attachment.fileName, "client-photo.jpg");

  const firstReaction = await expectGraphQlData(
    "add message reaction",
    user2Token,
    "mutation($input: MessageReactionInput!) { addMessageReaction(input: $input) { id messageId actorId emoji createdAt } }",
    { input: { messageId: graphQlMessage.id, emoji: "🔥" } },
    (data) => data.addMessageReaction
  );
  assert.equal(firstReaction.messageId, graphQlMessage.id);
  assert.equal(firstReaction.actorId, "1002");

  const listedReactions = await expectGraphQlData(
    "list message reactions",
    user1Token,
    "query($messageId: ID!) { messageReactions(messageId: $messageId) { id messageId actorId emoji createdAt } }",
    { messageId: graphQlMessage.id },
    (data) => data.messageReactions
  );
  assert.equal(listedReactions.length, 1);
  assert.equal(listedReactions[0].emoji, "🔥");

  const removedReaction = await expectGraphQlData(
    "remove message reaction",
    user2Token,
    "mutation($input: MessageReactionInput!) { removeMessageReaction(input: $input) }",
    { input: { messageId: graphQlMessage.id, emoji: "🔥" } },
    (data) => data.removeMessageReaction
  );
  assert.equal(removedReaction, true);

  const listedReactionsAfterRemove = await expectGraphQlData(
    "list message reactions after remove",
    user1Token,
    "query($messageId: ID!) { messageReactions(messageId: $messageId) { id } }",
    { messageId: graphQlMessage.id },
    (data) => data.messageReactions
  );
  assert.equal(listedReactionsAfterRemove.length, 0);

  const attachmentOnlyMessage = await expectGraphQlData(
    "graphql sendMessage attachment only",
    user1Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id conversationId senderId text attachments { id type url mimeType fileName size thumbnailUrl } createdAt } }",
    {
      input: {
        conversationId: firstConversation.id,
        text: "",
        attachments: [
          {
            id: "media-attachment-1",
            type: "image",
            fileName: "photo.jpg",
            mimeType: "image/jpeg",
            size: 2048
          }
        ]
      }
    },
    (data) => data.sendMessage
  );
  assert.equal(attachmentOnlyMessage.text, "");
  assert.equal(attachmentOnlyMessage.attachments.length, 1);
  assert.equal(attachmentOnlyMessage.attachments[0].id, "media-attachment-1");
  assert.equal(attachmentOnlyMessage.attachments[0].url, "https://cdn.example.test/media/media-attachment-1");

  const mixedAttachmentMessage = await expectGraphQlData(
    "graphql sendMessage mixed attachment",
    user1Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id conversationId senderId text attachments { id type url fileName mimeType size thumbnailUrl } createdAt } }",
    {
      input: {
        conversationId: firstConversation.id,
        text: "message with media",
        attachments: [
          {
            id: "media-attachment-2",
            type: "video",
            fileName: "clip.mp4",
            mimeType: "video/mp4",
            size: 4096
          }
        ]
      }
    },
    (data) => data.sendMessage
  );
  assert.equal(mixedAttachmentMessage.attachments[0].fileName, "clip.mp4");
  assert.equal(mixedAttachmentMessage.attachments[0].url, "https://cdn.example.test/media/media-attachment-2");

  const forbiddenAttachmentSend = await expectGraphQlError(
    "attachment ownership acl reject",
    user2Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id } }",
    {
      input: {
        conversationId: firstConversation.id,
        text: "",
        attachments: [{ id: "forbidden-attachment", type: "image" }]
      }
    }
  );
  assert.match(forbiddenAttachmentSend.message, /upstream|failed|denied/i);

  const historyAfterGraphQl = await expectGraphQlData(
    "messages history after graphql send",
    user1Token,
    "query($conversationId: ID!, $limit: Int) { messages(conversationId: $conversationId, limit: $limit) { items { id text senderId attachments { id type url fileName mimeType size thumbnailUrl } } nextCursor } }",
    { conversationId: firstConversation.id, limit: 20 },
    (data) => data.messages
  );
  assert.equal(historyAfterGraphQl.items.length, 3);
  assert.equal(historyAfterGraphQl.items[0].id, graphQlMessage.id);
  assert.equal(historyAfterGraphQl.items[1].attachments[0].id, "media-attachment-1");
  assert.equal(historyAfterGraphQl.items[2].attachments[0].id, "media-attachment-2");

  await expectGraphQlError(
    "membership check history reject",
    user3Token,
    "query($conversationId: ID!) { messages(conversationId: $conversationId) { items { id } } }",
    { conversationId: firstConversation.id }
  );

  const markReadResult = await expectGraphQlData(
    "graphql markConversationRead",
    user2Token,
    "mutation($conversationId: ID!, $messageId: ID) { markConversationRead(conversationId: $conversationId, messageId: $messageId) { conversationId userId lastReadMessageId updatedAt } }",
    { conversationId: firstConversation.id, messageId: graphQlMessage.id },
    (data) => data.markConversationRead
  );
  assert.equal(markReadResult.userId, "1002");
  assert.equal(markReadResult.lastReadMessageId, graphQlMessage.id);

  const groupGraphQlMessage = await expectGraphQlData(
    "graphql sendMessage group",
    user1Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id conversationId senderId text createdAt } }",
    { input: { conversationId: groupConversation.id, text: "hello group from graphql" } },
    (data) => data.sendMessage
  );
  assert.equal(groupGraphQlMessage.conversationId, groupConversation.id);

  const groupHistoryAfterGraphQl = await expectGraphQlData(
    "messages history group after graphql send",
    user2Token,
    "query($conversationId: ID!, $limit: Int) { messages(conversationId: $conversationId, limit: $limit) { items { id text senderId } nextCursor } }",
    { conversationId: groupConversation.id, limit: 20 },
    (data) => data.messages
  );
  assert.equal(groupHistoryAfterGraphQl.items.length, 1);
  assert.equal(groupHistoryAfterGraphQl.items[0].id, groupGraphQlMessage.id);

  await expectGraphQlError(
    "group outsider history reject",
    user4Token,
    "query($conversationId: ID!) { messages(conversationId: $conversationId) { items { id } } }",
    { conversationId: groupConversation.id }
  );

  function createSocket(name) {
    const socket = new WebSocket(wsUrl);
    const messages = [];
    socket.on("message", (raw) => {
      messages.push(JSON.parse(raw.toString()));
    });
    return { name, socket, messages };
  }

  const ws1 = createSocket("ws1");
  const ws2 = createSocket("ws2");
  const ws3 = createSocket("ws3");
  const ws4 = createSocket("ws4");
  const wsCross = {
    name: "wsCross",
    socket: new WebSocket(secondaryWsUrl),
    messages: []
  };
  wsCross.socket.on("message", (raw) => {
    wsCross.messages.push(JSON.parse(raw.toString()));
  });

  await Promise.all([
    new Promise((resolve) => ws1.socket.on("open", resolve)),
    new Promise((resolve) => ws2.socket.on("open", resolve)),
    new Promise((resolve) => ws3.socket.on("open", resolve)),
    new Promise((resolve) => ws4.socket.on("open", resolve)),
    new Promise((resolve) => wsCross.socket.on("open", resolve))
  ]);

  ws1.socket.send(JSON.stringify({ type: "auth", payload: { token: user1Token } }));
  ws2.socket.send(JSON.stringify({ type: "auth", payload: { token: user2Token } }));
  ws3.socket.send(JSON.stringify({ type: "auth", payload: { token: user3Token } }));
  ws4.socket.send(JSON.stringify({ type: "auth", payload: { token: user4Token } }));
  wsCross.socket.send(JSON.stringify({ type: "auth", payload: { token: user2Token } }));

  await waitFor(() => ws1.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "ws1 auth");
  await waitFor(() => ws2.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "ws2 auth");
  await waitFor(() => ws3.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "ws3 auth");
  await waitFor(() => ws4.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "ws4 auth");
  await waitFor(() => wsCross.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "wsCross auth");
  results.push("ws auth: ok");

  ws1.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: firstConversation.id } }));
  ws2.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: firstConversation.id } }));
  ws3.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: firstConversation.id } }));
  wsCross.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: firstConversation.id } }));

  await waitFor(() => ws1.messages.find((m) => m.type === "conversation:joined"), WS_WAIT_MS, "ws1 joined");
  await waitFor(() => ws2.messages.find((m) => m.type === "conversation:joined"), WS_WAIT_MS, "ws2 joined");
  await waitFor(() => ws3.messages.find((m) => m.type === "error"), WS_WAIT_MS, "ws3 membership reject");
  await waitFor(() => wsCross.messages.find((m) => m.type === "conversation:joined"), WS_WAIT_MS, "wsCross joined");
  results.push("ws join + membership check: ok");

  ws1.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: groupConversation.id } }));
  ws2.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: groupConversation.id } }));
  ws3.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: groupConversation.id } }));
  ws4.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: groupConversation.id } }));

  await waitFor(
    () => ws1.messages.filter((m) => m.type === "conversation:joined" && m.payload.conversationId === groupConversation.id)[0],
    WS_WAIT_MS,
    "ws1 group joined"
  );
  await waitFor(
    () => ws2.messages.filter((m) => m.type === "conversation:joined" && m.payload.conversationId === groupConversation.id)[0],
    WS_WAIT_MS,
    "ws2 group joined"
  );
  await waitFor(
    () => ws3.messages.filter((m) => m.type === "conversation:joined" && m.payload.conversationId === groupConversation.id)[0],
    WS_WAIT_MS,
    "ws3 group joined"
  );
  await waitFor(
    () =>
      ws4.messages.find(
        (m) =>
          m.type === "error" &&
          /conversation member|publication audience policy/i.test(m.payload.message)
      ),
    WS_WAIT_MS,
    "ws4 group outsider reject"
  );
  wsCross.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: groupConversation.id } }));
  await waitFor(
    () => wsCross.messages.find((m) => m.type === "conversation:joined" && m.payload.conversationId === groupConversation.id),
    WS_WAIT_MS,
    "wsCross group joined"
  );
  results.push("ws group join + outsider reject: ok");

  ws1.socket.send(JSON.stringify({
    type: "message:send",
    payload: { conversationId: firstConversation.id, text: "hello from ws" }
  }));

  const wsAccepted = await waitFor(
    () => ws1.messages.find((m) => m.type === "message:accepted"),
    WS_WAIT_MS,
    "ws message accepted"
  );
  const wsBroadcast1 = await waitFor(
    () => ws1.messages.find((m) => m.type === "message:new" && m.payload.message.text === "hello from ws"),
    WS_WAIT_MS,
    "ws1 message:new"
  );
  const wsBroadcast2 = await waitFor(
    () => ws2.messages.find((m) => m.type === "message:new" && m.payload.message.text === "hello from ws"),
    WS_WAIT_MS,
    "ws2 message:new"
  );
  assert.equal(wsAccepted.payload.text, "hello from ws");
  assert.equal(wsBroadcast1.payload.message.id, wsAccepted.payload.id);
  assert.equal(wsBroadcast2.payload.message.id, wsAccepted.payload.id);
  results.push("ws message send + broadcast: ok");

  ws1.socket.send(JSON.stringify({
    type: "message:send",
    payload: {
      conversationId: firstConversation.id,
      text: "",
      attachments: [
        {
          id: "media-attachment-3",
          type: "image",
          fileName: "ws-photo.jpg",
          mimeType: "image/jpeg",
          size: 1234
        }
      ]
    }
  }));
  const wsAttachmentAccepted = await waitFor(
    () => ws1.messages.find((m) => m.type === "message:accepted" && m.payload.id !== wsAccepted.payload.id && Array.isArray(m.payload.attachments) && m.payload.attachments[0]?.id === "media-attachment-3"),
    WS_WAIT_MS,
    "ws attachment accepted"
  );
  await waitFor(
    () => ws2.messages.find((m) => m.type === "message:new" && m.payload.message.id === wsAttachmentAccepted.payload.id && m.payload.message.attachments[0]?.id === "media-attachment-3"),
    WS_WAIT_MS,
    "ws attachment broadcast"
  );
  results.push("ws attachment send + broadcast: ok");

  await waitFor(
    () => wsCross.messages.find((m) => m.type === "message:new" && m.payload.message.id === wsAccepted.payload.id),
    WS_WAIT_MS,
    "cross-instance message:new"
  );
  results.push("redis cross-instance message:new: ok");

  ws2.socket.send(JSON.stringify({
    type: "message:send",
    payload: { conversationId: groupConversation.id, text: "hello group from ws" }
  }));

  const groupWsAccepted = await waitFor(
    () => ws2.messages.find((m) => m.type === "message:accepted" && m.payload.conversationId === groupConversation.id),
    WS_WAIT_MS,
    "group ws message accepted"
  );
  await waitFor(
    () => ws1.messages.find((m) => m.type === "message:new" && m.payload.conversationId === groupConversation.id && m.payload.message.id === groupWsAccepted.payload.id),
    WS_WAIT_MS,
    "group ws1 message:new"
  );
  await waitFor(
    () => ws3.messages.find((m) => m.type === "message:new" && m.payload.conversationId === groupConversation.id && m.payload.message.id === groupWsAccepted.payload.id),
    WS_WAIT_MS,
    "group ws3 message:new"
  );
  results.push("ws group message send + broadcast: ok");

  ws1.socket.send(JSON.stringify({ type: "typing:start", payload: { conversationId: firstConversation.id } }));
  await waitFor(() => ws2.messages.find((m) => m.type === "typing:start"), WS_WAIT_MS, "typing:start");
  await waitFor(
    () => wsCross.messages.find((m) => m.type === "typing:start" && m.payload.conversationId === firstConversation.id),
    WS_WAIT_MS,
    "cross-instance typing:start"
  );
  ws1.socket.send(JSON.stringify({ type: "typing:stop", payload: { conversationId: firstConversation.id } }));
  await waitFor(() => ws2.messages.find((m) => m.type === "typing:stop"), WS_WAIT_MS, "typing:stop");
  await waitFor(
    () => wsCross.messages.find((m) => m.type === "typing:stop" && m.payload.conversationId === firstConversation.id),
    WS_WAIT_MS,
    "cross-instance typing:stop"
  );
  results.push("ws typing start/stop: ok");

  ws1.socket.send(JSON.stringify({ type: "typing:start", payload: { conversationId: groupConversation.id } }));
  await waitFor(
    () => ws3.messages.find((m) => m.type === "typing:start" && m.payload.conversationId === groupConversation.id),
    WS_WAIT_MS,
    "group typing:start"
  );
  ws1.socket.send(JSON.stringify({ type: "typing:stop", payload: { conversationId: groupConversation.id } }));
  await waitFor(
    () => ws3.messages.find((m) => m.type === "typing:stop" && m.payload.conversationId === groupConversation.id),
    WS_WAIT_MS,
    "group typing:stop"
  );
  results.push("ws group typing start/stop: ok");

  ws2.socket.send(JSON.stringify({
    type: "conversation:read",
    payload: { conversationId: firstConversation.id, messageId: wsAccepted.payload.id }
  }));
  await waitFor(
    () => ws2.messages.find((m) => m.type === "conversation:read:accepted"),
    WS_WAIT_MS,
    "ws read accepted"
  );
  await waitFor(
    () => ws1.messages.find((m) => m.type === "conversation:read" && m.payload.lastReadMessageId === wsAccepted.payload.id),
    WS_WAIT_MS,
    "ws read broadcast"
  );
  await waitFor(
    () => wsCross.messages.find((m) => m.type === "conversation:read" && m.payload.lastReadMessageId === wsAccepted.payload.id),
    WS_WAIT_MS,
    "cross-instance read broadcast"
  );
  results.push("ws conversation read + broadcast: ok");

  const groupMarkReadResult = await expectGraphQlData(
    "graphql markConversationRead group",
    user3Token,
    "mutation($conversationId: ID!, $messageId: ID) { markConversationRead(conversationId: $conversationId, messageId: $messageId) { conversationId userId lastReadMessageId updatedAt } }",
    { conversationId: groupConversation.id, messageId: groupWsAccepted.payload.id },
    (data) => data.markConversationRead
  );
  assert.equal(groupMarkReadResult.conversationId, groupConversation.id);
  assert.equal(groupMarkReadResult.userId, "1003");

  ws3.socket.send(JSON.stringify({
    type: "conversation:read",
    payload: { conversationId: groupConversation.id, messageId: groupWsAccepted.payload.id }
  }));
  await waitFor(
    () => ws3.messages.find((m) => m.type === "conversation:read:accepted" && m.payload.conversationId === groupConversation.id),
    WS_WAIT_MS,
    "group ws read accepted"
  );
  await waitFor(
    () => ws1.messages.find((m) => m.type === "conversation:read" && m.payload.conversationId === groupConversation.id && m.payload.lastReadMessageId === groupWsAccepted.payload.id),
    WS_WAIT_MS,
    "group ws read broadcast"
  );
  results.push("ws group conversation read + broadcast: ok");

  const historyAfterWs = await expectGraphQlData(
    "messages history after ws send",
    user1Token,
    "query($conversationId: ID!, $limit: Int) { messages(conversationId: $conversationId, limit: $limit) { items { id text senderId attachments { id type url fileName mimeType size thumbnailUrl } } nextCursor } }",
    { conversationId: firstConversation.id, limit: 20 },
    (data) => data.messages
  );
  assert.equal(historyAfterWs.items.length, 5);
  assert.deepEqual(
    historyAfterWs.items.map((item) => item.text),
    ["hello from graphql", "", "message with media", "hello from ws", ""]
  );
  assert.equal(historyAfterWs.items[1].attachments[0].id, "media-attachment-1");
  assert.equal(historyAfterWs.items[4].attachments[0].id, "media-attachment-3");

  const groupHistoryAfterWs = await expectGraphQlData(
    "messages history group after ws send",
    user1Token,
    "query($conversationId: ID!, $limit: Int) { messages(conversationId: $conversationId, limit: $limit) { items { id text senderId } nextCursor } }",
    { conversationId: groupConversation.id, limit: 20 },
    (data) => data.messages
  );
  assert.equal(groupHistoryAfterWs.items.length, 2);
  assert.deepEqual(
    groupHistoryAfterWs.items.map((item) => item.text),
    ["hello group from graphql", "hello group from ws"]
  );

  const memberDocs = await ConversationMemberModel.find({ conversationId: firstConversation.id }).lean();
  const readStateDoc = await ReadStateModel.findOne({ conversationId: firstConversation.id, userId: "1002" }).lean();
  const groupMemberDocs = await ConversationMemberModel.find({ conversationId: groupConversation.id }).lean();
  const groupReadStateDoc = await ReadStateModel.findOne({ conversationId: groupConversation.id, userId: "1003" }).lean();
  const conversationsCount = await ConversationModel.countDocuments();
  const attachmentMessageDoc = await MessageModel.findOne({ id: attachmentOnlyMessage.id }).lean();
  const messagesCount = await MessageModel.countDocuments({ conversationId: firstConversation.id });
  const groupMessagesCount = await MessageModel.countDocuments({ conversationId: groupConversation.id });
  assert.equal(conversationsCount, 4);
  assert.equal(messagesCount, 5);
  assert.equal(groupMessagesCount, 2);
  assert.equal(attachmentMessageDoc.attachments[0].id, "media-attachment-1");
  assert.equal(attachmentMessageDoc.attachments[0].fileName, "photo.jpg");
  assert.ok(memberDocs.find((doc) => doc.userId === "1002" && doc.lastReadMessageId === wsAccepted.payload.id));
  assert.equal(readStateDoc.lastReadMessageId, wsAccepted.payload.id);
  assert.equal(groupMemberDocs.length, 3);
  assert.ok(groupMemberDocs.find((doc) => doc.userId === "1003" && doc.lastReadMessageId === groupWsAccepted.payload.id));
  assert.equal(groupReadStateDoc.lastReadMessageId, groupWsAccepted.payload.id);
  results.push("mongo state assertions: ok");

  const postDeniedPublicationGroup = await expectGraphQlData(
    "create post denied publication group",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id membersCount } }",
    { input: { title: "Post Denied Publication", memberUserIds: ["1002", "1003"] } },
    (data) => data.createGroupConversation
  );
  await expectGraphQlData(
    "transition post denied publication group",
    user1Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id source { sourceId type } } }",
    { input: { conversationId: postDeniedPublicationGroup.id, publicationId: "pub-post-denied" } },
    (data) => data.transitionConversationToPublication
  );
  await expectGraphQlError(
    "publication post denied graphql send reject",
    user2Token,
    "mutation($input: SendMessageInput!) { sendMessage(input: $input) { id } }",
    { input: { conversationId: postDeniedPublicationGroup.id, text: "should fail" } }
  );

  const readDeniedPublicationGroup = await expectGraphQlData(
    "create read denied publication group",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id membersCount } }",
    { input: { title: "Read Denied Publication", memberUserIds: ["1002", "1003"] } },
    (data) => data.createGroupConversation
  );
  await expectGraphQlData(
    "transition read denied publication group",
    user1Token,
    "mutation($input: TransitionConversationToPublicationInput!) { transitionConversationToPublication(input: $input) { id source { sourceId type } } }",
    { input: { conversationId: readDeniedPublicationGroup.id, publicationId: "pub-read-denied" } },
    (data) => data.transitionConversationToPublication
  );
  await expectGraphQlError(
    "publication read denied messages reject",
    user2Token,
    "query($conversationId: ID!) { messages(conversationId: $conversationId) { items { id } } }",
    { conversationId: readDeniedPublicationGroup.id }
  );
  await expectGraphQlError(
    "publication read denied conversation reject",
    user2Token,
    "query($id: ID!) { conversation(id: $id) { id } }",
    { id: readDeniedPublicationGroup.id }
  );

  const filteredListUser2 = await expectGraphQlData(
    "publication read denied hidden from conversations list",
    user2Token,
    "query { conversations { id } }",
    undefined,
    (data) => data.conversations
  );
  assert.ok(!filteredListUser2.find((conversation) => conversation.id === readDeniedPublicationGroup.id));

  const removedGroupMember = await expectGraphQlData(
    "remove group member",
    user1Token,
    "mutation($conversationId: ID!, $targetUserId: ID!) { removeGroupMember(conversationId: $conversationId, targetUserId: $targetUserId) { conversationId affectedUserId membersCount } }",
    { conversationId: groupConversation.id, targetUserId: "1003" },
    (data) => data.removeGroupMember
  );
  assert.equal(removedGroupMember.affectedUserId, "1003");
  assert.equal(removedGroupMember.membersCount, 2);

  await expectGraphQlError(
    "removed member cannot access group",
    user3Token,
    "query($conversationId: ID!) { messages(conversationId: $conversationId) { items { id } } }",
    { conversationId: groupConversation.id }
  );

  const leaveTooSmall = await expectGraphQlError(
    "leave group too small reject",
    user2Token,
    "mutation($conversationId: ID!) { leaveGroupConversation(conversationId: $conversationId) { conversationId } }",
    { conversationId: groupConversation.id }
  );
  assert.match(leaveTooSmall.message, /at least two members/i);

  const expandedGroup = await expectGraphQlData(
    "create second group conversation",
    user1Token,
    "mutation($input: CreateGroupConversationInput!) { createGroupConversation(input: $input) { id type title membersCount memberIds } }",
    { input: { title: "Leaveable Group", memberUserIds: ["1002", "1003", "1004"] } },
    (data) => data.createGroupConversation
  );
  assert.equal(expandedGroup.membersCount, 4);

  const ownerLeaveResult = await expectGraphQlData(
    "owner leave group conversation",
    user1Token,
    "mutation($conversationId: ID!) { leaveGroupConversation(conversationId: $conversationId) { conversationId affectedUserId membersCount } }",
    { conversationId: expandedGroup.id },
    (data) => data.leaveGroupConversation
  );
  assert.equal(ownerLeaveResult.affectedUserId, "1001");
  assert.equal(ownerLeaveResult.membersCount, 3);

  await expectGraphQlError(
    "left owner cannot access group",
    user1Token,
    "query($conversationId: ID!) { conversation(id: $conversationId) { id } }",
    { conversationId: expandedGroup.id }
  );

  const promotedOwnerRename = await expectGraphQlData(
    "promoted owner can rename group",
    user2Token,
    "mutation($input: UpdateGroupConversationInput!) { updateGroupConversation(input: $input) { id title } }",
    { input: { conversationId: expandedGroup.id, title: "Promoted Owner Group" } },
    (data) => data.updateGroupConversation
  );
  assert.equal(promotedOwnerRename.title, "Promoted Owner Group");

  const wsPublication = createSocket("wsPublication");
  await new Promise((resolve) => wsPublication.socket.on("open", resolve));
  wsPublication.socket.send(JSON.stringify({ type: "auth", payload: { token: user2Token } }));
  await waitFor(() => wsPublication.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "wsPublication auth");
  wsPublication.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: readDeniedPublicationGroup.id } }));
  await waitFor(
    () => wsPublication.messages.find((m) => m.type === "error" && /publication conversation read is denied|disabled/i.test(m.payload.message)),
    WS_WAIT_MS,
    "publication read denied ws join"
  );

  const wsPublicationWritable = createSocket("wsPublicationWritable");
  await new Promise((resolve) => wsPublicationWritable.socket.on("open", resolve));
  wsPublicationWritable.socket.send(JSON.stringify({ type: "auth", payload: { token: user2Token } }));
  await waitFor(() => wsPublicationWritable.messages.find((m) => m.type === "auth:result"), WS_WAIT_MS, "wsPublicationWritable auth");
  wsPublicationWritable.socket.send(JSON.stringify({ type: "conversation:join", payload: { conversationId: postDeniedPublicationGroup.id } }));
  await waitFor(
    () => wsPublicationWritable.messages.find((m) => m.type === "conversation:joined" && m.payload.conversationId === postDeniedPublicationGroup.id),
    WS_WAIT_MS,
    "publication post denied ws join allowed"
  );
  wsPublicationWritable.socket.send(JSON.stringify({ type: "typing:start", payload: { conversationId: postDeniedPublicationGroup.id } }));
  await waitFor(
    () => wsPublicationWritable.messages.find((m) => m.type === "error" && /posting is denied/i.test(m.payload.message)),
    WS_WAIT_MS,
    "publication post denied ws typing reject"
  );

  ws1.socket.close();
  ws2.socket.close();
  ws3.socket.close();
  ws4.socket.close();
  wsCross.socket.close();
  wsPublication.socket.close();
  wsPublicationWritable.socket.close();
  await delay(50);
  await new Promise((resolve, reject) => appRuntime.httpServer.close((error) => (error ? reject(error) : resolve())));
  await appRuntime.shutdown();
  await new Promise((resolve, reject) => secondaryAppRuntime.httpServer.close((error) => (error ? reject(error) : resolve())));
  await secondaryAppRuntime.shutdown();
  await new Promise((resolve, reject) => legacyServer.close((error) => (error ? reject(error) : resolve())));

  console.log("Smoke test passed");
  for (const line of results) {
    console.log(`- ${line}`);
  }
  console.log("Test tokens:");
  console.log(JSON.stringify({ user1: user1Token, user2: user2Token, user3: user3Token, user4: user4Token }, null, 2));
}

main().catch(async (error) => {
  console.error("Smoke test failed");
  console.error(error);
  try {
    if (appRuntime?.shutdown) {
      await appRuntime.shutdown();
    } else {
      await mongoose.disconnect();
    }
  } catch {}
  try {
    if (secondaryAppRuntime?.shutdown) {
      await secondaryAppRuntime.shutdown();
    }
  } catch {}
  try {
    if (legacyServer) {
      await new Promise((resolve) => legacyServer.close(() => resolve()));
    }
  } catch {}
  process.exit(1);
});
