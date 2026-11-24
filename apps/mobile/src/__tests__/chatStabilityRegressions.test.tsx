import {
  computeSmartListOverlap,
  resolveComposerDockBottomPadding,
} from '@/components/keyboardSync';
import { computeComposerPanelTargetHeight } from '@/messages/components/MessageComposer';

describe('chat stability and sparse-chat regressions', () => {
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
    // During emoji -> keyboard switch, keyboardVisible is false and panel is null,
    // but reservedPanelHeight > 0 so activeOrReserved is true => padding stays 8 (no jump to 34).
    expect(resolveComposerDockBottomPadding(34, true)).toBe(8);
    expect(resolveComposerDockBottomPadding(34, false)).toBe(34);
  });

  it('keeps add panel height equal to keyboard height to prevent toolbar drop', () => {
    expect(computeComposerPanelTargetHeight('add', 312, false)).toBe(312);
    expect(computeComposerPanelTargetHeight('emoji', 312, false)).toBe(312);
  });
});
