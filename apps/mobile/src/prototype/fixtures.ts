import type {
  ChatMessage,
  Emotion,
  MaMaiMessage,
  MemoryEntry,
  MessageNotification,
  StatusCard,
} from './types';

export const emotions: Emotion[] = [
  { key: 'joy', label: '开心', icon: 'joy', color: '#E8B56A', tint: 'rgba(232,181,106,0.16)' },
  { key: 'excited', label: '兴奋', icon: 'excited', color: '#F0BC76', tint: 'rgba(240,188,118,0.16)' },
  { key: 'missing', label: '想念', icon: 'missing', color: '#E8A590', tint: 'rgba(232,165,144,0.16)' },
  { key: 'calm', label: '平静', icon: 'calm', color: '#9FC3AE', tint: 'rgba(159,195,174,0.16)' },
  { key: 'expecting', label: '期待', icon: 'expecting', color: '#ECC078', tint: 'rgba(236,192,120,0.16)' },
  { key: 'cozy', label: '惬意', icon: 'cozy', color: '#D7C2A6', tint: 'rgba(215,194,166,0.16)' },
  { key: 'tired', label: '疲惫', icon: 'tired', color: '#ABA095', tint: 'rgba(171,160,149,0.16)' },
  { key: 'sad', label: '委屈', icon: 'sad', color: '#92A8C2', tint: 'rgba(146,168,194,0.16)' },
  { key: 'heartbroken', label: '伤心', icon: 'heartbroken', color: '#6E88A6', tint: 'rgba(110,136,166,0.16)' },
  { key: 'anxious', label: '焦虑', icon: 'anxious', color: '#D89E7C', tint: 'rgba(216,158,124,0.16)' },
  { key: 'angry', label: '生气', icon: 'angry', color: '#DF7D6A', tint: 'rgba(223,125,106,0.16)' },
  { key: 'confused', label: '迷茫', icon: 'confused', color: '#8E99B4', tint: 'rgba(142,153,180,0.16)' },
];

export function resolveEmotion(key: string | null | undefined): Emotion {
  const mapped =
    key === 'understood' ? 'excited' : key === 'other' ? 'calm' : key;
  return emotions.find((item) => item.key === mapped) ?? emotions[0];
}

export const initialMessages: ChatMessage[] = [
  {
    id: 'm1',
    author: 'partner',
    text: '今天开会有点久，刚看到消息。你晚饭吃了吗？',
    time: '19:42',
  },
  {
    id: 'm2',
    author: 'me',
    text: '吃过了。今天有点累，但看到你回我就好多了。',
    time: '19:45',
  },
  {
    id: 'm3',
    author: 'partner',
    text: '那我晚一点给你打电话？可能会是九点半。',
    time: '19:47',
  },
  {
    id: 'm4',
    author: 'me',
    text: '好呀。我先去洗个澡，等你。',
    time: '19:48',
  },
];

export const initialMyStatusCard: StatusCard = {
  id: 'status-me-current',
  ownerId: 'me',
  ownerId: 'demo-me',
    ownerName: '晚晚',
  ownerAvatarKey: 'peach',
  emotion: 'missing',
  note: '今天有点想你，也在认真过好自己的晚上。',
  publishedAt: '今天 18:20',
  expiresAt: '47 小时后',
  hasPhoto: true,
  photoUrl: null,
};

export const initialPartnerStatusCard: StatusCard = {
  id: 'status-partner-current',
  ownerId: 'partner',
  ownerId: 'demo-partner',
    ownerName: '林屿',
  ownerAvatarKey: 'sky',
  emotion: 'tired',
  note: '会议有点长，晚一点会把手机拿起来。',
  publishedAt: '今天 17:05',
  expiresAt: '46 小时后',
  hasPhoto: false,
  photoUrl: null,
};

