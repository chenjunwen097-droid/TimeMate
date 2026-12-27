import { expect, test } from '@jest/globals';
import { EMOTION_KEYS } from '../src/assets/placeholderSpec';
import { EMOTION_LABELS } from '../src/state/statusCard';
import { getWarmMood } from '../src/theme/warmGlass';

test('the picker and full-width state card use the same 12 distinct moods', () => {
  expect(EMOTION_KEYS.map(key => getWarmMood(key).center)).toEqual([
    '#5A4228', '#654128', '#603C3B', '#34483D', '#59492F', '#4F4536',
    '#48433E', '#3C4350', '#404451', '#5B4032', '#613B35', '#41404D',
  ]);
  expect(EMOTION_LABELS[EMOTION_KEYS[5]]).toBe('惬意');
  expect(getWarmMood('heartbroken')).toMatchObject({
    rim: '#A8C8E4', labelText: '#C6E1F7',
  });
  expect(getWarmMood('missing').gradient[1]).toBe('#603C3BDB');
  expect(getWarmMood('calm').gradient[1]).toBe('#34483DDB');
});

test.each([null, undefined, '烦恼', 'constructor', ''])('no invented mood for %p', key => {
  expect(getWarmMood(key).center).toBe('#47312C');
});
