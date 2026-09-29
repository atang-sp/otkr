import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { useState } from 'react';
import { supabase } from '../utils/supabase';
import { useRouter } from 'expo-router';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function signInWithEmail() {
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email,
      password: password,
    });
    if (error) Alert.alert('Error', error.message);
    setLoading(false);
  }

  async function signUpWithEmail() {
    setLoading(true);
    const {
      data: { session },
      error,
    } = await supabase.auth.signUp({
      email: email,
      password: password,
    });
    if (error) Alert.alert('Error', error.message);
    else if (!session) Alert.alert('Check your email for the login link!');
    setLoading(false);
  }

  return (
    <View className="flex-1 bg-white justify-center px-6">
      <View className="mb-10">
        <Text className="text-3xl font-bold text-black text-center mb-2">Welcome to otkr</Text>
        <Text className="text-base text-gray-500 text-center">Sign in or create an account</Text>
      </View>
      
      <View className="mb-4">
        <Text className="text-sm font-medium text-gray-700 mb-1">Email</Text>
        <TextInput
          className="border border-gray-300 rounded-lg px-4 py-3 text-base text-black bg-gray-50"
          onChangeText={(text) => setEmail(text)}
          value={email}
          placeholder="email@address.com"
          autoCapitalize="none"
          keyboardType="email-address"
        />
      </View>
      
      <View className="mb-8">
        <Text className="text-sm font-medium text-gray-700 mb-1">Password</Text>
        <TextInput
          className="border border-gray-300 rounded-lg px-4 py-3 text-base text-black bg-gray-50"
          onChangeText={(text) => setPassword(text)}
          value={password}
          secureTextEntry={true}
          placeholder="Password"
          autoCapitalize="none"
        />
      </View>

      <View className="flex-col gap-4">
        <TouchableOpacity 
          className="bg-black py-3 rounded-lg items-center" 
          disabled={loading} 
          onPress={signInWithEmail}
        >
          {loading ? <ActivityIndicator color="white" /> : <Text className="text-white text-base font-semibold">Sign In</Text>}
        </TouchableOpacity>
        
        <TouchableOpacity 
          className="bg-gray-200 py-3 rounded-lg items-center" 
          disabled={loading} 
          onPress={signUpWithEmail}
        >
          <Text className="text-black text-base font-semibold">Sign Up</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
