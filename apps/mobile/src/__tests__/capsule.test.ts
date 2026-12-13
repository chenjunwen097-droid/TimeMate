/**
 * capsule-mailbox-v7：胶囊纯逻辑（旧海景逻辑文件更名 capsule.ts 并瘦身）。
 * 保留：统一尺寸/日期/映射/状态标签/亮核余烬视觉态/欢迎胶囊；
 * 新增：归档判定（手动或已拆>7天）、双 tab 分流、年轮册按月分组。
 */
import {
  capsuleArchiveGroups,
  capsuleFromMemory,
  CAPSULE_CARD_ART_SIZE,
  capsuleIsArchived,
  capsuleStateFor,
  capsuleStateLabel,
  capsuleVisualStateFor,
  createWelcomeCapsule,
  formatCapsuleDate,
  formatCapsuleDuration,
  partitionCapsules,
  CAPSULE_AMBER,
  type CapsuleEntry,
} from '@/components/emotion/capsule';
import type { MemoryEntry } from '@/prototype/types';

const NOW = new Date('2026-12-11T20:00:00+08:00').getTime();
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function entry(overrides: Partial<CapsuleEntry> = {}): CapsuleEntry {
  return {
    id: 'c1',
    sourceId: 'capsule-1',
    sender: 'partner',
    senderName: '林屿',
    durationSeconds: 30,
    createdAt: new Date(NOW - 5 * HOUR).toISOString(),
    dateLabel: '12月11日 15:00',
    opened: false,
    openedAt: null,
    listened: false,
    archived: false,
    demo: false,
    audioUri: null,
    body: '正文。',
    ...overrides,
  };
}

describe('统一尺寸与格式化', () => {
  it('胶囊大小一致，不再按语音时长编码（Williams 2026-12-11）', () => {
    expect(CAPSULE_CARD_ART_SIZE).toBe(68);
  });
  it('mm:ss 与中文日期', () => {
    expect(formatCapsuleDuration(42)).toBe('00:42');
    const sample = new Date('2026-11-12T20:00:00+08:00');
    expect(formatCapsuleDate('2026-11-12T20:00:00+08:00')).toBe(
      `${sample.getMonth() + 1}月${sample.getDate()}日 ${String(sample.getHours()).padStart(2, '0')}:${String(sample.getMinutes()).padStart(2, '0')}`,
    );
  });
});

describe('capsuleFromMemory 映射', () => {
  const memory = (overrides: Partial<MemoryEntry> = {}): MemoryEntry => ({
    id: 'memory-capsule-test',
    sourceId: 'capsule-test',
    kind: 'capsule',
    title: '林屿的情感胶囊',
    body: '正文。',
    date: '今天',
    createdAt: new Date(NOW - 5 * HOUR).toISOString(),
    ownerName: '林屿',
    ownerAvatarKey: 'sky',
    icon: 'sparkles-outline',
    tint: 'rgba(217, 148, 120, 0.16)',
    favorite: false,
    hasPhoto: false,
    media: null,
    ...overrides,
  });
  it('旧条目默认 30s 未拆；新寄出判为我', () => {
    expect(capsuleFromMemory(memory()).durationSeconds).toBe(30);
    expect(capsuleFromMemory(memory()).sender).toBe('partner');
    expect(capsuleFromMemory(memory({ id: 'memory-capsule-latest' })).sender).toBe('me');
  });
  it('B8: sender by ownerId, not hardcoded nickname 晚晚', () => {
    // Partner nicknamed 晚晚 is still partner; me with any nickname is me.
    expect(
      capsuleFromMemory(memory({ ownerId: 'u-partner', ownerName: '晚晚' }), 'u-me').sender,
    ).toBe('partner');
    expect(
      capsuleFromMemory(memory({ ownerId: 'u-me', ownerName: '新昵称' }), 'u-me').sender,
    ).toBe('me');
  });
  it('B8: persisted opened/archived + duration_ms/audio url map through', () => {
    const mapped = capsuleFromMemory(
      memory({
        ownerId: 'u-partner',
        capsuleOpened: true,
        capsuleOpenedAt: '2026-12-12T10:00:00Z',
        capsuleArchived: true,
        media: { duration_ms: 12000, url: 'https://example.test/a.m4a' },
      }),
      'u-me',
    );
    expect(mapped.opened).toBe(true);
    expect(mapped.openedAt).toBe('2026-12-12T10:00:00Z');
    expect(mapped.archived).toBe(true);
    expect(mapped.durationSeconds).toBe(12);
    expect(mapped.audioUri).toBe('https://example.test/a.m4a');
  });
  it('未拆的 TA 胶囊不带正文/语音（服务端密封，本地再兜底）；我寄出的可见', () => {
    const sealed = capsuleFromMemory(
      memory({
        ownerId: 'u-partner',
        body: '不该出现的正文',
        media: { duration_ms: 12000, url: 'https://example.test/a.m4a' },
      }),
      'u-me',
    );
    expect(sealed.body).toBe('');
    expect(sealed.audioUri).toBeNull();
    expect(sealed.durationSeconds).toBe(12);
    const mine = capsuleFromMemory(
      memory({
        ownerId: 'u-me',
        body: '我写的话',
        media: { duration_ms: 12000, url: 'https://example.test/a.m4a' },
      }),
      'u-me',
    );
    expect(mine.body).toBe('我写的话');
    expect(mine.audioUri).toBe('https://example.test/a.m4a');
    // 访客演示/欢迎胶囊不受影响
    const demo = capsuleFromMemory(
      memory({
        ownerId: 'demo-partner',
        body: '欢迎正文',
        media: { demo: true },
      }),
      'u-me',
    );
    expect(demo.body).toBe('欢迎正文');
  });
});

