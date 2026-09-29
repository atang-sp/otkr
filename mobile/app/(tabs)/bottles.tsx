/* eslint-disable */
import { View, Text, TouchableOpacity, ActivityIndicator, Alert, Modal, Image } from 'react-native';
import { useState, useEffect } from 'react';
import { supabase } from '../../utils/supabase';
import { Ionicons } from '@expo/vector-icons';

export default function BottlesScreen() {
  const [loading, setLoading] = useState(false);
  const [bottle, setBottle] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserId(data?.user?.id || null));
  }, []);

  const throwBottle = async () => {
    if (!userId) {
      Alert.alert('Error', 'Please log in to throw a bottle.');
      return;
    }
    // We navigate to a throw screen or just show an alert since this is a quick scaffold
    Alert.alert('Coming Soon', 'Throwing custom bottles will be supported soon. Please use the Web app to throw bottles.');
  };

  const pickupBottle = async () => {
    if (!userId) {
      Alert.alert('Error', 'Please log in to pick up a bottle.');
      return;
    }

    setLoading(true);
    
    // Pick a random bottle that the user hasn't seen yet (or just random for now)
    const { data: randomBottles, error } = await supabase
      .rpc('get_random_bottle', { user_id_param: userId }); // Assuming there is an RPC, if not fallback to random from user_bottles

    if (error || !randomBottles || randomBottles.length === 0) {
      // Fallback: just fetch random bottle
      const { data: fallbackBottles } = await supabase
        .from('user_bottles')
        .select('*, bottle_templates(*)')
        .neq('creator_id', userId)
        .limit(10);
      
      if (fallbackBottles && fallbackBottles.length > 0) {
        const randomItem = fallbackBottles[Math.floor(Math.random() * fallbackBottles.length)];
        setBottle(randomItem);
        setModalVisible(true);
      } else {
        Alert.alert('No Bottles', 'The ocean is empty right now. Try again later.');
      }
    } else {
      // Using RPC result (which may just return the ID or something)
      Alert.alert('Found one via RPC (not fully implemented in scaffold)');
    }
    
    setLoading(false);
  };

  return (
    <View className="flex-1 bg-black justify-center items-center p-4 relative">
      <View className="absolute top-0 left-0 right-0 bottom-0 opacity-20">
        {/* Ocean Background Placeholder */}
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
        <View className="flex-1 justify-center items-center bg-black/80 p-4">
          <View className="bg-zinc-900 rounded-2xl w-full max-w-sm p-6 shadow-2xl">
            <Text className="text-2xl font-bold text-blue-400 mb-4 text-center">
              You found a bottle!
            </Text>
            
            <View className="mb-6">
              {bottle?.bottle_templates && (
                <>
                  <Text className="text-white font-bold text-lg mb-2">{bottle.bottle_templates.title}</Text>
                  <Text className="text-gray-300 italic mb-4">"{bottle.bottle_templates.content}"</Text>
                </>
              )}
              {bottle?.content && (
                <Text className="text-white text-base bg-black/50 p-4 rounded-xl border border-zinc-800">
                  {bottle.content}
                </Text>
              )}
            </View>

            <TouchableOpacity
              className="bg-rose-500 py-3 rounded-full items-center"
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
