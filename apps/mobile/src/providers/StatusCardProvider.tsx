import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { getConfiguredAuthClient } from '../auth/authClient';
import type { EmotionKey } from '../assets/placeholderSpec';
import type { StatusCardDto } from '../contracts/api';
import { createStatusCard } from '../state/statusCard';
import {
  publishStatusCardConfirmed,
  removeStatusCardConfirmed,
  shouldPollStatusCards,
  type StatusCardPublishOutcome,
  type StatusCardRemoveOutcome,
} from '../state/statusCardSync';
import { unixSecondsToIso } from '../transport/contract';
import { useAuth } from './AuthProvider';
import { useGlobalRealtime } from './GlobalRealtimeProvider';

export interface StatusCardDraft {
  emotion: EmotionKey;
  note: string;
  photoUrl: string | null;
}

export interface StatusCardContextValue {
  myCard: StatusCardDto | null;
  partnerCard: StatusCardDto | null;
  draft: StatusCardDraft | null;
  setDraft: (draft: StatusCardDraft | null) => void;
  publishCard: (
    input: StatusCardDraft,
  ) => Promise<StatusCardPublishOutcome<StatusCardDto>>;
  removeMyCard: () => Promise<StatusCardRemoveOutcome>;
  refreshStatusCards: () => Promise<void>;
  /** Re-sign one card's photo URL (signed URLs expire in ~120s). */
  refreshCardPhotoUrl: (cardId: string) => Promise<string | null>;
}

interface MappedStatusCard {
  card: StatusCardDto;
  photoObjectKey: string | null;
}

function mapStatusCardRow(row: Record<string, unknown>): MappedStatusCard | null {
  const id = typeof row.id === 'string' ? row.id : '';
  const authorId = String(row.user_id ?? row.userId ?? '');
  if (!id || !authorId) return null;
  const createdAtRaw = row.created_at ?? row.createdAt;
  const expiresAtRaw = row.expires_at ?? row.expiresAt;
  const createdAt =
    typeof createdAtRaw === 'number'
      ? (unixSecondsToIso(createdAtRaw) ?? new Date().toISOString())
      : typeof createdAtRaw === 'string'
        ? createdAtRaw
        : new Date().toISOString();
  const expiresAt =
    typeof expiresAtRaw === 'number'
      ? (unixSecondsToIso(expiresAtRaw) ?? createdAt)
      : typeof expiresAtRaw === 'string'
        ? expiresAtRaw
        : createdAt;
  const photoKeyRaw = row.photo_object_key ?? row.photoObjectKey;
  const photoObjectKey =
    typeof photoKeyRaw === 'string' && photoKeyRaw.trim().length > 0
      ? photoKeyRaw.trim()
      : null;
  const directPhotoUrlRaw = row.photo_url ?? row.photoUrl;
  const directPhotoUrl =
    typeof directPhotoUrlRaw === 'string' && directPhotoUrlRaw.trim().length > 0
      ? directPhotoUrlRaw.trim()
      : null;
  return {
    card: {
      id,
      authorId,
      emotion: (typeof row.emotion === 'string' ? row.emotion : 'calm') as EmotionKey,
      note: typeof row.note === 'string' ? row.note : '',
      photoUrl: directPhotoUrl,
      createdAt,
      expiresAt,
    },
    photoObjectKey,
  };
}

function guessImageFilename(uri: string): string {
  const ext = (uri.split('?')[0].split('.').pop() ?? 'jpg').toLowerCase();
  const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg';
  return `status.${safeExt}`;
}

const StatusCardContext = createContext<StatusCardContextValue | null>(null);

export interface StatusCardProviderProps {
  children: ReactNode;
}