describe('状态与视觉态', () => {
  it('标签：未拆封/已拆封(已听合并)/已归档，统一暖琥珀', () => {
    expect(capsuleStateLabel(capsuleStateFor(entry()))).toBe('未拆封');
    expect(capsuleStateLabel(capsuleStateFor(entry({ opened: true, listened: true })))).toBe('已拆封');
    expect(capsuleStateLabel(capsuleStateFor(entry({ archived: true })))).toBe('已归档');
    expect(CAPSULE_AMBER).toBe('#FFB864');
  });
  it('未拆亮核呼吸；超72h呼吸变慢微偏珊瑚；已拆余烬透明度0.65', () => {
    const fresh = capsuleVisualStateFor(entry(), NOW);
    expect(fresh.mode).toBe('bright');
    expect(fresh.glowing).toBe(true);
    expect(fresh.overdue).toBe(false);
    const old = capsuleVisualStateFor(
      entry({ createdAt: new Date(NOW - 73 * HOUR).toISOString() }),
      NOW,
    );
    expect(old.overdue).toBe(true);
    expect(old.breathPeriodMs).toBeGreaterThan(fresh.breathPeriodMs);
    expect(old.glowColor).not.toBe(fresh.glowColor);
    const ember = capsuleVisualStateFor(entry({ opened: true }), NOW);
    expect(ember.mode).toBe('ember');
    expect(ember.glowing).toBe(false);
    expect(ember.ember).toBe(true);
    expect(ember.opacity).toBeCloseTo(0.65);
  });
  it('欢迎胶囊未拆演示、无海景文案', () => {
    const welcome = createWelcomeCapsule(NOW);
    expect(welcome.opened).toBe(false);
    expect(welcome.demo).toBe(true);
    expect(welcome.body).not.toMatch(/漂流瓶|海面/);
  });
});

describe('归档判定与分流（已拆7天自动归档，Williams 批默认）', () => {
  it('手动归档即归档；未拆永不自动归档', () => {
    expect(capsuleIsArchived(entry({ archived: true }), NOW)).toBe(true);
    expect(
      capsuleIsArchived(entry({ createdAt: new Date(NOW - 40 * DAY).toISOString() }), NOW),
    ).toBe(false);
  });
  it('已拆按拆开时刻：7天整未归档、超7天归档；无 openedAt 回退寄出时刻', () => {
    const openedAgo = (age: number) =>
      entry({
        opened: true,
        createdAt: new Date(NOW - 20 * DAY).toISOString(),
        openedAt: new Date(NOW - age).toISOString(),
      });
    expect(capsuleIsArchived(openedAgo(6 * DAY), NOW)).toBe(false);
    expect(capsuleIsArchived(openedAgo(7 * DAY), NOW)).toBe(false);
    expect(capsuleIsArchived(openedAgo(7 * DAY + 1), NOW)).toBe(true);
    expect(
      capsuleIsArchived(
        entry({ opened: true, createdAt: new Date(NOW - 8 * DAY).toISOString() }),
        NOW,
      ),
    ).toBe(true);
  });
  it('partitionCapsules：TA寄来的(未归档)/我寄出的/已归档，皆时间倒序', () => {
    const parts = partitionCapsules(
      [
        entry({ id: 'old-unopened', createdAt: new Date(NOW - 3 * DAY).toISOString() }),
        entry({ id: 'new-unopened', createdAt: new Date(NOW - 1 * HOUR).toISOString() }),
        entry({ id: 'mine-1', sender: 'me', opened: true }),
        entry({ id: 'archived-1', archived: true, createdAt: new Date(NOW - 40 * DAY).toISOString() }),
        entry({
          id: 'auto-archived',
          opened: true,
          createdAt: new Date(NOW - 10 * DAY).toISOString(),
          openedAt: new Date(NOW - 8 * DAY).toISOString(),
        }),
      ],
      NOW,
    );
    expect(parts.incoming.map((item) => item.id)).toEqual(['new-unopened', 'old-unopened']);
    expect(parts.mine.map((item) => item.id)).toEqual(['mine-1']);
    expect(parts.archived.map((item) => item.id)).toEqual(['auto-archived', 'archived-1']);
  });
  it('年轮册按月分组，组与组内皆时间倒序', () => {
    const groups = capsuleArchiveGroups([
      entry({ id: 'nov', archived: true, createdAt: '2026-11-12T20:00:00+08:00' }),
      entry({ id: 'dec', archived: true, createdAt: '2026-12-02T20:00:00+08:00' }),
      entry({ id: 'nov2', archived: true, createdAt: '2026-11-20T20:00:00+08:00' }),
    ]);
    expect(groups.map((group) => group.label)).toEqual(['2026年12月', '2026年11月']);
    expect(groups[1].items.map((item) => item.id)).toEqual(['nov2', 'nov']);
  });
});
