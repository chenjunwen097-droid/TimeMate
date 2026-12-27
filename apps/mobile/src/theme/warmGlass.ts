import { isKnownMood } from '../state/statusCard';
import type { EmotionKey } from '../assets/placeholderSpec';

// 暖光玻璃 V1.0. Only the material changes when switching appearance.
export const warmGlass = {
  color: {
    canvas: '#2F1A16',
    canvasBottom: '#21110F',
    rosewood: '#4E2C24',
    warmGlow: '#BB774B',
    cocoaGlass: '#604037',
    roseGlass: '#784B3F',
    honeyGlass: '#755035',
    neutralGlass: '#47312C',
    reading: '#3D2925',
    deepInset: '#301D19',
    honey: '#FFBF5D',
    honeyTop: '#FFD98A',
    honeyBottom: '#F4A53D',
    action: '#FFD17B',
    actionPressed: '#F0AE4F',
    buttonText: '#29170F',
    textPrimary: '#FFF4E9',
    textSecondary: '#E6CABB',
    textMuted: '#D2B4A3',
    textDisabled: '#A58A7E',
    icon: '#D7B6A4',
    rim: '#E9AE88',
    rimSpecular: '#FFE4CE',
    rimInner: '#FFD1AD',
    divider: '#AB7864',
    mint: '#70B99A',
    mintText: '#C0E4CF',
    guardOff: '#160D0C',
    sadBase: '#404451',
    sadRim: '#A8C8E4',
    sadText: '#C6E1F7',
    calmBand: '#314B43',
    attentionBand: '#62482D',
    tensionBand: '#643D39',
    error: '#F0B2A2',
    disabled: '#604941',
  },
  glass: ['rgba(126,84,71,0.51)', 'rgba(96,64,55,0.58)', 'rgba(84,53,46,0.59)', 'rgba(123,80,65,0.48)'],
  strong: ['rgba(141,92,76,0.60)', 'rgba(94,58,48,0.72)', 'rgba(79,44,37,0.64)', 'rgba(153,94,73,0.58)'],
  rose: ['rgba(140,84,70,0.66)', 'rgba(120,75,63,0.68)', 'rgba(96,55,47,0.65)'],
  honey: ['rgba(144,97,58,0.60)', 'rgba(117,80,53,0.64)', 'rgba(94,58,39,0.70)'],
  reading: ['rgba(68,45,39,0.93)', 'rgba(61,41,37,0.90)'],
  neutral: ['rgba(83,57,51,0.82)', 'rgba(71,49,44,0.86)', 'rgba(78,53,48,0.79)'],
  edge: ['rgba(255,228,206,0.86)', 'rgba(233,174,136,0.55)', 'rgba(255,209,173,0.72)'],
} as const;

function mood(center: string, rim: string, labelText: string) {
  return { center, rim, labelText, gradient: [center + 'CC', center + 'DB', center + 'E6'] as const };
}

// Use actual picker IDs: sad is 委屈, heartbroken is 伤心.
const warmMoods = {
  joy: mood('#5A4228', '#D5AB69', '#FFE0AC'),
  excited: mood('#654128', '#E4A86C', '#FFE0BF'),
  missing: mood('#603C3B', '#CC928B', '#F7CCC5'),
  calm: mood('#34483D', '#9ABDA6', '#CBE8D3'),
  expecting: mood('#59492F', '#D6B879', '#F9E2B2'),
  cozy: mood('#4F4536', '#C2AE91', '#F0DCC2'),
  tired: mood('#48433E', '#A89C8F', '#E7D8C9'),
  sad: mood('#3C4350', '#9EABC7', '#D7E1F3'),
  heartbroken: mood('#404451', '#A8C8E4', '#C6E1F7'),
  anxious: mood('#5B4032', '#C79A7C', '#F6D1B3'),
  angry: mood('#613B35', '#D29A8D', '#FFD2C8'),
  confused: mood('#41404D', '#A6ABCB', '#E1E2F4'),
} satisfies Record<EmotionKey, ReturnType<typeof mood>>;
const neutral = mood(warmGlass.color.neutralGlass, warmGlass.color.rim, warmGlass.color.textSecondary);

export function getWarmMood(value?: string | null) {
  return isKnownMood(value) ? warmMoods[value] : neutral;
}
