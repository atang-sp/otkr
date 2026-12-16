import { Text, View } from 'react-native';
import { useLanguage } from './Language';

const RULES = [
  ['Consent', 'Safety.ruleConsentTitle', 'Safety.ruleConsentBody'],
  ['Minors', 'Safety.ruleMinorsTitle', 'Safety.ruleMinorsBody'],
  ['Privacy', 'Safety.rulePrivacyTitle', 'Safety.rulePrivacyBody'],
  ['Respect', 'Safety.ruleRespectTitle', 'Safety.ruleRespectBody'],
  ['Report', 'Safety.ruleReportTitle', 'Safety.ruleReportBody'],
] as const;

export default function SafetyGuidelines() {
  const { t } = useLanguage();
  return (
    <View className="gap-3 mb-3">
      {RULES.map(([key, titleKey, bodyKey]) => (
        <View key={key} className="bg-card border border-border rounded-2xl p-4">
          <Text className="text-foreground font-bold text-base mb-1">{t(titleKey)}</Text>
          <Text className="text-muted-foreground text-sm">{t(bodyKey)}</Text>
        </View>
      ))}
    </View>
  );
}
