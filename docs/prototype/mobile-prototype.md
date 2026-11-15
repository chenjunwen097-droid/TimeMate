# TimeMate Mobile Prototype Review

## Run

```powershell
cd apps/mobile
npm install
npm run web
```

The prototype is fixture-backed and requires no API, database, provider key, or network service.

## Coverage

- Home, active partner statuses, Chat action, primary navigation, and centred quick entries
- Status Card editing, photo selection, preview, publication, replacement, and 48-hour state
- Emotion Capsule text/recording simulation and result
- Emotion Tags, Diary, and Emotion Assets
- Story Game, Relationship Sandbox, and Common Memories
- Common Memories containing published Status Cards, sent Emotion Capsules, and saved messages
- Message Center without type filters and source-specific routing
- Private MaMai Chat
- Couple Conversation, Partner Communication Status, and Understanding Feedback
- Private Vent text, four-part reflection, editable drafts, voice states, and transcript
- Private Response Guidance with editable draft and lightweight check

## Automated Verification

- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npx expo-doctor` (20/20 checks passed)
- `npx expo export --platform web --output-dir dist`
- `npm audit --omit=dev --audit-level=high` (no high-severity findings)
- All 19 prototype routes checked for horizontal overflow at the browser viewport.
- Home and Explore report `scrollHeight === innerHeight` in the prototype viewport and do not require page scrolling.

## Manual Interaction Verification

- Home → Status Card → Preview → Publish; the new active card appears for both partners and is archived to Common Memories.
- Both Home and Explore expose every primary element together with the floating navigation without vertical scrolling.
- Home Chat action and MaMai/system Message Center entries → MaMai Chat; Partner messages → Couple Conversation.
- Explore → Story Game, Relationship Sandbox, and Common Memories only.
- Conversation `+` menu → Private Vent → analysis → draft transfer → explicit message send.
- Received-message long press → Response Guidance → switch approach → put draft in composer.
- Conversation status menu → choose a status with visible expiry.

## Screenshots

All screenshots use a 500px-wide review canvas with a 430px application surface so the complete phone layout remains visible without right-side clipping. Home and Explore are captured at a single-screen height.

- [Home](./screenshots/home.png)
- [Explore](./screenshots/explore.png)
- [Messages](./screenshots/messages.png)
- [MaMai Chat](./screenshots/mamai-chat.png)
- [Common Memories](./screenshots/common-memories.png)
- [Profile](./screenshots/profile.png)
- [Status Card](./screenshots/status-card.png)
- [Status Preview](./screenshots/status-preview.png)
- [Emotion Capsule](./screenshots/emotion-capsule.png)
- [Capsule Result](./screenshots/emotion-capsule-result.png)
- [Emotion Tags](./screenshots/emotion-tags.png)
- [Diary](./screenshots/emotion-diary.png)
- [Emotion Assets](./screenshots/emotion-assets.png)
- [Story Game](./screenshots/story-game.png)
- [Relationship Sandbox](./screenshots/relationship-sandbox.png)
- [Couple Conversation](./screenshots/conversation.png)
- [Private Vent](./screenshots/private-vent.png)
- [Private Vent Voice](./screenshots/private-vent-voice.png)
- [Response Guidance](./screenshots/response-guidance.png)

## Prototype Boundaries

- Recording, generation, messaging, and provider behavior are deterministic simulations.
- Images are code-rendered placeholder scenes rather than final content assets.
- Private Vent has no safety-classification or intervention flow.
- Backend authentication, persistence, provider calls, and real-time delivery remain in the next phase.

## Review Status

Ready for human product and visual review. Backend implementation stays blocked until approval.
