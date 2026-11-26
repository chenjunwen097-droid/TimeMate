# TimeMate

TimeMate is a private emotional companion for two partners in a long-distance relationship. It helps them express, preserve, and understand emotional experiences while keeping intentional human communication authoritative.

## Relationship

**Couple**:
The two paired users who form the relationship context for shared messages and agent-assisted communication.
_Avoid_: Account pair, relationship account

**Couple Invitation**:
A single-use six-digit invitation that lets one invited user confirm a new Couple within 24 hours of creation.
_Avoid_: Relationship link, partner search

**Partner**:
The other member of a Couple.
_Avoid_: Target user, contact

**Agent Monitoring Consent**:
Each partner's affirmative permission for TimeMate to analyze the shared conversation; monitoring requires both permissions and ends when either is withdrawn.
_Avoid_: Binding acceptance, default consent

**Couple Conversation**:
The one-to-one, time-ordered exchange of shared messages between partners.
_Avoid_: Chat history, message feed

**MaMai (麦麦)**:
The user-facing relationship assistant that offers private conversation, communication guidance, and system relationship updates to one user without speaking as the Partner.
_Avoid_: AI partner, shared assistant, therapist

**Private Vent**:
A private MaMai-assisted reflection in which one user expresses emotion through text or voice and receives an analysis of surface emotion, triggering event, possible need, and desired response; it does not provide a dedicated safety intervention.
_Avoid_: Shared confession, emotion card, partner notification

**Private Vent Voice Input**:
A transient original recording used only to produce a Private Vent transcript; it is not saved as an Emotion Asset.
_Avoid_: Saved voice note, shared audio

**Private Vent Transcript**:
The private text produced from a Private Vent Voice Input, retained with its reflection in the user's MaMai space for a bounded period unless the user deletes it sooner.
_Avoid_: Couple message, shared transcript

**Expression Draft**:
An editable ordinary text option produced during Private Vent, which becomes a Couple Conversation message only after the user moves it into the composer and explicitly sends it.
_Avoid_: Automatic reply, AI message, shared card

**Assistant Conversation**:
The private time-ordered conversation between one user and MaMai, including user questions, explicitly selected Couple Conversation context, and relationship system cards.
_Avoid_: Couple Conversation, shared reminder list

**Authorized Conversation**:
A Couple Conversation that is monitored only while both members have enabled monitoring.
_Avoid_: Chat history, monitored data, imported chat

**Effective Two-Way Round**:
One turn from each partner in an Authorized Conversation after consecutive messages from the same partner have been collapsed into one turn; five rounds accumulated within seven days trigger an evaluation.
_Avoid_: Message pair, response

**Relationship Evaluation**:
A point-in-time assessment of the communication health and conflict risk observed across five Effective Two-Way Rounds in an Authorized Conversation; a completed evaluation consumes those rounds.
_Avoid_: Love score, intimacy score, psychological diagnosis

**Relationship State**:
A user-facing classification of communication as normal, warning, conflict, or high risk that becomes available only after a completed Relationship Evaluation. It never measures love, intimacy, or the worth of the Couple.
_Avoid_: Relationship score, intimacy score, love grade

**Relationship State Card**:
A MaMai-generated system notification that presents a Relationship State and basic evidence availability without appearing as a message from the Partner.
_Avoid_: Partner message, intimacy report

**Analyzable Contribution**:
A message in an Authorized Conversation that contains user-authored text, a transcript, or a text-bearing Status Card, Emotion Capsule, or media caption.
_Avoid_: Attachment-only message, system event

**Substantive Contribution**:
An Analyzable Contribution that expresses a concrete event, emotion, need, or request; generic acknowledgements are not substantive.
_Avoid_: Short message, filler text

**Safety Event**:
Authorized conversation content that indicates self-harm, suicide, violence, abuse, or another immediate personal-safety concern.
_Avoid_: High-risk score, negative emotion

**Conflict Analysis**:
An interpretation of both partners' emotional expressions, positions, needs, and possible misunderstandings that is created only from sufficient evidence and is private to its requester until explicitly shared.
_Avoid_: Shared verdict, psychological diagnosis

**Agent Recommendation**:
A user-editable suggestion for transparent communication expressed through observations, feelings, requests, or open questions rather than claims about the partner's hidden intent.
_Avoid_: Script, psychological diagnosis, manipulation tactic

**Response Guidance**:
Private empathy, listening, or action suggestions that MaMai offers after a user selects a received partner message for help responding.
_Avoid_: Automatic reply, partner-visible assistant, shared script

