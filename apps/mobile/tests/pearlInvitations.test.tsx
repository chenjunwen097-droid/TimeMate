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
jest.mock('../src/auth/authClient', () => ({ getConfiguredAuthClient: () => null }));
jest.mock('../src/providers/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'me' }, tier: 'paired' }),
}));
jest.mock('../src/providers/CoupleProvider', () => ({
  useCouple: () => ({
    isPaired: true,
    couple: { id: 'pair', myMonitoringConsentAt: 'yes', partnerMonitoringConsentAt: 'yes' },
  }),
}));
jest.mock('../src/providers/PartnerChatProvider', () => ({ usePartnerChat: () => ({ partnerName: '安' }) }));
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
