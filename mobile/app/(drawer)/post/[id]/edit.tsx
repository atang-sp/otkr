import { useLanguage } from '../../../../components/Language';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../../../utils/supabase';
import { getPostWithAuthor, editPost } from '@otkr/api';

export default function EditPostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => {
    (async () => {
      try {
        const post = await getPostWithAuthor(supabase, id);
        if (!alive.current) return;
        if (!post) { setError(t('Post not found.')); return; }
        const thirtyMin = 30 * 60 * 1000;
        if (new Date(post.created_at).getTime() < Date.now() - thirtyMin) {
          setError(t('Post.editWindowExpired'));
          return;
        }
        setCaption(post.caption ?? '');
        setTags((post.tags ?? []).map((tag: string) => `#${tag}`).join(' '));
      } catch { if (alive.current) setError(t('Loading failed. Please retry.')); }
      finally { if (alive.current) setLoading(false); }
    })();
  }, [id]);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const tagList = tags.split(/[\s,]+/).filter(Boolean).map(t => t.replace(/^#/, ''));
      await editPost(supabase, id, caption || null, tagList);
      if (alive.current) { Alert.alert(t('Post.editSaved')); router.back(); }
    } catch (e) { if (alive.current) Alert.alert(t('Error'), errorText(e)); }
    finally { if (alive.current) setSaving(false); }
  };

  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" /></View>;
  if (error) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-foreground">{error}</Text></View>;

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Post.edit'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <ScrollView className="flex-1 p-4">
        <Text className="text-foreground font-bold mb-2">{t('Post.editCaption')}</Text>
        <TextInput
          className="bg-card text-foreground rounded-lg p-3 min-h-[120px] mb-4"
          multiline
          value={caption}
          onChangeText={setCaption}
          placeholderTextColor="#666"
        />
        <Text className="text-foreground font-bold mb-2">{t('Post.editTags')}</Text>
        <TextInput
          className="bg-card text-foreground rounded-lg p-3 mb-4"
          value={tags}
          onChangeText={setTags}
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
