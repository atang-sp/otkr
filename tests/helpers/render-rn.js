import { mock } from 'bun:test';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

export const capturedNodes = [];
export const capturedAlerts = [];

export function resetCapturedNodes() {
  capturedNodes.length = 0;
  capturedAlerts.length = 0;
}

export function recordNode(type, props) {
  capturedNodes.push({ type, props });
  return React.createElement('div', { 'data-rn': type }, props?.children ?? null);
}

export function makeHost(type) {
  return function HostComponent(props) {
    return recordNode(type, props);
  };
}

export function textContentOf(children) {
  if (Array.isArray(children)) return children.map(textContentOf).join('');
  if (children === null || children === undefined || typeof children === 'boolean') return '';
  return String(children);
}

export function nodesOfType(type) {
  return capturedNodes.filter(node => node.type === type);
}

export function textValues() {
  return nodesOfType('Text')
    .map(node => textContentOf(node.props.children))
    .filter(Boolean);
}

export function render(element) {
  return renderToStaticMarkup(element);
}

const View = makeHost('View');
const Text = makeHost('Text');
const TouchableOpacity = makeHost('TouchableOpacity');
const Pressable = makeHost('Pressable');
const TouchableWithoutFeedback = makeHost('TouchableWithoutFeedback');
const Animated = { View: makeHost('Animated.View'), Text: makeHost('Animated.Text'), createAnimatedComponent: component => component };
const ScrollView = makeHost('ScrollView');
const Image = makeHost('Image');
const TextInput = makeHost('TextInput');
const Switch = makeHost('Switch');
const ActivityIndicator = makeHost('ActivityIndicator');
const KeyboardAvoidingView = makeHost('KeyboardAvoidingView');
const RefreshControl = makeHost('RefreshControl');

function ListMock({ data = [], renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent, ListFooterComponent }) {
  const header = typeof ListHeaderComponent === 'function' ? React.createElement(ListHeaderComponent) : ListHeaderComponent;
  const footer = typeof ListFooterComponent === 'function' ? React.createElement(ListFooterComponent) : ListFooterComponent;
  const empty = data.length === 0
    ? (typeof ListEmptyComponent === 'function' ? React.createElement(ListEmptyComponent) : ListEmptyComponent)
    : null;
  const items = data.map((item, index) => React.createElement(
    React.Fragment,
    { key: keyExtractor ? keyExtractor(item, index) : String(index) },
    renderItem ? renderItem({ item, index }) : null,
  ));
  return recordNode('FlatList', { children: [
    React.createElement(React.Fragment, { key: 'header' }, header),
    React.createElement(React.Fragment, { key: 'empty' }, empty),
    ...items,
    React.createElement(React.Fragment, { key: 'footer' }, footer),
  ] });
}

mock.module('react-native', () => ({
  View,
  Text,
  TouchableOpacity,
  Pressable,
  TouchableWithoutFeedback,
  Animated,
  ScrollView,
  Image,
  TextInput,
  Switch,
  ActivityIndicator,
  KeyboardAvoidingView,
  RefreshControl,
  FlatList: ListMock,
  Modal: ({ visible, children }) => (visible ? recordNode('Modal', { visible, children }) : null),
  Platform: { OS: 'android', select: options => options.android ?? options.default },
  AppState: { addEventListener: () => ({ remove() {} }) },
  BackHandler: { addEventListener: () => ({ remove() {} }), exitApp: () => {} },
  Share: { share: async () => ({ action: 'sharedAction' }), dismissedAction: 'dismissedAction' },
  Linking: { openURL: async () => {}, openSettings: async () => {} },
  Alert: { alert: (title, message, buttons) => { capturedAlerts.push({ title, message, buttons }); } },
  Keyboard: { dismiss: () => {} },
  Dimensions: { get: () => ({ width: 393, height: 785 }) },
  useWindowDimensions: () => ({ width: 393, height: 785 }),
  useColorScheme: () => 'dark',
  I18nManager: { isRTL: false },
  PixelRatio: { get: () => 1 },
  StyleSheet: { create: styles => styles, flatten: styles => styles },
}));

