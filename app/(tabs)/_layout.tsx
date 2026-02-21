import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { NativeTabs, Icon, Label, VectorIcon } from 'expo-router/unstable-native-tabs';
import { useColorScheme } from 'nativewind';
import { Platform } from 'react-native';

export default function TabLayout() {
  const isAndroid = Platform.OS === 'android';
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  const androidBarBackground = isDark ? '#171717' : '#FFFFFF';
  const androidDefaultItemColor = isDark ? '#D1D5DB' : '#4B5563';

  return (
    <NativeTabs
      minimizeBehavior="onScrollDown"
      backgroundColor={isAndroid ? androidBarBackground : undefined}
      indicatorColor={isAndroid ? '#FF4F4F' : undefined}
      iconColor={
        isAndroid
          ? { default: androidDefaultItemColor, selected: '#FFFFFF' }
          : { default: '#111111', selected: '#FF4F4F' }
      }
      labelStyle={{
        default: {
          color: isAndroid ? androidDefaultItemColor : '#111111',
          fontSize: isAndroid ? 12 : 10,
          fontFamily: isAndroid ? 'SFProDisplay-Semibold' : '',
          fontWeight: '500',
        },
        selected: {
          color: '#FF4F4F',
          fontSize: isAndroid ? 12 : 10,
          fontFamily: isAndroid ? 'SFProDisplay-Semibold' : '',
          fontWeight: isAndroid ? '600' : '500',
        },
      }}
      labelVisibilityMode={isAndroid ? 'labeled' : undefined}>
      <NativeTabs.Trigger name="index">
        <Icon
          sf={{ default: 'house', selected: 'house.fill' }}
          androidSrc={{
            default: <VectorIcon family={MaterialCommunityIcons} name="home-outline" />,
            selected: <VectorIcon family={MaterialCommunityIcons} name="home" />,
          }}
        />
        <Label>Home</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="records">
        <Icon
          sf={{ default: 'list.clipboard', selected: 'list.clipboard.fill' }}
          androidSrc={{
            default: <VectorIcon family={MaterialCommunityIcons} name="clipboard-text-outline" />,
            selected: <VectorIcon family={MaterialCommunityIcons} name="clipboard-text" />,
          }}
        />
        <Label>Records</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="map">
        <Icon
          sf={{
            default: 'point.3.filled.connected.trianglepath.dotted',
            selected: 'point.3.filled.connected.trianglepath.dotted',
          }}
          androidSrc={{
            default: <VectorIcon family={MaterialCommunityIcons} name="chart-line" />,
            selected: <VectorIcon family={MaterialCommunityIcons} name="chart-line" />,
          }}
        />

        <Label>Graph</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chatbot">
        <Icon
          sf={{ default: 'message', selected: 'message.fill' }}
          androidSrc={{
            default: <VectorIcon family={MaterialCommunityIcons} name="message-text-outline" />,
            selected: <VectorIcon family={MaterialCommunityIcons} name="message-text" />,
          }}
        />
        <Label>Chat</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Icon
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
          androidSrc={{
            default: <VectorIcon family={MaterialCommunityIcons} name="account-circle-outline" />,
            selected: <VectorIcon family={MaterialCommunityIcons} name="account-circle" />,
          }}
        />
        <Label>Profile</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
