import { expect, test } from '@jest/globals';
import {
  buildDollLightPayload,
  mapServerDollState,
  parseDollLightRows,
  syncDollLightConfirmed,
  type DollLightSnapshot,
} from '../src/state/dollLightSync';
import { resolvePartnerLamp } from '../src/state/dollLight';

const previous: DollLightSnapshot = { myState: 'home', dndEnabled: false, brightnessPercent: 80 };
const next: DollLightSnapshot = { myState: 'presleep', dndEnabled: true, brightnessPercent: 60 };

test('paired selection posts state, dnd and brightness and confirms', async () => {
  const applied: DollLightSnapshot[] = [];
  const bodies: unknown[] = [];
  const outcome = await syncDollLightConfirmed({
    tier: 'paired',
    previous,
    next,
    apply: (s) => applied.push(s),
    post: async (body) => {
      bodies.push(body);
    },
  });
  expect(outcome.status).toBe('synced');
  expect(bodies).toEqual([{ state: 'presleep', dnd_enabled: true, brightness_percent: 60 }]);
  expect(applied).toEqual([next]);
});

test('paired failure rolls back to previous snapshot', async () => {
  const applied: DollLightSnapshot[] = [];
  const outcome = await syncDollLightConfirmed({
    tier: 'paired',
    previous,
    next,
    apply: (s) => applied.push(s),
    post: async () => {
      throw new Error('offline');
    },
  });
  expect(outcome.status).toBe('failed');
  expect(applied).toEqual([next, previous]);
});

test('guest and unpaired never post, stay local', async () => {
  for (const tier of ['guest', 'unpaired']) {
    let posts = 0;
    const outcome = await syncDollLightConfirmed({
      tier,
      previous,
      next,
      apply: () => {},
      post: async () => {
        posts += 1;
      },
    });
    expect(outcome.status).toBe('local');
    expect(posts).toBe(0);
  }
});

test('miss payload is an event and keeps underlying state fields', () => {
  expect(buildDollLightPayload({ ...previous, eventState: 'miss' })).toEqual({
    state: 'miss',
    dnd_enabled: false,
    brightness_percent: 80,
  });
});

test('restore parses own and partner rows, partner unknown when absent', () => {
  const rows = [
    { user_id: 'me', state: 'presleep', dnd_enabled: 1, brightness_percent: 55 },
    { user_id: 'ta', state: 'bedtime', dnd_enabled: 0, brightness_percent: 70 },
  ];
  expect(parseDollLightRows(rows, 'me')).toEqual({
    mine: { myState: 'presleep', dndEnabled: true, brightnessPercent: 55 },
    partner: { state: 'presleep', dndEnabled: false },
  });
  expect(parseDollLightRows([rows[0]], 'me').partner).toBeNull();
  // A stored miss event never becomes the restored underlying state.
  expect(
    parseDollLightRows([{ user_id: 'me', state: 'miss', dnd_enabled: 0, brightness_percent: 80 }], 'me')
      .mine,
  ).toBeNull();
});

test('server aliases map and partner dnd shows 守夜 on home', () => {
  expect(mapServerDollState('bedtime')).toBe('presleep');
  expect(mapServerDollState('night')).toBe('dnd');
  expect(mapServerDollState('bogus')).toBeNull();
  expect(resolvePartnerLamp('paired', 'presleep', true, true)).toEqual({
    dotState: 'dnd',
    label: 'TA · 守夜',
  });
  expect(resolvePartnerLamp('paired', 'presleep', true, false)).toEqual({
    dotState: 'presleep',
    label: 'TA · 睡前',
  });
});
