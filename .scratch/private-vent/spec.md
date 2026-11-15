# Private Vent

Status: needs-info

## Private Reflection

Private Vent is a MaMai capability, not a shared message type. The user enters it from the Couple Conversation `+` menu or by selecting one or more messages and choosing to ask MaMai. Ordinary entry starts without Couple Conversation context; selected messages are included only by that explicit action. Opening Private Vent creates no Couple message and sends no partner notification.

The user expresses privately through text or voice. MaMai analyzes four dimensions: surface emotion, triggering event, possible need, and desired response. The raw input, full analysis, and unselected drafts remain visible only to the user.

## Voice Data

An original Private Vent Voice Input exists only for the time needed to complete transcription. It is deleted after successful transcription and never enters the Emotion Asset Library. If transcription fails, the recording may be retained only for the bounded retry needed to complete that same analysis.

The Private Vent Transcript, four-part reflection, and unselected drafts remain in the user's private MaMai space for 30 days by default and are then deleted automatically. The user may delete them sooner. They do not enter the Emotion Asset Library automatically.

## Sharing Ordinary Text

MaMai offers three editable Expression Drafts: express only the emotion, express the underlying need with minimal event detail, or share the original content as text or a transcript. The user may edit any draft, places it in the Couple Conversation composer, and explicitly sends it. The resulting partner-facing message is ordinary text with no MaMai label in its body.

The initial release does not attach the source voice recording. A future version may offer that as a separate user choice.

A transcript or other source content sent to the partner becomes an independent Couple Conversation message and remains after its private source copy expires or is deleted.

## Responding To A Partner

From the long-press menu on a received partner message, the user may privately ask MaMai for Response Guidance. MaMai offers empathy, listening, and action options; the user may adopt, edit, or replace them. A private check may identify whether the draft addresses emotion, separates facts from guesses, and offers a next step. The user explicitly sends the final ordinary text, and the call does not notify the partner.

## Communication Status

The Couple Conversation exposes four optional Partner Communication Statuses: available to chat, needs time to cool down, temporarily unavailable to reply, and will reply by a stated time. Each status shows its exact end time and expires after eight hours by default; the user may end it sooner or extend it to no more than 24 hours from selection. For a reply-by status, the user must choose the stated time, the status ends at that time, and the chosen time must be within 24 hours.

An expected reply time appears only inside the conversation. A status creates no calendar reminder, overdue prompt, or automatic escalation, and expiration never means that the partner broke a promise.

## Understanding Feedback

From a received message's long-press menu, the receiver can choose that they understood, need clarification, or need more time. Understanding Feedback is non-scored and cannot automatically change Relationship State or create an urgency prompt.

The sender sees only a lightweight label for the receiver's latest state attached to that message. Understanding Feedback creates no separate notification, completion measure, feedback history, or overdue prompt. The receiver may update or withdraw the state, and the sender sees the latest state when they next open the conversation. The sender can respond through ordinary conversation; no special response task is created.

## Private Safety Support

When Private Vent content clearly indicates that the user or another person may be in immediate danger, a dedicated safety panel appears inside the private space. It offers user-initiated actions to call a verified emergency number for the selected location, view and call a verified location-appropriate crisis-support line, contact a previously designated safety contact when one is available, or use a short grounding exercise. The user may also continue speaking with MaMai privately.

Private Safety Support never calls or messages anyone automatically and never contacts the partner or emergency services without the user's action. It does not create an Expression Draft or a pending partner message. When the current location is unknown, it shows an operating-system emergency-call entry and a location-selection action instead of guessing a hotline number.

## Language And Monitoring Boundary

The initial release supports Chinese only. The later localized product may add language detection, translation, original-and-translation comparison, semantic checks, cultural context, slang explanation, and receiver-language Response Guidance.

Private Vent stays outside Authorized Conversation monitoring. It cannot trigger a Relationship Evaluation, Relationship State Card, or partner notification. Private Safety Support likewise remains non-diagnostic and inside the user's private space.

## Open Questions

- How does a user designate, verify, change, and remove a safety contact?
