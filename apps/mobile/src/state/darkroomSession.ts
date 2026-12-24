import {
  normalizeDarkroomSourceId,
  POLAROID_NOTE_MAX_CHARS,
  type DarkroomPrintSourceType,
  type RoomPrintDto,
} from './room';

/**
 * Darkroom draft state as one session with an explicit reset table.
 *
 * Reset rules (the table the red tests pin down):
 * - close: EVERYTHING resets; reopening starts from a blank draft and
 *   any in-flight commit generation is invalidated.
 * - switchTab: selection, photo, note, dims, held-to-light, errors reset.
 * - selectMemory/selectUpload: held-to-light and errors reset; note is
 *   replaced by the new source's suggestion (never carried across).
 */
export interface DarkroomSession {
  sourceType: DarkroomPrintSourceType;
  selectedSourceId: string | null;
  photoUrl: string | null;
  rawDims: { width: number; height: number };
  note: string;
  errorHint: string | null;
  statusMessage: string | null;
  developing: boolean;
  heldToLight: boolean;
  commitGeneration: number;
}

export function createDarkroomSession(): DarkroomSession {
  return {
    sourceType: 'upload',
    selectedSourceId: null,
    photoUrl: null,
    rawDims: { width: 1600, height: 1200 },
    note: '',
    errorHint: null,
    statusMessage: null,
    developing: false,
    heldToLight: false,
    commitGeneration: 0,
  };
}

export type DarkroomSessionEvent =
  | { type: 'close' }
  | { type: 'switchTab'; sourceType: DarkroomPrintSourceType }
  | { type: 'selectUpload'; photoUrl: string; width: number; height: number }
  | {
      type: 'selectMemory';
      sourceId: string;
      photoUrl: string;
      suggestedNote: string;
      width?: number;
      height?: number;
    }
  | { type: 'setNote'; note: string }
  | { type: 'setError'; message: string | null }
  | { type: 'setStatus'; message: string | null }
  | { type: 'setHeldToLight'; held: boolean }
  | { type: 'beginCommit' }
  | { type: 'endCommit'; generation: number };

export function reduceDarkroomSession(
  state: DarkroomSession,
  event: DarkroomSessionEvent,
): DarkroomSession {
  switch (event.type) {
    case 'close':
      return {
        ...createDarkroomSession(),
        commitGeneration: state.commitGeneration + 1,
      };
    case 'switchTab':
      return {
        ...createDarkroomSession(),
        sourceType: event.sourceType,
        commitGeneration: state.commitGeneration,
      };
    case 'selectUpload':
      return {
        ...state,
        sourceType: 'upload',
        selectedSourceId: null,
        photoUrl: event.photoUrl,
        rawDims: { width: event.width, height: event.height },
        note: '',
        errorHint: null,
        statusMessage: null,
        heldToLight: false,
      };
    case 'selectMemory':
      return {
        ...state,
        sourceType: 'memory',
        selectedSourceId: normalizeDarkroomSourceId(event.sourceId),
        photoUrl: event.photoUrl,
        rawDims: {
          width: event.width ?? 1600,
          height: event.height ?? 1200,
        },
        note: event.suggestedNote.slice(0, POLAROID_NOTE_MAX_CHARS),
        errorHint: null,
        statusMessage: null,
        heldToLight: false,
      };
    case 'setNote':
      return { ...state, note: event.note.slice(0, POLAROID_NOTE_MAX_CHARS) };
    case 'setError':
      return { ...state, errorHint: event.message };
    case 'setStatus':
      return { ...state, statusMessage: event.message };
    case 'setHeldToLight':
      return { ...state, heldToLight: event.held };
    case 'beginCommit':
      return {
        ...state,
        developing: true,
        errorHint: null,
        statusMessage: '暗房安全灯显影中…',
        commitGeneration: state.commitGeneration + 1,
      };
    case 'endCommit':
      if (event.generation !== state.commitGeneration) return state;
      return { ...state, developing: false };
    default:
      return state;
  }
}

export interface DarkroomMemoryChoice {
  sourceId: string;
  body: string;
  photoUrl: string;
  alreadyOnWall: boolean;
  /** e.g. "TA的状态卡 · 12月24日" for the thumbnail row. */
  subtitle: string;
}

function darkroomChoiceSubtitle(title?: string, createdAt?: string): string {
  const owner = title?.replace(/片$/, '') || '共同回忆';
  const parsed = createdAt ? new Date(createdAt) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return owner;
  return `${owner} · ${parsed.getMonth() + 1}月${parsed.getDate()}日`;
}

/**
 * Darkroom source list from common memories: photo entries only (history
 * status cards arrive through here), never truncated, duplicates marked
 * so the same photo cannot be hung twice by accident.
 */
export function darkroomMemoryChoices(
  items: readonly {
    sourceId: string;
    body: string;
    photoUrl: string | null;
    title?: string;
    createdAt?: string;
  }[],
  prints: readonly RoomPrintDto[],
): DarkroomMemoryChoice[] {
  const onWall = new Set(
    prints
      .map((p) => normalizeDarkroomSourceId(p.sourceId))
      .filter((id): id is string => id !== null),
  );
  const choices: DarkroomMemoryChoice[] = [];
  for (const item of items) {
    if (!item.photoUrl) continue;
    const sourceId = normalizeDarkroomSourceId(item.sourceId);
    if (!sourceId) continue;
    choices.push({
      sourceId,
      body: item.body,
      photoUrl: item.photoUrl,
      alreadyOnWall: onWall.has(sourceId),
      subtitle: darkroomChoiceSubtitle(item.title, item.createdAt),
    });
  }
  return choices;
}
