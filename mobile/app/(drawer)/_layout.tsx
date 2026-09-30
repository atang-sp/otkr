import { Drawer } from 'expo-router/drawer';
import { View, Text, TouchableOpacity, Alert } from 'react-native';
import { useColorScheme } from 'nativewind';
import { User, LogOut, Settings, Home } from 'lucide-react-native';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { DrawerContentScrollView, DrawerItemList } from '@react-navigation/drawer';

function CustomDrawerContent(props: any) {
  const router = useRouter();
  const { colorScheme } = useColorScheme();
  const [username, setUsername] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user) {
        supabase
          .from('profiles')
          .select('username')
          .eq('id', data.user.id)
          .single()
          .then(({ data: profile }) => {
            if (profile) setUsername(profile.username);
          });
      }
    });
  }, []);

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('Error', error.message);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colorScheme === 'dark' ? '#000' : '#fff' }}>
      <DrawerContentScrollView {...props}>
        <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: colorScheme === 'dark' ? '#333' : '#eee' }}>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: '#f43f5e', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
            <Text style={{ color: '#fff', fontSize: 24, fontWeight: 'bold' }}>
              {username ? username[0].toUpperCase() : 'U'}
            </Text>
          </View>
          <Text style={{ color: colorScheme === 'dark' ? '#fff' : '#000', fontSize: 18, fontWeight: 'bold' }}>
            {username || 'User'}
          </Text>
          <Text style={{ color: '#666', marginTop: 4 }}>@{username || 'user'}</Text>
        </View>
        <DrawerItemList {...props} />
      </DrawerContentScrollView>
      
      <View style={{ padding: 20, borderTopWidth: 1, borderTopColor: colorScheme === 'dark' ? '#333' : '#eee' }}>
        <TouchableOpacity 
          onPress={() => router.push('/settings')}
          style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 20 }}
        >
          <Settings color={colorScheme === 'dark' ? '#fff' : '#000'} size={24} />
          <Text style={{ color: colorScheme === 'dark' ? '#fff' : '#000', fontSize: 16, marginLeft: 15, fontWeight: '500' }}>Settings</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          onPress={handleSignOut}
          style={{ flexDirection: 'row', alignItems: 'center' }}
        >
          <LogOut color="#ef4444" size={24} />
          <Text style={{ color: '#ef4444', fontSize: 16, marginLeft: 15, fontWeight: '500' }}>Sign Out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function DrawerLayout() {
  const { colorScheme } = useColorScheme();
  return (
    <Drawer
      drawerContent={(props) => <CustomDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerStyle: {
          backgroundColor: colorScheme === 'dark' ? '#000' : '#fff',
        },
        drawerActiveTintColor: '#f43f5e',
        drawerInactiveTintColor: colorScheme === 'dark' ? '#fff' : '#000',
      }}
    >
      <Drawer.Screen
        name="my-profile"
        options={{
          drawerLabel: 'Profile',
          headerTitle: 'Profile',
          drawerIcon: ({ color }) => <User size={24} color={color} />,
        }}
      />
      <Drawer.Screen
        name="(tabs)"
        options={{
          drawerLabel: 'Home',
          drawerIcon: ({ color }) => <Home size={24} color={color} />,
        }}
      />
    </Drawer>
  );
}
