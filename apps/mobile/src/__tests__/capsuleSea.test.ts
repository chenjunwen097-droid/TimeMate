import {
  bottleColorForState,
  bottleHeightForDuration,
  capsuleBottleFromMemory,
  capsuleLayerFor,
  classifyCapsuleSea,
  formatCapsuleDate,
  formatCapsuleDuration,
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

describe('bottleColorForState', () => {
  it('uses the spec palette per state and mode', () => {
    expect(bottleColorForState('unopened', true)).toBe('#FFB864');
    expect(bottleColorForState('unopened', false)).toBe('#FFB864');
    expect(bottleColorForState('opened', true)).toBe('#7C9FD6');
    expect(bottleColorForState('opened', false)).toBe('#5A82BD');
    expect(bottleColorForState('listened', true)).toBe('#6FCB9A');
    expect(bottleColorForState('listened', false)).toBe('#3D9174');
    expect(bottleColorForState('archived', true)).toBe('#E07A6B');
    expect(bottleColorForState('archived', false)).toBe('#CC6556');
  });
});

describe('capsuleLayerFor / classifyCapsuleSea', () => {
  it('places unopened capsules younger than 72h on the surface', () => {
    expect(capsuleLayerFor(bottle(), NOW)).toBe('surface');
    expect(
      capsuleLayerFor(
        bottle({ createdAt: new Date(NOW - 72 * 60 * 60 * 1000).toISOString() }),
        NOW,
      ),
    ).toBe('surface');
  });

  it('places opened-but-unlistened capsules younger than 7 days in the shallows', () => {
    expect(
      capsuleLayerFor(
        bottle({
          opened: true,
          createdAt: new Date(NOW - 2 * 24 * 60 * 60 * 1000).toISOString(),
        }),
        NOW,
      ),
    ).toBe('shallows');
  });

  it('sinks archived, listened, stale-opened, stale-unopened and 30d+ capsules', () => {
    expect(capsuleLayerFor(bottle({ archived: true }), NOW)).toBe('seabed');
    expect(capsuleLayerFor(bottle({ listened: true }), NOW)).toBe('seabed');
    expect(
      capsuleLayerFor(
        bottle({
          opened: true,
          createdAt: new Date(NOW - 8 * 24 * 60 * 60 * 1000).toISOString(),
        }),
        NOW,
      ),
    ).toBe('seabed');
    expect(
      capsuleLayerFor(
        bottle({ createdAt: new Date(NOW - 4 * 24 * 60 * 60 * 1000).toISOString() }),
        NOW,
      ),
    ).toBe('seabed');
    expect(
      capsuleLayerFor(
        bottle({ createdAt: new Date(NOW - 31 * 24 * 60 * 60 * 1000).toISOString() }),
        NOW,
      ),
    ).toBe('seabed');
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
          createdAt: new Date(NOW - 2 * 24 * 60 * 60 * 1000).toISOString(),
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
});
