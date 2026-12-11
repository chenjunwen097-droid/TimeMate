import {
  bottleColorForState,
  bottleHeightForDuration,
  CAPSULE_AMBER,
  capsuleBottleFromMemory,
  capsuleGlowFor,
  capsuleVisualStateFor,
  createWelcomeCapsule,
  WELCOME_CAPSULE_ID,
  capsuleLayerFor,
  capsuleStateLabel,
  classifyCapsuleSea,
  formatCapsuleDate,
  formatCapsuleDuration,
  SEABED_RENDER_LIMIT,
  splitSeabedForRender,
  type CapsuleBottle,
} from '@/components/emotion/capsuleSea';
import type { MemoryEntry } from '@/prototype/types';

const NOW = new Date('2026-12-10T20:00:00+08:00').getTime();

function memoryEntry(overrides: Partial<MemoryEntry> = {}): MemoryEntry {
  return {
    id: 'memory-capsule-test',
    sourceId: 'capsule-test',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '测试胶囊正文。',
    date: '今天',
    createdAt: new Date(NOW - 5 * 60 * 60 * 1000).toISOString(),
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: null,
    ...overrides,
  };
}

function bottle(overrides: Partial<CapsuleBottle> = {}): CapsuleBottle {
  return {
    id: 'b1',
    sourceId: 'capsule-1',
    sender: 'partner',
    senderName: '林屿',
    durationSeconds: 30,
    createdAt: new Date(NOW - 5 * 60 * 60 * 1000).toISOString(),
    dateLabel: '12月10日 15:00',
    opened: false,
    listened: false,
    archived: false,
    demo: false,
    audioUri: null,
    body: '测试胶囊正文。',
    ...overrides,
  };
}

describe('bottleHeightForDuration', () => {
  it('maps short / medium / long voice to 28 / 36 / 44 px', () => {
    expect(bottleHeightForDuration(0)).toBe(28);
    expect(bottleHeightForDuration(14)).toBe(28);
    expect(bottleHeightForDuration(15)).toBe(36);
    expect(bottleHeightForDuration(40)).toBe(36);
    expect(bottleHeightForDuration(41)).toBe(44);
    expect(bottleHeightForDuration(60)).toBe(44);
    expect(bottleHeightForDuration(120)).toBe(44);
    expect(bottleHeightForDuration(Number.NaN)).toBe(36);
  });
});

describe('formatCapsuleDuration / formatCapsuleDate', () => {
  it('formats mm:ss and a Chinese date label', () => {
    expect(formatCapsuleDuration(42)).toBe('00:42');
    expect(formatCapsuleDuration(5)).toBe('00:05');
    expect(formatCapsuleDuration(65)).toBe('01:05');
    // 日期按本地时区渲染：期望值用同一时区的 Date 算出，不写死小时。
    const sample = new Date('2026-11-12T20:00:00+08:00');
    expect(formatCapsuleDate('2026-11-12T20:00:00+08:00')).toBe(
      `${sample.getMonth() + 1}月${sample.getDate()}日 ${String(sample.getHours()).padStart(2, '0')}:${String(sample.getMinutes()).padStart(2, '0')}`,
    );
  });
});

describe('capsuleBottleFromMemory', () => {
  it('fills legacy entries with documented defaults (30s, unopened, no sticker)', () => {
    const result = capsuleBottleFromMemory(memoryEntry());
    expect(result.sender).toBe('partner');
    expect(result.durationSeconds).toBe(30);
    expect(result.opened).toBe(false);
    expect(result.listened).toBe(false);
    expect(result.archived).toBe(false);
    expect(result.emotion).toBeUndefined();
    expect(result.audioUri).toBeNull();
    expect(result.demo).toBe(false);
  });

  it('passes demo media fields through', () => {
    const result = capsuleBottleFromMemory(
      memoryEntry({
        media: {
          durationSeconds: 42,
          opened: true,
          listened: false,
          archived: false,
          demo: true,
          audioUri: 'file:///cache/demo.m4a',
        },
        emotion: 'missing',
      }),
    );
    expect(result.durationSeconds).toBe(42);
    expect(result.opened).toBe(true);
    expect(result.demo).toBe(true);
    expect(result.emotion).toBe('missing');
    expect(result.audioUri).toBe('file:///cache/demo.m4a');
  });

  it('treats the newly sent capsule and the default nickname as mine', () => {
    expect(
      capsuleBottleFromMemory(memoryEntry({ id: 'memory-capsule-latest' })).sender,
    ).toBe('me');
    expect(
      capsuleBottleFromMemory(memoryEntry({ ownerName: '晚晚' })).sender,
    ).toBe('me');
  });
});

describe('bottleColorForState (v6 统一暖琥珀，删状态色)', () => {
  it('全状态全模式同一暖琥珀，无雾蓝/雾绿/珊瑚', () => {
    for (const state of ['unopened', 'opened', 'listened', 'archived'] as const) {
      expect(bottleColorForState(state, true)).toBe(CAPSULE_AMBER);
      expect(bottleColorForState(state, false)).toBe(CAPSULE_AMBER);
    }
    expect(CAPSULE_AMBER).toBe('#FFB864');
  });

  it('状态标签已拆与已听合并为已拆封', () => {
    expect(capsuleStateLabel('unopened')).toBe('未拆封');
    expect(capsuleStateLabel('opened')).toBe('已拆封');
    expect(capsuleStateLabel('listened')).toBe('已拆封');
    expect(capsuleStateLabel('archived')).toBe('已归档');
  });
});

