# Task 20: Add latest-state Understanding Feedback APIs

Type: task
Status: ready-for-human
Blocked by: 08

## Description

Add optional per-message Understanding Feedback for the receiver. Each received message has at most one latest state that can be updated or withdrawn and that the sender can read without a separate notification or history.

## Acceptance Criteria

- [x] Only the receiver of a message can create, update, or withdraw its Understanding Feedback.
- [x] Supported states are understood, need clarification, and need more time.
- [x] The sender sees only the latest state attached to that message.
- [x] No feedback history, score, completion measure, reminder, notification, Relationship State change, or response task is created.
- [x] A non-member and the receiver's own sent messages cannot reveal or accept feedback.

## Verification

- [x] `uv run pytest apps/api/tests/test_understanding_feedback.py apps/api/tests/test_understanding_feedback_privacy.py -q` (3 passed)
- [x] `uv run pytest apps/api/tests -q` (70 passed)
- [x] `uv run ruff check apps/api`
- [x] `uv run ruff format --check apps/api`
- [x] Create, revise, withdraw, and sender reload verified with both partner tokens.
- [x] Partner WebSocket received only a `pong` probe after feedback updates.
- [x] Repeated updates remain one latest-state row; 404 bodies are identical for non-members.
- [x] Alembic head advanced to `0007_understanding_feedback`.

## Dependencies

- Task 08

## Files Likely Touched

- `apps/api/app/models/understanding_feedback.py`
- `apps/api/app/understanding_feedback/`
- `apps/api/alembic/versions/`
- `apps/api/tests/test_understanding_feedback.py`
- `apps/api/tests/test_understanding_feedback_privacy.py`

## Estimated Scope

Medium: approximately 5 focused files.
