import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity } from 'react-native';
import * as LucideIcons from 'lucide-react-native';

interface DiscoverEmptyStateProps {
  viewerRegion: string | null;
  regionCount: number | null;
  skipCount: number;
  resettingSkips: boolean;
  onInviteFriends: () => void;
  onUndoSkip: () => void;
  onResetSkips: () => void;
  onRefresh: () => void;
}

export function DiscoverEmptyState({
  viewerRegion,
  regionCount,
  skipCount,
  resettingSkips,
  onInviteFriends,
  onUndoSkip,
  onResetSkips,
  onRefresh,
}: DiscoverEmptyStateProps) {
  const { t } = useLanguage();
  return (
    <View className="items-center px-8">
      <LucideIcons.Users size={48} color="#3f3f46" />
      <Text className="text-foreground text-lg font-bold mt-4 text-center">
        {t("暂时没有更多人了")}
      </Text>
      {viewerRegion && regionCount !== null && (
        <Text className="text-muted-foreground text-sm mt-2 text-center">
          {t("Discover.regionCount", { region: viewerRegion, count: regionCount })}
        </Text>
      )}
      <Text className="text-muted-foreground text-sm mt-2 text-center">
        {t("邀请你附近的朋友加入，成为这里的第一批人")}
      </Text>
      <TouchableOpacity onPress={onInviteFriends} className="mt-6 bg-rose-500 rounded-full px-6 py-3">
        <Text className="text-white font-bold">{t("邀请朋友")}</Text>
      </TouchableOpacity>
      {skipCount > 0 && (
        <TouchableOpacity
          onPress={onUndoSkip}
          className="mt-3 bg-amber-500/20 border border-amber-500/30 rounded-full px-6 py-2.5"
        >
          <Text className="text-amber-300 text-sm font-medium">{t("Discover.undoSkip")}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        onPress={onResetSkips}
        disabled={resettingSkips}
        className="mt-3 bg-card border border-border rounded-full px-6 py-2.5"
      >
        <Text className="text-foreground text-sm">
          {resettingSkips ? t("处理中…") : t("Discover.resetSkips")}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onRefresh} className="mt-2 px-6 py-2.5">
        <Text className="text-muted-foreground">{t("重新发现")}</Text>
      </TouchableOpacity>
    </View>
  );
}
