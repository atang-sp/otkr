import { useLanguage } from '../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';

export default function LoginScreen() {
  const { t, errorText } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  async function signInWithEmail() {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email,
      password: password,
    });
    if (error) Alert.alert(t("Error"), errorText(error));
    else router.replace('/(drawer)/(tabs)');
    setLoading(false);
  }

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 }}>
      <View className="mb-10">
        <Text className="text-3xl font-bold text-foreground text-center mb-2">{t("Welcome Back")}</Text>
        <Text className="text-base text-muted-foreground text-center">{t("Sign in to your account")}</Text>
      </View>
      
      <View className="mb-4">
        <Text className="text-sm font-medium text-foreground mb-1">{t("Email")}</Text>
        <TextInput
          className="border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card"
          onChangeText={(text) => setEmail(text)}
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
          onChangeText={(text) => setPassword(text)}
          value={password}
          secureTextEntry={true}
          placeholder={t("Password")}
          placeholderTextColor="#666"
          autoCapitalize="none"
        />
      </View>

      <View className="flex-col gap-4">
        <TouchableOpacity 
          className="bg-primary py-3 rounded-lg items-center" 
          disabled={loading} 
          onPress={signInWithEmail}
        >
          {loading ? <ActivityIndicator color="#fff" /> : <Text className="text-primary-foreground text-base font-semibold">{t("Sign In")}</Text>}
        </TouchableOpacity>
        
        <TouchableOpacity 
          className="bg-secondary py-3 rounded-lg items-center" 
          disabled={loading} 
          onPress={() => router.push('/register')}
        >
          <Text className="text-secondary-foreground text-base font-semibold">{t("Create an Account")}</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          className="py-2 items-center" 
          disabled={loading} 
          onPress={() => router.push('/forgot-password')}
        >
          <Text className="text-muted-foreground text-sm font-medium">{t("Forgot Password?")}</Text>
        </TouchableOpacity>
      </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
