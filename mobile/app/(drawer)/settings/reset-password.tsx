import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { useRouter } from 'expo-router';

export default function ResetPasswordScreen() {
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  const handleUpdatePassword = async () => {
    if (!password || password.length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    
    setSaving(false);
    if (error) {
      Alert.alert('Error', error.message);
    } else {
      Alert.alert('Success', 'Password updated successfully!', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    }
  };

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">

      <View className="p-4">
        <Text className="text-muted-foreground mb-4 text-center">
          Enter your new password below. You will be logged out of other devices.
        </Text>

        <TextInput
          className="bg-card text-foreground px-4 py-3 rounded-lg border border-border mb-6 text-lg"
          placeholder="New Password"
          placeholderTextColor="#6b7280"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
        />

        <TouchableOpacity 
          className="bg-rose-500 py-4 rounded-full items-center"
          onPress={handleUpdatePassword}
          disabled={saving}
        >
          {saving ? <ActivityIndicator color="white" /> : <Text className="text-foreground font-bold text-lg">Update Password</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
