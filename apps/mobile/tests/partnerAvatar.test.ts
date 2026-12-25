import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@jest/globals';
import {
  createAuthClient,
  relationshipToCoupleInfo,
  type RelationshipState,
} from '../src/auth/authClient';
import {
  applyPartnerAvatarUrl,
  isAvatarUrlStale,
  AVATAR_URL_REFRESH_AFTER_MS,
} from '../src/auth/avatarResolution';
import { createMemoryTokenStorage, type HttpTransport } from '../src/transport/apiClient';
import type { CoupleInfo } from '../src/contracts/api';

function clientWith(handler: (body: unknown) => { status: number; data: unknown }) {
  const bodies: unknown[] = [];
  const transport: HttpTransport = async (req) => {
    bodies.push(req.body);
    return handler(req.body);
  };
  const client = createAuthClient({
    baseUrl: 'https://api.example.com',
    transport,
    tokenStorage: createMemoryTokenStorage(),
  });
  return { client, bodies };
}

const relationship = (avatarKey: string | null): RelationshipState => ({
  coupleId: 'c1',
  unlinkedAt: null,
  purgeAfterAt: null,
  monitoringConsentAt: null,
  partnerMonitoringConsentAt: null,
  undo: false,
  partner: { id: 'partner-1', nickname: 'TA', avatarKey },
});

const coupleWith = (patch: Partial<CoupleInfo>): CoupleInfo => ({
  id: 'c1',
  partnerId: 'partner-1',
  partnerNickname: 'TA',
  partnerAvatarUrl: null,
  partnerAvatarKey: 'avatar-partner-1/partner-1/image/a.png',
  myMonitoringConsentAt: null,
  partnerMonitoringConsentAt: null,
  cooldown: { status: 'active', unlinkedAt: null, purgeAfterAt: null, initiatedByUserId: null },
  ...patch,
});

test('fetchAvatarUrl with userId requests partner avatar, without stays self', async () => {
  const { client, bodies } = clientWith(() => ({
    status: 200,
    data: { url: 'https://media.example.com/partner' },
  }));
  await expect(client.fetchAvatarUrl('partner-1')).resolves.toBe(
    'https://media.example.com/partner',
  );
  await expect(client.fetchAvatarUrl()).resolves.toBe('https://media.example.com/partner');
  expect(bodies[0]).toEqual({ download_avatar: true, user_id: 'partner-1' });
  expect(bodies[1]).toEqual({ download_avatar: true });
});

test('fetchAvatarUrl 404 (partner has no avatar) resolves null, not throw', async () => {
  const { client } = clientWith(() => ({ status: 404, data: { detail: 'not found' } }));
  await expect(client.fetchAvatarUrl('partner-1')).resolves.toBeNull();
});

test('relationship carries partner avatarKey; url starts unresolved', () => {
  const couple = relationshipToCoupleInfo(relationship('avatar-partner-1/partner-1/image/a.png'));
  expect(couple.partnerAvatarKey).toBe('avatar-partner-1/partner-1/image/a.png');
  expect(couple.partnerAvatarUrl).toBeNull();
});

test('same partner + same avatarKey preserves resolved url; key change clears for re-resolve', () => {
  const previous = coupleWith({ partnerAvatarUrl: 'https://media.example.com/old' });
  const same = relationshipToCoupleInfo(
    relationship('avatar-partner-1/partner-1/image/a.png'),
    previous,
  );
  expect(same.partnerAvatarUrl).toBe('https://media.example.com/old');

  const changed = relationshipToCoupleInfo(
    relationship('avatar-partner-1/partner-1/image/b.png'),
    previous,
  );
  expect(changed.partnerAvatarKey).toBe('avatar-partner-1/partner-1/image/b.png');
  expect(changed.partnerAvatarUrl).toBeNull();

  const removed = relationshipToCoupleInfo(relationship(null), previous);
  expect(removed.partnerAvatarKey).toBeNull();
  expect(removed.partnerAvatarUrl).toBeNull();
});

test('applyPartnerAvatarUrl writes only for matching partner and key; unbound writes nothing', () => {
  const couple = coupleWith({});
  const applied = applyPartnerAvatarUrl(
    couple,
    'partner-1',
    'avatar-partner-1/partner-1/image/a.png',
    'https://media.example.com/p',
  );
  expect(applied?.partnerAvatarUrl).toBe('https://media.example.com/p');

  // Stale resolution for a previous partner/key must not串号.
  expect(
    applyPartnerAvatarUrl(couple, 'partner-2', 'avatar-partner-1/partner-1/image/a.png', 'x'),
  ).toBe(couple);
  expect(applyPartnerAvatarUrl(couple, 'partner-1', 'other-key', 'x')).toBe(couple);
  // Unbound / signed out: couple is null, nothing to write into.
  expect(applyPartnerAvatarUrl(null, 'partner-1', 'k', 'x')).toBeNull();
});

test('avatar url is stale after refresh threshold (presigned TTL 120s)', () => {
  const resolvedAt = 1_000_000;
  expect(isAvatarUrlStale(resolvedAt, resolvedAt + AVATAR_URL_REFRESH_AFTER_MS - 1)).toBe(false);
  expect(isAvatarUrlStale(resolvedAt, resolvedAt + AVATAR_URL_REFRESH_AFTER_MS)).toBe(true);
  expect(isAvatarUrlStale(null, resolvedAt)).toBe(true);
});

test('messages tab renders partner avatar image, letter only as fallback', () => {
  // Regression: PR #9 resolved partnerAvatarUrl into couple state, but the
  // messages tab partner badge hardcoded the nickname initial and never
  // read partnerAvatarUrl, so both phones kept showing the first letter.
  const src = readFileSync(join(__dirname, '..', 'app/(tabs)/messages.tsx'), 'utf8');
  expect(src).toContain('couple.partnerAvatarUrl');
  expect(src).toMatch(/partnerAvatarUrl \? \(/);
  expect(src).toContain('partnerLetter');
});

test('same-class audit: home, conversation, room and profile render avatar images', () => {
  const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
  expect(read('app/(tabs)/index.tsx')).toContain('partnerAvatarUrl');
  expect(read('app/conversation.tsx')).toContain('couple.partnerAvatarUrl');
  expect(read('app/room.tsx')).toContain('partnerAvatarUrl');
  expect(read('app/(tabs)/profile.tsx')).toContain('user.avatarUrl');
});
