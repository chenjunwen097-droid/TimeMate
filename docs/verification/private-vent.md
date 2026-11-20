# Private Vent Boundary Verification

Date: 2026-11-15

This document records the automated and human checks for the first Private Vent implementation. The authoritative behavior is exercised through the API and mobile suites; the human checklist covers visual flow and persisted ownership that automated tests cannot fully judge.

## Automated coverage

| Boundary | Evidence |
|---|---|
| Private Vent is user-scoped | `PrivateVentSession` has `user_id` and no `couple_id`; privacy tests reject another user's reads and deletes. |
| Private Vent does not notify the Partner | Partner WebSocket remains at `pong` after text analysis, voice transcription, Response Guidance, status creation, Understanding Feedback, and retention cleanup. |
| Private Vent produces ordinary text only after explicit send | Mobile tests keep the draft editable in the Composer, assert no message write during analysis/guidance, and call the ordinary message transport only after Send. |
| Sent copies are independent | A sent edited draft remains readable after private source expiry and deletion. |
| Voice input is transient | The storage object is deleted before transcription is marked successful; retry and cleanup failures remain test-covered. |
| Private data expires after 30 days | Cleanup tests delete the transcript/reflection/drafts at the exact expiry while preserving sent message copies. |
| Response Guidance is private | Only the current Couple's received message can request guidance; non-members and other Couples receive the same non-disclosing 404. |
| Partner Communication Status is bounded | Statuses default to eight hours, support an exact Reply-by time, cannot exceed 24 hours, and disappear without reminder or overdue copy. |
| Understanding Feedback is absent from the reviewed UI | The conversation exposes no feedback choices, sender label, update, or withdrawal action. Legacy API compatibility remains server-side only. |
| Realtime delivery works in web and native clients | Native clients authenticate with an Authorization header; browser clients use a dedicated WebSocket subprotocol and receive committed messages without reopening the conversation. |
| Browser message writes pass CORS preflight | Development CORS allows `Idempotency-Key`; an isolated browser message was stored and rendered as sent. |
| No safety intervention exists | Private Vent source, API responses, OpenAPI paths, and mobile production source contain no safety panel, emergency/hotline service, location selector, grounding exercise, external escalation, or Partner safety alert. |
| No relationship monitoring integration exists | Private Vent has no Couple ownership column, no monitoring tables/routes are present, and Private Vent requests emit no Partner events. |

ADRs verified or intentionally covered by this suite:

- ADR-0001: Private Vent content is not Couple Conversation monitoring input.
- ADR-0005: interpretations remain private to their requester.
- ADR-0008: sent ordinary copies survive private-source deletion.
- ADR-0010: MaMai assistance remains private to one user.
- ADR-0011: Private Vent leaves the assistant boundary only after explicit ordinary-message send.
- ADR-0012 and ADR-0015: Private Vent remains outside relationship monitoring and excludes safety intervention.
- ADR-0013: the implemented UI and provider output are Chinese-only.
- ADR-0014: original voice audio is transient and unavailable after successful transcription.

## Automated commands

```powershell
.\scripts\verify.ps1
```

Latest completed run on 2026-11-15:

- Backend: 72 passed.
- Mobile: 55 passed across 18 suites.
- TypeScript and Expo lint: passed.
- Ruff check and format check: passed.
- Expo web production export: passed.

The script runs:

- Backend pytest suite
- Ruff check and format check
- Mobile Jest suite
- TypeScript check
- Expo lint
- Expo web production export

## Human two-user checklist

1. Register and pair two accounts.
2. Exchange ordinary Couple messages in both directions.
3. Open Private Vent from one account, submit text and then voice, and confirm the Partner UI receives no card, message, notification, read event, or status change.
4. Confirm the original audio is gone after successful transcription.
5. Ask MaMai for Response Guidance from a received message, edit a suggestion, close and reopen it, and confirm the Partner UI is unchanged.
6. Create each Communication Status, verify its exact end time, extend and clear it, then let it expire. Confirm there is no reminder, overdue state, or message.
7. Send an edited draft explicitly and confirm the Partner receives one ordinary text message.
8. Inspect the database:

```sql
SELECT id, user_id, input_mode, created_at, expires_at
FROM private_vent_sessions
ORDER BY created_at DESC;

SELECT user_id, couple_id, kind, created_at, expires_at
FROM partner_communication_statuses;

SELECT message_id, receiver_id, state, updated_at
FROM understanding_feedback;
```

Private Vent rows must be owned by `user_id` only. They must not contain a `couple_id`, safety classification, relationship state, or Partner notification reference.

## Current limitations

- Real phone microphone hardware and dual-device UI behavior require human testing.
- STT and text providers remain deterministic local providers. Production provider credentials and model adapters are not configured.
- The Expo web production export verifies bundling; native store builds and release signing are outside this milestone.
