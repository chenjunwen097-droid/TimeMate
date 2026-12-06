export type ComposerPanelMode = 'none' | 'keyboard' | 'emoji' | 'toolbar' | 'voice';
export type ComposerPanelSlot = 'emoji' | 'toolbar';
export type ComposerEffect = 'none' | 'focus_input' | 'dismiss_keyboard';

export interface ComposerCapabilities {
  voice?: boolean;
  emoji?: boolean;
  toolbar?: boolean;
}

export interface ComposerState {
  mode: ComposerPanelMode;
  holdSlot: ComposerPanelSlot | null;
  instantSwap: boolean;
}

export type ComposerEvent =
  | { type: 'PRESS_INPUT' }
  | { type: 'PRESS_VOICE_TOGGLE' }
  | { type: 'PRESS_EMOJI_TOGGLE' }
  | { type: 'PRESS_TOOLBAR_TOGGLE' }
  | { type: 'DISMISS_ALL' }
  | { type: 'CLOSE_PANEL_ONLY' }
  | { type: 'REQUEST_FOCUS' }
  | { type: 'KEYBOARD_SHOW' }
  | { type: 'KEYBOARD_HIDE' };

export interface ComposerTransition {
  state: ComposerState;
  effect: ComposerEffect;
}

export const INITIAL_COMPOSER_STATE: ComposerState = {
  mode: 'none',
  holdSlot: null,
  instantSwap: false,
};

function stateOf(
  mode: ComposerPanelMode,
  holdSlot: ComposerPanelSlot | null = null,
  instantSwap = false,
): ComposerState {
  return { mode, holdSlot, instantSwap };
}

function transitionToKeyboard(current: ComposerState): ComposerTransition {
  if (current.mode === 'keyboard') {
    return { state: current, effect: 'none' };
  }
  if (current.mode === 'emoji' || current.mode === 'toolbar') {
    return {
      state: stateOf('keyboard', current.mode, true),
      effect: 'focus_input',
    };
  }
  return {
    state: stateOf('keyboard', null, false),
    effect: 'focus_input',
  };
}

function transitionToPanel(
  current: ComposerState,
  target: ComposerPanelSlot,
): ComposerTransition {
  if (current.mode === target) {
    return transitionToKeyboard(current);
  }
  if (current.mode === 'emoji' || current.mode === 'toolbar') {
    return {
      state: stateOf(target, null, true),
      effect: 'none',
    };
  }
  const fromKeyboard = current.mode === 'keyboard';
  return {
    state: stateOf(target, null, fromKeyboard),
    effect: 'dismiss_keyboard',
  };
}

/**
 * Pure state machine governing all bottom composer panel, keyboard, and voice transitions.
 * Eliminates competing booleans and setTimeout races during keyboard <-> panel handoffs.
 */
export function reduceComposerState(
  current: ComposerState,
  event: ComposerEvent,
  capabilities?: ComposerCapabilities,
): ComposerTransition {
  const voiceEnabled = capabilities?.voice ?? true;
  const emojiEnabled = capabilities?.emoji ?? true;
  const toolbarEnabled = capabilities?.toolbar ?? true;

  switch (event.type) {
    case 'PRESS_INPUT':
      return transitionToKeyboard(current);

    case 'REQUEST_FOCUS': {
      const transition = transitionToKeyboard(current);
      return current.mode === 'keyboard'
        ? { state: transition.state, effect: 'focus_input' }
        : transition;
    }

    case 'PRESS_VOICE_TOGGLE':
      if (!voiceEnabled) {
        return { state: current, effect: 'none' };
      }
      if (current.mode === 'voice') {
        return {
          state: stateOf('keyboard', null, false),
          effect: 'focus_input',
        };
      }
      return {
        state: stateOf('voice', null, false),
        effect: 'dismiss_keyboard',
      };

    case 'PRESS_EMOJI_TOGGLE':
      if (!emojiEnabled) {
        return { state: current, effect: 'none' };
      }
      return transitionToPanel(current, 'emoji');

    case 'PRESS_TOOLBAR_TOGGLE':
      if (!toolbarEnabled) {
        return { state: current, effect: 'none' };
      }
      return transitionToPanel(current, 'toolbar');

    case 'DISMISS_ALL':
      if (current.mode === 'none' && current.holdSlot === null) {
        return { state: INITIAL_COMPOSER_STATE, effect: 'none' };
      }
      return {
        state: INITIAL_COMPOSER_STATE,
        effect: current.mode === 'keyboard' ? 'dismiss_keyboard' : 'none',
      };

    case 'CLOSE_PANEL_ONLY':
      return { state: INITIAL_COMPOSER_STATE, effect: 'none' };

    case 'KEYBOARD_SHOW':
      return {
        state: stateOf('keyboard', null, true),
        effect: 'none',
      };

    case 'KEYBOARD_HIDE':
      if (current.mode === 'keyboard' && current.holdSlot === null) {
        return { state: INITIAL_COMPOSER_STATE, effect: 'none' };
      }
      return { state: current, effect: 'none' };
  }
}

export function getVisiblePanelSlot(
  state: ComposerState,
): ComposerPanelSlot | null {
  if (state.mode === 'emoji' || state.mode === 'toolbar') {
    return state.mode;
  }
  return state.holdSlot;
}

export function computeComposerPanelTargetHeight(
  state: ComposerState,
  panelHeight: number,
): number {
  return getVisiblePanelSlot(state) !== null
    ? Math.max(0, Math.round(panelHeight))
    : 0;
}

export function isComposerBottomActive(
  state: ComposerState,
  keyboardVisible: boolean,
): boolean {
  return (
    keyboardVisible ||
    state.mode === 'emoji' ||
    state.mode === 'toolbar' ||
    state.holdSlot !== null
  );
}
