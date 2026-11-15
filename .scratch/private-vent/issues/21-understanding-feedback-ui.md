# Task 21: Add the Understanding Feedback interface

Type: task
Status: ready-for-agent
Blocked by: 10, 20

## Description

Add the received-message feedback selector and a lightweight latest-state label for the sender. The label remains part of the conversation and creates no separate task or notification.

## Acceptance Criteria

- [ ] A received-message long-press menu offers the three feedback states.
- [ ] The receiver can revise or withdraw the selected state.
- [ ] The sender sees only the latest state beneath the message after opening the conversation.
- [ ] No notification, percentage, score, history, completion state, or overdue prompt appears.
- [ ] Tapping the label does not create a special response task; the sender uses ordinary chat.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: select, revise, and withdraw from one client while observing the other.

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
