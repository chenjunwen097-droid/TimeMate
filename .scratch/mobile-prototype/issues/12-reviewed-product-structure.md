# Prototype Task 12: Apply the reviewed product structure

Type: task
Status: ready-for-human
Blocked by: 11

## Description

Apply the user's review decisions to navigation, naming, Status Card lifecycle, Common Memories, MaMai Chat, message routing, and Home copy.

## Acceptance Criteria

- [x] Status Card replaces all visible Emotion Card labels and publishes into Common Memories with a 48-hour active lifetime.
- [x] Emotion Capsule and Diary use their shortened names everywhere.
- [x] Explore contains only Story Game, Relationship Sandbox, and Common Memories.
- [x] Common Memories shows published Status Cards, sent Emotion Capsules, and saved couple messages with shared visibility.
- [x] Home exposes a Chat action and all MaMai/system message entries open MaMai Chat.
- [x] Message type filters are removed.
- [x] Home quick entries are centred, use the approved copy, and the hero supporting copy reflects Status Card sharing.
- [x] Home and Explore fit within a single phone viewport without page scrolling.

## Verification

- [ ] `npm --prefix apps/mobile run typecheck`
- [ ] `npm --prefix apps/mobile run lint`
- [ ] `npm --prefix apps/mobile test -- --runInBand`
- [ ] Manual check: publish a replacement Status Card, open it from Common Memories, route each message type, and open MaMai Chat from Home.

## Dependencies

- Task 11

## Files Likely Touched

- `apps/mobile/src/app/`
- `apps/mobile/src/prototype/`
- `docs/prototype/`
- `.scratch/status-card/`
- `.scratch/common-memories/`

## Estimated Scope

Medium: approximately 5 focused areas.
