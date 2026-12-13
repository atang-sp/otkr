import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity, ActivityIndicator, FlatList } from 'react-native';
import { Image } from 'expo-image';
import { formatDistanceLabel, type DiscoverProfile } from '@otkr/api';
import { localizeRole } from '../../utils/profile-labels';

interface DiscoverGridProps {
  profiles: DiscoverProfile[];
  followedIds: Set<string>;
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  onOpenProfile: (username: string) => void;
  onOpenForum: (sourceUsername: string) => void;
  onInvite: (profileId: string) => void;
  onFollow: (profileId: string) => void;
}

export function DiscoverGrid({
  profiles,
  followedIds,
  loading,
  hasMore,
  onLoadMore,
  onOpenProfile,
  onOpenForum,
  onInvite,
  onFollow,
}: DiscoverGridProps) {
  const { t } = useLanguage();
  return (
    <FlatList
      data={profiles}
      key="grid"
      numColumns={2}
      className="w-full flex-1"
      contentContainerStyle={{ paddingBottom: 96, gap: 10 }}
      columnWrapperStyle={{ gap: 10 }}
      keyExtractor={item => `${item.is_showcase ? 'sc' : 'u'}-${item.id}`}
      onEndReached={() => {
        if (hasMore && !loading) onLoadMore();
      }}
      onEndReachedThreshold={0.4}
      renderItem={({ item }) => {
        const distText = formatDistanceLabel(item.distance_km);
        const displayDist = distText === 'sameCity' ? t('Discover.sameCity') : distText;
        const isFollowed = followedIds.has(item.id);
        return (
          <TouchableOpacity
            onPress={() => {
              if (item.is_showcase) {
                if (item.source_username) onOpenForum(item.source_username);
              } else {
                onOpenProfile(item.username);
              }
            }}
            className="flex-1 bg-card border border-border rounded-2xl p-3"
          >
            <View className="items-center mb-2">
              <Image
                source={item.avatar_url ? { uri: item.avatar_url } : require('../../assets/icon.png')}
                style={{ width: 64, height: 64, borderRadius: 32 }}
                contentFit="cover"
              />
            </View>
            <Text className="text-foreground font-bold text-sm text-center" numberOfLines={1}>
              @{item.username}
            </Text>
            <View className="flex-row flex-wrap justify-center gap-1 mt-1">
              {!!item.role && (
                <Text className="text-purple-300 text-[11px]" numberOfLines={1}>{localizeRole(t, item.role)}</Text>
              )}
              {item.activity_band === 'today' && (
                <Text className="text-emerald-400 text-[10px]">· {t('Discover.activeToday')}</Text>
              )}
            </View>
            <Text className="text-muted-foreground text-[11px] text-center mt-0.5" numberOfLines={1}>
              {[displayDist, item.location_region].filter(Boolean).join(' · ') || (item.is_showcase ? t('Discover.fromForum') : '')}
            </Text>
            {item.compatibility?.percentage != null && (
              <View className="mt-1.5 self-center bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-full">
                <Text className="text-rose-300 text-[11px] font-bold">{item.compatibility.percentage}%</Text>
              </View>
            )}
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation();
                if (item.is_showcase) onInvite(item.id);
                else onFollow(item.id);
              }}
              className={`mt-2.5 py-1.5 rounded-full items-center ${item.is_showcase ? 'bg-amber-500/20' : isFollowed ? 'bg-muted' : 'bg-rose-500/20'}`}
            >
              <Text className={`text-xs font-semibold ${item.is_showcase ? 'text-amber-300' : isFollowed ? 'text-muted-foreground' : 'text-rose-300'}`}>
                {item.is_showcase ? t('邀请加入') : isFollowed ? t('Profile.following') : t('关注')}
              </Text>
            </TouchableOpacity>
          </TouchableOpacity>
        );
      }}
      ListFooterComponent={loading ? <ActivityIndicator color="#9370DB" className="my-4" /> : null}
    />
  );
}
