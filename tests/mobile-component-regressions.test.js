import { afterEach, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { nodesOfType, resetCapturedNodes } from './helpers/render-rn.js';

const { default: PostItem } = await import('../mobile/components/PostItem.tsx');
const { PostGallery } = await import('../mobile/components/PostGallery.tsx');
const { ProfileScreen } = await import('../mobile/components/profile/ProfileScreen.tsx');
const { DiscoverGrid } = await import('../mobile/components/discover/DiscoverGrid.tsx');
const { default: DiscoverCard } = await import('../mobile/components/DiscoverCard.tsx');
const { DiscoverActiveFilters } = await import('../mobile/components/discover/DiscoverToolbar.tsx');
const { DiscoverFilterSheet } = await import('../mobile/components/discover/DiscoverFilterSheet.tsx');
const { default: ActionSheet } = await import('../mobile/components/ActionSheet.tsx');
const { Context: ContentPreferencesContext, empty } = await import('../mobile/components/ContentPreferencesContext.ts');
const { translate } = await import('@otkr/i18n');

afterEach(resetCapturedNodes);

function deepText(value) {
  if (Array.isArray(value)) return value.map(deepText).join('');
  if (value && typeof value === 'object' && value.props) return deepText(value.props.children);
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  return String(value);
}

function leafTexts() {
  return nodesOfType('Text').map(node => deepText(node.props.children)).filter(Boolean);
}

function imageUris() {
  return nodesOfType('ExpoImage')
    .map(node => node.props?.source?.uri)
    .filter(Boolean);
}

function renderTree(element) {
  resetCapturedNodes();
  renderToStaticMarkup(element);
}

function withContentPreferences(element) {
  return React.createElement(
    ContentPreferencesContext.Provider,
    { value: { ...empty, loaded: true } },
    element,
  );
}

function makePost(overrides = {}) {
  return {
    id: 'post-1',
    author_id: 'author-1',
    title: null,
    caption: 'post body',
    created_at: new Date().toISOString(),
    likes_count: 0,
    reposts_count: 0,
    comments_count: 0,
    media: [],
    tags: [],
    visibility: 'public',
    profiles: { username: 'alice', avatar_url: null },
    ...overrides,
  };
}

function makeProfile(overrides = {}) {
  return {
    id: 'profile-1',
    username: 'alice',
    avatar_url: null,
    bio: null,
    role: null,
    pronouns: null,
    location_region: null,
    kinks: [],
    ...overrides,
  };
}

function renderPost(item) {
  renderTree(withContentPreferences(React.createElement(PostItem, {
    item,
    currentUserId: 'viewer-1',
    initialLiked: false,
    initialReposted: false,
  })));
}

function renderProfileScreen(props) {
  renderTree(withContentPreferences(React.createElement(ProfileScreen, {
    username: 'alice',
    currentUserId: 'viewer-1',
    profile: makeProfile(),
    loading: false,
    tabLoading: false,
    loadError: '',
    operationError: '',
    pending: false,
    isFollowing: false,
    counts: { followers: 2, following: 4 },
    activeTab: 'posts',
    onSelectTab: () => {},
    items: [],
    viewerBottles: [],
    hasMore: false,
    loadingMore: false,
    unreadPendingAsks: 0,
    onLoadOlder: () => {},
    onRetry: () => {},
    onFollowToggle: () => {},
    onMessage: () => {},
    onBlockToggle: () => {},
    onDeleted: () => {},
    onCompare: () => {},
    ...props,
  })));
}

test('PostItem hides the comment counter when comments_count is 0', () => {
  renderPost(makePost({ comments_count: 0 }));
  expect(leafTexts()).toContain('post body');
  expect(leafTexts()).not.toContain('0');
});

test('PostItem shows the comment counter when comments_count is 1', () => {
  renderPost(makePost({ comments_count: 1 }));
  expect(leafTexts()).toContain('1');
});

test('PostItem renders a single-image gallery tile without a multi-image badge', () => {
  renderPost(makePost({ media: [{ image_url: 'https://cdn.example/only.webp', compressed_image_url: null, width: 600, height: 600 }] }));
  expect(imageUris()).toEqual(['https://cdn.example/only.webp']);
  expect(leafTexts()).not.toContain('1');
});

test('PostItem renders all images and the count badge for a multi-image post', () => {
  const media = [
    { image_url: 'https://cdn.example/1.webp', compressed_image_url: null, width: 600, height: 600 },
    { image_url: 'https://cdn.example/2.webp', compressed_image_url: null, width: 600, height: 600 },
    { image_url: 'https://cdn.example/3.webp', compressed_image_url: null, width: 600, height: 600 },
  ];
  renderPost(makePost({ media }));
  expect(imageUris()).toEqual([
    'https://cdn.example/1.webp',
    'https://cdn.example/2.webp',
    'https://cdn.example/3.webp',
  ]);
  expect(leafTexts()).toContain('3');
  expect(leafTexts()).toContain(translate('zh', 'Post.switchToCarousel'));
});

test('PostGallery single-image branch renders no scroll view', () => {
  renderTree(React.createElement(PostGallery, {
    media: [{ image_url: 'https://cdn.example/only.webp', compressed_image_url: null, width: 600, height: 600 }],
    preferHd: false,
  }));
  expect(imageUris()).toEqual(['https://cdn.example/only.webp']);
  expect(nodesOfType('ScrollView')).toHaveLength(0);
});

test('PostGallery carousel branch exposes paging UI for a detail multi-image post', () => {
  renderTree(React.createElement(PostGallery, {
    media: [
      { image_url: 'https://cdn.example/1.webp', compressed_image_url: null, width: 600, height: 600 },
      { image_url: 'https://cdn.example/2.webp', compressed_image_url: null, width: 800, height: 1000 },
    ],
    preferHd: false,
    isDetail: true,
  }));
  expect(nodesOfType('ScrollView').length).toBeGreaterThanOrEqual(1);
  expect(leafTexts()).toContain('1 / 2');
  expect(leafTexts()).toContain(translate('zh', 'Post.switchToGrid'));
});

test('ProfileScreen shows the tab empty state when the profile has no posts', () => {
  renderProfileScreen({});
  const expected = translate('zh', 'Mobile.emptyTab', { tab: translate('zh', 'Profile.postsTab') });
  expect(leafTexts()).toContain(expected);
  expect(leafTexts()).toContain('@alice');
});

test('ProfileScreen renders posts for the selected tab', () => {
  renderProfileScreen({ items: [makePost({ caption: 'profile post body' })] });
  expect(leafTexts()).toContain('profile post body');
  expect(leafTexts()).toContain('@alice');
});

test('DiscoverGrid renders profile cards with compatibility, distance and follow state', () => {
  const profiles = [
    {
      id: 'u1', username: 'bob', avatar_url: null, is_showcase: false, source_username: null,
      distance_km: 2, location_region: '北京', role: null, activity_band: null,
      compatibility: { percentage: 88, overlap: [] }, kinks: [], bio: null,
    },
    {
      id: 'u2', username: 'carol', avatar_url: null, is_showcase: false, source_username: null,
      distance_km: null, location_region: '上海', role: null, activity_band: null,
      compatibility: null, kinks: [], bio: null,
    },
  ];
  renderTree(React.createElement(DiscoverGrid, {
    profiles,
    followedIds: new Set(['u2']),
    loading: false,
    hasMore: false,
    onLoadMore: () => {},
    onOpenProfile: () => {},
    onOpenForum: () => {},
    onInvite: () => {},
    onFollow: () => {},
  }));
  const texts = leafTexts();
  expect(texts).toContain('@bob');
  expect(texts).toContain('@carol');
  expect(texts).toContain('88%');
  expect(texts).toContain(translate('zh', 'Discover.distance1to5') + ' · 北京');
  expect(texts).toContain(translate('zh', '关注'));
  expect(texts).toContain(translate('zh', 'Profile.following'));
});

test('DiscoverGrid shows the invite action for showcase profiles', () => {
  renderTree(React.createElement(DiscoverGrid, {
    profiles: [{
      id: 's1', username: 'forum-user', avatar_url: null, is_showcase: true, source_username: 'forum-user',
      distance_km: null, location_region: null, role: null, activity_band: null,
      compatibility: null, kinks: [], bio: null,
    }],
    followedIds: new Set(),
    loading: false,
    hasMore: false,
    onLoadMore: () => {},
    onOpenProfile: () => {},
    onOpenForum: () => {},
    onInvite: () => {},
    onFollow: () => {},
  }));
  expect(leafTexts()).toContain(translate('zh', '邀请加入'));
});

test('DiscoverActiveFilters lists exactly the active filters that can be cleared', () => {
  renderTree(React.createElement(DiscoverActiveFilters, {
    hasCoords: true,
    radius: 50,
    region: '北京',
    role: null,
    kink: null,
    minCompat: 75,
    onClearRadius: () => {},
    onClearRegion: () => {},
    onClearRole: () => {},
    onClearKink: () => {},
    onClearCompat: () => {},
  }));
  const texts = leafTexts();
  expect(texts).toContain(translate('zh', 'Discover.radiusKm', { count: 50 }));
  expect(texts).toContain('北京');
  expect(texts).toContain(translate('zh', 'Discover.minCompatChip', { count: 75 }));
  expect(texts).not.toContain(translate('zh', '关注'));
});

test('DiscoverFilterSheet renders every filter group with the applied draft values', () => {
  renderTree(React.createElement(DiscoverFilterSheet, {
    visible: true,
    hasCoords: true,
    regions: ['北京', '上海'],
    roles: ['dominant', 'submissive'],
    kinkOptions: ['bondage', 'praise'],
    value: { region: '北京', role: null, kink: null, minCompat: 75, radius: 50, includeCityOnly: true },
    onApply: () => {},
    onClear: () => {},
    onClose: () => {},
  }));
  const texts = leafTexts();
  expect(texts).toContain(translate('zh', '筛选'));
  expect(texts).toContain(translate('zh', 'Discover.radiusKm', { count: 50 }));
  expect(texts).toContain('北京');
  expect(texts).toContain('上海');
  expect(texts).toContain('≥ 75%');
  expect(texts).toContain(translate('zh', 'Discover.kinkFilter'));
  expect(texts).toContain(translate('zh', '清除所有筛选'));
  expect(texts).toContain(translate('zh', 'Discover.applyFilters'));
  expect(nodesOfType('Switch')).toHaveLength(0);
});

test('DiscoverFilterSheet shows the include-city switch only for radius without a region', () => {
  renderTree(React.createElement(DiscoverFilterSheet, {
    visible: true,
    hasCoords: true,
    regions: ['北京'],
    roles: [],
    kinkOptions: [],
    value: { region: null, role: null, kink: null, minCompat: null, radius: 25, includeCityOnly: false },
    onApply: () => {},
    onClear: () => {},
    onClose: () => {},
  }));
  expect(nodesOfType('Switch')).toHaveLength(1);
  expect(leafTexts()).toContain(translate('zh', 'Discover.includeCityOnly'));
});

test('DiscoverCard renders profile details and all card actions', () => {
  renderTree(React.createElement(DiscoverCard, {
    profile: {
      id: 'u1', username: 'bob', avatar_url: null, is_showcase: false, source_username: null,
      distance_km: 2, location_region: '北京', role: null, pronouns: null, activity_band: 'today',
      compatibility: { percentage: 88, overlap: ['bondage'], localizeLabels: false }, kinks: [], bio: 'hello bio',
    },
    onDismiss: () => {},
    onSkip: () => {},
    onFollow: () => {},
    onMessage: () => {},
    onInvite: () => {},
    forumBaseUrl: 'https://atang-sp.run.place',
  }));
  const texts = leafTexts();
  expect(texts).toContain('bob');
  expect(texts).toContain(translate('zh', 'Bottle.match', { percentage: 88 }));
  expect(texts).toContain('hello bio');
  const labels = nodesOfType('TouchableOpacity').map(node => node.props.accessibilityLabel).filter(Boolean);
  expect(labels).toContain(translate('zh', '跳过'));
  expect(labels).toContain(translate('zh', '查看主页'));
  expect(labels).toContain(translate('zh', '提问'));
  expect(labels).toContain(translate('zh', '关注'));
});

test('ActionSheet keeps every option and a cancel action beyond Android Alert limits', () => {
  renderTree(React.createElement(ActionSheet, {
    visible: true,
    title: 'More Options',
    message: 'What would you like to do?',
    options: [
      { text: 'Post.edit', onPress: () => {} },
      { text: 'Delete Post', onPress: () => {}, destructive: true },
      { text: 'Report Post', onPress: () => {}, destructive: true },
    ],
    onClose: () => {},
  }));
  expect(nodesOfType('Modal')).toHaveLength(1);
  const texts = leafTexts();
  expect(texts).toContain('More Options');
  expect(texts).toContain('What would you like to do?');
  expect(texts).toContain('Post.edit');
  expect(texts).toContain('Delete Post');
  expect(texts).toContain('Report Post');
  expect(texts).toContain(translate('zh', 'Cancel'));
  expect(nodesOfType('TouchableOpacity').filter(node => typeof node.props.onPress === 'function').length).toBeGreaterThanOrEqual(4);
});
