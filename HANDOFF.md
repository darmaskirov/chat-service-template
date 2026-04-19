# Chat Microservice Handoff

## Purpose

`yzay-network-chats` is a standalone backend service for chat ownership in the new project.

This service is responsible for:

- direct conversations
- group conversations
- conversation members
- messages
- read state
- chat-local unread state
- realtime room events

This service is **not** the source of truth for:

- identity / auth
- users / profiles
- social graph / block / privacy
- uploads / media storage
- notifications delivery
- publication source data

Those responsibilities remain in legacy/core and are accessed through adapter boundaries.

## Current Scope

The service currently supports these working flows:

- authenticated direct messages
- authenticated group chat MVP
- GraphQL chat API
- WebSocket realtime events
- Mongo-backed chat persistence
- Redis-backed multi-instance realtime fan-out
- attachment references in messages
- attachment upload ticket creation
- message reactions
- group-to-publication binding
- publication-aware restrictive access checks
- per-user conversation delete/hide
- remote session validation against legacy/core
- optional production RabbitMQ/gRPC outbound transports

## What Works

### Direct Messages

- create or open direct conversation
- duplicate DM creation reuses the existing conversation
- hidden DM reopen restores the existing conversation
- list conversations
- fetch messages history
- send message
- mark conversation read
- delete conversation for current actor only
- WebSocket join / send / read / typing

### Group Chat MVP

- create group conversation
- rename group title
- remove member
- leave group
- deterministic owner transfer on owner leave
- list group conversations
- group messages history
- group send message
- group mark read
- WebSocket join / send / read / typing
- outsider access rejection

### Attachments / Media

- message can contain text only
- message can contain attachments only
- message can contain text + attachments
- attachment upload tickets can be requested before message send
- attachment refs are normalized through a media adapter seam
- attachment ownership / access can be denied through upstream media ACL checks
- attachment payload is persisted in Mongo
- attachment payload is returned in GraphQL and WebSocket message events

Supported attachment fields:

- `id`
- `type`
- `url`
- `mimeType`
- `fileName`
- `size`
- `thumbnailUrl`

### Publication Transition

- group conversation can be transitioned to a publication-bound conversation
- transition is owner-only
- transition stores source metadata in conversation
- publication policy is checked through an adapter seam
- publication policy can further restrict runtime access
- `public_read` can widen read access beyond local membership
- `publication_audience` can widen read access through `audienceUserIds`

### Reactions

- add reaction to message
- remove own reaction from message
- list message reactions
- reaction persistence in Mongo
- notification / outbound event hooks on reaction create/remove

Stored conversation source metadata:

- `type`
- `sourceId`
- `transitionedAt`
- `transitionedBy`

## Public API Surface

### GraphQL Queries

- `conversations`
- `conversation(id)`
- `messages(conversationId, cursor, limit)`

### GraphQL Mutations

- `createDirectConversation(participantId)`
- `createGroupConversation(input)`
- `updateGroupConversation(input)`
- `deleteConversation(conversationId)`
- `leaveGroupConversation(conversationId)`
- `removeGroupMember(conversationId, targetUserId)`
- `transitionConversationToPublication(input)`
- `addMessageReaction(input)`
- `removeMessageReaction(input)`
- `createMessageAttachmentUpload(input)`
- `sendMessage(input)`
- `markConversationRead(conversationId, messageId)`

### WebSocket Events In

- `auth`
- `conversation:join`
- `message:send`
- `conversation:read`
- `typing:start`
- `typing:stop`

### WebSocket Events Out

- `auth:result`
- `conversation:joined`
- `message:accepted`
- `message:new`
- `conversation:read:accepted`
- `conversation:read`
- `typing:start`
- `typing:stop`
- `error`

## Identity Contract

The service expects a legacy-compatible Bearer JWT payload of this form:

```json
{
  "user": {
    "userId": "123",
    "login": "alice",
    "sId": "456"
  }
}
```

Internal actor mapping:

- `userId`
- `login`
- `sessionIndex` from `sId`

Current auth behavior:

- local JWT verification
- issuer check
- audience check
- remote session validation through `POST /internal/chat/auth/validate-session`

## Legacy/Core Integration Contract

The service is prepared to integrate through HTTP-based adapter boundaries.

Expected upstream endpoints:

- `POST /internal/chat/social/direct-access`
- `POST /internal/chat/social/message-access`
- `POST /internal/chat/users/profiles/compact`
- `POST /internal/chat/media/attachments/resolve`
- `POST /internal/chat/publications/transition-access`
- `POST /internal/chat/publications/policy`
- `POST /internal/chat/auth/validate-session`
- `POST /internal/chat/media/uploads/create`
- `POST /internal/chat/notifications/publish`

If `LEGACY_CORE_BASE_URL` is not configured:

- social checks fall back to best-effort allow unless strict mode is enabled
- profile lookup falls back to synthesized summaries unless strict mode is enabled
- media lookup falls back to best-effort normalized attachment refs unless strict mode is enabled
- upload ticket creation falls back to a local placeholder ticket
- publication policy falls back to restrictive-local contract defaults through adapter stubs / default policy behavior
- notification publish falls back to no-op behavior

