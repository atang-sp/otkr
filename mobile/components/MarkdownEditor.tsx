import { useRef, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLanguage } from './Language';
export default function MarkdownEditor({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const { t } = useLanguage();
  const input = useRef<TextInput>(null);
  const [selection, setSelection] = useState({ start: value.length, end: value.length });
  const insert = (before: string, after = '') => {
    const start = Math.min(selection.start, value.length), end = Math.min(selection.end, value.length);
    onChange(value.slice(0, start) + before + value.slice(start, end) + after + value.slice(end));
    setSelection({ start: start + before.length, end: end + before.length });
    input.current?.focus();
  };
  return <View className="mb-4">
    <ScrollView horizontal keyboardShouldPersistTaps="handled" className="mb-2">
      {[['B', '**', '**'], ['I', '*', '*'], ['H', '\n## ', ''], ['>', '\n> ', ''], ['•', '\n- ', ''], ['🔗', '[', '](https://)'], ['<>', '\n```\n', '\n```']].map(([label, before, after]) => <TouchableOpacity key={label} disabled={disabled} onPress={() => insert(before, after)} accessibilityRole="button" accessibilityLabel={label} className="bg-card px-4 py-3 mr-2 rounded-lg"><Text className="text-foreground">{label}</Text></TouchableOpacity>)}
    </ScrollView>
    <TextInput testID="composer-body" ref={input} accessibilityLabel={t('Mobile.postContent')} className="bg-card rounded-lg p-4 text-base text-foreground" placeholder={t('Mobile.postPlaceholder')} placeholderTextColor="#71717a" value={value} onChangeText={onChange} multiline style={{ minHeight: 180, textAlignVertical: 'top' }} editable={!disabled} selection={selection} onSelectionChange={event => setSelection(event.nativeEvent.selection)} />
  </View>;
}