mock.module('react-native-gesture-handler', () => ({
  Gesture: {
    Pan: () => {
      const gesture = {
        enabled: () => gesture,
        activateAfterLongPress: () => gesture,
        activeOffsetX: () => gesture,
        onBegin: () => gesture,
        onStart: () => gesture,
        onUpdate: () => gesture,
        onEnd: () => gesture,
        onFinalize: () => gesture,
      };
      return gesture;
    },
  },
  GestureDetector: ({ children }) => children,
}));

mock.module('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: makeHost('Animated.View'), Text: makeHost('Animated.Text'), createAnimatedComponent: component => component },
  runOnJS: fn => fn,
  useAnimatedStyle: fn => fn(),
  useSharedValue: value => ({ value }),
  withSpring: value => value,
  withTiming: (value, _config, callback) => {
    callback?.();
    return value;
  },
  Easing: { linear: value => value, ease: value => value },
}));

mock.module('react-native-svg', () => ({
  __esModule: true,
  default: makeHost('Svg'),
  Svg: makeHost('Svg'),
  Circle: makeHost('Circle'),
  ClipPath: makeHost('ClipPath'),
  Defs: makeHost('Defs'),
  Ellipse: makeHost('Ellipse'),
  G: makeHost('G'),
  Line: makeHost('Line'),
  Path: makeHost('Path'),
  Polygon: makeHost('Polygon'),
  Polyline: makeHost('Polyline'),
  Rect: makeHost('Rect'),
  Text: makeHost('SvgText'),
}));

mock.module('expo-image', () => ({
  Image: makeHost('ExpoImage'),
}));

mock.module('react-native-view-shot', () => ({
  captureRef: async () => 'file:///tmp/poster.png',
  releaseCapture: () => {},
}));

mock.module('expo-media-library', () => ({
  Asset: function Asset() {},
  requestPermissionsAsync: async () => ({ granted: true }),
  createAssetAsync: async () => ({}),
}));

mock.module('expo-sharing', () => ({
  shareAsync: async () => {},
  isAvailableAsync: async () => true,
}));

mock.module('expo-clipboard', () => ({
  setStringAsync: async () => true,
  getStringAsync: async () => '',
}));

mock.module('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));

mock.module('react-native-url-polyfill/auto', () => ({}));

mock.module('@shopify/flash-list', () => ({
  FlashList: ListMock,
}));

mock.module('expo-router', () => {
  const router = {
    push: () => {},
    replace: () => {},
    back: () => {},
    navigate: () => {},
    dismissTo: () => {},
    setParams: () => {},
    canGoBack: () => false,
  };
  const Stack = ({ children }) => children ?? null;
  const StackScreen = () => null;
  StackScreen.displayName = 'StackScreen';
  Stack.Screen = StackScreen;
  return {
    Link: ({ children }) => children,
    Stack,
    useRouter: () => router,
    usePathname: () => '/',
    useLocalSearchParams: () => ({}),
    useFocusEffect: () => {},
    useNavigation: () => ({ dispatch: () => {}, canGoBack: () => false }),
    useHeaderHeight: () => 0,
  };
});

mock.module('expo-router/drawer', () => ({
  DrawerContentScrollView: makeHost('DrawerContentScrollView'),
  useDrawerStatus: () => 'closed',
}));

mock.module('expo-router/react-navigation', () => ({
  DrawerActions: { openDrawer: () => ({ type: 'OPEN_DRAWER' }), closeDrawer: () => ({ type: 'CLOSE_DRAWER' }) },
  useHeaderHeight: () => 0,
  useNavigation: () => ({ dispatch: () => {}, canGoBack: () => false }),
}));

mock.module('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaProvider: ({ children }) => children,
  SafeAreaView: makeHost('SafeAreaView'),
}));

mock.module(path.resolve(import.meta.dir, '../../mobile/assets/icon.png'), () => ({ default: 'icon.png' }));

mock.module('nativewind', () => ({
  useColorScheme: () => ({ colorScheme: 'dark', setColorScheme: () => {} }),
}));
