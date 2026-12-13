import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type {
  CommonMemoryTransport,
  SharedCommonMemory,
} from '@/commonMemories/types';
import type { PrivateReflection } from '@/privateVent/types';
import type {
  SharedStatusCard,
  SharedStatusCardCollection,
  SharedStatusCardTransport,
} from '@/statusCards/types';

import {
  initialCommonMemories,
  initialMaMaiMessages,
  initialMessages,
  initialMyStatusCard,
  initialPartnerStatusCard,
} from './fixtures';
import type {
  CapsuleVoiceAudio,
  ChatMessage,
  EmotionKey,
  MaMaiMessage,
  MemoryEntry,
  StatusCard,
} from './types';
import { createPoller } from '@/utils/polling';
import { preserveStableSignedUrl } from '@/utils/stableSignedUrl';

interface PrototypeContextValue {
  selectedEmotion: EmotionKey;
  setSelectedEmotion: (emotion: EmotionKey) => void;
  cardNote: string;
  setCardNote: (note: string) => void;
  statusPhotoSelected: boolean;
  setStatusPhotoSelected: (selected: boolean) => void;
  statusPhotoUri: string | null;
  setStatusPhotoUri: (uri: string | null) => void;
  statusPhotoObjectKey: string | null;
  setStatusPhotoObjectKey: (key: string | null) => void;
  currentStatusCard: StatusCard | null;
  partnerStatusCard: StatusCard | null;
  publishStatusCard: () => Promise<void>;
  cancelStatusCard: () => Promise<void>;
  statusSyncState: 'fixture' | 'loading' | 'ready' | 'error';
  statusSyncError: string | null;
  commonMemories: MemoryEntry[];
  commonMemorySyncState: 'fixture' | 'loading' | 'ready' | 'error';
  refreshCommonMemories: () => Promise<void>;
  toggleMemoryFavorite: (entry: MemoryEntry) => Promise<void>;
  updateCapsuleState: (
    entry: MemoryEntry,
    state: { opened?: boolean; archived?: boolean },
  ) => Promise<MemoryEntry | null>;
  removeMemory: (entry: MemoryEntry) => Promise<void>;
  mamaiMessages: MaMaiMessage[];
  sendMaMaiMessage: (text: string) => void;
  mamaiUnread: boolean;
  markMaMaiRead: () => void;
  capsuleInput: string;
  setCapsuleInput: (value: string) => void;
  capsuleVoiceReady: boolean;
  capsuleVoiceDurationMs: number | null;
  capsuleVoiceAudio: CapsuleVoiceAudio | null;
  setCapsuleVoiceTranscript: (
    value: string,
    durationMs: number,
    audio?: CapsuleVoiceAudio | null,
  ) => void;
  capsuleResult: string;
  setCapsuleResult: (value: string) => void;
  capsuleSent: boolean;
  sendCapsule: () => Promise<void>;
  messages: ChatMessage[];
  composerDraft: string;
  setComposerDraft: (value: string) => void;
  sendComposerDraft: () => void;
  privateInput: string;
  setPrivateInput: (value: string) => void;
  voiceReflection: PrivateReflection | null;
  setVoiceReflection: (reflection: PrivateReflection | null) => void;
  transferDraft: (draft: string) => void;
  guidanceDraft: string;
  setGuidanceDraft: (value: string) => void;
  primaryTags: string[];
  togglePrimaryTag: (tag: string) => void;
  supportingTags: string[];
  toggleSupportingTag: (tag: string) => void;
  customTag: string;
  setCustomTag: (value: string) => void;
  diaryText: string;
  setDiaryText: (value: string) => void;
  diarySaved: boolean;
  saveDiary: () => void;
}

const PrototypeContext = createContext<PrototypeContextValue | null>(null);

const STATUS_REFRESH_MS = 5_000;

