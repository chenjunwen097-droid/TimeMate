# Task 05: Add mobile account access

Type: task
Status: ready-for-agent
Blocked by: 02, 04

## Description

Implement registration, login, secure session restoration, authorized API requests, token refresh, and logout in the mobile application.

## Acceptance Criteria

- [ ] A user can register and log in from the mobile application.
- [ ] Tokens are stored in secure storage and never in plain application state persistence.
- [ ] A valid stored session restores directly to the authenticated shell.
- [ ] An expired access token refreshes once and retries the original request.
- [ ] Logout clears local credentials and returns to login.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: register, terminate and reopen the application, refresh after expiry, then log out.

## Dependencies

- Task 02
- Task 04

## Files Likely Touched

- `apps/mobile/app/(auth)/`
- `apps/mobile/src/auth/`
- `apps/mobile/src/api/client.ts`
- `apps/mobile/src/__tests__/auth.test.tsx`
- `apps/mobile/package.json`

## Estimated Scope

Medium: approximately 5 focused files.
