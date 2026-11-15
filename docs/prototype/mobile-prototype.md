# TimeMate Mobile Prototype Review

## Run

```powershell
cd apps/mobile
npm install
npm run web
```

The prototype is fixture-backed and requires no API, database, provider key, or network service.

## Coverage

- Home, primary navigation, and quick entries
- Emotion Card selection and preview
- AI Emotion Capsule text/recording simulation and result
- Emotion Tags, Emotion Diary, and Emotion Assets
- Relationship Sandbox entry and Message Center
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
- All 16 prototype routes checked for horizontal overflow at the browser viewport.

## Manual Interaction Verification

- Home → Emotion Card → Preview → Save.
- Conversation `+` menu → Private Vent → analysis → draft transfer → explicit message send.
- Received-message long press → Response Guidance → switch approach → put draft in composer.
- Conversation status menu → choose a status with visible expiry.

## Screenshots

All screenshots use a 500px review canvas with a 430px application surface so the complete phone layout remains visible without right-side clipping.

- [Home](./screenshots/home.png)
- [Explore](./screenshots/explore.png)
- [Messages](./screenshots/messages.png)
- [Profile](./screenshots/profile.png)
- [Emotion Card](./screenshots/emotion-card.png)
- [Card Preview](./screenshots/card-preview.png)
- [Emotion Capsule](./screenshots/emotion-capsule.png)
- [Capsule Result](./screenshots/emotion-capsule-result.png)
- [Emotion Tags](./screenshots/emotion-tags.png)
- [Emotion Diary](./screenshots/emotion-diary.png)
- [Emotion Assets](./screenshots/emotion-assets.png)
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
