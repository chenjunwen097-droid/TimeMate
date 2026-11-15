# Task 20: Add latest-state Understanding Feedback APIs

Type: task
Status: ready-for-agent
Blocked by: 08

## Description

Add optional per-message Understanding Feedback for the receiver. Each received message has at most one latest state that can be updated or withdrawn and that the sender can read without a separate notification or history.

## Acceptance Criteria

- [ ] Only the receiver of a message can create, update, or withdraw its Understanding Feedback.
- [ ] Supported states are understood, need clarification, and need more time.
- [ ] The sender sees only the latest state attached to that message.
- [ ] No feedback history, score, completion measure, reminder, notification, Relationship State change, or response task is created.
- [ ] A non-member and the receiver's own sent messages cannot reveal or accept feedback.

## Verification

- [ ] `python -m pytest apps/api/tests/test_understanding_feedback.py -q`
- [ ] `python -m pytest apps/api/tests/test_understanding_feedback_privacy.py -q`
- [ ] Manual check: create, revise, withdraw, and read the state from both partner tokens.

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
