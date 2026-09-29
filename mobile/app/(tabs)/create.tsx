import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';

export default function CreatePostScreen() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handlePost = async () => {
    if (!content.trim()) {
      Alert.alert('Error', 'Post content cannot be empty.');
      return;
    }

    setLoading(true);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        Alert.alert('Error', 'You must be logged in to post.');
        setLoading(false);
        return;
      }

      const { error } = await supabase.from('posts').insert([
        {
          user_id: user.id,
          title: title.trim() || null,
          content: content.trim(),
          image_url: imageUrl.trim() || null,
        }
      ]);

      if (error) {
        Alert.alert('Error', error.message);
      } else {
        Alert.alert('Success', 'Post created successfully!');
        setTitle('');
        setContent('');
        setImageUrl('');
        // Navigate back to feed
        router.push('/(tabs)/');
      }
    } catch (err: any) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      className="flex-1 bg-white"
    >
      <ScrollView className="flex-1 px-4 py-6">
        <Text className="text-2xl font-bold text-black mb-6">Create New Post</Text>
        
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1">Title (Optional)</Text>
          <TextInput
            className="border border-gray-300 rounded-lg px-4 py-3 text-base text-black bg-gray-50"
            placeholder="Enter title here..."
            value={title}
            onChangeText={setTitle}
            editable={!loading}
          />
        </View>
        
        <View className="mb-4">
          <Text className="text-sm font-medium text-gray-700 mb-1">Content</Text>
          <TextInput
            className="border border-gray-300 rounded-lg px-4 py-3 text-base text-black bg-gray-50"
            placeholder="What's on your mind?"
            value={content}
            onChangeText={setContent}
            multiline={true}
            numberOfLines={6}
            style={{ minHeight: 120, textAlignVertical: 'top' }}
            editable={!loading}
          />
        </View>
        
        <View className="mb-8">
          <Text className="text-sm font-medium text-gray-700 mb-1">Image URL (Optional)</Text>
          <TextInput
            className="border border-gray-300 rounded-lg px-4 py-3 text-base text-black bg-gray-50"
            placeholder="https://example.com/image.jpg"
            value={imageUrl}
            onChangeText={setImageUrl}
            autoCapitalize="none"
            editable={!loading}
          />
        </View>

        <TouchableOpacity 
          className="bg-blue-600 py-4 rounded-lg items-center shadow-sm mb-10"
          onPress={handlePost}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className="text-white text-base font-bold">Publish Post</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
