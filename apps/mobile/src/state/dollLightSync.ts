import type { DollLightState } from '../theme/tokens';
import { DOLL_LIGHT_KIND, clampBrightnessPercent } from './dollLight';

export interface DollLightSnapshot {
  myState: DollLightState;
  dndEnabled: boolean;
  brightnessPercent: number;
  /** 想念事件层：发送 miss 不覆盖底层真状态。 */
  eventState?: 'miss';
}

export interface DollLightPayload {
  state: DollLightState;
  dnd_enabled: boolean;
  brightness_percent: number;
}

export type DollLightSyncOutcome =
  | { status: 'synced' }
  | { status: 'local' }
  | { status: 'failed'; message: string };

export const DOLL_LIGHT_SYNC_FAILED_MESSAGE = '灯语没有同步成功，已恢复之前的状态，请检查网络后重试。';

export function buildDollLightPayload(snapshot: DollLightSnapshot): DollLightPayload {
  return {
    state: snapshot.eventState ?? snapshot.myState,
    dnd_enabled: snapshot.dndEnabled,
    brightness_percent: clampBrightnessPercent(snapshot.brightnessPercent),
  };
}

/**
 * Optimistic apply, server confirmation, rollback on failure. Guest/unpaired
 * stay local-only and never post (honest demo, no fake sync claim).
 */
export async function syncDollLightConfirmed(deps: {
  tier: string;
  previous: DollLightSnapshot;
  next: DollLightSnapshot;
  apply: (snapshot: DollLightSnapshot) => void;
  post?: (body: DollLightPayload) => Promise<unknown>;
}): Promise<DollLightSyncOutcome> {
  deps.apply(deps.next);
  if (deps.tier !== 'paired' || !deps.post) {
    return { status: 'local' };
  }
  try {
    await deps.post(buildDollLightPayload(deps.next));
    return { status: 'synced' };
  } catch {
    deps.apply(deps.previous);
    return { status: 'failed', message: DOLL_LIGHT_SYNC_FAILED_MESSAGE };
  }
}

/** Server enum (incl. legacy aliases) → frontend state. */
export function mapServerDollState(raw: unknown): DollLightState | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (s === 'bedtime') return 'presleep';
  if (s === 'offline') return 'lost';
  if (s === 'waiting') return 'idle';
  if (s === 'night') return 'dnd';
  const known: DollLightState[] = ['home', 'out', 'presleep', 'sleep', 'miss', 'lost', 'idle', 'dnd'];
  return known.includes(s as DollLightState) ? (s as DollLightState) : null;
}

export interface DollLightRestore {
  mine: DollLightSnapshot | null;
  partner: { state: DollLightState; dndEnabled: boolean } | null;
}

function truthy(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

/**
 * Split GET /doll/light rows into own snapshot + partner display state.
 * Partner absent (never set) stays null so home honestly shows 待同步.
 * A stored miss event never restores as the underlying state.
 */
export function parseDollLightRows(
  rows: Array<Record<string, unknown>>,
  myUserId: string,
): DollLightRestore {
  let mine: DollLightSnapshot | null = null;
  let partner: DollLightRestore['partner'] = null;
  for (const row of rows) {
    const ownerId = String(row.user_id ?? row.userId ?? '');
    const state = mapServerDollState(row.state);
    if (!ownerId || !state) continue;
    const dndEnabled = truthy(row.dnd_enabled ?? row.dndEnabled);
    if (ownerId === myUserId) {
      if (DOLL_LIGHT_KIND[state] === 'state') {
        const brightness = Number(row.brightness_percent ?? row.brightnessPercent);
        mine = {
          myState: state,
          dndEnabled,
          brightnessPercent: Number.isFinite(brightness) ? clampBrightnessPercent(brightness) : 80,
        };
      }
    } else {
      partner = { state, dndEnabled };
    }
  }
  return { mine, partner };
}
