# Prototype Task 05: Build Emotion Tags, Diary, and Assets

Type: task
Status: ready-for-human
Blocked by: 01

## Description

Build the three private emotion-record screens using fixture data: editable emotion tags, a date-based diary entry, and a categorized media library with add and delete states.

## Acceptance Criteria

- [ ] Emotion Tags supports one primary tag, up to three supporting tags, and a twelve-character custom tag.
- [ ] Emotion Diary shows a calendar strip, editable entry, attached media placeholder, and save confirmation.
- [ ] Emotion Assets filters All, Photo, Voice, Text, and Video and supports add/delete interactions.
- [ ] Empty and populated states are both reviewable.
- [ ] The screens preserve the private-record distinction in their copy and visual hierarchy.

## Verification

- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] Manual check: create a diary entry, filter assets, add a fixture asset, delete it, and save tags.

## Dependencies

- Task 01

## Files Likely Touched

- `apps/mobile/app/emotion/tags/`
- `apps/mobile/app/emotion/diary/`
- `apps/mobile/app/emotion/assets/`
- `apps/mobile/src/emotionRecords/`
- `apps/mobile/src/__tests__/emotionRecords.test.tsx`

## Estimated Scope

Medium: approximately 5 focused files.
