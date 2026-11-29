import { useMemo } from 'react';
import { Modal, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import { bottleMatchDetails, bottleText } from '../utils/preference-bottles';
import { useLanguage } from './Language';

export interface BottleComparisonModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  targetUsername: string;
  ownerAnswers: Record<string, number>;
  viewerAnswers: Record<string, number>;
  color: string;
  localizeLabels?: boolean;
  onFillOrCompare?: () => void;
  onAskAboutBottle?: () => void;
}

export default function BottleComparisonModal({
  visible,
  onClose,
  title,
  targetUsername,
  ownerAnswers,
  viewerAnswers,
  color,
  localizeLabels = false,
  onFillOrCompare,
  onAskAboutBottle,
}: BottleComparisonModalProps) {
  const { t } = useLanguage();
  const details = useMemo(
    () => bottleMatchDetails(ownerAnswers, viewerAnswers),
    [ownerAnswers, viewerAnswers],
  );
  const labelFor = (key: string) => (localizeLabels ? bottleText(t, key) : key);
  const hasViewerData = Object.values(viewerAnswers).some(val => val > 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-black/75 justify-end">
        <View className="bg-card border-t border-border rounded-t-3xl p-5 max-h-[85%]">
          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-1 pr-3">
              <Text className="text-foreground text-lg font-bold" numberOfLines={1}>{title}</Text>
              <Text className="text-muted-foreground text-xs">@{targetUsername} vs {t('Bottle.you')}</Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" className="p-2">
              <LucideIcons.X size={20} color="#a1a1aa" />
            </TouchableOpacity>
          </View>

          <View className="flex-row gap-2 mb-4">
            <View className="flex-1 bg-purple-600/15 border border-purple-500/30 rounded-2xl p-3 items-center">
              <Text className="text-purple-300 text-xl font-bold">
                {details.percentage !== null ? `${details.percentage}%` : '--'}
              </Text>
              <Text className="text-muted-foreground text-[11px] mt-0.5 text-center">{t('Bottle.matchLabel')}</Text>
            </View>
            <View className="flex-1 bg-rose-500/15 border border-rose-500/30 rounded-2xl p-3 items-center">
              <Text className="text-rose-300 text-xl font-bold">
                {details.bidirectionalScore !== null ? `${details.bidirectionalScore}%` : '--'}
              </Text>
              <Text className="text-muted-foreground text-[11px] mt-0.5 text-center">{t('Bottle.bidirectionalLabel')}</Text>
            </View>
            <View className={`flex-1 rounded-2xl p-3 items-center border ${details.conflicts.length > 0 ? 'bg-amber-500/15 border-amber-500/30' : 'bg-muted/40 border-border'}`}>
              <Text className={`text-xl font-bold ${details.conflicts.length > 0 ? 'text-amber-300' : 'text-foreground'}`}>
                {details.conflicts.length}
              </Text>
              <Text className="text-muted-foreground text-[11px] mt-0.5 text-center">{t('Bottle.conflictLabel')}</Text>
            </View>
          </View>

          {!hasViewerData && (
            <View className="bg-purple-500/10 border border-purple-500/30 rounded-2xl p-3 mb-3">
              <Text className="text-purple-200 text-xs">{t('Bottle.fillYoursToCompare')}</Text>
            </View>
          )}

          {details.conflicts.length > 0 && (
            <View className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 mb-3">
              <View className="flex-row items-center mb-1.5">
                <LucideIcons.AlertTriangle size={14} color="#fbbf24" />
                <Text className="text-amber-300 text-xs font-bold ml-1.5">{t('Bottle.conflictAlertTitle')}</Text>
              </View>
              {details.conflicts.slice(0, 6).map(item => (
                <Text key={item.label} className="text-amber-100/90 text-xs mb-0.5">
                  • {labelFor(item.label)}: @{targetUsername} {item.ownerLevel}% / {t('Bottle.you')} {item.viewerLevel}%
                </Text>
              ))}
            </View>
          )}

          <ScrollView className="mb-3" showsVerticalScrollIndicator={false}>
            {details.items.filter(item => item.ownerLevel > 0 || item.viewerLevel > 0).map(item => {
              const bothHigh = item.ownerLevel > 50 && item.viewerLevel > 50;
              return (
                <View key={item.label} className="py-2.5 border-b border-border/60">
                  <View className="flex-row items-center justify-between mb-1.5">
                    <Text className="text-foreground text-sm font-medium flex-1 pr-2">{labelFor(item.label)}</Text>
                    {bothHigh && (
                      <View className="bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                        <Text className="text-emerald-300 text-[10px] font-semibold">{t('Bottle.sharedHigh')}</Text>
                      </View>
                    )}
                  </View>
                  <View className="flex-row items-center mb-1">
                    <Text className="text-muted-foreground text-[11px] w-16" numberOfLines={1}>@{targetUsername}</Text>
                    <View className="flex-1 h-2 bg-muted rounded-full overflow-hidden mx-2">
                      <View style={{ width: `${item.ownerLevel}%`, backgroundColor: color }} className="h-full rounded-full" />
                    </View>
                    <Text className="text-foreground text-[11px] w-9 text-right">{item.ownerLevel}%</Text>
                  </View>
                  <View className="flex-row items-center">
                    <Text className="text-muted-foreground text-[11px] w-16">{t('Bottle.you')}</Text>
                    <View className="flex-1 h-2 bg-muted rounded-full overflow-hidden mx-2">
                      <View style={{ width: `${item.viewerLevel}%`, backgroundColor: '#a855f7' }} className="h-full rounded-full" />
                    </View>
                    <Text className="text-foreground text-[11px] w-9 text-right">{item.viewerLevel}%</Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View className="flex-row gap-2 pt-2">
            {onFillOrCompare && (
              <TouchableOpacity
                onPress={onFillOrCompare}
                accessibilityRole="button"
                className="flex-1 py-3 rounded-xl bg-purple-600 items-center"
              >
                <Text className="text-white font-bold text-sm">{t('Bottle.tryAndCompare')}</Text>
              </TouchableOpacity>
            )}
            {onAskAboutBottle && (
              <TouchableOpacity
                onPress={onAskAboutBottle}
                accessibilityRole="button"
                className="flex-1 py-3 rounded-xl bg-rose-500/20 border border-rose-500/40 items-center"
              >
                <Text className="text-rose-300 font-bold text-sm">{t('Bottle.askAboutBottle')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
