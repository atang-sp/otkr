import { Tabs, useRouter, usePathname } from 'expo-router';
import { Home, Plus, Bell, MessageCircle, Sparkles, User, Settings } from 'lucide-react-native';
import { View, TouchableOpacity, Platform } from 'react-native';
import { useColorScheme } from 'nativewind';
import { DrawerActions } from 'expo-router/react-navigation';
import { useNavigation } from 'expo-router';

export default function TabLayout() {
  const { colorScheme } = useColorScheme();
  const router = useRouter();
  const pathname = usePathname();
  const navigation = useNavigation();
  
  return (
    <View style={{ flex: 1, backgroundColor: colorScheme === 'dark' ? '#000000' : '#ffffff' }}>
      <Tabs 
        screenOptions={{ 
          tabBarActiveTintColor: colorScheme === 'dark' ? '#ffffff' : '#000000', 
          tabBarInactiveTintColor: colorScheme === 'dark' ? '#666666' : '#999999',
          headerShown: true,
          headerStyle: {
            backgroundColor: colorScheme === 'dark' ? '#000000' : '#ffffff',
          },
          headerTintColor: colorScheme === 'dark' ? '#ffffff' : '#000000',
          tabBarStyle: {
            backgroundColor: colorScheme === 'dark' ? '#000000' : '#ffffff',
            borderTopColor: colorScheme === 'dark' ? '#333333' : '#e5e5e5',
            paddingTop: 5,
            paddingBottom: Platform.OS === 'ios' ? 20 : 10,
            height: Platform.OS === 'ios' ? 85 : 65,
          },
          tabBarShowLabel: false, // Make it look more like Twitter (icons only or minimal labels)
          headerLeft: () => (
            <TouchableOpacity 
              onPress={() => navigation.dispatch(DrawerActions.toggleDrawer())}
              style={{ marginLeft: 16 }}
            >
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: '#f43f5e', alignItems: 'center', justifyContent: 'center' }}>
                <User size={20} color="#fff" />
              </View>
            </TouchableOpacity>
          ),
          headerRight: () => (
            <TouchableOpacity 
              onPress={() => router.push('/settings')}
              style={{ marginRight: 16 }}
            >
              <Settings size={24} color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
            </TouchableOpacity>
          )
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'OTKr',
            tabBarIcon: ({ color, focused }) => <Home size={28} color={color} strokeWidth={focused ? 2.5 : 2} />,
          }}
        />
        <Tabs.Screen
          name="bottles"
          options={{
            title: 'SP 喜好瓶子',
            tabBarIcon: ({ color, focused }) => <Sparkles size={28} color={focused ? '#c084fc' : color} strokeWidth={focused ? 2.5 : 2} />,
          }}
        />
        <Tabs.Screen
          name="notifications"
          options={{
            title: 'Activity',
            tabBarIcon: ({ color, focused }) => <Bell size={28} color={color} strokeWidth={focused ? 2.5 : 2} />,
          }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            title: 'Messages',
            tabBarIcon: ({ color, focused }) => <MessageCircle size={28} color={color} strokeWidth={focused ? 2.5 : 2} />,
          }}
        />
      </Tabs>

      {/* Floating Action Button (FAB) for Create Post */}
      <TouchableOpacity
        onPress={() => router.push(pathname === '/bottles' ? '/bottles/templates' : '/create')}
        accessibilityLabel={pathname === '/bottles' ? '填写 SP 喜好瓶子' : '发布动态'}
        style={{
          position: 'absolute',
          bottom: Platform.OS === 'ios' ? 100 : 80,
          right: 20,
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: '#f43f5e', // rose-500
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.3,
          shadowRadius: 4.65,
          elevation: 8,
        }}
      >
        <Plus size={30} color="#ffffff" strokeWidth={3} />
      </TouchableOpacity>
    </View>
  );
}
