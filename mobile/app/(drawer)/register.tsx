import * as Linking from "expo-linking";
import * as Clipboard from "expo-clipboard";
import { useLanguage } from '../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { checkInviteCode, checkUsernameAvailable } from '@otkr/api';
import { normalizeInviteCode, parseInviteParam, MAX_INVITE_CODE_LENGTH } from '../../utils/invite-code';

export default function RegisterScreen() {
  const { t, errorText } = useLanguage();
  const { invite } = useLocalSearchParams<{ invite?: string | string[] }>();
  const [step, setStep] = useState<'invite' | 'details'>('invite');
  const [inviteCode, setInviteCode] = useState(() => parseInviteParam(invite));
  
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  async function pasteInviteCode() {
    try {
      const pasted = normalizeInviteCode(await Clipboard.getStringAsync());
      if (!pasted) {
        Alert.alert(t("Error"), t("Auth.invalidInvite"));
        return;
      }
      setInviteCode(pasted);
    } catch {
      Alert.alert(t("Error"), t("Operation failed. Please retry."));
    }
  }

  async function handleValidateInvite() {
    const code = normalizeInviteCode(inviteCode);
    if (code.length < 6) {
      Alert.alert(t("Error"), t("Please enter a valid invite code."));
      return;
    }
    setLoading(true);
    try {
      const data = await checkInviteCode(supabase, code);
      setLoading(false);
      
      if (!data) {
        Alert.alert(t("Error"), t("Invite code is invalid or has already been used."));
        return;
      }
      
      setInviteCode(code);
      setStep('details');
    } catch {
      setLoading(false);
      Alert.alert(t("Error"), t("Could not verify invite code."));
    }
  }

  async function handleRegister() {
    if (!username || username.length < 3) {
      Alert.alert(t("Error"), t("Username must be at least 3 characters long."));
      return;
    }
    if (!email || !email.includes('@')) {
      Alert.alert(t("Error"), t("Please provide a valid email address."));
      return;
    }
    if (password.length < 8) {
      Alert.alert(t("Error"), t("Password must be at least 8 characters long."));
      return;
    }

    setLoading(true);
    
    // Check username availability
    try {
      const usernameAvailable = await checkUsernameAvailable(supabase, username.trim());
      if (!usernameAvailable) {
        setLoading(false);
        Alert.alert(t("Error"), t("Username is already taken or unavailable."));
        return;
      }
    } catch {
      setLoading(false);
      Alert.alert(t("Error"), t("Could not verify username."));
      return;
    }

    const {
      data: { session, user },
      error,
    } = await supabase.auth.signUp({
      email: email.trim(),
      password: password,
      options: {
        emailRedirectTo: Linking.createURL('/auth/callback'),
        data: {
          username: username.trim(),
          invite_code: normalizeInviteCode(inviteCode),
        }
      }
    });
    
    setLoading(false);

    if (error) {
      Alert.alert(t("Error"), errorText(error));
    } else if (user && user.identities && user.identities.length === 0) {
      Alert.alert(t("Error"), t("This email address is already registered. Please sign in directly."));
    } else if (!session) {
      Alert.alert(t("Success"), t("Account created! Please check your email to verify and sign in."), [
        { text: t("OK"), onPress: () => router.replace('/login') }
      ]);
    } else {
      router.replace('/(drawer)/(tabs)');
    }
  }

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 }}>
      <View className="mb-10">
        <Text className="text-3xl font-bold text-foreground text-center mb-2">{t("Create Account")}</Text>
        <Text className="text-base text-muted-foreground text-center">
          {step === "invite" ? t("Enter your invite code to join") : t("Complete your profile details")}
        </Text>
      </View>
      
      {step === 'invite' ? (
        <View className="mb-8">
          <Text className="text-sm font-medium text-foreground mb-1">{t("Invite Code")}</Text>
          <View className="flex-row items-center gap-2">
            <TextInput
              testID="register-invite-input"
              className="flex-1 border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card uppercase text-center tracking-widest font-bold"
              onChangeText={(text) => setInviteCode(text.toUpperCase())}
              value={inviteCode}
              placeholder={t("XXXXXX")}
              placeholderTextColor="#666"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={MAX_INVITE_CODE_LENGTH}
            />
            <TouchableOpacity
              testID="register-paste-invite"
              accessibilityRole="button"
              accessibilityLabel={t("Invites.pasteCode")}
              onPress={() => void pasteInviteCode()}
              className="bg-card border border-border rounded-lg px-4 py-3"
            >
              <Text className="text-rose-400 font-semibold">{t("Invites.pasteCode")}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity 
            className="bg-primary py-3 rounded-lg items-center mt-6" 
            disabled={loading} 
            onPress={handleValidateInvite}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text className="text-primary-foreground text-base font-semibold">{t("Continue")}</Text>}
          </TouchableOpacity>
        </View>
      ) : (
        <View>
          <View className="mb-4">
            <Text className="text-sm font-medium text-foreground mb-1">{t("Username")}</Text>
            <TextInput
              className="border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card"
              onChangeText={setUsername}
              value={username}
              placeholder={t("Username")}
              placeholderTextColor="#666"
              autoCapitalize="none"
            />
          </View>
          
          <View className="mb-4">
            <Text className="text-sm font-medium text-foreground mb-1">{t("Email")}</Text>
            <TextInput
              className="border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card"
              onChangeText={setEmail}
              value={email}
              placeholder={t("email@address.com")}
              placeholderTextColor="#666"
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>
          
          <View className="mb-8">
            <Text className="text-sm font-medium text-foreground mb-1">{t("Password")}</Text>
            <TextInput
              className="border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card"
              onChangeText={setPassword}
              value={password}
              secureTextEntry={true}
              placeholder={t("Password (min 8 chars)")}
              placeholderTextColor="#666"
              autoCapitalize="none"
            />
          </View>

          <TouchableOpacity 
            className="bg-primary py-3 rounded-lg items-center" 
            disabled={loading} 
            onPress={handleRegister}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text className="text-primary-foreground text-base font-semibold">{t("Sign Up")}</Text>}
          </TouchableOpacity>
        </View>
      )}

      <TouchableOpacity 
        className="py-4 items-center mt-4" 
        onPress={() => router.replace('/login')}
      >
        <Text className="text-muted-foreground text-sm font-medium">{t("Already have an account? Sign in")}</Text>
      </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
