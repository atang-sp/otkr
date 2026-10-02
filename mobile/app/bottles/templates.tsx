import { View, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import PreferenceBottlesScreen from '../../components/PreferenceBottlesScreen';

export default function BottleTemplatesScreen() {
  const router = useRouter();
  return <View className="flex-1 bg-background">
    <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" className="p-4 pt-12">
      <Text className="text-purple-400">返回</Text>
    </TouchableOpacity>
    <PreferenceBottlesScreen />
  </View>;
}
