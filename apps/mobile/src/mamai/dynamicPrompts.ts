export interface DynamicPromptInput {
  hasQuotedMessage?: boolean;
  partnerStatusKind?: string | null;
  partnerName?: string;
  serverPrompts?: string[] | null;
  variantIndex?: number;
  now?: Date;
}

const QUOTED_PROMPT_SETS: string[][] = [
  [
    '帮我听出 TA 可能的需要',
    '给我一句不带刺的回复',
    '我有点委屈，想先跟你吐槽',
  ],
  [
    '我是不是有点想太多了？帮我客观看看这句',
    '既想守住我的感受，又不想把对话聊僵，怎么回？',
    '这句让我心里咯噔一下，先陪我顺顺情绪',
  ],
  [
    '怎么温和问清楚 TA 这句话背后的安排？',
    '我不想发小作文，给我一句自然简短的接话',
    '我现在有点上头，先帮我按住别急着回',
  ],
];

const TIME_PROMPT_POOLS: Record<'morning' | 'day' | 'evening' | 'latenight', string[][]> = {
  morning: [
    [
      '昨晚聊完心里还有点挂怀，想顺一顺',
      '帮我准备一句今天轻巧问候 TA 的开场',
      '先不说大事，只是想跟你聊聊今天的心情',
    ],
    [
      '异地各自忙碌的一天开始了，怎么保持连接感？',
      '有句话昨天没说出口，今天合适再提吗',
      '帮我想一句不打扰对方忙工作、但暖心的小关心',
    ],
  ],
  day: [
    [
      '刚聊得有点卡，帮我理一理',
      '有句话不知道怎么跟 TA 开口',
      '只是想找你聊聊今天的心情',
    ],
    [
      '对方一直忙没太顾上回消息，我心里有点落差',
      '遇到意见不一样的时候，怎么柔和地把需求讲出来？',
      '想和 TA 聊聊最近见面的期待，但怕变成施压',
    ],
  ],
  evening: [
    [
      '忙完了一整天，想跟你说说今天让我觉得委屈的小事',
      '今晚想跟 TA 认真聊件在意的事，怎么开个好头？',
      '帮我想一句能把远距离拉近一点点的晚间分享',
    ],
    [
      '刚聊完心情沉沉的，帮我复盘一下刚刚哪里卡住了',
      '我想被好好哄一哄，怎么跟 TA 撒娇才自然？',
      '只是想找个只属于自己的角落静一静',
    ],
  ],
  latenight: [
    [
      '夜深了还是睡不着，想听你陪我理理现在的感受',
      '此刻很想 TA，又怕吵到对方，想先跟你说几句',
      '帮我写一句不带压力、让 TA 明天醒来看到会心一笑的晚安',
    ],
    [
      '白天忍住没发的小脾气，现在只对你倒一倒',
      '异地的寂寞感突然涌上来，陪我聊聊怎么稳住自己',
      '有些顾虑一直憋在心里，帮我看看值不值得明天沟通',
    ],
  ],
};

export function resolveDayPeriod(
  now: Date = new Date(),
): 'morning' | 'day' | 'evening' | 'latenight' {
  const hour = now.getHours();
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'latenight';
}

export function pickDynamicMaMaiPrompts({
  hasQuotedMessage = false,
  partnerStatusKind = null,
  serverPrompts = null,
  variantIndex = 0,
  now = new Date(),
}: DynamicPromptInput): string[] {
  if (hasQuotedMessage) {
    const idx = Math.abs(variantIndex) % QUOTED_PROMPT_SETS.length;
    return QUOTED_PROMPT_SETS[idx];
  }

  const period = resolveDayPeriod(now);
  const periodSets = TIME_PROMPT_POOLS[period];
  const baseIdx = Math.abs(variantIndex) % (periodSets.length + (serverPrompts?.length ? 1 : 0));

  let chosen: string[];
  if (variantIndex === 0 && serverPrompts && serverPrompts.length >= 3 && baseIdx === 0) {
    chosen = serverPrompts.slice(0, 3);
  } else {
    const poolIdx = variantIndex % periodSets.length;
    chosen = [...periodSets[poolIdx]];
  }

  if (partnerStatusKind === 'coolDown' && variantIndex % 2 === 0) {
    chosen[0] = 'TA 现在需要冷静一下，我在等的时候怎么安顿自己的焦虑？';
  } else if (partnerStatusKind === 'unavailable' && variantIndex % 2 === 0) {
    chosen[0] = 'TA 这会儿暂时抽不开身，先陪我聊聊别的事情分散一下注意吧';
  }

  return chosen.slice(0, 3);
}
