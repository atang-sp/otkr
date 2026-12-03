import { useLanguage } from './Language';
import { View, Text, ActivityIndicator, Image, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '../utils/supabase';
import PostItem from './PostItem';
import { loadPostPage, loadProfileActivityPage, loadProfileQaPosts, loadBookmarkPage, getOrCreateConversation, blockUser, getProfileByUsername, getFollowStatus, getFollowCounts, getUserBottlesWithTemplates, toggleFollow as apiToggleFollow, type TimelineCursor } from '@otkr/api';
import type { Database, Profile, PostWithAuthor } from '@otkr/types';
import BottlePoster from './BottlePoster';
import BottleComparisonModal from './BottleComparisonModal';
import { bottleAnswers, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../utils/preference-bottles';
import { localizePronouns, localizeRole } from '../utils/profile-labels';
import * as LucideIcons from 'lucide-react-native';
import { PostList } from './PostList';
import { useRouter, Link, useFocusEffect } from 'expo-router';
import { useAccountNavigation } from './AccountNavigation';

type UserBottle = Database['public']['Tables']['user_bottles']['Row'];
type ProfileBottle = UserBottle & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] | null };
type ProfileProps = { username: string; currentUserId: string | null };
export default function ProfileView(props: ProfileProps) {
  return <ProfileContent key={props.username + '|' + props.currentUserId} {...props} />;
}
function ProfileContent({ username, currentUserId }: ProfileProps) {
  const { t, errorText } = useLanguage();
  const { unread } = useAccountNavigation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [viewerBottles, setViewerBottles] = useState<UserBottle[]>([]);
  const [bottles, setBottles] = useState<ProfileBottle[]>([]);
  const [posts, setPosts] = useState<PostWithAuthor[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'posts' | 'qa' | 'reposts' | 'likes' | 'bottles' | 'bookmarks'>('posts');
  const [compareItem, setCompareItem] = useState<ProfileBottle | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const isCurrentUser = profile?.id === currentUserId;
  const [operationError, setOperationError] = useState('');
  const [pending, setPending] = useState(false);
  const operation = useRef<number | null>(null), operationSequence = useRef(0);
  const focused = useRef(false);
  const router = useRouter();
  const requestId = useRef(0);
  const cursor = useRef<TimelineCursor | null>(null);
  const pageBusy = useRef(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [counts, setCounts] = useState({ followers:0, following:0 });


  const fetchTabPage = useCallback(async (profileId: string, request: number, older = false) => {
    if (activeTab === 'bottles') {
      const [bottlesData, mineData] = await Promise.all([
        getUserBottlesWithTemplates(supabase, profileId),
        currentUserId ? getUserBottlesWithTemplates(supabase, currentUserId) : Promise.resolve([]),
      ]);
      if (request !== requestId.current) return;
      setBottles(bottlesData); setViewerBottles(mineData); setHasMore(false);
      return;
    }
    const options = {viewerId:currentUserId || '',before:older ? cursor.current || undefined : undefined};
    const page = activeTab === 'bookmarks' ? await loadBookmarkPage(supabase,{...options})
      : activeTab === 'qa' ? await loadProfileQaPosts(supabase,{...options,profileId})
      : activeTab === 'posts' ? await loadPostPage(supabase,{...options,authorId:profileId})
      : await loadProfileActivityPage(supabase,{...options,kind:activeTab as 'likes' | 'reposts',profileId});
    if (request !== requestId.current) return;
    setPosts(previous => older ? [...previous,...page.posts.filter(post=>!previous.some(existing=>existing.id===post.id))] : page.posts);
    cursor.current=page.cursor; setHasMore(page.hasMore);
  }, [activeTab,currentUserId]);

  const fetchProfileAndData = useCallback(async () => {
    const request=++requestId.current;
    pageBusy.current=false; cursor.current=null; setHasMore(false);
    setLoading(true);
    try {
      const next = await getProfileByUsername(supabase, username);
      if (request !== requestId.current) return;
      const tabOptions = { viewerId: currentUserId || '', before: undefined };
      const [followStatus, followCounts, tabResult] = await Promise.all([
        currentUserId && next.id !== currentUserId ? getFollowStatus(supabase, currentUserId, next.id) : Promise.resolve(false),
        getFollowCounts(supabase, next.id),
        activeTab === 'bottles'
          ? Promise.all([
              getUserBottlesWithTemplates(supabase, next.id),
              currentUserId ? getUserBottlesWithTemplates(supabase, currentUserId) : Promise.resolve([]),
            ]).then(([b, m]) => ({ kind: 'bottles' as const, bottles: b, mine: m }))
          : (activeTab === 'posts'
              ? loadPostPage(supabase, { ...tabOptions, authorId: next.id })
              : activeTab === 'qa'
                ? loadProfileQaPosts(supabase, { ...tabOptions, profileId: next.id })
                : activeTab === 'bookmarks'
                  ? loadBookmarkPage(supabase, { ...tabOptions })
                  : loadProfileActivityPage(supabase, { ...tabOptions, kind: activeTab as 'likes' | 'reposts', profileId: next.id })
            ).then(page => ({ kind: 'posts' as const, page })),
      ]);
      if (request !== requestId.current) return;
      setProfile(next); setIsFollowing(followStatus);
      setCounts(followCounts);
      if (tabResult.kind === 'bottles') {
        setBottles(tabResult.bottles); setViewerBottles(tabResult.mine); setHasMore(false);
      } else {
        setPosts(tabResult.page.posts); cursor.current = tabResult.page.cursor; setHasMore(tabResult.page.hasMore);
      }
      setLoadError('');
    } catch { if (request === requestId.current) { setProfile(null); setPosts([]); setLoadError(t('Mobile.p30')); } }
    finally { if (request === requestId.current) { setLoading(false); setLoadingMore(false); } }
  }, [username,currentUserId,activeTab,t]);

  const prevTab = useRef(activeTab);
  useEffect(() => {
    if (!profile || activeTab === prevTab.current) { prevTab.current = activeTab; return; }
    prevTab.current = activeTab;
    const request = ++requestId.current;
    cursor.current = null;
    pageBusy.current = false;
    void Promise.resolve().then(() => {
      if (request !== requestId.current) return undefined;
      setLoadingMore(true);
      setLoadError('');
      return fetchTabPage(profile.id, request);
    }).then(() => {
      if (request === requestId.current) { setLoading(false); setLoadingMore(false); }
    }).catch(() => {
      if (request === requestId.current) { setLoadError(t('Mobile.p30')); setLoading(false); setLoadingMore(false); }
    });
    return () => { requestId.current++; };
  }, [activeTab, profile, fetchTabPage, t]);

  useFocusEffect(useCallback(()=>{void fetchProfileAndData(); return ()=>{requestId.current++;};},[fetchProfileAndData]));
  useFocusEffect(useCallback(() => {
    focused.current = true;
    operation.current = null; setPending(false); setOperationError('');
    return () => { focused.current = false; operationSequence.current++; operation.current = null; };
  }, []));
  const loadOlder = async () => {
    if (!profile || !hasMore || pageBusy.current || !cursor.current) return;
    const request=requestId.current;
    pageBusy.current=true; setLoadingMore(true);
    try { await fetchTabPage(profile.id,request,true); if (request === requestId.current) setLoadError(''); }
    catch { if (request === requestId.current) setLoadError(t('Mobile.p30')); }
    finally { if (request === requestId.current) { pageBusy.current=false; setLoadingMore(false); } }
  };
  const perform = async (task: (current: () => boolean) => Promise<void>) => {
    if (!focused.current || !currentUserId || !profile || operation.current !== null) return;
    const token = ++operationSequence.current;
    operation.current = token; setPending(true); setOperationError('');
    try {
      const { data: { user }, error } = await supabase.auth.getUser();
      if (error || !user || user.id !== currentUserId) throw new Error('Please sign in again.');
      if (operation.current === token) await task(() => focused.current && operation.current === token);
    } catch (cause) { if (operation.current === token) setOperationError(errorText(cause)); }
    finally { if (operation.current === token) { operation.current = null; setPending(false); } }
  };
  const handleFollowToggle = () => perform(async current => {
    if (!currentUserId || !profile) return;
    await apiToggleFollow(supabase, profile.id);
    if (current()) await fetchProfileAndData();
  });
  const handleBlockToggle = () => {
    if (!currentUserId || !profile || operation.current !== null) return;
    Alert.alert(t("Block User"), t("Block this user? Manage blocked users in Settings."), [{ text: t("Cancel"), style: 'cancel' }, { text: t("Block"), style: 'destructive', onPress: async () => {
      await perform(async current => { await blockUser(supabase, currentUserId, profile.id); if (current()) router.dismissTo('/(drawer)/(tabs)'); });
    } }]);
  };
  const handleMessage = () => perform(async current => {
    if (!currentUserId || !profile) return;
    const conversation=await getOrCreateConversation(supabase,profile.id); if (current()) router.push('/messages/'+conversation.id);
  });

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!profile) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <Text className="text-foreground">{t("Profile not found.")}</Text>
        {!!loadError && <TouchableOpacity onPress={()=>void fetchProfileAndData()} className="p-4"><Text className="text-rose-400">{loadError} {t('Mobile.retry')}</Text></TouchableOpacity>}
      </View>
    );
  }

  return (
        <View className="flex-1 bg-background">
      <PostList<PostWithAuthor | ProfileBottle>
        key={activeTab}
        data={activeTab === 'bottles' ? bottles : posts}
        getItemType={(item) => ('template_id' in item ? 'bottle' : 'post')}
        numColumns={1}
        ListHeaderComponent={

          <View className="p-4 border-b border-border">
            {!!loadError && <Text className="text-rose-400">{loadError}</Text>}
            {!!operationError && <Text testID="profile-operation-error" accessibilityRole="alert" className="text-red-400">{operationError}</Text>}
            <View className="flex-row items-center justify-between flex-wrap gap-3 mb-4">
              {profile.avatar_url ? <Image
                source={{ uri: profile.avatar_url }}
                style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: '#18181b' }}
              /> : <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: '#f43f5e', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: 32, fontWeight: '700' }}>{(profile.username || t("U"))[0].toUpperCase()}</Text>
              </View>}
              {isCurrentUser && <Link href="/settings/edit-profile" asChild>
                <TouchableOpacity accessibilityRole="button" className="border border-border rounded-full px-5 min-h-12 justify-center">
                  <Text className="text-foreground font-bold">{t("编辑个人资料")}</Text>
                </TouchableOpacity>
              </Link>}
              {!isCurrentUser && currentUserId && (
                <View className="flex-row items-center flex-wrap gap-2 flex-shrink">
                  <Link href={`/profile/${username}/ask`} asChild>
                    <TouchableOpacity className="px-4 min-h-12 justify-center rounded-full bg-muted">
                      <Text className="font-bold text-foreground">{t("Ask")}</Text>
                    </TouchableOpacity>
                  </Link>
                  <TouchableOpacity
                    accessibilityRole="button" disabled={pending}
                    className="px-4 min-h-12 justify-center rounded-full bg-muted"
                    onPress={handleMessage}
                  >
                    <Text className="font-bold text-foreground">{t("Message")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button" disabled={pending}
                    className={`px-4 min-h-12 justify-center rounded-full ${isFollowing ? 'bg-muted' : 'bg-white'}`}
                    onPress={handleFollowToggle}
                  >
                    <Text className={`font-bold ${isFollowing ? 'text-foreground' : 'text-black'}`}>
                      {isFollowing ? t("Following") : t("Follow")}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" disabled={pending} accessibilityLabel={t('Block User')}
                    className="w-12 h-12 items-center justify-center rounded-full bg-muted"
                    onPress={handleBlockToggle}
                  >
                    <LucideIcons.MoreHorizontal size={18} color="#9ca3af" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
                        <Text className="text-xl font-bold text-foreground mb-1">{profile.username}</Text>
            <Text className="text-sm text-muted-foreground mb-3">{t("@")}{profile.username}</Text>

            <View className="flex-row gap-4 mb-3">
              <Link href={`/profile/${username}/following`} asChild>
                <TouchableOpacity><Text className="text-muted-foreground"><Text className="text-foreground font-bold">{counts.following}</Text> {t('Profile.following')}</Text></TouchableOpacity>
              </Link>
              <Link href={`/profile/${username}/followers`} asChild>
                <TouchableOpacity><Text className="text-muted-foreground"><Text className="text-foreground font-bold">{counts.followers}</Text> {t('Profile.followers')}</Text></TouchableOpacity>
              </Link>
            </View>
            <View className="flex-row flex-wrap gap-2 mb-3">
              {!!profile.role && (
                <View className="px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20">
                  <Text className="text-rose-500 text-xs font-medium">{localizeRole(t, profile.role)}</Text>
                </View>
              )}
              {!!profile.pronouns && (
                <View className="px-2 py-0.5 rounded-md bg-muted">
                  <Text className="text-muted-foreground text-xs font-medium">{localizePronouns(t, profile.pronouns)}</Text>
                </View>
              )}
              {!!profile.location_region && (
                <View className="px-2 py-0.5 rounded-md bg-muted">
                  <Text className="text-muted-foreground text-xs font-medium">{t("📍")}{profile.location_region}</Text>
                </View>
              )}
              {profile.kinks && profile.kinks.map((kink: string) => (
                <View key={kink} className="px-2 py-0.5 rounded-md bg-indigo-500/10">
                  <Text className="text-indigo-400 text-xs font-medium">{kink}</Text>
                </View>
              ))}
            </View>

            {!!profile.bio && <Text className="text-base text-muted-foreground mb-4">{profile.bio}</Text>}

            {isCurrentUser && unread.pendingAsks > 0 && (
              <TouchableOpacity
                onPress={() => router.push('/asks/inbox')}
                accessibilityRole="button"
                className="mb-4 px-4 py-3 rounded-xl bg-rose-500/20 border border-rose-500/50 flex-row items-center justify-between"
              >
                <View className="flex-row items-center flex-1 mr-2">
                  <LucideIcons.Mail size={16} color="#fda4af" />
                  <Text className="text-rose-200 text-sm font-semibold ml-2">
                    {t('Asks.pendingBanner', { count: unread.pendingAsks })}
                  </Text>
                </View>
                <LucideIcons.ChevronRight size={16} color="#fda4af" />
              </TouchableOpacity>
            )}

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="border-b border-border" contentContainerStyle={{ minWidth: '100%' }}>
              {([...(['posts', 'qa', 'reposts', 'likes', 'bottles'] as const), ...(isCurrentUser ? ['bookmarks' as const] : [])]).map(tab => (
                <TouchableOpacity
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: activeTab === tab }}
                  className={`flex-1 min-w-[68px] px-3 py-3 items-center border-b-2 ${activeTab === tab ? 'border-white' : 'border-transparent'}`}
                  onPress={() => setActiveTab(tab)}
                >
                  <Text numberOfLines={1} className={`text-sm font-bold ${activeTab === tab ? 'text-foreground' : 'text-muted-foreground'}`}>{({ posts: t("动态"), qa: t("Profile.qaTab"), reposts: t("转发"), likes: t("喜欢"), bottles: t("喜好瓶子"), bookmarks: t("Post.bookmark") })[tab]}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        }

        renderItem={({ item }) => {
          if ('template_id' in item) {
            const template = item.bottle_templates;
            if (!template) return null;
            const localize = shouldLocalizeBottleTemplate(template);
            const title = localize ? bottleText(t, template.title) : template.title;
            return (
              <View className="p-4 border-b border-border bg-background">
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-xl font-bold text-foreground flex-1 mr-2">{title}</Text>
                  {item.is_pinned && (
                    <View className="flex-row items-center bg-purple-600/25 border border-purple-500/40 px-2.5 py-1 rounded-full">
                      <LucideIcons.Pin size={12} color="#c084fc" />
                      <Text className="text-purple-300 text-xs ml-1 font-medium">{t('Bottle.pinned')}</Text>
                    </View>
                  )}
                </View>
                {!!template.description && <Text className="text-muted-foreground mb-4">{localize ? bottleText(t, template.description) : template.description}</Text>}

                <BottlePoster title={title} templateId={template.id} localizeLabels={localize} username={username} viewerAnswers={!isCurrentUser ? bottleAnswers(viewerBottles.find(bottle => bottle.template_id === item.template_id)?.answers, template.schema) : undefined} sections={bottleSections(template.schema)}
                  answers={bottleAnswers(item.answers, template.schema)} color={item.color_hex || '#9370DB'} />
                {!isCurrentUser && !template.archived_at && (
                  <View className="flex-row gap-2 mt-3">
                    <TouchableOpacity
                      onPress={() => setCompareItem(item)}
                      accessibilityRole="button"
                      className="flex-1 py-3 rounded-xl bg-card border border-border items-center"
                    >
                      <Text className="text-foreground font-bold text-sm">{t('Bottle.compareAction')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => router.push(`/bottles/${template.id}`)}
                      accessibilityRole="button"
                      className="flex-1 py-3 rounded-xl bg-purple-600/20 border border-purple-500/30 items-center"
                    >
                      <Text className="text-purple-300 font-bold text-sm">{t('Bottle.tryAndCompare')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          }
          return (
            <PostItem
              item={item}
              currentUserId={currentUserId || ''}
              initialLiked={item.initial_liked || false}
              initialReposted={item.initial_reposted || false}
              onDeleted={() => void fetchProfileAndData()}
              compact={false}
            />
          );
        }}
        ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={()=>void loadOlder()} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">{t("Mobile.emptyTab", { tab: t(({ posts: "Profile.postsTab", qa: "Profile.qaTab", reposts: "Profile.repostsTab", likes: "Profile.likesTab", bottles: "SP Preference Bottles", bookmarks: "Post.bookmark" })[activeTab]) })}</Text>
            {activeTab === 'bottles' && isCurrentUser && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.push('/bottles')}
                className="mt-4 bg-purple-600 rounded-full px-6 py-3"
              >
                <Text className="text-white font-bold">{t('Profile.fillBottlesCta')}</Text>
              </TouchableOpacity>
            )}
          </View>
        }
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
    </View>
  );
}
