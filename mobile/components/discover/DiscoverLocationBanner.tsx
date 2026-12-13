import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity, Linking, Platform } from 'react-native';
import * as LucideIcons from 'lucide-react-native';

interface DiscoverLocationBannerProps {
  visible: boolean;
  denied: boolean;
  onRetry: () => void;
}

export function DiscoverLocationBanner({ visible, denied, onRetry }: DiscoverLocationBannerProps) {
  const { t } = useLanguage();
  if (!visible) return null;
  return (
    <View className="mx-4 mb-2 p-3.5 bg-yellow-500/10 border border-yellow-500/30 rounded-2xl">
      <View className="flex-row items-center mb-1.5">
        <LucideIcons.MapPinOff size={16} color="#eab308" />
        <Text className="text-yellow-500 font-bold text-sm ml-2">
          {denied ? t("Settings.locationPermissionTitle") : t("Discover.locationUnavailableTitle")}
        </Text>
      </View>
      <Text className="text-muted-foreground text-xs mb-3">
        {denied ? t("Settings.locationPermissionBody") : t("Discover.locationUnavailableBody")}
      </Text>
      <View className="flex-row gap-2">
        {denied && Platform.OS !== 'web' && (
          <TouchableOpacity
            onPress={() => {
              if (Platform.OS === 'ios') void Linking.openURL('app-settings:');
              else if (Platform.OS === 'android') void Linking.openSettings();
            }}
            className="flex-1 bg-yellow-500/20 rounded-full py-2 items-center"
          >
            <Text className="text-yellow-500 text-xs font-bold">{t("Settings.locationPermissionOpenSettings")}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onRetry}
          className="flex-1 bg-card border border-border rounded-full py-2 items-center"
        >
          <Text className="text-foreground text-xs">{t("Settings.locationPermissionRetry")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
