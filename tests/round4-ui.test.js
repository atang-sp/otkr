import { afterEach, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { nodesOfType, resetCapturedNodes, textContentOf } from './helpers/render-rn.js';

const { ProfileScreen } = await import('../mobile/components/profile/ProfileScreen.tsx');
const { default: ReportReasonSheet } = await import('../mobile/components/ReportReasonSheet.tsx');
const { Context: ContentPreferencesContext, empty } = await import('../mobile/components/ContentPreferencesContext.ts');
const { translate, translateError } = await import('@otkr/i18n');

afterEach(resetCapturedNodes);

function leafTexts() {
  return nodesOfType('Text').map(node => textContentOf(node.props.children)).filter(Boolean);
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

function renderTree(element) {
  resetCapturedNodes();
  renderToStaticMarkup(element);
}

function renderProfileScreen(props) {
  renderTree(React.createElement(
    ContentPreferencesContext.Provider,
    { value: { ...empty, loaded: true } },
    React.createElement(ProfileScreen, {
      username: 'alice',
      currentUserId: 'viewer-1',
      profile: makeProfile(),
      loading: false,
      tabLoading: false,
      loadError: '',
      operationError: '',
      pending: false,
      isFollowing: false,
      followsViewer: false,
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
      onReportUser: () => {},
      onDeleted: () => {},
      onCompare: () => {},
      ...props,
    }),
  ));
}

test('ProfileScreen shows the follows-you and mutual relationship badges', () => {
  renderProfileScreen({ followsViewer: true, isFollowing: false });
  expect(leafTexts()).toContain(translate('zh', 'Profile.followsYou'));
  expect(nodesOfType('View').some(node => node.props.testID === 'profile-relationship-badge')).toBe(true);

  renderProfileScreen({ followsViewer: true, isFollowing: true });
  expect(leafTexts()).toContain(translate('zh', 'Profile.mutual'));
  expect(leafTexts()).not.toContain(translate('zh', 'Profile.followsYou'));

  renderProfileScreen({ followsViewer: false, isFollowing: true });
  expect(leafTexts()).not.toContain(translate('zh', 'Profile.mutual'));
  expect(nodesOfType('View').some(node => node.props.testID === 'profile-relationship-badge')).toBe(false);
});

test('ProfileScreen exposes the profile more menu and report action', () => {
  renderProfileScreen({});
  const more = nodesOfType('TouchableOpacity').find(node => node.props.testID === 'profile-more');
  expect(more).toBeDefined();
  expect(more.props.accessibilityLabel).toBe(translate('zh', 'More Options'));
});

test('ReportReasonSheet lists all report reasons with cancel support', () => {
  renderTree(React.createElement(ReportReasonSheet, {
    visible: true,
    title: 'Report comment',
    message: 'Why?',
    onClose: () => {},
    onSelect: () => {},
  }));
  expect(nodesOfType('Modal')).toHaveLength(1);
  const texts = leafTexts();
  expect(texts).toContain('Report comment');
  expect(texts).toContain('Why?');
  expect(texts).toContain(translate('zh', 'Post.reportSpam'));
  expect(texts).toContain(translate('zh', 'Post.reportInappropriate'));
  expect(texts).toContain(translate('zh', 'Post.reportHarassment'));
  expect(texts).toContain(translate('zh', 'Cancel'));
  for (const id of ['report-reason-spam', 'report-reason-inappropriate', 'report-reason-harassment']) {
    expect(nodesOfType('TouchableOpacity').some(node => node.props.testID === id)).toBe(true);
  }
});

test('ReportReasonSheet forwards the selected reason after closing', async () => {
  const selected = [];
  let closed = 0;
  renderTree(React.createElement(ReportReasonSheet, {
    visible: true,
    title: 'Report comment',
    onClose: () => { closed += 1; },
    onSelect: reason => { selected.push(reason); },
  }));
  const spam = nodesOfType('TouchableOpacity').find(node => node.props.testID === 'report-reason-spam');
  expect(spam).toBeDefined();
  spam.props.onPress();
  expect(closed).toBe(1);
  await new Promise(resolve => setTimeout(resolve, 200));
  expect(selected).toEqual(['Spam']);
});

test('duplicate report errors map to the localized already-reported message', () => {
  expect(translateError('zh', new Error('You have already reported this.'))).toBe(translate('zh', 'Post.alreadyReported'));
  expect(translateError('en', new Error('You have already reported this.'))).toBe('You have already reported this.');
});
