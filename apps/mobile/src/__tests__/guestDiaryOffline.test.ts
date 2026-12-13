import { resolveAppReady } from '@/utils/appReady';
import { capList, MAX_LIST_ITEMS } from '@/utils/listCap';
import { formatLocalIsoDate, isValidIsoDate } from '@/utils/localDate';
import { resolveOfflineCouple } from '@/couples/offlineCouple';

describe('diary local timezone date', () => {
  it('uses local calendar date, not UTC (Shanghai early morning)', () => {
    // 2026-12-13 00:30 Asia/Shanghai == 2026-12-12 UTC
    const date = new Date('2026-12-12T16:30:00Z');
    const expected = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    expect(formatLocalIsoDate(date)).toBe(expected);
    if (process.env.TZ === 'Asia/Shanghai') {
      expect(formatLocalIsoDate(date)).toBe('2026-12-13');
    }
  });
  it('rejects impossible dates', () => {
    expect(isValidIsoDate('2026-02-31')).toBe(false);
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('not-a-date')).toBe(false);
  });
});

describe('I20 font fallback', () => {
  it('ready when fonts loaded, errored, or timed out', () => {
    expect(resolveAppReady({ fontsLoaded: true })).toBe(true);
    expect(resolveAppReady({ fontsLoaded: false, fontError: new Error('x') })).toBe(true);
    expect(resolveAppReady({ fontsLoaded: false, fontTimedOut: true })).toBe(true);
    expect(resolveAppReady({ fontsLoaded: false })).toBe(false);
  });
});

describe('list cap (client side)', () => {
  it('caps unbounded lists', () => {
    const items = Array.from({ length: MAX_LIST_ITEMS + 50 }, (_, i) => i);
    expect(capList(items)).toHaveLength(MAX_LIST_ITEMS);
    expect(capList([1, 2])).toEqual([1, 2]);
  });
});

describe('I18 offline paired cold start', () => {
  const couple = { id: 'c1', partner: { id: 'u2' } } as never;
  it('uses cached couple only for the same user', () => {
    expect(
      resolveOfflineCouple({ userId: 'u1', couple }, 'u1'),
    ).toBe(couple);
    expect(resolveOfflineCouple({ userId: 'u1', couple }, 'u2')).toBeNull();
    expect(resolveOfflineCouple(null, 'u1')).toBeNull();
    expect(resolveOfflineCouple({ userId: 'u1', couple }, null)).toBeNull();
  });
});
