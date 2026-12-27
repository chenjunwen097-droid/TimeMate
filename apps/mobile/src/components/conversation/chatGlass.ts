import { StyleSheet } from 'react-native';
import { THEME_TOKENS } from '../../theme/tokens';
import { warmGlass } from '../../theme/warmGlass';

// The timeline scrolls over a stationary, low-contrast canvas. A translucent
// face and an inset highlight avoid mounting a blur view for every message.
const pearl = {
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.92)',
  backgroundColor: 'rgba(255,250,244,0.82)',
  boxShadow: '0px 4px 8px rgba(167,105,69,0.13), 0px 1px 2px rgba(167,105,69,0.07), inset 0px 1px 2px #FFFFFF, inset 0px -2px 3px rgba(255,255,255,0.88), inset 0px 0px 12px rgba(221,180,146,0.18)',
};

// C14 / C15. Use the static fallback on the scrolling timeline, with
// weaker edge highlights than the persistent input controls.
const smoke = {
  backgroundColor: THEME_TOKENS.dark.surfaceL1Bg,
  borderWidth: 1,
  borderColor: THEME_TOKENS.dark.l1Border,
  boxShadow: '0px 2px 8px rgba(18,9,7,0.22), inset 0px 1px 3px rgba(255,217,186,0.20), inset 0px -2px 5px rgba(233,174,136,0.16)',
};

const control = {
  backgroundColor: warmGlass.strong[1],
  borderWidth: 1,
  borderColor: warmGlass.edge[1],
  boxShadow: '0px 2px 8px rgba(18,9,7,0.22), inset 0px 1px 4px rgba(255,221,178,0.30), inset 0px -2px 5px rgba(240,168,104,0.23), inset 0px 0px 12px rgba(255,209,173,0.09)',
};

export const darkChatGlass = StyleSheet.create({
  control,
  warm: { ...control, backgroundColor: warmGlass.honey[1] },
  incoming: smoke,
  outgoing: { ...smoke, backgroundColor: 'rgba(120,75,63,0.75)' },
  sealed: { ...smoke, backgroundColor: 'rgba(96,64,55,0.82)', borderColor: 'rgba(255,191,93,0.45)' },
});

export const chatGlass = StyleSheet.create({
  control: pearl,
  pearl,
  warm: { ...pearl, backgroundColor: 'rgba(255,239,212,0.82)' },
  outgoing: {
    ...pearl,
    backgroundColor: 'rgba(253,225,217,0.88)',
    boxShadow: '0px 4px 8px rgba(197,112,73,0.17), inset 0px 1px 2px #FFFFFF, inset 0px -2px 4px rgba(255,255,255,0.95), inset 0px 0px 12px rgba(255,197,177,0.32)',
  },
});
