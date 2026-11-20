# Status Card Verification

## Scope

Status Cards are temporary shared states. Each publication is stored as an immutable snapshot; the newest unexpired snapshot is active for its owner, while all non-removed snapshots are available to Common Memories.

## Automated Checks

| Behavior | Verification |
| --- | --- |
| Publish from one partner | The paired partner receives the same active card and archived snapshot. |
| Replace a card | The newest card becomes active and the previous card remains in history. |
| Expire a card | The active partner card disappears while its memory snapshot remains. |
| Cross-couple isolation | A different Couple cannot see the card. |
| Remove a memory copy | Either partner can remove the snapshot without deleting the active source card. |
| Mobile transport | Load, publish, and memory removal use authenticated `/api/v1/status-cards` endpoints. |
| Mobile synchronization | The prototype provider loads shared cards and refreshes every five seconds. |

## Local Integration Evidence

A fresh two-account Couple was paired against the running local API:

- The publishing account received `201`.
- The partner account read the same Status Card ID, owner, note, and 48-hour expiry.
- The partner account saw one Common Memories snapshot.
- After the partner removed the snapshot, the active card remained and the memory count became zero.

## Database

The local PostgreSQL database was advanced through:

- `0008_status_cards`
- `0009_status_memory_removal`
