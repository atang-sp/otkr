import { View, Text, TouchableOpacity, ScrollView, Alert, Switch } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { languages } from "@otkr/i18n";
import { useLanguage } from "../../../components/Language";
import { supabase } from '../../../utils/supabase';
import { getAnonymousAsksAllowed, setAnonymousAsksAllowed, getLocationVisibility, setLocationVisibility } from '@otkr/api';
import type { LocationVisibility } from '@otkr/api';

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
  const [locVisibility, setLocVisibility] = useState<LocationVisibility>('precise');
  const [locVisReady, setLocVisReady] = useState(false);
  const [savingLocVis, setSavingLocVis] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const [allowed, vis] = await Promise.all([
        getAnonymousAsksAllowed(supabase, user.id),
        getLocationVisibility(supabase, user.id),
      ]);
      if (active) {
        setAnonymousAllowed(allowed);
        setAskSettingsReady(true);
        setLocVisibility(vis);
        setLocVisReady(true);
      }
    }).catch(() => Alert.alert(t('Error'), t('Loading failed. Please retry.')));
    return () => { active = false; };
  }, [t]);

  const changeAskSettings = async (value: boolean) => {
    if (savingAskSettings) return;
    setSavingAskSettings(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in again.');
      await setAnonymousAsksAllowed(supabase, user.id, value);
      setAnonymousAllowed(value);
    } catch { Alert.alert(t('Error'), t('Operation failed. Please retry.')); }
    finally { setSavingAskSettings(false); }
  };

  const changeLocVisibility = async (value: LocationVisibility) => {
    if (savingLocVis || value === locVisibility) return;
    setSavingLocVis(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in again.');
      await setLocationVisibility(supabase, user.id, value);
      setLocVisibility(value);
    } catch { Alert.alert(t('Error'), t('Operation failed. Please retry.')); }
    finally { setSavingLocVis(false); }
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

        {/* Location visibility */}
        <Text className="text-foreground p-4 font-bold">{t("Settings.locationVisibility")}</Text>
        <View className="px-4 pb-4">
          {([
            { value: 'precise' as LocationVisibility, label: t("Settings.locationPrecise"), desc: t("Settings.locationPreciseDesc"), icon: LucideIcons.Navigation },
            { value: 'city_only' as LocationVisibility, label: t("Settings.locationCityOnly"), desc: t("Settings.locationCityOnlyDesc"), icon: LucideIcons.MapPin },
            { value: 'hidden' as LocationVisibility, label: t("Settings.locationHidden"), desc: t("Settings.locationHiddenDesc"), icon: LucideIcons.EyeOff },
          ]).map(opt => {
            const active = locVisibility === opt.value;
            const Icon = opt.icon;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => void changeLocVisibility(opt.value)}
                disabled={!locVisReady || savingLocVis}
                className={`flex-row items-center p-3 rounded-xl mb-2 ${active ? 'bg-rose-500/20 border border-rose-500/40' : 'bg-card border border-border'}`}
              >
                <Icon size={18} color={active ? '#f43f5e' : '#a1a1aa'} />
                <View className="flex-1 ml-3">
                  <Text className={`text-sm font-bold ${active ? 'text-rose-400' : 'text-foreground'}`}>{opt.label}</Text>
                  <Text className="text-xs text-muted-foreground">{opt.desc}</Text>
                </View>
                {active && <LucideIcons.Check size={16} color="#f43f5e" />}
              </TouchableOpacity>
            );
          })}
        </View>

        <View className="mt-4 border-t border-border">
          <SettingItem IconComponent={LucideIcons.User} title={t("Edit Profile")} route="/settings/edit-profile" />
          <SettingItem IconComponent={LucideIcons.Tag} title={t("Muted Tags")} route="/settings/muted-tags" />
          <SettingItem IconComponent={LucideIcons.Ban} title={t("Blocked Users")} route="/settings/blocks" />
          <SettingItem IconComponent={LucideIcons.Ticket} title={t("Invites")} route="/settings/invites" />
          <SettingItem IconComponent={LucideIcons.Key} title={t("Reset Password")} route="/settings/reset-password" />
          <SettingItem IconComponent={LucideIcons.Link} title={t("关联论坛账号")} route="/settings/link-forum" />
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
