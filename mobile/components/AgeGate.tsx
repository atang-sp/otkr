import { useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ShieldCheck } from 'lucide-react-native';
import { useLanguage } from './Language';
import SafetyGuidelines from './SafetyGuidelines';
import { confirmAge } from '../utils/age-gate';

export default function AgeGate({ onConfirmed }: { onConfirmed: () => void }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [exitMessage, setExitMessage] = useState(false);
  const busyRef = useRef(false);

  const handleConfirm = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await confirmAge();
      onConfirmed();
    } catch {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleExit = () => {
    if (Platform.OS === 'android') BackHandler.exitApp();
    else setExitMessage(true);
  };

  return (
    <View testID="age-gate" className="flex-1 bg-background">
      <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 48, paddingBottom: 32 }}>
        <View className="items-center mb-4">
          <ShieldCheck size={44} color="#f43f5e" />
          <Text accessibilityRole="header" className="text-2xl font-bold text-foreground mt-3 text-center">
            {t('Safety.ageGateTitle')}
          </Text>
        </View>
        <Text className="text-muted-foreground text-base mb-4">{t('Safety.ageGateIntro')}</Text>
        <SafetyGuidelines />
        <Text className="text-muted-foreground text-sm mb-5">{t('Safety.footnote')}</Text>
        {exitMessage && (
          <Text accessibilityRole="alert" className="text-rose-400 text-sm mb-3 text-center">
            {t('Safety.ageGateExitMessage')}
          </Text>
        )}
        <TouchableOpacity
          testID="age-gate-confirm"
          accessibilityRole="button"
          accessibilityLabel={t('Safety.ageGateConfirm')}
          disabled={busy}
          onPress={() => void handleConfirm()}
          className={`bg-rose-500 rounded-2xl py-4 items-center ${busy ? 'opacity-60' : ''}`}
        >
          <Text className="text-white font-bold text-base text-center">{t('Safety.ageGateConfirm')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          testID="age-gate-exit"
          accessibilityRole="button"
          accessibilityLabel={t('Safety.ageGateExit')}
          onPress={handleExit}
          className="py-4 items-center mt-1"
        >
          <Text className="text-muted-foreground text-sm">{t('Safety.ageGateExit')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
