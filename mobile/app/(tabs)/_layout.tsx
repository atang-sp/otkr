import { Tabs } from 'expo-router';
import { Home, Plus, Bell, MessageCircle, Sparkles, User } from 'lucide-react-native';
import { View } from 'react-native';
import { useColorScheme } from 'nativewind';

export default function TabLayout() {
  const { colorScheme } = useColorScheme();
  
  return (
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
        }
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Feed',
          tabBarIcon: ({ color, focused }) => <Home size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="create"
        options={{
          title: 'Post',
          tabBarIcon: ({ color, focused }) => <Plus size={28} color={color} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: 'Activity',
          tabBarIcon: ({ color, focused }) => <Bell size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarIcon: ({ color, focused }) => <MessageCircle size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="bottles"
        options={{
          title: 'Bottles',
          tabBarIcon: ({ color, focused }) => <Sparkles size={24} color={focused ? '#c084fc' : color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, focused }) => <User size={24} color={color} />,
        }}
      />
    </Tabs>
  );
}