## Publication Policy Contract

Current publication policy shape:

```ts
{
  publicationId: string;
  access: "members_only" | "publication_audience" | "public_read" | "disabled";
  canRead: boolean;
  canPost: boolean;
  isArchived?: boolean;
  audienceUserIds?: string[];
}
```

Current enforcement rule:

- `members_only` keeps chat-local membership as the only audience
- `public_read` may allow any authenticated actor to read
- `publication_audience` may allow listed actors to read
- write access still requires chat membership in the current stage

Current runtime enforcement:

- `canRead=false` denies:
  - `conversation(id)`
  - `conversations`
  - `messages(...)`
  - `markConversationRead(...)`
  - WebSocket `conversation:join`
- `canPost=false` denies:
  - `sendMessage(...)`
  - WebSocket `typing:start`
  - WebSocket `typing:stop`
- `access="disabled"` denies both read and post
- `isArchived=true` denies both read and post at the current stage

Not implemented yet:

- public read without chat membership
- publication audience expansion without local membership
- publication-driven membership sync
- publication moderation lifecycle

## Source Of Truth Rules

Message sending has a single business entry point:

- GraphQL `sendMessage`
- WebSocket `message:send`

Both go through the same `MessageService.sendMessage(...)`.

This is already enforced in the current architecture.

## Outbound Integration Hooks

Implementation-ready outbound transports are now connected for:

- notifications adapter
- RabbitMQ publisher seam
- gRPC bridge seam

At the current stage:

- notification publish goes through an HTTP adapter seam
- RabbitMQ publish can use a real AMQP publisher when configured
- gRPC notify can use a real proto-based unary client when configured

If those transports are not configured, the service falls back to disabled no-op implementations.

## Environment

Minimum relevant environment variables:

```env
HOST=127.0.0.1
PORT=4100
GRAPHQL_PATH=/graphql
WS_PATH=/ws
MONGODB_URI=mongodb://localhost:27017/yzay-network-chats
REDIS_ENABLED=false
REDIS_URL=redis://localhost:6379
REDIS_CHANNEL_PREFIX=yzay-network-chats
JWT_SECRET=change-me
JWT_AUDIENCE=youzayou-client
JWT_ISSUER=youzayoubackend-main
LEGACY_CORE_BASE_URL=
LEGACY_CORE_AUTH_TOKEN=
LEGACY_CORE_TIMEOUT_MS=3000
LEGACY_CORE_STRICT_SOCIAL_CHECKS=false
LEGACY_CORE_STRICT_PROFILE_LOOKUP=false
LEGACY_CORE_STRICT_MEDIA_LOOKUP=false
LEGACY_CORE_STRICT_SESSION_VALIDATION=false
RABBITMQ_ENABLED=false
RABBITMQ_URL=amqp://guest:guest@127.0.0.1:5672
RABBITMQ_EXCHANGE=chat.events
RABBITMQ_EXCHANGE_TYPE=topic
RABBITMQ_ROUTING_KEY_PREFIX=chat
RABBITMQ_DURABLE=true
GRPC_ENABLED=false
GRPC_TARGET=127.0.0.1:50051
GRPC_PROTO_PATH=
GRPC_PACKAGE_NAME=
GRPC_SERVICE_NAME=
GRPC_METHOD_NAME=NotifyChatEvent
```

## Local Verification

Start local Mongo + Redis:

```bash
npm run smoke:mongo:up
```

Run the full smoke verification:

```bash
REDIS_ENABLED=true REDIS_URL=redis://127.0.0.1:6380 MONGODB_URI='mongodb://127.0.0.1:27018/yzay-network-chats?replicaSet=rs0&directConnection=true' npm run smoke
```

Stop local Mongo + Redis:

```bash
npm run smoke:mongo:down
```

## Verified Runtime Coverage

The smoke flow currently verifies:

- health
- unauthorized GraphQL rejection
- self-DM rejection
- direct conversation creation / reuse
- social deny seam
- direct message send / read / history
- attachment-only and mixed attachment message flow
- upload ticket creation
- reaction add/list/remove
- group conversation creation / rename / remove / leave / owner transfer
- group message send / read / history
- outsider rejections
- WebSocket auth / join / send / read / typing
- Redis cross-instance `message:new`
- publication transition
- publication post deny
- publication read deny
- publication public read access
- publication audience read access
- publication-hidden conversation list behavior
- per-user delete conversation / reopen

## Known Limitations

These items are intentionally out of scope or only partially prepared:

- notifications delivery
- reactions
- binary upload completion callback flow
- presence sync
- publication-driven membership sync for write access
- publication thread/comment migration
- admin/moderation matrix
- public conversation discovery

## Recommended Next Steps

1. Freeze legacy/core publication write/membership contracts.
2. Provide the production gRPC proto and target service.
3. Provide production RabbitMQ exchange/routing conventions.
4. Implement production notification delivery semantics.
5. Keep contract deltas tracked in `CHANGELOG.md`.
