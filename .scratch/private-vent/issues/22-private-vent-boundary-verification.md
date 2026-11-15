# Task 22: Verify Private Vent privacy and behavior boundaries

Type: task
Status: ready-for-agent
Blocked by: 15, 17, 19, 21

## Description

Add an end-to-end acceptance suite that exercises the complete two-user Private Vent journey and verifies every product boundary across API, jobs, realtime events, and mobile flows.

## Acceptance Criteria

- [ ] A two-user journey covers pairing, messaging, private text and voice reflection, draft send, Response Guidance, status expiry, and Understanding Feedback.
- [ ] Private Vent content never appears in Couple messages, partner events, relationship evaluations, or Partner Communication Status data.
- [ ] Opening or analyzing Private Vent creates no partner notification.
- [ ] Source audio is deleted after successful transcription, private content expires after 30 days, and sent message copies survive source deletion.
- [ ] No safety panel, Safety Event classifier, emergency or hotline data, location selector, grounding exercise, or safety escalation is present in the built application or API.
- [ ] All automated test suites, type checks, lint checks, and production builds pass.

## Verification

- [ ] `python -m pytest apps/api/tests -q`
- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] `npm --prefix apps/mobile run lint`
- [ ] Manual check: complete the two-user journey and inspect database ownership and expiry fields.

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
