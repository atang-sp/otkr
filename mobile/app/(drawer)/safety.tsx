import { ScrollView, Text } from 'react-native';
import { Stack } from 'expo-router';
import { useLanguage } from '../../components/Language';
import SafetyGuidelines from '../../components/SafetyGuidelines';

export default function SafetyScreen() {
  const { t } = useLanguage();
  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <Stack.Screen options={{ title: t('Safety.title'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <Text accessibilityRole="header" className="text-2xl font-bold text-foreground mb-2">{t('Safety.title')}</Text>
      <Text className="text-muted-foreground text-sm mb-4">{t('Safety.footnote')}</Text>
      <SafetyGuidelines />
    </ScrollView>
  );
}