function formatPublishedAt(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatMemoryDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatExpiresAt(value: string): string {
  const remainingHours = Math.max(
    0,
    Math.ceil((new Date(value).getTime() - Date.now()) / 3_600_000),
  );
  if (remainingHours === 0) return '即将下线';
  if (remainingHours >= 48) return '48 小时后';
  return `剩余 ${remainingHours} 小时`;
}

function toStatusCard(
  card: SharedStatusCard,
  ownerId: StatusCard['ownerId'],
): StatusCard {
  return {
    id: card.id,
    ownerId,
    ownerName: card.owner_name,
    ownerAvatarKey: card.owner_avatar_key,
    ownerAvatarUrl: card.owner_avatar_url ?? null,
    emotion: card.emotion,
    note: card.note,
    publishedAt: formatPublishedAt(card.published_at),
    expiresAt: formatExpiresAt(card.expires_at),
    hasPhoto: card.has_photo,
    photoUrl: card.photo_url ?? null,
  };
}

function toStatusMemory(card: SharedStatusCard): MemoryEntry {
  return {
    id: `memory-status-${card.id}`,
    sourceId: card.id,
    kind: 'status',
    title: `${card.owner_name}的状态`,
    body: card.note,
    date: formatPublishedAt(card.published_at),
    createdAt: card.published_at,
    ownerId: card.owner_id,
    ownerName: card.owner_name,
    ownerAvatarKey: card.owner_avatar_key,
    emotion: card.emotion,
    icon: 'cloud-outline',
    tint: 'rgba(221, 161, 94, 0.16)',
    favorite: false,
    hasPhoto: card.has_photo,
    media: card.photo_url ? { url: card.photo_url, emotion: card.emotion } : { emotion: card.emotion },
  };
}

function toCommonMemory(entry: SharedCommonMemory): MemoryEntry {
  const icon =
    entry.kind === 'status'
      ? 'cloud-outline'
      : entry.kind === 'capsule'
        ? 'sparkles-outline'
        : 'chatbubble-ellipses-outline';
  const tint =
    entry.kind === 'status'
      ? '#E7E5FF'
      : entry.kind === 'capsule'
        ? '#FFE5DE'
        : '#DFF1E9';
  const rawEmotion = entry.media?.emotion;
  return {
    id: entry.id,
    sourceId: entry.source_id,
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    date: formatMemoryDate(entry.created_at),
    createdAt: entry.created_at,
    ownerId: entry.owner_id,
    ownerName: entry.owner_name,
    capsuleOpened: entry.capsule_opened ?? false,
    capsuleOpenedAt: entry.capsule_opened_at ?? null,
    capsuleArchived: entry.capsule_archived ?? false,
    ownerAvatarKey: entry.owner_avatar_key,
    emotion: typeof rawEmotion === 'string' ? (rawEmotion as EmotionKey) : undefined,
    icon,
    tint,
    favorite: entry.favorite,
    hasPhoto: entry.has_photo,
    media: entry.media,
  };
}

function statusCardFingerprint(card: SharedStatusCard | null): string {
  if (!card) return 'null';
  return JSON.stringify([
    card.id,
    card.owner_id,
    card.owner_name,
    card.owner_avatar_key,
    Boolean(card.owner_avatar_url),
    card.emotion,
    card.note,
    card.has_photo,
    Boolean(card.photo_url),
    card.published_at,
    card.expires_at,
  ]);
}

function memoriesFingerprint(items: SharedCommonMemory[]): string {
  return JSON.stringify(
    items.map((item) => [
      item.id,
      item.source_id,
      item.kind,
      item.title,
      item.body,
      item.created_at,
      item.owner_id,
      item.owner_name,
      item.favorite,
      item.has_photo,
      item.capsule_opened ?? false,
      item.capsule_opened_at ?? null,
      item.capsule_archived ?? false,
      // B8: full media fingerprint except the rotating signed url, whose
      // churn would otherwise defeat dedup on every poll.
      item.media
        ? Object.fromEntries(
            Object.entries(item.media)
              .filter(([key]) => key !== 'url')
              .sort(([a], [b]) => a.localeCompare(b)),
          )
        : null,
      typeof item.media?.url === 'string' && item.media.url.length > 0,
    ]),
  );
}

export function PrototypeProvider({
  children,
  statusSync,
  memorySync,
  sendCapsuleMessage,
  useFixtureStatusCards = true,
  currentNickname = '晚晚',
  currentUserId,
}: PropsWithChildren<{
  statusSync?: SharedStatusCardTransport;
  memorySync?: CommonMemoryTransport;
  sendCapsuleMessage?: (
    content: string,
    voiceDurationMs: number,
    audio?: CapsuleVoiceAudio | null,
  ) => Promise<void>;
  useFixtureStatusCards?: boolean;
  currentNickname?: string;
  currentUserId?: string | null;
}>) {
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionKey>('missing');
  const [cardNote, setCardNote] = useState(
    useFixtureStatusCards ? '今天有点想你，希望很快一起看一次日落。' : '',
  );
  const [statusPhotoSelected, setStatusPhotoSelected] = useState(false);
  const [statusPhotoUri, setStatusPhotoUri] = useState<string | null>(null);
  const [statusPhotoObjectKey, setStatusPhotoObjectKey] = useState<string | null>(
    null,
  );
  const [currentStatusCard, setCurrentStatusCard] = useState<StatusCard | null>(
    useFixtureStatusCards ? initialMyStatusCard : null,
  );
  const [partnerStatusCard, setPartnerStatusCard] = useState<StatusCard | null>(
    useFixtureStatusCards ? initialPartnerStatusCard : null,
  );
  const [statusSyncState, setStatusSyncState] = useState<
    'fixture' | 'loading' | 'ready' | 'error'
  >(statusSync && !useFixtureStatusCards ? 'loading' : 'fixture');
  const [statusSyncError, setStatusSyncError] = useState<string | null>(null);
  const [commonMemories, setCommonMemories] = useState<MemoryEntry[]>(
    useFixtureStatusCards ? initialCommonMemories : [],
  );
  const [commonMemorySyncState, setCommonMemorySyncState] = useState<
    'fixture' | 'loading' | 'ready' | 'error'
  >(memorySync ? 'loading' : 'fixture');
  const [mamaiMessages, setMaMaiMessages] = useState<MaMaiMessage[]>(
    currentUserId ? [] : initialMaMaiMessages,
  );
  const [mamaiUnread, setMamaiUnread] = useState(true);
  const [capsuleInput, setCapsuleInput] = useState('');
  const [capsuleVoiceReady, setCapsuleVoiceReady] = useState(false);
  const [capsuleVoiceDurationMs, setCapsuleVoiceDurationMs] = useState<number | null>(
    null,
  );
  const [capsuleVoiceAudio, setCapsuleVoiceAudio] = useState<CapsuleVoiceAudio | null>(
    null,
  );
  const [capsuleResult, setCapsuleResult] = useState('');
  const [capsuleSent, setCapsuleSent] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(
    currentUserId ? [] : initialMessages,
  );
  const [composerDraft, setComposerDraft] = useState('');
  const [privateInput, setPrivateInput] = useState('');
  const [voiceReflection, setVoiceReflection] = useState<PrivateReflection | null>(
    null,
  );
  const [guidanceDraft, setGuidanceDraft] = useState('');
  const [primaryTags, setPrimaryTags] = useState<string[]>(['想念']);
  const [supportingTags, setSupportingTags] = useState<string[]>(['疲惫']);
  const [customTag, setCustomTag] = useState('');
  const [diaryText, setDiaryText] = useState(
    currentUserId
      ? ''
      : '今天下班回家的路上，晚霞很像我们一起看过的那一次。想和你分享，也想听你说说今天。',
  );
  const [diarySaved, setDiarySaved] = useState(false);

  const lastMemoriesSigRef = useRef<string | null>(null);
  const lastStatusSigRef = useRef<string | null>(null);

  const applySharedStatusCards = useCallback(
    (collection: SharedStatusCardCollection) => {
      const nextSig = [
        statusCardFingerprint(collection.mine),
        statusCardFingerprint(collection.partner),
        collection.memories.map(statusCardFingerprint).join('|'),
      ].join('::');
      if (lastStatusSigRef.current === nextSig) {
        return;
      }
      lastStatusSigRef.current = nextSig;
      setCurrentStatusCard((previous) => {
        if (collection.mine === null) return null;
        const nextCard = toStatusCard(collection.mine, 'me');
        return {
          ...nextCard,
          ownerAvatarUrl: preserveStableSignedUrl(
            previous?.ownerAvatarUrl,
            nextCard.ownerAvatarUrl,
          ),
          photoUrl: preserveStableSignedUrl(previous?.photoUrl, nextCard.photoUrl),
        };
      });
      setPartnerStatusCard((previous) => {
        if (collection.partner === null) return null;
        const nextCard = toStatusCard(collection.partner, 'partner');
        return {
          ...nextCard,
          ownerAvatarUrl: preserveStableSignedUrl(
            previous?.ownerAvatarUrl,
            nextCard.ownerAvatarUrl,
          ),
          photoUrl: preserveStableSignedUrl(previous?.photoUrl, nextCard.photoUrl),
        };
      });
      if (!memorySync) {
        setCommonMemories((current) =>
          [
            ...collection.memories.map(toStatusMemory),
            ...current.filter(
              (entry) =>
                entry.kind !== 'status' ||
                !collection.memories.some(
                  (card) => `memory-status-${card.id}` === entry.id,
                ),
            ),
          ].sort((first, second) =>
            second.createdAt.localeCompare(first.createdAt),
          ),
        );
      }
      setStatusSyncState('ready');
      setStatusSyncError(null);
    },
    [memorySync],
  );

  const refreshMemoriesInFlightRef = useRef<Promise<void> | null>(null);
  const refreshCommonMemories = useCallback(async () => {
    if (!memorySync) return;
    // I14: concurrent callers share one in-flight load.
    if (refreshMemoriesInFlightRef.current) {
      return refreshMemoriesInFlightRef.current;
    }
    const task = (async () => {
      try {
        const collection = await memorySync.load('all');
        const nextSig = memoriesFingerprint(collection.items);
        if (lastMemoriesSigRef.current !== nextSig) {
          lastMemoriesSigRef.current = nextSig;
          setCommonMemories(collection.items.map(toCommonMemory));
        }
        setCommonMemorySyncState('ready');
      } catch {
        setCommonMemorySyncState('error');
        throw new Error('Common Memories could not be loaded');
      } finally {
        refreshMemoriesInFlightRef.current = null;
      }
    })();
    refreshMemoriesInFlightRef.current = task;
    return task;
  }, [memorySync]);

  useEffect(() => {
    if (!memorySync) return;
    let active = true;
    const refresh = async () => {
      try {
        const collection = await memorySync.load('all');
        if (!active) return;
        const nextSig = memoriesFingerprint(collection.items);
        if (lastMemoriesSigRef.current !== nextSig) {
          lastMemoriesSigRef.current = nextSig;
          setCommonMemories(collection.items.map(toCommonMemory));
        }
        setCommonMemorySyncState((current) =>
          current === 'ready' ? current : 'ready',
        );
      } catch {
        if (active) {
          setCommonMemorySyncState((current) =>
            current === 'error' ? current : 'error',
          );
        }
      }
    };
    const poller = createPoller(refresh, STATUS_REFRESH_MS);
    poller.start();
    return () => {
      active = false;
      poller.stop();
    };
  }, [memorySync]);

  useEffect(() => {
    if (!statusSync) return;

    let active = true;

    const refresh = async (showError: boolean) => {
      try {
        const collection = await statusSync.load();
        if (active) applySharedStatusCards(collection);
      } catch {
        if (!active) return;
        setStatusSyncState('error');
        if (showError) {
          setStatusSyncError('状态卡片暂时没有同步成功，请检查网络后重试。');
        }
      }
    };

    void refresh(true);
    const poller = createPoller(
      () => refresh(false),
      STATUS_REFRESH_MS,
      { runImmediately: false },
    );
    poller.start();
    return () => {
      active = false;
      poller.stop();
    };
  }, [applySharedStatusCards, statusSync]);

  const resetStatusCardDraft = useCallback(() => {
    setSelectedEmotion('missing');
    setCardNote('');
    setStatusPhotoSelected(false);
    setStatusPhotoUri(null);
    setStatusPhotoObjectKey(null);
  }, []);

  const resetCapsuleDraft = useCallback(() => {
    setCapsuleInput('');
    setCapsuleResult('');
    setCapsuleVoiceReady(false);
    setCapsuleVoiceDurationMs(null);
    setCapsuleVoiceAudio(null);
    setCapsuleSent(false);
  }, []);

  const publishStatusCard = useCallback(async () => {
    const noteToPublish = cardNote.trim() || '今天的心情，想让你知道。';
    if (statusSync) {
      setStatusSyncError(null);
      try {
        const published = await statusSync.publish({
          emotion: selectedEmotion,
          note: noteToPublish,
          has_photo: statusPhotoSelected,
          photo_object_key: statusPhotoObjectKey,
        });
        setCurrentStatusCard(toStatusCard(published, 'me'));
        if (!memorySync) {
          setCommonMemories((current) =>
            [toStatusMemory(published), ...current].sort((first, second) =>
              second.createdAt.localeCompare(first.createdAt),
            ),
          );
        }
        resetStatusCardDraft();
        try {
          const collection = await statusSync.load();
          applySharedStatusCards(collection);
          if (memorySync) await refreshCommonMemories();
        } catch {
          // Publish already succeeded; background polling will resync.
        }
        return;
      } catch {
        setStatusSyncState('error');
        setStatusSyncError('状态卡片没有发布成功，请检查网络后重试。');
        throw new Error('Status Card publication failed');
      }
    }

    const now = new Date().toISOString();
    const nextCardId = `status-${Date.now()}`;
    setCommonMemories((current) =>
      [
        {
          id: `memory-status-${nextCardId}`,
          sourceId: nextCardId,
          kind: 'status' as const,
          title: `${currentStatusCard?.ownerName ?? '我'}的状态`,
          body: noteToPublish,
          date: currentStatusCard?.publishedAt ?? '刚刚',
          createdAt: now,
          ownerName: currentStatusCard?.ownerName ?? '我',
          icon: 'cloud-outline',
          tint: 'rgba(221, 161, 94, 0.16)',
          favorite: false,
          hasPhoto: statusPhotoSelected,
          photoUrl: statusPhotoUri,
          media: null,
        },
        ...current,
      ].sort((first, second) =>
        second.createdAt.localeCompare(first.createdAt),
      ),
    );
    setCurrentStatusCard({
      id: nextCardId,
      ownerId: 'me',
      ownerName: currentStatusCard?.ownerName ?? '我',
      ownerAvatarKey: currentStatusCard?.ownerAvatarKey ?? 'lavender',
      emotion: selectedEmotion,
      note: noteToPublish,
      publishedAt: '刚刚',
      expiresAt: '48 小时后',
      hasPhoto: statusPhotoSelected,
      photoUrl: statusPhotoUri,
    });
    resetStatusCardDraft();
  }, [
    applySharedStatusCards,
    cardNote,
    currentStatusCard,
    memorySync,
    refreshCommonMemories,
    resetStatusCardDraft,
    statusPhotoObjectKey,
    statusPhotoUri,
    selectedEmotion,
    statusPhotoSelected,
    statusSync,
  ]);

  const cancelStatusCard = useCallback(async () => {
    if (statusSync?.cancelActive) {
      setStatusSyncError(null);
      try {
        await statusSync.cancelActive();
        setCurrentStatusCard(null);
        try {
          const collection = await statusSync.load();
          applySharedStatusCards(collection);
        } catch {
          // Cancel already succeeded; background polling will resync.
        }
        return;
      } catch {
        setStatusSyncState('error');
        setStatusSyncError('当前状态没有取消成功，请检查网络后重试。');
        throw new Error('Status Card cancellation failed');
      }
    }
    setCurrentStatusCard(null);
  }, [applySharedStatusCards, statusSync]);

  const sendCapsule = useCallback(async () => {
    if (
      !capsuleVoiceReady ||
      capsuleVoiceDurationMs === null ||
      capsuleVoiceDurationMs <= 0 ||
      !capsuleResult.trim()
    ) {
      throw new Error('A recorded voice transcript is required');
    }
    if (sendCapsuleMessage) {
      if (capsuleVoiceAudio) {
        await sendCapsuleMessage(capsuleResult, capsuleVoiceDurationMs, capsuleVoiceAudio);
      } else {
        await sendCapsuleMessage(capsuleResult, capsuleVoiceDurationMs);
      }
      resetCapsuleDraft();
      try {
        await refreshCommonMemories();
      } catch {
        // Capsule send succeeded; background polling will resync Common Memories.
      }
      return;
    }
    setCommonMemories((current) => {
      // I19: guest may send more than one local capsule; never silently drop.
      const localId = `memory-capsule-local-${Date.now()}`;
      return [
        {
          id: localId,
          sourceId: localId,
          kind: 'capsule',
          title: `${currentNickname}的情感胶囊`,
          body: capsuleResult,
          date: '刚刚',
          createdAt: new Date().toISOString(),
          ownerId: currentUserId ?? 'demo-me',
          ownerName: currentNickname,
          icon: 'sparkles-outline',
          tint: '#362622',
          favorite: false,
          hasPhoto: false,
          media: {
            durationSeconds: Math.max(
              1,
              Math.round(capsuleVoiceDurationMs / 1000),
            ),
          },
        },
        ...current,
      ];
    });
    resetCapsuleDraft();
  }, [
    capsuleResult,
    capsuleVoiceAudio,
    currentNickname,
    currentUserId,
    capsuleVoiceDurationMs,
    capsuleVoiceReady,
    refreshCommonMemories,
    resetCapsuleDraft,
    sendCapsuleMessage,
  ]);

  const setCapsuleVoiceTranscript = useCallback(
    (value: string, durationMs: number, audio?: CapsuleVoiceAudio | null) => {
      const trimmed = value.trim();
      setCapsuleInput(value);
      setCapsuleResult(trimmed);
      setCapsuleVoiceReady(trimmed.length > 0 && durationMs > 0);
      setCapsuleVoiceDurationMs(durationMs);
      setCapsuleVoiceAudio(audio ?? null);
      setCapsuleSent(false);
    },
    [],
  );

  const sendComposerDraft = useCallback(() => {
    const text = composerDraft.trim();
    if (!text) return;
    setMessages((current) => [
      ...current,
      {
        id: `m-${Date.now()}`,
        author: 'me',
        text,
        time: '刚刚',
      },
    ]);
    setComposerDraft('');
  }, [composerDraft]);

  const sendMaMaiMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMaMaiMessages((current) => [
      ...current,
      {
        id: `mm-${Date.now()}`,
        author: 'me',
        text: trimmed,
        time: '刚刚',
        createdAt: new Date().toISOString(),
      },
    ]);
    setMamaiUnread(false);
  }, []);

  const markMaMaiRead = useCallback(() => {
    setMamaiUnread(false);
  }, []);

  const toggleMemoryFavorite = useCallback(
    async (entry: MemoryEntry) => {
      const favorite = !entry.favorite;
      if (memorySync) {
        await memorySync.setFavorite(entry.kind, entry.sourceId, favorite);
        await refreshCommonMemories();
        return;
      }
      setCommonMemories((current) =>
        current.map((item) =>
          item.id === entry.id ? { ...item, favorite } : item,
        ),
      );
    },
    [memorySync, refreshCommonMemories],
  );

  const removeMemory = useCallback(
    async (entry: MemoryEntry) => {
      if (memorySync) {
        await memorySync.remove(entry.kind, entry.sourceId);
        await refreshCommonMemories();
        return;
      }
      setCommonMemories((current) =>
        current.filter((item) => item.id !== entry.id),
      );
      if (statusSync && entry.kind === 'status') {
        await statusSync.removeMemory(entry.sourceId);
      }
    },
    [memorySync, refreshCommonMemories, statusSync],
  );

  const updateCapsuleState = useCallback(
    async (
      entry: MemoryEntry,
      state: { opened?: boolean; archived?: boolean },
    ) => {
      // Optimistic local state; server is the persistence source (B8).
      setCommonMemories((current) =>
        current.map((item) =>
          item.id === entry.id
            ? {
                ...item,
                capsuleOpened: state.opened || item.capsuleOpened,
                capsuleOpenedAt:
                  item.capsuleOpenedAt ??
                  (state.opened || state.archived
                    ? new Date().toISOString()
                    : null),
                capsuleArchived: state.archived || item.capsuleArchived,
              }
            : item,
        ),
      );
      if (memorySync?.setCapsuleState) {
        try {
          // Unsealing returns the revealed body/voice URL (server withholds
          // them before); merge immediately so the sheet can show them.
          const revealed = toCommonMemory(
            await memorySync.setCapsuleState(entry.sourceId, state),
          );
          setCommonMemories((current) =>
            current.map((item) => (item.id === revealed.id ? revealed : item)),
          );
          await refreshCommonMemories();
          return revealed;
        } catch {
          // Keep optimistic state; next poll reconciles with the server.
        }
      }
      return null;
    },
    [memorySync, refreshCommonMemories],
  );

  const transferDraft = useCallback((draft: string) => {
    setComposerDraft(draft);
  }, []);

  const togglePrimaryTag = useCallback((tag: string) => {
    setPrimaryTags((current) => (current[0] === tag ? [] : [tag]));
  }, []);

  const toggleSupportingTag = useCallback((tag: string) => {
    setSupportingTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : current.length < 3
          ? [...current, tag]
          : current,
    );
  }, []);

  const saveDiary = useCallback(() => {
    setDiarySaved(true);
  }, []);

  const value = useMemo<PrototypeContextValue>(
    () => ({
      selectedEmotion,
      setSelectedEmotion,
      cardNote,
      setCardNote,
      statusPhotoSelected,
      setStatusPhotoSelected,
      statusPhotoUri,
      setStatusPhotoUri,
      statusPhotoObjectKey,
      setStatusPhotoObjectKey,
      currentStatusCard,
      partnerStatusCard,
      publishStatusCard,
      cancelStatusCard,
      statusSyncState,
      statusSyncError,
      commonMemories,
      commonMemorySyncState,
      refreshCommonMemories,
      toggleMemoryFavorite,
      removeMemory,
      updateCapsuleState,
      mamaiMessages,
      sendMaMaiMessage,
      mamaiUnread,
      markMaMaiRead,
      capsuleInput,
      setCapsuleInput,
      capsuleVoiceReady,
      capsuleVoiceDurationMs,
      capsuleVoiceAudio,
      setCapsuleVoiceTranscript,
      capsuleResult,
      setCapsuleResult,
      capsuleSent,
      sendCapsule,
      messages,
      composerDraft,
      setComposerDraft,
      sendComposerDraft,
      privateInput,
      setPrivateInput,
      voiceReflection,
      setVoiceReflection,
      transferDraft,
      guidanceDraft,
      setGuidanceDraft,
      primaryTags,
      togglePrimaryTag,
      supportingTags,
      toggleSupportingTag,
      customTag,
      setCustomTag,
      diaryText,
      setDiaryText,
      diarySaved,
      saveDiary,
    }),
    [
      capsuleInput,
      capsuleVoiceAudio,
      capsuleVoiceDurationMs,
      capsuleVoiceReady,
      capsuleResult,
      capsuleSent,
      cardNote,
      commonMemories,
      commonMemorySyncState,
      composerDraft,
      currentStatusCard,
      customTag,
      diarySaved,
      diaryText,
      guidanceDraft,
      mamaiMessages,
      mamaiUnread,
      markMaMaiRead,
      messages,
      partnerStatusCard,
      primaryTags,
      privateInput,
      publishStatusCard,
      cancelStatusCard,
      refreshCommonMemories,
      voiceReflection,
      saveDiary,
      selectedEmotion,
      sendCapsule,
      sendComposerDraft,
      sendMaMaiMessage,
      setCapsuleVoiceTranscript,
      statusPhotoSelected,
      statusPhotoObjectKey,
      statusPhotoUri,
      statusSyncError,
      statusSyncState,
      supportingTags,
      togglePrimaryTag,
      toggleSupportingTag,
      toggleMemoryFavorite,
      transferDraft,
      removeMemory,
      updateCapsuleState,
    ],
  );

  return <PrototypeContext.Provider value={value}>{children}</PrototypeContext.Provider>;
}

export function useOptionalPrototype() {
  return useContext(PrototypeContext);
}

export function usePrototype() {
  const context = useContext(PrototypeContext);
  if (!context) {
    throw new Error('usePrototype must be used inside PrototypeProvider');
  }
  return context;
}
