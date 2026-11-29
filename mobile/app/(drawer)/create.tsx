import MarkdownEditor from "../../components/MarkdownEditor";
import { useLanguage } from '../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image, Switch } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { parseAskIds, presentPosts, RequestOutcomeUnknownError, RequestTimeoutError, saveUserSettings, validatePostInput, VISIBILITIES, withRequestTimeout, getInboxAsks, getViewerPremium, getPostWithAuthor, getUserBottlesWithTemplates, getBottleShareStatus, type Visibility } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { serverOperation } from '../../utils/server';
import { appendPickedImage } from '../../utils/image-upload';
import { ContentGate, useContentPreferences } from '../../components/ContentPreferences';
import { PostImage } from '../../components/PostImage';
import MarkdownContent from '../../components/MarkdownContent';
import { bottleText, shouldLocalizeBottleTemplate } from '../../utils/preference-bottles';

export default function CreatePostScreen() {
  const { ask_ids, parent_post_id } = useLocalSearchParams<{ ask_ids?: string; parent_post_id?: string }>();
  return <Composer key={(ask_ids || '') + ':' + (parent_post_id || '')} ask_ids={ask_ids} parent_post_id={parent_post_id} />;
}

function Composer({ ask_ids, parent_post_id }: { ask_ids?: string; parent_post_id?: string }) {
  const { t, errorText } = useLanguage();
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [image, setImage] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [visibility, setVisibility] = useState<Visibility>('public');
  const [isNsfw, setIsNsfw] = useState(false);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);
  const [asks, setAsks] = useState<{ id: string; content: string; is_anonymous: boolean; asker_username: string | null }[]>([]);
  const [error, setError] = useState('');
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [contextError, setContextError] = useState('');
  const [contextReady, setContextReady] = useState(!ask_ids && !parent_post_id);
  const [contextAttempt, setContextAttempt] = useState(0);
  const [source, setSource] = useState<PostWithAuthor | null>(null);
  const [attachableBottles, setAttachableBottles] = useState<{ id: string; title: string }[]>([]);
  const [selectedBottleId, setSelectedBottleId] = useState<string | null>(null);
  const inFlight = useRef(false);
  const initializedPreference = useRef(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const { settings, refresh } = useContentPreferences();

  useEffect(() => {
    if (settings && !initializedPreference.current) {
      setVisibility(settings.default_post_visibility);
      initializedPreference.current = true;
    }
  }, [settings]);
  useEffect(() => {
    let active = true;
    async function loadContext() {
      setContextReady(false); setContextError('');
      const ids = parseAskIds(ask_ids || '');
      if (ids.length && parent_post_id) throw new Error(t('Mobile.questionsUnavailable'));
      if (ids.length) {
        const data = await getInboxAsks(supabase, ids);
        if (data.length !== ids.length || data.some((ask: any) => ask.status !== 'PENDING')) throw new Error(t('Mobile.questionsUnavailable'));
        if (active) setAsks(data);
      }
      if (parent_post_id) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error(t('Mobile.sourceUnavailable'));
        const raw = await getPostWithAuthor(supabase, parent_post_id);
        if (!raw) throw new Error(t('Mobile.sourceUnavailable'));
        const [post] = await presentPosts(supabase, [raw as unknown as PostWithAuthor], user.id);
        if (!post || post.source_unavailable) throw new Error(t('Mobile.sourceUnavailable'));
        if (active) setSource(post as PostWithAuthor);
      }
      if (!ask_ids && !parent_post_id) {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const userBottles = await getUserBottlesWithTemplates(supabase, user.id);
          const sharedMap = await getBottleShareStatus(supabase, userBottles.map(b => b.id));
          const unshared = userBottles
            .filter(b => !sharedMap.has(b.id) && b.bottle_templates)
            .map(b => {
              const tmpl = b.bottle_templates!;
              const title = shouldLocalizeBottleTemplate(tmpl) ? bottleText(t, tmpl.title) : tmpl.title;
              return { id: b.id, title };
            });
          if (active) setAttachableBottles(unshared);
        }
      }
      if (active) setContextReady(true);
    }
    void loadContext().catch(error => { if (active) setContextError(error instanceof Error ? errorText(error) : t('Mobile.sourceUnavailable')); });
    return () => { active = false; };
  }, [ask_ids, parent_post_id, contextAttempt, t, errorText]);

  const pickImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (!result.canceled) setImage(result.assets[0]);
    } catch { Alert.alert(t("Error"), t("Could not open your photo library. Please retry.")); }
  };
  const changeVisibility = async (value: Visibility) => {
    setVisibility(value);
    initializedPreference.current = true;
    setPrefSaving(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error(t("Please sign in again."));
      await saveUserSettings(supabase, user.id, { default_post_visibility: value });
      await refresh();
    } catch (error) { setError(errorText(error)); }
    finally { setPrefSaving(false); }
  };
  const handlePost = async () => {
    if (inFlight.current || !contextReady || outcomeUnknown || publishedId) return;
    inFlight.current = true;
    setLoading(true);
    setError('');
    try {
      const { data: { user } } = await withRequestTimeout(supabase.auth.getUser());
      if (!user) throw new Error(t("Please sign in again."));
      const isPremium = await getViewerPremium(supabase, user.id);
      const input = validatePostInput({ title, caption: content, tags: tagsText, visibility, is_nsfw: isNsfw }, { hasImage: !!image || !!source?.image_url || !!selectedBottleId, isPremium });
      const form = new FormData();
      form.append('title', input.title || '');
      form.append('caption', input.caption || '');
      form.append('tags', input.tags.join(','));
      form.append('visibility', visibility);
      form.append('is_nsfw', String(isNsfw));
      if (parent_post_id) form.append('parent_post_id', parent_post_id);
      if (selectedBottleId && !parent_post_id) form.append('user_bottle_id', selectedBottleId);
      form.append('ask_ids', parseAskIds(ask_ids || '').join(','));
      if (image) await appendPickedImage(form, 'image', image);
      const post = await serverOperation<{ id: string }>('/api/posts', { body: form, trackOutcome: true });
      if (!post || typeof post.id !== 'string' || !post.id) throw new RequestOutcomeUnknownError();
      setPublishedId(post.id);
      router.dismissTo(`/post/${post.id}`);
    } catch (error) { if (error instanceof RequestOutcomeUnknownError) setOutcomeUnknown(true); else if (error instanceof RequestTimeoutError) setError(t('Upload.publishPreflightTimeout')); else setError(errorText(error)); }
    finally { setLoading(false); inFlight.current = false; }
  };

  return <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-background">
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64 }}>
      <Text className="text-2xl font-bold text-foreground mb-4">{t("Create New Post")}</Text>
      {!!contextError && <TouchableOpacity accessibilityRole="button" onPress={() => setContextAttempt(value => value + 1)} className="p-3"><Text className="text-red-400">{contextError} {t('Mobile.retry')}</Text></TouchableOpacity>}
      {!contextReady && !contextError && <ActivityIndicator color="white" />}
      {source && <View className="bg-card p-3 rounded-lg mb-4"><Text className="text-rose-400">{t('Mobile.sourcePost')}</Text><ContentGate post={source}><Text className="text-foreground">@{source.profiles?.username}</Text><Text className="text-foreground font-bold">{source.title}</Text><MarkdownContent content={source.caption || ''} />{source.image_url && <PostImage uri={source.compressed_image_url || source.image_url} style={{ width: '100%', height: 160 }} contentFit="contain" />}</ContentGate></View>}
      {asks.map(ask => <View key={ask.id} className="bg-card p-3 mb-2 rounded-lg"><Text className="text-rose-400">{ask.is_anonymous ? t("Anonymous") : ask.asker_username}</Text><Text className="text-foreground">{ask.content}</Text></View>)}
      <TextInput testID="composer-title" accessibilityLabel={t("Title")} className="border-b border-border py-3 text-lg text-foreground font-bold mb-4" placeholder={t("Title (Optional)")} placeholderTextColor="#71717a" value={title} onChangeText={setTitle} editable={!loading} maxLength={200} />
      <View className="flex-row mb-3">
        <TouchableOpacity onPress={() => setPreview(false)} testID="composer-edit" accessibilityRole="button" className="p-3"><Text className={preview ? 'text-muted-foreground' : 'text-rose-400'}>{t("Edit Markdown")}</Text></TouchableOpacity>
        <TouchableOpacity onPress={() => setPreview(true)} testID="composer-preview" accessibilityRole="button" className="p-3"><Text className={preview ? 'text-rose-400' : 'text-muted-foreground'}>{t("Preview")}</Text></TouchableOpacity>
      </View>
      {preview ? <MarkdownContent content={content || '…'} /> : <MarkdownEditor value={content} onChange={setContent} disabled={loading} />}
      <Text className="text-muted-foreground text-xs mb-4">{content.length} · {t("Upload.readingTime", { minutes: Math.max(1, Math.ceil(content.length / 300)) })}</Text>
      <TextInput testID="composer-tags" accessibilityLabel={t("Tags")} className="border-b border-border py-3 text-base text-foreground mb-4" placeholder={t("Tags: #sp, otk")} placeholderTextColor="#71717a" value={tagsText} onChangeText={setTagsText} editable={!loading} autoCapitalize="none" />
      <Text className="text-foreground font-bold mb-2">{t("Who can read this post?")}</Text>
      <View className="flex-row flex-wrap gap-2 mb-4">{VISIBILITIES.map(value => <TouchableOpacity key={value} testID={"composer-visibility-" + value} accessibilityRole="radio" accessibilityState={{ selected: value === visibility }} disabled={loading || prefSaving} onPress={() => void changeVisibility(value)} className={`p-3 rounded-lg ${visibility === value ? 'bg-rose-600' : 'bg-card'}`}><Text className="text-foreground">{({ public: t("Public"), followers_only: t("Followers"), mutuals_only: t("Mutuals"), private: t("Only me") })[value]}</Text></TouchableOpacity>)}</View>
      <View className="flex-row items-center justify-between mb-4"><Text className="text-foreground flex-1">{t("Mark sensitive content")}</Text><Switch testID="composer-sensitive" accessibilityLabel={t("Mark sensitive content")} value={isNsfw} onValueChange={setIsNsfw} disabled={loading} /></View>
      {image && <View className="mb-4"><Image source={{ uri: image.uri }} style={{ width: '100%', height: 240, borderRadius: 12 }} resizeMode="contain" /><TouchableOpacity onPress={() => setImage(null)} disabled={loading} className="p-3"><Text className="text-rose-400">{t("Remove image")}</Text></TouchableOpacity></View>}
      {!parent_post_id && <TouchableOpacity testID="composer-image" disabled={loading} onPress={() => void pickImage()} className="bg-card p-4 rounded-xl items-center mb-4"><Text className="text-foreground">{image ? t("Change Image") : t("Add Image")}</Text></TouchableOpacity>}
      {!parent_post_id && !ask_ids && attachableBottles.length > 0 && (
        <View className="mb-4">
          <Text className="text-foreground font-bold mb-2">{t("Bottle.attachOptional")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {attachableBottles.map(bottle => {
                const active = selectedBottleId === bottle.id;
                return (
                  <TouchableOpacity
                    key={bottle.id}
                    disabled={loading}
                    onPress={() => setSelectedBottleId(active ? null : bottle.id)}
                    className={`px-3.5 py-2 rounded-xl border ${active ? 'bg-purple-600 border-purple-500' : 'bg-card border-border'}`}
                  >
                    <Text className={active ? 'text-white font-bold text-sm' : 'text-foreground text-sm'}>{bottle.title}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}
      {!!error && <Text accessibilityRole="alert" className="text-red-400 mb-4">{errorText(error)}</Text>}
      {outcomeUnknown && <View className="mb-4"><Text accessibilityRole="alert" className="text-red-400">{t('Upload.publishOutcomeUnknown')}</Text><TouchableOpacity accessibilityRole="button" onPress={() => setOutcomeUnknown(false)} className="p-3"><Text className="text-rose-400">{t('Upload.publishRetryAfterCheck')}</Text></TouchableOpacity></View>}
      {publishedId && <TouchableOpacity accessibilityRole="button" onPress={() => router.dismissTo(`/post/${publishedId}`)} className="p-3"><Text className="text-rose-400">{t('Upload.openPublishedPost')}</Text></TouchableOpacity>}
      <TouchableOpacity testID="composer-publish" accessibilityRole="button" onPress={() => void handlePost()} disabled={loading || outcomeUnknown || !!publishedId || !contextReady || (!content.trim() && !image && !source?.image_url && !selectedBottleId)} className="bg-rose-500 p-4 rounded-full items-center">{loading ? <ActivityIndicator color="white" /> : <Text className="text-white font-bold">{t("Publish Post")}</Text>}</TouchableOpacity>
    </ScrollView>
  </KeyboardAvoidingView>;
}
