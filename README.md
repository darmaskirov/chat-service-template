# yzay-network-chats

Client-facing short status: [CLIENT_STATUS.md](/home/darmasoff/newproject/yzay-network-chats/CLIENT_STATUS.md)
Client-facing handoff summary: [HANDOFF.md](/home/darmasoff/newproject/yzay-network-chats/HANDOFF.md)

Standalone chat backend microservice for MVP chat ownership:

- direct conversations
- group conversations
- conversation membership
- messages
- read state
- chat-local unread state
- realtime chat events

Legacy/core remains source of truth for identity/auth, profile data, social graph, push/device infra, and uploads/media infra.

## What Works Now

This vertical slice is working for authenticated direct and group conversations:

- create group conversation
- group conversation list summaries
- group message history
- group message send
- group read state
- group WebSocket join/send/read/typing flows
- Bearer JWT auth for GraphQL
- JWT auth event for WebSocket
- legacy-compatible social/privacy access seam for DM open/send
- legacy-compatible compact user profile lookup for peer summaries
- create or open direct conversation
- list actor conversations with unread summary
- fetch message history with cursor pagination
- send message through GraphQL or WebSocket
- local WebSocket room join with membership check
- local WebSocket broadcast `message:new`
- mark conversation read through GraphQL or WebSocket
- local WebSocket broadcast `conversation:read`
- local WebSocket typing events with membership check
- delete conversation for current actor only
- remote session validation against legacy/core
- publication read expansion for `public_read` and `publication_audience`
- optional real RabbitMQ and gRPC outbound transports

## Architecture

- TypeScript + Node.js + Express
- Apollo GraphQL
- `ws` WebSocket gateway
- MongoDB-backed repositories for core chat state
- optional Redis-backed pub/sub for multi-instance WebSocket fan-out
- service-oriented OOP with explicit dependency injection in `src/app.ts`
- one business source of truth for message sending in `src/domain/messages/services/MessageService.ts`

## Data Ownership

This service owns:

- conversations
- conversation members
- messages
- read state
- local unread counters
- realtime room events

This service does not own:

- JWT/session source of truth beyond local verification + remote session check
- user/profile source of truth
- block/privacy source of truth
- notifications delivery
- uploads/media storage

## Current Group MVP

Included now:

- `createGroupConversation`
- `updateGroupConversation` title rename
- `leaveGroupConversation`
- `removeGroupMember`
- `transitionConversationToPublication`
- `addMessageReaction`
- `removeMessageReaction`
- `messageReactions`
- `createMessageAttachmentUpload`
- actor auto-added as `owner`
- other members added as `member`
- duplicate member ids normalized
- minimum group size validation
- group conversations in list with `membersCount`
- group message history
- group send message through the same `MessageService`
- group mark read
- group WebSocket join/send/read/typing
- outsider reject for GraphQL/WS access
- owner transfer on leave when the current owner exits a larger group
- publication binding skeleton for group conversations
- attachment upload ticket seam
- reaction persistence and notification/event hooks

Not included yet:

- group role management beyond `owner` / `member`
- publication-driven membership sync
- publication comment/thread migration
- invite / approve / reject flows
- group avatar
- explicit owner transfer / assign-owner flow
- removing another owner
- attachment binary upload completion callback flow
- notification delivery confirmation semantics
- full Redis-backed presence or unread aggregation
- publication-driven membership sync for write access

## Required Env

Copy `.env.example` and set at least:

