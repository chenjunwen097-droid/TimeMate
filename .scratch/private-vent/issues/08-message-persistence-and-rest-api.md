# Task 08: Add message persistence and REST endpoints

Type: task
Status: ready-for-agent
Blocked by: 06

## Description

Add ordinary Couple Conversation text messages with paginated list, send, detail, and read-state endpoints. Enforce Couple membership on every operation.

## Acceptance Criteria

- [ ] A Couple member can send a non-empty ordinary text message with an idempotency key.
- [ ] Both members can list messages in chronological pages and fetch authorized details.
- [ ] A non-member cannot send, list, read, or infer message existence.
- [ ] A read event records the reader without turning Partner Communication Status into a read receipt.

## Verification

- [ ] `python -m pytest apps/api/tests/test_messages.py -q`
- [ ] `python -m pytest apps/api/tests/test_message_authorization.py -q`
- [ ] Manual check: send and paginate messages through OpenAPI using both partner tokens.

## Dependencies

- Task 06

## Files Likely Touched

- `apps/api/app/models/message.py`
- `apps/api/app/messages/`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_messages.py`
- `apps/api/tests/test_message_authorization.py`

## Estimated Scope

Medium: approximately 5 focused files.
