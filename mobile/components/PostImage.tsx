import { Image, type ImageProps } from 'expo-image';
import { Text, TouchableOpacity } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { isSignedPostMedia, refreshPostMediaUrl } from '@otkr/api';
import { supabase } from '../utils/supabase';
import { useLanguage } from './Language';

export function PostImage(props: Omit<ImageProps, 'source'> & { uri: string }) {
  return <AuthorizedImage key={props.uri} {...props} />;
}
function AuthorizedImage({ uri, ...props }: Omit<ImageProps, 'source'> & { uri: string }) {
  const { t } = useLanguage();
  const [url, setUrl] = useState(uri);
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const retried = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const retry = async () => {
    try { const next = await refreshPostMediaUrl(supabase, uri); if (mounted.current) { setFailed(false); setUrl(next); setRevision(value => value + 1); } }
    catch { if (mounted.current) setFailed(true); }
  };
  if (failed) return <TouchableOpacity accessibilityRole="button" onPress={() => { retried.current = false; void retry(); }} className="p-4"><Text className="text-red-400">{t('Mobile.p30')}</Text></TouchableOpacity>;
  return <Image key={revision} {...props} source={{ uri: url }} cachePolicy={isSignedPostMedia(url) ? 'none' : props.cachePolicy} onError={() => {
    if (retried.current || !isSignedPostMedia(uri)) { setFailed(true); return; }
    retried.current = true; void retry();
  }} />;
}
