import { View, Text, TouchableOpacity, ScrollView, Alert, Switch } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { languages } from "@otkr/i18n";
import { useLanguage } from "../../../components/Language";
import { supabase } from '../../../utils/supabase';

function SettingItem ({ IconComponent, title, route }: { IconComponent: typeof LucideIcons.User, title: string, route: Href }) {
  const router = useRouter();
  return (
    <TouchableOpacity 
      className="flex-row items-center p-4 border-b border-border bg-background"
      onPress={() => route ? router.push(route) : null}
    >
      <View className="w-8 h-8 rounded-full bg-card items-center justify-center mr-3">
        <IconComponent size={18} color="#fafafa" />
      </View>
      <Text className="text-foreground text-base flex-1">{title}</Text>
      <LucideIcons.ChevronRight size={20} color="#4b5563" />
    </TouchableOpacity>
  );
}

export default function SettingsScreen() {
  const router = useRouter();
  const { locale, t, setLocale, errorText } = useLanguage();
  const [anonymousAllowed, setAnonymousAllowed] = useState(false);
  const [askSettingsReady, setAskSettingsReady] = useState(false);
  const [savingAskSettings, setSavingAskSettings] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const { data, error } = await supabase.from('profiles').select('allow_anonymous_asks').eq('id', user.id).single();
      if (error) throw error;
      if (active) { setAnonymousAllowed(data.allow_anonymous_asks); setAskSettingsReady(true); }
    }).catch(() => Alert.alert(t('Error'), t('Loading failed. Please retry.')));
    return () => { active = false; };
  }, [t]);
  const changeAskSettings = async (value: boolean) => {
    if (savingAskSettings) return;
    setSavingAskSettings(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in again.');
      const { error } = await supabase.from('profiles').update({ allow_anonymous_asks: value }).eq('id', user.id).select('id').single();
      if (error) throw error;
      setAnonymousAllowed(value);
    } catch { Alert.alert(t('Error'), t('Operation failed. Please retry.')); }
    finally { setSavingAskSettings(false); }
  };
  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert(t("Error"), errorText(error));
    } else {
      router.replace('/login');
    }
  };



  return (
    <View className="flex-1 bg-background">

      <ScrollView className="flex-1">
        <Text className="text-foreground p-4 font-bold">{t("Settings.language")}</Text>
        <View className="flex-row flex-wrap px-4">{languages.map(language => <TouchableOpacity key={language.code} accessibilityRole="radio" accessibilityState={{ selected: locale === language.code }} onPress={() => void setLocale(language.code).catch(error => Alert.alert(t('Error'), errorText(error)))} className={`p-3 rounded-xl m-1 ${locale === language.code ? 'bg-rose-500' : 'bg-card'}`}><Text className="text-foreground">{language.label}</Text></TouchableOpacity>)}</View>
        <View className="flex-row items-center p-4"><Text className="text-foreground flex-1">{t('Mobile.allowAnonymous')}</Text><Switch disabled={!askSettingsReady || savingAskSettings} value={anonymousAllowed} onValueChange={value => void changeAskSettings(value)} /></View>
        <View className="mt-4 border-t border-border">
          <SettingItem IconComponent={LucideIcons.User} title={t("Edit Profile")} route="/settings/edit-profile" />
          <SettingItem IconComponent={LucideIcons.Tag} title={t("Muted Tags")} route="/settings/muted-tags" />
          <SettingItem IconComponent={LucideIcons.Ban} title={t("Blocked Users")} route="/settings/blocks" />
          <SettingItem IconComponent={LucideIcons.Ticket} title={t("Invites")} route="/settings/invites" />
          <SettingItem IconComponent={LucideIcons.Key} title={t("Reset Password")} route="/settings/reset-password" />
        </View>

        <TouchableOpacity 
          className="mt-8 mx-4 bg-card border border-red-900/30 py-3 rounded-xl items-center"
          onPress={handleSignOut}
        >
          <Text className="text-red-500 font-bold text-base">{t("Log Out")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
