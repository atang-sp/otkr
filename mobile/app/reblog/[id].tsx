import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState, useEffect } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';
import { getPost, createPost } from '@otkr/api';

export default function ReblogScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [parentPost, setParentPost] = useState<any>(null);

  useEffect(() => {
    async function fetchParent() {
      try {
        const data = await getPost(supabase, String(id));
        if (data) setParentPost(data);
      } catch (error) {
        console.error(error);
      }
    }
    if (id) fetchParent();
  }, [id]);

  const handleReblog = async () => {
    if (!parentPost || isSubmitting) return;
    setIsSubmitting(true);

    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user;
    if (!user) {
      setIsSubmitting(false);
      return;
    }

    const tagArray = tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean);
    const root_post_id = parentPost.root_post_id || parentPost.id;
    const trail_ids = [...(parentPost.trail_ids || []), parentPost.id];

    try {
      await createPost(supabase, {
        author_id: user.id,
        caption: caption || null,
        tags: tagArray || [],
        visibility: 'public',
        parent_post_id: parentPost.id,
        root_post_id,
        trail_ids,
        image_url: parentPost.image_url,
        compressed_image_url: parentPost.compressed_image_url,
        width: parentPost.width,
        height: parentPost.height
      } as any);
      setIsSubmitting(false);
      router.back();
    } catch (error) {
      console.error(error);
      setIsSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-card">
      <View className="flex-row justify-between items-center px-4 py-3 border-b border-border bg-background pt-12">
        <TouchableOpacity onPress={() => router.back()}>
          <Text className="text-muted-foreground text-base">Cancel</Text>
        </TouchableOpacity>
        <Text className="text-foreground font-bold text-lg">Reblog</Text>
        <TouchableOpacity onPress={handleReblog} disabled={isSubmitting}>
          <Text className={`font-bold text-base ${isSubmitting ? 'text-rose-500/50' : 'text-rose-500'}`}>Post</Text>
        </TouchableOpacity>
      </View>

      <ScrollView className="flex-1 p-4">
        <TextInput
          className="text-foreground text-lg mb-4"
          placeholder="Add a comment..."
          placeholderTextColor="#6b7280"
          multiline
          autoFocus
          value={caption}
          onChangeText={setCaption}
        />
        
        <View className="mb-4">
          <Text className="text-muted-foreground mb-2 font-medium">Tags (comma separated)</Text>
          <TextInput
            className="bg-background text-foreground px-3 py-2 rounded-lg border border-border"
            placeholder="e.g. art, tech, life"
            placeholderTextColor="#6b7280"
            value={tags}
            onChangeText={setTags}
            autoCapitalize="none"
          />
        </View>

        {parentPost && (
          <View className="bg-background p-4 rounded-xl border border-border mt-4 opacity-50">
            <Text className="text-foreground text-sm" numberOfLines={3}>{parentPost.caption}</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
