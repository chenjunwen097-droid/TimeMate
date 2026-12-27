import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { createRoot, type Root } from 'test-renderer';
import { GuardReviewProvider, useGuardReview, type GuardReviewContextValue } from '../src/providers/GuardReviewProvider';

type Event = { type: string; payload: Record<string, string> };
let mockReceive: (event: Event) => void;
const mockSubscribe = (listener: typeof mockReceive) => {
  mockReceive = listener;
  return () => {};
};
let mockRequest: ((options: unknown) => Promise<unknown>) | undefined;
jest.mock('../src/auth/authClient', () => ({
  getConfiguredAuthClient: () => mockRequest ? { apiClient: { request: mockRequest } } : null,
}));
jest.mock('../src/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'me' }, tier: 'paired' }),
}));
jest.mock('../src/providers/CoupleProvider', () => ({
  useCouple: () => ({
    isPaired: true,
    couple: { id: 'pair', myMonitoringConsentAt: 'yes', partnerMonitoringConsentAt: 'yes' },
  }),
}));
let mockCards: { id: string; invitationAccepted: boolean }[] = [];
const mockAccept = jest.fn<(id: string) => Promise<boolean>>();
jest.mock('../src/providers/PartnerChatProvider', () => ({
  usePartnerChat: () => ({ messages: mockCards, partnerName: '安', partnerId: 'partner', acceptBilateralInvitation: mockAccept }),
}));
jest.mock('../src/providers/GlobalRealtimeProvider', () => ({
  useGlobalRealtime: () => ({ subscribe: mockSubscribe }),
}));

let root: Root;
let review: GuardReviewContextValue;
function ReadState() {
  review = useGuardReview();
  return null;
}
beforeEach(async () => {
  mockCards = [];
  root = createRoot();
  await act(async () => root.render(<GuardReviewProvider><ReadState /></GuardReviewProvider>));
});
afterEach(async () => { await act(async () => root.unmount()); });

async function broadcast(type: string, payload: Record<string, string>) {
  await act(async () => mockReceive({ type, payload }));
}

test('a partner invite survives our own echoes and unrelated updates until its owner revokes it', async () => {
  await broadcast('review.share_invited', { reviewId: 'other', userId: 'partner' });
  expect(review.pendingShareInviteId).toBe('other');
  await broadcast('review.share_invited', { review_id: 'mine', user_id: 'me' });
  expect(review.pendingShareInviteId).toBe('other');
  await broadcast('review.share_accepted', { reviewId: 'mine' });
  expect(review.pendingShareInviteId).toBe('other');
  await broadcast('review.visibility_changed', { review_id: 'other', visibility: 'private' });
  expect(review.pendingShareInviteId).toBeNull();
});

test('communication invitations never claim that either partner has entered', async () => {
  await broadcast('bilateral.invite', { invitationId: 'i', userId: 'me' });
  expect(review.overlayState.activePrompt).toBeNull();
  await broadcast('bilateral.invite', { invitation_id: 'j', user_id: 'partner' });
  expect(review.overlayState.activePrompt?.headline).toContain('安 邀请');
  expect(review.overlayState.activePrompt?.headline).not.toContain('已进入');
});

test('joining requires acceptance of the displayed invite, with no entry on failure', async () => {
  await broadcast('bilateral.invite', { invitation_id: 'incoming', user_id: 'partner' });
  mockAccept.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  let joined: boolean | undefined;
  await act(async () => { joined = await review.enterMediationFromOverlay(); });
  expect(joined).toBe(false);
  expect(review.overlayState.activePrompt).not.toBeNull();
  expect(mockAccept).toHaveBeenCalledWith('incoming');
  await act(async () => { joined = await review.enterMediationFromOverlay(); });
  expect(joined).toBe(true);
  expect(review.overlayState.activePrompt).toBeNull();
});

test('a chat acceptance only clears the floating prompt for that invitation', async () => {
  await broadcast('bilateral.invite', { invitation_id: 'live', user_id: 'partner' });
  const acceptInChat = async (id: string) => {
    mockCards = [{ id: 'local-invite-' + id, invitationAccepted: true }];
    await act(async () => root.render(<GuardReviewProvider><ReadState /></GuardReviewProvider>));
  };
  await acceptInChat('earlier');
  expect(review.overlayState.activePrompt?.invitationId).toBe('live');
  await acceptInChat('live');
  expect(review.overlayState.activePrompt).toBeNull();
});

test('the overlay can await its own POST even if its acceptance event arrives first', async () => {
  await broadcast('bilateral.invite', { invitation_id: 'live', user_id: 'partner' });
  let finish!: (confirmed: boolean) => void;
  mockAccept.mockImplementationOnce(() => new Promise<boolean>(resolve => { finish = resolve; }));
  let join!: Promise<boolean>;
  await act(async () => { join = review.enterMediationFromOverlay(); });
  mockCards = [{ id: 'local-invite-live', invitationAccepted: true }];
  await act(async () => root.render(<GuardReviewProvider><ReadState /></GuardReviewProvider>));
  await act(async () => { finish(true); expect(await join).toBe(true); });
  expect(review.overlayState.activePrompt).toBeNull();
});
