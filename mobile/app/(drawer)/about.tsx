import { View, Text, TouchableOpacity } from 'react-native';
import { useLanguage } from '../../components/Language';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import { Link, Stack } from 'expo-router';

export default function AboutScreen() {
  const { t } = useLanguage();
  const version = Application.nativeApplicationVersion || Constants.expoConfig?.version || '0.0.0';
  const build = Application.nativeBuildVersion || (Constants.expoConfig?.android?.versionCode ? String(Constants.expoConfig.android.versionCode) : '');
  const buildDate = process.env.EXPO_PUBLIC_BUILD_DATE || '';

  return (
    <View className="flex-1 bg-background p-6 items-center pt-20">
      <Stack.Screen options={{ title: t("Sidebar.about") }} />
      <Text className="text-foreground text-3xl font-bold mb-4">OTKr</Text>
      <Text className="text-muted-foreground text-lg mb-2">{t("版本号")}: {version}{build ? ` (${build})` : ''}</Text>
      {!!buildDate && <Text className="text-muted-foreground text-lg">{t("构建日期")}: {buildDate}</Text>}
      <Link href="/safety" asChild>
        <TouchableOpacity accessibilityRole="button" className="mt-8 px-5 py-3 rounded-full bg-card border border-border">
          <Text className="text-foreground font-semibold">{t('Safety.title')}</Text>
        </TouchableOpacity>
      </Link>
    </View>
  );
}
