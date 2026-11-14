import { useRef, useCallback } from 'react';
import { Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLanguage } from './Language';
export default function MarkdownEditor({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const { t } = useLanguage();
  const input = useRef<TextInput>(null);
  const selection = useRef({ start: value.length, end: value.length });
  const insert = useCallback((before: string, after = '') => {
    const start = Math.min(selection.current.start, value.length), end = Math.min(selection.current.end, value.length);
    const newText = value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end);
    const newStart = start + before.length;
    const newEnd = end + before.length;
    onChange(newText);
    selection.current = { start: newStart, end: newEnd };
    const delay = Platform.OS === 'android' ? 50 : 0;
    setTimeout(() => {
      input.current?.setSelection?.(newStart, newEnd);
      input.current?.focus();
    }, delay);
  }, [value, onChange]);
  return <View className="mb-4">
    <ScrollView horizontal keyboardShouldPersistTaps="handled" className="mb-2">
      {[['B', '**', '**'], ['I', '*', '*'], ['H', '\n## ', ''], ['>', '\n> ', ''], ['•', '\n- ', ''], ['🔗', '[', '](https://)'], ['<>', '\n```\n', '\n```']].map(([label, before, after]) => <TouchableOpacity key={label} disabled={disabled} onPress={() => insert(before, after)} accessibilityRole="button" accessibilityLabel={label} className="bg-card px-4 py-3 mr-2 rounded-lg"><Text className="text-foreground">{label}</Text></TouchableOpacity>)}
    </ScrollView>
    <TextInput testID="composer-body" ref={input} accessibilityLabel={t('Mobile.postContent')} className="bg-card rounded-lg p-4 text-base text-foreground" placeholder={t('Mobile.postPlaceholder')} placeholderTextColor="#71717a" value={value} onChangeText={onChange} multiline style={{ minHeight: 180, textAlignVertical: 'top' }} editable={!disabled} onSelectionChange={event => { selection.current = event.nativeEvent.selection; }} />
  </View>;
}
