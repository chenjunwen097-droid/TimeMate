jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  const makeChainable = () => {
    const builder = {
      activeOffsetY: () => builder,
      failOffsetX: () => builder,
      simultaneousWithExternalGesture: () => builder,
      onBegin: () => builder,
      onStart: () => builder,
      onUpdate: () => builder,
      onEnd: () => builder,
      onFinalize: () => builder,
      runOnJS: () => builder,
    };
    return builder;
  };
  return {
    GestureHandlerRootView: ({ children, ...props }) =>
      React.createElement(View, props, children),
    GestureDetector: ({ children }) => children,
    Gesture: {
      Pan: () => makeChainable(),
      Native: () => makeChainable(),
      Simultaneous: () => ({}),
    },
  };
});

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(() => Promise.resolve(true)),
  hideAsync: jest.fn(() => Promise.resolve(true)),
}));

jest.mock('react-native-keyboard-controller', () => ({
  KeyboardProvider: ({ children }) => children,
  useReanimatedKeyboardAnimation: () => ({
    height: { value: 0 },
    progress: { value: 0 },
  }),
}));

jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { View, Text, Image, ScrollView } = require('react-native');
  const makeAnimated = (Comp) =>
    React.forwardRef((props, ref) => React.createElement(Comp, { ...props, ref }));
  const Animated = {
    View: makeAnimated(View),
    Text: makeAnimated(Text),
    Image: makeAnimated(Image),
    ScrollView: makeAnimated(ScrollView),
    createAnimatedComponent: (Comp) => makeAnimated(Comp),
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: (initial) => ({ value: initial }),
    useDerivedValue: (updater) => ({ value: updater() }),
    useAnimatedStyle: (updater) => {
      try {
        return updater();
      } catch {
        return {};
      }
    },
    withTiming: (toValue) => toValue,
    withSpring: (toValue) => toValue,
    withDelay: (_delay, anim) => anim,
    withRepeat: (anim) => anim,
    withSequence: (...anims) => anims[anims.length - 1],
    cancelAnimation: () => undefined,
    interpolate: (_value, _input, output) => output[0],
    runOnJS: (fn) => fn,
    Easing: {
      linear: (t) => t,
      ease: (t) => t,
      quad: (t) => t,
      sin: (t) => t,
      out: (fn) => fn,
      inOut: (fn) => fn,
      cubic: (t) => t,
      bezier: () => (t) => t,
    },
  };
});
