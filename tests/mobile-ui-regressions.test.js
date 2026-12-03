import { afterEach, expect, mock, test } from 'bun:test';
import React from '../mobile/node_modules/react';
import { renderToStaticMarkup } from '../mobile/node_modules/react-dom/server';

const capturedNodes = [];

function recordNode(type, props) {
  capturedNodes.push({ type, props });
  return React.createElement(
    'div',
    { 'data-rn': type },
    props?.children ?? null,
  );
}

function makeHost(type) {
  return function HostComponent(props) {
    return recordNode(type, props);
  };
}

mock.module('react-native', () => ({
  View: makeHost('View'),
  Text: makeHost('Text'),
  TouchableOpacity: makeHost('TouchableOpacity'),
  Pressable: makeHost('Pressable'),
  ScrollView: makeHost('ScrollView'),
  Modal: ({ visible, children }) => (visible ? recordNode('Modal', { visible, children }) : null),
  Platform: { OS: 'android' },
  AppState: { addEventListener: () => ({ remove() {} }) },
  useWindowDimensions: () => ({ width: 393, height: 785 }),
}));

mock.module('react-native-gesture-handler', () => ({
  Gesture: {
    Pan: () => {
      const gesture = {
        enabled: () => gesture,
        activateAfterLongPress: () => gesture,
        onBegin: () => gesture,
        onStart: () => gesture,
        onUpdate: () => gesture,
        onFinalize: () => gesture,
      };
      return gesture;
    },
  },
  GestureDetector: ({ children }) => children,
}));

mock.module('react-native-reanimated', () => ({
  default: { View: makeHost('Animated.View') },
  runOnJS: fn => fn,
  useAnimatedStyle: fn => fn(),
  useSharedValue: value => ({ value }),
  withSpring: value => value,
}));

mock.module('react-native-svg', () => ({
  default: makeHost('Svg'),
  ClipPath: makeHost('ClipPath'),
  Defs: makeHost('Defs'),
  G: makeHost('G'),
  Path: makeHost('Path'),
  Rect: makeHost('Rect'),
}));

mock.module('lucide-react-native', () => ({
  __esModule: true,
  X: makeHost('Lucide.X'),
  ChevronLeft: makeHost('Lucide.ChevronLeft'),
  ChevronRight: makeHost('Lucide.ChevronRight'),
  Images: makeHost('Lucide.Images'),
  GalleryHorizontalEnd: makeHost('Lucide.GalleryHorizontalEnd'),
  LayoutGrid: makeHost('Lucide.LayoutGrid'),
}));

mock.module('expo-image', () => ({
  Image: makeHost('ExpoImage'),
}));

mock.module('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {} },
}));

mock.module('react-native-url-polyfill/auto', () => ({}));

const { default: PreferenceBottleGrid, resolveBottleTextStyle } = await import('../mobile/components/PreferenceBottleGrid.tsx');
const { GalleryLightbox } = await import('../mobile/components/PostGallery.tsx');

afterEach(() => {
  capturedNodes.length = 0;
});

function textContentOf(children) {
  if (Array.isArray(children)) return children.map(textContentOf).join('');
  if (children === null || children === undefined || typeof children === 'boolean') return '';
  return String(children);
}

test('resolveBottleTextStyle returns undefined for missing/blank colors and color object when provided', () => {
  expect(resolveBottleTextStyle(undefined)).toBeUndefined();
  expect(resolveBottleTextStyle('')).toBeUndefined();
  expect(resolveBottleTextStyle('   ')).toBeUndefined();
  expect(resolveBottleTextStyle('#fafafa')).toEqual({ color: '#fafafa' });
});

test('PreferenceBottleGrid omits inline color when textColor is undefined so dark-mode className colors take effect', () => {
  renderToStaticMarkup(
    React.createElement(PreferenceBottleGrid, {
      sections: [{ section_name: '互动场景', labels: ['卧室'] }],
      answers: { 卧室: 50 },
      color: '#9370DB',
      onChange: () => {},
    }),
  );

  const textNodes = capturedNodes.filter(node => node.type === 'Text');
  const labels = textNodes.map(node => textContentOf(node.props.children));
  expect(labels).toEqual(['互动场景', '卧室', '50%', '−', '+']);

  for (const node of textNodes) {
    expect(node.props.style).toBeUndefined();
    expect(node.props.className).toContain('text-');
  }
  expect(textNodes[0].props.className).toContain('text-foreground');
  expect(textNodes[1].props.className).toContain('text-foreground');
  expect(textNodes[2].props.className).toContain('text-muted-foreground');
  expect(textNodes[3].props.className).toContain('text-foreground');
  expect(textNodes[4].props.className).toContain('text-foreground');
});

test('PreferenceBottleGrid applies explicit textColor override when provided (e.g. BottlePoster)', () => {
  renderToStaticMarkup(
    React.createElement(PreferenceBottleGrid, {
      sections: [{ section_name: '互动场景', labels: ['卧室'] }],
      answers: { 卧室: 25 },
      color: '#9370DB',
      textColor: '#27272a',
    }),
  );

  const textNodes = capturedNodes.filter(node => node.type === 'Text');
  expect(textNodes.map(node => textContentOf(node.props.children))).toEqual(['互动场景', '卧室', '25%']);
  for (const node of textNodes) {
    expect(node.props.style).toEqual({ color: '#27272a' });
  }
});

test('GalleryLightbox thumbnail ScrollView disables flexGrow and flexShrink so thumbnails anchor at bottom', () => {
  const items = [
    {
      image_url: 'https://cdn.example/1-hd.webp',
      compressed_image_url: 'https://cdn.example/1-sd.webp',
      width: 600,
      height: 600,
    },
    {
      image_url: 'https://cdn.example/2-hd.webp',
      compressed_image_url: 'https://cdn.example/2-sd.webp',
      width: 800,
      height: 1000,
    },
  ];

  renderToStaticMarkup(
    React.createElement(GalleryLightbox, {
      items,
      initialIndex: 1,
      preferHd: false,
      onClose: () => {},
    }),
  );

  const scrollViews = capturedNodes.filter(node => node.type === 'ScrollView');
  expect(scrollViews).toHaveLength(2);

  const mainViewerView = capturedNodes.find(
    node => node.type === 'View' && node.props.style?.flex === 1 && node.props.style?.overflow === 'hidden',
  );
  expect(mainViewerView).toBeDefined();

  const thumbScrollView = scrollViews[1];
  expect(thumbScrollView.props.horizontal).toBe(true);
  expect(thumbScrollView.props.style).toEqual({ flexGrow: 0, flexShrink: 0 });
  expect(thumbScrollView.props.contentContainerStyle?.paddingBottom).toBeGreaterThanOrEqual(18);

  capturedNodes.length = 0;
  renderToStaticMarkup(
    React.createElement(GalleryLightbox, {
      items: [items[0]],
      initialIndex: 0,
      preferHd: false,
      onClose: () => {},
    }),
  );
  expect(capturedNodes.filter(node => node.type === 'ScrollView')).toHaveLength(1);
});
