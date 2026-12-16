import { Modal, Pressable, ScrollView, Text, TouchableOpacity } from 'react-native';
import { useLanguage } from './Language';

export interface ActionSheetOption {
  text: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  testID?: string;
}

interface ActionSheetProps {
  visible: boolean;
  title?: string;
  message?: string;
  options: readonly ActionSheetOption[];
  onClose: () => void;
}

/**
 * Cross-platform action sheet. React Native's Android Alert silently drops
 * buttons past the third one, so menus with four options (edit/delete/report/
 * cancel) need an in-app modal instead.
 */
export default function ActionSheet({ visible, title, message, options, onClose }: ActionSheetProps) {
  const { t } = useLanguage();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t('Close')} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }}>
        <Pressable onPress={event => event.stopPropagation()} className="bg-background rounded-t-3xl border-t border-border p-5 pb-8">
          {!!title && (
            <Text accessibilityRole="header" className="text-foreground text-lg font-bold text-center">{title}</Text>
          )}
          {!!message && (
            <Text className="text-muted-foreground text-sm text-center mt-1">{message}</Text>
          )}
          <ScrollView className="mt-4" style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
            {options.map((option, index) => (
              <TouchableOpacity
                key={`${option.text}-${index}`}
                testID={option.testID}
                accessibilityRole="button"
                accessibilityState={{ disabled: Boolean(option.disabled) }}
                disabled={option.disabled}
                onPress={() => {
                  onClose();
                  // Let the sheet dismiss before opening follow-up alerts/modals.
                  setTimeout(option.onPress, 150);
                }}
                className={`rounded-xl py-3.5 items-center ${option.destructive ? 'bg-rose-500/15 border border-rose-500/30' : 'bg-card border border-border'} ${option.disabled ? 'opacity-50' : ''}`}
              >
                <Text className={`font-semibold ${option.destructive ? 'text-rose-400' : 'text-foreground'}`}>
                  {option.text}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity
            testID="action-sheet-cancel"
            accessibilityRole="button"
            onPress={onClose}
            className="py-3.5 items-center mt-1"
          >
            <Text className="text-muted-foreground font-medium">{t('Cancel')}</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
