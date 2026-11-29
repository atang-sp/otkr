import { useLanguage } from '../../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState, useEffect } from 'react';
import { supabase } from '../../../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';
import { getAskProfile, createAsk, type AskProfile } from '@otkr/api';

const ICEBREAKER_KEYS = [
  'Asks.icebreaker1',
  'Asks.icebreaker2',
  'Asks.icebreaker3',
  'Asks.icebreaker4',
  'Asks.icebreaker5',
] as const;

export default function AskScreen() {
  const { username, context } = useLocalSearchParams<{ username?: string; context?: string }>();
  const cleanUsername = String(username ?? '');
  const cleanContext = typeof context === 'string' ? context.trim() : '';
  return <QuestionComposer key={`${cleanUsername}|${cleanContext}`} username={cleanUsername} initialContext={cleanContext} />;
}

function QuestionComposer({ username, initialContext }: { username: string; initialContext: string }) {
  const { t, errorText } = useLanguage();
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const [content, setContent] = useState(() => (initialContext ? t('Asks.contextPrefill', { context: initialContext }) : ''));
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [askProfile, setAskProfile] = useState<AskProfile | null>(null);
  const [icebreakerIdx, setIcebreakerIdx] = useState(0);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getAskProfile(supabase, String(username)).then(data => {
      if (!active) return;
      setAskProfile(data);
      setIsAnonymous(data.allow_anonymous_asks);
      setError('');
    }).catch(() => { if (active) setError(t('Parity.unavailable')); });
    return () => { active = false; };
  }, [username, attempt, t]);

  const handlePickIcebreaker = () => {
    const nextIdx = icebreakerIdx % ICEBREAKER_KEYS.length;
    setIcebreakerIdx(nextIdx + 1);
    setContent(t(ICEBREAKER_KEYS[nextIdx]));
  };

  const canSendToRecipient = !!askProfile && askProfile.can_ask;
  const blockedHint = askProfile && !askProfile.can_ask
    ? askProfile.ask_permission === 'off'
      ? t('Asks.closedOff')
      : askProfile.ask_permission === 'followers'
        ? t('Asks.followersOnlyHint')
        : askProfile.ask_permission === 'mutuals'
          ? t('Asks.mutualsOnlyHint')
          : t('Asks.cannotAskFallback')
    : '';

  const handleSubmit = async () => {
    if (!content.trim() || loading || !askProfile || !askProfile.can_ask) return;
    setLoading(true);
    try {
      const { data: userData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const currentUserId = userData?.user?.id;
      if (!currentUserId) {
        Alert.alert(t("Error"), t("You must be logged in to send an ask."));
        setLoading(false);
        return;
      }

      await createAsk(supabase, {
        recipient_id: askProfile.id,
        asker_id: currentUserId,
        content: content.trim(),
        is_anonymous: isAnonymous,
      });

      Alert.alert(t("Success"), t("Your ask has been sent!"));
      router.back();
    } catch (err: unknown) {
      Alert.alert(t("Error"), errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: t('Parity.askTo', { username: String(username) }), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />

      <View className="flex-1 p-4">
        <Text className="text-xl font-bold text-foreground mb-3">{t('Parity.askTo', { username: String(username) })}</Text>

        {!!askProfile?.ask_prompt && (
          <View className="bg-purple-500/15 border border-purple-500/30 rounded-xl p-3 mb-3">
            <Text className="text-purple-200 text-sm">{askProfile.ask_prompt}</Text>
          </View>
        )}

        {!!blockedHint && (
          <View className="bg-amber-500/15 border border-amber-500/30 rounded-xl p-3.5 mb-3">
            <Text className="text-amber-300 text-sm">{blockedHint}</Text>
          </View>
        )}

        {!!error && <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}><Text className="text-rose-400 p-3">{error} {t('Mobile.retry')}</Text></TouchableOpacity>}
        <TextInput
          className="bg-card text-foreground rounded-xl px-4 py-4 mb-3 text-base"
          placeholder={t("Ask something...")}
          placeholderTextColor="#666"
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={500}
          editable={!loading && canSendToRecipient}
          style={{ minHeight: 150, textAlignVertical: 'top' }}
        />

        <View className="flex-row items-center justify-between mb-4">
          <TouchableOpacity
            onPress={handlePickIcebreaker}
            disabled={loading || !canSendToRecipient}
            className="flex-row items-center bg-card border border-border px-3 py-1.5 rounded-full"
          >
            <LucideIcons.Sparkles size={14} color="#c084fc" />
            <Text className="text-purple-300 text-xs font-medium ml-1.5">{t('Asks.randomPromptBtn')}</Text>
          </TouchableOpacity>
          <Text className="text-muted-foreground text-xs">{content.length}/500</Text>
        </View>

        {!!askProfile?.allow_anonymous_asks && (
          <TouchableOpacity
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isAnonymous }}
            disabled={loading || !canSendToRecipient}
            className="flex-row items-center mb-6"
            onPress={() => setIsAnonymous(!isAnonymous)}
          >
            {isAnonymous ? (
              <LucideIcons.CheckSquare size={24} color="#f43f5e" />
            ) : (
              <LucideIcons.Square size={24} color="#9ca3af" />
            )}
            <Text className="text-foreground ml-2 text-base">{t("Ask Anonymously")}</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          className={`py-4 rounded-full items-center ${content.trim() && canSendToRecipient ? 'bg-rose-500' : 'bg-muted'}`}
          onPress={() => void handleSubmit()}
          disabled={!content.trim() || loading || !canSendToRecipient}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className={`font-bold text-base ${content.trim() && canSendToRecipient ? 'text-foreground' : 'text-muted-foreground'}`}>
              {t("Send Ask")}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
