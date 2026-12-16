import { useLanguage } from '../../components/Language';
import { Stack } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader, useAccountNavigation } from '../../components/AccountNavigation';

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function AppStackLayout() {
  const { t } = useLanguage();
  const { session } = useAccountNavigation();
  const insets = useSafeAreaInsets();
  return <View style={{ flex: 1, backgroundColor: '#09090b', paddingBottom: insets.bottom }}>
    <Stack screenOptions={{
      headerShown: true,
      header: ({ options, navigation }) => <AppHeader title={options.title} action={options.headerRight?.({ canGoBack: navigation.canGoBack() })} />,
      contentStyle: { backgroundColor: '#09090b' },
    }}>
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="my-profile" />
        <Stack.Screen name="create" />
        <Stack.Screen name="drafts" />
        <Stack.Screen name="search" />
        <Stack.Screen name="post/[id]/index" />
        <Stack.Screen name="post/[id]/edit" />
        <Stack.Screen name="tag/[name]" />
        <Stack.Screen name="profile/[username]" />
        <Stack.Screen name="profile/[username]/ask" />
        <Stack.Screen name="profile/[username]/followers" />
        <Stack.Screen name="profile/[username]/following" />
        <Stack.Screen name="messages/[id]" />
        <Stack.Screen name="reblog/[id]" options={{ title: t("转发动态") }} />
        <Stack.Screen name="bottles/templates" />
        <Stack.Screen name="bottles/template/[id]" options={{ title: t("Bottle.respondentsTab") }} />
        <Stack.Screen name="bottles/template-editor" options={{ title: t("自定义模板") }} />
        <Stack.Screen name="bottles/[id]" options={{ title: t("SP 喜好瓶子") }} />
        <Stack.Screen name="asks/inbox" />
        <Stack.Screen name="admin/reports" />
        <Stack.Screen name="settings/index" />
        <Stack.Screen name="settings/edit-profile" />
        <Stack.Screen name="settings/blocks" />
        <Stack.Screen name="settings/muted-tags" />
        <Stack.Screen name="settings/invites" />
        <Stack.Screen name="settings/reset-password" />
        <Stack.Screen name="settings/link-forum" />
        <Stack.Screen name="safety" />
        <Stack.Screen name="about" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
    </Stack>
  </View>;
}