describe('capsuleGlowFor / capsuleVisualStateFor (亮核呼吸、余烬、超72h静候)', () => {
  it('未拆亮核发光；超72h未拆呼吸变慢微偏暖珊瑚', () => {
    const fresh = capsuleVisualStateFor(bottle(), 'surface', NOW);
    expect(fresh.mode).toBe('bright');
    expect(fresh.glowing).toBe(true);
    expect(fresh.overdue).toBe(false);
    const old = capsuleVisualStateFor(
      bottle({ createdAt: new Date(NOW - 73 * 3600 * 1000).toISOString() }),
      'surface',
      NOW,
    );
    expect(old.mode).toBe('bright');
    expect(old.overdue).toBe(true);
    expect(old.breathPeriodMs).toBeGreaterThan(fresh.breathPeriodMs);
    expect(old.glowColor).not.toBe(fresh.glowColor);
  });

  it('已拆余烬：无大光晕、留火星、透明度约0.65（海底0.52）', () => {
    const ember = capsuleVisualStateFor(bottle({ opened: true }), 'shallows', NOW);
    expect(ember.mode).toBe('ember');
    expect(ember.glowing).toBe(false);
    expect(ember.ember).toBe(true);
    expect(ember.opacity).toBeCloseTo(0.65);
    expect(capsuleVisualStateFor(bottle({ archived: true }), 'seabed', NOW).opacity).toBeCloseTo(0.52);
    expect(capsuleGlowFor(bottle({ opened: true }), 'surface').glowing).toBe(false);
  });

  it('欢迎瓶：访客空海一枚未拆演示胶囊，可走拆封', () => {
    const welcome = createWelcomeCapsule(NOW);
    expect(welcome.id).toBe(WELCOME_CAPSULE_ID);
    expect(welcome.opened).toBe(false);
    expect(welcome.demo).toBe(true);
    expect(welcome.sender).toBe('partner');
    expect(capsuleLayerFor(welcome, NOW)).toBe('surface');
    expect(welcome.body.length).toBeGreaterThan(0);
  });
});

describe('capsuleLayerFor / classifyCapsuleSea (浮力定律，Williams 2026-12-11 采纳 Gemini)', () => {
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const aged = (ageMs: number, overrides: Partial<CapsuleBottle> = {}) =>
    bottle({ createdAt: new Date(NOW - ageMs).toISOString(), ...overrides });
  const openedAgo = (createdAgeMs: number, openedAgeMs: number) =>
    aged(createdAgeMs, {
      opened: true,
      openedAt: new Date(NOW - openedAgeMs).toISOString(),
    });

  it('未拆永远浮海面：超72h、超7天、超30天都不沉', () => {
    expect(capsuleLayerFor(aged(5 * HOUR), NOW)).toBe('surface');
    expect(capsuleLayerFor(aged(73 * HOUR), NOW)).toBe('surface');
    expect(capsuleLayerFor(aged(8 * DAY), NOW)).toBe('surface');
    expect(capsuleLayerFor(aged(40 * DAY), NOW)).toBe('surface');
  });

  it('已拆按拆开时刻沉降：24h内海面余温、1-7天浅滩、7天+海底', () => {
    expect(capsuleLayerFor(openedAgo(10 * DAY, 5 * HOUR), NOW)).toBe('surface');
    expect(capsuleLayerFor(openedAgo(10 * DAY, 24 * HOUR), NOW)).toBe('surface');
    expect(capsuleLayerFor(openedAgo(10 * DAY, 24 * HOUR + 1), NOW)).toBe('shallows');
    expect(capsuleLayerFor(openedAgo(20 * DAY, 7 * DAY), NOW)).toBe('shallows');
    expect(capsuleLayerFor(openedAgo(20 * DAY, 7 * DAY + 1), NOW)).toBe('seabed');
    // 无 openedAt 回退寄出时刻
    expect(capsuleLayerFor(aged(2 * DAY, { opened: true }), NOW)).toBe('shallows');
    expect(capsuleLayerFor(aged(1 * HOUR, { archived: true }), NOW)).toBe('seabed');
  });

  it('keeps my own capsules out of the three sea layers', () => {
    expect(capsuleLayerFor(bottle({ sender: 'me' }), NOW)).toBe('mine');
    const sea = classifyCapsuleSea(
      [
        bottle({ id: 'mine-1', sender: 'me' }),
        bottle({ id: 'surface-1' }),
        bottle({
          id: 'shallows-1',
          opened: true,
          createdAt: new Date(NOW - 4 * 24 * 60 * 60 * 1000).toISOString(),
        }),
        bottle({ id: 'seabed-1', archived: true }),
      ],
      NOW,
    );
    expect(sea.mine.map((item) => item.id)).toEqual(['mine-1']);
    expect(sea.surface.map((item) => item.id)).toEqual(['surface-1']);
    expect(sea.shallows.map((item) => item.id)).toEqual(['shallows-1']);
    expect(sea.seabed.map((item) => item.id)).toEqual(['seabed-1']);
  });

  it('caps each layer at its quota, newest first', () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      bottle({
        id: `surface-${index}`,
        createdAt: new Date(NOW - index * 60 * 60 * 1000).toISOString(),
      }),
    );
    const sea = classifyCapsuleSea(many, NOW);
    expect(sea.surface).toHaveLength(8);
    expect(sea.surface[0].id).toBe('surface-0');
  });
  it('海底渲染上限 12 枚，其余进年轮册', () => {
    const seabed = Array.from({ length: 20 }, (_, i) => bottle({ id: `sb-${i}` }));
    const { rendered, yearbook } = splitSeabedForRender(seabed);
    expect(SEABED_RENDER_LIMIT).toBe(12);
    expect(rendered).toHaveLength(12);
    expect(yearbook).toHaveLength(20);
    expect(rendered[0].id).toBe('sb-0');
  });
});
