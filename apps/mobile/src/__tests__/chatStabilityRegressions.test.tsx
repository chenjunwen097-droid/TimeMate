import {
  computeComposerShiftY,
  computeSmartListOverlap,
  resolveComposerDockBottomPadding,
} from '@/components/keyboardSync';
import {
  computeComposerPanelTargetHeight,
  INITIAL_COMPOSER_STATE,
  isComposerBottomActive,
} from '@/messages/composerStateMachine';

describe('chat stability and sparse-chat regressions', () => {
  it('absorbs safeAreaBottom smoothly on the UI thread without layout jumps', () => {
    expect(computeComposerShiftY(0, 34)).toBe(0);
    expect(computeComposerShiftY(30, 34)).toBe(-17);
    expect(computeComposerShiftY(312, 34)).toBe(-286);
    expect(computeComposerShiftY(312, 0)).toBe(-312);
    expect(computeComposerShiftY(10, 34)).toBeLessThan(0);
  });
  it('keeps sparse chat stationary (0px shift) when real measured content fits above keyboard', () => {
    // 2 messages (~180px total) in a 620px viewport with a 300px keyboard:
    // available space above keyboard = 320px > 180px => 0px shift.
    expect(computeSmartListOverlap(300, 620, 180)).toBe(0);
    // Partial overlap (420px content > 320px available) => shifts by exact 100px overlap.
    expect(computeSmartListOverlap(300, 620, 420)).toBe(100);
    // Full chat (800px content) => caps at full activeOffset (300px).
    expect(computeSmartListOverlap(300, 620, 800)).toBe(300);
  });

  it('keeps composerDock bottom padding constant at 8 during keyboard/panel handoff', () => {
    expect(
      isComposerBottomActive(
        { mode: 'keyboard', holdSlot: 'emoji', instantSwap: true },
        false,
      ),
    ).toBe(true);
    expect(isComposerBottomActive(INITIAL_COMPOSER_STATE, false)).toBe(false);
    expect(resolveComposerDockBottomPadding(34, true)).toBe(8);
    expect(resolveComposerDockBottomPadding(34, false)).toBe(34);
  });

  it('keeps toolbar and emoji panel height equal to keyboard height to prevent toolbar drop', () => {
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'toolbar', holdSlot: null, instantSwap: false },
        312,
      ),
    ).toBe(312);
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'emoji', holdSlot: null, instantSwap: false },
        312,
      ),
    ).toBe(312);
    expect(
      computeComposerPanelTargetHeight(
        { mode: 'keyboard', holdSlot: 'toolbar', instantSwap: true },
        312,
      ),
    ).toBe(312);
  });
});
