import type { RealtimeStatus } from '../transport/realtimeClient';

export interface StatusCardDraftLike {
  emotion: string;
  note: string;
  photoUrl: string | null;
}

export type StatusCardPublishOutcome<Card> =
  | { status: 'published'; card: Card }
  | { status: 'local'; card: Card }
  | { status: 'support'; message: string }
  | { status: 'failed'; message: string };

export type StatusCardRemoveOutcome =
  | { status: 'removed' }
  | { status: 'local' }
  | { status: 'failed'; message: string };

export const STATUS_CARD_PUBLISH_FAILED_MESSAGE =
  '状态卡没有发布成功，草稿已保留，请检查网络后重试。';
export const STATUS_CARD_SUPPORT_MESSAGE =
  '这张状态卡没有发布。麦麦可以陪你聊聊，也可以联系可信任的人或当地紧急服务寻求帮助。';
export const STATUS_CARD_REMOVE_FAILED_MESSAGE =
  '状态卡没有撤下成功，已恢复显示，请检查网络后重试。';

export function shouldPollStatusCards(
  liveEnabled: boolean,
  realtimeStatus: RealtimeStatus,
): boolean {
  return liveEnabled && realtimeStatus !== 'connected';
}

export async function publishStatusCardConfirmed<Card>(deps: {
  tier: string;
  draft: StatusCardDraftLike;
  previousCard: Card | null;
  createLocalCard: () => Card;
  setMyCard: (card: Card | null) => void;
  setDraft: (draft: StatusCardDraftLike | null) => void;
  saveGuestDemo?: () => void;
  uploadPhoto?: (photoUrl: string) => Promise<string>;
  postCard?: (photoObjectKey: string | null) => Promise<Record<string, unknown>>;
  mapServerCard?: (row: Record<string, unknown>) => Card | null;
}): Promise<StatusCardPublishOutcome<Card>> {
  const localCard = deps.createLocalCard();
  deps.setMyCard(localCard);

  if (deps.tier !== 'paired' || !deps.postCard || !deps.mapServerCard) {
    if (deps.tier === 'guest') deps.saveGuestDemo?.();
    return { status: 'local', card: localCard };
  }

  try {
    let photoObjectKey: string | null = null;
    if (deps.draft.photoUrl) {
      if (!deps.uploadPhoto) throw new Error('photo upload unavailable');
      photoObjectKey = await deps.uploadPhoto(deps.draft.photoUrl);
      if (!photoObjectKey) throw new Error('photo upload failed');
    }
    const response = await deps.postCard(photoObjectKey);
    if (response?.type === 'support') {
      deps.setMyCard(deps.previousCard);
      deps.setDraft(deps.draft);
      return { status: 'support', message: STATUS_CARD_SUPPORT_MESSAGE };
    }
    const serverCard = deps.mapServerCard(response);
    if (!serverCard) throw new Error('malformed status card response');
    deps.setMyCard(serverCard);
    return { status: 'published', card: serverCard };
  } catch {
    deps.setMyCard(deps.previousCard);
    deps.setDraft(deps.draft);
    return { status: 'failed', message: STATUS_CARD_PUBLISH_FAILED_MESSAGE };
  }
}

export async function removeStatusCardConfirmed<Card>(deps: {
  tier: string;
  previousCard: Card | null;
  setMyCard: (card: Card | null) => void;
  clearGuestDemo?: () => void;
  requestRemove?: () => Promise<unknown>;
}): Promise<StatusCardRemoveOutcome> {
  deps.setMyCard(null);
  if (deps.tier !== 'paired' || !deps.requestRemove) {
    if (deps.tier === 'guest') deps.clearGuestDemo?.();
    return { status: 'local' };
  }
  try {
    await deps.requestRemove();
    return { status: 'removed' };
  } catch {
    deps.setMyCard(deps.previousCard);
    return { status: 'failed', message: STATUS_CARD_REMOVE_FAILED_MESSAGE };
  }
}
