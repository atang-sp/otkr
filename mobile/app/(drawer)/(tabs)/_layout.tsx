import { Tabs, useRouter, usePathname } from 'expo-router';
import { Home, Plus, Bell, MessageCircle, Sparkles } from 'lucide-react-native';
import { View, TouchableOpacity } from 'react-native';

export default function TabLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const isBottles = pathname === '/bottles';
  const showCompose = pathname === '/' || isBottles;
  return <View style={{ flex: 1, backgroundColor: '#09090b' }}>
    <Tabs backBehavior="history" safeAreaInsets={{ bottom: 0 }} screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: '#fafafa',
      tabBarInactiveTintColor: '#71717a',
      tabBarShowLabel: false,
      tabBarHideOnKeyboard: true,
      tabBarStyle: { backgroundColor: '#09090b', borderTopColor: '#2f3336', height: 56, paddingTop: 4, paddingBottom: 4 },
    }}>
      <Tabs.Screen name="index" options={{ title: '首页', tabBarAccessibilityLabel: '首页', tabBarIcon: ({ color, focused }) => <Home size={26} color={color} strokeWidth={focused ? 2.5 : 2} /> }} />
      <Tabs.Screen name="bottles" options={{ title: 'SP 喜好瓶子', tabBarAccessibilityLabel: 'SP 喜好瓶子', tabBarIcon: ({ color, focused }) => <Sparkles size={26} color={color} strokeWidth={focused ? 2.5 : 2} /> }} />
      <Tabs.Screen name="notifications" options={{ title: '通知', tabBarAccessibilityLabel: '通知', tabBarIcon: ({ color, focused }) => <Bell size={26} color={color} strokeWidth={focused ? 2.5 : 2} /> }} />
      <Tabs.Screen name="messages" options={{ title: '私信', tabBarAccessibilityLabel: '私信', tabBarIcon: ({ color, focused }) => <MessageCircle size={26} color={color} strokeWidth={focused ? 2.5 : 2} /> }} />
    </Tabs>
    {showCompose && <TouchableOpacity onPress={() => router.push(isBottles ? '/bottles/templates' : '/create')}
      accessibilityRole="button" accessibilityLabel={isBottles ? '填写 SP 喜好瓶子' : '发布动态'}
      style={{ position: 'absolute', bottom: 72, right: 16, width: 56, height: 56, borderRadius: 28, backgroundColor: '#f43f5e', alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 4 }}>
      <Plus size={28} color="#fff" />
    </TouchableOpacity>}
  </View>;
}
