import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  async function handleResetPassword() {
    if (!email || !email.includes('@')) {
      Alert.alert('Error', 'Please enter a valid email address.');
      return;
    }

    setLoading(true);
    // You should configure redirectTo to your deep link if needed, e.g., 'otkr://reset-password'
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);

    if (error) {
      if (error.status === 429) {
        Alert.alert('Error', 'Too many requests. Please wait a little before trying again.');
      } else {
        Alert.alert('Error', 'Could not send the reset email. Please try again later.');
      }
    } else {
      Alert.alert('Success', 'Check your email for the password reset link.', [
        { text: 'OK', onPress: () => router.replace('/login') }
      ]);
    }
  }

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 24 }}>
      <View className="mb-10">
        <Text className="text-3xl font-bold text-foreground text-center mb-2">Reset Password</Text>
        <Text className="text-base text-muted-foreground text-center">Enter your email to receive a reset link</Text>
      </View>
      
      <View className="mb-8">
        <Text className="text-sm font-medium text-foreground mb-1">Email</Text>
        <TextInput
          className="border border-border rounded-lg px-4 py-3 text-base text-foreground bg-card"
          onChangeText={setEmail}
          value={email}
          placeholder="email@address.com"
          placeholderTextColor="#666"
          autoCapitalize="none"
          keyboardType="email-address"
        />
      </View>

      <TouchableOpacity 
        className="bg-primary py-3 rounded-lg items-center" 
        disabled={loading} 
        onPress={handleResetPassword}
      >
        {loading ? <ActivityIndicator color="#fff" /> : <Text className="text-primary-foreground text-base font-semibold">Send Reset Link</Text>}
      </TouchableOpacity>

      <TouchableOpacity 
        className="py-4 items-center mt-4" 
        onPress={() => router.replace('/login')}
      >
        <Text className="text-muted-foreground text-sm font-medium">Back to Sign In</Text>
      </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
