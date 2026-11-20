import type {
  ChatMessage,
  Emotion,
  MaMaiMessage,
  MemoryEntry,
  MessageNotification,
  PartnerStatus,
  StatusCard,
} from './types';

export const emotions: Emotion[] = [
  { key: 'joy', label: '开心', icon: 'sunny-outline', color: '#7B6ACE', tint: '#E7E3FF' },
  { key: 'missing', label: '想念', icon: 'heart-outline', color: '#D16B86', tint: '#FFE1E9' },
  { key: 'understood', label: '被懂', icon: 'sparkles-outline', color: '#3D8D78', tint: '#DDF4E9' },
  { key: 'sad', label: '委屈', icon: 'rainy-outline', color: '#6579B8', tint: '#E2E9FF' },
  { key: 'tired', label: '疲惫', icon: 'moon-outline', color: '#6F678C', tint: '#EEEAFF' },
  { key: 'anxious', label: '焦虑', icon: 'pulse-outline', color: '#C87352', tint: '#FFE7D9' },
  { key: 'angry', label: '生气', icon: 'flame-outline', color: '#B6525D', tint: '#FFE1E4' },
  { key: 'calm', label: '平静', icon: 'leaf-outline', color: '#4A8791', tint: '#DDF3F4' },
  { key: 'other', label: '其他', icon: 'ellipsis-horizontal', color: '#7D768F', tint: '#F0EDF5' },
];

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

export const initialStatus: PartnerStatus = {
  kind: 'replyBy',
  expiresAt: '今天 21:30',
};

export const initialMyStatusCard: StatusCard = {
  id: 'status-me-current',
  ownerId: 'me',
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
    ownerName: '晚晚',
    icon: 'cloud-outline',
    tint: '#E7E5FF',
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
    ownerName: '林屿',
    icon: 'sparkles-outline',
    tint: '#FFE5DE',
    favorite: false,
    hasPhoto: false,
    media: null,
  },
  {
    id: 'memory-message-1',
    sourceId: 'message-1',
    kind: 'message',
    title: '你们收藏的一句话',
    body: '“不用每一分钟都有话说，知道你在就很安心。”',
    date: '11 月 9 日',
    createdAt: '2026-11-09T21:00:00+08:00',
    ownerName: '共同回忆',
    icon: 'chatbubble-ellipses-outline',
    tint: '#DFF1E9',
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
    tint: '#E9E7FF',
  },
  {
    id: 'n2',
    kind: 'partner',
    title: '伴侣发来一条消息',
    body: '“那我晚一点给你打电话？”',
    time: '19:47',
    icon: 'chatbubble-ellipses-outline',
    tint: '#FFE7DD',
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
