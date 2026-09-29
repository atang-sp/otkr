import { View, Text, TouchableOpacity, Alert } from 'react-native';
import { supabase } from '../../utils/supabase';

export default function ProfileScreen() {
  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('Error signing out', error.message);
    }
  };

  return (
    <View className="flex-1 justify-center items-center bg-gray-100 px-4">
      <View className="bg-white w-full rounded-xl p-6 shadow-sm items-center">
        <View className="w-24 h-24 rounded-full bg-gray-300 mb-4 items-center justify-center">
          <Text className="text-gray-500 font-bold text-lg">User</Text>
        </View>
        <Text className="text-xl font-bold text-black mb-1">My Profile</Text>
        <Text className="text-sm text-gray-500 mb-8">Manage your account here</Text>

        <TouchableOpacity 
          className="bg-red-500 w-full py-3 rounded-lg items-center"
          onPress={handleSignOut}
        >
          <Text className="text-white text-base font-bold">Sign Out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