export const initialCommonMemories: MemoryEntry[] = [
  {
    id: 'memory-status-me-previous',
    sourceId: 'status-me-previous',
    kind: 'status',
    title: '晚晚的状态',
    body: '雨停之后去散了会儿步，心情变轻了一点。',
    date: '昨天 20:16',
    createdAt: '2026-11-16T20:16:00+08:00',
    ownerId: 'demo-me',
    ownerName: '晚晚',
    ownerAvatarKey: 'peach',
    emotion: 'cozy',
    icon: 'cloud-outline',
    tint: 'rgba(221, 161, 94, 0.16)',
    favorite: false,
    hasPhoto: true,
    media: null,
  },
  {
    id: 'memory-capsule-1',
    sourceId: 'capsule-1',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '今天虽然很忙，但想到晚上可以听你说话，就觉得这一整天有了一个柔软的地方。',
    date: '11 月 12 日',
    createdAt: '2026-11-12T20:00:00+08:00',
    ownerId: 'demo-partner',
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: null,
  },
  // --- 情感胶囊演示数据（capsule-mailbox-v7 管理页）：
  // media.demo=true；时长 / 拆封状态等字段约定见 components/emotion/capsule.ts。
  // 演示条目只放 3 枚（未拆 / 已拆 / 已归档各 1 枚）。
  {
    id: 'memory-capsule-demo-unopened',
    sourceId: 'capsule-demo-unopened',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '演示胶囊：今天路过你最爱的那家面包店，买了你喜欢的肉松小贝，等你回来一起吃。',
    date: '今天',
    createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    ownerId: 'demo-partner',
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    emotion: 'missing',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: { durationSeconds: 42, opened: false, listened: false, archived: false, demo: true },
  },
  {
    id: 'memory-capsule-demo-opened',
    sourceId: 'capsule-demo-opened',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '演示胶囊：昨晚的雨下得很大，我把阳台的花都搬进来了，今天它们开得很好。',
    date: '前天',
    createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    ownerId: 'demo-partner',
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    emotion: 'calm',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: { durationSeconds: 18, opened: true, listened: false, archived: false, demo: true },
  },
  {
    id: 'memory-capsule-demo-archived',
    sourceId: 'capsule-demo-archived',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '演示胶囊：一个月前我们一起看的那场流星雨，我到现在还记得你许愿时的样子。',
    date: '上个月',
    createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString(),
    ownerId: 'demo-partner',
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    emotion: 'joy',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: { durationSeconds: 55, opened: true, listened: true, archived: true, demo: true },
  },
  {
    id: 'memory-message-1',
    sourceId: 'message-1',
    kind: 'message',
    title: '你们收藏的一句话',
    body: '“不用每一分钟都有话说，知道你在就很安心。”',
    date: '11 月 9 日',
    createdAt: '2026-11-09T21:00:00+08:00',
    ownerId: 'demo-partner',
    ownerName: '共同回忆',
    ownerAvatarKey: 'lavender',
    icon: 'chatbubble-ellipses-outline',
    tint: 'rgba(108, 163, 142, 0.16)',
    favorite: true,
    hasPhoto: false,
    media: null,
  },
];

export const initialMaMaiMessages: MaMaiMessage[] = [
  {
    id: 'mm1',
    author: 'mamai',
    text: '晚上好。今天想先聊聊关系里的哪一小件事？',
    time: '18:02',
    createdAt: new Date(Date.now() - 3 * 60_000).toISOString(),
  },
  {
    id: 'mm2',
    author: 'me',
    text: 'TA 今天回消息有点慢，我有点乱想。',
    time: '18:04',
    createdAt: new Date(Date.now() - 2 * 60_000).toISOString(),
  },
  {
    id: 'mm3',
    author: 'mamai',
    text: '我们先不替他猜原因。你更在意的是“没有被及时回应”，还是“不知道大概什么时候能等到”？',
    time: '18:04',
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    kind: 'systemCard',
  },
];

export const notifications: MessageNotification[] = [
  {
    id: 'n1',
    kind: 'mamai',
    title: '麦麦帮你留了一段话',
    body: '你刚才的私密表达已经整理成草稿，只有你能看到。',
    time: '刚刚',
    icon: 'sparkles-outline',
    tint: 'rgba(221, 161, 94, 0.16)',
  },
  {
    id: 'n2',
    kind: 'partner',
    title: '伴侣发来一条消息',
    body: '“那我晚一点给你打电话？”',
    time: '19:47',
    icon: 'chatbubble-ellipses-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
  },
];

export const assetTiles = [
  { id: 'a1', label: '晚霞', icon: 'sunny-outline', colors: ['#FFC58D', '#B8C7FF'] },
  { id: 'a2', label: '花', icon: 'flower-outline', colors: ['#F7D6E2', '#D9E8D6'] },
  { id: 'a3', label: '小猫', icon: 'paw-outline', colors: ['#F7D7C8', '#E8DDFF'] },
  { id: 'a4', label: '电话', icon: 'call-outline', colors: ['#CDD9FF', '#EFE4FF'] },
  { id: 'a5', label: '城市', icon: 'business-outline', colors: ['#C7DEEB', '#F7DCC6'] },
  { id: 'a6', label: '晚风', icon: 'leaf-outline', colors: ['#D7EFE2', '#E9DDF6'] },
];
