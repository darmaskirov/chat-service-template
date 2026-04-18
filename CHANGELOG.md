# Contract Changelog

## 2026-04-18

- Added `deleteConversation(conversationId)` GraphQL mutation with per-user hide semantics.
- Direct-message reopen now restores a previously hidden conversation instead of creating a duplicate.
- Publication-bound conversations now support read-side audience expansion for:
  - `access="public_read"` for any authenticated actor
  - `access="publication_audience"` for actors present in `audienceUserIds`
- Write access for publication-expanded actors still requires chat membership in the current stage.
- Added remote legacy/core session validation endpoint support:
  - `POST /internal/chat/auth/validate-session`
- Added optional production transport configuration for:
  - RabbitMQ event publish
  - gRPC outbound event notify
- Extended publication policy payload with optional:
  - `audienceUserIds: string[]`
