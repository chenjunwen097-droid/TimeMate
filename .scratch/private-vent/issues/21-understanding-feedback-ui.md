# Task 21: Add the Understanding Feedback interface

Type: task
Status: ready-for-human
Blocked by: 10, 20

## Description

Add the received-message feedback selector and a lightweight latest-state label for the sender. The label remains part of the conversation and creates no separate task or notification.

## Acceptance Criteria

- [x] A received-message long-press menu offers the three feedback states.
- [x] The receiver can revise or withdraw the selected state.
- [x] The sender sees only the latest state beneath the message after opening the conversation.
- [x] No notification, percentage, score, history, completion state, or overdue prompt appears.
- [x] The label is non-interactive and creates no special response task; the sender uses ordinary chat.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand` (49 passed, 15 suites)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] `npm --prefix apps/mobile run lint`
- [x] Understanding Feedback focused tests (3 passed, 2 suites)
- [x] Automated check: sender reload, receiver select, revise, and withdraw.
- [x] Feedback interactions never call the ordinary message transport.

## Dependencies

- Task 10
- Task 20

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/understandingFeedback/`
- `apps/mobile/src/api/understandingFeedback.ts`
- `apps/mobile/src/__tests__/understandingFeedback.test.tsx`
- `apps/mobile/src/messages/`

## Estimated Scope

Medium: approximately 5 focused files.
