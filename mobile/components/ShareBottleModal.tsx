import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import { shareBottleToFeed, VISIBILITIES, type Visibility } from '@otkr/api';
import { supabase } from '../utils/supabase';
import { useLanguage } from './Language';
import { useContentPreferences } from './ContentPreferences';

interface ShareBottleModalProps {
  visible: boolean;
  userId: string | null;
  bottleId: string | null;
  bottleTitle: string;
  onClose: () => void;
  onShared: (postId: string) => void;
}

export default function ShareBottleModal({
  visible,
  userId,
  bottleId,
  bottleTitle,
  onClose,
  onShared,
}: ShareBottleModalProps) {
  const { settings } = useContentPreferences();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <Pressable onPress={e => e.stopPropagation()} className="bg-background rounded-t-3xl p-6 border-t border-border" style={{ maxHeight: '85%' }}>
          {visible && bottleId && (
            <ShareBottleForm
              key={bottleId}
              userId={userId}
              bottleId={bottleId}
              bottleTitle={bottleTitle}
              defaultVisibility={settings?.default_post_visibility ?? 'public'}
              onClose={onClose}
              onShared={onShared}
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ShareBottleForm({
  userId,
  bottleId,
  bottleTitle,
  defaultVisibility,
  onClose,
  onShared,
}: {
  userId: string | null;
  bottleId: string;
  bottleTitle: string;
  defaultVisibility: Visibility;
  onClose: () => void;
  onShared: (postId: string) => void;
}) {
  const { t, errorText } = useLanguage();
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [visibility, setVisibility] = useState<Visibility>(defaultVisibility);
  const [isNsfw, setIsNsfw] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handlePublish = async () => {
    if (!userId || submitting) return;
    setSubmitting(true);
    try {
      const post = await shareBottleToFeed(supabase, userId, bottleId, {
        caption,
        visibility,
        isNsfw,
        tags,
      });
      onShared(post.id);
    } catch (err) {
      Alert.alert(t('分享失败'), errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <View className="flex-row items-center justify-between mb-4">
        <Text className="text-lg font-bold text-foreground flex-1 pr-2">{t('Bottle.shareTitle')}</Text>
        <TouchableOpacity onPress={onClose} disabled={submitting} accessibilityRole="button">
          <LucideIcons.X size={20} color="#a1a1aa" />
        </TouchableOpacity>
      </View>
      <Text className="text-purple-400 font-medium mb-4">{bottleTitle}</Text>

      <TextInput
        value={caption}
        onChangeText={setCaption}
        placeholder={t('Bottle.shareCaptionPlaceholder')}
        placeholderTextColor="#71717a"
        multiline
        editable={!submitting}
        maxLength={10000}
        className="bg-card border border-border rounded-xl p-3 text-foreground mb-4"
        style={{ minHeight: 88, textAlignVertical: 'top' }}
      />

      <TextInput
        value={tags}
        onChangeText={setTags}
        placeholder={t('Tags: #sp, otk')}
        placeholderTextColor="#71717a"
        editable={!submitting}
        autoCapitalize="none"
        className="bg-card border border-border rounded-xl p-3 text-foreground mb-4"
      />

      <Text className="text-foreground font-bold mb-2">{t('Who can read this post?')}</Text>
      <View className="flex-row flex-wrap gap-2 mb-4">
        {VISIBILITIES.map(value => (
          <TouchableOpacity
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ selected: value === visibility }}
            disabled={submitting}
            onPress={() => setVisibility(value)}
            className={`px-3 py-2 rounded-lg ${visibility === value ? 'bg-rose-600' : 'bg-card border border-border'}`}
          >
            <Text className={visibility === value ? 'text-white font-bold' : 'text-foreground'}>
              {({ public: t('Public'), followers_only: t('Followers'), mutuals_only: t('Mutuals'), private: t('Only me') })[value]}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View className="flex-row items-center justify-between mb-6">
        <Text className="text-foreground flex-1">{t('Mark sensitive content')}</Text>
        <Switch value={isNsfw} onValueChange={setIsNsfw} disabled={submitting} />
      </View>

      <TouchableOpacity
        onPress={() => void handlePublish()}
        disabled={submitting}
        accessibilityRole="button"
        className="bg-rose-500 rounded-full py-3.5 items-center"
      >
        {submitting ? <ActivityIndicator color="#fff" /> : <Text className="text-white font-bold">{t('Bottle.shareSubmit')}</Text>}
      </TouchableOpacity>
    </ScrollView>
  );
}