**Bilateral Relay**:
A gentle-communication mode that a user can enter either solo or by inviting the Partner; either participant drafts text or voice for MaMai to rephrase or coach from the sender's own perspective, while pre-send drafts and suggestions remain private until explicitly confirmed and sent as ordinary Couple Conversation messages without any relay badge.
_Avoid_: Automatic relay, AI reply, shared draft, partner response, MaMai relay badge

**Vocal Emotion Signal**:
An implicit acoustic emotion cue inferred from a user's voice input that informs MaMai's private empathy, communication coaching, or authorized relationship memory without being surfaced directly to the user as an emotion verdict or diagnostic label.
_Avoid_: Emotion score, diagnostic label, visible mood tag

**Partner Communication Status**:
A time-bounded statement one partner chooses to share about whether they can talk now, need space, cannot reply temporarily, or expect to reply by a stated time.
_Avoid_: Presence indicator, read receipt, relationship score

**Understanding Feedback**:
An optional, non-scored per-message statement that says the receiver understood it, still needs clarification, or needs more time; the sender sees only the receiver's latest state, without a separate notification or history.
_Avoid_: Comprehension score, communication test, relationship grade

**Couple Unlinking**:
The immediate end of a Couple after either partner confirms it; shared conversation and analysis access stop at once, and shared data enters a 30-day recovery period before deletion.
_Avoid_: Pause, temporary disconnect

## Emotional Content

**Status Card**:
One user's temporary shared state, composed from a mood, an optional photo, a note, and a fixed theme; it is visible to both partners, expires 48 hours after publication, and is archived to Common Memories when published.
_Avoid_: Emotion card, permanent profile, partner message

**Shared Snapshot**:
An immutable copy of published Status Card or sent Emotion Capsule content that remains viewable independently of the sender's source media.
_Avoid_: Source reference, revocable attachment

**Emotion Capsule**:
An editable text expression generated only after the user records a voice input and it is transcribed; the transcript may be edited, but a text-only capsule cannot be generated or sent, and original audio is disclosed separately.
_Avoid_: Voice message, generated image, AI confession

**Emotion Capsule Draft**:
A post-transcription expression that remains outside the user's saved content until the user explicitly saves or sends it.
_Avoid_: Saved capsule, automatic message

**Emotion Tag**:
A short, reusable label that identifies a user's current emotional state; a record has one primary tag and may have up to three supporting tags.
_Avoid_: Mood category, status

**Custom Emotion Tag**:
A private tag created by one user, limited to twelve characters and separate from the shared system tag vocabulary.
_Avoid_: Partner-visible label, system tag override

**Diary**:
A private record with one editable entry per date, containing a user's thoughts, feelings, and explicitly associated media.
_Avoid_: Public journal, shared diary

**Common Memories**:
A shared chronological collection of published Status Cards, sent Emotion Capsules, and explicitly saved Couple Conversation messages; both partners can view it, either partner may remove a memory entry, and removal never deletes the original source.
_Avoid_: Shared diary, private Vent archive, private media library

## Scope

**Explore**:
The top-level catalogue of shared experiences for a Couple; the current release contains Immersive Room, Story Game, Relationship Sandbox, and Common Memories only.
_Avoid_: Social feed, public discovery, recommendation feed

**Immersive Room**:
A shared spatial sanctuary for a Couple that presents shared emotional artifacts, private personal entry points, ambient atmosphere, and lightweight co-presence, separate from `Relationship Sandbox`.
_Avoid_: Virtual home, 3D metaverse, decoration game, Relationship Sandbox

**Film Roll**:
A curated strip of shared photo moments sourced from `Common Memories`, `Status Cards`, or partner-added photos that can be pulled out frame-by-frame, held to warm light to reveal positives, and developed inside the `Immersive Room`.
_Avoid_: Photo gallery, camera roll, full memory timeline

**Darkroom Photo Wall**:
The shared hanging photo display inside an `Immersive Room` where developed prints from a `Film Roll` are clipped up and flipped to view their date, mood, and note.
_Avoid_: Status feed, social wall, Common Memories list

**Warm Lamp Resonance**:
A wordless co-presence gesture in the `Immersive Room` where tapping the desk lamp ripples warm light to a co-present partner or leaves a lingering glow for their next visit.
_Avoid_: Poke, read receipt, online status ping

**Relationship Sandbox**:
An entry-only area reachable from Home and Explore that previews a future shared interaction space without supporting sandbox scenes, prop placement, synchronization, or saved works.
_Avoid_: Completed sandbox, 3D sandbox
