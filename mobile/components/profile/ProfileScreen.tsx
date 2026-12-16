import { useLanguage } from '../Language';
import { Alert, View, Text, ActivityIndicator, Image, TouchableOpacity, ScrollView } from 'react-native';
import { useState } from 'react';
import PostItem from '../PostItem';
import type { Database, Profile, PostWithAuthor } from '@otkr/types';
import BottlePoster from '../BottlePoster';
import { bottleAnswers, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../../utils/preference-bottles';
import { localizePronouns, localizeRole } from '../../utils/profile-labels';
import { profileShareUrl } from '../../utils/share-links';
import { shareContent } from '../../utils/share';
import * as LucideIcons from 'lucide-react-native';
import { PostList } from '../PostList';
import { Link, useRouter } from 'expo-router';
import ActionSheet from '../ActionSheet';
import ReportReasonSheet, { type ReportReason } from '../ReportReasonSheet';

type UserBottle = Database['public']['Tables']['user_bottles']['Row'];
export type ProfileBottle = UserBottle & { bottle_templates: Database['public']['Tables']['bottle_templates']['Row'] | null };
export type ProfileTab = 'posts' | 'qa' | 'reposts' | 'likes' | 'bottles' | 'bookmarks';

export interface ProfileScreenProps {
  username: string;
  currentUserId: string | null;
  profile: Profile | null;
  loading: boolean;
  tabLoading: boolean;
  loadError: string;
  operationError: string;
  pending: boolean;
  isFollowing: boolean;
  followsViewer: boolean;
  counts: { followers: number; following: number };
  activeTab: ProfileTab;
  onSelectTab: (tab: ProfileTab) => void;
  items: (PostWithAuthor | ProfileBottle)[];
  viewerBottles: UserBottle[];
  hasMore: boolean;
  loadingMore: boolean;
  unreadPendingAsks: number;
  onLoadOlder: () => void;
  onRetry: () => void;
  onFollowToggle: () => void;
  onMessage: () => void;
  onBlockToggle: () => void;
  onReportUser: (reason: ReportReason) => void;
  onDeleted: () => void;
  onCompare: (item: ProfileBottle) => void;
}

export function ProfileScreen({
  username,
  currentUserId,
  profile,
  loading,
  tabLoading,
  loadError,
  operationError,
  pending,
  isFollowing,
  followsViewer,
  counts,
  activeTab,
  onSelectTab,
  items,
  viewerBottles,
  hasMore,
  loadingMore,
  unreadPendingAsks,
  onLoadOlder,
  onRetry,
  onFollowToggle,
  onMessage,
  onBlockToggle,
  onReportUser,
  onDeleted,
  onCompare,
}: ProfileScreenProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const isCurrentUser = profile?.id === currentUserId;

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
        {!!loadError && <TouchableOpacity onPress={onRetry} className="p-4"><Text className="text-rose-400">{loadError} {t('Mobile.retry')}</Text></TouchableOpacity>}
      </View>
    );
  }

  const handleShareProfile = () => {
    const shareUsername = profile.username;
    const url = profileShareUrl(shareUsername);
    void shareContent({
      title: t('Share.profile'),
      message: t('Share.profileMessage', { username: shareUsername, url }),
      url,
    }).then(outcome => {
      if (outcome === 'copied') Alert.alert(t('Share.linkCopiedTitle'), url);
      else if (outcome === 'failed') Alert.alert(t('Error'), t('Share.shareFailed'));
    });
  };

  return (
    <View className="flex-1 bg-background">
      <PostList<PostWithAuthor | ProfileBottle>
        key={activeTab}
        data={items}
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
                    onPress={onMessage}
                  >
                    <Text className="font-bold text-foreground">{t("Message")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button" disabled={pending}
                    className={`px-4 min-h-12 justify-center rounded-full ${isFollowing ? 'bg-muted' : 'bg-white'}`}
                    onPress={onFollowToggle}
                  >
                    <Text className={`font-bold ${isFollowing ? 'text-foreground' : 'text-black'}`}>
                      {isFollowing ? t("Following") : t("Follow")}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="profile-more" accessibilityRole="button" disabled={pending} accessibilityLabel={t('More Options')}
                    className="w-12 h-12 items-center justify-center rounded-full bg-muted"
                    onPress={() => setMenuVisible(true)}
                  >
                    <LucideIcons.MoreHorizontal size={18} color="#9ca3af" />
                  </TouchableOpacity>
                </View>
              )}
            </View>
            <View className="flex-row items-center justify-between mb-1">
              <Text className="text-xl font-bold text-foreground flex-1 mr-2">{profile.username}</Text>
              <TouchableOpacity
                testID="profile-share"
                accessibilityRole="button"
                accessibilityLabel={t('Share.profile')}
                onPress={handleShareProfile}
                className="w-10 h-10 rounded-full bg-muted items-center justify-center"
              >
                <LucideIcons.Share2 size={18} color="#a1a1aa" />
              </TouchableOpacity>
            </View>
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
              {!isCurrentUser && followsViewer && (
                <View testID="profile-relationship-badge" className="px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/20">
                  <Text className="text-rose-400 text-xs font-medium">{t(isFollowing ? 'Profile.mutual' : 'Profile.followsYou')}</Text>
                </View>
              )}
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

            {isCurrentUser && unreadPendingAsks > 0 && (
              <TouchableOpacity
                onPress={() => router.push('/asks/inbox')}
                accessibilityRole="button"
                className="mb-4 px-4 py-3 rounded-xl bg-rose-500/20 border border-rose-500/50 flex-row items-center justify-between"
              >
                <View className="flex-row items-center flex-1 mr-2">
                  <LucideIcons.Mail size={16} color="#fda4af" />
                  <Text className="text-rose-200 text-sm font-semibold ml-2">
                    {t('Asks.pendingBanner', { count: unreadPendingAsks })}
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
                  onPress={() => onSelectTab(tab)}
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
                      onPress={() => onCompare(item)}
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
              onDeleted={onDeleted}
              compact={false}
            />
          );
        }}
        ListFooterComponent={hasMore ? <TouchableOpacity disabled={loadingMore} onPress={onLoadOlder} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text></TouchableOpacity> : null}
        ListEmptyComponent={
          tabLoading ? (
            <View className="py-10 items-center"><ActivityIndicator /></View>
          ) : (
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
          )
        }
      />
      <ActionSheet
        visible={menuVisible}
        title={t('More Options')}
        options={[
          { text: t('Profile.reportUser'), destructive: true, testID: 'profile-report-user', onPress: () => setReportVisible(true) },
          { text: t('Profile.blockUser'), destructive: true, testID: 'profile-block-user', onPress: onBlockToggle },
        ]}
        onClose={() => setMenuVisible(false)}
      />
      <ReportReasonSheet
        visible={reportVisible}
        title={t('Profile.reportUser')}
        message={t('Profile.reportUserReason')}
        onClose={() => setReportVisible(false)}
        onSelect={onReportUser}
      />
    </View>
  );
}
