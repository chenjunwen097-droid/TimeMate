# Chat message interactions and capsule sharing

The Couple Conversation supports ordinary text, Emotion Capsules, images, files, stickers, voice messages, and video messages. An Emotion Capsule must originate from a completed voice recording and speech-to-text transcript. The transcript may be edited, but text-only input cannot create or send a capsule. Capsule transcription uses a transcript-only endpoint and does not create a Private Vent reflection.

A sent Emotion Capsule is both an authoritative Couple Conversation message and an immediate Common Memories entry, so both partners see the same delivery and collection behavior.

Messages may quote an earlier message by storing a stable source reference. Only the sender can edit an ordinary text message or recall it for both partners. Recalling clears the live chat content and displays a recalled state, but a previously shared Common Memory copy remains independent: the original text is retained only inside the shared-memory snapshot metadata, and either partner must explicitly remove the memory entry to hide it. Either partner may delete a message from their own conversation view without changing the other partner's view.

Media messages store object-storage keys rather than permanent public URLs. The API returns short-lived signed download URLs when a partner loads the conversation. Common Memories favorites are Couple-level and can be applied to Status Cards, Emotion Capsules, or explicitly saved messages.
