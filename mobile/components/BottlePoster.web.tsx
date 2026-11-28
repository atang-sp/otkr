import { Text, View } from 'react-native';
import { bottleCompatibility, type BottleSection } from '@otkr/api';
import { bottleText } from '../utils/preference-bottles';
import { useLanguage } from './Language';
import PreferenceBottleGrid from './PreferenceBottleGrid';
export default function BottlePoster({ title, sections, answers, color, username, viewerAnswers, localizeLabels = false, regionTag }: {
  title: string; sections: BottleSection[]; answers: Record<string, number>; color: string; username?: string; viewerAnswers?: Record<string, number>; localizeLabels?: boolean; regionTag?: { region: string; count: number };
}) {
  const { t } = useLanguage();
  const match = bottleCompatibility(answers, viewerAnswers);
  return <View className="bg-card p-4 rounded-xl">
    <Text className="text-foreground text-xl font-bold mb-4">{title}</Text>
    {!!username && <Text className="text-muted-foreground mb-4">@{username}</Text>}
    {viewerAnswers && match.percentage !== null && <Text className="text-rose-400 mb-4">{t("Bottle.match", { percentage: match.percentage })} · {t("Parity.overlap", { labels: match.overlap.map(label => localizeLabels ? bottleText(t, label) : label).join(", ") || t("Parity.none") })}</Text>}
    <PreferenceBottleGrid sections={sections} answers={answers} color={color} localizeLabels={localizeLabels} />
    <Text className="text-muted-foreground">{t('Mobile.nativePoster')}</Text>
    {regionTag && <Text className="text-rose-400 text-center mt-2 text-sm">{t("Discover.regionTag", { region: regionTag.region, count: regionTag.count })}</Text>}
  </View>;
}
