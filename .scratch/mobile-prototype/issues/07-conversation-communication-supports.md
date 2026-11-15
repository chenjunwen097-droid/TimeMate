# Prototype Task 07: Build conversation and communication supports

Type: task
Status: ready-for-agent
Blocked by: 02, 06

## Description

Build Couple Conversation with fixture messages, composer, Partner Communication Status, and latest-state Understanding Feedback. This becomes the entry point for Private Vent and Response Guidance.

## Acceptance Criteria

- [ ] The conversation shows time-ordered Partner and current-user text with a composer and `+` menu.
- [ ] The four communication statuses show exact expiry times and support choose, extend, clear, and expired states.
- [ ] Received-message feedback supports understood, needs clarification, and needs more time.
- [ ] Feedback displays only the latest state and can be revised or withdrawn without notification styling.
- [ ] No status or feedback presentation includes a score, overdue prompt, calendar reminder, or moralized copy.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: select, extend, and clear statuses; revise and withdraw feedback; send a fixture message.

## Dependencies

- Task 02
- Task 06

## Files Likely Touched

- `apps/mobile/app/conversation/`
- `apps/mobile/src/conversation/`
- `apps/mobile/src/__tests__/conversation.test.tsx`
- `apps/mobile/src/fixtures/conversation.ts`
- `apps/mobile/src/fixtures/communication.ts`

## Estimated Scope

Medium: approximately 5 focused files.
