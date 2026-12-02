import { useLanguage } from './Language';
import { View, Text, TouchableOpacity, Linking, ScrollView, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as LucideIcons from 'lucide-react-native';
import { useRouter } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { formatDistanceLabel, type DiscoverProfile } from '@otkr/api';
import { bottleText } from '../utils/preference-bottles';
import { localizePronouns, localizeRole } from '../utils/profile-labels';

interface DiscoverCardProps {
  profile: DiscoverProfile;
  onDismiss: () => void;
  onSkip?: (profile: DiscoverProfile) => void;
  onFollow: (profileId: string) => void;
  onMessage?: (profileId: string) => void;
  onInvite?: (profileId: string) => void;
  forumBaseUrl?: string;
  isBackCard?: boolean;
}

export default function DiscoverCard({ profile, onDismiss, onSkip, onFollow, onMessage, onInvite, forumBaseUrl, isBackCard = false }: DiscoverCardProps) {
  const { t } = useLanguage();
  const router = useRouter();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const swipeThreshold = Math.max(80, screenWidth * 0.28);
  const maxCardHeight = Math.max(360, screenHeight * 0.70);
  const isShowcase = !!profile.is_showcase;
  const sourceUsername = profile.source_username;

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const rotation = useSharedValue(0);
  const opacity = useSharedValue(1);

  const dismiss = (direction: 'left' | 'right') => {
    if (isBackCard) return;
    const target = direction === 'left' ? -screenWidth * 1.5 : screenWidth * 1.5;
    translateX.value = withTiming(target, { duration: 300 });
    opacity.value = withTiming(0, { duration: 300 }, () => {
      runOnJS(onDismiss)();
    });
    if (direction === 'right') {
      runOnJS(isShowcase && onInvite ? onInvite : onFollow)(profile.id);
    } else if (onSkip) {
      runOnJS(onSkip)(profile);
    }
  };

  const panGesture = Gesture.Pan()
    .enabled(!isBackCard)
    .activeOffsetX([-18, 18])
    .onUpdate((event) => {
      translateX.value = event.translationX;
      translateY.value = event.translationY * 0.3;
      rotation.value = (event.translationX / screenWidth) * 15;
    })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > swipeThreshold) {
        runOnJS(dismiss)(event.translationX > 0 ? 'right' : 'left');
      } else {
        translateX.value = withSpring(0);
        translateY.value = withSpring(0);
        rotation.value = withSpring(0);
      }
    });

  const cardStyle = useAnimatedStyle(() => {
    if (isBackCard) {
      return {
        transform: [{ scale: 0.95 }, { translateY: 14 }],
        opacity: 0.72,
      };
    }
    return {
      transform: [
        { translateX: translateX.value },
        { translateY: translateY.value },
        { rotate: `${rotation.value}deg` },
      ],
      opacity: opacity.value,
    };
  });

  const leftIndicatorStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, -translateX.value / swipeThreshold) * 0.8,
  }));

  const rightIndicatorStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, translateX.value / swipeThreshold) * 0.8,
  }));

  const avatarSource = profile.avatar_url
    ? { uri: profile.avatar_url }
    : require('../assets/icon.png');

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View
        pointerEvents={isBackCard ? 'none' : 'auto'}
        style={[cardStyle, { position: 'absolute', width: '100%', maxHeight: maxCardHeight, zIndex: isBackCard ? 0 : 1 }]}
        className="bg-card border border-border rounded-3xl overflow-hidden"
      >
        {/* Swipe indicators */}
        <Animated.View style={[leftIndicatorStyle, { position: 'absolute', top: 24, left: 24, zIndex: 10 }]}>
          <View className="bg-red-500/90 rounded-xl px-4 py-2">
            <Text className="text-white font-bold text-lg">{t("跳过")}</Text>
          </View>
        </Animated.View>
        <Animated.View style={[rightIndicatorStyle, { position: 'absolute', top: 24, right: 24, zIndex: 10 }]}>
          <View className="bg-green-500/90 rounded-xl px-4 py-2">
            <Text className="text-white font-bold text-lg">{isShowcase ? t("邀请加入") : t("关注")}</Text>
          </View>
        </Animated.View>

        <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={{ paddingBottom: 4 }}>
          {/* Showcase badge */}
          {isShowcase && (
            <View className="items-center pt-4 pb-0">
              <View className="flex-row items-center bg-amber-500/20 rounded-full px-3 py-1">
                <LucideIcons.Globe size={12} color="#f59e0b" />
                <Text className="text-amber-500 text-xs font-bold ml-1">{t("来自论坛")}</Text>
              </View>
            </View>
          )}

          {/* Avatar & Username */}
          <TouchableOpacity
            disabled={isShowcase}
            activeOpacity={isShowcase ? 1 : 0.8}
            onPress={() => router.push(`/profile/${profile.username}`)}
            className={`items-center ${isShowcase ? 'pt-3' : 'pt-6'}`}
          >
            <View className="pb-3">
              <Image
                source={avatarSource}
                style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: '#18181b' }}
              />
            </View>
            <View className="items-center px-6 pb-2">
              <Text className="text-2xl font-bold text-foreground text-center">{profile.username}</Text>
            </View>
          </TouchableOpacity>

          {/* Compatibility badge */}
          {profile.compatibility && profile.compatibility.percentage !== null && (
            <View className="items-center pb-2">
              <View className="bg-rose-500/20 rounded-full px-4 py-1.5 flex-row items-center">
                <LucideIcons.Heart size={14} color="#f43f5e" fill="#f43f5e" />
                <Text className="text-rose-400 font-bold ml-1.5">
                  {t("Bottle.match", { percentage: profile.compatibility.percentage })}
                </Text>
              </View>
              {profile.compatibility.overlap.length > 0 && (
                <Text className="text-muted-foreground text-xs mt-1 px-8 text-center" numberOfLines={2}>
                  {profile.compatibility.overlap
                    .map((label) => (profile.compatibility?.localizeLabels ? bottleText(t, label) : label))
                    .join(', ')}
                </Text>
              )}
            </View>
          )}

          {/* Info tags */}
          <View className="flex-row flex-wrap justify-center gap-2 px-6 pb-3">
            {(() => {
              const label = formatDistanceLabel(profile.distance_km);
              if (!label) return null;
              const display = label === 'sameCity'
                ? t('同城')
                : label === '< 1 km'
                  ? t('Discover.distanceLt1')
                  : label === '1-5 km'
                    ? t('Discover.distance1to5')
                    : t('Discover.distance5to20');
              return (
                <View className="px-3 py-1.5 rounded-full bg-green-500/10 border border-green-500/20 flex-row items-center">
                  <LucideIcons.Navigation size={12} color="#22c55e" />
                  <Text className="text-green-500 text-sm font-medium ml-1">{display}</Text>
                </View>
              );
            })()}
            {profile.activity_band && (
              <View className="px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 flex-row items-center">
                <LucideIcons.Sparkles size={12} color="#10b981" />
                <Text className="text-emerald-400 text-sm font-medium ml-1">
                  {profile.activity_band === 'today' ? t('Discover.activeToday') : t('Discover.activeThisWeek')}
                </Text>
              </View>
            )}
            {!!profile.location_region && (
              <View className="px-3 py-1.5 rounded-full bg-muted flex-row items-center">
                <LucideIcons.MapPin size={12} color="#a1a1aa" />
                <Text className="text-muted-foreground text-sm ml-1">{profile.location_region}</Text>
              </View>
            )}
            {!!profile.role && (
              <View className="px-3 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/20">
                <Text className="text-rose-500 text-sm font-medium">{localizeRole(t, profile.role)}</Text>
              </View>
            )}
            {!!profile.pronouns && (
              <View className="px-3 py-1.5 rounded-full bg-muted">
                <Text className="text-muted-foreground text-sm">{localizePronouns(t, profile.pronouns)}</Text>
              </View>
            )}
          </View>

          {/* Kinks */}
          {profile.kinks && profile.kinks.length > 0 && (
            <View className="flex-row flex-wrap justify-center gap-1.5 px-6 pb-3">
              {profile.kinks.slice(0, 6).map((kink: string) => (
                <View key={kink} className="px-2.5 py-1 rounded-full bg-indigo-500/10">
                  <Text className="text-indigo-400 text-xs font-medium">{kink}</Text>
                </View>
              ))}
              {profile.kinks.length > 6 && (
                <View className="px-2.5 py-1 rounded-full bg-muted">
                  <Text className="text-muted-foreground text-xs">+{profile.kinks.length - 6}</Text>
                </View>
              )}
            </View>
          )}

          {/* Bio preview */}
          {!!profile.bio && (
            <View className="px-6 pb-3">
              <Text numberOfLines={3} className="text-muted-foreground text-sm text-center">
                {profile.bio}
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Action buttons */}
        <View className="flex-row justify-center gap-4 px-6 pt-2 pb-4 border-t border-border/40">
          <TouchableOpacity
            onPress={() => dismiss('left')}
            accessibilityRole="button"
            accessibilityLabel={t("跳过")}
            className="w-14 h-14 rounded-full bg-muted items-center justify-center"
          >
            <LucideIcons.X size={24} color="#ef4444" />
          </TouchableOpacity>

          {isShowcase ? (
            <>
              <TouchableOpacity
                onPress={() => {
                  if (forumBaseUrl && sourceUsername) {
                    void Linking.openURL(`${forumBaseUrl}/u/${sourceUsername}/summary`);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={t("在论坛查看")}
                className="w-14 h-14 rounded-full bg-amber-500/20 items-center justify-center"
              >
                <LucideIcons.ExternalLink size={24} color="#f59e0b" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => dismiss('right')}
                accessibilityRole="button"
                accessibilityLabel={t("邀请加入")}
                className="w-14 h-14 rounded-full bg-rose-500/20 items-center justify-center"
              >
                <LucideIcons.UserPlus size={24} color="#f43f5e" />
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                onPress={() => router.push(`/profile/${profile.username}`)}
                accessibilityRole="button"
                accessibilityLabel={t("查看主页")}
                className="w-14 h-14 rounded-full bg-muted items-center justify-center"
              >
                <LucideIcons.User size={24} color="#a1a1aa" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  const overlap = profile.compatibility?.overlap?.slice(0, 3)
                    .map(label => (profile.compatibility?.localizeLabels ? bottleText(t, label) : label))
                    .join(' · ');
                  router.push(
                    overlap
                      ? { pathname: '/profile/[username]/ask', params: { username: profile.username, context: overlap } }
                      : `/profile/${profile.username}/ask`,
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel={t("提问")}
                className="w-14 h-14 rounded-full bg-muted items-center justify-center"
              >
                <LucideIcons.MessageSquare size={24} color="#8b5cf6" />
              </TouchableOpacity>

              {onMessage && (
                <TouchableOpacity
                  onPress={() => onMessage(profile.id)}
                  accessibilityRole="button"
                  accessibilityLabel={t("Message")}
                  className="w-14 h-14 rounded-full bg-muted items-center justify-center"
                >
                  <LucideIcons.Send size={22} color="#38bdf8" />
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={() => dismiss('right')}
                accessibilityRole="button"
                accessibilityLabel={t("关注")}
                className="w-14 h-14 rounded-full bg-rose-500/20 items-center justify-center"
              >
                <LucideIcons.Heart size={24} color="#f43f5e" />
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Swipe hint */}
        <View className="items-center pb-4">
          <Text className="text-muted-foreground/50 text-xs">
            {isShowcase ? t("← 跳过 | 邀请加入 →") : t("← 跳过 | 关注 →")}
          </Text>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}
