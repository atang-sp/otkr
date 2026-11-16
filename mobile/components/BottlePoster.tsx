import { useLanguage } from './Language';
import { useRef, useState } from 'react';
import { Alert, Platform, Text, TouchableOpacity, View } from 'react-native';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { bottleCompatibility, type BottleSection } from '@otkr/api';
import PreferenceBottleGrid from './PreferenceBottleGrid';

export default function BottlePoster({ title, sections, answers, color, username, viewerAnswers, localizeLabels = false, regionTag }: {
  title: string; sections: BottleSection[]; answers: Record<string, number>; color: string; username?: string; viewerAnswers?: Record<string, number>; localizeLabels?: boolean; regionTag?: { region: string; count: number };
}) {
  const { t, errorText } = useLanguage();
  const bottleT = (key: string) => {
    const prefixed = t('Bottle.' + key);
    return prefixed !== 'Bottle.' + key ? prefixed : t(key);
  };
  const poster = useRef<View>(null);
  const [busy, setBusy] = useState(false);
  const match = bottleCompatibility(answers, viewerAnswers);
  const exportPoster = async (action: 'save' | 'share') => {
    if (busy || !poster.current) return;
    if (Platform.OS === 'web') { Alert.alert(t("原生海报"), t("请在 Android 或 iOS App 中生成、保存和分享海报。")); return; }
    setBusy(true);
    let uri: string | undefined;
    try {
      if (action === 'share' && !await Sharing.isAvailableAsync()) throw new Error(t("此设备暂不支持分享。"));
      uri = await captureRef(poster, { format: 'png', quality: 1, result: 'tmpfile' });
      if (action === 'save') {
        const permission = await requestPermissionsAsync(true, ['photo']);
        if (!permission.granted) throw new Error(t("请允许保存图片到相册，或使用分享功能。"));
        await Asset.create(uri);
        Alert.alert(t("已保存"), t("海报已保存到相册。"));
      } else await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('Mobile.p33') });
    } catch (error) { Alert.alert(t("海报生成失败"), errorText(error)); }
    finally { if (uri) releaseCapture(uri); setBusy(false); }
  };
  return <View>
    <View ref={poster} collapsable={false} style={{ backgroundColor: '#18181b', padding: 16, borderRadius: 16 }}>
      <Text style={{ color: '#fff', textAlign: 'center', fontSize: 24, fontWeight: 'bold', marginBottom: 16 }}>{title}</Text>
      {!!username && <Text style={{ color: '#ddd', textAlign: 'center', marginBottom: 16 }}>{t("@")}{username}</Text>}
      {viewerAnswers && match.percentage !== null && <Text style={{ color: '#fb7185', textAlign: 'center', marginBottom: 16 }}>{t("Bottle.match", { percentage: match.percentage })} · {t("Parity.overlap", { labels: match.overlap.map(label => localizeLabels ? bottleT(label) : label).join(", ") || t("Parity.none") })}</Text>}
      <PreferenceBottleGrid sections={sections} answers={answers} color={color} localizeLabels={localizeLabels} textColor="#fff" />
      <Text style={{ color: '#aaa', textAlign: 'center' }}>{t("OTKr · SP 喜好瓶子 · 0–100%")}</Text>
      {regionTag && <Text style={{ color: '#fb7185', textAlign: 'center', marginTop: 8, fontSize: 13 }}>{t("Discover.regionTag", { region: regionTag.region, count: regionTag.count })}</Text>}
    </View>
    <View className="flex-row justify-center mt-3">
      <TouchableOpacity testID="bottle-poster-save" disabled={busy} onPress={() => void exportPoster('save')} className="p-4"><Text className="text-purple-400">{busy ? t("处理中…") : t("保存海报")}</Text></TouchableOpacity>
      <TouchableOpacity testID="bottle-poster-share" disabled={busy} onPress={() => void exportPoster('share')} className="p-4"><Text className="text-purple-400">{t("分享海报")}</Text></TouchableOpacity>
    </View>
  </View>;
}