export function StatusCardProvider({ children }: StatusCardProviderProps) {
  const { user, tier, guestSandbox } = useAuth();
  const { subscribe, status: realtimeStatus } = useGlobalRealtime();
  const [myCard, setMyCard] = useState<StatusCardDto | null>(null);
  const [partnerCard, setPartnerCard] = useState<StatusCardDto | null>(null);
  const [draft, setDraft] = useState<StatusCardDraft | null>(null);
  const photoUrlCacheRef = useRef<Map<string, string>>(new Map());

  const userId = user?.id ?? null;
  const authClient = getConfiguredAuthClient();
  const liveEnabled = Boolean(authClient && tier === 'paired' && userId);
  const prevSessionKeyRef = useRef<string | null>(null);

  const resolveCardPhotoUrl = useCallback(
    async (cardId: string, isOwn?: boolean): Promise<string | null> => {
      if (!liveEnabled || !authClient) return null;
      try {
        const res = await authClient.apiClient.request<{ url?: string }>({
          method: 'POST',
          path: '/api/v1/media/presign',
          body: { status_card_id: cardId },
        });
        const signedUrl = typeof res?.url === 'string' && res.url.trim() ? res.url.trim() : null;
        if (!signedUrl) return null;
        photoUrlCacheRef.current.set(cardId, signedUrl);
        const patch = (prev: StatusCardDto | null) =>
          prev && prev.id === cardId ? { ...prev, photoUrl: signedUrl } : prev;
        // Card ids are unique across the couple; patch both slots when
        // the caller does not know the owner (darkroom thumbnail re-sign).
        if (isOwn === undefined || isOwn) setMyCard(patch);
        if (isOwn === undefined || !isOwn) setPartnerCard(patch);
        return signedUrl;
      } catch {
        // Keep cached/local photo if presign fails transiently.
        return null;
      }
    },
    [liveEnabled, authClient],
  );

  const refreshCardPhotoUrl = useCallback(
    (cardId: string) => resolveCardPhotoUrl(cardId),
    [resolveCardPhotoUrl],
  );

  const applyMappedCard = useCallback(
    (mapped: MappedStatusCard, isOwn: boolean, fallbackUrl?: string | null) => {
      const cached = photoUrlCacheRef.current.get(mapped.card.id) ?? null;
      const nextUrl = mapped.card.photoUrl ?? cached ?? fallbackUrl ?? null;
      if (nextUrl) {
        photoUrlCacheRef.current.set(mapped.card.id, nextUrl);
      }
      const nextCard: StatusCardDto = { ...mapped.card, photoUrl: nextUrl };
      if (isOwn) setMyCard(nextCard);
      else setPartnerCard(nextCard);
      // Fetch presigned URL whenever backend reports a photo_object_key and we don't have a URL yet.
      if (mapped.photoObjectKey && !nextUrl) {
        void resolveCardPhotoUrl(mapped.card.id, isOwn);
      }
    },
    [resolveCardPhotoUrl],
  );

  const refreshStatusCards = useCallback(async () => {
    if (!liveEnabled || !authClient || !userId) return;
    try {
      const rows = await authClient.apiClient.request<Array<Record<string, unknown>>>({
        method: 'GET',
        path: '/api/v1/status-cards',
      });
      if (!Array.isArray(rows)) return;
      let nextMine: MappedStatusCard | null = null;
      let nextPartner: MappedStatusCard | null = null;
      for (const row of rows) {
        const mapped = mapStatusCardRow(row);
        if (!mapped) continue;
        if (mapped.card.authorId === userId) {
          nextMine = mapped;
        } else {
          nextPartner = mapped;
        }
      }
      if (nextMine) applyMappedCard(nextMine, true);
      else setMyCard(null);
      if (nextPartner) applyMappedCard(nextPartner, false);
      else setPartnerCard(null);
    } catch {
      // Keep current snapshot on transient failure.
    }
  }, [liveEnabled, authClient, userId, applyMappedCard]);

  // Clear cards and drafts only when the actual auth identity or pairing mode
  // changes (not when `user` gets a new object reference from refreshRelationship).
  useEffect(() => {
    const sessionKey = `${userId ?? ''}:${liveEnabled ? '1' : '0'}`;
    if (prevSessionKeyRef.current !== sessionKey) {
      prevSessionKeyRef.current = sessionKey;
      photoUrlCacheRef.current.clear();
      setMyCard(null);
      setPartnerCard(null);
      setDraft(null);
    }
    if (liveEnabled) {
      void refreshStatusCards();
    }
  }, [userId, liveEnabled, refreshStatusCards]);

  // Live partner/self status card updates over WS (`#69`).
  useEffect(() => {
    if (!liveEnabled || !userId) return;
    return subscribe((event) => {
      if ((event.type as string) === 'resync') {
        void refreshStatusCards();
        return;
      }
      if (event.type !== 'relationship.state_card') return;
      const payload = event.payload as Record<string, unknown> | null;
      if (!payload) return;
      const ownerId = String(payload.userId ?? payload.user_id ?? '');
      if (payload.removed === true) {
        if (ownerId === userId) setMyCard(null);
        else if (ownerId) setPartnerCard(null);
        return;
      }
      const mapped = mapStatusCardRow(payload);
      if (!mapped) return;
      applyMappedCard(mapped, mapped.card.authorId === userId);
    });
  }, [liveEnabled, userId, subscribe, refreshStatusCards, applyMappedCard]);

  // Foreground + reconnect reconciliation: partner card must not depend
  // solely on WS events that may have been missed while backgrounded.
  useEffect(() => {
    if (!liveEnabled) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') void refreshStatusCards();
    });
    return () => sub.remove();
  }, [liveEnabled, refreshStatusCards]);

  useEffect(() => {
    if (liveEnabled && realtimeStatus === 'connected') {
      void refreshStatusCards();
    }
  }, [liveEnabled, realtimeStatus, refreshStatusCards]);

  // Safety-net poll only while WS is not connected (same cadence as chat).
  useEffect(() => {
    if (!shouldPollStatusCards(liveEnabled, realtimeStatus)) return;
    const timer = setInterval(() => {
      void refreshStatusCards();
    }, 5000);
    return () => clearInterval(timer);
  }, [liveEnabled, realtimeStatus, refreshStatusCards]);

  const publishCard = useCallback(
    async (
      input: StatusCardDraft,
    ): Promise<StatusCardPublishOutcome<StatusCardDto>> => {
      const localPhotoUrl = tier === 'paired' ? input.photoUrl : null;
      const outcome = await publishStatusCardConfirmed<StatusCardDto>({
        tier,
        draft: input,
        previousCard: myCard,
        createLocalCard: () => {
          const card = createStatusCard({
            authorId: user?.id ?? 'guest-sandbox',
            emotion: input.emotion,
            note: input.note,
            photoUrl: localPhotoUrl,
          });
          if (localPhotoUrl) photoUrlCacheRef.current.set(card.id, localPhotoUrl);
          return card;
        },
        setMyCard,
        setDraft: () => setDraft(input),
        saveGuestDemo: () =>
          guestSandbox.setDemoStatusCard({ emotion: input.emotion, note: input.note }),
        uploadPhoto:
          liveEnabled && authClient
            ? async (photoUrl) => {
                const blob = await (await fetch(photoUrl)).blob();
                const presigned = await authClient.apiClient.request<{
                  object_key?: string;
                  url?: string;
                }>({
                  method: 'POST',
                  path: '/api/v1/media/presign',
                  body: {
                    kind: 'image',
                    filename: guessImageFilename(photoUrl),
                    size: blob.size,
                  },
                });
                if (!presigned?.object_key || !presigned?.url) {
                  throw new Error('photo presign failed');
                }
                const put = await fetch(presigned.url, { method: 'PUT', body: blob });
                if (!put.ok) throw new Error('photo upload failed');
                return presigned.object_key;
              }
            : undefined,
        postCard:
          liveEnabled && authClient
            ? (photoObjectKey) =>
                authClient.apiClient.request<Record<string, unknown>>({
                  method: 'POST',
                  path: '/api/v1/status-cards',
                  body: {
                    note: input.note,
                    emotion: input.emotion,
                    ...(photoObjectKey ? { photo_object_key: photoObjectKey } : {}),
                  },
                })
            : undefined,
        mapServerCard: (row) => {
          const mapped = mapStatusCardRow(row);
          if (!mapped) return null;
          const nextUrl = mapped.card.photoUrl ?? localPhotoUrl;
          if (nextUrl) photoUrlCacheRef.current.set(mapped.card.id, nextUrl);
          if (mapped.photoObjectKey && !nextUrl) {
            void resolveCardPhotoUrl(mapped.card.id, true);
          }
          return { ...mapped.card, photoUrl: nextUrl };
        },
      });
      return outcome;
    },
    [user?.id, tier, guestSandbox, liveEnabled, authClient, myCard, resolveCardPhotoUrl],
  );

  const removeMyCard = useCallback(async (): Promise<StatusCardRemoveOutcome> => {
    return removeStatusCardConfirmed<StatusCardDto>({
      tier,
      previousCard: myCard,
      setMyCard,
      clearGuestDemo: () => guestSandbox.clearDemoStatusCard(),
      requestRemove:
        liveEnabled && authClient
          ? () =>
              authClient.apiClient.request({
                method: 'POST',
                path: '/api/v1/status-cards',
                body: { remove: true },
              })
          : undefined,
    });
  }, [tier, guestSandbox, liveEnabled, authClient, myCard]);

  const value = useMemo<StatusCardContextValue>(
    () => ({
      myCard,
      partnerCard,
      draft,
      setDraft,
      publishCard,
      removeMyCard,
      refreshStatusCards,
      refreshCardPhotoUrl,
    }),
    [
      myCard,
      partnerCard,
      draft,
      publishCard,
      removeMyCard,
      refreshStatusCards,
      refreshCardPhotoUrl,
    ],
  );

  return <StatusCardContext.Provider value={value}>{children}</StatusCardContext.Provider>;
}

export function useStatusCards(): StatusCardContextValue {
  const ctx = useContext(StatusCardContext);
  if (!ctx) {
    throw new Error('useStatusCards must be used inside StatusCardProvider');
  }
  return ctx;
}
