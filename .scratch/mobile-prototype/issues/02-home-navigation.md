# Prototype Task 02: Build Home and primary navigation

Type: task
Status: ready-for-agent
Blocked by: 01

## Description

Create the Home screen, brand header, quick-entry grid, relationship greeting, and the four-item bottom navigation. Provide clear paths into emotion tools, relationship experiences, messages, and profile.

## Acceptance Criteria

- [ ] Home presents the time-of-day greeting, Partner relationship context, and four quick entries.
- [ ] Emotion Card, AI Emotion Capsule, Emotion Diary, and Relationship Sandbox entries navigate to their prototype routes.
- [ ] Bottom navigation reaches Home, Explore, Messages, and Profile with a clear selected state.
- [ ] The layout remains usable at common phone widths without clipped text or sub-44-point touch targets.
- [ ] The visual treatment extends the reference without identical repeated-card treatment.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: visit every bottom tab and quick entry, then return with back navigation.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app/(tabs)/`
- `apps/mobile/src/home/`
- `apps/mobile/src/components/navigation/`
- `apps/mobile/src/__tests__/home.test.tsx`
- `apps/mobile/src/fixtures/home.ts`

## Estimated Scope

Medium: approximately 5 focused files.
