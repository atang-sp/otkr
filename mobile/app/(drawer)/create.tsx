import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as LucideIcons from 'lucide-react-native';
import { createPost } from '@otkr/api';

export default function CreatePostScreen() {
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setImageUri(result.assets[0].uri);
    }
  };

  const handlePost = async () => {
    if (!content.trim() && !imageUri && !title.trim()) {
      Alert.alert('Error', 'Post must contain at least text or an image.');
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

      let uploadedImageUrl = null;

      if (imageUri) {
        const ext = imageUri.split('.').pop() || 'jpg';
        const fileName = `${user.id}/${Date.now()}.${ext}`;
        
        const response = await fetch(imageUri);
        const blob = await response.blob();
        
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('posts')
          .upload(fileName, blob, {
            contentType: `image/${ext === 'png' ? 'png' : 'jpeg'}`,
          });

        if (uploadError) {
          throw new Error(`Image upload failed: ${uploadError.message}`);
        }

        const { data: publicUrlData } = supabase.storage.from('posts').getPublicUrl(fileName);
        uploadedImageUrl = publicUrlData.publicUrl;
      }

      const tags = tagsText.split(',')
        .map(t => t.trim().toLowerCase())
        .filter(t => t.length > 0);

      const postData: any = {
        author_id: user.id,
        caption: content.trim(),
        tags: tags,
      };

      if (title.trim()) postData.title = title.trim();
      if (uploadedImageUrl) {
        postData.image_url = uploadedImageUrl;
        // The trigger or web uses compressed_image_url but we'll just set image_url
      }

      await createPost(supabase, postData as any);

      Alert.alert('Success', 'Post created successfully!');
      setContent('');
      setTitle('');
      setTagsText('');
      setImageUri(null);
      router.dismissTo('/(drawer)/(tabs)');
    } catch (err: any) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} 
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      className="flex-1 bg-background"
    >
      <ScrollView keyboardShouldPersistTaps="handled" className="flex-1 px-4 py-6">
        <Text className="text-2xl font-bold text-foreground mb-6">Create New Post</Text>
        
        <View className="mb-4">
          <TextInput
            className="border-b border-border py-3 text-lg text-foreground font-bold"
            placeholder="Title (Optional)"
            placeholderTextColor="#666"
            value={title}
            onChangeText={setTitle}
            editable={!loading}
          />
        </View>

        <View className="mb-4">
          <TextInput
            className="bg-card rounded-lg px-4 py-3 text-base text-foreground"
            placeholder="What's on your mind?"
            placeholderTextColor="#666"
            value={content}
            onChangeText={setContent}
            multiline={true}
            numberOfLines={6}
            style={{ minHeight: 120, textAlignVertical: 'top' }}
            editable={!loading}
          />
        </View>

        <View className="mb-4">
          <TextInput
            className="border-b border-border py-3 text-base text-foreground"
            placeholder="Tags (comma separated, e.g. spanking, otk)"
            placeholderTextColor="#666"
            value={tagsText}
            onChangeText={setTagsText}
            editable={!loading}
            autoCapitalize="none"
          />
        </View>
        
        <View className="mb-8">
          <Text className="text-sm font-medium text-muted-foreground mb-2">Media</Text>
          {imageUri ? (
            <View className="relative">
              <Image source={{ uri: imageUri }} className="w-full h-64 rounded-xl mb-2 bg-card" resizeMode="cover" />
              <TouchableOpacity 
                className="absolute top-2 right-2 bg-background/50 p-2 rounded-full"
                onPress={() => setImageUri(null)}
                disabled={loading}
              >
                <LucideIcons.X size={24} color="white" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity 
              className="bg-card border border-border rounded-xl h-40 justify-center items-center flex-row"
              onPress={pickImage}
              disabled={loading}
            >
              <LucideIcons.Image size={28} color="#9ca3af" />
              <Text className="text-muted-foreground font-bold ml-2">Add Image</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity 
          className="bg-rose-500 py-4 rounded-full items-center shadow-sm mb-10"
          onPress={handlePost}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className="text-foreground text-base font-bold">Publish Post</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
