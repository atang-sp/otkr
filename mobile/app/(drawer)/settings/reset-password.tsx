import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { validatePasswordChange } from '@otkr/api';
import { useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { signOutAccount } from '../../../utils/auth';
import { useRouter } from 'expo-router';

export default function ResetPasswordScreen() {
  const { t } = useLanguage();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [saving, setSaving] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  const handleUpdatePassword = async () => {
    if (saving) return;
    try { validatePasswordChange(password,confirmation); }
    catch { Alert.alert(t('Error'),t(password.length < 8 ? 'Mobile.passwordMin' : 'Mobile.passwordMismatch')); return; }
    setSaving(true);
    try {
      const {error}=await supabase.auth.updateUser({password});
      if (error) throw error;
      const result=await signOutAccount();
      if (result.error) { Alert.alert(t('Error'),t('Mobile.passwordSignOutError')); return; }
      setPassword(''); setConfirmation('');
      router.dismissAll(); router.replace('/login');
    } catch { Alert.alert(t('Error'),t('Mobile.p31')); }
    finally { setSaving(false); }
  };

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">

      <View className="p-4">
        <Text className="text-muted-foreground mb-4 text-center">
          {t('Mobile.passwordInstructions')}</Text>

        <TextInput
          className="bg-card text-foreground px-4 py-3 rounded-lg border border-border mb-6 text-lg"
          placeholder={t("New Password")}
          placeholderTextColor="#6b7280"
          secureTextEntry
          autoCapitalize="none"
          editable={!saving}
          value={password}
          onChangeText={setPassword}
        />

        <TextInput className="bg-card text-foreground px-4 py-3 rounded-lg border border-border mb-6 text-lg" placeholder={t('Mobile.confirmPassword')} placeholderTextColor="#6b7280" secureTextEntry autoCapitalize="none" editable={!saving} value={confirmation} onChangeText={setConfirmation} />
        <TouchableOpacity 
          className="bg-rose-500 py-4 rounded-full items-center"
          onPress={handleUpdatePassword}
          disabled={saving}
        >
          {saving ? <ActivityIndicator color="white" /> : <Text className="text-foreground font-bold text-lg">{t("Update Password")}</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
