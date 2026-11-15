# Task 05: Add mobile account access

Type: task
Status: ready-for-human
Blocked by: 02, 04

## Description

Implement registration, login, secure session restoration, authorized API requests, token refresh, and logout in the mobile application.

## Acceptance Criteria

- [x] A user can register and log in from the mobile application.
- [x] Tokens are stored in secure storage and never in plain application state persistence.
- [x] A valid stored session restores directly to the authenticated shell.
- [x] An expired access token refreshes once and retries the original request.
- [x] Logout clears local credentials and returns to login.

## Verification

- [x] `npm --prefix apps/mobile test -- --runInBand`
- [x] `npm --prefix apps/mobile run typecheck`
- [x] Manual Web check: register, enter the authenticated shell, view the account email, then log out.
- [x] Automated SecureStore check: restore a stored native session and refresh an expired access token once.
- [ ] Manual native-device check: terminate and reopen the application, then confirm session restoration.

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
