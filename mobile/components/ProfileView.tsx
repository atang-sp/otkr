import { useLanguage } from './Language';
import { Alert } from 'react-native';
import { useCallback, useRef, useState } from 'react';
import { supabase } from '../utils/supabase';
import {
  blockUser,
  getFollowCounts,
  getFollowRelationship,
  getOrCreateConversation,
  getProfileByUsername,
  getUserBottlesWithTemplates,
  loadBookmarkPage,
  loadPostPage,
  loadProfileActivityPage,
  loadProfileQaPosts,
  submitReport,
  toggleFollow as apiToggleFollow,
  type TimelineCursor,
} from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import BottleComparisonModal from './BottleComparisonModal';
import { bottleAnswers, bottleText, shouldLocalizeBottleTemplate } from '../utils/preference-bottles';
import { ProfileScreen, type ProfileBottle, type ProfileTab } from './profile/ProfileScreen';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAccountNavigation } from './AccountNavigation';
import { useQuery } from '../hooks/useQuery';
import { useInfiniteQuery } from '../hooks/useInfiniteQuery';
import { invalidateQueries, peekQuery, setQueryData } from '../utils/query-cache';

type ProfileProps = { username: string; currentUserId: string | null };
export default function ProfileView(props: ProfileProps) {
  return <ProfileContent key={props.username + '|' + props.currentUserId} {...props} />;
}

