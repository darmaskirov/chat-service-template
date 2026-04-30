# Chat Service Template

Reusable backend template for chat features:

- direct conversations
- group conversations
- message history
- reactions
- read state
- GraphQL API
- WebSocket events
- MongoDB persistence
- optional Redis fan-out

## Quick Start

1. Copy `.env.example` to `.env`.
2. Start MongoDB.
3. Run `npm install`.
4. Run `npm run dev`.

## Environment

```env
HOST=127.0.0.1
PORT=4100
GRAPHQL_PATH=/graphql
WS_PATH=/ws
MONGODB_URI=mongodb://localhost:27017/chat_service_template
REDIS_ENABLED=false
REDIS_URL=redis://localhost:6379
REDIS_CHANNEL_PREFIX=chat-service-template
LOG_LEVEL=debug
JWT_SECRET=change-me
JWT_AUDIENCE=chat-template-client
JWT_ISSUER=chat-template-service
```

## Notes

- Authentication uses Bearer JWT with a nested `user` payload.
- Profile lookup, access rules, notifications, and attachment handling are wired through local adapter stubs.
- The template is intended as a starting point for custom domain rules, not a finished product.
