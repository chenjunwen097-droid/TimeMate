# Untrusted partner and multimodal context stays outside the system role

TimeMate must keep `MaMai`'s system instructions and safety boundaries isolated from untrusted `Partner` messages, voice transcripts, image descriptions, `Authorized Conversation` windows, and recent `Couple Conversation` turns. Previously, context builders placed selected partner messages, `Authorized Conversation` excerpts, and bilateral chat context inside `system` messages using raw XML-like delimiters, allowing a crafted `Partner` message, OCR string, or speech transcript to close a tag and compete with `MaMai`'s `SHARED_SAFETY_CONSTITUTION` and role envelopes.

All untrusted partner and multimodal external data must therefore be losslessly escaped for structural control delimiters and downgraded out of `role: "system"` into read-only data blocks inside `user` messages, while `system` retains only `MaMai`'s constitution, role envelope, skill instructions, trusted RAG knowledge cards, and pre-sanitized L1/L2/L3 state. In addition, when `Agent Monitoring Consent` is active for both partners, lazy voice transcription and image captioning must re-run the `Safety Event` gate with fail-closed behavior so multimodal content cannot bypass ADR-0003 safety support.

## Considered Options

- **Keep untrusted data in `system` with delimiter escaping only**: Rejected because `system` carries the highest instruction priority across OpenAI-compatible providers, leaving models vulnerable to semantic instruction overrides even when XML tags are escaped.
- **Aggressively rewrite or strip suspicious sentences from partner text**: Rejected because mutating user or partner conversational quotes distorts real emotional evidence and causes false positives during ordinary arguments.
