import {
  computeComposerPanelTargetHeight,
  type ComposerState,
  getVisiblePanelSlot,
  INITIAL_COMPOSER_STATE,
  isComposerBottomActive,
  reduceComposerState,
} from '@/messages/composerStateMachine';

describe('composerStateMachine', () => {
  it('starts in none mode with no holdSlot and no instantSwap', () => {
    expect(INITIAL_COMPOSER_STATE).toEqual({
      mode: 'none',
      holdSlot: null,
      instantSwap: false,
    });
    expect(getVisiblePanelSlot(INITIAL_COMPOSER_STATE)).toBeNull();
    expect(computeComposerPanelTargetHeight(INITIAL_COMPOSER_STATE, 300)).toBe(0);
    expect(isComposerBottomActive(INITIAL_COMPOSER_STATE, false)).toBe(false);
  });

  it('transitions from none to keyboard, voice, emoji, and toolbar', () => {
    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_INPUT' }),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: false },
      effect: 'focus_input',
    });

    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_VOICE_TOGGLE' }),
    ).toEqual({
      state: { mode: 'voice', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_EMOJI_TOGGLE' }),
    ).toEqual({
      state: { mode: 'emoji', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_TOOLBAR_TOGGLE' }),
    ).toEqual({
      state: { mode: 'toolbar', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'DISMISS_ALL' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });
  });

  it('locks instantSwap when switching from keyboard to emoji or toolbar', () => {
    const keyboardState: ComposerState = {
      mode: 'keyboard',
      holdSlot: null,
      instantSwap: false,
    };

    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_INPUT' }),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: false },
      effect: 'none',
    });

    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_VOICE_TOGGLE' }),
    ).toEqual({
      state: { mode: 'voice', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_EMOJI_TOGGLE' }),
    ).toEqual({
      state: { mode: 'emoji', holdSlot: null, instantSwap: true },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_TOOLBAR_TOGGLE' }),
    ).toEqual({
      state: { mode: 'toolbar', holdSlot: null, instantSwap: true },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(keyboardState, { type: 'DISMISS_ALL' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(keyboardState, { type: 'KEYBOARD_HIDE' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });
  });

  it('holds emoji slot when switching from emoji to keyboard and swaps directly to toolbar', () => {
    const emojiState: ComposerState = {
      mode: 'emoji',
      holdSlot: null,
      instantSwap: false,
    };

    const toKeyboardByInput = reduceComposerState(emojiState, {
      type: 'PRESS_INPUT',
    });
    expect(toKeyboardByInput).toEqual({
      state: { mode: 'keyboard', holdSlot: 'emoji', instantSwap: true },
      effect: 'focus_input',
    });
    expect(getVisiblePanelSlot(toKeyboardByInput.state)).toBe('emoji');
    expect(computeComposerPanelTargetHeight(toKeyboardByInput.state, 312)).toBe(312);
    expect(isComposerBottomActive(toKeyboardByInput.state, false)).toBe(true);

    expect(
      reduceComposerState(emojiState, { type: 'PRESS_EMOJI_TOGGLE' }),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: 'emoji', instantSwap: true },
      effect: 'focus_input',
    });

    expect(
      reduceComposerState(emojiState, { type: 'PRESS_TOOLBAR_TOGGLE' }),
    ).toEqual({
      state: { mode: 'toolbar', holdSlot: null, instantSwap: true },
      effect: 'none',
    });

    expect(
      reduceComposerState(emojiState, { type: 'PRESS_VOICE_TOGGLE' }),
    ).toEqual({
      state: { mode: 'voice', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(emojiState, { type: 'DISMISS_ALL' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });

    expect(
      reduceComposerState(emojiState, { type: 'KEYBOARD_HIDE' }).state,
    ).toEqual(emojiState);
  });

  it('switches from toolbar back to keyboard when tapping + again and holds toolbar slot', () => {
    const toolbarState: ComposerState = {
      mode: 'toolbar',
      holdSlot: null,
      instantSwap: false,
    };

    expect(
      reduceComposerState(toolbarState, { type: 'PRESS_INPUT' }),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: 'toolbar', instantSwap: true },
      effect: 'focus_input',
    });

    const toggleAgain = reduceComposerState(toolbarState, {
      type: 'PRESS_TOOLBAR_TOGGLE',
    });
    expect(toggleAgain).toEqual({
      state: { mode: 'keyboard', holdSlot: 'toolbar', instantSwap: true },
      effect: 'focus_input',
    });
    expect(getVisiblePanelSlot(toggleAgain.state)).toBe('toolbar');
    expect(computeComposerPanelTargetHeight(toggleAgain.state, 312)).toBe(312);

    expect(
      reduceComposerState(toolbarState, { type: 'PRESS_EMOJI_TOGGLE' }),
    ).toEqual({
      state: { mode: 'emoji', holdSlot: null, instantSwap: true },
      effect: 'none',
    });

    expect(
      reduceComposerState(toolbarState, { type: 'PRESS_VOICE_TOGGLE' }),
    ).toEqual({
      state: { mode: 'voice', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(toolbarState, { type: 'DISMISS_ALL' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });

    expect(
      reduceComposerState(toolbarState, { type: 'KEYBOARD_HIDE' }).state,
    ).toEqual(toolbarState);
  });

  it('allows switching from voice to keyboard, emoji, toolbar, or none', () => {
    const voiceState: ComposerState = {
      mode: 'voice',
      holdSlot: null,
      instantSwap: false,
    };

    expect(
      reduceComposerState(voiceState, { type: 'PRESS_VOICE_TOGGLE' }),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: false },
      effect: 'focus_input',
    });

    expect(
      reduceComposerState(voiceState, { type: 'PRESS_EMOJI_TOGGLE' }),
    ).toEqual({
      state: { mode: 'emoji', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(voiceState, { type: 'PRESS_TOOLBAR_TOGGLE' }),
    ).toEqual({
      state: { mode: 'toolbar', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });

    expect(
      reduceComposerState(voiceState, { type: 'DISMISS_ALL' }),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });
  });

  it('clears holdSlot on KEYBOARD_SHOW and handles CLOSE_PANEL_ONLY and REQUEST_FOCUS', () => {
    const holdingEmoji: ComposerState = {
      mode: 'keyboard',
      holdSlot: 'emoji',
      instantSwap: true,
    };
    const shown = reduceComposerState(holdingEmoji, { type: 'KEYBOARD_SHOW' });
    expect(shown).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: true },
      effect: 'none',
    });
    expect(computeComposerPanelTargetHeight(shown.state, 312)).toBe(0);
    expect(isComposerBottomActive(shown.state, true)).toBe(true);

    expect(
      reduceComposerState(
        { mode: 'toolbar', holdSlot: null, instantSwap: true },
        { type: 'CLOSE_PANEL_ONLY' },
      ),
    ).toEqual({
      state: { mode: 'none', holdSlot: null, instantSwap: false },
      effect: 'none',
    });

    expect(
      reduceComposerState(
        { mode: 'emoji', holdSlot: null, instantSwap: false },
        { type: 'REQUEST_FOCUS' },
      ),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: 'emoji', instantSwap: true },
      effect: 'focus_input',
    });

    expect(
      reduceComposerState(
        { mode: 'voice', holdSlot: null, instantSwap: false },
        { type: 'REQUEST_FOCUS' },
      ),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: false },
      effect: 'focus_input',
    });
  });

  it('no-ops disabled capabilities for emoji, toolbar, and voice', () => {
    const minimalCaps = { voice: true, emoji: false, toolbar: false };
    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_EMOJI_TOGGLE' }, minimalCaps),
    ).toEqual({ state: INITIAL_COMPOSER_STATE, effect: 'none' });
    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_TOOLBAR_TOGGLE' }, minimalCaps),
    ).toEqual({ state: INITIAL_COMPOSER_STATE, effect: 'none' });

    const keyboardState: ComposerState = {
      mode: 'keyboard',
      holdSlot: null,
      instantSwap: false,
    };
    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_EMOJI_TOGGLE' }, minimalCaps),
    ).toEqual({ state: keyboardState, effect: 'none' });
    expect(
      reduceComposerState(keyboardState, { type: 'PRESS_TOOLBAR_TOGGLE' }, minimalCaps),
    ).toEqual({ state: keyboardState, effect: 'none' });

    const toVoice = reduceComposerState(
      keyboardState,
      { type: 'PRESS_VOICE_TOGGLE' },
      minimalCaps,
    );
    expect(toVoice).toEqual({
      state: { mode: 'voice', holdSlot: null, instantSwap: false },
      effect: 'dismiss_keyboard',
    });
    expect(
      reduceComposerState(toVoice.state, { type: 'PRESS_EMOJI_TOGGLE' }, minimalCaps),
    ).toEqual({ state: toVoice.state, effect: 'none' });
    expect(
      reduceComposerState(toVoice.state, { type: 'PRESS_VOICE_TOGGLE' }, minimalCaps),
    ).toEqual({
      state: { mode: 'keyboard', holdSlot: null, instantSwap: false },
      effect: 'focus_input',
    });

    const noVoiceCaps = { voice: false, emoji: false, toolbar: false };
    expect(
      reduceComposerState(INITIAL_COMPOSER_STATE, { type: 'PRESS_VOICE_TOGGLE' }, noVoiceCaps),
    ).toEqual({ state: INITIAL_COMPOSER_STATE, effect: 'none' });
  });
});