```env
HOST=127.0.0.1
PORT=4100
GRAPHQL_PATH=/graphql
WS_PATH=/ws
MONGODB_URI=mongodb://localhost:27017/yzay-network-chats
REDIS_URL=redis://localhost:6379
LOG_LEVEL=debug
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

If you use the bundled Docker smoke Mongo instead of a local Mongo instance, use:

```env
MONGODB_URI=mongodb://127.0.0.1:27018/yzay-network-chats?replicaSet=rs0&directConnection=true
```

To enable Redis pub/sub fan-out locally:

```env
REDIS_ENABLED=true
REDIS_URL=redis://127.0.0.1:6380
REDIS_CHANNEL_PREFIX=yzay-network-chats
```

## JWT Shape

The service expects a legacy-compatible JWT payload like:

```json
{
  "user": {
    "userId": "123",
    "login": "alice",
    "sId": "456"
  }
}
```

Notes:

- JWT is verified locally via `JWT_SECRET`
- audience and issuer are checked when configured
- `sId` is mapped to internal `sessionIndex`
- remote session validation can be enabled through `POST /internal/chat/auth/validate-session`

## Legacy Integration Seams

The service now uses practical adapter-first legacy-compatible integrations:

- `src/infrastructure/integrations/social/SocialGraphAdapter.legacy.ts`
- `src/infrastructure/integrations/users/UserProfileAdapter.legacy.ts`
- `src/infrastructure/integrations/legacy/LegacyCoreClient.ts`
- `src/infrastructure/integrations/notifications/NotificationAdapter.legacy.ts`
- `src/infrastructure/integrations/media/MediaAdapter.legacy.ts`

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
- compact profiles fall back to synthesized local summaries unless strict mode is enabled
- attachment refs fall back to best-effort normalized media payloads unless strict mode is enabled
- upload ticket creation falls back to a local placeholder ticket
- notification publish becomes a no-op

This keeps the chat microservice decoupled from legacy Mongo collections while remaining ready for HTTP/GraphQL-based upstream integration.

## Publication Transition Skeleton

The service now includes an implementation-ready publication binding skeleton:

- conversation `source` metadata with:
  - `type`
  - `sourceId`
  - `transitionedAt`
  - `transitionedBy`
- GraphQL mutation:
  - `transitionConversationToPublication(input: { conversationId, publicationId })`
- owner-only transition guard for group conversations
- publication adapter seam for future legacy/core bind and policy checks

What this does not enforce yet:

- publication-driven membership rewrite for outsider write access
- publication moderation/archive policy

Those behaviors are intentionally left behind adapter boundaries until the legacy/core publication contract is clarified.

## Exact Publication Policy Contract

Current contract for publication-bound conversations:

- the chat service remains owner of conversation membership
- publication policy may further restrict access for an existing member
- `public_read` may widen read access beyond chat membership
- `publication_audience` may widen read access through `audienceUserIds`
- write access still requires chat membership
- runtime checks are enforced for:
  - `conversation(id)`
  - `conversations`
  - `messages(...)`
  - `sendMessage(...)`
  - `markConversationRead(...)`
  - WebSocket `conversation:join`
  - WebSocket `typing:start`
  - WebSocket `typing:stop`

Current policy shape:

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

Current enforcement semantics:

- `canRead=false` denies read/list/join/read-state access
- `canPost=false` denies message send and typing
- `access="disabled"` denies both read and post
- `isArchived=true` denies both read and post for the current stage
- `access="public_read"` allows read/list/join for authenticated outsiders
- `access="publication_audience"` allows read/list/join for actors present in `audienceUserIds`
- outsider write remains blocked until membership sync rules are finalized
- `public_read` widens read/list/join access for authenticated outsiders
- `publication_audience` widens read/list/join access for actors present in `audienceUserIds`

## Local Run

1. Install dependencies:

```bash
npm install
```

2. Build once before local development:

```bash
npm run build
```

3. Start MongoDB with one of these options:

Use your own local Mongo on `27017`, or start the bundled Docker Mongo and Redis:

```bash
npm run smoke:mongo:up
```

The bundled Docker Mongo is bootstrapped as a single-node replica set because write paths use MongoDB transactions.

4. Start in dev mode:

```bash
npm run dev
```

If you use the bundled Docker Mongo on `27018`, run:

```bash
npm run dev:docker-mongo
```

If you also want Redis-backed distributed room broadcasts during local development:

```bash
REDIS_ENABLED=true REDIS_URL=redis://127.0.0.1:6380 npm run dev:docker-mongo
```

5. Or build/start:

```bash
npm run build
npm start
```

If you use the bundled Docker Mongo on `27018`, run:

```bash
npm run start:docker-mongo
```

6. Health check:

```bash
curl http://127.0.0.1:4100/health
```

7. Stop the bundled Docker Mongo when done:

```bash
npm run smoke:mongo:down
```

## Distributed Realtime

When `REDIS_ENABLED=true`, the service uses Redis pub/sub to fan out these room-scoped events across instances:

- `message:new`
- `conversation:read`
- `typing:start`
- `typing:stop`

If Redis is unavailable, the service falls back to local in-process room broadcast without failing startup.

## Minimal GraphQL Flow

Use `Authorization: Bearer <jwt>`.

Create/open DM:

```graphql
mutation {
  createDirectConversation(participantId: "200") {
    id
    type
    memberIds
  }
}
```

List conversations:

```graphql
query {
  conversations {
    id
    type
    title
    membersCount
    unreadCount
    lastMessageAt
    peer {
      userId
      login
      displayName
      avatarUrl
    }
  }
}
```

Fetch history:

```graphql
query {
  messages(conversationId: "conv_xxx", limit: 20) {
    items {
      id
      senderId
      text
      createdAt
    }
    nextCursor
  }
}
```

Send message:

```graphql
mutation {
  sendMessage(input: { conversationId: "conv_xxx", text: "hello" }) {
    id
    conversationId
    senderId
    text
    createdAt
  }
}
```

Create group:

```graphql
mutation {
  createGroupConversation(
    input: {
      title: "Core Group"
      memberUserIds: ["1002", "1003"]
    }
  ) {
    id
    type
    title
    membersCount
    memberIds
  }
}
```

Rename group:

```graphql
mutation {
  updateGroupConversation(
    input: {
      conversationId: "conv_xxx"
      title: "Renamed Group"
    }
  ) {
    id
    title
    membersCount
  }
}
```

Transition group conversation to publication:

```graphql
mutation {
  transitionConversationToPublication(
    input: {
      conversationId: "conv_xxx"
      publicationId: "publication_123"
    }
  ) {
    id
    type
    title
    source {
      type
      sourceId
      transitionedAt
      transitionedBy
    }
  }
}
```

Leave group:

```graphql
mutation {
  leaveGroupConversation(conversationId: "conv_xxx") {
    conversationId
    affectedUserId
    membersCount
  }
}
```

Remove member:

```graphql
mutation {
  removeGroupMember(
    conversationId: "conv_xxx"
    targetUserId: "1003"
  ) {
    conversationId
    affectedUserId
    membersCount
  }
}
```

Mark read:

```graphql
mutation {
  markConversationRead(conversationId: "conv_xxx", messageId: "msg_xxx") {
    conversationId
    userId
    lastReadMessageId
    updatedAt
  }
}
```

## Minimal WebSocket Flow

Connect to `ws://127.0.0.1:4100/ws`.

