import { expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const home = readFileSync(join(__dirname, '..', 'app', '(tabs)', 'index.tsx'), 'utf8');
const buttons = readFileSync(join(__dirname, '..', 'src', 'components', 'Buttons.tsx'), 'utf8');

test('status card modal header shows owner avatar and mood only, no 我的状态卡 title', () => {
  const modal = home.slice(home.indexOf('Opaque Polaroid Detail Modal'));
  expect(modal).not.toContain('我的状态卡');
  expect(modal).not.toContain('TA 的状态卡');
  // Avatar at top-left of the expanded card, own or partner.
  expect(modal).toContain('<StatusAvatar');
  expect(modal).toContain('selectedCard.isOwn ? user?.avatarUrl : couple?.partnerAvatarUrl');
  // Mood + remaining time stay.
  expect(modal).toContain('EMOTION_LABELS[selectedCard.card.emotion]');
  expect(modal).toContain('getRemainingHoursLabel(selectedCard.card)');
});

test('status card modal action buttons use opaque faces (no underlying text ghosting)', () => {
  const modal = home.slice(home.indexOf('Opaque Polaroid Detail Modal'));
  const actions = modal.slice(0, modal.indexOf('AUDIT-15: two-step'));
  expect(actions.match(/opaqueFace/g)?.length).toBeGreaterThanOrEqual(3);
});

test('IconButton top border is not the transparent dark rim highlight', () => {
  expect(buttons).not.toContain('borderTopColor: tokens.cardRimHighlight');
});
