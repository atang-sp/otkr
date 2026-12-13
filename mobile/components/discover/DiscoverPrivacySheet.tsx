import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity, Modal, Pressable } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import type { LocationVisibility } from '@otkr/api';

interface DiscoverPrivacySheetProps {
  visible: boolean;
  visibility: LocationVisibility | null;
  saving: boolean;
  onChange: (visibility: LocationVisibility) => void;
  onClose: () => void;
}

export function DiscoverPrivacySheet({ visible, visibility, saving, onChange, onClose }: DiscoverPrivacySheetProps) {
  const { t } = useLanguage();
  const options = [
    { value: 'precise' as LocationVisibility, label: t('Settings.locationPrecise'), desc: t('Settings.locationPreciseDesc'), icon: LucideIcons.Navigation },
    { value: 'city_only' as LocationVisibility, label: t('Settings.locationCityOnly'), desc: t('Settings.locationCityOnlyDesc'), icon: LucideIcons.MapPin },
    { value: 'hidden' as LocationVisibility, label: t('Settings.locationHidden'), desc: t('Settings.locationHiddenDesc'), icon: LucideIcons.EyeOff },
  ];
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
        <Pressable onPress={e => e.stopPropagation()} className="bg-card border border-border rounded-3xl p-6">
          <View className="flex-row justify-between items-center mb-4">
            <Text className="text-lg font-bold text-foreground">{t('Discover.quickPrivacyTitle')}</Text>
            <TouchableOpacity onPress={onClose}>
              <LucideIcons.X size={20} color="#a1a1aa" />
            </TouchableOpacity>
          </View>
          {options.map(opt => {
            const active = visibility === opt.value;
            const Icon = opt.icon;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => onChange(opt.value)}
                disabled={saving}
                className={`flex-row items-center p-3 rounded-xl mb-2 ${active ? 'bg-rose-500/20 border border-rose-500/40' : 'bg-background border border-border'}`}
              >
                <Icon size={18} color={active ? '#f43f5e' : '#a1a1aa'} />
                <View className="flex-1 ml-3">
                  <Text className={`text-sm font-bold ${active ? 'text-rose-400' : 'text-foreground'}`}>{opt.label}</Text>
                  <Text className="text-xs text-muted-foreground">{opt.desc}</Text>
                </View>
                {active && <LucideIcons.Check size={16} color="#f43f5e" />}
              </TouchableOpacity>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
