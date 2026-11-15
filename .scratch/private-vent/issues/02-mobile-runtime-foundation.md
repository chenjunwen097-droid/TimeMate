# Task 02: Create the Expo mobile walking skeleton

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Create the React Native application under `apps/mobile` using Expo, Expo Router, TypeScript, and a minimal API client. The first screen verifies that the mobile application can reach the backend health endpoint.

## Acceptance Criteria

- [ ] The application starts and renders a Chinese-language placeholder screen.
- [ ] The API base URL comes from Expo public environment configuration.
- [ ] The screen distinguishes loading, healthy, and unavailable backend states.
- [ ] One component test covers the unavailable and healthy states.

## Verification

- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run lint`
- [ ] Manual check: start the API and application, then observe the healthy state.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app.json`
- `apps/mobile/app/index.tsx`
- `apps/mobile/src/api/client.ts`
- `apps/mobile/src/__tests__/home.test.tsx`
- `apps/mobile/package.json`

## Estimated Scope

Medium: approximately 5 focused files.
