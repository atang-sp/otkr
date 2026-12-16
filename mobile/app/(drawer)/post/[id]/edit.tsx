import { useLanguage } from '../../../../components/Language';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { supabase } from '../../../../utils/supabase';
import { getPostWithAuthor, editPost } from '@otkr/api';
import { useQuery } from '../../../../hooks/useQuery';
import { invalidateQueries, setQueryData } from '../../../../utils/query-cache';
import { useAccountNavigation } from '../../../../components/AccountNavigation';

export default function EditPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useLanguage();
  const { session } = useAccountNavigation();
  const viewerId = session?.user.id ?? '';
  const editKey = `post-edit:${id}:${viewerId}`;
  const router = useRouter();
  const [captionDraft, setCaptionDraft] = useState<string | null>(null);
  const [tagsDraft, setTagsDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const postQuery = useQuery(
    id ? editKey : null,
    async () => {
      const post = await getPostWithAuthor(supabase, id);
      const expired = Boolean(post && new Date(post.created_at).getTime() < Date.now() - 30 * 60 * 1000);
      return { post, expired };
    },
  );
  const post = postQuery.data?.post ?? null;
  const expired = postQuery.data?.expired ?? false;
  const caption = captionDraft ?? post?.caption ?? '';
  const tags = tagsDraft ?? (post?.tags ?? []).map((tag: string) => `#${tag}`).join(' ');

  const handleSave = async () => {
    if (saving || !post) return;
    setSaving(true);
    try {
      const tagList = tags.split(/[\s,]+/).filter(Boolean).map(tag => tag.replace(/^#/, ''));
      await editPost(supabase, id, caption || null, tagList);
      setQueryData(editKey, { post: { ...post, caption: caption || null, tags: tagList }, expired });
      invalidateQueries(`post:${id}`);
      invalidateQueries('feed:');
      invalidateQueries('tag:');
      invalidateQueries('profile:');
      invalidateQueries('trending:tags');
      Alert.alert(t('Post.editSaved'));
      router.back();
    } catch (e) { Alert.alert(t('Error'), errorText(e)); }
    finally { setSaving(false); }
  };

  if (postQuery.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;
  const loadError = postQuery.error ? t('Loading failed. Please retry.')
    : !post ? t('Post not found.')
    : expired ? t('Post.editWindowExpired')
    : '';
  if (loadError) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{loadError}</Text></View>;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Post.edit'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <ScrollView className="flex-1 p-4">
        <Text className="text-foreground font-bold mb-2">{t('Post.editCaption')}</Text>
        <TextInput
          className="bg-card text-foreground rounded-lg p-3 min-h-[120px] mb-4"
          multiline
          value={caption}
          onChangeText={setCaptionDraft}
          placeholderTextColor="#666"
        />
        <Text className="text-foreground font-bold mb-2">{t('Post.editTags')}</Text>
        <TextInput
          className="bg-card text-foreground rounded-lg p-3 mb-4"
          value={tags}
          onChangeText={setTagsDraft}
          placeholder={t('Tags: #sp, otk')}
          placeholderTextColor="#71717a"
        />
        <Text className="text-xs text-muted-foreground mb-6">{t('Post.editWindowNote')}</Text>
        <TouchableOpacity
          onPress={() => void handleSave()}
          disabled={saving}
          className="bg-rose-500 rounded-lg py-3 items-center"
        >
          <Text className="text-white font-bold">{saving ? t('Auth.checking') : t('Post.saveEdit')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
