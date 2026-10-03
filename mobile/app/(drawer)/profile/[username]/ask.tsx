import { useLanguage } from '../../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState, useEffect } from 'react';
import { supabase } from '../../../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';
import { getProfileByUsername, createAsk } from '@otkr/api';

export default function AskScreen() {
  const { username } = useLocalSearchParams();
  return <QuestionComposer key={String(username)} username={String(username)} />;
}
function QuestionComposer({ username }: { username: string }) {
  const { t, errorText } = useLanguage();
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const [content, setContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);
  const [allowAnonymous, setAllowAnonymous] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getProfileByUsername(supabase, String(username)).then(data => {
      if (!active) return;
      setTargetUserId(data.id); setAllowAnonymous(data.allow_anonymous_asks); setIsAnonymous(data.allow_anonymous_asks); setError('');
    }).catch(() => { if (active) setError(t('Parity.unavailable')); });
    return () => { active = false; };
  }, [username, attempt, t]);

  const handleSubmit = async () => {
    if (!content.trim() || loading || !targetUserId) return;
    if (!targetUserId) {
      Alert.alert(t("Error"), t("User not found."));
      return;
    }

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
        recipient_id: targetUserId,
        asker_id: currentUserId,
        content: content.trim(),
        is_anonymous: isAnonymous,
      });

      Alert.alert(t("Success"), t("Your ask has been sent!"));
      router.back();
    } catch (error: any) {
      Alert.alert(t("Error"), errorText(error));
    } finally { setLoading(false); }
  };

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: t('Parity.askTo', { username: String(username) }), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />

      <View className="flex-1 p-4">
        <Text className="text-xl font-bold text-foreground mb-4">{t('Parity.askTo', { username: String(username) })}</Text>

        {!!error && <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}><Text className="text-rose-400 p-3">{error} {t('Mobile.retry')}</Text></TouchableOpacity>}
        <TextInput
          className="bg-card text-foreground rounded-xl px-4 py-4 mb-4 text-base"
          placeholder={t("Ask something...")}
          placeholderTextColor="#666"
          value={content}
          onChangeText={setContent}
          multiline
          maxLength={500}
          editable={!loading && !!targetUserId}
          style={{ minHeight: 150, textAlignVertical: 'top' }}
        />

        {allowAnonymous && <TouchableOpacity
          accessibilityRole="checkbox" accessibilityState={{ checked: isAnonymous }} disabled={loading}
          className="flex-row items-center mb-6"
          onPress={() => setIsAnonymous(!isAnonymous)}
        >
          {isAnonymous ? (
            <LucideIcons.CheckSquare size={24} color="#f43f5e" />
          ) : (
            <LucideIcons.Square size={24} color="#9ca3af" />
          )}
          <Text className="text-foreground ml-2 text-base">{t("Ask Anonymously")}</Text>
        </TouchableOpacity>}

        <TouchableOpacity
          className={`py-4 rounded-full items-center ${content.trim() ? 'bg-rose-500' : 'bg-muted'}`}
          onPress={handleSubmit}
          disabled={!content.trim() || loading || !targetUserId}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className={`font-bold text-base ${content.trim() ? 'text-foreground' : 'text-muted-foreground'}`}>
              {t("Send Ask")}</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
