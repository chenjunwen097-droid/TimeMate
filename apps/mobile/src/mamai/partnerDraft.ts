import type { AccessTier } from '../auth/permissions';

/**
 * MaMai draft cards are sentences written in the user's voice for the
 * partner ("我 -> 伴侣(你)"), so selecting one must land in the partner
 * chat composer — never back in the MaMai composer, where sending it
 * would talk to MaMai instead of the partner.
 */
export type MaMaiDraftDestination = 'partner_chat' | 'needs_pairing' | 'unavailable';

export function resolveMaMaiDraftDestination(
  tier: AccessTier,
  hasPartnerDraftHandler: boolean,
): MaMaiDraftDestination {
  if (tier !== 'paired') {
    return 'needs_pairing';
  }
  return hasPartnerDraftHandler ? 'partner_chat' : 'unavailable';
}

export function buildPartnerChatDraftRoute(text: string): string {
  return `/conversation?draft=${encodeURIComponent(text)}`;
}

/**
 * Bring the selected sentence into the partner composer without losing an
 * unsent draft already sitting there: append below it so the user edits
 * one visible text instead of silently losing what they typed.
 */
export function mergePartnerDraft(existing: string, incoming: string): string {
  const current = existing.trim();
  const next = incoming.trim();
  if (!current || current === next) {
    return next;
  }
  if (!next) {
    return existing;
  }
  return `${existing.replace(/\s+$/, '')}\n${next}`;
}
