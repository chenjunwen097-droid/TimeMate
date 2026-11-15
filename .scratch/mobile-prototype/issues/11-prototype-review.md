# Prototype Task 11: Integrate and review the complete prototype

Type: task
Status: ready-for-agent
Blocked by: 02, 03, 04, 05, 06, 09, 10

## Description

Connect all fixture flows into one coherent navigation model, complete demo state controls, and perform visual and interaction QA at phone width. Produce screenshots and a short review document for human approval before backend work.

## Acceptance Criteria

- [ ] All Home, emotion, relationship, message, conversation, Private Vent, and guidance destinations are reachable without dead ends.
- [ ] Demo controls expose empty, loading, success, failure, expired, and long-content scenarios where relevant.
- [ ] Back, cancel, discard, retry, and send actions behave consistently across flows.
- [ ] Type, color, spacing, focus states, and touch targets pass a visual review at phone width.
- [ ] Screenshots and a review note are saved under the prototype documentation.
- [ ] The prototype starts without network access, credentials, or a backend.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] `npm --prefix apps/mobile run lint`
- [ ] Manual check: complete the two-user-style fixture scenario from Home through explicit send.

## Dependencies

- Task 02
- Task 03
- Task 04
- Task 05
- Task 06
- Task 09
- Task 10

## Files Likely Touched

- `apps/mobile/app/`
- `apps/mobile/src/prototype/`
- `docs/prototype/mobile-prototype.md`
- `docs/prototype/screenshots/`
- `scripts/capture-prototype.ps1`

## Estimated Scope

Medium: approximately 5 focused files.