Authenticate:

```json
{ "type": "auth", "payload": { "token": "<jwt>" } }
```

Join room:

```json
{ "type": "conversation:join", "payload": { "conversationId": "conv_xxx" } }
```

Send message:

```json
{ "type": "message:send", "payload": { "conversationId": "conv_xxx", "text": "hello" } }
```

Mark read:

```json
{ "type": "conversation:read", "payload": { "conversationId": "conv_xxx", "messageId": "msg_xxx" } }
```

Typing:

```json
{ "type": "typing:start", "payload": { "conversationId": "conv_xxx" } }
```

```json
{ "type": "typing:stop", "payload": { "conversationId": "conv_xxx" } }
```

Broadcasts emitted locally:

- `message:new`
- `conversation:read`
- `typing:start`
- `typing:stop`

## Stub / TODO

Still intentionally stubbed:

- legacy social graph block/privacy enforcement
- binary upload completion callback flow
- delivery-confirmed notifications
- real RabbitMQ transport
- real gRPC integration
- Redis multi-instance fan-out
- group chat behavior beyond basic structure
- reactions and attachment upload pipeline

## Integration Seams

- `src/infrastructure/integrations/auth/IdentityAdapter.jwt.ts`
  Best-effort legacy-compatible JWT verification with TODO for remote session validation.
- `src/infrastructure/integrations/social/SocialGraphAdapter.legacy.ts`
  HTTP-based social/privacy access seam with best-effort fallback and strict-mode envs.
- `src/infrastructure/integrations/users/UserProfileAdapter.legacy.ts`
  HTTP-based compact profile lookup with best-effort fallback and strict-mode envs.
- `src/infrastructure/integrations/notifications/NotificationAdapter.legacy.ts`
  HTTP-based notification publish seam with disabled fallback when not configured.
- `src/infrastructure/integrations/media/MediaAdapter.stub.ts`
  Local fallback normalizer for attachment refs.

## Next Best Vertical Steps

1. Replace stubbed social/profile adapters with real legacy API calls.
2. Add Redis-backed pub/sub for multi-instance room fan-out and read broadcasts.
3. Add tests for auth, DM/group creation idempotency, pagination, and multi-member WS flows.
