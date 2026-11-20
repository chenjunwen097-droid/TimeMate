# Sent messages are independent shared copies

Status: Partially superseded by ADR-0018 for explicit sender recall and chat interactions.

Publishing a Status Card or sending an Emotion Capsule creates an immutable Shared Snapshot for the partner and Common Memories. Removing the sender's source asset or deleting the item from the sender's local view does not change the partner's shared copy, and the first release does not offer remote recall for both partners. This avoids promising deletion that cannot be guaranteed after sharing and keeps shared history stable when private source content changes.
