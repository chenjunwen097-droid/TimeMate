import { StyleSheet } from 'react-native';

// The timeline scrolls over a stationary, low-contrast canvas. A translucent
// face and an inset highlight avoid mounting a blur view for every message.
const pearl = {
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.92)',
  backgroundColor: 'rgba(255,250,244,0.82)',
  boxShadow: '0px 4px 8px rgba(167,105,69,0.13), 0px 1px 2px rgba(167,105,69,0.07), inset 0px 1px 2px #FFFFFF, inset 0px -2px 3px rgba(255,255,255,0.88), inset 0px 0px 12px rgba(221,180,146,0.18)',
};

export const chatGlass = StyleSheet.create({
  pearl,
  warm: { ...pearl, backgroundColor: 'rgba(255,239,212,0.82)' },
  outgoing: {
    ...pearl,
    backgroundColor: 'rgba(253,225,217,0.88)',
    boxShadow: '0px 4px 8px rgba(197,112,73,0.17), inset 0px 1px 2px #FFFFFF, inset 0px -2px 4px rgba(255,255,255,0.95), inset 0px 0px 12px rgba(255,197,177,0.32)',
  },
});
