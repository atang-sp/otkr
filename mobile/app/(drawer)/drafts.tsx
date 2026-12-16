import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { useLanguage } from '../../components/Language';
import { useAccountNavigation } from '../../components/AccountNavigation';
import { formatRelativeTime } from '../../utils/time';
import { deleteDraftById, loadDrafts } from '../../utils/draft-storage';
import { draftPreview, type PostDraft } from '../../utils/draft-model';

export default function DraftsScreen() {
  const { t, locale } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const reload = useCallback(async () => {
    if (!userId) {
      setDrafts([]);
      setLoading(false);
      return;
    }
    try {
      setDrafts(await loadDrafts(userId));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void reload();
  }, [reload]));

  const remove = (id: string) => {
    Alert.alert(t('Drafts.deleteTitle'), t('Drafts.deleteBody'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Drafts.delete'),
        style: 'destructive',
        onPress: () => {
          if (!userId) return;
          void deleteDraftById(userId, id)
            .then(() => { setError(false); return reload(); })
            .catch(() => setError(true));
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#fb7185" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('Drafts.title'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      {error && (
        <TouchableOpacity accessibilityRole="button" onPress={() => { setLoading(true); void reload(); }} className="p-4">
          <Text className="text-rose-400">{t('Loading failed. Please retry.')} {t('Retry')}</Text>
        </TouchableOpacity>
      )}
      <FlatList
        testID="drafts-list"
        data={drafts}
        keyExtractor={item => item.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 48, flexGrow: 1 }}
        ListHeaderComponent={drafts.length > 0 ? (
          <Text className="text-muted-foreground text-xs mb-3">{t('Drafts.textOnlyHint')}</Text>
        ) : null}
        ListEmptyComponent={(
          <View className="flex-1 items-center justify-center py-16 px-6">
            <LucideIcons.FileText size={38} color="#52525b" />
            <Text className="text-foreground font-bold text-lg mt-3">{t('Drafts.empty')}</Text>
            <Text className="text-muted-foreground text-sm text-center mt-2">{t('Drafts.emptyHint')}</Text>
          </View>
        )}
        renderItem={({ item }: { item: PostDraft }) => {
          const preview = draftPreview(item);
          const visibilityLabel = t(({ public: 'Public', followers_only: 'Followers', mutuals_only: 'Mutuals', private: 'Only me' })[item.visibility]);
          return (
            <View className="bg-card border border-border rounded-2xl p-4 mb-3">
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={t('Drafts.title')}
                onPress={() => router.push({ pathname: '/create', params: { draft_id: item.id } })}
              >
                <View className="flex-row items-center justify-between mb-1">
                  <Text numberOfLines={1} className="text-foreground font-bold text-base flex-1 mr-2">
                    {preview.title || t('Drafts.untitled')}
                  </Text>
                  <Text className="text-muted-foreground text-xs">{formatRelativeTime(new Date(item.updatedAt).toISOString(), t, locale)}</Text>
                </View>
                {!!preview.excerpt && (
                  <Text numberOfLines={2} className="text-muted-foreground text-sm">{preview.excerpt}</Text>
                )}
                <View className="flex-row flex-wrap items-center gap-2 mt-2">
                  {item.visibility !== 'public' && (
                    <View className="flex-row items-center bg-muted rounded-md px-2 py-0.5">
                      <LucideIcons.Lock size={11} color="#a1a1aa" />
                      <Text className="text-muted-foreground text-xs ml-1">{visibilityLabel}</Text>
                    </View>
                  )}
                  {item.isNsfw && (
                    <Text className="text-rose-400 text-xs font-semibold">{t('Sensitive Content')}</Text>
                  )}
                  {!!item.tags.trim() && (
                    <Text numberOfLines={1} className="text-rose-400 text-xs flex-1">{item.tags.trim()}</Text>
                  )}
                </View>
              </TouchableOpacity>
              <View className="flex-row justify-end items-center gap-2 mt-3 pt-3 border-t border-border/60">
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`${t('Drafts.delete')} ${preview.title || t('Drafts.untitled')}`}
                  onPress={() => remove(item.id)}
                  className="px-3 py-2 rounded-full bg-muted"
                >
                  <Text className="text-rose-400 text-xs font-semibold">{t('Drafts.delete')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/create', params: { draft_id: item.id } })}
                  className="px-3 py-2 rounded-full bg-rose-500/20 border border-rose-500/30"
                >
                  <Text className="text-rose-300 text-xs font-semibold">{t('Drafts.edit')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}
