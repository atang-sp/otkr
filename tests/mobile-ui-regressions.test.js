import { afterEach, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { capturedNodes, resetCapturedNodes, textContentOf } from './helpers/render-rn.js';

const { default: PreferenceBottleGrid, resolveBottleTextStyle } = await import('../mobile/components/PreferenceBottleGrid.tsx');
const { GalleryLightbox } = await import('../mobile/components/PostGallery.tsx');

afterEach(resetCapturedNodes);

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
