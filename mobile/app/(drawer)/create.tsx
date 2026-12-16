import MarkdownEditor from "../../components/MarkdownEditor";
import { useLanguage } from '../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Image, Switch } from 'react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as LucideIcons from 'lucide-react-native';
import {
  MAX_POST_IMAGES,
  getPostMediaItems,
  parseAskIds,
  presentPosts,
  RequestOutcomeUnknownError,
  RequestTimeoutError,
  saveUserSettings,
  validatePostInput,
  VISIBILITIES,
  getInboxAsks,
  getViewerPremium,
  getPostWithAuthor,
  getUserBottlesWithTemplates,
  getBottleShareStatus,
  type Visibility,
} from '@otkr/api';
import type { PostMediaItem, PostWithAuthor } from '@otkr/types';
import { serverOperation } from '../../utils/server';
import { appendPickedImage } from '../../utils/image-upload';
import { ContentGate, useContentPreferences } from '../../components/ContentPreferences';
import { useAccountNavigation } from '../../components/AccountNavigation';
import { PostGallery } from '../../components/PostGallery';
import MarkdownContent from '../../components/MarkdownContent';
import { bottleText, shouldLocalizeBottleTemplate } from '../../utils/preference-bottles';
import { invalidateQueries } from '../../utils/query-cache';
import { deleteDraftById, loadDrafts, saveDraft } from '../../utils/draft-storage';
import { hasDraftContent, type DraftInput, type PostDraft } from '../../utils/draft-model';

interface ComposerImage {
  localId: string;
  asset: ImagePicker.ImagePickerAsset;
  status: 'pending' | 'uploading' | 'uploaded' | 'error';
  uploaded?: PostMediaItem;
}

export default function CreatePostScreen() {
  const { ask_ids, parent_post_id, draft_id } = useLocalSearchParams<{ ask_ids?: string; parent_post_id?: string; draft_id?: string }>();
  return <Composer key={(ask_ids || '') + ':' + (parent_post_id || '') + ':' + (draft_id || '')} ask_ids={ask_ids} parent_post_id={parent_post_id} draft_id={draft_id} />;
}

