# TimeMate Agent Guide

Use `spec.md`, `GLOSSARY.md`, and relevant ADRs in `docs/adr/0001`–`0005` as the baseline. For API work, read `apps/api/README.md`.

## Workflow

- One issue, branch, and PR per change. Branch from private `master` using `feat/fe-*`, `feat/be-*`, or `prototype/*`. Prefer separate worktrees for concurrent frontend work.
- Use `gh` on `chenjunwen097-droid/TimeMate`. Before starting a GitHub ticket, verify all `Blocked by` dependencies are closed, then comment to claim it. For ticket, triage, and domain work, see `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md`, and `docs/agents/domain.md` respectively.
- Per-step approval: pushing a branch, merging to `master`, connecting to or writing on the production server, deploying, and building an APK each require Williams' explicit approval for that step. One approval does not cover the next step, and exclusions he attaches (such as local-only, no merge, or no deploy) are part of the permission.
- Public Release uploads, file or repo deletion, and visibility changes likewise require explicit authorization. Keep public Glowby frozen and pending handoff decisions on hold.
- Reproduce bugs with a failing test or check before editing. Fix only the affected area. Give test counts and label visual evidence as Web, render, emulator, or physical device.
- Use explicit paths with `git add`. Keep `.env*`, credentials, and `.jks` keys out of logs and commits.
- Batch independent read-only checks and verification runs; reuse green results unless relevant code or configuration changed.

## Automatic skill selection

Infer the task from the user's description and the affected behavior. Read and apply the smallest matching set of skills without asking Williams to name them. Combine rows when risks overlap. Handle simple explanations and copy edits directly. A review request authorizes review only. Skill instructions never grant release or production access.

- Clarify unresolved product choices with `grilling`. For bugs use `diagnosing-bugs`, then `tdd` for the fix. For new behavior use `tdd` against agreed requirements.
- For a PR or substantive code review use `agent-skills:code-review-and-quality`. Add `mattpocock-skills:code-review` for issue/spec and standards comparison when a baseline and spec exist. Include relevant local changes and exclude unrelated untracked material.
- For reviews of user-facing behavior, data handling or release readiness, and before declaring such changes complete, use `timemate-production-review`. For missing results, lost drafts, silent errors, retries or fallback behavior also use `timemate-silent-failure`.
- For privacy, permissions or identity boundaries use `agent-skills:security-and-hardening` for defensive design. For metrics, crashes, Trace or alerts use `agent-skills:observability-and-instrumentation`. Combine both when telemetry touches personal data.
- For mobile lag, memory, startup or animation performance use `react-native-best-practices`. For API contract changes use `agent-skills:api-and-interface-design`. For CI changes use `agent-skills:ci-cd-and-automation`. For release readiness use `agent-skills:shipping-and-launch` to plan rollout, rollback and verification; release actions still need Williams' per-step approval.
- When Williams asks for a handoff document, summarize the current branch, changes, verification, pending decisions, and next steps in a local Markdown file. Link existing artifacts and omit sensitive contents. Use the handoff skill if Williams explicitly selects it.

If a skill is unavailable, check the matching project guide under `.agents/skills/<name>/SKILL.md`, then use the relevant project rules and disclose any uncovered checks. In plain Chinese, lead with user impact, what was verified and any decision needed. Give a recommendation and a way to check it without reading code.

## Ownership

- Frontend and 3D `apps/mobile/`: `@chenjunwen097-droid` (Primary Agent and Muse).
- Backend, infrastructure, and AI `apps/api/` and `infra/`: `@EXUGEM`.
- Both owners review `spec.md`, `GLOSSARY.md`, and `docs/adr/` under `.github/CODEOWNERS`.

## Engineering requirements (spec §6)

- **Surface and overlays.** Avoid `flex: 1` on Surface L2/L3 inner wrappers without explicit parent height. Keep `overflow: 'hidden'` off the outer shadow `View`. Give drawers and sheets over content opaque or near-opaque theme backgrounds.
- **Composer.** Use Android `softwareKeyboardLayoutMode: "resize"` plus `react-native-keyboard-controller` (`imeHeight` / `imeProgress`) in `apps/mobile/src/state/composer.ts`. Avoid stacked `KeyboardAvoidingView`s and manual `paddingBottom`.
- **Mediation (ADR-0002).** Keep `/mediation` on the partner chat stream with identical rich-media bubbles for images, audio, stickers, and capsules. Hide typing and polishing from the partner.
- **3D (ADR-0004).** Preserve UVs. Skip UV stripping and Smart UV Project. Use `@gltf-transform/cli simplify`, 1024×1024 WebP, and 2400K low-ambient lighting. Avoid global ceiling fill and opaque plastic lampshades. Cap GLB file size at ≤ 20 MiB (15 MB+ allowed to preserve fidelity; matches runtime `MAX_GLB_BYTES`), textures at ≤ 200 MiB (texture VRAM is separate from GLB file size), and the photo wall at 30 slots.
- **Privacy (ADR-0003, ADR-0005).** Strip body, transcript, and audio URL server-side for unsealed or undelivered scheduled capsules. Keep them out of the UI and MaMai context. Keep safety events (self-harm or violence) in the triggering user's MaMai session, with no partner notification, memory write, or conflict overlay. Never expose vocal emotion tags to the partner or output numeric relationship scores or percentages.
- **Results.** Surface failures and retain drafts. Require server confirmation for shared writes. To reproduce a false success, make the write fail and check the UI and server state. For bilateral flows, check what the partner actually sees. Report AI failures without template fallback.

## Verification

- Mobile in `apps/mobile/`: `npm run typecheck` and `npm test`. Use `TZ=Asia/Shanghai` for date/time tests.
- API in `apps/api/`: `python -m unittest discover -s tests -v`.
