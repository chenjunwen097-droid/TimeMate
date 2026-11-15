# Task 22: Verify Private Vent privacy and behavior boundaries

Type: task
Status: ready-for-human
Blocked by: 15, 17, 19, 21

## Description

Add an end-to-end acceptance suite that exercises the complete two-user Private Vent journey and verifies every product boundary across API, jobs, realtime events, and mobile flows.

## Acceptance Criteria

- [x] A two-user journey covers pairing, messaging, private text and voice reflection, draft send, Response Guidance, status expiry, and Understanding Feedback.
- [x] Private Vent content never appears in Couple messages, partner events, relationship evaluations, or Partner Communication Status data.
- [x] Opening or analyzing Private Vent creates no partner notification.
- [x] Source audio is deleted after successful transcription, private content expires after 30 days, and sent message copies survive source deletion.
- [x] No safety panel, Safety Event classifier, emergency or hotline data, location selector, grounding exercise, or safety escalation is present in the built application or API.
- [x] All automated test suites, type checks, lint checks, and production builds pass.

## Verification

- [x] `uv run pytest apps/api/tests -q` (71 passed)
- [x] `npm --prefix apps/mobile test -- --runInBand` (51 passed, 16 suites)
- [x] `npm --prefix apps/mobile run typecheck`
- [x] `npm --prefix apps/mobile run lint`
- [x] `uv run ruff check apps/api`
- [x] `uv run ruff format --check apps/api`
- [x] `npx expo export --platform web --output-dir dist`
- [x] Automated two-user E2E includes database ownership and 30-day expiry inspection.
- [ ] Human dual-device visual check remains covered by the checklist in `docs/verification/private-vent.md`.

## Dependencies

- Task 15
- Task 17
- Task 19
- Task 21

## Files Likely Touched

- `apps/api/tests/e2e/`
- `apps/mobile/src/__tests__/e2e/`
- `docs/verification/private-vent.md`
- `scripts/verify.ps1`
- `README.md`

## Estimated Scope

Medium: approximately 5 focused files.
