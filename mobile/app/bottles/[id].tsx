import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';

export default function FillBottleScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const [template, setTemplate] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [color, setColor] = useState('#9370DB');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function fetchTemplate() {
      const { data } = await supabase.from('bottle_templates').select('*').eq('id', id).single();
      if (data) {
        setTemplate(data);
        const initAnswers: Record<string, number> = {};
        (data.schema as any[]).forEach(sec => {
          initAnswers[sec.id || sec.section_name] = 0;
        });
        setAnswers(initAnswers);
      }
      setLoading(false);
    }
    fetchTemplate();
  }, [id]);

  const handleSave = async () => {
    setSaving(true);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) {
      Alert.alert('Error', 'Not logged in');
      setSaving(false);
      return;
    }

    const { error } = await supabase
      .from('user_bottles')
      .upsert({
        user_id: userData.user.id,
        template_id: id,
        answers,
        color_hex: color,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id, template_id' });

    setSaving(false);
    if (!error) {
      Alert.alert('Success', 'Your bottle has been thrown into the sea!', [
        { text: 'OK', onPress: () => router.back() }
      ]);
    } else {
      Alert.alert('Error', 'Failed to throw bottle.');
    }
  };

  if (loading) {
    return (
      <View className="flex-1 justify-center items-center bg-background">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!template) {
    return (
      <View className="flex-1 justify-center items-center bg-background">
        <Text className="text-foreground">Template not found.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center justify-between p-4 border-b border-border pt-12">
        <TouchableOpacity onPress={() => router.back()} className="w-10">
          <LucideIcons.X size={28} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-foreground text-lg font-bold flex-1 text-center" numberOfLines={1}>
          {template.title}
        </Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} className="w-12 items-end">
          {saving ? (
            <ActivityIndicator size="small" color="#f43f5e" />
          ) : (
            <Text className="text-rose-500 font-bold text-base">Throw</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 40 }}>
        {!!template.description && (
          <Text className="text-muted-foreground mb-6 text-center">{template.description}</Text>
        )}

        <View className="flex-row justify-center space-x-4 mb-8">
          {['#9370DB', '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'].map(c => (
            <TouchableOpacity 
              key={c}
              className={`w-10 h-10 rounded-full ${color === c ? 'border-4 border-white' : ''}`}
              style={{ backgroundColor: c }}
              onPress={() => setColor(c)}
            />
          ))}
        </View>

        {(template.schema as any[]).map((sec: any, i: number) => {
          const key = sec.id || sec.section_name;
          const options = sec.options || sec.labels || ['Low', 'High'];
          const maxVal = options.length - 1;
          const currentVal = answers[key] || 0;
          
          return (
            <View key={i} className="mb-6 bg-card p-4 rounded-xl border border-border">
              <Text className="text-foreground font-bold text-lg mb-2 text-center">{sec.label || sec.section_name}</Text>
              <Text className="text-muted-foreground text-center mb-4">{options[currentVal]}</Text>
              
              {/* Fallback to basic slider for React Native without needing extra heavy slider libs if possible, 
                  but we'll assume @react-native-community/slider is available or we use a basic view array. 
                  Since we used the import, let's implement it with a custom touchable segmented control to be safe, 
                  as @react-native-community/slider might not be installed. Wait, package.json check? */}
              <View className="flex-row justify-between h-10 items-center">
                {options.map((_: any, idx: number) => (
                  <TouchableOpacity 
                    key={idx}
                    onPress={() => setAnswers(prev => ({ ...prev, [key]: idx }))}
                    className={`flex-1 h-2 mx-0.5 rounded-full ${idx <= currentVal ? '' : 'bg-muted'}`}
                    style={idx <= currentVal ? { backgroundColor: color } : {}}
                  />
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
