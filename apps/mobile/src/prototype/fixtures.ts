import type {
  ChatMessage,
  Emotion,
  GuidanceOption,
  MaMaiMessage,
  MemoryEntry,
  MessageNotification,
  PartnerStatus,
  PrivateReflection,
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
    feedback: 'understood',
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
  emotion: 'missing',
  note: '今天有点想你，也在认真过好自己的晚上。',
  publishedAt: '今天 18:20',
  expiresAt: '47 小时后',
  hasPhoto: true,
};

export const initialPartnerStatusCard: StatusCard = {
  id: 'status-partner-current',
  ownerId: 'partner',
  ownerName: '林屿',
  emotion: 'tired',
  note: '会议有点长，晚一点会把手机拿起来。',
  publishedAt: '今天 17:05',
  expiresAt: '46 小时后',
  hasPhoto: false,
};

export const initialCommonMemories: MemoryEntry[] = [
  {
    id: 'memory-status-me-previous',
    kind: 'status',
    title: '晚晚的状态',
    body: '雨停之后去散了会儿步，心情变轻了一点。',
    date: '昨天 20:16',
    ownerName: '晚晚',
    icon: 'cloud-outline',
    tint: '#E7E5FF',
  },
  {
    id: 'memory-capsule-1',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '今天虽然很忙，但想到晚上可以听你说话，就觉得这一整天有了一个柔软的地方。',
    date: '11 月 12 日',
    ownerName: '林屿',
    icon: 'sparkles-outline',
    tint: '#FFE5DE',
  },
  {
    id: 'memory-message-1',
    kind: 'message',
    title: '你们收藏的一句话',
    body: '“不用每一分钟都有话说，知道你在就很安心。”',
    date: '11 月 9 日',
    ownerName: '共同回忆',
    icon: 'chatbubble-ellipses-outline',
    tint: '#DFF1E9',
  },
];

export const initialMaMaiMessages: MaMaiMessage[] = [
  {
    id: 'mm1',
    author: 'mamai',
    text: '晚上好，晚晚。今天想先聊聊关系里的哪一小件事？',
    time: '18:02',
  },
  {
    id: 'mm2',
    author: 'me',
    text: '林屿今天回消息有点慢，我有点乱想。',
    time: '18:04',
  },
  {
    id: 'mm3',
    author: 'mamai',
    text: '我们先不替他猜原因。你更在意的是“没有被及时回应”，还是“不知道大概什么时候能等到”？',
    time: '18:04',
    kind: 'systemCard',
  },
];

export const privateReflection: PrivateReflection = {
  emotion: '表面情绪里，有一点想念，也夹着没有被及时回应的失落。',
  trigger: '你等了对方一段时间，脑海里开始猜测“是不是我没那么重要”。',
  need: '你可能更需要一个明确的回应时间，而不是立刻得到长篇解释。',
  response: '可以表达想念和等待感，同时给对方一个容易回应、不会像指责的入口。',
  drafts: {
    emotionOnly: '今天有点想你，也有点小失落。',
    needMinimal:
      '刚刚等消息的时候，我有点不安。下次如果你忙，能不能告诉我大概什么时候方便回？',
    original:
      '今天开会很久吗？我等你回消息的时候有点乱想，也有一点失落。不是怪你，只是想知道你大概什么时候方便聊。',
  },
};

export const guidanceOptions: GuidanceOption[] = [
  {
    key: 'empathy',
    title: '先接住感受',
    summary: '让对方知道你听见了疲惫，不急着解释。',
    draft: '听起来今天真的挺累的。谢谢你还是把这件事告诉我。',
    icon: 'heart-outline',
    tint: '#FFE5EC',
  },
  {
    key: 'listen',
    title: '留一个继续说下去的空间',
    summary: '用开放式问题代替猜测和判断。',
    draft: '我想更懂你一些。今天最让你觉得累的，是哪一件事？',
    icon: 'ear-outline',
    tint: '#E5E8FF',
  },
  {
    key: 'action',
    title: '一起定个小行动',
    summary: '把理解落到一个轻量、能执行的下一步。',
    draft: '今晚先好好休息吧。明天你方便的时候，我们一起想想怎么把这件事分担掉。',
    icon: 'footsteps-outline',
    tint: '#DFF3EC',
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
    title: '林屿发来一条消息',
    body: '“那我晚一点给你打电话？”',
    time: '19:47',
    icon: 'chatbubble-ellipses-outline',
    tint: '#FFE7DD',
  },
  {
    id: 'n3',
    kind: 'system',
    title: '今晚的关系小天气',
    body: '你们的表达节奏很温和，给自己和对方都留一点时间。',
    time: '18:20',
    icon: 'partly-sunny-outline',
    tint: '#E2F2EA',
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
