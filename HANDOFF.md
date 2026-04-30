# Handoff

This repository is now a neutral chat backend template.

Included:

- direct and group conversations
- messages and reactions
- read state
- GraphQL transport
- WebSocket transport
- MongoDB repositories
- Redis room fan-out

Template seams:

- JWT auth adapter
- profile adapter
- access-control adapter
- attachment adapter
- notification adapter

Next customization points:

1. Replace stub adapters with project-specific logic.
2. Adjust JWT claim mapping if your auth payload differs.
3. Add domain rules for conversation visibility and moderation.
4. Add end-to-end tests for your own product flows.
