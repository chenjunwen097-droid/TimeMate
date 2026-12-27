import { useId, type ReactElement } from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import type { EmotionKey } from '../assets/placeholderSpec';

export interface EmotionFaceProps {
  emotion: EmotionKey;
  size: number;
  accessibilityLabel: string;
}

// Upper light, body, shaded rim. Keep 委屈 and 伤心 in separate blue tones.
const FACE_COLORS: Record<EmotionKey, [string, string, string]> = {
  joy: ['#FFE59B', '#F6BC5D', '#DE903B'],
  excited: ['#FFE2B0', '#FFB462', '#EB8A45'],
  missing: ['#FFD8C5', '#F3AD91', '#D9816D'],
  calm: ['#DEEED9', '#ABCFB6', '#83AC97'],
  expecting: ['#FFF0BA', '#FFCB6C', '#E69A3C'],
  cozy: ['#F9EAD6', '#E6C7A1', '#C99E75'],
  tired: ['#E6D9C9', '#C1A992', '#A38A75'],
  sad: ['#C5D7ED', '#9EB1CA', '#748AA6'],
  heartbroken: ['#6D91B3', '#5C81A5', '#507599'],
  anxious: ['#FFDBB9', '#EAAE86', '#CD875E'],
  angry: ['#FFB99F', '#F08B6E', '#D16350'],
  confused: ['#CACFE4', '#9EA3BF', '#77809D'],
};

const INK = '#30221F';

// The top-right accents have their own space outside the circular silhouette.
const ACCENTS: Partial<Record<EmotionKey, ReactElement>> = {
  excited: (
    <Path d="M94 7 L96 -3 M102 11 L111 2 M106 19 L116 17"
      stroke="#EB8B37" strokeWidth={4.8} strokeLinecap="round" />
  ),
  missing: (
    <Path d="M99 19 C94 14 85 2 94 -3 Q100 -6 103 2 C113 -4 121 8 107 15 Z"
      fill="#F5776E" stroke="#FFF7ED" strokeWidth={2} />
  ),
  calm: (
    <G>
      <Path d="M94 17 C89 0 102 0 115 -5 Q119 20 94 17 Z"
        fill="#78B58E" stroke="#F5FFF2" strokeWidth={1.8} />
      <Path d="M91 20 Q98 10 107 5" stroke="#487D59" strokeWidth={3.3} fill="none" />
    </G>
  ),
  expecting: (
    <Path d="M100 -6 Q102 4 113 7 Q102 9 100 20 Q97 9 87 7 Q97 4 100 -6 Z
      M112 15 Q113 20 119 22 Q113 23 112 29 Q110 23 105 22 Q110 20 112 15 Z"
      fill="#EFA326" />
  ),
  cozy: (
    <G>
      <Path d="M110 8 C121 5 118 18 108 16 M98 4 C102 1 95 0 99 -4 M105 3 Q102 0 106 -5"
        fill="none" stroke="#A7754E" strokeWidth={2.6} />
      <Path d="M91 7 H111 Q111 20 101 20 Q91 20 91 7 Z M91 22 H112"
        fill="#FFF7E5" stroke="#A7754E" strokeWidth={2.6} />
    </G>
  ),
  tired: (
    <Path d="M86 12 H95 L86 22 H95 M101 -3 H114 L101 11 H114"
      fill="none" stroke="#8E705B" strokeWidth={4} />
  ),
  angry: (
    <Path d="M94 12 C84 3 96 -9 104 -1 C115 -7 121 7 112 12 C116 19 106 24 101 16 L89 22 Z"
      fill="#FFF9F0" stroke="#C16650" strokeWidth={3.2} />
  ),
  confused: (
    <G>
      <Path d="M96 3 C98 -7 115 -6 113 4 C112 9 104 8 104 14"
        stroke="#606A8C" strokeWidth={5} fill="none" />
      <Circle cx={104} cy={22} r={3} fill="#606A8C" />
    </G>
  ),
};