function ProfileContent({ username, currentUserId }: ProfileProps) {
  const { t, errorText } = useLanguage();
  const { unread } = useAccountNavigation();
  const [activeTab, setActiveTab] = useState<ProfileTab>('posts');
  const [compareItem, setCompareItem] = useState<ProfileBottle | null>(null);
  const [operationError, setOperationError] = useState('');
  const [pending, setPending] = useState(false);
  const operation = useRef<number | null>(null), operationSequence = useRef(0);
  const focused = useRef(false);
  const router = useRouter();

  const profileKey = username ? `profile:${username}:${currentUserId ?? ''}` : null;
  const headerKey = profileKey ? `${profileKey}:header` : null;
  const header = useQuery(headerKey, async () => {
    const next = await getProfileByUsername(supabase, username);
    const [relationship, followCounts] = await Promise.all([
      currentUserId && next.id !== currentUserId
        ? getFollowRelationship(supabase, currentUserId, next.id)
        : Promise.resolve({ viewerFollows: false, followsViewer: false }),
      getFollowCounts(supabase, next.id),
    ]);
    return { profile: next, isFollowing: relationship.viewerFollows, followsViewer: relationship.followsViewer, counts: followCounts };
  }, { staleTime: 60_000 });
  type ProfileHeaderData = { profile: Awaited<ReturnType<typeof getProfileByUsername>>; isFollowing: boolean; followsViewer: boolean; counts: { followers: number; following: number } };
  const profileId = header.data?.profile.id;

  const loadTabPage = useCallback(async (cursor: TimelineCursor | null) => {
    const options = { viewerId: currentUserId || '', before: cursor ?? undefined };
    const page = activeTab === 'bookmarks' ? await loadBookmarkPage(supabase, options)
      : activeTab === 'qa' ? await loadProfileQaPosts(supabase, { ...options, profileId: profileId as string })
      : activeTab === 'posts' ? await loadPostPage(supabase, { ...options, authorId: profileId as string })
      : await loadProfileActivityPage(supabase, { ...options, kind: activeTab as 'likes' | 'reposts', profileId: profileId as string });
    return {
      items: page.posts as (PostWithAuthor | ProfileBottle)[],
      cursor: page.cursor,
      hasMore: page.hasMore,
    };
  }, [activeTab, currentUserId, profileId]);

  const tabPageKey = profileKey && profileId ? `${profileKey}:${activeTab}:page` : null;
  const posts = useInfiniteQuery(activeTab === 'bottles' ? null : tabPageKey, loadTabPage, { staleTime: 30_000 });

  const bottles = useQuery(
    profileKey && profileId && activeTab === 'bottles' ? `${profileKey}:bottles:${currentUserId ?? ''}` : null,
    async () => {
      const [bottlesData, mineData] = await Promise.all([
        getUserBottlesWithTemplates(supabase, profileId as string),
        currentUserId ? getUserBottlesWithTemplates(supabase, currentUserId) : Promise.resolve([]),
      ]);
      return { bottles: bottlesData, mine: mineData };
    },
    { staleTime: 30_000 },
  );

  useFocusEffect(useCallback(() => {
    focused.current = true;
    operation.current = null; setPending(false); setOperationError('');
    return () => { focused.current = false; operationSequence.current++; operation.current = null; };
  }, []));

  const perform = async (task: (current: () => boolean) => Promise<void>) => {
    if (!focused.current || !currentUserId || !profileId || operation.current !== null) return;
    const token = ++operationSequence.current;
    operation.current = token; setPending(true); setOperationError('');
    try {
      if (!currentUserId) throw new Error('Please sign in again.');
      if (operation.current === token) await task(() => focused.current && operation.current === token);
    } catch (cause) { if (operation.current === token) setOperationError(errorText(cause)); }
    finally { if (operation.current === token) { operation.current = null; setPending(false); } }
  };

  const reloadAll = useCallback(() => {
    if (profileKey) invalidateQueries(profileKey);
    void header.refresh();
    void posts.refresh();
  }, [header, posts, profileKey]);

  const handleFollowToggle = () => perform(async current => {
    if (!currentUserId || !profileId || !headerKey || !profileKey) return;
    const snapshot = peekQuery<ProfileHeaderData>(headerKey);
    const applyFollow = (following: boolean) => {
      if (!snapshot) return;
      setQueryData(headerKey, {
        ...snapshot,
        isFollowing: following,
        counts: {
          ...snapshot.counts,
          followers: Math.max(0, snapshot.counts.followers + (following ? 1 : 0) - (snapshot.isFollowing ? 1 : 0)),
        },
      });
    };
    if (snapshot) applyFollow(!snapshot.isFollowing);
    try {
      const result = await apiToggleFollow(supabase, profileId);
      if (!current()) return;
      applyFollow(result.following);
      invalidateQueries(profileKey);
      invalidateQueries('feed:');
    } catch (error) {
      if (snapshot) setQueryData(headerKey, snapshot);
      throw error;
    }
  });
  const handleBlockToggle = () => {
    if (!currentUserId || !profileId || operation.current !== null) return;
    Alert.alert(t("Block User"), t("Block this user? Manage blocked users in Settings."), [{ text: t("Cancel"), style: 'cancel' }, { text: t("Block"), style: 'destructive', onPress: async () => {
      await perform(async current => {
        await blockUser(supabase, currentUserId, profileId);
        if (current()) {
          if (profileKey) invalidateQueries(profileKey);
          invalidateQueries('feed:');
          invalidateQueries('tag:');
          invalidateQueries('post:');
          router.dismissTo('/(drawer)/(tabs)');
        }
      });
    } }]);
  };
  const handleReportUser = async (reason: string) => {
    if (!profileId) return;
    try {
      await submitReport(supabase, 'user', profileId, reason);
      Alert.alert(t('Reported'), t('Profile.userReported'));
    } catch (error) {
      Alert.alert(t('Error'), errorText(error));
    }
  };
  const handleMessage = () => perform(async current => {
    if (!currentUserId || !profileId) return;
    const conversation = await getOrCreateConversation(supabase, profileId);
    if (current()) router.push('/messages/' + conversation.id);
  });

  const items: (PostWithAuthor | ProfileBottle)[] = activeTab === 'bottles' ? (bottles.data?.bottles ?? []) : posts.items;
  const viewerBottles = bottles.data?.mine ?? [];
  const tabLoading = activeTab === 'bottles' ? bottles.loading : posts.loading;
  const loadError = header.error ? t('Mobile.p30')
    : activeTab === 'bottles' ? (bottles.error ? t('Mobile.p30') : '')
    : (posts.error || posts.moreError ? t('Mobile.p30') : '');

  return (
    <>
      <ProfileScreen
        username={username}
        currentUserId={currentUserId}
        profile={header.data?.profile ?? null}
        loading={header.loading}
        tabLoading={tabLoading}
        loadError={loadError}
        operationError={operationError}
        pending={pending}
        isFollowing={header.data?.isFollowing ?? false}
        followsViewer={header.data?.followsViewer ?? false}
        counts={header.data?.counts ?? { followers: 0, following: 0 }}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        items={items}
        viewerBottles={viewerBottles}
        hasMore={activeTab === 'bottles' ? false : posts.hasMore}
        loadingMore={posts.loadingMore}
        unreadPendingAsks={unread.pendingAsks}
        onLoadOlder={() => void posts.loadMore()}
        onRetry={reloadAll}
        onFollowToggle={handleFollowToggle}
        onMessage={handleMessage}
        onBlockToggle={handleBlockToggle}
        onReportUser={handleReportUser}
        onDeleted={reloadAll}
        onCompare={setCompareItem}
      />
      {compareItem?.bottle_templates && (
        <BottleComparisonModal
          visible={!!compareItem}
          onClose={() => setCompareItem(null)}
          title={shouldLocalizeBottleTemplate(compareItem.bottle_templates) ? bottleText(t, compareItem.bottle_templates.title) : compareItem.bottle_templates.title}
          targetUsername={username}
          ownerAnswers={bottleAnswers(compareItem.answers, compareItem.bottle_templates.schema)}
          viewerAnswers={bottleAnswers(viewerBottles.find(b => b.template_id === compareItem.template_id)?.answers, compareItem.bottle_templates.schema)}
          color={compareItem.color_hex || '#9370DB'}
          localizeLabels={shouldLocalizeBottleTemplate(compareItem.bottle_templates)}
          onFillOrCompare={() => {
            const tid = compareItem.bottle_templates!.id;
            setCompareItem(null);
            router.push(`/bottles/${tid}`);
          }}
          onAskAboutBottle={() => {
            const tmpl = compareItem.bottle_templates!;
            const resolvedTitle = shouldLocalizeBottleTemplate(tmpl) ? bottleText(t, tmpl.title) : tmpl.title;
            setCompareItem(null);
            router.push({ pathname: '/profile/[username]/ask', params: { username, context: resolvedTitle } });
          }}
        />
      )}
    </>
  );
}
