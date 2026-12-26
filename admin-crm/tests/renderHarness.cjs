/**
 * Renders a real component tree to static HTML in Node, so a broken screen fails a test
 * instead of shipping.
 *
 * react-native-web already understands the components the app writes; the work is to point
 * `react-native` at it, stub the native-only modules, and hand components the theme the
 * provider would have given them. The aliases must be in place before any component is
 * required, so this module installs them as soon as it is loaded.
 */

const Module = require('node:module');
const React = require('react');

function iconStub(props) {
  return React.createElement('span', { 'data-icon': props.name || 'icon' }, null);
}

const RNW = require('react-native-web');

// Reanimated ships ES modules that resolve through a bundler, not through Node; the plain
// animated components render the same tree, and reduced motion keeps the animation to one
// frame, so a rename or a layout change is what the test sees.
const reanimatedStub = {
  __esModule: true,
  default: { View: RNW.View, Text: RNW.Text, ScrollView: RNW.ScrollView, createAnimatedComponent: c => c },
  Easing: { inOut: ease => ease, ease: x => x, linear: x => x, bezier: () => x => x },
  useAnimatedStyle: factory => factory(),
  useSharedValue: initial => ({ value: initial }),
  useReducedMotion: () => true,
  withTiming: value => value,
  withSpring: value => value,
  withRepeat: value => value,
  withDelay: (_, value) => value,
  cancelAnimation: () => {},
  runOnJS: fn => fn,
  FadeIn: {}, FadeOut: {}, Layout: {},
};

const stubs = {
  'react-native': RNW,
  'react-native-reanimated': reanimatedStub,
  'expo-font': { isLoaded: () => false, loadAsync: async () => {}, useFonts: () => [true, null] },
  'expo-constants': { __esModule: true, default: { expoConfig: { extra: {} }, manifest: { extra: {} } } },
  '@expo/vector-icons': { Ionicons: iconStub, MaterialIcons: iconStub, MaterialCommunityIcons: iconStub },
  // Navigation is the one thing a static render cannot have; a screen must still render
  // when the router is standing still.
  'expo-router': {
    useRouter: () => ({ back() {}, push() {}, replace() {}, navigate() {}, canGoBack: () => true }),
    usePathname: () => '/',
    useSegments: () => [],
    useLocalSearchParams: () => ({}),
    useGlobalSearchParams: () => ({}),
    useFocusEffect: () => {},
    Link: ({ children }) => children,
    router: { back() {}, push() {}, replace() {} },
  },
};

let theme = null;

function install() {
  if (Module.__renderHarnessInstalled) return;
  Module.__renderHarnessInstalled = true;
  const originalLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (stubs[request]) return stubs[request];
    // The provider reads a colour scheme and a stored preference; components need its output.
    if (request.endsWith('utils/themeContext') || request.endsWith('utils/themeContext.js')) {
      return {
        useTheme: () => ({ colors: theme.LightColors, themeMode: 'light', setThemeMode: () => {} }),
        useStyles: creator => creator(theme.LightColors),
        ThemeProvider: ({ children }) => children,
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
}

install();
theme = require('../.test-dist/constants/theme.js');

const { renderToStaticMarkup } = require('react-dom/server');

/** The HTML a user would get, minus the interactivity. */
function render(element) {
  return renderToStaticMarkup(element);
}

/** Strips tags so an assertion can talk about text rather than markup. */
function textOf(html) {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

module.exports = { render, textOf, React };
