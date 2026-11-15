# Prototype Task 12: Apply the reviewed product structure

Type: task
Status: ready-for-agent
Blocked by: 11

## Description

Apply the user's review decisions to navigation, naming, Status Card lifecycle, Common Memories, MaMai Chat, message routing, and Home copy.

## Acceptance Criteria

- [ ] Status Card replaces all visible Emotion Card labels and publishes into Common Memories with a 48-hour active lifetime.
- [ ] Emotion Capsule and Diary use their shortened names everywhere.
- [ ] Explore contains only Story Game, Relationship Sandbox, and Common Memories.
- [ ] Common Memories shows published Status Cards, sent Emotion Capsules, and saved couple messages with shared visibility.
- [ ] Home exposes a Chat action and all MaMai/system message entries open MaMai Chat.
- [ ] Message type filters are removed.
- [ ] Home quick entries are centred, use the approved copy, and the hero supporting copy reflects Status Card sharing.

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
