# Prototype Task 01: Establish the mobile prototype foundation

Type: task
Status: ready-for-agent

## Description

Create the Expo app shell, visual tokens, reusable controls, route structure, and typed fixture repository used by every prototype flow. The prototype runs entirely without a backend.

## Acceptance Criteria

- [ ] The Expo application starts in a phone-width viewport with Chinese copy and Expo Router navigation.
- [ ] A compact token system defines the soft TimeMate palette, typography scale, spacing, radii, shadows, and focus states.
- [ ] Typed fixtures provide the current user, Partner, messages, emotions, drafts, status, and guidance scenarios.
- [ ] Fixture mutations survive navigation during one app session and are isolated behind repository interfaces.
- [ ] No screen calls a backend or requires provider credentials.

## Verification

- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] Manual check: launch the application and navigate through every placeholder route.

## Dependencies

None.

## Files Likely Touched

- `apps/mobile/app/_layout.tsx`
- `apps/mobile/src/theme/`
- `apps/mobile/src/fixtures/`
- `apps/mobile/src/repositories/`
- `apps/mobile/package.json`

## Estimated Scope

Medium: approximately 5 focused files.
