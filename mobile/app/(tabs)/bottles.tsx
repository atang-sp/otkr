import { View, Text, TouchableOpacity, ActivityIndicator, Alert, Modal, ScrollView } from 'react-native';
import { useState, useEffect } from 'react';
import { supabase } from '../../utils/supabase';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';

export default function BottlesScreen() {
  const [loading, setLoading] = useState(false);
  const [bottle, setBottle] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data?.user?.id || null));
  }, []);

  const throwBottle = () => {
    if (!userId) {
      Alert.alert('Error', 'Please log in to throw a bottle.');
      return;
    }
    router.push('/bottles/templates');
  };

  const pickupBottle = async () => {
    if (!userId) {
      Alert.alert('Error', 'Please log in to pick up a bottle.');
      return;
    }

    setLoading(true);
    
    const { data: randomBottles, error } = await supabase
      .from('user_bottles')
      .select('*, bottle_templates(*), profiles:user_id(username, avatar_url)')
      .neq('user_id', userId)
      .limit(50);
    
    if (randomBottles && randomBottles.length > 0) {
      const randomItem = randomBottles[Math.floor(Math.random() * randomBottles.length)];
      setBottle(randomItem);
      setModalVisible(true);
    } else {
      Alert.alert('No Bottles', 'The ocean is empty right now. Try again later.');
    }
    
    setLoading(false);
  };

  return (
    <View className="flex-1 bg-black justify-center items-center p-4 relative">
      <View className="absolute top-0 left-0 right-0 bottom-0 opacity-20">
        <View className="flex-1 bg-blue-900" />
      </View>
      
      <Text className="text-3xl font-bold text-white mb-2 text-center">Drifting Bottles</Text>
      <Text className="text-gray-400 text-center mb-10">Throw a message into the ocean or see what others have left behind.</Text>

      <View className="flex-row justify-center space-x-6 w-full mt-10">
        <TouchableOpacity 
          className="bg-blue-600 rounded-full w-32 h-32 items-center justify-center shadow-lg shadow-blue-500/50 mx-2"
          onPress={pickupBottle}
          disabled={loading}
        >
          {loading ? <ActivityIndicator color="white" /> : (
            <>
              <Ionicons name="hand-right" size={40} color="white" />
              <Text className="text-white font-bold mt-2">Pick Up</Text>
            </>
          )}
        </TouchableOpacity>

        <TouchableOpacity 
          className="bg-zinc-800 rounded-full w-32 h-32 items-center justify-center shadow-lg shadow-black/50 mx-2"
          onPress={throwBottle}
          disabled={loading}
        >
          <Ionicons name="paper-plane" size={40} color="white" />
          <Text className="text-white font-bold mt-2">Throw</Text>
        </TouchableOpacity>
      </View>

      <Modal
        animationType="slide"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View className="flex-1 justify-center items-center bg-black/90 p-4">
          <View className="bg-zinc-900 rounded-3xl w-full max-w-sm p-6 shadow-2xl border border-zinc-800 h-2/3">
            <Text className="text-2xl font-bold text-blue-400 mb-4 text-center">
              You found a bottle!
            </Text>
            
            <ScrollView className="flex-1 mb-4">
              {bottle?.bottle_templates && (
                <View className="mb-4">
                  <Text className="text-white font-bold text-xl mb-1 text-center">{bottle.bottle_templates.title}</Text>
                  {!!bottle.bottle_templates.description && (
                    <Text className="text-gray-400 text-center text-sm">{bottle.bottle_templates.description}</Text>
                  )}
                </View>
              )}
              
              {bottle?.answers && bottle?.bottle_templates?.schema && (
                <View className="bg-black/50 p-4 rounded-xl border border-zinc-800">
                  {(bottle.bottle_templates.schema as any[]).map((sec: any, i: number) => {
                    const ans = bottle.answers[sec.id || sec.section_name];
                    const val = ans !== undefined ? ans : 0;
                    return (
                      <View key={i} className="mb-3">
                        <Text className="text-gray-300 font-bold mb-1">{sec.label || sec.section_name}</Text>
                        <View className="h-2 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <View 
                            style={{ 
                              width: `${(val / ((sec.options?.length || sec.labels?.length || 5) - 1)) * 100}%`,
                              backgroundColor: bottle.color_hex || '#3b82f6'
                            }} 
                            className="h-full"
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>

            <TouchableOpacity
              className="bg-rose-500 py-4 rounded-full items-center mt-2"
              onPress={() => setModalVisible(false)}
            >
              <Text className="text-white font-bold text-lg">Throw it back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}
