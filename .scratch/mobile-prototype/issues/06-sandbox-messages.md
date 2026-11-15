# Prototype Task 06: Build Relationship Sandbox and Message Center

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Build the Relationship Sandbox entry-only experience and a Message Center that clearly separates system, MaMai, and Partner activity without implying unavailable backend features.

## Acceptance Criteria

- [ ] Relationship Sandbox communicates that scenes and synchronization are future capabilities while retaining a polished entry experience.
- [ ] Message Center provides All, System, and Partner activity filters.
- [ ] Message rows distinguish MaMai relationship updates from Partner messages and show fixture timestamps.
- [ ] Tapping a message opens the relevant prototype destination or a clear unavailable-state explanation.
- [ ] No fixture notification promises a backend event that the product does not implement.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: switch message filters and open each message destination.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app/relationship/sandbox/`
- `apps/mobile/app/(tabs)/messages/`
- `apps/mobile/src/messages/`
- `apps/mobile/src/__tests__/sandboxMessages.test.tsx`
- `apps/mobile/src/fixtures/messages.ts`

## Estimated Scope

Medium: approximately 5 focused files.
