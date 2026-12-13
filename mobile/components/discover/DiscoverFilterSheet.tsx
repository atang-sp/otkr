import { useState } from 'react';
import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity, ScrollView, Modal, Pressable, Switch } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import { localizeRole } from '../../utils/profile-labels';
import type { DiscoverFilters } from '../../hooks/useDiscoverFeed';

const RADIUS_OPTIONS = [10, 25, 50, 100, 300, null] as const;
const COMPAT_OPTIONS = [50, 75, 90, null] as const;

interface DiscoverFilterSheetProps {
  visible: boolean;
  hasCoords: boolean;
  regions: string[];
  roles: string[];
  kinkOptions: string[];
  value: DiscoverFilters;
  onApply: (filters: DiscoverFilters) => void;
  onClear: () => void;
  onClose: () => void;
}

export function DiscoverFilterSheet({
  visible,
  hasCoords,
  regions,
  roles,
  kinkOptions,
  value,
  onApply,
  onClear,
  onClose,
}: DiscoverFilterSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <Pressable onPress={e => e.stopPropagation()} className="bg-background rounded-t-3xl p-6" style={{ maxHeight: '85%' }}>
          {visible && (
            <FilterSheetBody
              hasCoords={hasCoords}
              regions={regions}
              roles={roles}
              kinkOptions={kinkOptions}
              initial={value}
              onApply={onApply}
              onClear={onClear}
              onClose={onClose}
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function FilterSheetBody({
  hasCoords,
  regions,
  roles,
  kinkOptions,
  initial,
  onApply,
  onClear,
  onClose,
}: {
  hasCoords: boolean;
  regions: string[];
  roles: string[];
  kinkOptions: string[];
  initial: DiscoverFilters;
  onApply: (filters: DiscoverFilters) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [draftRegion, setDraftRegion] = useState(initial.region);
  const [draftRole, setDraftRole] = useState(initial.role);
  const [draftKink, setDraftKink] = useState(initial.kink);
  const [draftMinCompat, setDraftMinCompat] = useState(initial.minCompat);
  const [draftRadius, setDraftRadius] = useState(initial.radius);
  const [draftIncludeCityOnly, setDraftIncludeCityOnly] = useState(initial.includeCityOnly);

  return (
    <>
      <View className="flex-row justify-between items-center mb-4">
        <Text className="text-xl font-bold text-foreground">{t("筛选")}</Text>
        <TouchableOpacity onPress={onClose}>
          <LucideIcons.X size={20} color="#a1a1aa" />
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {hasCoords && (
          <View className="mb-6">
            <Text className="text-foreground font-bold mb-3">{t("距离")}</Text>
            <View className="flex-row flex-wrap gap-2">
              {RADIUS_OPTIONS.map(opt => {
                const active = draftRadius === opt;
                return (
                  <TouchableOpacity
                    key={String(opt)}
                    onPress={() => setDraftRadius(active ? null : opt)}
                    className={`px-4 py-2 rounded-full ${active ? 'bg-rose-500' : 'bg-card border border-border'}`}
                  >
                    <Text className={active ? 'text-white font-bold' : 'text-foreground'}>
                      {opt === null ? t("不限") : t('Discover.radiusKm', { count: opt })}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {draftRadius !== null && !draftRegion && (
              <View className="flex-row items-center justify-between mt-4 bg-card border border-border rounded-xl px-3.5 py-2.5">
                <Text className="text-foreground text-sm flex-1 mr-2">{t("Discover.includeCityOnly")}</Text>
                <Switch value={draftIncludeCityOnly} onValueChange={setDraftIncludeCityOnly} />
              </View>
            )}
          </View>
        )}

        <FilterSection
          title={t("地区")}
          options={regions}
          selected={draftRegion}
          onSelect={setDraftRegion}
        />

        <FilterSection
          title={t("角色")}
          options={roles}
          selected={draftRole}
          onSelect={setDraftRole}
          formatOption={(option) => localizeRole(t, option)}
        />

        {kinkOptions.length > 0 && (
          <FilterSection
            title={t("Discover.kinkFilter")}
            options={kinkOptions}
            selected={draftKink}
            onSelect={setDraftKink}
          />
        )}

        <View className="mb-6">
          <Text className="text-foreground font-bold mb-3">{t("Discover.minCompatTitle")}</Text>
          <View className="flex-row flex-wrap gap-2">
            {COMPAT_OPTIONS.map(opt => {
              const active = draftMinCompat === opt;
              return (
                <TouchableOpacity
                  key={String(opt)}
                  onPress={() => setDraftMinCompat(active ? null : opt)}
                  className={`px-4 py-2 rounded-full ${active ? 'bg-purple-600' : 'bg-card border border-border'}`}
                >
                  <Text className={active ? 'text-white font-bold' : 'text-foreground'}>
                    {opt === null ? t("不限") : `≥ ${opt}%`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      <View className="flex-row gap-3 mt-4">
        <TouchableOpacity
          onPress={onClear}
          accessibilityRole="button"
          className="flex-1 bg-card border border-border rounded-full py-3 items-center"
        >
          <Text className="text-muted-foreground font-medium">{t("清除所有筛选")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => onApply({
            region: draftRegion,
            role: draftRole,
            kink: draftKink,
            minCompat: draftMinCompat,
            radius: draftRadius,
            includeCityOnly: draftIncludeCityOnly,
          })}
          accessibilityRole="button"
          className="flex-1 bg-rose-500 rounded-full py-3 items-center"
        >
          <Text className="text-white font-bold">{t("Discover.applyFilters")}</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

function FilterSection({ title, options, selected, onSelect, formatOption }: {
  title: string;
  options: string[];
  selected: string | null;
  onSelect: (value: string | null) => void;
  formatOption?: (value: string) => string;
}) {
  if (!options.length) return null;
  return (
    <View className="mb-6">
      <Text className="text-foreground font-bold mb-3">{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2">
          {options.map(option => (
            <TouchableOpacity
              key={option}
              onPress={() => onSelect(selected === option ? null : option)}
              className={`px-4 py-2 rounded-full ${selected === option ? 'bg-rose-500' : 'bg-card border border-border'}`}
            >
              <Text className={selected === option ? 'text-white font-bold' : 'text-foreground'}>
                {formatOption ? formatOption(option) : option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
