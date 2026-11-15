import { createContext, PropsWithChildren, useCallback, useContext, useMemo, useState } from 'react';

import {
  initialCommonMemories,
  initialMaMaiMessages,
  initialMessages,
  initialMyStatusCard,
  initialPartnerStatusCard,
  initialStatus,
  privateReflection,
} from './fixtures';
import type {
  ChatMessage,
  EmotionKey,
  FeedbackState,
  MaMaiMessage,
  MemoryEntry,
  PartnerStatus,
  PrivateReflection,
  StatusCard,
} from './types';

type AnalysisState = 'idle' | 'loading' | 'success' | 'error';

interface PrototypeContextValue {
  selectedEmotion: EmotionKey;
  setSelectedEmotion: (emotion: EmotionKey) => void;
  cardNote: string;
  setCardNote: (note: string) => void;
  statusPhotoSelected: boolean;
  setStatusPhotoSelected: (selected: boolean) => void;
  currentStatusCard: StatusCard;
  partnerStatusCard: StatusCard;
  publishStatusCard: () => void;
  commonMemories: MemoryEntry[];
  removeMemory: (id: string) => void;
  mamaiMessages: MaMaiMessage[];
  sendMaMaiMessage: (text: string) => void;
  capsuleInput: string;
  setCapsuleInput: (value: string) => void;
  capsuleResult: string;
  setCapsuleResult: (value: string) => void;
  capsuleSent: boolean;
  sendCapsule: () => void;
  messages: ChatMessage[];
  composerDraft: string;
  setComposerDraft: (value: string) => void;
  sendComposerDraft: () => void;
  setMessageFeedback: (messageId: string, value?: FeedbackState) => void;
  partnerStatus: PartnerStatus;
  setPartnerStatus: (status: PartnerStatus) => void;
  clearPartnerStatus: () => void;
  privateInput: string;
  setPrivateInput: (value: string) => void;
  analysisState: AnalysisState;
  reflection: PrivateReflection | null;
  generatePrivateReflection: () => Promise<void>;
  clearPrivateReflection: () => void;
  updatePrivateDraft: (key: keyof PrivateReflection['drafts'], value: string) => void;
  transferDraft: (draft: string) => void;
  guidanceDraft: string;
  setGuidanceDraft: (value: string) => void;
  guidanceMessageId: string | null;
  setGuidanceMessageId: (value: string | null) => void;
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

export function PrototypeProvider({ children }: PropsWithChildren) {
  const [selectedEmotion, setSelectedEmotion] = useState<EmotionKey>('missing');
  const [cardNote, setCardNote] = useState('今天有点想你，希望很快一起看一次日落。');
  const [statusPhotoSelected, setStatusPhotoSelected] = useState(true);
  const [currentStatusCard, setCurrentStatusCard] = useState<StatusCard>(initialMyStatusCard);
  const [commonMemories, setCommonMemories] = useState<MemoryEntry[]>(initialCommonMemories);
  const [mamaiMessages, setMaMaiMessages] = useState<MaMaiMessage[]>(initialMaMaiMessages);
  const [capsuleInput, setCapsuleInput] = useState('最近有点忙，但一想到你就觉得很暖。');
  const [capsuleResult, setCapsuleResult] = useState(
    '亲爱的，最近我们都有点忙。我还是很想你，也希望忙完以后能好好听听彼此今天发生了什么。',
  );
  const [capsuleSent, setCapsuleSent] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [composerDraft, setComposerDraft] = useState('');
  const [partnerStatus, setPartnerStatus] = useState<PartnerStatus>(initialStatus);
  const [privateInput, setPrivateInput] = useState('');
  const [analysisState, setAnalysisState] = useState<AnalysisState>('idle');
  const [reflection, setReflection] = useState<PrivateReflection | null>(null);
  const [guidanceDraft, setGuidanceDraft] = useState('');
  const [guidanceMessageId, setGuidanceMessageId] = useState<string | null>(null);
  const [primaryTags, setPrimaryTags] = useState<string[]>(['想念']);
  const [supportingTags, setSupportingTags] = useState<string[]>(['疲惫']);
  const [customTag, setCustomTag] = useState('');
  const [diaryText, setDiaryText] = useState(
    '今天下班回家的路上，晚霞很像我们一起看过的那一次。想和你分享，也想听你说说今天。',
  );
  const [diarySaved, setDiarySaved] = useState(false);

  const publishStatusCard = useCallback(() => {
    setCommonMemories((current) => [
      {
        id: `memory-status-${Date.now()}`,
        kind: 'status',
        title: `${currentStatusCard.ownerName}的状态`,
        body: currentStatusCard.note,
        date: currentStatusCard.publishedAt,
        ownerName: currentStatusCard.ownerName,
        icon: 'cloud-outline',
        tint: '#E7E5FF',
      },
      ...current.filter((entry) => entry.id !== currentStatusCard.id),
    ]);
    setCurrentStatusCard({
      id: `status-${Date.now()}`,
      ownerId: 'me',
      ownerName: '晚晚',
      emotion: selectedEmotion,
      note: cardNote,
      publishedAt: '刚刚',
      expiresAt: '48 小时后',
      hasPhoto: statusPhotoSelected,
    });
  }, [cardNote, currentStatusCard, selectedEmotion, statusPhotoSelected]);

  const sendCapsule = useCallback(() => {
    setCapsuleSent(true);
    setCommonMemories((current) => {
      if (current.some((entry) => entry.id === 'memory-capsule-latest')) return current;
      return [
        {
          id: 'memory-capsule-latest',
          kind: 'capsule',
          title: '晚晚的情感胶囊',
          body: capsuleResult,
          date: '刚刚',
          ownerName: '晚晚',
          icon: 'sparkles-outline',
          tint: '#FFE5DE',
        },
        ...current,
      ];
    });
  }, [capsuleResult]);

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
      },
    ]);
  }, []);

  const removeMemory = useCallback((id: string) => {
    setCommonMemories((current) => current.filter((entry) => entry.id !== id));
  }, []);

  const setMessageFeedback = useCallback((messageId: string, value?: FeedbackState) => {
    setMessages((current) =>
      current.map((message) =>
        message.id === messageId ? { ...message, feedback: value } : message,
      ),
    );
  }, []);

  const clearPartnerStatus = useCallback(() => {
    setPartnerStatus({ kind: 'available', expiresAt: '未设置' });
  }, []);

  const generatePrivateReflection = useCallback(async () => {
    setAnalysisState('loading');
    await new Promise((resolve) => setTimeout(resolve, 900));
    setReflection(privateReflection);
    setAnalysisState('success');
  }, []);

  const clearPrivateReflection = useCallback(() => {
    setReflection(null);
    setAnalysisState('idle');
    setPrivateInput('');
  }, []);

  const updatePrivateDraft = useCallback(
    (key: keyof PrivateReflection['drafts'], value: string) => {
      setReflection((current) =>
        current ? { ...current, drafts: { ...current.drafts, [key]: value } } : current,
      );
    },
    [],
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
      currentStatusCard,
      partnerStatusCard: initialPartnerStatusCard,
      publishStatusCard,
      commonMemories,
      removeMemory,
      mamaiMessages,
      sendMaMaiMessage,
      capsuleInput,
      setCapsuleInput,
      capsuleResult,
      setCapsuleResult,
      capsuleSent,
      sendCapsule,
      messages,
      composerDraft,
      setComposerDraft,
      sendComposerDraft,
      setMessageFeedback,
      partnerStatus,
      setPartnerStatus,
      clearPartnerStatus,
      privateInput,
      setPrivateInput,
      analysisState,
      reflection,
      generatePrivateReflection,
      clearPrivateReflection,
      updatePrivateDraft,
      transferDraft,
      guidanceDraft,
      setGuidanceDraft,
      guidanceMessageId,
      setGuidanceMessageId,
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
      analysisState,
      capsuleInput,
      capsuleResult,
      capsuleSent,
      cardNote,
      clearPartnerStatus,
      clearPrivateReflection,
      commonMemories,
      composerDraft,
      currentStatusCard,
      customTag,
      diarySaved,
      diaryText,
      generatePrivateReflection,
      guidanceDraft,
      guidanceMessageId,
      mamaiMessages,
      messages,
      partnerStatus,
      primaryTags,
      privateInput,
      publishStatusCard,
      reflection,
      saveDiary,
      selectedEmotion,
      sendCapsule,
      sendComposerDraft,
      sendMaMaiMessage,
      setMessageFeedback,
      statusPhotoSelected,
      supportingTags,
      togglePrimaryTag,
      toggleSupportingTag,
      transferDraft,
      updatePrivateDraft,
      removeMemory,
    ],
  );

  return <PrototypeContext.Provider value={value}>{children}</PrototypeContext.Provider>;
}

export function usePrototype() {
  const context = useContext(PrototypeContext);
  if (!context) {
    throw new Error('usePrototype must be used inside PrototypeProvider');
  }
  return context;
}
