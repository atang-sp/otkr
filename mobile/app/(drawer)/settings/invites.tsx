import { useLanguage } from '../../../components/Language';
import { View,Text,FlatList,TouchableOpacity,ActivityIndicator,Alert } from 'react-native';
import { useCallback,useState,useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import { Stack,useFocusEffect,Link } from 'expo-router';
import { Copy } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { getInvites,createInviteCode,MAX_UNUSED_INVITES } from '@otkr/api';

export default function InvitesScreen() {
  const {t}=useLanguage();
  const [invites,setInvites]=useState<Awaited<ReturnType<typeof getInvites>>>([]);
  const [inviter,setInviter]=useState<{username:string;avatar_url:string|null}|null>(null);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const busyRef=useRef(false),generation=useRef(0);
  const [error,setError]=useState('');
  const unused=invites.filter(item=>!item.used_by).length;
  const refresh=useCallback(async()=>{
    const request=++generation.current;
    try {
      const {data:{user},error:authError}=await supabase.auth.getUser();
      if(authError || !user) throw new Error('Authentication unavailable');
      const [next,profile]=await Promise.all([getInvites(supabase,user.id),supabase.from('profiles').select('invited_by_profile:profiles!invited_by(username,avatar_url)').eq('id',user.id).single()]);
      if(profile.error) throw profile.error;
      if(request!==generation.current) return;
      const inviterProfile=profile.data.invited_by_profile;
      setInvites(next);setInviter(Array.isArray(inviterProfile)?inviterProfile[0]??null:inviterProfile);setError('');
    } catch {if(request===generation.current) setError(t('Mobile.p30'));}
    finally {if(request===generation.current) setLoading(false);}
  },[t]);
  useFocusEffect(useCallback(()=>{void refresh();return()=>{generation.current++;};},[refresh]));
  const generate=async()=>{
    if(busyRef.current || unused>=MAX_UNUSED_INVITES) return;
    busyRef.current=true;setBusy(true);setError('');
    try{await createInviteCode(supabase);await refresh();}
    catch{setError(t('Invites.failure'));}
    finally{busyRef.current=false;setBusy(false);}
  };
  const copy=async(code:string)=>{
    try{await Clipboard.setStringAsync(code);Alert.alert(t('Copied'),t('Invite code copied to clipboard'));}
    catch{Alert.alert(t('Error'),t('Failed to copy'));}
  };
  if(loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white"/></View>;
  return <View className="flex-1 bg-background">
    <Stack.Screen options={{headerRight:()=> <TouchableOpacity disabled={busy || unused>=MAX_UNUSED_INVITES} onPress={()=>void generate()} accessibilityRole="button" style={{minHeight:48,paddingHorizontal:12,justifyContent:'center'}}><Text className="text-rose-500 font-bold">{t(busy?'Profile.saving':'生成')}</Text></TouchableOpacity>}}/>
    <FlatList data={invites} keyExtractor={item=>item.id}
      ListHeaderComponent={<View className="p-4"><Text className="text-foreground font-bold mb-2">{t('Invites.limit',{count:MAX_UNUSED_INVITES})}</Text><Text className="text-muted-foreground mb-4">{t('Invites.communityRule')}</Text><Text className="text-muted-foreground">{t('Invites.invitedBy')}</Text>{inviter?<Link href={'/profile/'+inviter.username} className="text-rose-400 p-2">@{inviter.username}</Link>:<Text className="text-foreground p-2">{t('Invites.seed')}</Text>}{!!error&&<TouchableOpacity onPress={()=>void refresh()}><Text className="text-rose-400 p-2">{error} {t('Mobile.retry')}</Text></TouchableOpacity>}</View>}
      renderItem={({item})=><View className="p-4 border-b border-border">
        <TouchableOpacity onPress={()=>void copy(item.code)} className="flex-row justify-between items-center"><Text className={'font-mono text-lg font-bold '+(item.used_by?'text-muted-foreground line-through':'text-foreground')}>{item.code}</Text>{item.used_by?<Text className="text-muted-foreground">{t('Used')}</Text>:<Copy size={20} color="#9ca3af"/>}</TouchableOpacity>
        {item.used_by_profile&&<Link href={'/profile/'+item.used_by_profile.username} className="text-rose-400 mt-2">{t('Invites.invitedUser')} @{item.used_by_profile.username}</Link>}
        <Text className="text-muted-foreground text-xs mt-1">{new Date(item.created_at).toLocaleDateString()}</Text>
      </View>}
      ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t('Invites.empty')}</Text>}/>
  </View>;
}
