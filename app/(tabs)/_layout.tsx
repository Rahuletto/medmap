import { LiquidTabBar } from '@/components/liquid-tab-bar';
import { Tabs } from 'expo-router';
import { ClipboardListIcon, HomeIcon } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';

export default function TabLayout() {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: { position: 'absolute', backgroundColor: 'transparent', borderTopWidth: 0, elevation: 0 },
        tabBarActiveTintColor: '#FF4F4F',
        tabBarInactiveTintColor: isDark ? '#a3a3a3' : '#737373',
      }}
      tabBar={(props) => <LiquidTabBar {...props} />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <HomeIcon color={color} size={size} />,
        }}
      />
      <Tabs.Screen
        name="records"
        options={{
          title: 'Records',
          tabBarIcon: ({ color, size }) => <ClipboardListIcon color={color} size={size} />,
        }}
      />
    </Tabs>
  );
}