function Composer({ ask_ids, parent_post_id, draft_id }: { ask_ids?: string; parent_post_id?: string; draft_id?: string }) {
  const { t, errorText } = useLanguage();
  const { session, refreshUnread } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [images, setImages] = useState<ComposerImage[]>([]);
  const imagesRef = useRef<ComposerImage[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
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

  const draftsEnabled = !ask_ids && !parent_post_id && !!userId;
  const [draftReady, setDraftReady] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [draftCount, setDraftCount] = useState(0);
  const draftRef = useRef<Pick<PostDraft, 'id' | 'createdAt'> | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftPayloadRef = useRef<DraftInput | null>(null);
  const lastSavedDraftRef = useRef('');
  const draftsPublishedRef = useRef(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  const updateImages = (updater: (prev: ComposerImage[]) => ComposerImage[]) => {
    const next = updater(imagesRef.current);
    imagesRef.current = next;
    setImages(next);
  };

  useEffect(() => {
    if (settings && !initializedPreference.current) {
      setVisibility(settings.default_post_visibility);
      initializedPreference.current = true;
    }
  }, [settings]);

  useEffect(() => {
    let active = true;
    async function restoreDraft() {
      if (!draftsEnabled || !userId) {
        if (active) setDraftReady(true);
        return;
      }
      const list = await loadDrafts(userId);
      if (!active) return;
      setDraftCount(list.length);
      const target = draft_id ? list.find(item => item.id === draft_id) : null;
      if (target) {
        initializedPreference.current = true;
        setTitle(target.title);
        setContent(target.caption);
        setTagsText(target.tags);
        setVisibility(target.visibility);
        setIsNsfw(target.isNsfw);
        setSelectedBottleId(target.selectedBottleId);
        draftRef.current = { id: target.id, createdAt: target.createdAt };
        lastSavedDraftRef.current = JSON.stringify({
          title: target.title,
          caption: target.caption,
          tags: target.tags,
          visibility: target.visibility,
          isNsfw: target.isNsfw,
          selectedBottleId: target.selectedBottleId,
        } satisfies DraftInput);
      } else {
        lastSavedDraftRef.current = JSON.stringify({
          title: '',
          caption: '',
          tags: '',
          visibility: 'public',
          isNsfw: false,
          selectedBottleId: null,
        } satisfies DraftInput);
      }
      setDraftReady(true);
    }
    void restoreDraft().catch(() => { if (active) setDraftReady(true); });
    return () => { active = false; };
  }, [draft_id, draftsEnabled, userId]);

  const persistDraft = useCallback(async (input: DraftInput, serialized: string) => {
    if (!userId || draftsPublishedRef.current) return;
    try {
      const saved = await saveDraft(userId, input, draftRef.current);
      if (draftsPublishedRef.current) {
        await deleteDraftById(userId, saved.id).catch(() => {});
        return;
      }
      draftRef.current = { id: saved.id, createdAt: saved.createdAt };
      lastSavedDraftRef.current = serialized;
      if (aliveRef.current) setDraftStatus('saved');
      const list = await loadDrafts(userId);
      if (aliveRef.current) setDraftCount(list.length);
    } catch {
      if (aliveRef.current) setDraftStatus('idle');
    }
  }, [userId]);

  useEffect(() => {
    if (!draftsEnabled || !userId || !draftReady || draftsPublishedRef.current) return;
    const input: DraftInput = { title, caption: content, tags: tagsText, visibility, isNsfw, selectedBottleId };
    const serialized = JSON.stringify(input);
    if (serialized === lastSavedDraftRef.current) return;
    draftPayloadRef.current = input;
    if (draftTimer.current) clearTimeout(draftTimer.current);
    if (!hasDraftContent(input)) {
      draftTimer.current = setTimeout(() => {
        draftTimer.current = null;
        lastSavedDraftRef.current = serialized;
        setDraftStatus('idle');
        const existingId = draftRef.current?.id;
        if (existingId) {
          draftRef.current = null;
          void deleteDraftById(userId, existingId)
            .then(list => { if (aliveRef.current) setDraftCount(list.length); })
            .catch(() => {});
        }
      }, 600);
      return;
    }
    draftTimer.current = setTimeout(() => {
      draftTimer.current = null;
      setDraftStatus('saving');
      void persistDraft(input, serialized);
    }, 600);
  }, [content, draftReady, draftsEnabled, isNsfw, persistDraft, selectedBottleId, tagsText, title, userId, visibility]);

  useEffect(() => {
    if (!draftsEnabled || !userId) return;
    return () => {
      if (!draftTimer.current) return;
      clearTimeout(draftTimer.current);
      draftTimer.current = null;
      const input = draftPayloadRef.current;
      if (!draftsPublishedRef.current && input) {
        if (hasDraftContent(input)) {
          void saveDraft(userId, input, draftRef.current).catch(() => {});
        } else if (draftRef.current) {
          const emptyDraftId = draftRef.current.id;
          draftRef.current = null;
          void deleteDraftById(userId, emptyDraftId).catch(() => {});
        }
      }
    };
  }, [draftsEnabled, userId]);

  const handleSaveDraft = async () => {
    if (!draftsEnabled || !userId || loading || publishedId || draftsPublishedRef.current) return;
    const input: DraftInput = { title, caption: content, tags: tagsText, visibility, isNsfw, selectedBottleId };
    if (!hasDraftContent(input)) return;
    draftPayloadRef.current = input;
    if (draftTimer.current) { clearTimeout(draftTimer.current); draftTimer.current = null; }
    setDraftStatus('saving');
    await persistDraft(input, JSON.stringify(input));
  };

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
        if (!userId) throw new Error(t('Mobile.sourceUnavailable'));
        const raw = await getPostWithAuthor(supabase, parent_post_id);
        if (!raw) throw new Error(t('Mobile.sourceUnavailable'));
        const [post] = await presentPosts(supabase, [raw as unknown as PostWithAuthor], userId);
        if (!post || post.source_unavailable) throw new Error(t('Mobile.sourceUnavailable'));
        if (active) setSource(post as PostWithAuthor);
      }
      if (!ask_ids && !parent_post_id && userId) {
        const userBottles = await getUserBottlesWithTemplates(supabase, userId);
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
      if (active) setContextReady(true);
    }
    void loadContext().catch(error => { if (active) setContextError(error instanceof Error ? errorText(error) : t('Mobile.sourceUnavailable')); });
    return () => { active = false; };
  }, [ask_ids, parent_post_id, contextAttempt, t, errorText, userId]);

  const pickImages = async () => {
    const remaining = MAX_POST_IMAGES - imagesRef.current.length;
    if (remaining <= 0) {
      Alert.alert(t('Error'), t('Validation.tooManyImages'));
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: remaining,
        orderedSelection: true,
        quality: 1,
      });
      if (!result.canceled && result.assets.length > 0) {
        if (result.assets.length > remaining) {
          Alert.alert(t('Error'), t('Validation.tooManyImages'));
        }
        const picked = result.assets.slice(0, remaining).map((asset, idx) => ({
          localId: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
          asset,
          status: 'pending' as const,
        }));
        updateImages(prev => [...prev, ...picked].slice(0, MAX_POST_IMAGES));
        setError('');
      }
    } catch {
      Alert.alert(t("Error"), t("Could not open your photo library. Please retry."));
    }
  };

  const cleanupRemoteMedia = (uploaded?: PostMediaItem) => {
    if (!uploaded) return;
    const urls = [uploaded.image_url, uploaded.compressed_image_url].filter((u): u is string => Boolean(u));
    if (!urls.length) return;
    const query = urls.map(u => `url=${encodeURIComponent(u)}`).join('&');
    void serverOperation(`/api/posts/media?${query}`, { method: 'DELETE' }).catch(() => undefined);
  };

  const removeImage = (localId: string) => {
    if (loading) return;
    const target = imagesRef.current.find(item => item.localId === localId);
    updateImages(prev => prev.filter(item => item.localId !== localId));
    cleanupRemoteMedia(target?.uploaded);
  };

  const moveImage = (index: number, delta: -1 | 1) => {
    if (loading) return;
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= imagesRef.current.length) return;
    updateImages(prev => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const changeVisibility = async (value: Visibility) => {
    setVisibility(value);
    initializedPreference.current = true;
    setPrefSaving(true);
    try {
      if (!userId) throw new Error(t("Please sign in again."));
      await saveUserSettings(supabase, userId, { default_post_visibility: value });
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
      if (!userId) throw new Error(t("Please sign in again."));
      const isPremium = await getViewerPremium(supabase, userId);
      const currentImages = imagesRef.current;
      const sourceMediaCount = source ? getPostMediaItems(source).length : 0;
      const input = validatePostInput(
        { title, caption: content, tags: tagsText, visibility, is_nsfw: isNsfw },
        {
          hasImage: currentImages.length > 0 || sourceMediaCount > 0 || !!selectedBottleId,
          imageCount: currentImages.length,
          isPremium,
        },
      );

      let uploadedMedia: PostMediaItem[] = [];
      if (currentImages.length > 0 && !parent_post_id) {
        const total = currentImages.length;
        for (let i = 0; i < total; i++) {
          const item = imagesRef.current[i];
          if (!item) continue;
          if (item.status === 'uploaded' && item.uploaded) {
            uploadedMedia.push(item.uploaded);
            continue;
          }
          setUploadProgress({ current: i + 1, total });
          updateImages(prev => prev.map(entry => entry.localId === item.localId ? { ...entry, status: 'uploading' } : entry));
          try {
            const mediaForm = new FormData();
            await appendPickedImage(mediaForm, 'image', item.asset);
            const uploaded = await serverOperation<PostMediaItem>('/api/posts/media', { body: mediaForm });
            updateImages(prev => prev.map(entry => entry.localId === item.localId ? { ...entry, status: 'uploaded', uploaded } : entry));
            uploadedMedia.push(uploaded);
          } catch (uploadError) {
            updateImages(prev => prev.map(entry => entry.localId === item.localId ? { ...entry, status: 'error' } : entry));
            setUploadProgress(null);
            const specific = errorText(uploadError);
            setError(specific !== t('Mobile.p31') ? specific : t('Upload.imageUploadFailed'));
            return;
          }
        }
        setUploadProgress(null);
      }

      const form = new FormData();
      form.append('title', input.title || '');
      form.append('caption', input.caption || '');
      form.append('tags', input.tags.join(','));
      form.append('visibility', visibility);
      form.append('is_nsfw', String(isNsfw));
      if (parent_post_id) form.append('parent_post_id', parent_post_id);
      if (selectedBottleId && !parent_post_id) form.append('user_bottle_id', selectedBottleId);
      form.append('ask_ids', parseAskIds(ask_ids || '').join(','));
      if (uploadedMedia.length > 0 && !parent_post_id) {
        form.append('media', JSON.stringify(uploadedMedia));
      }
      const post = await serverOperation<{ id: string }>('/api/posts', { body: form, trackOutcome: true });
      if (!post || typeof post.id !== 'string' || !post.id) throw new RequestOutcomeUnknownError();
      setPublishedId(post.id);
      draftsPublishedRef.current = true;
      if (draftTimer.current) { clearTimeout(draftTimer.current); draftTimer.current = null; }
      draftPayloadRef.current = null;
      if (draftsEnabled && userId && draftRef.current) {
        const draftIdToDelete = draftRef.current.id;
        draftRef.current = null;
        void deleteDraftById(userId, draftIdToDelete).catch(() => {});
      }
      invalidateQueries('feed:');
      invalidateQueries('tag:');
      invalidateQueries('profile:');
      invalidateQueries('preference-bottles:');
      invalidateQueries('trending:tags');
      invalidateQueries('asks:');
      void refreshUnread();
      router.dismissTo(`/post/${post.id}`);
    } catch (error) {
      if (error instanceof RequestOutcomeUnknownError) setOutcomeUnknown(true);
      else if (error instanceof RequestTimeoutError) setError(t('Upload.publishPreflightTimeout'));
      else setError(errorText(error));
    } finally {
      setUploadProgress(null);
      setLoading(false);
      inFlight.current = false;
    }
  };

  const sourceMedia = source ? getPostMediaItems(source) : [];
  const canPublish = Boolean(content.trim() || images.length > 0 || sourceMedia.length > 0 || selectedBottleId);

  return <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-background">
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 64 }}>
      <Text className="text-2xl font-bold text-foreground mb-3">{t("Create New Post")}</Text>
      {draftsEnabled && (
        <View className="mb-3">
          <View className="flex-row items-center justify-between">
            <TouchableOpacity testID="composer-open-drafts" accessibilityRole="button" onPress={() => router.push('/drafts')} className="flex-row items-center py-2">
              <LucideIcons.FileText size={16} color="#fb7185" />
              <Text className="text-rose-400 font-semibold ml-1.5">{t('Drafts.title')}{draftCount > 0 ? ` (${draftCount})` : ''}</Text>
            </TouchableOpacity>
            <View className="flex-row items-center gap-2">
              {draftStatus !== 'idle' && (
                <Text testID="composer-draft-status" className="text-xs text-muted-foreground">
                  {t(draftStatus === 'saving' ? 'Drafts.saving' : 'Drafts.savedStatus')}
                </Text>
              )}
              <TouchableOpacity
                testID="composer-save-draft"
                accessibilityRole="button"
                onPress={() => void handleSaveDraft()}
                disabled={loading || !canPublish}
                className={`px-3 py-1.5 rounded-full bg-card border border-border ${loading || !canPublish ? 'opacity-50' : ''}`}
              >
                <Text className="text-xs font-semibold text-foreground">{t('Drafts.saveButton')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          {!draft_id && draftCount > 0 && (
            <TouchableOpacity testID="composer-drafts-banner" accessibilityRole="button" onPress={() => router.push('/drafts')} className="mt-1 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30">
              <Text className="text-amber-300 text-xs">{t('Drafts.banner', { count: draftCount })}</Text>
            </TouchableOpacity>
          )}
          {!!draft_id && (
            <Text className="text-muted-foreground text-xs mt-1">{t('Drafts.textOnlyHint')}</Text>
          )}
        </View>
      )}
      {!!contextError && <TouchableOpacity accessibilityRole="button" onPress={() => setContextAttempt(value => value + 1)} className="p-3"><Text className="text-red-400">{contextError} {t('Mobile.retry')}</Text></TouchableOpacity>}
      {!contextReady && !contextError && <ActivityIndicator color="white" />}
      {source && (
        <View className="bg-card p-3 rounded-lg mb-4">
          <Text className="text-rose-400">{t('Mobile.sourcePost')}</Text>
          <ContentGate post={source}>
            <Text className="text-foreground">@{source.profiles?.username}</Text>
            <Text className="text-foreground font-bold">{source.title}</Text>
            <MarkdownContent content={source.caption || ''} />
            {sourceMedia.length > 0 && <PostGallery media={sourceMedia} preferHd={false} compact />}
          </ContentGate>
        </View>
      )}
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

      {!parent_post_id && (
        <View className="mb-4">
          {images.length > 0 && (
            <View className="mb-3">
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-foreground font-semibold text-sm">
                  {t('Upload.imagesSelected', { count: images.length, max: MAX_POST_IMAGES })}
                </Text>
                <Text className="text-muted-foreground text-xs">{t('Upload.maxImagesHint', { max: MAX_POST_IMAGES })}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {images.map((item, idx) => (
                  <View key={item.localId} className="w-28 bg-card border border-border rounded-xl overflow-hidden">
                    <View className="relative w-28 h-28 bg-zinc-900">
                      <Image source={{ uri: item.asset.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      <View className="absolute top-1.5 left-1.5 bg-black/75 px-1.5 py-0.5 rounded-md">
                        <Text className="text-[10px] font-bold text-white">
                          {idx === 0 ? `${idx + 1} · ${t('Upload.coverBadge')}` : `${idx + 1}`}
                        </Text>
                      </View>
                      <TouchableOpacity
                        disabled={loading}
                        accessibilityRole="button"
                        accessibilityLabel={t('Upload.removeImage')}
                        onPress={() => removeImage(item.localId)}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/80 items-center justify-center"
                      >
                        <LucideIcons.X size={14} color="#fff" />
                      </TouchableOpacity>
                      {item.status === 'uploading' && (
                        <View className="absolute inset-0 bg-black/60 items-center justify-center">
                          <ActivityIndicator color="#fff" />
                        </View>
                      )}
                      {item.status === 'uploaded' && (
                        <View className="absolute bottom-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-600 items-center justify-center">
                          <LucideIcons.Check size={12} color="#fff" />
                        </View>
                      )}
                      {item.status === 'error' && (
                        <View className="absolute inset-x-0 bottom-0 bg-red-600/90 py-0.5 items-center">
                          <Text className="text-[10px] font-bold text-white">{t('Upload.retryImage')}</Text>
                        </View>
                      )}
                    </View>
                    {images.length > 1 && (
                      <View className="flex-row items-center justify-between px-1 py-1 bg-card border-t border-border">
                        <TouchableOpacity
                          disabled={loading || idx === 0}
                          accessibilityRole="button"
                          accessibilityLabel={t('Upload.moveLeft')}
                          onPress={() => moveImage(idx, -1)}
                          className="p-1"
                        >
                          <LucideIcons.ChevronLeft size={16} color={idx === 0 ? '#52525b' : '#fafafa'} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          disabled={loading || idx === images.length - 1}
                          accessibilityRole="button"
                          accessibilityLabel={t('Upload.moveRight')}
                          onPress={() => moveImage(idx, 1)}
                          className="p-1"
                        >
                          <LucideIcons.ChevronRight size={16} color={idx === images.length - 1 ? '#52525b' : '#fafafa'} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              </ScrollView>
            </View>
          )}
          <TouchableOpacity
            testID="composer-image"
            disabled={loading || images.length >= MAX_POST_IMAGES}
            onPress={() => void pickImages()}
            className={`bg-card border border-border p-4 rounded-xl flex-row items-center justify-center gap-2 ${images.length >= MAX_POST_IMAGES ? 'opacity-50' : ''}`}
          >
            <LucideIcons.Images size={18} color="#f43f5e" />
            <Text className="text-foreground font-medium">
              {images.length === 0
                ? t('Upload.addImages')
                : t('Upload.addMoreImages', { count: images.length, max: MAX_POST_IMAGES })}
            </Text>
          </TouchableOpacity>
        </View>
      )}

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
      {!!uploadProgress && (
        <Text className="text-rose-400 text-sm mb-3">
          {t('Upload.uploadingImages', { current: uploadProgress.current, total: uploadProgress.total })}
        </Text>
      )}
      {!!error && <Text accessibilityRole="alert" className="text-red-400 mb-4">{errorText(error)}</Text>}
      {outcomeUnknown && <View className="mb-4"><Text accessibilityRole="alert" className="text-red-400">{t('Upload.publishOutcomeUnknown')}</Text><TouchableOpacity accessibilityRole="button" onPress={() => setOutcomeUnknown(false)} className="p-3"><Text className="text-rose-400">{t('Upload.publishRetryAfterCheck')}</Text></TouchableOpacity></View>}
      {publishedId && <TouchableOpacity accessibilityRole="button" onPress={() => router.dismissTo(`/post/${publishedId}`)} className="p-3"><Text className="text-rose-400">{t('Upload.openPublishedPost')}</Text></TouchableOpacity>}
      <TouchableOpacity testID="composer-publish" accessibilityRole="button" onPress={() => void handlePost()} disabled={loading || outcomeUnknown || !!publishedId || !contextReady || !canPublish} className="bg-rose-500 p-4 rounded-full items-center">{loading ? <ActivityIndicator color="white" /> : <Text className="text-white font-bold">{t("Publish Post")}</Text>}</TouchableOpacity>
    </ScrollView>
  </KeyboardAvoidingView>;
}
