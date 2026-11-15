import { createContext, PropsWithChildren, useCallback, useContext, useMemo, useState } from 'react';

import {
  initialMessages,
  initialStatus,
  privateReflection,
} from './fixtures';
import type {
  ChatMessage,
  EmotionKey,
  FeedbackState,
  PartnerStatus,
  PrivateReflection,
} from './types';

type AnalysisState = 'idle' | 'loading' | 'success' | 'error';

interface PrototypeContextValue {
  selectedEmotion: EmotionKey;
  setSelectedEmotion: (emotion: EmotionKey) => void;
  cardNote: string;
  setCardNote: (note: string) => void;
  cardMessage: string;
  cardSaved: boolean;
  cardSent: boolean;
  saveCard: () => void;
  sendCard: () => void;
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
  const [cardMessage, setCardMessage] = useState('');
  const [cardSaved, setCardSaved] = useState(false);
  const [cardSent, setCardSent] = useState(false);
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

  const saveCard = useCallback(() => {
    setCardSaved(true);
    setCardMessage('已保存到你的情绪素材库');
  }, []);

  const sendCard = useCallback(() => {
    setCardSent(true);
    setCardMessage('卡片已发送，像一封轻轻抵达的信');
  }, []);

  const sendCapsule = useCallback(() => {
    setCapsuleSent(true);
  }, []);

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
      cardMessage,
      cardSaved,
      cardSent,
      saveCard,
      sendCard,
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
      cardMessage,
      cardNote,
      cardSaved,
      cardSent,
      clearPartnerStatus,
      clearPrivateReflection,
      composerDraft,
      customTag,
      diarySaved,
      diaryText,
      generatePrivateReflection,
      guidanceDraft,
      guidanceMessageId,
      messages,
      partnerStatus,
      primaryTags,
      privateInput,
      reflection,
      saveCard,
      saveDiary,
      selectedEmotion,
      sendCapsule,
      sendCard,
      sendComposerDraft,
      setMessageFeedback,
      supportingTags,
      togglePrimaryTag,
      toggleSupportingTag,
      transferDraft,
      updatePrivateDraft,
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
