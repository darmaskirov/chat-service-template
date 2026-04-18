# Client Status

## Current Delivery State

The current backend chat stage is functionally assembled and working as a standalone chat microservice.

Working now:

- authenticated direct messages
- authenticated group chat MVP
- GraphQL API
- WebSocket realtime flow
- Mongo-backed chat persistence
- Redis-backed multi-instance realtime fan-out
- attachment references in messages
- attachment upload ticket flow
- message reactions
- publication binding for group conversations
- publication-aware access checks with read-side audience expansion
- delete conversation for current actor only
- remote legacy/core session validation
- optional real RabbitMQ transport
- optional real gRPC transport

## Included In Current Scope

- create/open direct conversation
- list conversations
- fetch message history
- send message
- mark conversation read
- WebSocket auth / join / send / read / typing
- create group conversation
- rename group
- remove member
- leave group
- owner transfer on leave
- attachment references in messages
- attachment upload ticket creation
- message reactions
- delete conversation for self
- transition group conversation to publication
- publication policy can further restrict read/post access
- publication `public_read` and `publication_audience` may widen read access

## Not Included In Current Scope

- binary upload completion callback flow
- delivery-confirmed notifications
- presence sync
- publication-driven membership sync
- publication thread/comment migration
- admin/moderation matrix

## Current Publication Rule

Publication-bound conversations already support binding and restrictive policy checks.

At the current stage:

- publication policy may restrict an existing member
- publication policy may widen read access for `public_read`
- publication policy may widen read access for `publication_audience` via `audienceUserIds`
- outsider write access is still blocked until explicit membership sync rules are agreed

## Integration Status

Legacy/core integration is prepared through adapter boundaries for:

- auth / identity
- user profile summaries
- social / privacy checks
- media attachment resolution
- publication transition permission
- publication policy lookup

This means the service is structurally ready for legacy/core integration without direct DB coupling, but final production behavior still depends on agreed upstream contracts.

## Practical Readiness

For the current backend chat stage, the service is close to handoff/review readiness.

Main remaining risk is no longer basic chat flow, but contract finalization around:

- publication write/membership behavior
- legacy/core production endpoints
- notification/media side effects outside the current chat core

## Recommended Next Step

The best next step is to freeze client-facing contracts for:

1. publication audience and visibility behavior
2. production legacy/core endpoints
3. out-of-scope items for this stage

After that, the stage can be handed off much more safely without expectation drift.