function Expression({ emotion, weight }: { emotion: EmotionKey; weight: number }) {
  switch (emotion) {
    case 'joy':
      return <Path d="M23 55 C27 46 37 46 41 55 M71 55 C75 46 85 46 89 55"
        stroke={INK} strokeWidth={weight + 1.2} fill="none" />;
    case 'excited':
    case 'expecting':
    case 'sad':
      return (
        <>
          {[37, 75].map((x) => (
            <G key={x} transform={`translate(${x} 53)`}>
              <Circle r={12.5} fill={INK} />
              {emotion === 'excited' ? (
                <Path d="M0 -10 Q2 -2 10 0 Q2 2 0 10 Q-2 2 -10 0 Q-2 -2 0 -10 Z" fill="#FFE19A" />
              ) : (
                <>
                  <Circle cx={-4} cy={-5} r={4.1} fill="#FFFCF2" />
                  <Circle cx={5} cy={2} r={2.1} fill="#FFFCF2" />
                  {emotion === 'sad' ? (
                    <Path d="M-11 6 Q0 1 11 6 C9 15 -9 15 -11 6 Z"
                      fill="#BFE7FF" stroke="#E4F7FF" strokeWidth={1.4} />
                  ) : (
                    <Circle cx={-4} cy={7} r={1.8} fill="#FFFCF2" />
                  )}
                </>
              )}
            </G>
          ))}
          {emotion === 'sad' && (
            <Path d="M50 70 Q55 67 59 70 M61 67 Q57 70 61 73"
              fill="none" stroke={INK} strokeWidth={weight} />
          )}
        </>
      );
    case 'missing':
      return [37, 75].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={53} r={12} fill="#FFF9EB" />
          <Circle cx={x + 3} cy={49} r={6.8} fill={INK} />
          <Circle cx={x + 1} cy={46} r={1.8} fill="#FFF7EA" />
        </G>
      ));
    case 'calm':
      return <Path d="M25 56 Q35 66 45 56 M67 56 Q77 66 87 56"
        stroke={INK} strokeWidth={weight + 0.6} fill="none" />;
    case 'cozy':
    case 'tired':
      return (
        <>
          {[36, 76].map((x) => (
            <G key={x} transform={`translate(${x} 54) scale(${x === 36 ? 1 : -1} 1)`}>
              <Circle r={12} fill="#FFF7E7" />
              <Circle cx={2} cy={1} r={6.5} fill={INK} />
              <Path d="M-12 2 C-13 -15 10 -18 12 -2 Z" fill={emotion === 'cozy' ? '#BB895B' : '#89705D'} />
              {emotion === 'tired' && (
                <Path d="M-9 12 Q1 18 10 10" stroke="#8F715A" strokeWidth={3.7} fill="none" />
              )}
            </G>
          ))}
          {emotion === 'tired' && <Path d="M53 75 H59" stroke={INK} strokeWidth={weight} />}
        </>
      );
    case 'heartbroken':
      return (
        <>
          <Path d="M27 56 C32 62 41 61 45 54 M67 54 C71 61 80 62 85 56 M50 72 Q56 67 62 72"
            stroke="#121418" strokeWidth={weight} fill="none" />
          <Path d="M81 65 C78 68 75 71 75 75 A6 6 0 0 0 87 75 C87 71 84 68 81 65 Z"
            fill="#B8E6FA" stroke="#E6F9FF" strokeWidth={1.2} />
        </>
      );
    case 'anxious':
      return (
        <>
          <Path d="M44 20 C50 11 70 14 66 21 C62 27 45 28 49 23
            C54 18 68 23 63 28 Q60 31 54 31 Q62 28 60 34 L58 38"
            fill="none" stroke={INK} strokeWidth={3.5} />
          <Path d="M30 53 Q37 53 41 47 M71 47 Q75 53 82 53 M46 74 Q49 69 53 73 Q56 69 60 73 Q63 69 66 74"
            fill="none" stroke={INK} strokeWidth={weight} />
          <Circle cx={38} cy={59} r={6.3} fill={INK} />
          <Circle cx={74} cy={59} r={6.3} fill={INK} />
          <Path d="M91 30 C88 35 83 44 91 44 C99 44 94 35 91 30 Z
            M98 46 C96 49 93 55 98 55 C103 55 100 49 98 46 Z"
            fill="#D0F2FC" stroke="#FAFFFF" strokeWidth={1.1} />
        </>
      );
    case 'angry':
      return (
        <>
          <Path d="M32 40 L43 46 M69 46 L80 40 M50 73 Q56 69 62 73"
            stroke={INK} strokeWidth={weight + 0.6} fill="none" />
          <Circle cx={38} cy={58} r={6.4} fill={INK} />
          <Circle cx={74} cy={58} r={6.4} fill={INK} />
        </>
      );
    case 'confused':
      return (
        <>
          <Circle cx={39} cy={60} r={6.5} fill={INK} />
          <Circle cx={73} cy={48} r={6.5} fill={INK} />
        </>
      );
  }
}

export function EmotionFace({ emotion, size, accessibilityLabel }: EmotionFaceProps) {
  const id = 'face' + useId().replace(/[^A-Za-z0-9]/g, '');
  const [light, body, rim] = FACE_COLORS[emotion];
  const accent = ACCENTS[emotion];
  const small = size < 24;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={accent ? '0 -8 120 120' : '0 0 112 112'}
      accessible={Platform.OS === 'web' ? undefined : true}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Defs>
        <RadialGradient id={id} cx="35%" cy="25%" r="78%">
          <Stop offset="0%" stopColor={light} />
          <Stop offset="62%" stopColor={body} />
          <Stop offset="100%" stopColor={rim} />
        </RadialGradient>
        {emotion === 'joy' && (
          <RadialGradient id={id + 'blush'} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#F27552" stopOpacity={0.85} />
            <Stop offset="100%" stopColor="#F27552" stopOpacity={0} />
          </RadialGradient>
        )}
      </Defs>
      <Circle cx={56} cy={57.5} r={53} fill={rim} opacity={0.16} />
      <Circle cx={56} cy={56} r={51} fill={`url(#${id})`} stroke="#FFFFFF" strokeWidth={small ? 3.6 : 2.3} />
      <Path d="M18 34 C22 21 39 11 52 12 Q32 20 18 34 Z"
        fill="#FFFFFF" opacity={emotion === 'heartbroken' ? 0.08 : 0.31} />
      {emotion === 'joy' && (
        <G fill={`url(#${id}blush)`}>
          <Ellipse cx={25} cy={65} rx={13} ry={8} />
          <Ellipse cx={87} cy={65} rx={13} ry={8} />
        </G>
      )}
      <G strokeLinecap="round" strokeLinejoin="round">
        <Expression emotion={emotion} weight={small ? 5.5 : 3.9} />
        {accent}
      </G>
    </Svg>
  );
}
